import { bobina, linha, ton } from '../montar.ts';
import { rampa, type Fase } from '../tipos.ts';

export interface Garrafa {
  id: number;
  /** Posição do centro, em metros. O bico fica em 0 e a esteira anda para +x. */
  x: number;
  /** 1 = cheia na marca. */
  volume: number;
}

export interface MundoEnvase {
  t: number;
  garrafas: Garrafa[];
  proxima: number;
  /** m/s */
  velocidade: number;
  /** Quanto a correia já andou, em metros (só para desenhar). */
  andado: number;
  bico: number;
  sensor: boolean;
  boas: number;
  ruins: number;
  derramado: number;
  /** Segundos sem nada se mexer. */
  parada: number;
  /** O bico está acertando a boca de alguma garrafa. */
  acertando: boolean;
}

export const ENVASE = {
  velocidade: 0.4,
  /** m/s²: a correia não para na hora, e o sensor fica adiantado para compensar. */
  aceleracao: 0.4 / 0.15,
  espaco: 0.5,
  raio: 0.06,
  sensor: 0.03,
  boca: 0.04,
  /** Garrafas por segundo com o bico aberto. */
  vazao: 0.5,
  saida: 0.3,
  meta: 4,
};

export const envase: Fase<MundoEnvase> = {
  id: 'envase',
  numero: 3,
  nome: 'O envase',
  assunto: 'Temporizador (TON)',
  tarefa: 'O bico leva 2 segundos para encher uma garrafa. Pare a esteira quando a garrafa chegar, encha e solte. Entregue 4 garrafas cheias sem molhar a esteira.',
  entradas: [{ nome: 'garrafa', endereco: '%IX0.0', rotulo: 'Sensor de garrafa', ligado: 'tem garrafa embaixo do bico', desligado: 'nada embaixo do bico' }],
  saidas: [
    { nome: 'esteira', endereco: '%QX0.0', rotulo: 'Motor da esteira', ligado: 'andando', desligado: 'parada' },
    { nome: 'bico', endereco: '%QX0.1', rotulo: 'Bico de enchimento', ligado: 'aberto', desligado: 'fechado' },
  ],
  falhas: [
    { codigo: 'derramou', titulo: 'Molhou a esteira', oque: 'O bico abriu sem garrafa embaixo.', pista: 'O bico só pode abrir com o sensor vendo garrafa e com a esteira parada.' },
    { codigo: 'transbordou', titulo: 'A garrafa transbordou', oque: 'O bico ficou aberto mais do que 2 segundos.', pista: 'O tempo acabou quando tempo1.Q liga. É ele que precisa fechar o bico.' },
    { codigo: 'mal-cheia', titulo: 'Saiu garrafa pela metade', oque: 'A garrafa foi embora antes de encher.', pista: 'Confira o tempo do TON e se a esteira espera tempo1.Q para voltar a andar.' },
    { codigo: 'parou', titulo: 'A linha ficou parada', oque: 'Nada se mexe há 8 segundos.', pista: 'A esteira anda em dois casos: quando não tem garrafa embaixo do bico, ou quando o tempo já acabou.' },
  ],
  dicas: [
    'A linha 1 já conta o tempo: com garrafa no sensor, tempo1 começa a contar e tempo1.Q liga no fim. Falta acertar o tempo e usar esse sinal nas outras linhas.',
    'Bico: tem garrafa E o tempo não acabou. Esteira: não tem garrafa OU o tempo acabou.',
    'Linha 1: tempo em 2 s. Linha 2: garrafa em série com tempo1.Q invertido. Linha 3: garrafa invertida, com tempo1.Q em paralelo.',
  ],
  ferramentas: ['bobina', 'set', 'reset', 'temporizador'],
  inicial: [linha(['garrafa'], ton('tempo1', 500)), linha([null], bobina('bico')), linha([null], bobina('esteira'))],
  gabarito: [
    linha(['garrafa'], ton('tempo1', 2000)),
    linha(['garrafa', '/tempo1.Q'], bobina('bico')),
    linha([{ k: 'paralelo', id: 'g', ramos: [[{ k: 'contato', id: 'ga', sinal: 'garrafa', negado: true }], [{ k: 'contato', id: 'gb', sinal: 'tempo1.Q', negado: false }]] }], bobina('esteira')),
  ],

  criar: () => ({
    t: 0,
    garrafas: [0, 1, 2, 3].map((i) => ({ id: i, x: -0.4 - i * ENVASE.espaco, volume: 0 })),
    proxima: 4,
    velocidade: 0,
    andado: 0,
    bico: 0,
    sensor: false,
    boas: 0,
    ruins: 0,
    derramado: 0,
    parada: 0,
    acertando: false,
  }),
  andar(m, [esteira, bico], dt) {
    m.t += dt;
    m.velocidade = rampa(m.velocidade, esteira ? ENVASE.velocidade : 0, ENVASE.aceleracao, dt);
    m.bico = rampa(m.bico, bico ? 1 : 0, 20, dt);
    const dx = m.velocidade * dt;
    m.andado += dx;
    for (const g of m.garrafas) {
      const antes = g.x;
      g.x += dx;
      if (antes < ENVASE.saida && g.x >= ENVASE.saida) {
        if (g.volume >= 0.9) m.boas++;
        else m.ruins++;
      }
    }
    if (m.garrafas[0].x > 2.5) m.garrafas.shift();
    const ultima = m.garrafas[m.garrafas.length - 1];
    if (ultima.x > -2) m.garrafas.push({ id: m.proxima++, x: ultima.x - ENVASE.espaco, volume: 0 });

    const alvo = m.garrafas.find((g) => Math.abs(g.x) <= ENVASE.boca);
    const jato = m.bico * ENVASE.vazao * dt;
    m.acertando = !!alvo;
    if (alvo) alvo.volume += jato;
    else m.derramado += jato;
    m.sensor = m.garrafas.some((g) => Math.abs(g.x - ENVASE.sensor) <= ENVASE.raio);
    m.parada = m.velocidade > 0 || m.bico > 0 ? 0 : m.parada + dt;
  },
  sentir: (m) => [m.sensor],
  julgar(m) {
    if (m.derramado > 0.12) return { tipo: 'falhou', codigo: 'derramou' };
    if (m.garrafas.some((g) => g.volume > 1.15)) return { tipo: 'falhou', codigo: 'transbordou' };
    if (m.ruins) return { tipo: 'falhou', codigo: 'mal-cheia' };
    if (m.parada > 8) return { tipo: 'falhou', codigo: 'parou' };
    if (m.boas >= ENVASE.meta) return { tipo: 'passou' };
    return { tipo: 'rodando', progresso: m.boas / ENVASE.meta, texto: `${m.boas} de ${ENVASE.meta} garrafas` };
  },
};
