import { bobina, ctu, linha, paralelo } from '../montar.ts';
import type { Fase } from '../tipos.ts';
import { andarCorreia, andarEncaixe, criarEncaixe, semCaixa, vendoCair, type Correia, type Encaixe } from './correia.ts';

export interface MundoCaixa {
  t: number;
  correia: Correia;
  /** Posição das garrafas, em metros. Em 0 elas caem. */
  garrafas: number[];
  encaixe: Encaixe;
  parada: number;
}

export const CAIXA = { capacidade: 6, espaco: 0.25, meta: 2 };

export const caixa: Fase<MundoCaixa> = {
  id: 'caixa',
  numero: 5,
  nome: 'A caixa de seis',
  assunto: 'Contador (CTU)',
  tarefa: 'Cabem 6 garrafas em cada caixa. Conte as que caem, pare a esteira na sexta e troque a caixa. A troca só termina quando a caixa nova chega no lugar. Despache 2 caixas certas.',
  entradas: [
    { nome: 'caiu', endereco: '%IX0.0', rotulo: 'Feixe da queda', ligado: 'passou garrafa agora', desligado: 'nada caindo' },
    { nome: 'sem_caixa', endereco: '%IX0.1', rotulo: 'Falta de caixa', ligado: 'não tem caixa no lugar', desligado: 'caixa no lugar' },
  ],
  saidas: [
    { nome: 'esteira', endereco: '%QX0.0', rotulo: 'Esteira das garrafas', ligado: 'andando', desligado: 'parada' },
    { nome: 'troca', endereco: '%QX0.1', rotulo: 'Esteira das caixas', ligado: 'trocando a caixa', desligado: 'parada' },
  ],
  falhas: [
    { codigo: 'a-menos', titulo: 'Caixa incompleta', oque: 'Saiu uma caixa com menos de 6 garrafas.', pista: 'Confira até quanto o contador conta e se ele zera a cada caixa: sem_caixa é um bom sinal para zerar.' },
    { codigo: 'a-mais', titulo: 'Garrafa a mais', oque: 'Caiu a sétima garrafa numa caixa onde cabem 6.', pista: 'Quando conta1.Q liga, a conta fechou: a esteira precisa parar na hora.' },
    { codigo: 'chao', titulo: 'Garrafa no chão', oque: 'Caiu garrafa sem caixa embaixo.', pista: 'A esteira também precisa esperar a caixa nova: sem_caixa tem que cortar a linha dela.' },
    { codigo: 'parou', titulo: 'A linha ficou parada', oque: 'Nada se mexe há 8 segundos.', pista: 'A esteira anda quando a conta não fechou e tem caixa. A troca anda quando a conta fechou ou está faltando caixa.' },
  ],
  dicas: [
    'O contador soma 1 cada vez que a linha dele liga. conta1.Q liga quando chega no número, e o sinal de zerar devolve a conta a 0.',
    'Assim que a caixa cheia sai do lugar, sem_caixa liga e zera a conta. Aí conta1.Q desliga: a troca precisa continuar por causa de sem_caixa.',
    'Linha 1: conta até 6, zera com sem_caixa. Linha 2: conta1.Q em paralelo com sem_caixa. Linha 3: conta1.Q e sem_caixa em série, os dois invertidos.',
  ],
  ferramentas: ['bobina', 'set', 'reset', 'temporizador', 'contador'],
  inicial: [linha(['caiu'], ctu('conta1', 4, null)), linha([null], bobina('troca')), linha([null], bobina('esteira'))],
  gabarito: [linha(['caiu'], ctu('conta1', 6, 'sem_caixa')), linha([paralelo(['conta1.Q'], ['sem_caixa'])], bobina('troca')), linha(['/conta1.Q', '/sem_caixa'], bobina('esteira'))],

  criar: () => ({ t: 0, correia: { velocidade: 0, andado: 0 }, garrafas: Array.from({ length: 9 }, (_, i) => -0.2 - i * CAIXA.espaco), encaixe: criarEncaixe(), parada: 0 }),
  andar(m, [esteira, troca], dt) {
    m.t += dt;
    const dx = andarCorreia(m.correia, esteira, dt);
    m.garrafas = m.garrafas.map((x) => x + dx);
    if (m.garrafas[0] >= 0) {
      m.garrafas.shift();
      m.encaixe.caindo.push(0);
    }
    const ultima = m.garrafas[m.garrafas.length - 1];
    if (ultima > -2) m.garrafas.push(ultima - CAIXA.espaco);
    andarEncaixe(m.encaixe, troca, CAIXA.capacidade, dt);
    m.parada = esteira || troca ? 0 : m.parada + dt;
  },
  sentir: (m) => [vendoCair(m.encaixe), semCaixa(m.encaixe)],
  julgar({ encaixe: e, parada }) {
    if (e.noChao) return { tipo: 'falhou', codigo: 'chao' };
    if (e.aMais) return { tipo: 'falhou', codigo: 'a-mais' };
    if (e.aMenos) return { tipo: 'falhou', codigo: 'a-menos' };
    if (parada > 8) return { tipo: 'falhou', codigo: 'parou' };
    if (e.feitas >= CAIXA.meta) return { tipo: 'passou' };
    return { tipo: 'rodando', progresso: e.feitas / CAIXA.meta, texto: `${e.feitas} de ${CAIXA.meta} caixas` };
  },
};
