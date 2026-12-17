# Chão de Fábrica

**[Jogar agora](https://lucasaraujo-dev.com/chao-de-fabrica/)**, sem cadastro.

A fábrica está parada, e quem programa o controlador é você. São 10 fases no navegador, de encher um tanque a tocar uma
linha inteira de envase. Se o programa estiver errado, a água transborda, o motor queima ou a garrafa cai no chão.

![A última fase: garrafas enchidas, tampadas e encaixotadas, com o programa em Ladder embaixo](docs/imagens/linha.png)

Você programa em **Ladder**, tocando nos contatos, ou em **Texto Estruturado**. São duas linguagens de CLP, o controlador
lógico programável que comanda máquina de fábrica. Quem nunca viu um CLP começa pela fase 1, que se resolve com um contato só.

## Rodar

Precisa do Node 22 ou mais novo.

```bash
npm install
npm run dev
```

Abre sem cadastro. O progresso fica só no seu navegador.

## Por dentro

O botão amarelo mostra o controlador trabalhando: lê as entradas, executa o programa, escreve as saídas e recomeça, 100
vezes por segundo. Cada linha aparece com o valor que os sinais tinham **na hora em que ela rodou**.

- **Câmera lenta** e avanço linha a linha.
- **Gráfico dos sinais.** Arraste para trás e a fábrica volta junto, até 15 segundos. Dá para parar no ciclo exato em que a
  garrafa transbordou.
- **Custo do ciclo**, medido no aparelho de quem está jogando.

![Por dentro da balança: o peso chega como número e cada linha mostra o que leu](docs/imagens/por-dentro.png)

## As fases

| Nº | Fase | Ensina |
| --- | --- | --- |
| 1 | O tanque | contato e bobina |
| 2 | A bomba nervosa | selo |
| 3 | O envase | temporizador |
| 4 | O botão vermelho | emergência com contato NF |
| 5 | A caixa de seis | contador |
| 6 | O intruso | borda e memória |
| 7 | A balança | entrada analógica |
| 8 | A prensa | comando com as duas mãos |
| 9 | O braço | sequência de movimentos |
| 10 | A linha inteira | estações esperando umas às outras |

Em [docs/fases.md](docs/fases.md) está o que dá errado em cada uma e como criar uma fase nova.

## Como é feito

```
packages/motor-clp    o CLP: Texto Estruturado e Ladder. Sem dependências, não sabe que existe jogo
packages/fabrica      as 10 fases: sensores, física e regras. Não sabe que existe tela
packages/editor-st    editor de Texto Estruturado (CodeMirror)
apps/jogo             a tela: cenas em Canvas 2D, editor de Ladder, Por dentro (Preact)
```

A cada 10 ms simulados:

```
sensores do mundo ─▶ entradas ─▶ programa ─▶ saídas ─▶ física anda 10 ms ─▶ mundo novo
                                    │                                          │
                                    └── rastro de cada linha ── histórico ─────┘
                                                                   │
                                                     cena, Ladder e Por dentro
```

O [motor-clp](packages/motor-clp) funciona sozinho, no Node ou em outra página. O README dele tem um exemplo completo.

## Decisões

**Ladder vira Texto Estruturado antes de rodar.** Com dois interpretadores, os dois acabariam discordando em algum detalhe.
Assim há uma semântica só, e a aba de texto mostra exatamente o que o Ladder virou.

**O programa é compilado em funções encadeadas, sem `eval`.** Roda em página com política de segurança restrita, e o
compilador aponta linha e coluna de cada erro.

**O rastro só existe quando alguém pede.** Anotar cada leitura deixa o ciclo de 2,2 a 4,5 vezes mais lento. Quem usa o motor
sem rastro não paga nada, porque esse código nem é gerado.

**O mundo é dado puro, copiado a cada ciclo.** Gasta memória, e por isso o histórico para em 15 segundos. Em troca, voltar no
tempo é só desenhar outro estado: não há nada para desfazer.

**Sem relógio nem sorteio na simulação.** O mesmo programa dá sempre o mesmo resultado. Se deu errado, dá errado de novo no
mesmo ciclo, e os testes rodam sem esperar o tempo passar.

**A emergência usa contato NF.** O sinal vale 1 com tudo em ordem, então fio partido também para a máquina. A fase 4 corta o
fio para mostrar por quê.

## Testes e números

```bash
npm run teste   # 206 testes
npm run tipos
npm run medir
```

- O motor é testado sozinho: linguagem, blocos, erros, rastro e Ladder.
- Cada fase tem um gabarito que precisa passar e programas errados que precisam dar **a falha certa**. Assim a pista que o
  jogo dá corresponde ao erro que a pessoa cometeu.
- As 10 fases foram vencidas só com cliques, no Chrome, em tela de 1440×900 e de 390×844 (celular emulado). Falta testar em
  celular de verdade e em outros navegadores.

Custo de um ciclo do motor compilado, em microssegundos. É a mediana de 7 rodadas de 200 mil ciclos no Node 22, numa máquina
virtual com Xeon Skylake que rodava outros processos ao mesmo tempo:

| Programa | Sem rastro | Com rastro |
| --- | --- | --- |
| partida-parada | 0,10 | 0,38 |
| esteira-temporizada | 0,56 | 2,05 |
| contador-pecas | 1,11 | 2,53 |
| separador | 1,36 | 4,12 |
| separador-altura | 1,12 | 3,54 |
| semaforo | 0,78 | 3,53 |

Um ciclo do jogo começa a cada 10.000 µs. O tempo varia com a máquina e com o que mais está rodando nela, então meça na sua
com `npm run medir`.

O jogo abre baixando 62 kB de JavaScript (gzip). O editor de texto só é baixado por quem abre a aba dele.

## Limites

- A física é simplificada: o bastante para o erro aparecer, não para dimensionar máquina.
- Serra, emergência e prensa simulam só a lógica. Na vida real, essas funções pedem relé ou CLP de segurança.
- O motor cobre um subconjunto da IEC 61131-3, listado no [README dele](packages/motor-clp/README.md). Um programa daqui
  precisa de ajustes para rodar num CLP de fabricante.
- No Ladder não dá para criar variável interna. Em Texto Estruturado dá.

## Licença

[MIT](LICENSE). As fontes National Park e JetBrains Mono vêm dos pacotes `@fontsource`, sob a SIL Open Font License 1.1.
