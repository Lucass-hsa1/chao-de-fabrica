import { ESCALA_ANALOGICA, type LinhaLadder, type SaidaLadder } from 'motor-clp';

/** Período de varredura do controlador do jogo. O mundo físico anda no mesmo passo. */
export const PERIODO_MS = 10;

export interface Sinal {
  /** Nome usado no programa. */
  nome: string;
  endereco: string;
  /** Nome da peça na fábrica. */
  rotulo: string;
  /** O que 1 e 0 querem dizer na prática. */
  ligado: string;
  desligado: string;
  /** Só em entrada analógica (%IW): quanto valem 10 V, e de quanto em quanto o limite anda na tela. */
  escala?: { max: number; unidade: string; passo: number };
}

export interface Falha {
  codigo: string;
  titulo: string;
  /** O que aconteceu na fábrica. */
  oque: string;
  /** Para onde olhar no programa. */
  pista: string;
}

export type Situacao = { tipo: 'rodando'; progresso: number; texto: string } | { tipo: 'passou' } | { tipo: 'falhou'; codigo: string };

/**
 * Uma fase: o mundo (dados puros), como ele anda e o que conta como certo ou errado.
 * `M` precisa ser um objeto simples, porque o histórico guarda uma cópia por ciclo.
 */
export interface Fase<M = any> {
  id: string;
  numero: number;
  nome: string;
  /** A tarefa, em linguagem de gente. */
  tarefa: string;
  /** O que a fase ensina, para o carimbo do desenho. */
  assunto: string;
  entradas: Sinal[];
  saidas: Sinal[];
  falhas: Falha[];
  dicas: string[];
  /** Saídas do Ladder liberadas nesta fase. */
  ferramentas: SaidaLadder['k'][];
  inicial: LinhaLadder[];
  gabarito: LinhaLadder[];
  criar(): M;
  /** Anda `dt` segundos com as saídas do CLP. Altera `m`. */
  andar(m: M, saidas: boolean[], dt: number): void;
  /** O que os sensores enxergam agora. */
  sentir(m: M): (boolean | number)[];
  julgar(m: M): Situacao;
}

/** Unidade de engenharia (kg) para contagens do conversor (0..27648), e de volta. */
export const contagens = (s: Sinal, valor: number) => Math.round((valor / s.escala!.max) * ESCALA_ANALOGICA);
export const unidade = (s: Sinal, contagem: number) => (contagem / ESCALA_ANALOGICA) * s.escala!.max;

/** Aproxima `atual` de `alvo` com taxa constante: válvula abrindo, motor acelerando. */
export function rampa(atual: number, alvo: number, porSegundo: number, dt: number): number {
  const passo = porSegundo * dt;
  return atual < alvo ? Math.min(alvo, atual + passo) : Math.max(alvo, atual - passo);
}

/** Boia de nível: liga em `nivel` e só desliga um pouco abaixo, como a chave de verdade. */
export function boia(estava: boolean, volume: number, nivel: number): boolean {
  return volume >= (estava ? nivel - 0.02 : nivel);
}
