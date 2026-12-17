import { balanca } from './fases/balanca.ts';
import { bomba } from './fases/bomba.ts';
import { braco } from './fases/braco.ts';
import { caixa } from './fases/caixa.ts';
import { emergencia } from './fases/emergencia.ts';
import { envase } from './fases/envase.ts';
import { intruso } from './fases/intruso.ts';
import { linhaInteira } from './fases/linha.ts';
import { prensa } from './fases/prensa.ts';
import { tanque } from './fases/tanque.ts';
import type { Fase } from './tipos.ts';

export const FASES: Fase[] = [tanque, bomba, envase, emergencia, caixa, intruso, balanca, prensa, braco, linhaInteira];

export * from './bancada.ts';
export * from './montar.ts';
export * from './tipos.ts';
export * from './fases/balanca.ts';
export * from './fases/bomba.ts';
export * from './fases/braco.ts';
export * from './fases/caixa.ts';
export * from './fases/correia.ts';
export * from './fases/emergencia.ts';
export * from './fases/envase.ts';
export * from './fases/intruso.ts';
export * from './fases/linha.ts';
export * from './fases/prensa.ts';
export * from './fases/tanque.ts';
