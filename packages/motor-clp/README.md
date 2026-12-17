# motor-clp

Interpretador de Texto Estruturado e Ladder, num subconjunto da IEC 61131-3, com rastro de execução. É TypeScript sem
dependências e sem `eval`. Roda no navegador e no Node.

```js
import { clp } from 'motor-clp';

const r = clp.compilarST(`
VAR
  boia AT %IX0.0 : BOOL;
  valvula AT %QX0.0 : BOOL;
END_VAR
valvula := NOT boia;
`, { rastro: true });
if (!r.ok) throw new Error(r.erros[0].mensagem);

const memoria = clp.criarMemoria(8, 8); // 8 entradas e 8 saídas digitais
const rastro = { passos: [], cortado: false };

memoria.entradas[0] = false;                        // 1. lê os sensores
clp.executarCiclo(r.programa, memoria, 10, rastro); // 2. executa um ciclo de 10 ms
console.log(memoria.saidas[0]);                     // 3. true: a válvula abre
console.log(rastro.passos[0].leituras[0]);          // boia valia false quando a linha rodou
```

O tempo só anda quando você chama `executarCiclo`: o terceiro argumento é quantos milissegundos se passaram. Por isso um
temporizador de 10 minutos é testado num instante.

## O que a linguagem aceita

- **Comandos:** atribuição, `IF`, `CASE`, `FOR`, `WHILE`, `REPEAT`, `EXIT`, `CONTINUE`, `RETURN`
- **Tipos:** `BOOL`, inteiros de `SINT` a `ULINT`, `BYTE` a `LWORD`, `REAL`, `LREAL`, `TIME` e vetor de uma dimensão
- **Blocos:** `TON`, `TOF`, `TP`, `CTU`, `CTD`, `CTUD`, `R_TRIG`, `F_TRIG`, `SR`, `RS`
- **Endereços:** `%IX` (entrada digital), `%QX` (saída digital) e `%IW` (entrada analógica, 0 a 27648 para 0 a 10 V)
- **Funções:** matemáticas, seleção, deslocamento de bits e conversão de tipo

**Fica de fora:** `STRING`, saída analógica, vetor de mais de uma dimensão, vetor de blocos e `FUNCTION` ou
`FUNCTION_BLOCK` próprios. Nesses casos o compilador avisa a linha e o motivo.

## Ladder

`ladderParaST(programa)` recebe o diagrama como dados e devolve o Texto Estruturado equivalente, com a linha de cada degrau.
`fluxoDaLinha(linha, valor)` diz por onde a energia passa, para quem for desenhar. Exemplos em
[`testes/ladder.test.ts`](testes/ladder.test.ts).

## Proteções

Um laço que passa de 100 mil voltas no mesmo ciclo, uma divisão por zero ou um índice fora do vetor param o controlador: as
saídas desligam e `memoria.erro` diz a linha.

Licença MIT.
