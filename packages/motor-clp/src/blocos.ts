// Blocos de função padrão (IEC 61131-3): temporizadores, contadores, detectores de borda e biestáveis.
// Cada instância é um objeto simples guardado em memoria.variaveis (serializável). Campos internos começam
// com "_". O tempo vem do relógio do ciclo (`agora`, em ms), então chamar o bloco mais de uma vez por ciclo,
// ou pular ciclos, não muda a contagem.

import type { TipoElem } from './tiposST.ts';

/** Estado de uma instância. `_tipo` guarda o nome do bloco (para reaproveitar a memória ao recompilar). */
export type Instancia = Record<string, number | boolean | string>;

export interface DefBloco {
  nome: string;
  descricao: string;
  entradas: Record<string, TipoElem>;
  saidas: Record<string, TipoElem>;
  /** Campos que aparecem nas variáveis ao vivo (lerVariaveis). */
  visiveis: string[];
  /** Exemplo de chamada para o autocompletar. */
  exemplo: string;
  criar(): Instancia;
  executar(i: Instancia, agora: number): void;
}

const MAX_CV = 32767;
const MIN_CV = -32768;

/** Temporizador: atraso para ligar. */
const TON: DefBloco = {
  nome: 'TON',
  descricao: 'Atraso para ligar: Q liga quando IN fica ligado por PT',
  entradas: { IN: 'BOOL', PT: 'TIME' },
  saidas: { Q: 'BOOL', ET: 'TIME' },
  visiveis: ['Q', 'ET', 'PT', 'IN'],
  exemplo: '(IN := , PT := T#2s)',
  criar: () => ({ IN: false, PT: 0, Q: false, ET: 0, _ini: 0, _rod: false }),
  executar(i, agora) {
    const pt = i.PT as number;
    if (!i.IN) {
      i.Q = false;
      i.ET = 0;
      i._rod = false;
      return;
    }
    if (!i._rod) {
      i._rod = true;
      i._ini = agora;
    }
    const et = agora - (i._ini as number);
    i.Q = et >= pt;
    i.ET = Math.min(et, pt);
  },
};

/** Temporizador: atraso para desligar. */
const TOF: DefBloco = {
  nome: 'TOF',
  descricao: 'Atraso para desligar: Q fica ligado por PT depois que IN desliga',
  entradas: { IN: 'BOOL', PT: 'TIME' },
  saidas: { Q: 'BOOL', ET: 'TIME' },
  visiveis: ['Q', 'ET', 'PT', 'IN'],
  exemplo: '(IN := , PT := T#2s)',
  criar: () => ({ IN: false, PT: 0, Q: false, ET: 0, _ini: 0, _rod: false }),
  executar(i, agora) {
    const pt = i.PT as number;
    if (i.IN) {
      i.Q = true;
      i.ET = 0;
      i._rod = false;
      return;
    }
    if (!i.Q) return; // já desligado (ET fica em PT até IN voltar)
    if (!i._rod) {
      i._rod = true;
      i._ini = agora;
    }
    const et = agora - (i._ini as number);
    if (et >= pt) {
      i.Q = false;
      i._rod = false;
      i.ET = pt;
    } else i.ET = et;
  },
};

/** Pulso de duração fixa. */
const TP: DefBloco = {
  nome: 'TP',
  descricao: 'Pulso: na subida de IN, Q fica ligado exatamente por PT',
  entradas: { IN: 'BOOL', PT: 'TIME' },
  saidas: { Q: 'BOOL', ET: 'TIME' },
  visiveis: ['Q', 'ET', 'PT', 'IN'],
  exemplo: '(IN := , PT := T#1s)',
  criar: () => ({ IN: false, PT: 0, Q: false, ET: 0, _ini: 0, _rod: false, _ant: false }),
  executar(i, agora) {
    const pt = i.PT as number;
    if (!i._rod && i.IN && !i._ant) {
      i._rod = true;
      i._ini = agora;
    }
    if (i._rod) {
      const et = agora - (i._ini as number);
      if (et >= pt) {
        i._rod = false;
        i.Q = false;
        i.ET = pt;
      } else {
        i.Q = true;
        i.ET = et;
      }
    }
    if (!i._rod && !i.IN) i.ET = 0;
    i._ant = i.IN;
  },
};

const CTU: DefBloco = {
  nome: 'CTU',
  descricao: 'Contador crescente: soma 1 a cada subida de CU; R zera; Q = CV >= PV',
  entradas: { CU: 'BOOL', R: 'BOOL', PV: 'INT' },
  saidas: { Q: 'BOOL', CV: 'INT' },
  visiveis: ['Q', 'CV', 'PV'],
  exemplo: '(CU := , R := , PV := 10)',
  criar: () => ({ CU: false, R: false, PV: 0, Q: false, CV: 0, _ant: false }),
  executar(i) {
    if (i.R) i.CV = 0;
    else if (i.CU && !i._ant && (i.CV as number) < MAX_CV) i.CV = (i.CV as number) + 1;
    i._ant = i.CU;
    i.Q = (i.CV as number) >= (i.PV as number);
  },
};

const CTD: DefBloco = {
  nome: 'CTD',
  descricao: 'Contador decrescente: tira 1 a cada subida de CD; LD carrega PV; Q = CV <= 0',
  entradas: { CD: 'BOOL', LD: 'BOOL', PV: 'INT' },
  saidas: { Q: 'BOOL', CV: 'INT' },
  visiveis: ['Q', 'CV', 'PV'],
  exemplo: '(CD := , LD := , PV := 10)',
  criar: () => ({ CD: false, LD: false, PV: 0, Q: false, CV: 0, _ant: false }),
  executar(i) {
    if (i.LD) i.CV = i.PV;
    else if (i.CD && !i._ant && (i.CV as number) > MIN_CV) i.CV = (i.CV as number) - 1;
    i._ant = i.CD;
    i.Q = (i.CV as number) <= 0;
  },
};

const CTUD: DefBloco = {
  nome: 'CTUD',
  descricao: 'Contador crescente/decrescente: CU soma, CD tira, R zera, LD carrega PV',
  entradas: { CU: 'BOOL', CD: 'BOOL', R: 'BOOL', LD: 'BOOL', PV: 'INT' },
  saidas: { QU: 'BOOL', QD: 'BOOL', CV: 'INT' },
  visiveis: ['QU', 'QD', 'CV', 'PV'],
  exemplo: '(CU := , CD := , R := , LD := , PV := 10)',
  criar: () => ({ CU: false, CD: false, R: false, LD: false, PV: 0, QU: false, QD: false, CV: 0, _antU: false, _antD: false }),
  executar(i) {
    const sobe = !!i.CU && !i._antU;
    const desce = !!i.CD && !i._antD;
    if (i.R) i.CV = 0;
    else if (i.LD) i.CV = i.PV;
    else if (!(sobe && desce)) {
      if (sobe && (i.CV as number) < MAX_CV) i.CV = (i.CV as number) + 1;
      else if (desce && (i.CV as number) > MIN_CV) i.CV = (i.CV as number) - 1;
    }
    i._antU = i.CU;
    i._antD = i.CD;
    i.QU = (i.CV as number) >= (i.PV as number);
    i.QD = (i.CV as number) <= 0;
  },
};

const R_TRIG: DefBloco = {
  nome: 'R_TRIG',
  descricao: 'Borda de subida: Q fica ligado por um ciclo quando CLK liga',
  entradas: { CLK: 'BOOL' },
  saidas: { Q: 'BOOL' },
  visiveis: ['Q'],
  exemplo: '(CLK := )',
  criar: () => ({ CLK: false, Q: false, _ant: false }),
  executar(i) {
    i.Q = !!i.CLK && !i._ant;
    i._ant = i.CLK;
  },
};

const F_TRIG: DefBloco = {
  nome: 'F_TRIG',
  descricao: 'Borda de descida: Q fica ligado por um ciclo quando CLK desliga',
  entradas: { CLK: 'BOOL' },
  saidas: { Q: 'BOOL' },
  visiveis: ['Q'],
  exemplo: '(CLK := )',
  // Começa como se CLK estivesse desligado: não dá pulso falso no primeiro ciclo.
  criar: () => ({ CLK: false, Q: false, _ant: false }),
  executar(i) {
    i.Q = !i.CLK && !!i._ant;
    i._ant = i.CLK;
  },
};

const SR: DefBloco = {
  nome: 'SR',
  descricao: 'Biestável com SET dominante: Q1 := S1 OR (NOT R AND Q1)',
  entradas: { S1: 'BOOL', R: 'BOOL' },
  saidas: { Q1: 'BOOL' },
  visiveis: ['Q1'],
  exemplo: '(S1 := , R := )',
  criar: () => ({ S1: false, R: false, Q1: false }),
  executar(i) {
    i.Q1 = !!i.S1 || (!i.R && !!i.Q1);
  },
};

const RS: DefBloco = {
  nome: 'RS',
  descricao: 'Biestável com RESET dominante: Q1 := NOT R1 AND (S OR Q1)',
  entradas: { S: 'BOOL', R1: 'BOOL' },
  saidas: { Q1: 'BOOL' },
  visiveis: ['Q1'],
  exemplo: '(S := , R1 := )',
  criar: () => ({ S: false, R1: false, Q1: false }),
  executar(i) {
    i.Q1 = !i.R1 && (!!i.S || !!i.Q1);
  },
};

export const BLOCOS: Record<string, DefBloco> = { TON, TOF, TP, CTU, CTD, CTUD, R_TRIG, F_TRIG, SR, RS };

export function campoDoBloco(def: DefBloco, campo: string): { tipo: TipoElem; saida: boolean } | null {
  if (campo in def.entradas) return { tipo: def.entradas[campo], saida: false };
  if (campo in def.saidas) return { tipo: def.saidas[campo], saida: true };
  return null;
}
