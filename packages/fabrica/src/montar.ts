// Atalhos para escrever Ladder nas fases e nos testes.
import type { Contato, LinhaLadder, Paralelo, SaidaLadder } from 'motor-clp';

let n = 0;
const id = () => `f${++n}`;

/** Contato: 'boia' (NA), '/boia' (NF) ou null (ainda sem sinal). */
export const contato = (s: string | null): Contato => ({ k: 'contato', id: id(), sinal: s?.replace(/^\//, '') ?? null, negado: !!s?.startsWith('/') });
export const paralelo = (...ramos: (string | null)[][]): Paralelo => ({ k: 'paralelo', id: id(), ramos: ramos.map((r) => r.map(contato)) });
export const linha = (serie: (string | null | Paralelo | Contato)[], saida: SaidaLadder): LinhaLadder => ({
  id: id(),
  serie: serie.map((e) => (e !== null && typeof e === 'object' ? e : contato(e))),
  saida,
});
export const bobina = (sinal: string | null, k: 'bobina' | 'set' | 'reset' = 'bobina'): SaidaLadder => ({ k, sinal });
/** Contato que compara: conduz com sinal >= limite, ou abaixo dele se o nome vier com '/'. */
export const compara = (s: string, limite: number): Contato => ({ ...contato(s), limite });
export const borda = (nome: string): SaidaLadder => ({ k: 'borda', nome });
export const ctu = (nome: string, pv: number, reset: string | null): SaidaLadder => ({ k: 'contador', nome, pv, reset });
export const ton = (nome: string, ptMs: number): SaidaLadder => ({ k: 'temporizador', bloco: 'TON', nome, ptMs });
