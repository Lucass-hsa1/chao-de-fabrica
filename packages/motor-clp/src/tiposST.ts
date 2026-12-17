// Tipos elementares do Texto Estruturado e regras de compatibilidade.
// Em tempo de execução: BOOL é boolean; inteiros, reais e TIME (em ms) são number.

export type TipoElem =
  | 'BOOL'
  | 'SINT'
  | 'INT'
  | 'DINT'
  | 'LINT'
  | 'USINT'
  | 'UINT'
  | 'UDINT'
  | 'ULINT'
  | 'BYTE'
  | 'WORD'
  | 'DWORD'
  | 'LWORD'
  | 'REAL'
  | 'LREAL'
  | 'TIME';

/** Tipo de uma expressão: elementar, literal ainda "sem tipo" ou ERRO (já reportado, não gera mais erros). */
export type TipoExpr = TipoElem | 'INT_LIT' | 'REAL_LIT' | 'ERRO';

interface InfoInt {
  bits: number;
  sinal: boolean;
  min: number;
  max: number;
}

export const INTEIROS: Record<string, InfoInt> = {
  SINT: { bits: 8, sinal: true, min: -128, max: 127 },
  INT: { bits: 16, sinal: true, min: -32768, max: 32767 },
  DINT: { bits: 32, sinal: true, min: -2147483648, max: 2147483647 },
  LINT: { bits: 64, sinal: true, min: -Number.MAX_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER },
  USINT: { bits: 8, sinal: false, min: 0, max: 255 },
  UINT: { bits: 16, sinal: false, min: 0, max: 65535 },
  UDINT: { bits: 32, sinal: false, min: 0, max: 4294967295 },
  ULINT: { bits: 64, sinal: false, min: 0, max: Number.MAX_SAFE_INTEGER },
  BYTE: { bits: 8, sinal: false, min: 0, max: 255 },
  WORD: { bits: 16, sinal: false, min: 0, max: 65535 },
  DWORD: { bits: 32, sinal: false, min: 0, max: 4294967295 },
  LWORD: { bits: 64, sinal: false, min: 0, max: Number.MAX_SAFE_INTEGER },
};

export const TIPOS_ELEMENTARES: TipoElem[] = ['BOOL', 'SINT', 'INT', 'DINT', 'LINT', 'USINT', 'UINT', 'UDINT', 'ULINT', 'BYTE', 'WORD', 'DWORD', 'LWORD', 'REAL', 'LREAL', 'TIME'];

/** Sinônimos aceitos na declaração. */
export const SINONIMOS: Record<string, TipoElem> = { LTIME: 'TIME' };

export function tipoElementar(nome: string): TipoElem | null {
  const n = nome.toUpperCase();
  if ((TIPOS_ELEMENTARES as string[]).includes(n)) return n as TipoElem;
  return SINONIMOS[n] ?? null;
}

export const ehInteiro = (t: TipoExpr) => t === 'INT_LIT' || t in INTEIROS;
export const ehReal = (t: TipoExpr) => t === 'REAL' || t === 'LREAL' || t === 'REAL_LIT';
export const ehNumerico = (t: TipoExpr) => ehInteiro(t) || ehReal(t);

export function nomeTipo(t: TipoExpr): string {
  if (t === 'INT_LIT') return 'número inteiro';
  if (t === 'REAL_LIT') return 'número real';
  return t;
}

/** Função que acomoda um número no tipo (estouro dá a volta, como no CLP). */
export function ajustador(t: TipoElem): ((v: number) => number) | null {
  switch (t) {
    case 'SINT':
      return (v) => (v << 24) >> 24;
    case 'INT':
      return (v) => (v << 16) >> 16;
    case 'DINT':
      return (v) => v | 0;
    case 'USINT':
    case 'BYTE':
      return (v) => v & 0xff;
    case 'UINT':
    case 'WORD':
      return (v) => v & 0xffff;
    case 'UDINT':
    case 'DWORD':
      return (v) => v >>> 0;
    case 'LINT':
    case 'ULINT':
    case 'LWORD':
      return (v) => (Number.isFinite(v) ? Math.trunc(v) : 0);
    default:
      return null;
  }
}

export function valorPadrao(t: TipoElem): boolean | number {
  return t === 'BOOL' ? false : 0;
}

const rank = (t: TipoExpr) => {
  const i = INTEIROS[t];
  return i ? i.bits * 2 + (i.sinal ? 0 : 1) : 0;
};

/** Tipo do resultado de + - * / entre dois numéricos (sem TIME). */
export function combinarNumericos(a: TipoExpr, b: TipoExpr): TipoExpr {
  if (a === 'ERRO' || b === 'ERRO') return 'ERRO';
  if (ehReal(a) || ehReal(b)) {
    if (a === 'LREAL' || b === 'LREAL') return 'LREAL';
    if (a === 'REAL' || b === 'REAL') return 'REAL';
    // só literais (e inteiros) envolvidos
    if ((a === 'REAL_LIT' || a === 'INT_LIT') && (b === 'REAL_LIT' || b === 'INT_LIT')) return 'REAL_LIT';
    return 'REAL';
  }
  if (a === 'INT_LIT') return b;
  if (b === 'INT_LIT') return a;
  return rank(a) >= rank(b) ? a : b;
}

/** Resolve um literal sem tipo para um tipo concreto (para guardar/comparar). */
export function concretizar(t: TipoExpr): TipoExpr {
  if (t === 'INT_LIT') return 'DINT';
  if (t === 'REAL_LIT') return 'REAL';
  return t;
}

/** Pode guardar um valor do tipo `origem` numa variável `destino`? (inteiro -> real e inteiro -> inteiro valem) */
export function podeAtribuir(destino: TipoElem, origem: TipoExpr): boolean {
  if (origem === 'ERRO' || destino === origem) return true;
  if (destino === 'BOOL' || origem === 'BOOL') return false;
  if (destino === 'TIME' || origem === 'TIME') return false;
  if (ehReal(destino)) return ehNumerico(origem);
  // destino inteiro
  return ehInteiro(origem);
}

/** Dica para conversão quando a atribuição não é permitida. */
export function dicaConversao(destino: TipoElem, origem: TipoExpr): string {
  const o = concretizar(origem);
  if (o === 'ERRO') return '';
  if (destino === 'BOOL' && ehNumerico(o)) return ` (use uma comparação, ex.: x <> 0, ou ${o}_TO_BOOL)`;
  if (destino === 'TIME' && ehNumerico(o)) return ` (escreva o tempo como T#2s ou converta com ${o}_TO_TIME — em ms)`;
  if (ehInteiro(destino) && ehReal(o)) return ` (use ${o}_TO_${destino} para arredondar ou TRUNC)`;
  if (ehNumerico(destino) && o === 'TIME') return ` (use TIME_TO_${destino} — em ms)`;
  if (ehNumerico(destino) && o === 'BOOL') return ` (use BOOL_TO_${destino} ou SEL(cond, 0, 1))`;
  return '';
}

/** Cabe no tipo? (para constantes) */
export function cabeNoTipo(destino: TipoElem, v: number): boolean {
  const i = INTEIROS[destino];
  if (!i) return true;
  return v >= i.min && v <= i.max;
}

export function faixa(destino: TipoElem): string {
  const i = INTEIROS[destino];
  return i ? `${i.min}..${i.max}` : '';
}

/** Converte um valor em tempo de execução para o tipo (usado nas funções X_TO_Y). */
export function converter(destino: TipoElem, v: number | boolean, origemReal: boolean): number | boolean {
  if (destino === 'BOOL') return typeof v === 'boolean' ? v : v !== 0;
  const n = typeof v === 'boolean' ? (v ? 1 : 0) : v;
  if (destino === 'REAL' || destino === 'LREAL' || destino === 'TIME') return n;
  // Real -> inteiro arredonda (meio para longe do zero), como REAL_TO_INT.
  const inteiro = origemReal ? Math.sign(n) * Math.round(Math.abs(n)) : Math.trunc(n);
  const aj = ajustador(destino);
  return aj ? aj(inteiro) : inteiro;
}

/** Formata um valor para a tela (TIME vira 1,5 s; REAL com até 3 casas). */
export function formatarValor(v: number | boolean | undefined, tipo?: string): string {
  if (v === undefined) return '—';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (tipo === 'TIME') return formatarTempo(v);
  if (tipo === 'REAL' || tipo === 'LREAL') return Number.isInteger(v) ? v.toFixed(1) : String(Number(v.toFixed(4)));
  return String(v);
}

export function formatarTempo(ms: number): string {
  if (!Number.isFinite(ms)) return String(ms);
  const neg = ms < 0;
  let r = Math.abs(ms);
  if (r === 0) return 'T#0ms';
  const partes: string[] = [];
  const d = Math.floor(r / 86400000);
  r -= d * 86400000;
  const h = Math.floor(r / 3600000);
  r -= h * 3600000;
  const m = Math.floor(r / 60000);
  r -= m * 60000;
  const s = Math.floor(r / 1000);
  r -= s * 1000;
  if (d) partes.push(`${d}d`);
  if (h) partes.push(`${h}h`);
  if (m) partes.push(`${m}m`);
  if (s) partes.push(`${s}s`);
  if (r) partes.push(`${Number(r.toFixed(3))}ms`);
  return `T#${neg ? '-' : ''}${partes.join('')}`;
}
