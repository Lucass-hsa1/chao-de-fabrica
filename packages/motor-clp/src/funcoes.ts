// Funções padrão (IEC 61131-3): numéricas, seleção, deslocamento de bits e conversões X_TO_Y.

import {
  INTEIROS,
  TIPOS_ELEMENTARES,
  combinarNumericos,
  converter,
  ehInteiro,
  ehNumerico,
  ehReal,
  nomeTipo,
  tipoElementar,
  type TipoElem,
  type TipoExpr,
} from './tiposST.ts';

type Valor = number | boolean;

export interface DefFuncao {
  nome: string;
  assinatura: string;
  descricao: string;
  min: number;
  max: number;
  /** Tipo do resultado, ou mensagem de erro. */
  tipar(tipos: TipoExpr[]): TipoExpr | { erro: string };
  /** Função de cálculo especializada para os tipos dos argumentos. */
  gerar(tipos: TipoExpr[], resultado: TipoExpr): (...v: Valor[]) => Valor;
}

const erro = (m: string) => ({ erro: m });

function combinarTodos(nome: string, tipos: TipoExpr[]): TipoExpr | { erro: string } {
  if (tipos.includes('ERRO')) return 'ERRO';
  if (tipos.every((t) => t === 'TIME')) return 'TIME';
  if (tipos.every((t) => t === 'BOOL')) return 'BOOL';
  if (tipos.every(ehNumerico)) return tipos.reduce(combinarNumericos);
  return erro(`${nome}: os valores precisam ser do mesmo tipo (recebeu ${tipos.map(nomeTipo).join(', ')})`);
}

const realDe = (t: TipoExpr): TipoExpr => (t === 'LREAL' ? 'LREAL' : t === 'REAL_LIT' || t === 'INT_LIT' ? 'REAL_LIT' : 'REAL');

function matematica(nome: string, descricao: string, f: (x: number) => number): DefFuncao {
  return {
    nome,
    assinatura: `${nome}(x)`,
    descricao,
    min: 1,
    max: 1,
    tipar: ([t]) => (t === 'ERRO' ? 'ERRO' : ehNumerico(t) ? realDe(t) : erro(`${nome} espera um número, mas recebeu ${nomeTipo(t)}`)),
    gerar: () => (x) => f(x as number),
  };
}

const LISTA: DefFuncao[] = [
  {
    nome: 'ABS',
    assinatura: 'ABS(x)',
    descricao: 'Valor absoluto',
    min: 1,
    max: 1,
    tipar: ([t]) => (t === 'ERRO' || ehNumerico(t) || t === 'TIME' ? t : erro(`ABS espera um número, mas recebeu ${nomeTipo(t)}`)),
    gerar: () => (x) => Math.abs(x as number),
  },
  matematica('SQRT', 'Raiz quadrada', Math.sqrt),
  matematica('LN', 'Logaritmo natural', Math.log),
  matematica('LOG', 'Logaritmo na base 10', Math.log10),
  matematica('EXP', 'e elevado a x', Math.exp),
  matematica('SIN', 'Seno (radianos)', Math.sin),
  matematica('COS', 'Cosseno (radianos)', Math.cos),
  matematica('TAN', 'Tangente (radianos)', Math.tan),
  matematica('ASIN', 'Arco seno', Math.asin),
  matematica('ACOS', 'Arco cosseno', Math.acos),
  matematica('ATAN', 'Arco tangente', Math.atan),
  {
    nome: 'EXPT',
    assinatura: 'EXPT(base, expoente)',
    descricao: 'Potência (igual a base ** expoente)',
    min: 2,
    max: 2,
    tipar: (ts) => (ts.includes('ERRO') ? 'ERRO' : ts.every(ehNumerico) ? 'REAL' : erro('EXPT espera dois números')),
    gerar: () => (a, b) => Math.pow(a as number, b as number),
  },
  {
    nome: 'TRUNC',
    assinatura: 'TRUNC(x)',
    descricao: 'Corta a parte decimal (para DINT)',
    min: 1,
    max: 1,
    tipar: ([t]) => (t === 'ERRO' ? 'ERRO' : ehNumerico(t) ? 'DINT' : erro(`TRUNC espera um número, mas recebeu ${nomeTipo(t)}`)),
    gerar: () => (x) => Math.trunc(x as number) | 0,
  },
  {
    nome: 'MIN',
    assinatura: 'MIN(a, b, ...)',
    descricao: 'Menor dos valores',
    min: 2,
    max: 16,
    tipar: (ts) => combinarTodos('MIN', ts),
    gerar: () => (...v) => Math.min(...(v as number[])),
  },
  {
    nome: 'MAX',
    assinatura: 'MAX(a, b, ...)',
    descricao: 'Maior dos valores',
    min: 2,
    max: 16,
    tipar: (ts) => combinarTodos('MAX', ts),
    gerar: () => (...v) => Math.max(...(v as number[])),
  },
  {
    nome: 'LIMIT',
    assinatura: 'LIMIT(MN, IN, MX)',
    descricao: 'Limita IN entre MN e MX',
    min: 3,
    max: 3,
    tipar: (ts) => combinarTodos('LIMIT', ts),
    gerar: () => (mn, x, mx) => Math.min(Math.max(x as number, mn as number), mx as number),
  },
  {
    nome: 'SEL',
    assinatura: 'SEL(G, IN0, IN1)',
    descricao: 'Escolhe IN0 se G = FALSE, IN1 se G = TRUE',
    min: 3,
    max: 3,
    tipar: ([g, a, b]) => {
      if (g !== 'BOOL' && g !== 'ERRO') return erro(`SEL: o primeiro valor (G) precisa ser BOOL, mas é ${nomeTipo(g)}`);
      return combinarTodos('SEL', [a, b]);
    },
    gerar: () => (g, a, b) => (g ? b : a),
  },
  {
    nome: 'MUX',
    assinatura: 'MUX(K, IN0, IN1, ...)',
    descricao: 'Escolhe IN0, IN1... pelo índice K',
    min: 3,
    max: 17,
    tipar: ([k, ...resto]) => {
      if (k !== 'ERRO' && !ehInteiro(k)) return erro(`MUX: o índice K precisa ser inteiro, mas é ${nomeTipo(k)}`);
      return combinarTodos('MUX', resto);
    },
    gerar: () => (k, ...v) => v[Math.min(Math.max(0, k as number), v.length - 1)],
  },
  {
    nome: 'MOVE',
    assinatura: 'MOVE(x)',
    descricao: 'Copia o valor',
    min: 1,
    max: 1,
    tipar: ([t]) => t,
    gerar: () => (x) => x,
  },
  ...(['SHL', 'SHR', 'ROL', 'ROR'] as const).map(
    (nome): DefFuncao => ({
      nome,
      assinatura: `${nome}(IN, N)`,
      descricao: { SHL: 'Desloca os bits para a esquerda', SHR: 'Desloca os bits para a direita', ROL: 'Gira os bits para a esquerda', ROR: 'Gira os bits para a direita' }[nome],
      min: 2,
      max: 2,
      tipar: ([a, n]) => {
        if (a === 'ERRO' || n === 'ERRO') return 'ERRO';
        if (!ehInteiro(a) || !ehInteiro(n)) return erro(`${nome} espera inteiros (ex.: ${nome}(palavra, 2))`);
        return a;
      },
      gerar: ([a]) => {
        const bits = Math.min(32, INTEIROS[a]?.bits ?? 32);
        const mascara = bits === 32 ? 0xffffffff : (1 << bits) - 1;
        const sem = (v: number) => (bits === 32 ? v >>> 0 : v & mascara);
        if (nome === 'SHL') return (x, n) => sem((x as number) << (n as number));
        if (nome === 'SHR') return (x, n) => sem(x as number) >>> (n as number);
        if (nome === 'ROL')
          return (x, n) => {
            const k = (n as number) % bits;
            const v = sem(x as number);
            return sem((v << k) | (v >>> (bits - k)));
          };
        return (x, n) => {
          const k = (n as number) % bits;
          const v = sem(x as number);
          return sem((v >>> k) | (v << (bits - k)));
        };
      },
    }),
  ),
];

const FUNCOES = new Map<string, DefFuncao>(LISTA.map((f) => [f.nome, f]));

function conversao(nome: string, origem: TipoElem | null, destino: TipoElem): DefFuncao {
  return {
    nome,
    assinatura: `${nome}(x)`,
    descricao: origem ? `Converte ${origem} em ${destino}` : `Converte para ${destino}`,
    min: 1,
    max: 1,
    tipar: ([t]) => {
      if (t === 'ERRO') return destino;
      if (origem) {
        const compativel =
          t === origem ||
          (ehInteiro(origem) && ehInteiro(t)) ||
          (ehReal(origem) && ehNumerico(t)) ||
          (origem === 'TIME' && t === 'TIME') ||
          (origem === 'BOOL' && t === 'BOOL');
        if (!compativel) return erro(`${nome} espera ${origem}, mas recebeu ${nomeTipo(t)}`);
      }
      return destino;
    },
    gerar: ([t]) => {
      const real = ehReal(t);
      return (x) => converter(destino, x, real);
    },
  };
}

/** Procura uma função pelo nome (MAIÚSCULO). Conversões X_TO_Y e TO_Y são geradas sob demanda. */
export function buscarFuncao(nome: string): DefFuncao | null {
  const f = FUNCOES.get(nome);
  if (f) return f;
  let m = /^([A-Z]+)_TO_([A-Z]+)$/.exec(nome);
  if (m) {
    const o = tipoElementar(m[1]);
    const d = tipoElementar(m[2]);
    if (o && d) {
      const conv = conversao(nome, o, d);
      FUNCOES.set(nome, conv);
      return conv;
    }
    return null;
  }
  m = /^TO_([A-Z]+)$/.exec(nome);
  if (m) {
    const d = tipoElementar(m[1]);
    if (d) {
      const conv = conversao(nome, null, d);
      FUNCOES.set(nome, conv);
      return conv;
    }
  }
  return null;
}

/** Nomes das funções para o autocompletar (inclui as conversões mais comuns). */
export function funcoesParaCompletar(): { nome: string; assinatura: string; descricao: string }[] {
  const comuns: [TipoElem, TipoElem][] = [
    ['INT', 'REAL'],
    ['REAL', 'INT'],
    ['DINT', 'REAL'],
    ['REAL', 'DINT'],
    ['INT', 'DINT'],
    ['DINT', 'INT'],
    ['BOOL', 'INT'],
    ['INT', 'BOOL'],
    ['TIME', 'DINT'],
    ['DINT', 'TIME'],
    ['TIME', 'REAL'],
    ['REAL', 'TIME'],
    ['INT', 'TIME'],
    ['TIME', 'INT'],
  ];
  const conv = comuns.map(([o, d]) => buscarFuncao(`${o}_TO_${d}`)!);
  return [...LISTA, ...conv].map((f) => ({ nome: f.nome, assinatura: f.assinatura, descricao: f.descricao }));
}

export const NOMES_FUNCOES = new Set(LISTA.map((f) => f.nome));
export const TODOS_TIPOS = TIPOS_ELEMENTARES;
