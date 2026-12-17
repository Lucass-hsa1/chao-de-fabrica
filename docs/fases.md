# Fases

| Nº | Fase | O que ensina | Como dá errado |
| --- | --- | --- | --- |
| 1 | O tanque | contato, contato invertido, bobina | seca ou transborda |
| 2 | A bomba nervosa | selo (ou S e R) entre duas boias | o motor esquenta e desarma, o tanque seca ou transborda |
| 3 | O envase | temporizador TON | molha a esteira, a garrafa transborda ou sai pela metade, a linha para |
| 4 | O botão vermelho | partida, parada e emergência com contato NF | a serra não pega, não para, liga sozinha ou ignora o fio rompido |
| 5 | A caixa de seis | contador CTU e o sinal que zera | caixa com garrafa a mais ou a menos, garrafa no chão |
| 6 | O intruso | borda de subida (R_TRIG) e memória (S e R) | empurra a garrafa boa, deixa passar a sem tampa, derruba a seguinte |
| 7 | A balança | entrada analógica (%IW) e comparação, enchimento em dois estágios | passa do peso, falta peso, demora, derrama na troca |
| 8 | A prensa | comando bimanual: os dois botões em até 0,5 s | desce com um botão calçado, ou sobe no meio do curso |
| 9 | O braço | sequência de movimentos confirmada por sensor | derruba a peça, bate, vai de mão vazia |
| 10 | A linha inteira | tudo junto, com uma estação esperando a outra | todas as falhas das fases 3 e 5, mais garrafa sem tampa e tampador preso |

Cada fase tem um gabarito que passa no teste e programas errados que precisam dar a falha certa. Estão em
[`packages/fabrica/testes/fases.test.ts`](../packages/fabrica/testes/fases.test.ts).

## Criar uma fase

1. Crie `packages/fabrica/src/fases/minha.ts` com um objeto `Fase`: entradas, saídas, o mundo inicial (`criar`), a física
   (`andar`), os sensores (`sentir`) e o resultado (`julgar`). O mundo tem que ser dado puro, sem classe nem função,
   porque é copiado a cada ciclo. Também não pode usar relógio nem sorteio.
2. Registre em `FASES`, no `packages/fabrica/src/index.ts`.
3. Desenhe em `apps/jogo/src/cena/`. A cena recebe o mundo e o tempo, e não guarda nada.
4. Escreva os testes dos erros típicos. Os testes gerais já valem para a fase nova: o gabarito passa, o programa inicial
   não passa, a fábrica continua sem falhar depois da vitória e duas execuções dão o mesmo resultado.

## Segurança

A serra, a emergência e a prensa simulam só a lógica. Numa máquina de verdade, essas funções pedem relé ou CLP de segurança,
e um CLP comum com um programa igual ao do jogo não basta.
