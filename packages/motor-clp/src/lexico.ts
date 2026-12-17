// Léxico do Texto Estruturado (IEC 61131-3). Transforma o fonte em tokens com posição (linha/coluna/offset).
// Identificadores e palavras-chave não diferenciam maiúsculas: `valor` guarda a forma MAIÚSCULA.

export type TipoToken =
  /** Identificador (nome de variável, bloco, função, tipo). */
  | 'id'
  /** Palavra reservada (IF, END_IF, VAR...). */
  | 'pc'
  /** Inteiro (decimal ou em base, ex.: 16#FF). */
  | 'int'
  /** Real (1.5, 2.0E3). */
  | 'real'
  /** Tempo em milissegundos (T#2s, TIME#1m30s). */
  | 'tempo'
  /** Literal tipado (INT#5, REAL#2.5, BOOL#1). */
  | 'tipado'
  /** Endereço direto de E/S: %IX0.3, %QX0.1, I0.3/Q0.1 ou %IW0 (entrada analógica). */
  | 'endereco'
  /** Operador ou pontuação. */
  | 'op'
  | 'fim';

/** Área de E/S: I = entrada digital, Q = saída digital, AI = entrada analógica 0–10 V (%IW, INT 0..27648). */
export type AreaES = 'I' | 'Q' | 'AI';

export interface Token {
  tipo: TipoToken;
  /** Texto como está no fonte. */
  texto: string;
  /** Forma normalizada: MAIÚSCULA para id/pc, o símbolo para op. */
  valor: string;
  num?: number;
  /** Tipo do literal tipado (INT, REAL, BOOL...). */
  tipoLit?: string;
  area?: AreaES;
  indice?: number;
  linha: number;
  coluna: number;
  inicio: number;
  fim: number;
}

export class ErroCompilacao extends Error {
  constructor(
    public linha: number,
    public coluna: number,
    mensagem: string,
    public inicio?: number,
    public fim?: number,
  ) {
    super(mensagem);
  }
}

export const PALAVRAS_CHAVE = new Set([
  'PROGRAM', 'END_PROGRAM', 'FUNCTION_BLOCK', 'END_FUNCTION_BLOCK', 'FUNCTION', 'END_FUNCTION',
  'VAR', 'VAR_INPUT', 'VAR_OUTPUT', 'VAR_IN_OUT', 'VAR_GLOBAL', 'VAR_TEMP', 'VAR_EXTERNAL', 'END_VAR',
  'CONSTANT', 'RETAIN', 'PERSISTENT', 'NON_RETAIN', 'AT', 'ARRAY', 'OF',
  'IF', 'THEN', 'ELSIF', 'ELSE', 'END_IF', 'CASE', 'END_CASE',
  'FOR', 'TO', 'BY', 'DO', 'END_FOR', 'WHILE', 'END_WHILE', 'REPEAT', 'UNTIL', 'END_REPEAT',
  'EXIT', 'RETURN', 'CONTINUE',
  'AND', 'OR', 'XOR', 'NOT', 'MOD', 'TRUE', 'FALSE',
]);

/** Prefixos de literal de tempo. */
const PREFIXO_TEMPO = new Set(['T', 'TIME', 'LT', 'LTIME']);
/** Tipos aceitos como prefixo de literal tipado (INT#5). */
export const TIPOS_LITERAL = new Set([
  'BOOL', 'SINT', 'INT', 'DINT', 'LINT', 'USINT', 'UINT', 'UDINT', 'ULINT', 'BYTE', 'WORD', 'DWORD', 'LWORD', 'REAL', 'LREAL',
]);

const OPERADORES = [':=', '=>', '<=', '>=', '<>', '**', '..', '+', '-', '*', '/', '=', '<', '>', '&', '(', ')', '[', ']', ',', ';', ':', '.', '#'];

const corpoEhBase = (s: string) => /#/.test(s);
const ehLetra = (c: string) => /[A-Za-z_]/.test(c);
const ehDigito = (c: string) => c >= '0' && c <= '9';
const ehAlnum = (c: string) => /[A-Za-z0-9_]/.test(c);

/** Converte o texto de um literal de tempo (sem o prefixo T#) em milissegundos. */
export function lerTempo(texto: string): number | null {
  let s = texto.replace(/_/g, '').toLowerCase();
  let sinal = 1;
  if (s.startsWith('-')) {
    sinal = -1;
    s = s.slice(1);
  } else if (s.startsWith('+')) s = s.slice(1);
  if (!s) return null;
  const fatores: Record<string, number> = { d: 86400000, h: 3600000, m: 60000, s: 1000, ms: 1, us: 0.001, ns: 0.000001 };
  const re = /^(\d+(?:\.\d+)?)(ms|us|ns|d|h|m|s)/;
  let total = 0;
  let ordemAnterior = -1;
  const ordem = ['d', 'h', 'm', 's', 'ms', 'us', 'ns'];
  while (s.length) {
    const m = re.exec(s);
    if (!m) return null;
    const o = ordem.indexOf(m[2]);
    if (o <= ordemAnterior) return null; // unidades fora de ordem ou repetidas (T#2s1m)
    ordemAnterior = o;
    total += Number(m[1]) * fatores[m[2]];
    s = s.slice(m[0].length);
  }
  return sinal * total;
}

/** Lê um inteiro, aceitando base (2#, 8#, 16#) e sublinhados. */
function lerInteiroBase(base: number, digitos: string): number | null {
  const limpo = digitos.replace(/_/g, '');
  if (!limpo) return null;
  const validos = base === 2 ? /^[01]+$/ : base === 8 ? /^[0-7]+$/ : base === 16 ? /^[0-9a-fA-F]+$/ : /^[0-9]+$/;
  if (!validos.test(limpo)) return null;
  return parseInt(limpo, base);
}

export function tokenizar(fonte: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let linha = 1;
  let inicioLinha = 0;
  const n = fonte.length;

  const erro = (msg: string, ini: number, fim = ini + 1): never => {
    // Calcula linha/coluna do offset `ini`.
    let l = 1;
    let il = 0;
    for (let k = 0; k < ini; k++) if (fonte[k] === '\n') (l++, (il = k + 1));
    throw new ErroCompilacao(l, ini - il + 1, msg, ini, Math.min(fim, n));
  };

  const avancar = (ate: number) => {
    for (; i < ate; i++) {
      if (fonte[i] === '\n') {
        linha++;
        inicioLinha = i + 1;
      }
    }
  };

  const empurrar = (t: Omit<Token, 'linha' | 'coluna' | 'inicio' | 'fim'>, ini: number, fim: number) => {
    // linha/coluna de `ini` (os tokens não atravessam linhas)
    tokens.push({ ...t, linha, coluna: ini - inicioLinha + 1, inicio: ini, fim });
  };

  while (i < n) {
    const c = fonte[i];
    // Espaços
    if (c === ' ' || c === '\t' || c === '\r' || c === '\n' || c === '\f' || c === '\v') {
      avancar(i + 1);
      continue;
    }
    // Comentários
    if (c === '(' && fonte[i + 1] === '*') {
      const f = fonte.indexOf('*)', i + 2);
      if (f < 0) erro('comentário "(*" aberto e não fechado (falta "*)")', i, i + 2);
      avancar(f + 2);
      continue;
    }
    if (c === '/' && fonte[i + 1] === '*') {
      const f = fonte.indexOf('*/', i + 2);
      if (f < 0) erro('comentário "/*" aberto e não fechado (falta "*/")', i, i + 2);
      avancar(f + 2);
      continue;
    }
    if (c === '/' && fonte[i + 1] === '/') {
      let f = fonte.indexOf('\n', i);
      if (f < 0) f = n;
      avancar(f);
      continue;
    }
    // Pragmas {attribute ...}: ignorados
    if (c === '{') {
      const f = fonte.indexOf('}', i);
      if (f < 0) erro('"{" aberto e não fechado', i);
      avancar(f + 1);
      continue;
    }
    const ini = i;
    // Endereço direto %IX0.3 / %QX0.1 / %I0.3 / %IW0 (entrada analógica: o número é o índice, sem byte.bit)
    if (c === '%') {
      const m = /^%([A-Za-z])([A-Za-z]?)(\d+)(?:\.(\d+))?/.exec(fonte.slice(i, i + 24));
      if (!m) erro('endereço inválido depois de "%" (use %IX0.0, %QX0.0 ou %IW0)', ini);
      const texto = m![0];
      const area = m![1].toUpperCase();
      const tam = m![2].toUpperCase();
      if (area !== 'I' && area !== 'Q') {
        erro(`endereço ${texto} não suportado: o CLP só tem entradas %IX (digitais) e %IW (analógicas) e saídas %QX`, ini, ini + texto.length);
      }
      if (tam === 'W') {
        if (area === 'Q') erro(`endereço ${texto} não suportado: este CLP não tem saída analógica (só entradas %IW)`, ini, ini + texto.length);
        if (m![4] !== undefined) erro(`${texto}: entrada analógica não tem bit — use %IW${m![3]}`, ini, ini + texto.length);
        empurrar({ tipo: 'endereco', texto, valor: texto.toUpperCase(), area: 'AI', indice: Number(m![3]) }, ini, ini + texto.length);
        avancar(ini + texto.length);
        continue;
      }
      if (tam && tam !== 'X') {
        erro(`endereço ${texto} não suportado: use %${area}X para E/S digital${area === 'I' ? ' ou %IW para entrada analógica' : ''}`, ini, ini + texto.length);
      }
      const a = Number(m![3]);
      const b = m![4] !== undefined ? Number(m![4]) : null;
      if (b !== null && b > 15) erro(`bit ${b} inválido em ${texto} (vai de 0 a 15)`, ini, ini + texto.length);
      const indice = b === null ? a : a * 8 + b;
      empurrar({ tipo: 'endereco', texto, valor: texto.toUpperCase(), area: area as 'I' | 'Q', indice }, ini, ini + texto.length);
      avancar(ini + texto.length);
      continue;
    }
    // Identificadores, palavras-chave, literais com prefixo (T#, INT#)
    if (ehLetra(c)) {
      let f = i + 1;
      while (f < n && ehAlnum(fonte[f])) f++;
      const texto = fonte.slice(i, f);
      const maiusc = texto.toUpperCase();
      if (fonte[f] === '#' && (PREFIXO_TEMPO.has(maiusc) || TIPOS_LITERAL.has(maiusc))) {
        let g = f + 1;
        if (fonte[g] === '-' || fonte[g] === '+') g++;
        if (PREFIXO_TEMPO.has(maiusc)) {
          while (g < n && /[A-Za-z0-9_.]/.test(fonte[g])) g++;
          const corpo = fonte.slice(f + 1, g);
          const ms = lerTempo(corpo);
          if (ms === null) erro(`tempo inválido "${fonte.slice(i, g)}" (exemplos: T#2s, T#1m30s, T#500ms)`, ini, g);
          empurrar({ tipo: 'tempo', texto: fonte.slice(i, g), valor: maiusc, num: ms! }, ini, g);
          avancar(g);
          continue;
        }
        // Literal tipado: INT#5, REAL#-1.5, WORD#16#FF, BOOL#TRUE
        while (g < n) {
          const ch = fonte[g];
          if (/[A-Za-z0-9_.#]/.test(ch)) g++;
          // sinal do expoente: 1.5E-3
          else if ((ch === '-' || ch === '+') && /[eE]/.test(fonte[g - 1]) && ehDigito(fonte[g - 2] ?? '') && !corpoEhBase(fonte.slice(f + 1, g))) g++;
          else break;
        }
        const corpo = fonte.slice(f + 1, g);
        let num: number | null = null;
        const cu = corpo.toUpperCase();
        if (maiusc === 'BOOL') num = cu === 'TRUE' || cu === '1' ? 1 : cu === 'FALSE' || cu === '0' ? 0 : null;
        else {
          const base = /^([+-]?)(2|8|16)#([0-9A-Fa-f_]+)$/.exec(corpo);
          if (base) {
            const v = lerInteiroBase(Number(base[2]), base[3]);
            num = v === null ? null : base[1] === '-' ? -v : v;
          } else if (/^[+-]?\d[\d_]*(\.\d[\d_]*)?([eE][+-]?\d+)?$/.test(corpo)) num = Number(corpo.replace(/_/g, ''));
        }
        if (num === null || !Number.isFinite(num)) erro(`literal inválido "${fonte.slice(i, g)}"`, ini, g);
        empurrar({ tipo: 'tipado', texto: fonte.slice(i, g), valor: maiusc, num: num!, tipoLit: maiusc }, ini, g);
        avancar(g);
        continue;
      }
      // I0.3 / Q1.2 (forma curta de %IX0.3)
      const es = /^([IQ])(\d+)$/i.exec(texto);
      if (es && fonte[f] === '.' && ehDigito(fonte[f + 1] ?? '')) {
        let g = f + 1;
        while (g < n && ehDigito(fonte[g])) g++;
        const b = Number(fonte.slice(f + 1, g));
        const t = fonte.slice(i, g);
        if (b > 15) erro(`bit ${b} inválido em ${t} (vai de 0 a 15)`, ini, g);
        empurrar({ tipo: 'endereco', texto: t, valor: t.toUpperCase(), area: es[1].toUpperCase() as 'I' | 'Q', indice: Number(es[2]) * 8 + b }, ini, g);
        avancar(g);
        continue;
      }
      empurrar({ tipo: PALAVRAS_CHAVE.has(maiusc) ? 'pc' : 'id', texto, valor: maiusc }, ini, f);
      avancar(f);
      continue;
    }
    // Números
    if (ehDigito(c)) {
      let f = i;
      while (f < n && (ehDigito(fonte[f]) || fonte[f] === '_')) f++;
      // Base: 16#FF
      if (fonte[f] === '#') {
        const base = Number(fonte.slice(i, f).replace(/_/g, ''));
        let g = f + 1;
        while (g < n && /[0-9A-Za-z_]/.test(fonte[g])) g++;
        if (base !== 2 && base !== 8 && base !== 16) erro(`base ${base} inválida (use 2#, 8# ou 16#)`, ini, g);
        const v = lerInteiroBase(base, fonte.slice(f + 1, g));
        if (v === null) erro(`número inválido "${fonte.slice(i, g)}"`, ini, g);
        empurrar({ tipo: 'int', texto: fonte.slice(i, g), valor: fonte.slice(i, g), num: v! }, ini, g);
        avancar(g);
        continue;
      }
      let real = false;
      // Parte decimal (mas não "1..5", que é faixa)
      if (fonte[f] === '.' && ehDigito(fonte[f + 1] ?? '')) {
        real = true;
        f++;
        while (f < n && (ehDigito(fonte[f]) || fonte[f] === '_')) f++;
      }
      if ((fonte[f] === 'e' || fonte[f] === 'E') && /[+-]?\d/.test(fonte.slice(f + 1, f + 3))) {
        real = true;
        f++;
        if (fonte[f] === '+' || fonte[f] === '-') f++;
        while (f < n && ehDigito(fonte[f])) f++;
      }
      if (f < n && ehLetra(fonte[f])) {
        let g = f;
        while (g < n && ehAlnum(fonte[g])) g++;
        erro(`número inválido "${fonte.slice(i, g)}"`, ini, g);
      }
      const texto = fonte.slice(i, f);
      empurrar({ tipo: real ? 'real' : 'int', texto, valor: texto, num: Number(texto.replace(/_/g, '')) }, ini, f);
      avancar(f);
      continue;
    }
    if (c === "'" || c === '"') erro('texto (STRING) ainda não é suportado neste CLP', ini);
    const op = OPERADORES.find((o) => fonte.startsWith(o, i));
    if (!op) erro(`caractere inesperado "${c}"`, ini);
    if (op === '#') erro('"#" solto: use T#2s para tempo ou 16#FF para número em base', ini);
    empurrar({ tipo: 'op', texto: op!, valor: op! }, ini, ini + op!.length);
    avancar(ini + op!.length);
  }
  tokens.push({ tipo: 'fim', texto: '', valor: '', linha, coluna: i - inicioLinha + 1, inicio: n, fim: n });
  return tokens;
}
