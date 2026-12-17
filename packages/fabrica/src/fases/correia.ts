// O que as fases com esteira têm em comum.
import { rampa } from '../tipos.ts';

/** m/s e m/s²: a correia leva 0,15 s para arrancar ou parar. */
export const CORREIA = { velocidade: 0.4, aceleracao: 0.4 / 0.15 };
export const RAIO_GARRAFA = 0.06;

export interface Correia {
  velocidade: number;
  /** Quanto já andou, em metros. */
  andado: number;
}

/** Acelera ou freia e devolve quanto a correia andou neste passo. */
export function andarCorreia(c: Correia, ligada: boolean, dt: number): number {
  c.velocidade = rampa(c.velocidade, ligada ? CORREIA.velocidade : 0, CORREIA.aceleracao, dt);
  const dx = c.velocidade * dt;
  c.andado += dx;
  return dx;
}

/** Encaixotamento: garrafas caindo da ponta da esteira e caixas trocando embaixo. */
export interface Encaixe {
  /** Segundos desde que cada garrafa saiu da ponta. */
  caindo: number[];
  /** x = 0 embaixo da ponta. */
  caixas: { x: number; n: number }[];
  velCaixa: number;
  feitas: number;
  noChao: number;
  aMenos: number;
  aMais: number;
}

export const ENCAIXE = { queda: 0.25, feixe: 0.15, espaco: 0.6, velocidade: 0.35 };

export const criarEncaixe = (): Encaixe => ({ caindo: [], caixas: [0, 1, 2].map((i) => ({ x: -i * ENCAIXE.espaco, n: 0 })), velCaixa: 0, feitas: 0, noChao: 0, aMenos: 0, aMais: 0 });

export function andarEncaixe(e: Encaixe, trocar: boolean, capacidade: number, dt: number, velocidade = ENCAIXE.velocidade) {
  e.velCaixa = rampa(e.velCaixa, trocar ? velocidade : 0, velocidade / 0.15, dt);
  for (const c of e.caixas) {
    const antes = c.x;
    c.x += e.velCaixa * dt;
    if (antes < 0.25 && c.x >= 0.25) {
      if (c.n < capacidade) e.aMenos++;
      else e.feitas++;
    }
  }
  if (e.caixas[0].x > 1.8) e.caixas.shift();
  const ultima = e.caixas[e.caixas.length - 1];
  if (ultima.x > -1.2) e.caixas.push({ x: ultima.x - ENCAIXE.espaco, n: 0 });

  e.caindo = e.caindo.map((t) => t + dt);
  while (e.caindo.length && e.caindo[0] >= ENCAIXE.queda) {
    e.caindo.shift();
    const c = e.caixas.find((x) => Math.abs(x.x) < 0.1);
    if (!c) e.noChao++;
    else if (++c.n > capacidade) e.aMais++;
  }
}

/** Uma garrafa está cruzando o feixe da queda. */
export const vendoCair = (e: Encaixe) => e.caindo.some((t) => t < ENCAIXE.feixe);
export const semCaixa = (e: Encaixe) => !e.caixas.some((c) => Math.abs(c.x) < 0.04);
