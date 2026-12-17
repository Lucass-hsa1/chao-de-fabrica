// Ladder (diagrama de contatos) como dados: cada linha é uma série de contatos ou grupos em paralelo e termina
// numa saída. O Ladder não tem executor próprio: vira Texto Estruturado e roda no mesmo motor. Assim existe uma
// semântica só, e o texto gerado é o que o "Por dentro" mostra.

import { formatarTempo } from './tiposST.ts';

export interface Contato {
  k: 'contato';
  id: string;
  /** Sinal lido (variável ou saída de bloco, ex.: tempo1.Q). null = ainda não escolhido. */
  sinal: string | null;
  /** Contato NF (--|/|--): conduz quando o sinal está desligado. */
  negado: boolean;
  /** Com limite, o contato compara: conduz quando sinal >= limite (negado: sinal < limite). Para entrada analógica. */
  limite?: number;
}

export interface Paralelo {
  k: 'paralelo';
  id: string;
  /** Ramos em paralelo, cada um com contatos em série. */
  ramos: Contato[][];
}

export type ElementoLadder = Contato | Paralelo;

/** ( ) bobina comum, (S) liga e mantém, (R) desliga e mantém. */
export interface Bobina {
  k: 'bobina' | 'set' | 'reset';
  sinal: string | null;
}

export interface Temporizador {
  k: 'temporizador';
  bloco: 'TON' | 'TOF' | 'TP';
  nome: string;
  ptMs: number;
}

export interface Contador {
  k: 'contador';
  nome: string;
  pv: number;
  /** Sinal que zera a contagem. */
  reset: string | null;
}

/** Detector de borda (R_TRIG): nome.Q liga por um ciclo só, quando a linha passa de desligada para ligada. */
export interface Borda {
  k: 'borda';
  nome: string;
}

export type SaidaLadder = Bobina | Temporizador | Contador | Borda;

export const ehBobina = (s: SaidaLadder): s is Bobina => s.k === 'bobina' || s.k === 'set' || s.k === 'reset';

export interface LinhaLadder {
  id: string;
  serie: ElementoLadder[];
  saida: SaidaLadder;
}

export interface SinalLadder {
  nome: string;
  /** %IX0.0, %QX0.1... Sem endereço = memória interna. */
  endereco?: string;
  /** Padrão BOOL. Entrada analógica (%IW) é INT. */
  tipo?: 'BOOL' | 'INT';
}

export interface ProgramaLadder {
  nome: string;
  sinais: SinalLadder[];
  linhas: LinhaLadder[];
}

export interface ErroLadder {
  /** Posição da linha do Ladder (0 = primeira). */
  linha: number;
  /** id do contato com problema; sem ele o problema é na saída. */
  contato?: string;
  mensagem: string;
}

export type ResultadoLadder =
  | { ok: true; fonte: string; /** Linha do Texto Estruturado (1 = primeira) onde começa cada linha do Ladder. */ linhasST: number[]; avisos: ErroLadder[] }
  | { ok: false; erros: ErroLadder[] };

export function contatosDe(linha: LinhaLadder): Contato[] {
  return linha.serie.flatMap((e) => (e.k === 'contato' ? [e] : e.ramos.flat()));
}

const textoContato = (c: Contato) =>
  c.limite !== undefined ? `(${c.sinal} ${c.negado ? '<' : '>='} ${c.limite})` : c.negado ? `NOT ${c.sinal}` : c.sinal!;
const textoSerie = (cs: Contato[]) => cs.map(textoContato).join(' AND ');

function textoCondicao(linha: LinhaLadder): string {
  if (!linha.serie.length) return 'TRUE'; // saída ligada direto no barramento
  const partes = linha.serie.map((e) => {
    if (e.k === 'contato') return textoContato(e);
    const ramos = e.ramos.map((r) => textoSerie(r)).join(' OR ');
    return linha.serie.length > 1 ? `(${ramos})` : ramos;
  });
  return partes.join(' AND ');
}

/** Converte o Ladder em Texto Estruturado. Só confere o que é do Ladder; nomes e tipos ficam com o compilador. */
export function ladderParaST(p: ProgramaLadder): ResultadoLadder {
  const erros: ErroLadder[] = [];
  const avisos: ErroLadder[] = [];
  const bobinas = new Map<string, number>();

  p.linhas.forEach((linha, i) => {
    for (const c of contatosDe(linha)) if (!c.sinal) erros.push({ linha: i, contato: c.id, mensagem: `a linha ${i + 1} tem um contato sem sinal` });
    for (const e of linha.serie) {
      if (e.k === 'paralelo' && e.ramos.some((r) => !r.length)) erros.push({ linha: i, mensagem: `a linha ${i + 1} tem um ramo vazio, que anula os outros ramos` });
    }
    const s = linha.saida;
    if (ehBobina(s)) {
      if (!s.sinal) erros.push({ linha: i, mensagem: `a linha ${i + 1} não aciona nada: escolha a saída` });
      else if (s.k === 'bobina') {
        const outra = bobinas.get(s.sinal);
        if (outra !== undefined) avisos.push({ linha: i, mensagem: `${s.sinal} já é escrita na linha ${outra + 1}: vale sempre a última, a linha ${outra + 1} não tem efeito na saída` });
        bobinas.set(s.sinal, i);
      }
    }
  });
  if (erros.length) return { ok: false, erros };

  const texto: string[] = [`PROGRAM ${p.nome}`, 'VAR'];
  for (const s of p.sinais) texto.push(`  ${s.nome}${s.endereco ? ` AT ${s.endereco}` : ''} : ${s.tipo ?? 'BOOL'};`);
  const declarados = new Set<string>();
  for (const { saida: s } of p.linhas) {
    if (ehBobina(s) || declarados.has(s.nome)) continue;
    declarados.add(s.nome);
    texto.push(`  ${s.nome} : ${s.k === 'contador' ? 'CTU' : s.k === 'borda' ? 'R_TRIG' : s.bloco};`);
  }
  texto.push('END_VAR', '');

  const linhasST: number[] = [];
  p.linhas.forEach((linha) => {
    linhasST.push(texto.length + 1);
    const cond = textoCondicao(linha);
    const s = linha.saida;
    if (ehBobina(s)) {
      if (s.k === 'bobina') texto.push(`${s.sinal} := ${cond};`);
      else texto.push(`IF ${cond} THEN`, `  ${s.sinal} := ${s.k === 'set' ? 'TRUE' : 'FALSE'};`, 'END_IF;');
    } else if (s.k === 'temporizador') texto.push(`${s.nome}(IN := ${cond}, PT := ${formatarTempo(s.ptMs)});`);
    else if (s.k === 'borda') texto.push(`${s.nome}(CLK := ${cond});`);
    else texto.push(`${s.nome}(CU := ${cond}, ${s.reset ? `R := ${s.reset}, ` : ''}PV := ${s.pv});`);
  });
  texto.push('', 'END_PROGRAM', '');
  return { ok: true, fonte: texto.join('\n'), linhasST, avisos };
}

export interface FluxoLadder {
  /** Contatos (e grupos) por onde a energia passa até o lado direito deles. */
  energizados: Set<string>;
  /** Contatos fechados, com ou sem energia chegando. */
  fechados: Set<string>;
  /** A energia chega na saída da linha. */
  saida: boolean;
}

const conduz = (c: Contato, v: boolean | number) => (c.limite !== undefined ? Number(v) >= c.limite : v === true) !== c.negado;

/** Por onde a energia passa numa linha, dado o valor de cada sinal. É o que pinta o Ladder ao vivo. */
export function fluxoDaLinha(linha: LinhaLadder, valor: (sinal: string) => boolean | number): FluxoLadder {
  const energizados = new Set<string>();
  const fechados = new Set<string>();
  const serie = (cs: Contato[], chega: boolean): boolean => {
    let energia = chega;
    for (const c of cs) {
      const fechado = c.sinal !== null && conduz(c, valor(c.sinal));
      if (fechado) fechados.add(c.id);
      energia &&= fechado;
      if (energia) energizados.add(c.id);
    }
    return energia;
  };
  let energia = true;
  for (const e of linha.serie) {
    if (e.k === 'contato') energia = serie([e], energia);
    else {
      const chega: boolean = energia;
      energia = e.ramos.map((r) => serie(r, chega)).some(Boolean);
      if (energia) energizados.add(e.id);
    }
  }
  return { energizados, fechados, saida: energia };
}
