# Fases

| Nº | Fase | O que ensina | Como dá errado | Estado |
| --- | --- | --- | --- | --- |
| 1 | O tanque | contato, contato invertido, bobina | seca ou transborda | pronta |
| 2 | A bomba nervosa | selo (ou S e R) entre duas boias | motor esquenta e desarma, seca, transborda | pronta |
| 3 | O envase | temporizador TON | molha a esteira, garrafa transborda ou sai pela metade, linha parada | pronta |
| 4 | O botão vermelho | partida e parada, emergência com contato NF e rearme | fio rompido e a máquina não para; máquina volta sozinha depois da emergência | proposta |
| 5 | A caixa de seis | contador CTU e reset | caixa com garrafa a mais ou a menos, garrafa no chão | proposta |
| 6 | O intruso | borda de subida (R_TRIG) e memória: tirar da linha a garrafa sem tampa | empurra a garrafa boa, deixa passar a ruim | proposta |
| 7 | A balança | entrada analógica (%IW) e comparação: encher por peso em dois estágios | passa do peso, nunca chega | proposta |
| 8 | A prensa | comando bimanual: duas mãos em até 0,5 s | prensa desce com um botão calçado | proposta |
| 9 | O braço | sequência por passos (CASE ou bits de passo) | derruba a peça, bate na esteira | proposta |
| 10 | A linha inteira | tudo junto: encher, tampar, separar e encaixotar, com intertravamento entre as estações | uma estação para e as de trás empilham | proposta |

A prensa e a emergência simulam só a lógica. Numa máquina real, essas funções pedem relé ou CLP de segurança.
