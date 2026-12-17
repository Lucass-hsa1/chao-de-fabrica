// Parser do Texto Estruturado: tokens -> árvore (AST). Para no primeiro erro de sintaxe, com mensagem em
// português e posição. A checagem de tipos e nomes fica no compilador.

import { buscarFuncao } from './funcoes.ts';
import { ErroCompilacao, PALAVRAS_CHAVE, tokenizar, type AreaES, type Token } from './lexico.ts';

export interface Pos {
  linha: number;
  coluna: number;
  inicio: number;
  fim: number;
}

export type Expr =
  | { k: 'int'; valor: number; pos: Pos }
  | { k: 'real'; valor: number; pos: Pos }
  | { k: 'bool'; valor: boolean; pos: Pos }
  | { k: 'tempo'; valor: number; pos: Pos }
  | { k: 'tipado'; tipo: string; valor: number; pos: Pos }
  /** Identificador simples (variável, constante ou I0/Q0/AI0). */
  | { k: 'nome'; nome: string; pos: Pos }
  /** Campo de bloco: t1.Q */
  | { k: 'campo'; base: string; basePos: Pos; campo: string; pos: Pos }
  /** Elemento de vetor: a[i] */
  | { k: 'indice'; base: string; basePos: Pos; indice: Expr; pos: Pos }
  /** Endereço direto: %IX0.3, I0.3, %IW0 */
  | { k: 'endereco'; area: AreaES; indice: number; texto: string; pos: Pos }
  | { k: 'unario'; op: '-' | '+' | 'NOT'; arg: Expr; pos: Pos }
  | { k: 'binario'; op: string; esq: Expr; dir: Expr; pos: Pos }
  | { k: 'chamada'; nome: string; args: Expr[]; nomeados: boolean; pos: Pos };

export type Alvo = Extract<Expr, { k: 'nome' | 'campo' | 'indice' | 'endereco' }>;

export interface ArgBloco {
  nome: string;
  pos: Pos;
  /** IN := expr */
  valor?: Expr;
  /** Q => variavel */
  saida?: Alvo;
}

export interface RotuloCase {
  de: Expr;
  ate?: Expr;
}

export type Cmd =
  | { k: 'atrib'; alvo: Alvo; valor: Expr; pos: Pos }
  | { k: 'bloco'; nome: string; nomePos: Pos; args: ArgBloco[]; pos: Pos }
  | { k: 'if'; ramos: { cond: Expr; corpo: Cmd[] }[]; senao?: Cmd[]; pos: Pos }
  | { k: 'case'; sel: Expr; casos: { rotulos: RotuloCase[]; corpo: Cmd[]; pos: Pos }[]; senao?: Cmd[]; pos: Pos }
  | { k: 'for'; var: string; varPos: Pos; ini: Expr; fim: Expr; passo?: Expr; corpo: Cmd[]; pos: Pos }
  | { k: 'while'; cond: Expr; corpo: Cmd[]; pos: Pos }
  | { k: 'repeat'; corpo: Cmd[]; cond: Expr; pos: Pos }
  | { k: 'exit' | 'return' | 'continue'; pos: Pos };

export type Inicial =
  | { k: 'expr'; expr: Expr }
  | { k: 'lista'; itens: { repetir: number; expr: Expr }[]; pos: Pos }
  | { k: 'bloco'; args: { nome: string; pos: Pos; valor: Expr }[]; pos: Pos };

export interface Declaracao {
  nomes: { nome: string; pos: Pos }[];
  tipo: string;
  tipoPos: Pos;
  vetor?: { de: Expr; ate: Expr };
  inicial?: Inicial;
  endereco?: { area: AreaES; indice: number; texto: string; pos: Pos };
  secao: string;
  constante: boolean;
}

export interface ProgramaAST {
  nome?: string;
  declaracoes: Declaracao[];
  corpo: Cmd[];
}

const juntar = (a: Pos, b: Pos): Pos => ({ linha: a.linha, coluna: a.coluna, inicio: a.inicio, fim: b.fim });
const posDe = (t: Token): Pos => ({ linha: t.linha, coluna: t.coluna, inicio: t.inicio, fim: t.fim });

const SECOES_VAR = new Set(['VAR', 'VAR_INPUT', 'VAR_OUTPUT', 'VAR_IN_OUT', 'VAR_GLOBAL', 'VAR_TEMP', 'VAR_EXTERNAL']);
const FECHA: Record<string, string> = { IF: 'END_IF', CASE: 'END_CASE', FOR: 'END_FOR', WHILE: 'END_WHILE', REPEAT: 'END_REPEAT' };

/** Distância de edição (para sugerir "quis dizer ..."). */
export function distancia(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 3) return 99;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 1; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[m][n];
}

export function sugestao(nome: string, candidatos: Iterable<string>): string | null {
  let melhor: string | null = null;
  let menor = nome.length <= 3 ? 1 : 2;
  const alvo = nome.toUpperCase();
  for (const c of candidatos) {
    const d = distancia(alvo, c.toUpperCase());
    if (d <= menor && d < 99) {
      if (d < menor || !melhor) melhor = c;
      menor = d;
    }
  }
  return melhor;
}

class Parser {
  private p = 0;
  constructor(private t: Token[]) {}

  private get atual(): Token {
    return this.t[this.p];
  }
  private olhar(k = 1): Token {
    return this.t[Math.min(this.p + k, this.t.length - 1)];
  }
  private anterior(): Token {
    return this.t[Math.max(0, this.p - 1)];
  }
  private avancar(): Token {
    const t = this.t[this.p];
    if (this.p < this.t.length - 1) this.p++;
    return t;
  }
  private ehPc(v: string, t = this.atual) {
    return t.tipo === 'pc' && t.valor === v;
  }
  private ehOp(v: string, t = this.atual) {
    return t.tipo === 'op' && t.valor === v;
  }
  private erro(msg: string, t: Token = this.atual): never {
    throw new ErroCompilacao(t.linha, t.coluna, msg, t.inicio, Math.max(t.fim, t.inicio + 1));
  }
  private erroPos(msg: string, p: Pos): never {
    throw new ErroCompilacao(p.linha, p.coluna, msg, p.inicio, Math.max(p.fim, p.inicio + 1));
  }
  private descrever(t: Token): string {
    if (t.tipo === 'fim') return 'o fim do programa';
    return `"${t.texto}"`;
  }
  private esperarOp(v: string, contexto?: string): Token {
    if (this.ehOp(v)) return this.avancar();
    if (v === ';') this.faltouPontoEVirgula();
    this.erro(`esperava "${v}"${contexto ? ` ${contexto}` : ''}, mas veio ${this.descrever(this.atual)}`);
  }
  private esperarPc(v: string, contexto?: string): Token {
    if (this.ehPc(v)) return this.avancar();
    this.erro(`esperava ${v}${contexto ? ` ${contexto}` : ''}, mas veio ${this.descrever(this.atual)}`);
  }
  private faltouPontoEVirgula(): never {
    const ant = this.anterior();
    // Aponta para o fim do token anterior, que é onde o ";" deveria estar.
    throw new ErroCompilacao(ant.linha, ant.coluna + ant.texto.length, 'faltou ";" no fim do comando', ant.inicio, ant.fim);
  }
  private identificador(contexto: string): Token {
    const t = this.atual;
    if (t.tipo === 'id') return this.avancar();
    if (t.tipo === 'pc') this.erro(`"${t.texto}" é palavra reservada e não pode ser usada ${contexto}`);
    this.erro(`esperava um nome ${contexto}, mas veio ${this.descrever(t)}`);
  }
  /** ";" opcional depois de END_IF/END_FOR... (o padrão pede, mas muitos editores aceitam sem). */
  private pontoOpcional() {
    if (this.ehOp(';')) this.avancar();
  }

  programa(): ProgramaAST {
    let nome: string | undefined;
    let abertura: Token | null = null;
    if (this.ehPc('FUNCTION_BLOCK') || this.ehPc('FUNCTION')) {
      this.erro(`${this.atual.valor} próprio ainda não é suportado: escreva o programa direto (ou dentro de PROGRAM ... END_PROGRAM)`);
    }
    if (this.ehPc('PROGRAM')) {
      abertura = this.avancar();
      nome = this.identificador('para o programa').texto;
    }
    const declaracoes: Declaracao[] = [];
    while (this.atual.tipo === 'pc' && SECOES_VAR.has(this.atual.valor)) declaracoes.push(...this.blocoVar());
    const corpo = this.lista(abertura ? ['END_PROGRAM'] : [], abertura ? { abre: abertura, fecha: 'END_PROGRAM' } : null);
    if (abertura) {
      this.esperarPc('END_PROGRAM', `para fechar o PROGRAM da linha ${abertura.linha}`);
      this.pontoOpcional();
    }
    if (this.atual.tipo !== 'fim') {
      if (this.ehPc('END_PROGRAM')) this.erro('END_PROGRAM sem PROGRAM no começo');
      this.erro(`texto depois do fim do programa: ${this.descrever(this.atual)}`);
    }
    return { nome, declaracoes, corpo };
  }

  private blocoVar(): Declaracao[] {
    const abertura = this.avancar();
    const secao = abertura.valor;
    let constante = false;
    while (this.ehPc('CONSTANT') || this.ehPc('RETAIN') || this.ehPc('PERSISTENT') || this.ehPc('NON_RETAIN')) {
      if (this.avancar().valor === 'CONSTANT') constante = true;
    }
    const lista: Declaracao[] = [];
    while (!this.ehPc('END_VAR')) {
      if (this.atual.tipo === 'fim') this.erro(`esperava END_VAR para fechar o ${secao} da linha ${abertura.linha}`);
      if (this.atual.tipo === 'pc' && SECOES_VAR.has(this.atual.valor)) {
        this.erro(`esperava END_VAR para fechar o ${secao} da linha ${abertura.linha} antes de abrir outro bloco`);
      }
      lista.push(this.declaracao(secao, constante));
    }
    this.avancar();
    this.pontoOpcional();
    return lista;
  }

  private declaracao(secao: string, constante: boolean): Declaracao {
    const nomes: { nome: string; pos: Pos }[] = [];
    const primeiro = this.atual;
    if (primeiro.tipo === 'endereco') {
      if (primeiro.area === 'AI') this.erro(`${primeiro.texto} é entrada analógica; para dar nome a ela use "nome AT ${primeiro.texto} : INT;"`);
      this.erro(`${primeiro.texto} é endereço de E/S; para dar nome a ele use "nome AT ${primeiro.texto.startsWith('%') ? primeiro.texto : '%' + primeiro.area + 'X0.' + primeiro.indice} : BOOL;"`);
    }
    do {
      const t = this.identificador('na declaração');
      nomes.push({ nome: t.texto, pos: posDe(t) });
    } while (this.ehOp(',') && this.avancar());
    let endereco: Declaracao['endereco'];
    if (this.ehPc('AT')) {
      this.avancar();
      const e = this.atual;
      if (e.tipo !== 'endereco') {
        const ai = /^AI(\d+)$/.exec(e.valor);
        this.erro(ai ? `depois de AT use o endereço %IW${ai[1]} (AI${ai[1]} é o nome curto)` : 'esperava um endereço depois de AT (ex.: %IX0.0, %QX0.1 ou %IW0)');
      }
      this.avancar();
      endereco = { area: e.area!, indice: e.indice!, texto: e.texto, pos: posDe(e) };
    }
    if (!this.ehOp(':')) {
      if (this.ehOp(':=')) this.erro(`faltou o tipo: escreva "${nomes[0].nome} : TIPO := valor;"`);
      this.erro(`esperava ":" e o tipo depois de "${nomes[nomes.length - 1].nome}"`);
    }
    this.avancar();
    let vetor: Declaracao['vetor'];
    let tipoTok: Token;
    if (this.ehPc('ARRAY')) {
      this.avancar();
      this.esperarOp('[', 'depois de ARRAY');
      const de = this.expressao();
      this.esperarOp('..', 'na faixa do vetor (ex.: ARRAY[0..9] OF INT)');
      const ate = this.expressao();
      if (this.ehOp(',')) this.erro('vetor de mais de uma dimensão ainda não é suportado');
      this.esperarOp(']', 'para fechar a faixa do vetor');
      this.esperarPc('OF', 'depois da faixa do vetor');
      vetor = { de, ate };
      tipoTok = this.identificador('como tipo do vetor');
    } else {
      tipoTok = this.atual;
      if (tipoTok.tipo !== 'id') this.erro(`esperava o tipo (BOOL, INT, REAL, TIME, TON...), mas veio ${this.descrever(tipoTok)}`);
      this.avancar();
    }
    let inicial: Inicial | undefined;
    if (this.ehOp(':=')) {
      this.avancar();
      if (this.ehOp('[')) {
        const ini = this.avancar();
        const itens: { repetir: number; expr: Expr }[] = [];
        if (!this.ehOp(']')) {
          do {
            // n(valor) repete o valor n vezes
            if (this.atual.tipo === 'int' && this.ehOp('(', this.olhar())) {
              const n = this.avancar().num!;
              this.avancar();
              const expr = this.expressao();
              this.esperarOp(')', 'na repetição do valor inicial');
              itens.push({ repetir: n, expr });
            } else itens.push({ repetir: 1, expr: this.expressao() });
          } while (this.ehOp(',') && this.avancar());
        }
        const fim = this.esperarOp(']', 'para fechar a lista de valores iniciais');
        inicial = { k: 'lista', itens, pos: juntar(posDe(ini), posDe(fim)) };
      } else if (this.ehOp('(') && this.atual.tipo === 'op' && this.olhar().tipo === 'id' && this.ehOp(':=', this.olhar(2))) {
        // Bloco com parâmetros iniciais: t1 : TON := (PT := T#2s);
        const ini = this.avancar();
        const args: { nome: string; pos: Pos; valor: Expr }[] = [];
        do {
          const n = this.identificador('no valor inicial do bloco');
          this.esperarOp(':=', `depois de "${n.texto}"`);
          args.push({ nome: n.valor, pos: posDe(n), valor: this.expressao() });
        } while (this.ehOp(',') && this.avancar());
        const fim = this.esperarOp(')', 'para fechar os valores iniciais do bloco');
        inicial = { k: 'bloco', args, pos: juntar(posDe(ini), posDe(fim)) };
      } else inicial = { k: 'expr', expr: this.expressao() };
    }
    if (!this.ehOp(';')) this.faltouPontoEVirgula();
    this.avancar();
    return { nomes, tipo: tipoTok.valor, tipoPos: posDe(tipoTok), vetor, inicial, endereco, secao, constante };
  }

  /** Lista de comandos até uma das palavras de término. */
  private lista(terminos: string[], bloco: { abre: Token; fecha: string } | null, emCase = false): Cmd[] {
    const cmds: Cmd[] = [];
    for (;;) {
      const t = this.atual;
      if (t.tipo === 'fim') {
        if (bloco) this.erro(`esperava ${bloco.fecha} para fechar o ${bloco.abre.valor} da linha ${bloco.abre.linha}`);
        return cmds;
      }
      if (t.tipo === 'pc' && terminos.includes(t.valor)) return cmds;
      if (emCase && this.pareceRotuloCase()) return cmds;
      cmds.push(this.comando(bloco));
    }
  }

  /** No corpo de um CASE: o que vem é um rótulo ("2, 3:" ou "4..6:")? */
  private pareceRotuloCase(): boolean {
    for (let k = 0; ; k++) {
      const t = this.olhar(k);
      if (t.tipo === 'op' && t.valor === ':') return k > 0;
      if (t.tipo === 'int' || t.tipo === 'tipado' || t.tipo === 'id') continue;
      if (t.tipo === 'op' && (t.valor === ',' || t.valor === '..' || t.valor === '-' || t.valor === '+')) continue;
      return false;
    }
  }

  private comando(bloco: { abre: Token; fecha: string } | null): Cmd {
    const t = this.atual;
    if (t.tipo === 'op' && t.valor === ';') {
      this.avancar();
      return this.comandoVazio(t);
    }
    if (t.tipo === 'pc') {
      switch (t.valor) {
        case 'IF':
          return this.cmdIf();
        case 'CASE':
          return this.cmdCase();
        case 'FOR':
          return this.cmdFor();
        case 'WHILE':
          return this.cmdWhile();
        case 'REPEAT':
          return this.cmdRepeat();
        case 'EXIT':
        case 'RETURN':
        case 'CONTINUE': {
          this.avancar();
          if (!this.ehOp(';')) this.faltouPontoEVirgula();
          this.avancar();
          return { k: t.valor.toLowerCase() as 'exit' | 'return' | 'continue', pos: posDe(t) };
        }
      }
      if (SECOES_VAR.has(t.valor)) this.erro('as declarações (VAR ... END_VAR) precisam vir antes do código');
      if (t.valor.startsWith('END_') || t.valor === 'ELSIF' || t.valor === 'ELSE' || t.valor === 'UNTIL') {
        if (bloco) this.erro(`esperava ${bloco.fecha} para fechar o ${bloco.abre.valor} da linha ${bloco.abre.linha}, mas veio ${t.valor}`);
        const dono: Record<string, string> = { END_IF: 'IF', ELSIF: 'IF', ELSE: 'IF ou CASE', END_CASE: 'CASE', END_FOR: 'FOR', END_WHILE: 'WHILE', END_REPEAT: 'REPEAT', UNTIL: 'REPEAT' };
        this.erro(`${t.valor} sem ${dono[t.valor] ?? 'abertura'} correspondente`);
      }
      if (t.valor === 'THEN' || t.valor === 'DO' || t.valor === 'OF') this.erro(`${t.valor} fora de lugar`);
      if (t.valor === 'TRUE' || t.valor === 'FALSE') this.erro(`comando não pode começar com ${t.valor}`);
      this.erro(`comando inesperado "${t.texto}"`);
    }
    if (t.tipo === 'id' || t.tipo === 'endereco') return this.atribuicaoOuChamada();
    this.erro(`comando inesperado ${this.descrever(t)} (um comando começa com uma variável, IF, CASE, FOR, WHILE ou REPEAT)`);
  }

  private comandoVazio(t: Token): Cmd {
    // Comando vazio vira um IF sem ramos (não faz nada).
    return { k: 'if', ramos: [], pos: posDe(t) };
  }

  private alvo(): Alvo {
    const t = this.avancar();
    if (t.tipo === 'endereco') return { k: 'endereco', area: t.area!, indice: t.indice!, texto: t.texto, pos: posDe(t) };
    if (this.ehOp('.')) {
      this.avancar();
      const c = this.atual;
      if (c.tipo !== 'id' && c.tipo !== 'pc') this.erro(`esperava o nome do campo depois de "${t.texto}."`);
      this.avancar();
      return { k: 'campo', base: t.texto, basePos: posDe(t), campo: c.valor, pos: juntar(posDe(t), posDe(c)) };
    }
    if (this.ehOp('[')) {
      this.avancar();
      const indice = this.expressao();
      const f = this.esperarOp(']', 'para fechar o índice');
      return { k: 'indice', base: t.texto, basePos: posDe(t), indice, pos: juntar(posDe(t), posDe(f)) };
    }
    return { k: 'nome', nome: t.texto, pos: posDe(t) };
  }

  private atribuicaoOuChamada(): Cmd {
    const inicio = this.atual;
    if (inicio.tipo === 'id' && inicio.valor.startsWith('END_') && !this.ehOp(':=', this.olhar()) && !this.ehOp('(', this.olhar())) {
      const s = sugestao(inicio.valor, [...PALAVRAS_CHAVE].filter((p) => p.startsWith('END_')));
      this.erro(`"${inicio.texto}" não existe${s ? ` — quis dizer ${s}?` : ''}`);
    }
    if (inicio.tipo === 'id' && this.ehOp('(', this.olhar())) {
      const nomeTok = this.avancar();
      this.avancar();
      const args: ArgBloco[] = [];
      if (!this.ehOp(')')) {
        do {
          const a = this.atual;
          if (a.tipo !== 'id' || !(this.ehOp(':=', this.olhar()) || this.ehOp('=>', this.olhar()))) {
            if (buscarFuncao(nomeTok.valor)) {
              this.erro(`o resultado de ${nomeTok.texto}(...) precisa ir para uma variável: x := ${nomeTok.texto}(...);`, nomeTok);
            }
            this.erro(`na chamada de "${nomeTok.texto}" use parâmetros com nome, ex.: ${nomeTok.texto}(IN := x, PT := T#2s)`);
          }
          this.avancar();
          const op = this.avancar().valor;
          if (op === ':=') args.push({ nome: a.valor, pos: posDe(a), valor: this.expressao() });
          else {
            const alvoTok = this.atual;
            if (alvoTok.tipo !== 'id' && alvoTok.tipo !== 'endereco') this.erro(`depois de "${a.texto} =>" vem a variável que recebe a saída`);
            args.push({ nome: a.valor, pos: posDe(a), saida: this.alvo() });
          }
        } while (this.ehOp(',') && this.avancar());
      }
      const fim = this.esperarOp(')', `para fechar a chamada de "${nomeTok.texto}"`);
      if (!this.ehOp(';')) this.faltouPontoEVirgula();
      this.avancar();
      return { k: 'bloco', nome: nomeTok.texto, nomePos: posDe(nomeTok), args, pos: juntar(posDe(nomeTok), posDe(fim)) };
    }
    const alvo = this.alvo();
    if (this.ehOp('=')) this.erro(`para atribuir use ":=" ("=" é comparação): ${alvo.k === 'nome' ? alvo.nome : 'x'} := ...;`);
    if (this.ehOp('(') && alvo.k !== 'nome') this.erro('só blocos (TON, CTU...) podem ser chamados como comando');
    if (!this.ehOp(':=')) {
      const prox = this.atual;
      if (prox.tipo === 'fim' || prox.tipo === 'id' || prox.tipo === 'pc' || this.ehOp(';')) {
        this.erro(`esperava ":=" depois de "${this.textoAlvo(alvo)}" (comando incompleto)`, prox.tipo === 'fim' || prox.tipo === 'pc' || prox.tipo === 'id' ? this.anterior() : prox);
      }
      this.erro(`esperava ":=" depois de "${this.textoAlvo(alvo)}", mas veio ${this.descrever(prox)}`);
    }
    this.avancar();
    const valor = this.expressao();
    if (!this.ehOp(';')) {
      if (this.ehOp(':=')) this.erro('duas atribuições no mesmo comando: separe com ";"');
      if (this.ehOp(')')) this.erro('")" sobrando');
      if (this.atual.tipo === 'fim' || this.atual.linha > this.anterior().linha || this.atual.tipo === 'pc' || this.atual.tipo === 'id') this.faltouPontoEVirgula();
      this.erro(`esperava ";" ou um operador, mas veio ${this.descrever(this.atual)}`);
    }
    this.avancar();
    return { k: 'atrib', alvo, valor, pos: juntar(alvo.pos, valor.pos) };
  }

  private textoAlvo(a: Alvo): string {
    if (a.k === 'nome') return a.nome;
    if (a.k === 'campo') return `${a.base}.${a.campo}`;
    if (a.k === 'indice') return `${a.base}[...]`;
    return a.texto;
  }

  private cmdIf(): Cmd {
    const abre = this.avancar();
    const ramos: { cond: Expr; corpo: Cmd[] }[] = [];
    let senao: Cmd[] | undefined;
    const bloco = { abre, fecha: 'END_IF' };
    let cond = this.expressao();
    this.esperarPc('THEN', `depois da condição do IF da linha ${abre.linha}`);
    ramos.push({ cond, corpo: this.lista(['ELSIF', 'ELSE', 'END_IF'], bloco) });
    while (this.ehPc('ELSIF')) {
      const t = this.avancar();
      cond = this.expressao();
      this.esperarPc('THEN', `depois da condição do ELSIF da linha ${t.linha}`);
      ramos.push({ cond, corpo: this.lista(['ELSIF', 'ELSE', 'END_IF'], bloco) });
    }
    if (this.ehPc('ELSE')) {
      this.avancar();
      senao = this.lista(['END_IF'], bloco);
      if (this.ehPc('ELSIF') || this.ehPc('ELSE')) this.erro(`${this.atual.valor} depois do ELSE: o ELSE tem que ser o último ramo do IF`);
    }
    const fim = this.esperarPc('END_IF', `para fechar o IF da linha ${abre.linha}`);
    this.pontoOpcional();
    return { k: 'if', ramos, senao, pos: juntar(posDe(abre), posDe(fim)) };
  }

  private cmdCase(): Cmd {
    const abre = this.avancar();
    const sel = this.expressao();
    this.esperarPc('OF', `depois do seletor do CASE da linha ${abre.linha}`);
    const bloco = { abre, fecha: 'END_CASE' };
    const casos: { rotulos: RotuloCase[]; corpo: Cmd[]; pos: Pos }[] = [];
    let senao: Cmd[] | undefined;
    while (!this.ehPc('END_CASE') && !this.ehPc('ELSE')) {
      if (this.atual.tipo === 'fim') this.erro(`esperava END_CASE para fechar o CASE da linha ${abre.linha}`);
      if (!this.pareceRotuloCase()) this.erro(`esperava um rótulo do CASE (ex.: "1:", "2, 3:", "4..6:"), mas veio ${this.descrever(this.atual)}`);
      const ini = this.atual;
      const rotulos: RotuloCase[] = [];
      do {
        const de = this.expressao();
        let ate: Expr | undefined;
        if (this.ehOp('..')) {
          this.avancar();
          ate = this.expressao();
        }
        rotulos.push({ de, ate });
      } while (this.ehOp(',') && this.avancar());
      const dp = this.esperarOp(':', 'depois do rótulo do CASE');
      casos.push({ rotulos, corpo: this.lista(['END_CASE', 'ELSE'], bloco, true), pos: juntar(posDe(ini), posDe(dp)) });
    }
    if (this.ehPc('ELSE')) {
      this.avancar();
      senao = this.lista(['END_CASE'], bloco);
    }
    const fim = this.esperarPc('END_CASE', `para fechar o CASE da linha ${abre.linha}`);
    this.pontoOpcional();
    return { k: 'case', sel, casos, senao, pos: juntar(posDe(abre), posDe(fim)) };
  }

  private cmdFor(): Cmd {
    const abre = this.avancar();
    const v = this.identificador('como variável do FOR');
    this.esperarOp(':=', `depois de "FOR ${v.texto}"`);
    const ini = this.expressao();
    this.esperarPc('TO', 'no FOR (FOR i := 1 TO 10 DO)');
    const fim = this.expressao();
    let passo: Expr | undefined;
    if (this.ehPc('BY')) {
      this.avancar();
      passo = this.expressao();
    }
    this.esperarPc('DO', `no FOR da linha ${abre.linha}`);
    const corpo = this.lista(['END_FOR'], { abre, fecha: 'END_FOR' });
    const f = this.esperarPc('END_FOR', `para fechar o FOR da linha ${abre.linha}`);
    this.pontoOpcional();
    return { k: 'for', var: v.texto, varPos: posDe(v), ini, fim, passo, corpo, pos: juntar(posDe(abre), posDe(f)) };
  }

  private cmdWhile(): Cmd {
    const abre = this.avancar();
    const cond = this.expressao();
    this.esperarPc('DO', `depois da condição do WHILE da linha ${abre.linha}`);
    const corpo = this.lista(['END_WHILE'], { abre, fecha: 'END_WHILE' });
    const f = this.esperarPc('END_WHILE', `para fechar o WHILE da linha ${abre.linha}`);
    this.pontoOpcional();
    return { k: 'while', cond, corpo, pos: juntar(posDe(abre), posDe(f)) };
  }

  private cmdRepeat(): Cmd {
    const abre = this.avancar();
    const corpo = this.lista(['UNTIL', 'END_REPEAT'], { abre, fecha: 'UNTIL ... END_REPEAT' });
    this.esperarPc('UNTIL', `no REPEAT da linha ${abre.linha}`);
    const cond = this.expressao();
    if (this.ehOp(';')) this.avancar();
    const f = this.esperarPc('END_REPEAT', `para fechar o REPEAT da linha ${abre.linha}`);
    this.pontoOpcional();
    return { k: 'repeat', corpo, cond, pos: juntar(posDe(abre), posDe(f)) };
  }

  // ---- Expressões (precedência IEC 61131-3, da menor para a maior) ----
  // OR < XOR < AND/& < = <> < comparação < + - < * / MOD < unário (- NOT) < ** < primário

  expressao(): Expr {
    return this.ou();
  }

  private binarioEsq(proximo: () => Expr, ops: (t: Token) => string | null): Expr {
    let esq = proximo();
    for (;;) {
      const op = ops(this.atual);
      if (!op) return esq;
      this.avancar();
      const dir = proximo();
      esq = { k: 'binario', op, esq, dir, pos: juntar(esq.pos, dir.pos) };
    }
  }

  private ou(): Expr {
    return this.binarioEsq(() => this.xou(), (t) => (t.tipo === 'pc' && t.valor === 'OR' ? 'OR' : null));
  }
  private xou(): Expr {
    return this.binarioEsq(() => this.e(), (t) => (t.tipo === 'pc' && t.valor === 'XOR' ? 'XOR' : null));
  }
  private e(): Expr {
    return this.binarioEsq(
      () => this.igualdade(),
      (t) => ((t.tipo === 'pc' && t.valor === 'AND') || (t.tipo === 'op' && t.valor === '&') ? 'AND' : null),
    );
  }
  private igualdade(): Expr {
    return this.binarioEsq(() => this.comparacao(), (t) => (t.tipo === 'op' && (t.valor === '=' || t.valor === '<>') ? t.valor : null));
  }
  private comparacao(): Expr {
    return this.binarioEsq(
      () => this.soma(),
      (t) => (t.tipo === 'op' && (t.valor === '<' || t.valor === '>' || t.valor === '<=' || t.valor === '>=') ? t.valor : null),
    );
  }
  private soma(): Expr {
    return this.binarioEsq(() => this.produto(), (t) => (t.tipo === 'op' && (t.valor === '+' || t.valor === '-') ? t.valor : null));
  }
  private produto(): Expr {
    return this.binarioEsq(
      () => this.unario(),
      (t) => (t.tipo === 'op' && (t.valor === '*' || t.valor === '/') ? t.valor : t.tipo === 'pc' && t.valor === 'MOD' ? 'MOD' : null),
    );
  }
  private unario(): Expr {
    const t = this.atual;
    if ((t.tipo === 'op' && (t.valor === '-' || t.valor === '+')) || (t.tipo === 'pc' && t.valor === 'NOT')) {
      this.avancar();
      const arg = this.unario();
      // -5 vira literal direto (facilita faixas de CASE e valores iniciais)
      if (t.valor === '-' && (arg.k === 'int' || arg.k === 'real' || arg.k === 'tempo')) {
        return { ...arg, valor: -arg.valor, pos: juntar(posDe(t), arg.pos) };
      }
      return { k: 'unario', op: t.valor as '-' | '+' | 'NOT', arg, pos: juntar(posDe(t), arg.pos) };
    }
    return this.potencia();
  }
  private potencia(): Expr {
    let esq = this.primario();
    while (this.ehOp('**')) {
      this.avancar();
      let dir: Expr;
      const s = this.atual;
      if (s.tipo === 'op' && (s.valor === '-' || s.valor === '+')) {
        this.avancar();
        const arg = this.primario();
        dir = { k: 'unario', op: s.valor as '-' | '+', arg, pos: juntar(posDe(s), arg.pos) };
      } else dir = this.primario();
      esq = { k: 'binario', op: '**', esq, dir, pos: juntar(esq.pos, dir.pos) };
    }
    return esq;
  }

  private primario(): Expr {
    const t = this.atual;
    switch (t.tipo) {
      case 'int':
        this.avancar();
        return { k: 'int', valor: t.num!, pos: posDe(t) };
      case 'real':
        this.avancar();
        return { k: 'real', valor: t.num!, pos: posDe(t) };
      case 'tempo':
        this.avancar();
        return { k: 'tempo', valor: t.num!, pos: posDe(t) };
      case 'tipado':
        this.avancar();
        return { k: 'tipado', tipo: t.tipoLit!, valor: t.num!, pos: posDe(t) };
      case 'endereco':
        this.avancar();
        return { k: 'endereco', area: t.area!, indice: t.indice!, texto: t.texto, pos: posDe(t) };
      case 'pc':
        if (t.valor === 'TRUE' || t.valor === 'FALSE') {
          this.avancar();
          return { k: 'bool', valor: t.valor === 'TRUE', pos: posDe(t) };
        }
        if (t.valor === 'THEN' || t.valor === 'DO' || t.valor === 'OF' || t.valor === 'TO') this.erro(`faltou a expressão antes de ${t.valor}`);
        this.erro(`esperava um valor, mas veio a palavra reservada ${t.valor}`);
      case 'id': {
        this.avancar();
        if (this.ehOp('(')) {
          this.avancar();
          const args: Expr[] = [];
          let nomeados = false;
          if (!this.ehOp(')')) {
            do {
              // Funções aceitam parâmetros com nome (LIMIT(MN := 0, IN := x, MX := 10)): o nome é ignorado, vale a ordem.
              if (this.atual.tipo === 'id' && this.ehOp(':=', this.olhar())) {
                nomeados = true;
                this.avancar();
                this.avancar();
              }
              args.push(this.expressao());
            } while (this.ehOp(',') && this.avancar());
          }
          const f = this.esperarOp(')', `para fechar a chamada de "${t.texto}"`);
          return { k: 'chamada', nome: t.valor, args, nomeados, pos: juntar(posDe(t), posDe(f)) };
        }
        if (this.ehOp('.')) {
          this.avancar();
          const c = this.atual;
          if (c.tipo !== 'id' && c.tipo !== 'pc') this.erro(`esperava o nome do campo depois de "${t.texto}."`);
          this.avancar();
          return { k: 'campo', base: t.texto, basePos: posDe(t), campo: c.valor, pos: juntar(posDe(t), posDe(c)) };
        }
        if (this.ehOp('[')) {
          this.avancar();
          const indice = this.expressao();
          const f = this.esperarOp(']', 'para fechar o índice');
          return { k: 'indice', base: t.texto, basePos: posDe(t), indice, pos: juntar(posDe(t), posDe(f)) };
        }
        return { k: 'nome', nome: t.texto, pos: posDe(t) };
      }
      case 'op':
        if (t.valor === '(') {
          this.avancar();
          if (this.ehOp(')')) this.erro('parênteses vazios: faltou a expressão');
          const e = this.expressao();
          if (!this.ehOp(')')) this.erro(`faltou ")" para fechar o "(" da linha ${t.linha}, coluna ${t.coluna}`);
          const f = this.avancar();
          return { ...e, pos: juntar(posDe(t), posDe(f)) } as Expr;
        }
        if (t.valor === ';') this.erro('faltou a expressão antes do ";"');
        if (t.valor === ':=') this.erro('":=" fora de lugar');
        this.erro(`esperava um valor, mas veio "${t.texto}"`);
      case 'fim':
        this.erro('o programa terminou no meio de uma expressão');
    }
    this.erro(`esperava um valor, mas veio ${this.descrever(t)}`);
  }
}

/** Analisa o fonte. Lança ErroCompilacao no primeiro erro de sintaxe. */
export function analisar(fonte: string): ProgramaAST {
  return new Parser(tokenizar(fonte)).programa();
}

export { FECHA, SECOES_VAR };
