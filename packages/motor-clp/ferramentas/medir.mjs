// Mede o motor compilado (dist), fora do jogo: prova que ele roda sozinho no Node e quanto custa um ciclo.
import { clp, MODELOS_ST } from 'motor-clp';

const RODADAS = 7;
const CICLOS = 200_000;

function medir(fonte, rastro) {
  const r = clp.compilarST(fonte, { rastro });
  if (!r.ok) throw new Error(r.erros[0].mensagem);
  const tempos = [];
  for (let k = 0; k <= RODADAS; k++) {
    const m = clp.criarMemoria(16, 16);
    const anotado = rastro ? { passos: [], cortado: false } : undefined;
    const t = performance.now();
    for (let i = 0; i < CICLOS; i++) {
      m.entradas[0] = i % 400 < 200;
      m.entradas[1] = i % 900 > 880;
      clp.executarCiclo(r.programa, m, 10, anotado);
    }
    if (k) tempos.push(((performance.now() - t) * 1000) / CICLOS); // a primeira só aquece
  }
  return tempos.sort((a, b) => a - b)[RODADAS >> 1];
}

console.log(`Node ${process.version}, mediana de ${RODADAS} rodadas de ${CICLOS.toLocaleString('pt-BR')} ciclos\n`);
console.table(
  Object.fromEntries(MODELOS_ST.map(({ id, codigo }) => [id, { 'µs por ciclo': +medir(codigo, false).toFixed(3), 'com rastro': +medir(codigo, true).toFixed(3) }])),
);
