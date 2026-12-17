import { bomba } from './fases/bomba.ts';
import { envase } from './fases/envase.ts';
import { tanque } from './fases/tanque.ts';
import type { Fase } from './tipos.ts';

export const FASES: Fase[] = [tanque, bomba, envase];

export * from './bancada.ts';
export * from './montar.ts';
export * from './tipos.ts';
export { BOMBA, type MundoBomba } from './fases/bomba.ts';
export { ENVASE, type Garrafa, type MundoEnvase } from './fases/envase.ts';
export { TANQUE, type MundoTanque } from './fases/tanque.ts';
export { bomba, envase, tanque };
