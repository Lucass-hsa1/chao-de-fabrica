// CLP: interpretador de Texto Estruturado (IEC 61131-3, subconjunto). Contrato em ./api.ts.
//
// Léxico (lexico.ts) -> árvore (sintaxe.ts) -> checagem de nomes/tipos e geração de funções (compilador.ts).
// Nada de eval: o programa vira um encadeamento de closures que lê/escreve memoria.variaveis.

import type { CLPApi, MemoriaCLP, ProgramaST } from './api.ts';
import { ProgramaCompilado, compilar, executarCiclo, lerVariaveis } from './compilador.ts';

function interno(p: ProgramaST): ProgramaCompilado | null {
  return p instanceof ProgramaCompilado ? p : null;
}

export const clp: CLPApi = {
  compilarST(fonte, opcoes) {
    return compilar(fonte ?? '', opcoes);
  },
  criarMemoria(entradas, saidas, analogicas = 0): MemoriaCLP {
    return {
      entradas: Array(Math.max(0, entradas)).fill(false),
      saidas: Array(Math.max(0, saidas)).fill(false),
      analogicas: Array(Math.max(0, Math.floor(analogicas) || 0)).fill(0),
      variaveis: {},
    };
  },
  executarCiclo(programa, memoria, dtMs, rastro) {
    const p = interno(programa);
    if (p) executarCiclo(p, memoria, dtMs, rastro);
  },
  lerVariaveis(programa, memoria) {
    const p = interno(programa);
    return p ? lerVariaveis(p, memoria) : {};
  },
};

export type { CLPApi, ErroST, LeituraRastro, MemoriaCLP, OpcoesCompilacao, PassoRastro, ProgramaST, Rastro, ResultadoST } from './api.ts';
export { ESCALA_ANALOGICA } from './api.ts';
export { formatarValor, formatarTempo } from './tiposST.ts';
export { LIMITE_PASSOS, LIMITE_VOLTAS } from './compilador.ts';
export { MODELOS_ST, PROGRAMA_VAZIO, type ModeloST } from './modelos.ts';
export * from './ladder.ts';
