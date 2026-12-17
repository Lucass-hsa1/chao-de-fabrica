// Compilador do Texto Estruturado: confere nomes e tipos na árvore e gera funções (closures) prontas para
// executar — sem eval. Cada variável vive em memoria.variaveis[NOME_MAIÚSCULO]; blocos são objetos.

import { ESCALA_ANALOGICA, type ErroST, type LeituraRastro, type MemoriaCLP, type OpcoesCompilacao, type PassoRastro, type ProgramaST, type Rastro } from './api.ts';
import { BLOCOS, campoDoBloco, type DefBloco, type Instancia } from './blocos.ts';
import { buscarFuncao } from './funcoes.ts';
import { ErroCompilacao, type AreaES } from './lexico.ts';
import { analisar, sugestao, type Alvo, type Cmd, type Declaracao, type Expr, type Pos } from './sintaxe.ts';
import {
  ajustador,
  cabeNoTipo,
  combinarNumericos,
  concretizar,
  dicaConversao,
  ehInteiro,
  ehNumerico,
  ehReal,
  faixa,
  INTEIROS,
  nomeTipo,
  podeAtribuir,
  tipoElementar,
  valorPadrao,
  type TipoElem,
  type TipoExpr,
} from './tiposST.ts';

type Valor = number | boolean;

export interface Ctx {
  v: Record<string, any>;
  e: boolean[];
  s: boolean[];
  /** Entradas analógicas (contagens 0..27648). */
  a: number[];
  /** Relógio do CLP (ms). */
  agora: number;
  /** Voltas de laço neste ciclo (proteção contra laço infinito). */
  voltas: number;
  /** Onde anotar os comandos executados (só em programa compilado com rastro). */
  rastro: Rastro | null;
}

type F = (c: Ctx) => any;
/** Comando: devolve 0 (segue), 1 (EXIT), 2 (RETURN) ou 3 (CONTINUE). */
type S = (c: Ctx) => number;

const SEGUE = 0;
const SAIR = 1;
const RETORNAR = 2;
const CONTINUAR = 3;

/** Máximo de voltas de laço (somando todos os laços) num ciclo de varredura. */
export const LIMITE_VOLTAS = 100_000;

/** Máximo de comandos anotados no rastro de um ciclo. */
export const LIMITE_PASSOS = 2_000;

/** Sinal que uma expressão lê: guardado na compilação para mostrar o valor na hora da execução. */
interface Folha {
  nome: string;
  pos: Pos;
  f: F;
}

export class ErroExecucao extends Error {
  constructor(
    public linha: number,
    public coluna: number,
    mensagem: string,
  ) {
    super(mensagem);
  }
}

interface ExprC {
  tipo: TipoExpr;
  f: F;
  /** Valor constante (dobrado em tempo de compilação). */
  k?: Valor;
}

export interface Simbolo {
  nome: string;
  chave: string;
  pos: Pos;
  secao: string;
  constante: boolean;
  tipo: TipoElem | null;
  bloco?: DefBloco;
  vetor?: { de: number; ate: number };
  endereco?: { area: AreaES; indice: number; texto: string };
  valorInicial?: Valor;
  listaInicial?: Valor[];
  blocoInicial?: Record<string, Valor>;
  /** Valor das constantes (VAR CONSTANT). */
  k?: Valor;
  /** Bloco chamado em algum lugar (para avisar quando só é lido). */
  chamado?: boolean;
  lido?: Pos;
}

export interface UsoES {
  area: AreaES;
  indice: number;
  /** Como o programa se refere a ela (nome da variável AT, I0, %IX0.0, AI0, %IW0...). */
  nomes: string[];
  escrita: boolean;
}

let proximoId = 1;

export class ProgramaCompilado implements ProgramaST {
  readonly id = proximoId++;
  readonly variaveis: { nome: string; tipo: string; endereco?: string; constante?: boolean }[];
  readonly leituras: { nome: string; tipo: string }[];
  constructor(
    readonly simbolos: Simbolo[],
    readonly executar: S,
    readonly es: UsoES[],
    readonly avisos: ErroST[],
    readonly nome?: string,
  ) {
    this.variaveis = simbolos.map((s) => ({
      nome: s.nome,
      tipo: descreverTipo(s),
      ...(s.endereco ? { endereco: s.endereco.texto } : {}),
      ...(s.constante ? { constante: true } : {}),
    }));
    const leituras: { nome: string; tipo: string }[] = [];
    for (const s of simbolos) {
      if (s.constante) continue;
      if (s.bloco) for (const c of s.bloco.visiveis) leituras.push({ nome: `${s.nome}.${c}`, tipo: campoDoBloco(s.bloco, c)!.tipo });
      else if (s.vetor) for (let i = s.vetor.de; i <= Math.min(s.vetor.ate, s.vetor.de + 31); i++) leituras.push({ nome: `${s.nome}[${i}]`, tipo: s.tipo! });
      else leituras.push({ nome: s.nome, tipo: s.tipo! });
    }
    this.leituras = leituras;
  }
}

function descreverTipo(s: Simbolo): string {
  if (s.bloco) return s.bloco.nome;
  if (s.vetor) return `ARRAY[${s.vetor.de}..${s.vetor.ate}] OF ${s.tipo}`;
  return s.tipo ?? '?';
}

/** I0, Q3, AI1 (nome curto de E/S, já em MAIÚSCULAS) -> área e índice. */
function areaES(nome: string): { area: AreaES; indice: number } | null {
  const m = /^(AI|I|Q)(\d+)$/.exec(nome);
  return m ? { area: m[1] as AreaES, indice: Number(m[2]) } : null;
}

/** Ordem das áreas na lista de E/S do programa: entradas digitais, analógicas, saídas. */
const ORDEM_AREA: Record<AreaES, number> = { I: 0, AI: 1, Q: 2 };

/** Tipos aceitos numa variável AT %IW: inteiros que comportam 0..27648 (INT, UINT, DINT, WORD...). */
const cabeAnalogica = (t: TipoElem) => (INTEIROS[t]?.max ?? 0) >= ESCALA_ANALOGICA;

function conversor(destino: TipoElem | 'ERRO'): ((v: any) => any) | null {
  if (destino === 'ERRO') return null;
  return ajustador(destino);
}

class Compilador {
  erros: ErroST[] = [];
  avisos: ErroST[] = [];
  simbolos = new Map<string, Simbolo>();
  ordem: Simbolo[] = [];
  usoES = new Map<string, UsoES>();
  profundidadeLaco = 0;
  /** Sinais lidos pela expressão em compilação (só quando o programa leva rastro). */
  private folhas: Folha[] | null = null;

  constructor(private comRastro = false) {}

  /** Compila uma expressão guardando quais sinais ela lê. */
  private observar<T>(compilar: () => T): [T, Folha[]] {
    if (!this.comRastro) return [compilar(), []];
    const anterior = this.folhas;
    const minhas: Folha[] = (this.folhas = []);
    try {
      return [compilar(), minhas];
    } finally {
      this.folhas = anterior;
    }
  }

  erro(pos: Pos, mensagem: string) {
    if (this.erros.length >= 60) return;
    this.erros.push({ linha: pos.linha, coluna: pos.coluna, mensagem, inicio: pos.inicio, fim: Math.max(pos.fim, pos.inicio + 1) });
  }

  aviso(pos: Pos, mensagem: string) {
    this.avisos.push({ linha: pos.linha, coluna: pos.coluna, mensagem, inicio: pos.inicio, fim: Math.max(pos.fim, pos.inicio + 1) });
  }

  private errado(): ExprC {
    return { tipo: 'ERRO', f: () => 0 };
  }

  private naoDeclarada(nome: string, pos: Pos): ExprC {
    const s = sugestao(nome, this.ordem.map((x) => x.nome));
    this.erro(pos, `variável '${nome}' não declarada${s ? ` — quis dizer '${s}'?` : ' (declare em VAR ... END_VAR)'}`);
    return this.errado();
  }

  private usar(area: AreaES, indice: number, nome: string, escrita: boolean) {
    const chave = `${area}${indice}`;
    let u = this.usoES.get(chave);
    if (!u) this.usoES.set(chave, (u = { area, indice, nomes: [], escrita: false }));
    if (!u.nomes.includes(nome)) u.nomes.push(nome);
    if (escrita) u.escrita = true;
  }

  // ---------------------------------------------------------------- declarações

  declarar(d: Declaracao) {
    // Tipo
    let tipo: TipoElem | null = null;
    let bloco: DefBloco | undefined;
    let vetor: { de: number; ate: number } | undefined;
    const tipoNome = d.tipo;
    const elem = tipoElementar(tipoNome);
    if (elem) tipo = elem;
    else if (BLOCOS[tipoNome]) bloco = BLOCOS[tipoNome];
    else {
      if (tipoNome === 'STRING' || tipoNome === 'WSTRING') this.erro(d.tipoPos, 'STRING ainda não é suportado neste CLP');
      else {
        const s = sugestao(tipoNome, [...Object.keys(BLOCOS), 'BOOL', 'INT', 'DINT', 'UINT', 'REAL', 'TIME', 'WORD', 'BYTE']);
        this.erro(d.tipoPos, `tipo '${tipoNome}' desconhecido${s ? ` — quis dizer ${s}?` : ' (use BOOL, INT, DINT, REAL, TIME, TON, CTU...)'}`);
      }
    }
    if (d.vetor) {
      if (bloco) {
        this.erro(d.tipoPos, `vetor de ${bloco.nome} ainda não é suportado: declare as instâncias uma a uma`);
        bloco = undefined;
      }
      const de = this.expr(d.vetor.de);
      const ate = this.expr(d.vetor.ate);
      if (typeof de.k !== 'number' || typeof ate.k !== 'number' || !ehInteiro(de.tipo) || !ehInteiro(ate.tipo)) {
        this.erro(d.vetor.de.pos, 'a faixa do vetor precisa de números inteiros constantes (ex.: ARRAY[0..9] OF INT)');
      } else if (ate.k < de.k) this.erro(d.vetor.ate.pos, `faixa do vetor invertida: ${de.k}..${ate.k}`);
      else if (ate.k - de.k + 1 > 10000) this.erro(d.vetor.ate.pos, 'vetor grande demais (máximo 10.000 elementos)');
      else vetor = { de: de.k, ate: ate.k };
    }
    if (d.endereco) {
      const analogica = d.endereco.area === 'AI';
      if (bloco || d.vetor) this.erro(d.endereco.pos, analogica ? 'AT em entrada analógica só vale para variável INT simples' : 'AT só vale para variável BOOL simples');
      else if (tipo && analogica && !cabeAnalogica(tipo)) {
        this.erro(d.tipoPos, `variável ligada em ${d.endereco.texto} precisa ser INT (a entrada analógica vale 0..${ESCALA_ANALOGICA}; DINT, UINT e WORD também servem)`);
      } else if (tipo && !analogica && tipo !== 'BOOL') {
        this.erro(d.tipoPos, `variável ligada em ${d.endereco.texto} precisa ser BOOL (%IX e %QX são digitais; entrada analógica é %IW0 : INT)`);
      }
      if (d.nomes.length > 1) this.erro(d.endereco.pos, 'AT liga um endereço a uma variável só');
      if (d.inicial) this.erro(d.endereco.pos, 'variável ligada a E/S (AT) não aceita valor inicial');
      if (d.constante) this.erro(d.endereco.pos, 'constante não pode ser ligada a E/S (AT)');
    }
    if (d.constante && !d.inicial) this.erro(d.nomes[0].pos, `constante '${d.nomes[0].nome}' precisa de valor inicial (ex.: ${d.nomes[0].nome} : INT := 10;)`);
    if (d.constante && bloco) this.erro(d.tipoPos, 'bloco não pode ser CONSTANT');

    // Valor inicial
    let valorInicial: Valor | undefined;
    let listaInicial: Valor[] | undefined;
    let blocoInicial: Record<string, Valor> | undefined;
    const ini = d.inicial;
    if (ini) {
      if (bloco) {
        if (ini.k !== 'bloco') this.erro(ini.k === 'expr' ? ini.expr.pos : ini.pos, `valor inicial de bloco é assim: (PT := T#2s)`);
        else {
          blocoInicial = {};
          for (const a of ini.args) {
            const c = campoDoBloco(bloco, a.nome);
            if (!c || c.saida) {
              this.erro(a.pos, `${bloco.nome} não tem a entrada '${a.nome}' (entradas: ${Object.keys(bloco.entradas).join(', ')})`);
              continue;
            }
            const v = this.constante(a.valor, c.tipo);
            if (v !== undefined) blocoInicial[a.nome] = v;
          }
        }
      } else if (vetor || d.vetor) {
        if (ini.k !== 'lista') this.erro(ini.k === 'expr' ? ini.expr.pos : ini.pos, 'vetor recebe uma lista: [1, 2, 3] ou [10(0)]');
        else if (tipo) {
          listaInicial = [];
          for (const item of ini.itens) {
            const v = this.constante(item.expr, tipo);
            for (let r = 0; r < Math.min(item.repetir, 10000); r++) listaInicial.push(v ?? valorPadrao(tipo));
          }
          if (vetor && listaInicial.length > vetor.ate - vetor.de + 1) {
            this.erro(ini.pos, `lista com ${listaInicial.length} valores para um vetor de ${vetor.ate - vetor.de + 1}`);
          }
        }
      } else if (ini.k !== 'expr') this.erro(ini.pos, 'lista de valores só serve para vetor (ARRAY)');
      else if (tipo) valorInicial = this.constante(ini.expr, tipo);
    }

    for (const n of d.nomes) {
      const chave = n.nome.toUpperCase();
      const reservado = areaES(chave);
      if (reservado) {
        const { area, indice } = reservado;
        this.erro(
          n.pos,
          area === 'AI'
            ? `'${n.nome}' é reservado para a entrada analógica ${chave} — use outro nome (ou "nome AT %IW${indice} : INT;")`
            : `'${n.nome}' é reservado para a ${area === 'I' ? 'entrada' : 'saída'} ${chave} — use outro nome (ou "nome AT %${area}X0.${indice} : BOOL;")`,
        );
        continue;
      }
      const anterior = this.simbolos.get(chave);
      if (anterior) {
        this.erro(n.pos, `'${n.nome}' já foi declarada na linha ${anterior.pos.linha}`);
        continue;
      }
      if (BLOCOS[chave] || buscarFuncao(chave) || tipoElementar(chave)) {
        this.erro(n.pos, `'${n.nome}' é nome de ${BLOCOS[chave] ? 'bloco' : buscarFuncao(chave) ? 'função' : 'tipo'} padrão: escolha outro nome`);
        continue;
      }
      const s: Simbolo = {
        nome: n.nome,
        chave,
        pos: n.pos,
        secao: d.secao,
        constante: d.constante,
        tipo,
        bloco,
        vetor,
        endereco: d.endereco && !bloco && !d.vetor ? { area: d.endereco.area, indice: d.endereco.indice, texto: d.endereco.texto } : undefined,
        valorInicial,
        listaInicial,
        blocoInicial,
        k: d.constante ? valorInicial : undefined,
      };
      if (!tipo && !bloco) continue; // tipo inválido já reportado
      this.simbolos.set(chave, s);
      this.ordem.push(s);
      if (s.endereco) this.usar(s.endereco.area, s.endereco.indice, s.nome, false);
    }
  }

  /** Avalia uma expressão constante para o tipo pedido (valor inicial, rótulo). */
  private constante(e: Expr, tipo: TipoElem): Valor | undefined {
    const c = this.expr(e);
    if (c.tipo === 'ERRO') return undefined;
    if (c.k === undefined) {
      this.erro(e.pos, 'o valor inicial precisa ser constante (número, TRUE/FALSE, T#2s...)');
      return undefined;
    }
    if (!this.checarAtribuicao(tipo, c, e.pos)) return undefined;
    const aj = ajustador(tipo);
    return aj && typeof c.k === 'number' ? aj(c.k) : c.k;
  }

  /** Confere se dá pra guardar a expressão no tipo. Reporta erro e devolve false se não. */
  private checarAtribuicao(destino: TipoElem | 'ERRO', v: ExprC, pos: Pos, contexto = ''): boolean {
    if (destino === 'ERRO' || v.tipo === 'ERRO') return true;
    if (!podeAtribuir(destino, v.tipo)) {
      this.erro(pos, `tipo incompatível${contexto}: não dá pra guardar ${nomeTipo(v.tipo)} em ${destino}${dicaConversao(destino, v.tipo)}`);
      return false;
    }
    if (typeof v.k === 'number' && ehInteiro(destino) && (v.tipo === 'INT_LIT' || v.tipo === destino) && !cabeNoTipo(destino, v.k)) {
      this.erro(pos, `valor ${v.k} fora da faixa de ${destino} (${faixa(destino)})`);
      return false;
    }
    return true;
  }

  // ---------------------------------------------------------------- expressões

  expr(e: Expr): ExprC {
    const r = this.exprSemRastro(e);
    if (this.folhas && r.tipo !== 'ERRO' && r.k === undefined && (e.k === 'nome' || e.k === 'endereco' || e.k === 'campo' || e.k === 'indice')) {
      this.folhas.push({ nome: nomeAlvo(e), pos: e.pos, f: r.f });
    }
    return r;
  }

  private exprSemRastro(e: Expr): ExprC {
    switch (e.k) {
      case 'int':
        return lit(e.valor, 'INT_LIT');
      case 'real':
        return lit(e.valor, 'REAL_LIT');
      case 'bool':
        return lit(e.valor, 'BOOL');
      case 'tempo':
        return lit(e.valor, 'TIME');
      case 'tipado': {
        const t = tipoElementar(e.tipo)!;
        if (t === 'BOOL') return lit(e.valor !== 0, 'BOOL');
        if (ehInteiro(t)) {
          if (!Number.isInteger(e.valor)) {
            this.erro(e.pos, `${t}# precisa de número inteiro`);
            return this.errado();
          }
          if (!cabeNoTipo(t, e.valor)) {
            this.erro(e.pos, `valor ${e.valor} fora da faixa de ${t} (${faixa(t)})`);
            return this.errado();
          }
        }
        return lit(e.valor, t);
      }
      case 'nome':
        return this.lerNome(e.nome, e.pos);
      case 'endereco':
        return this.lerEndereco(e.area, e.indice, e.texto);
      case 'campo':
        return this.lerCampo(e.base, e.basePos, e.campo, e.pos);
      case 'indice':
        return this.lerIndice(e.base, e.basePos, e.indice, e.pos);
      case 'unario':
        return this.unario(e.op, this.expr(e.arg), e.pos);
      case 'binario':
        return this.binario(e.op, this.expr(e.esq), this.expr(e.dir), e.pos);
      case 'chamada':
        return this.chamada(e.nome, e.args, e.pos);
    }
  }

  private lerNome(nome: string, pos: Pos): ExprC {
    const chave = nome.toUpperCase();
    const s = this.simbolos.get(chave);
    if (s) {
      if (s.bloco) {
        this.erro(pos, `'${nome}' é um bloco ${s.bloco.nome}: leia um campo, ex.: ${nome}.${s.bloco.visiveis[0]}`);
        return this.errado();
      }
      if (s.vetor) {
        this.erro(pos, `'${nome}' é um vetor: use ${nome}[i]`);
        return this.errado();
      }
      if (s.constante) return s.k === undefined ? this.errado() : lit(s.k, s.tipo!);
      if (s.endereco) return this.lerEndereco(s.endereco.area, s.endereco.indice, s.nome, s.tipo ?? undefined);
      const K = s.chave;
      return { tipo: s.tipo!, f: (c) => c.v[K] };
    }
    const es = areaES(chave);
    if (es) return this.lerEndereco(es.area, es.indice, chave);
    if (buscarFuncao(chave)) {
      this.erro(pos, `${nome} é uma função: use ${nome}(...)`);
      return this.errado();
    }
    if (BLOCOS[chave]) {
      this.erro(pos, `${chave} é um tipo de bloco: declare uma instância (ex.: t1 : ${chave};) e leia t1.${BLOCOS[chave].visiveis[0]}`);
      return this.errado();
    }
    return this.naoDeclarada(nome, pos);
  }

  /** `tipo`: o da variável AT (entrada analógica ligada num DINT lê como DINT); sem ele, INT/BOOL pela área. */
  private lerEndereco(area: AreaES, indice: number, nome: string, tipo?: TipoElem): ExprC {
    this.usar(area, indice, nome, false);
    // Entrada que não existe no CLP lê 0 / FALSE (o editor avisa pela quantidade do modelo).
    if (area === 'AI') return { tipo: tipo ?? 'INT', f: (c) => c.a[indice] ?? 0 };
    if (area === 'I') return { tipo: 'BOOL', f: (c) => c.e[indice] === true };
    return { tipo: 'BOOL', f: (c) => c.s[indice] === true };
  }

  private lerCampo(base: string, basePos: Pos, campo: string, pos: Pos): ExprC {
    const s = this.simbolos.get(base.toUpperCase());
    if (!s) return this.naoDeclarada(base, basePos);
    if (!s.bloco) {
      this.erro(pos, `'${base}' não é bloco: só blocos (TON, CTU...) têm campos como .${campo}`);
      return this.errado();
    }
    const c = campoDoBloco(s.bloco, campo);
    if (!c) {
      this.erro(pos, `${s.bloco.nome} não tem o campo '${campo}' (tem: ${[...Object.keys(s.bloco.entradas), ...Object.keys(s.bloco.saidas)].join(', ')})`);
      return this.errado();
    }
    if (!s.lido) s.lido = pos;
    const K = s.chave;
    return { tipo: c.tipo, f: (ctx) => ctx.v[K][campo] };
  }

  private acessoVetor(base: string, basePos: Pos, indiceExpr: Expr, pos: Pos): { s: Simbolo; idx: F } | null {
    const s = this.simbolos.get(base.toUpperCase());
    if (!s) {
      this.naoDeclarada(base, basePos);
      return null;
    }
    if (!s.vetor) {
      this.erro(pos, `'${base}' não é vetor (ARRAY)`);
      return null;
    }
    const i = this.expr(indiceExpr);
    if (i.tipo !== 'ERRO' && !ehInteiro(i.tipo)) {
      this.erro(indiceExpr.pos, `o índice do vetor precisa ser inteiro, mas é ${nomeTipo(i.tipo)}`);
      return null;
    }
    const { de, ate } = s.vetor;
    if (typeof i.k === 'number' && (i.k < de || i.k > ate)) {
      this.erro(indiceExpr.pos, `índice ${i.k} fora do vetor ${s.nome}[${de}..${ate}]`);
      return null;
    }
    const linha = pos.linha;
    const coluna = pos.coluna;
    const nome = s.nome;
    const fi = i.f;
    const idx: F = (c) => {
      const k = fi(c);
      if (k < de || k > ate) throw new ErroExecucao(linha, coluna, `índice ${k} fora do vetor ${nome}[${de}..${ate}]`);
      return k - de;
    };
    return { s, idx };
  }

  private lerIndice(base: string, basePos: Pos, indiceExpr: Expr, pos: Pos): ExprC {
    const a = this.acessoVetor(base, basePos, indiceExpr, pos);
    if (!a) return this.errado();
    const K = a.s.chave;
    const idx = a.idx;
    return { tipo: a.s.tipo!, f: (c) => c.v[K][idx(c)] };
  }

  private unario(op: '-' | '+' | 'NOT', a: ExprC, pos: Pos): ExprC {
    if (a.tipo === 'ERRO') return a;
    if (op === 'NOT') {
      if (a.tipo === 'BOOL') return dobrar({ tipo: 'BOOL', f: (c) => !a.f(c) }, a.k !== undefined ? [a.k] : null, (x) => !x);
      if (ehInteiro(a.tipo)) {
        const aj = a.tipo === 'INT_LIT' ? null : ajustador(a.tipo as TipoElem);
        const g = aj ? (x: number) => aj(~x) : (x: number) => ~x;
        return dobrar({ tipo: a.tipo, f: (c) => g(a.f(c)) }, a.k !== undefined ? [a.k] : null, (x) => g(x as number));
      }
      this.erro(pos, `NOT precisa de BOOL (ou inteiro, bit a bit), mas recebeu ${nomeTipo(a.tipo)}`);
      return this.errado();
    }
    if (!ehNumerico(a.tipo) && a.tipo !== 'TIME') {
      this.erro(pos, `sinal "${op}" precisa de número, mas recebeu ${nomeTipo(a.tipo)}${a.tipo === 'BOOL' ? ' (para inverter BOOL use NOT)' : ''}`);
      return this.errado();
    }
    if (op === '+') return a;
    return dobrar({ tipo: a.tipo, f: (c) => -a.f(c) }, a.k !== undefined ? [a.k] : null, (x) => -(x as number));
  }

  private binario(op: string, a: ExprC, b: ExprC, pos: Pos): ExprC {
    if (a.tipo === 'ERRO' || b.tipo === 'ERRO') return this.errado();
    const ta = a.tipo;
    const tb = b.tipo;
    const fa = a.f;
    const fb = b.f;
    const consts = a.k !== undefined && b.k !== undefined ? [a.k, b.k] : null;
    const linha = pos.linha;
    const coluna = pos.coluna;

    if (op === 'AND' || op === 'OR' || op === 'XOR') {
      if (ta === 'BOOL' && tb === 'BOOL') {
        if (op === 'AND') return dobrar({ tipo: 'BOOL', f: (c) => fa(c) && fb(c) }, consts, (x, y) => !!x && !!y);
        if (op === 'OR') return dobrar({ tipo: 'BOOL', f: (c) => fa(c) || fb(c) }, consts, (x, y) => !!x || !!y);
        return dobrar({ tipo: 'BOOL', f: (c) => fa(c) !== fb(c) }, consts, (x, y) => x !== y);
      }
      if (ehInteiro(ta) && ehInteiro(tb)) {
        const t = combinarNumericos(ta, tb);
        const aj = t === 'INT_LIT' ? (x: number) => x : ajustador(t as TipoElem)!;
        const g =
          op === 'AND' ? (x: number, y: number) => aj(x & y) : op === 'OR' ? (x: number, y: number) => aj(x | y) : (x: number, y: number) => aj(x ^ y);
        return dobrar({ tipo: t, f: (c) => g(fa(c), fb(c)) }, consts, (x, y) => g(x as number, y as number));
      }
      this.erro(pos, `${op} precisa de dois BOOL (ou dois inteiros, bit a bit), mas recebeu ${nomeTipo(ta)} e ${nomeTipo(tb)}`);
      return this.errado();
    }

    if (op === '=' || op === '<>' || op === '<' || op === '>' || op === '<=' || op === '>=') {
      const ok = (ehNumerico(ta) && ehNumerico(tb)) || (ta === 'TIME' && tb === 'TIME') || (ta === 'BOOL' && tb === 'BOOL');
      if (!ok) {
        const dica = (ta === 'TIME' && ehNumerico(tb)) || (tb === 'TIME' && ehNumerico(ta)) ? ' (escreva o tempo como T#2s)' : '';
        this.erro(pos, `não dá pra comparar ${nomeTipo(ta)} com ${nomeTipo(tb)}${dica}`);
        return this.errado();
      }
      const g: (x: any, y: any) => boolean =
        op === '='
          ? (x, y) => x === y
          : op === '<>'
            ? (x, y) => x !== y
            : op === '<'
              ? (x, y) => x < y
              : op === '>'
                ? (x, y) => x > y
                : op === '<='
                  ? (x, y) => x <= y
                  : (x, y) => x >= y;
      return dobrar({ tipo: 'BOOL', f: (c) => g(fa(c), fb(c)) }, consts, g);
    }

    if (op === '+' || op === '-') {
      if (ehNumerico(ta) && ehNumerico(tb)) {
        const t = combinarNumericos(ta, tb);
        if (op === '+') return dobrar({ tipo: t, f: (c) => fa(c) + fb(c) }, consts, (x, y) => (x as number) + (y as number));
        return dobrar({ tipo: t, f: (c) => fa(c) - fb(c) }, consts, (x, y) => (x as number) - (y as number));
      }
      if (ta === 'TIME' && tb === 'TIME') {
        if (op === '+') return dobrar({ tipo: 'TIME', f: (c) => fa(c) + fb(c) }, consts, (x, y) => (x as number) + (y as number));
        return dobrar({ tipo: 'TIME', f: (c) => fa(c) - fb(c) }, consts, (x, y) => (x as number) - (y as number));
      }
      const dica = ta === 'TIME' || tb === 'TIME' ? ' (some tempo com tempo: T#1s + T#500ms)' : ta === 'BOOL' || tb === 'BOOL' ? ' (BOOL não é número)' : '';
      this.erro(pos, `"${op}" não funciona entre ${nomeTipo(ta)} e ${nomeTipo(tb)}${dica}`);
      return this.errado();
    }

    if (op === '*') {
      if (ehNumerico(ta) && ehNumerico(tb)) {
        return dobrar({ tipo: combinarNumericos(ta, tb), f: (c) => fa(c) * fb(c) }, consts, (x, y) => (x as number) * (y as number));
      }
      if ((ta === 'TIME' && ehNumerico(tb)) || (tb === 'TIME' && ehNumerico(ta))) {
        return dobrar({ tipo: 'TIME', f: (c) => fa(c) * fb(c) }, consts, (x, y) => (x as number) * (y as number));
      }
      this.erro(pos, `"*" não funciona entre ${nomeTipo(ta)} e ${nomeTipo(tb)}`);
      return this.errado();
    }

    if (op === '/' || op === 'MOD') {
      const inteiro = ehInteiro(ta) && ehInteiro(tb);
      if (op === 'MOD' && !inteiro) {
        this.erro(pos, `MOD só funciona com inteiros, mas recebeu ${nomeTipo(ta)} e ${nomeTipo(tb)}`);
        return this.errado();
      }
      let t: TipoExpr;
      if (ehNumerico(ta) && ehNumerico(tb)) t = combinarNumericos(ta, tb);
      else if (ta === 'TIME' && ehNumerico(tb)) t = 'TIME';
      else {
        this.erro(pos, `"/" não funciona entre ${nomeTipo(ta)} e ${nomeTipo(tb)}`);
        return this.errado();
      }
      if (consts && b.k === 0 && (inteiro || op === 'MOD')) {
        this.erro(pos, 'divisão por zero');
        return this.errado();
      }
      if (inteiro || t === 'TIME') {
        const zero = () => {
          throw new ErroExecucao(linha, coluna, op === 'MOD' ? 'MOD por zero' : 'divisão por zero');
        };
        const g =
          op === 'MOD'
            ? (x: number, y: number) => (y === 0 ? zero() : x % y)
            : t === 'TIME' && !inteiro
              ? (x: number, y: number) => (y === 0 ? zero() : Math.trunc(x / y))
              : (x: number, y: number) => (y === 0 ? zero() : Math.trunc(x / y));
        return dobrar({ tipo: t, f: (c) => g(fa(c), fb(c)) }, consts, (x, y) => g(x as number, y as number));
      }
      return dobrar({ tipo: t, f: (c) => fa(c) / fb(c) }, consts, (x, y) => (x as number) / (y as number));
    }

    if (op === '**') {
      if (ehNumerico(ta) && ehNumerico(tb)) {
        const t: TipoExpr = ta === 'LREAL' || tb === 'LREAL' ? 'LREAL' : (ta === 'INT_LIT' || ta === 'REAL_LIT') && (tb === 'INT_LIT' || tb === 'REAL_LIT') ? 'REAL_LIT' : 'REAL';
        return dobrar({ tipo: t, f: (c) => Math.pow(fa(c), fb(c)) }, consts, (x, y) => Math.pow(x as number, y as number));
      }
      this.erro(pos, `"**" precisa de números, mas recebeu ${nomeTipo(ta)} e ${nomeTipo(tb)}`);
      return this.errado();
    }
    this.erro(pos, `operador "${op}" desconhecido`);
    return this.errado();
  }

  private chamada(nome: string, argsExpr: Expr[], pos: Pos): ExprC {
    const def = buscarFuncao(nome);
    if (!def) {
      const s = this.simbolos.get(nome);
      if (s?.bloco) this.erro(pos, `blocos não são chamados dentro de expressões: chame ${s.nome}(...); como comando e leia ${s.nome}.${s.bloco.visiveis[0]}`);
      else if (BLOCOS[nome]) this.erro(pos, `${nome} é um bloco: declare uma instância (ex.: t1 : ${nome};) e chame t1(...); como comando`);
      else {
        const sug = sugestao(nome, ['ABS', 'SQRT', 'MIN', 'MAX', 'LIMIT', 'SEL', 'MUX', 'EXPT', 'TRUNC', 'INT_TO_REAL', 'REAL_TO_INT', 'SHL', 'SHR']);
        this.erro(pos, `função '${nome}' não existe${sug ? ` — quis dizer ${sug}?` : ''}`);
      }
      return this.errado();
    }
    if (argsExpr.length < def.min || argsExpr.length > def.max) {
      const qtd = def.min === def.max ? `${def.min}` : def.max > 3 ? `pelo menos ${def.min}` : `de ${def.min} a ${def.max}`;
      this.erro(pos, `${def.nome} recebe ${qtd} valor${def.max > 1 ? 'es' : ''}, mas veio ${argsExpr.length}: ${def.assinatura}`);
      return this.errado();
    }
    const args = argsExpr.map((a) => this.expr(a));
    const tipos = args.map((a) => a.tipo);
    if (tipos.includes('ERRO')) return this.errado();
    const t = def.tipar(tipos);
    if (typeof t === 'object') {
      this.erro(pos, t.erro);
      return this.errado();
    }
    const g = def.gerar(tipos, t);
    const fs = args.map((a) => a.f);
    let f: F;
    if (fs.length === 1) {
      const [a0] = fs;
      f = (c) => g(a0(c));
    } else if (fs.length === 2) {
      const [a0, a1] = fs;
      f = (c) => g(a0(c), a1(c));
    } else if (fs.length === 3) {
      const [a0, a1, a2] = fs;
      f = (c) => g(a0(c), a1(c), a2(c));
    } else f = (c) => g(...fs.map((x) => x(c)));
    if (args.every((a) => a.k !== undefined)) {
      const k = g(...args.map((a) => a.k!));
      return { tipo: t, f: () => k, k };
    }
    return { tipo: t, f };
  }

  // ---------------------------------------------------------------- comandos

  /** Destino de uma atribuição: tipo e função que grava. null = erro já reportado. */
  private destino(alvo: Alvo, operacao = 'receber valor'): { tipo: TipoElem | 'ERRO'; set: (c: Ctx, v: any) => void } | null {
    if (alvo.k === 'endereco') return this.destinoES(alvo.area, alvo.indice, alvo.texto, alvo.pos);
    if (alvo.k === 'nome') {
      const chave = alvo.nome.toUpperCase();
      const s = this.simbolos.get(chave);
      if (!s) {
        const es = areaES(chave);
        if (es) return this.destinoES(es.area, es.indice, chave, alvo.pos);
        this.naoDeclarada(alvo.nome, alvo.pos);
        return null;
      }
      if (s.constante) {
        this.erro(alvo.pos, `'${s.nome}' é constante (VAR CONSTANT): não pode ${operacao}`);
        return null;
      }
      if (s.bloco) {
        this.erro(alvo.pos, `'${s.nome}' é um bloco ${s.bloco.nome}: chame ${s.nome}(${Object.keys(s.bloco.entradas)[0]} := ...); ou atribua um campo (${s.nome}.${Object.keys(s.bloco.entradas)[0]} := ...)`);
        return null;
      }
      if (s.vetor) {
        this.erro(alvo.pos, `'${s.nome}' é um vetor: atribua um elemento, ex.: ${s.nome}[${s.vetor.de}] := ...`);
        return null;
      }
      if (s.endereco) {
        if (s.endereco.area !== 'Q') {
          this.erro(alvo.pos, `'${s.nome}' está ligada na ${s.endereco.area === 'AI' ? 'entrada analógica' : 'entrada'} ${s.endereco.texto}: só dá pra ler`);
          return null;
        }
        return this.destinoES('Q', s.endereco.indice, s.nome, alvo.pos);
      }
      const K = s.chave;
      return { tipo: s.tipo!, set: (c, v) => (c.v[K] = v) };
    }
    if (alvo.k === 'campo') {
      const s = this.simbolos.get(alvo.base.toUpperCase());
      if (!s) {
        this.naoDeclarada(alvo.base, alvo.basePos);
        return null;
      }
      if (!s.bloco) {
        this.erro(alvo.pos, `'${alvo.base}' não é bloco: só blocos (TON, CTU...) têm campos`);
        return null;
      }
      const c = campoDoBloco(s.bloco, alvo.campo);
      if (!c) {
        this.erro(alvo.pos, `${s.bloco.nome} não tem a entrada '${alvo.campo}' (entradas: ${Object.keys(s.bloco.entradas).join(', ')})`);
        return null;
      }
      if (c.saida) {
        this.erro(alvo.pos, `${s.nome}.${alvo.campo} é saída do ${s.bloco.nome}: só dá pra ler`);
        return null;
      }
      const K = s.chave;
      const campo = alvo.campo;
      return { tipo: c.tipo, set: (ctx, v) => (ctx.v[K][campo] = v) };
    }
    // vetor
    const a = this.acessoVetor(alvo.base, alvo.basePos, alvo.indice, alvo.pos);
    if (!a) return null;
    if (a.s.constante) {
      this.erro(alvo.pos, `'${a.s.nome}' é constante: não pode ${operacao}`);
      return null;
    }
    const K = a.s.chave;
    const idx = a.idx;
    return { tipo: a.s.tipo!, set: (c, v) => (c.v[K][idx(c)] = v) };
  }

  private destinoES(area: AreaES, indice: number, nome: string, pos: Pos) {
    if (area === 'AI') {
      this.erro(pos, `${nome} é uma entrada analógica: só dá pra ler (este CLP não tem saída analógica)`);
      return null;
    }
    if (area === 'I') {
      this.erro(pos, `${nome} é uma entrada: só dá pra ler (as saídas são Q0, Q1...)`);
      return null;
    }
    this.usar('Q', indice, nome, true);
    return {
      tipo: 'BOOL' as const,
      set: (c: Ctx, v: any) => {
        if (indice < c.s.length) c.s[indice] = v;
      },
    };
  }

  private condicao(e: Expr, onde: string): F {
    const [c, folhas] = this.observar(() => this.expr(e));
    if (c.tipo !== 'BOOL' && c.tipo !== 'ERRO') {
      const dica = ehNumerico(c.tipo) ? ' (ex.: x > 0)' : '';
      this.erro(e.pos, `a condição do ${onde} precisa ser BOOL, mas é ${nomeTipo(c.tipo)}${dica}`);
    }
    return this.anotarCondicao(c.f, e.pos, folhas);
  }

  /** Condição (IF, WHILE, seletor do CASE...) que se anota no rastro cada vez que é avaliada. */
  private anotarCondicao(f: F, pos: Pos, folhas: Folha[]): F {
    if (!this.comRastro) return f;
    return (c) => {
      const leituras = lerFolhas(c, folhas);
      const valor = f(c);
      anotar(c, { tipo: 'condicao', linha: pos.linha, inicio: pos.inicio, fim: pos.fim, leituras, valor });
      return valor;
    };
  }

  /** Lê o valor atual do alvo de uma atribuição, para o rastro mostrar o "antes". */
  private leitorDoAlvo(alvo: Alvo): F {
    if (alvo.k === 'endereco') return (c) => c.s[alvo.indice] === true;
    if (alvo.k === 'nome') {
      const chave = alvo.nome.toUpperCase();
      const saida = this.simbolos.get(chave)?.endereco ?? (this.simbolos.has(chave) ? null : areaES(chave));
      return saida ? (c) => c.s[saida.indice] === true : (c) => c.v[chave];
    }
    if (alvo.k === 'campo') {
      const chave = alvo.base.toUpperCase();
      return (c) => c.v[chave][alvo.campo];
    }
    return () => undefined;
  }

  lista(cmds: Cmd[]): S {
    const fs = cmds.map((c) => this.cmd(c)).filter((f): f is S => f !== null);
    const n = fs.length;
    if (n === 0) return () => SEGUE;
    if (n === 1) return fs[0];
    if (n === 2) {
      const [a, b] = fs;
      return (c) => a(c) || b(c);
    }
    return (c) => {
      for (let i = 0; i < n; i++) {
        const r = fs[i](c);
        if (r) return r;
      }
      return SEGUE;
    };
  }

  private cmd(cmd: Cmd): S | null {
    switch (cmd.k) {
      case 'atrib': {
        const [v, folhas] = this.observar(() => this.expr(cmd.valor));
        const d = this.destino(cmd.alvo);
        if (!d) return null;
        if (!this.checarAtribuicao(d.tipo, v, cmd.valor.pos)) return null;
        const aj = conversor(d.tipo);
        const set = d.set;
        const f = v.f;
        if (this.comRastro) {
          const antesDe = this.leitorDoAlvo(cmd.alvo);
          const destino = nomeAlvo(cmd.alvo);
          const { linha, inicio, fim } = cmd.pos;
          return (c) => {
            const leituras = lerFolhas(c, folhas);
            const antes = antesDe(c);
            const valor = aj ? aj(f(c)) : f(c);
            set(c, valor);
            anotar(c, { tipo: 'atribuicao', linha, inicio, fim, leituras, destino, antes, valor });
            return SEGUE;
          };
        }
        if (aj) return (c) => (set(c, aj(f(c))), SEGUE);
        return (c) => (set(c, f(c)), SEGUE);
      }
      case 'bloco':
        return this.chamarBloco(cmd);
      case 'if': {
        if (cmd.ramos.length === 0 && !cmd.senao) return null;
        const ramos = cmd.ramos.map((r) => [this.condicao(r.cond, 'IF'), this.lista(r.corpo)] as const);
        const senao = cmd.senao ? this.lista(cmd.senao) : null;
        if (ramos.length === 1) {
          const [cond, corpo] = ramos[0];
          return senao ? (c) => (cond(c) ? corpo(c) : senao(c)) : (c) => (cond(c) ? corpo(c) : SEGUE);
        }
        return (c) => {
          for (const [cond, corpo] of ramos) if (cond(c)) return corpo(c);
          return senao ? senao(c) : SEGUE;
        };
      }
      case 'case':
        return this.cmdCase(cmd);
      case 'for':
        return this.cmdFor(cmd);
      case 'while': {
        const cond = this.condicao(cmd.cond, 'WHILE');
        this.profundidadeLaco++;
        const corpo = this.lista(cmd.corpo);
        this.profundidadeLaco--;
        const guarda = this.guardaLaco(cmd.pos);
        return (c) => {
          while (cond(c)) {
            if (++c.voltas > LIMITE_VOLTAS) guarda();
            const r = corpo(c);
            if (r === SAIR) break;
            if (r === RETORNAR) return RETORNAR;
          }
          return SEGUE;
        };
      }
      case 'repeat': {
        this.profundidadeLaco++;
        const corpo = this.lista(cmd.corpo);
        this.profundidadeLaco--;
        const cond = this.condicao(cmd.cond, 'UNTIL');
        const guarda = this.guardaLaco(cmd.pos);
        return (c) => {
          for (;;) {
            if (++c.voltas > LIMITE_VOLTAS) guarda();
            const r = corpo(c);
            if (r === SAIR) break;
            if (r === RETORNAR) return RETORNAR;
            if (cond(c)) break;
          }
          return SEGUE;
        };
      }
      case 'exit':
      case 'continue':
        if (this.profundidadeLaco === 0) {
          this.erro(cmd.pos, `${cmd.k.toUpperCase()} fora de laço (só vale dentro de FOR, WHILE ou REPEAT)`);
          return null;
        }
        return this.anotarControle(cmd.pos, cmd.k === 'exit' ? SAIR : CONTINUAR);
      case 'return':
        return this.anotarControle(cmd.pos, RETORNAR);
    }
  }

  private anotarControle({ linha, inicio, fim }: Pos, r: number): S {
    if (!this.comRastro) return () => r;
    return (c) => (anotar(c, { tipo: 'controle', linha, inicio, fim, leituras: [] }), r);
  }

  private guardaLaco(pos: Pos) {
    return () => {
      throw new ErroExecucao(
        pos.linha,
        pos.coluna,
        `o laço da linha ${pos.linha} passou de ${LIMITE_VOLTAS.toLocaleString('pt-BR')} voltas num só ciclo — o CLP parou para não travar. Confira a condição de saída do laço.`,
      );
    };
  }

  private chamarBloco(cmd: Extract<Cmd, { k: 'bloco' }>): S | null {
    const chave = cmd.nome.toUpperCase();
    const s = this.simbolos.get(chave);
    if (!s) {
      if (BLOCOS[chave]) this.erro(cmd.nomePos, `${chave} é o tipo do bloco: declare uma instância em VAR (ex.: t1 : ${chave};) e chame t1(...)`);
      else if (buscarFuncao(chave)) this.erro(cmd.pos, `o resultado de ${cmd.nome}(...) precisa ir para uma variável: x := ${cmd.nome}(...);`);
      else this.naoDeclarada(cmd.nome, cmd.nomePos);
      return null;
    }
    if (!s.bloco) {
      this.erro(cmd.nomePos, `'${s.nome}' é ${descreverTipo(s)}, não bloco: só blocos como TON e CTU podem ser chamados`);
      return null;
    }
    s.chamado = true;
    const def = s.bloco;
    const entradas: [string, F][] = [];
    const folhas: Folha[] = [];
    const saidas: [string, (c: Ctx, v: any) => void][] = [];
    const vistos = new Set<string>();
    let ok = true;
    for (const a of cmd.args) {
      if (vistos.has(a.nome)) {
        this.erro(a.pos, `'${a.nome}' repetido na chamada de ${s.nome}`);
        ok = false;
        continue;
      }
      vistos.add(a.nome);
      const campo = campoDoBloco(def, a.nome);
      if (!campo) {
        const lista = a.valor ? Object.keys(def.entradas) : Object.keys(def.saidas);
        this.erro(a.pos, `${def.nome} não tem ${a.valor ? 'a entrada' : 'a saída'} '${a.nome}' (${a.valor ? 'entradas' : 'saídas'}: ${lista.join(', ')})`);
        ok = false;
        continue;
      }
      if (a.valor) {
        if (campo.saida) {
          this.erro(a.pos, `${a.nome} é saída do ${def.nome}: use ${a.nome} => variavel`);
          ok = false;
          continue;
        }
        const valorArg = a.valor;
        const [v, lidas] = this.observar(() => this.expr(valorArg));
        folhas.push(...lidas);
        if (!this.checarAtribuicao(campo.tipo, v, a.valor.pos, ` em ${a.nome}`)) {
          ok = false;
          continue;
        }
        const aj = ajustador(campo.tipo);
        const f = v.f;
        entradas.push([a.nome, aj ? (c) => aj(f(c)) : f]);
      } else if (a.saida) {
        if (!campo.saida) {
          this.erro(a.pos, `${a.nome} é entrada do ${def.nome}: use ${a.nome} := valor`);
          ok = false;
          continue;
        }
        const d = this.destino(a.saida);
        if (!d) {
          ok = false;
          continue;
        }
        if (d.tipo !== 'ERRO' && !podeAtribuir(d.tipo, campo.tipo)) {
          this.erro(a.saida.pos, `tipo incompatível: ${s.nome}.${a.nome} é ${campo.tipo} e não cabe em ${d.tipo}`);
          ok = false;
          continue;
        }
        saidas.push([a.nome, d.set]);
      }
    }
    if (!ok) return null;
    const K = s.chave;
    const executar = def.executar;
    if (this.comRastro) {
      const { linha, inicio, fim } = cmd.pos;
      return (c) => {
        const i = c.v[K] as Instancia;
        const leituras = lerFolhas(c, folhas);
        for (const [nome, f] of entradas) i[nome] = f(c);
        executar(i, c.agora);
        for (const [nome, set] of saidas) set(c, i[nome]);
        const campos: Record<string, number | boolean> = {};
        for (const v of def.visiveis) campos[v] = i[v] as number | boolean;
        anotar(c, { tipo: 'bloco', linha, inicio, fim, leituras, destino: s.nome, campos });
        return SEGUE;
      };
    }
    return (c) => {
      const i = c.v[K] as Instancia;
      for (let k = 0; k < entradas.length; k++) i[entradas[k][0]] = entradas[k][1](c);
      executar(i, c.agora);
      for (let k = 0; k < saidas.length; k++) saidas[k][1](c, i[saidas[k][0]]);
      return SEGUE;
    };
  }

  private cmdCase(cmd: Extract<Cmd, { k: 'case' }>): S | null {
    const [sel, folhas] = this.observar(() => this.expr(cmd.sel));
    if (sel.tipo !== 'ERRO' && !ehInteiro(sel.tipo)) {
      this.erro(cmd.sel.pos, `o seletor do CASE precisa ser inteiro, mas é ${nomeTipo(sel.tipo)}${sel.tipo === 'BOOL' ? ' (para BOOL use IF)' : ''}`);
    }
    const unicos = new Map<number, { indice: number; linha: number }>();
    const faixas: { de: number; ate: number; indice: number; linha: number }[] = [];
    const corpos: S[] = [];
    const valorRotulo = (e: Expr): number | null => {
      const c = this.expr(e);
      if (c.tipo === 'ERRO') return null;
      if (typeof c.k !== 'number' || !ehInteiro(c.tipo)) {
        this.erro(e.pos, 'rótulo do CASE precisa ser um número inteiro constante');
        return null;
      }
      return c.k;
    };
    cmd.casos.forEach((caso, indice) => {
      for (const r of caso.rotulos) {
        const de = valorRotulo(r.de);
        if (de === null) continue;
        if (r.ate) {
          const ate = valorRotulo(r.ate);
          if (ate === null) continue;
          if (ate < de) {
            this.erro(r.ate.pos, `faixa invertida no CASE: ${de}..${ate}`);
            continue;
          }
          const choque = faixas.find((f) => f.de <= ate && de <= f.ate) ?? [...unicos.entries()].find(([v]) => v >= de && v <= ate)?.[1];
          if (choque) this.erro(r.de.pos, `a faixa ${de}..${ate} repete valores já usados no CASE (linha ${choque.linha})`);
          faixas.push({ de, ate, indice, linha: r.de.pos.linha });
        } else {
          const choque = unicos.get(de) ?? faixas.find((f) => de >= f.de && de <= f.ate);
          if (choque) this.erro(r.de.pos, `rótulo ${de} repetido no CASE (já usado na linha ${choque.linha})`);
          else unicos.set(de, { indice, linha: r.de.pos.linha });
        }
      }
      corpos.push(this.lista(caso.corpo));
    });
    const senao = cmd.senao ? this.lista(cmd.senao) : null;
    const mapa = new Map<number, number>([...unicos.entries()].map(([v, x]) => [v, x.indice]));
    const fs = this.anotarCondicao(sel.f, cmd.sel.pos, folhas);
    return (c) => {
      const x = fs(c);
      let k = mapa.get(x);
      if (k === undefined) {
        for (let i = 0; i < faixas.length; i++) {
          const f = faixas[i];
          if (x >= f.de && x <= f.ate) {
            k = f.indice;
            break;
          }
        }
      }
      if (k !== undefined) return corpos[k](c);
      return senao ? senao(c) : SEGUE;
    };
  }

  private cmdFor(cmd: Extract<Cmd, { k: 'for' }>): S | null {
    const s = this.simbolos.get(cmd.var.toUpperCase());
    let ok = true;
    if (!s) {
      this.naoDeclarada(cmd.var, cmd.varPos);
      ok = false;
    } else if (s.bloco || s.vetor || s.endereco || s.constante || !s.tipo || !ehInteiro(s.tipo)) {
      this.erro(cmd.varPos, `a variável do FOR precisa ser inteira (INT, DINT...) e comum, mas '${s.nome}' é ${s.constante ? 'constante' : descreverTipo(s)}`);
      ok = false;
    }
    const ini = this.expr(cmd.ini);
    const fim = this.expr(cmd.fim);
    const passo = cmd.passo ? this.expr(cmd.passo) : lit(1, 'INT_LIT');
    for (const [e, x] of [
      [cmd.ini, ini],
      [cmd.fim, fim],
      [cmd.passo, passo],
    ] as const) {
      if (e && x.tipo !== 'ERRO' && !ehInteiro(x.tipo)) {
        this.erro(e.pos, `o FOR precisa de valores inteiros, mas recebeu ${nomeTipo(x.tipo)}`);
        ok = false;
      }
    }
    if (cmd.passo && passo.k === 0) {
      this.erro(cmd.passo.pos, 'passo 0 no FOR faz um laço infinito');
      ok = false;
    }
    this.profundidadeLaco++;
    const corpo = this.lista(cmd.corpo);
    this.profundidadeLaco--;
    if (!ok || !s) return null;
    const K = s.chave;
    const aj = ajustador(s.tipo!)!;
    const fi = ini.f;
    const ff = fim.f;
    const fp = passo.f;
    const guarda = this.guardaLaco(cmd.pos);
    const anota = this.comRastro;
    const linha = cmd.pos.linha;
    const coluna = cmd.pos.coluna;
    return (c) => {
      const v = c.v;
      v[K] = aj(fi(c));
      const limite = ff(c);
      const p = fp(c);
      if (p === 0) throw new ErroExecucao(linha, coluna, 'passo 0 no FOR (laço infinito)');
      for (;;) {
        const i = v[K];
        if (p > 0 ? i > limite : i < limite) return SEGUE;
        if (anota) anotar(c, { tipo: 'condicao', linha, inicio: cmd.varPos.inicio, fim: cmd.varPos.fim, leituras: [], destino: s.nome, valor: i });
        if (++c.voltas > LIMITE_VOLTAS) guarda();
        const r = corpo(c);
        if (r === SAIR) return SEGUE;
        if (r === RETORNAR) return RETORNAR;
        v[K] = aj(v[K] + p);
      }
    };
  }

  compilar(ast: ReturnType<typeof analisar>): ProgramaCompilado {
    for (const d of ast.declaracoes) this.declarar(d);
    const corpo = this.lista(ast.corpo);
    for (const s of this.ordem) {
      if (s.bloco && s.lido && !s.chamado) {
        this.aviso(s.lido, `o bloco '${s.nome}' nunca é chamado: ${s.nome}.${s.bloco.visiveis[0]} não vai mudar (chame ${s.nome}(...); a cada ciclo)`);
      }
    }
    const es = [...this.usoES.values()].sort((a, b) => ORDEM_AREA[a.area] - ORDEM_AREA[b.area] || a.indice - b.indice);
    return new ProgramaCompilado(this.ordem, corpo, es, this.avisos, ast.nome);
  }
}

/** Como o alvo aparece no fonte: motor, t1.Q, %QX0.0, pecas[i]. */
function nomeAlvo(a: Alvo): string {
  if (a.k === 'nome') return a.nome;
  if (a.k === 'endereco') return a.texto;
  if (a.k === 'campo') return `${a.base}.${a.campo}`;
  return `${a.base}[...]`;
}

function lerFolhas(c: Ctx, folhas: Folha[]): LeituraRastro[] {
  if (!c.rastro || c.rastro.cortado) return [];
  const saida: LeituraRastro[] = [];
  for (const { nome, pos, f } of folhas) {
    try {
      saida.push({ nome, valor: f(c), inicio: pos.inicio, fim: pos.fim });
    } catch {
      // Índice fora do vetor: quem reporta é a execução de verdade, logo em seguida.
    }
  }
  return saida;
}

function anotar(c: Ctx, p: PassoRastro) {
  const r = c.rastro;
  if (!r) return;
  if (r.passos.length >= LIMITE_PASSOS) r.cortado = true;
  else r.passos.push(p);
}

function lit(v: Valor, tipo: TipoExpr): ExprC {
  return { tipo, f: () => v, k: v };
}

/** Se todos os operandos são constantes, calcula já (e guarda em k). */
function dobrar(r: ExprC, consts: Valor[] | null, g: (...v: Valor[]) => Valor): ExprC {
  if (!consts) return r;
  try {
    const k = g(...consts);
    return { tipo: r.tipo, f: () => k, k };
  } catch {
    return r;
  }
}

export function paraErroST(e: unknown): ErroST {
  if (e instanceof ErroCompilacao) return { linha: e.linha, coluna: e.coluna, mensagem: e.message, inicio: e.inicio, fim: e.fim };
  if (e instanceof RangeError) return { linha: 1, coluna: 1, mensagem: 'programa aninhado demais (parênteses ou blocos demais um dentro do outro)' };
  return { linha: 1, coluna: 1, mensagem: `erro interno do compilador: ${(e as Error)?.message ?? e}` };
}

export function compilar(fonte: string, opcoes: OpcoesCompilacao = {}): { ok: true; programa: ProgramaCompilado } | { ok: false; erros: ErroST[] } {
  let ast;
  try {
    ast = analisar(fonte);
  } catch (e) {
    return { ok: false, erros: [paraErroST(e)] };
  }
  const c = new Compilador(opcoes.rastro === true);
  let programa: ProgramaCompilado;
  try {
    programa = c.compilar(ast);
  } catch (e) {
    return { ok: false, erros: [paraErroST(e)] };
  }
  if (c.erros.length) {
    c.erros.sort((a, b) => a.linha - b.linha || a.coluna - b.coluna);
    return { ok: false, erros: c.erros };
  }
  return { ok: true, programa };
}

// ---------------------------------------------------------------- execução

function valorInicial(s: Simbolo): unknown {
  if (s.bloco) return { ...s.bloco.criar(), ...(s.blocoInicial ?? {}), _tipo: s.bloco.nome };
  if (s.vetor) {
    const n = s.vetor.ate - s.vetor.de + 1;
    const arr = new Array(n).fill(valorPadrao(s.tipo!));
    s.listaInicial?.forEach((v, i) => i < n && (arr[i] = v));
    return arr;
  }
  return s.valorInicial ?? valorPadrao(s.tipo!);
}

function compativel(s: Simbolo, atual: unknown): boolean {
  if (atual === undefined || atual === null) return false;
  if (s.bloco) return typeof atual === 'object' && !Array.isArray(atual) && (atual as Instancia)._tipo === s.bloco.nome;
  const tipoJs = s.tipo === 'BOOL' ? 'boolean' : 'number';
  if (s.vetor) return Array.isArray(atual) && atual.length === s.vetor.ate - s.vetor.de + 1 && typeof atual[0] === tipoJs;
  return typeof atual === tipoJs;
}

/** Garante que a memória tem todas as variáveis do programa (mantém os valores das que já existiam). */
export function prepararMemoria(p: ProgramaCompilado, m: MemoriaCLP) {
  const v = m.variaveis;
  if (v.$programa === p.id) return;
  for (const s of p.simbolos) {
    if (s.constante || s.endereco) continue;
    if (!compativel(s, v[s.chave])) v[s.chave] = valorInicial(s);
  }
  v.$programa = p.id;
  if (typeof v.$tempo !== 'number') v.$tempo = 0;
}

export function executarCiclo(p: ProgramaCompilado, m: MemoriaCLP, dtMs: number, rastro: Rastro | null = null) {
  if (rastro) {
    rastro.passos = [];
    rastro.cortado = false;
  }
  if (m.erro) {
    // CLP em STOP por erro de execução: só volta com um programa novo (recompilado).
    if (m.variaveis.$programa === p.id) return;
    m.erro = undefined;
  }
  prepararMemoria(p, m);
  const v = m.variaveis;
  const dt = Number.isFinite(dtMs) && dtMs > 0 ? dtMs : 0;
  const agora = (v.$tempo as number) + dt;
  v.$tempo = agora;
  const c: Ctx = { v, e: m.entradas, s: m.saidas, a: m.analogicas ?? [], agora, voltas: 0, rastro };
  try {
    p.executar(c);
  } catch (e) {
    const linha = e instanceof ErroExecucao ? e.linha : 1;
    const coluna = e instanceof ErroExecucao ? e.coluna : 1;
    m.erro = { linha, coluna, mensagem: e instanceof ErroExecucao ? e.message : `erro interno: ${(e as Error)?.message ?? e}` };
    for (let i = 0; i < m.saidas.length; i++) m.saidas[i] = false;
  }
}

export function lerVariaveis(p: ProgramaCompilado, m: MemoriaCLP): Record<string, number | boolean> {
  prepararMemoria(p, m);
  const v = m.variaveis;
  const saida: Record<string, number | boolean> = {};
  for (const s of p.simbolos) {
    if (s.constante) continue;
    if (s.endereco) {
      const { area, indice } = s.endereco;
      saida[s.nome] = area === 'AI' ? (m.analogicas?.[indice] ?? 0) : (area === 'I' ? m.entradas : m.saidas)[indice] === true;
    } else if (s.bloco) {
      const inst = v[s.chave] as Instancia;
      for (const c of s.bloco.visiveis) saida[`${s.nome}.${c}`] = inst[c] as number | boolean;
    } else if (s.vetor) {
      const arr = v[s.chave] as Valor[];
      for (let i = 0; i < Math.min(arr.length, 32); i++) saida[`${s.nome}[${s.vetor.de + i}]`] = arr[i];
    } else saida[s.nome] = v[s.chave] as Valor;
  }
  return saida;
}

export { concretizar, ehReal };
