import { bobina, ctu, linha, paralelo, ton } from '../montar.ts';
import { rampa, type Fase } from '../tipos.ts';
import { andarCorreia, andarEncaixe, criarEncaixe, RAIO_GARRAFA, semCaixa, vendoCair, type Correia, type Encaixe } from './correia.ts';

export interface MundoLinha {
  t: number;
  correia: Correia;
  garrafas: { x: number; volume: number; tampa: boolean }[];
  bico: number;
  /** 0 em cima, 1 na boca da garrafa. */
  tampador: number;
  encaixe: Encaixe;
  derramado: number;
  parada: number;
  falha: string;
}

/** Bico em 0, tampador uma garrafa à frente, queda no meio do passo seguinte. */
export const LINHA = { espaco: 0.5, tampador: 0.5, queda: 1.25, sensor: 0.03, vazao: 0.5, boca: 0.04, capacidade: 4, meta: 2, /** m/s: a troca é mais lenta que o passo das garrafas, por isso a esteira precisa esperar. */ troca: 0.16 };

export const linhaInteira: Fase<MundoLinha> = {
  id: 'linha',
  numero: 10,
  nome: 'A linha inteira',
  assunto: 'Intertravamento entre estações',
  tarefa: 'Encher por 2 segundos, tampar, contar e encaixotar de 4 em 4, tudo na mesma esteira. Quem está atrás espera quem está na frente. Despache 2 caixas de garrafas cheias e tampadas.',
  entradas: [
    { nome: 'garrafa', endereco: '%IX0.0', rotulo: 'Garrafa no bico', ligado: 'tem garrafa no bico e no tampador', desligado: 'nada embaixo do bico' },
    { nome: 'caiu', endereco: '%IX0.1', rotulo: 'Feixe da queda', ligado: 'passou garrafa agora', desligado: 'nada caindo' },
    { nome: 'sem_caixa', endereco: '%IX0.2', rotulo: 'Falta de caixa', ligado: 'não tem caixa no lugar', desligado: 'caixa no lugar' },
  ],
  saidas: [
    { nome: 'esteira', endereco: '%QX0.0', rotulo: 'Motor da esteira', ligado: 'andando', desligado: 'parada' },
    { nome: 'bico', endereco: '%QX0.1', rotulo: 'Bico de enchimento', ligado: 'aberto', desligado: 'fechado' },
    { nome: 'tampador', endereco: '%QX0.2', rotulo: 'Cilindro do tampador', ligado: 'descendo', desligado: 'subindo' },
    { nome: 'troca', endereco: '%QX0.3', rotulo: 'Esteira das caixas', ligado: 'trocando a caixa', desligado: 'parada' },
  ],
  falhas: [
    { codigo: 'derramou', titulo: 'Molhou a esteira', oque: 'O bico abriu sem garrafa embaixo.', pista: 'Bico só com garrafa no lugar e tempo1 ainda contando.' },
    { codigo: 'transbordou', titulo: 'A garrafa transbordou', oque: 'O bico ficou aberto mais do que 2 segundos.', pista: 'tempo1.Q precisa fechar o bico, mesmo que a esteira esteja esperando a caixa.' },
    { codigo: 'mal-cheia', titulo: 'Garrafa pela metade na caixa', oque: 'Caiu na caixa uma garrafa que não encheu.', pista: 'A esteira só anda com garrafa no bico depois de tempo1.Q.' },
    { codigo: 'sem-tampa', titulo: 'Garrafa sem tampa na caixa', oque: 'A garrafa passou pelo tampador e saiu sem tampa.', pista: 'O tampador leva 0,3 s para descer. Ele precisa trabalhar enquanto a esteira está parada.' },
    { codigo: 'bateu', titulo: 'O tampador ficou embaixo', oque: 'A esteira andou com o tampador na garrafa.', pista: 'Ele precisa subir antes de a esteira soltar. Um segundo temporizador, de 1 s, resolve.' },
    { codigo: 'chao', titulo: 'Garrafa no chão', oque: 'Caiu garrafa sem caixa embaixo.', pista: 'Conta fechada ou falta de caixa têm que parar a esteira.' },
    { codigo: 'a-menos', titulo: 'Caixa incompleta', oque: 'Saiu uma caixa com menos de 4 garrafas.', pista: 'Confira o número do contador e se ele zera com sem_caixa.' },
    { codigo: 'a-mais', titulo: 'Garrafa a mais', oque: 'Caiu a quinta garrafa numa caixa de 4.', pista: 'conta1.Q precisa parar a esteira e chamar a troca.' },
    { codigo: 'parou', titulo: 'A linha ficou parada', oque: 'Nada se mexe há 8 segundos.', pista: 'Veja no “Por dentro” qual contato está segurando a esteira.' },
  ],
  dicas: [
    'Você já resolveu cada pedaço: o bico e a esteira no envase, a conta e a troca na caixa de seis. Comece copiando essas linhas.',
    'A esteira junta tudo: (sem garrafa OU tempo1.Q) E a conta não fechou E tem caixa. O tampador usa um tempo só dele, mais curto.',
    'tempo1 em 2 s e tempo2 em 1 s, os dois com garrafa. Bico: garrafa e tempo1.Q invertido. Tampador: garrafa e tempo2.Q invertido. conta1 até 4, zera com sem_caixa. Troca: conta1.Q ou sem_caixa.',
  ],
  ferramentas: ['bobina', 'set', 'reset', 'temporizador', 'contador', 'borda'],
  inicial: [linha(['garrafa'], ton('tempo1', 2000)), linha([null], bobina('bico')), linha([null], bobina('tampador')), linha(['caiu'], ctu('conta1', 4, null)), linha([null], bobina('troca')), linha([null], bobina('esteira'))],
  gabarito: [
    linha(['garrafa'], ton('tempo1', 2000)),
    linha(['garrafa'], ton('tempo2', 1000)),
    linha(['garrafa', '/tempo1.Q'], bobina('bico')),
    linha(['garrafa', '/tempo2.Q'], bobina('tampador')),
    linha(['caiu'], ctu('conta1', 4, 'sem_caixa')),
    linha([paralelo(['conta1.Q'], ['sem_caixa'])], bobina('troca')),
    linha([paralelo(['/garrafa'], ['tempo1.Q']), '/conta1.Q', '/sem_caixa'], bobina('esteira')),
  ],

  criar: () => ({
    t: 0,
    correia: { velocidade: 0, andado: 0 },
    garrafas: [0, 1, 2, 3, 4].map((i) => ({ x: -0.25 - i * LINHA.espaco, volume: 0, tampa: false })),
    bico: 0,
    tampador: 0,
    encaixe: criarEncaixe(),
    derramado: 0,
    parada: 0,
    falha: '',
  }),
  andar(m, [esteira, bico, tampador, troca], dt) {
    m.t += dt;
    const dx = andarCorreia(m.correia, esteira, dt);
    m.bico = rampa(m.bico, bico ? 1 : 0, 20, dt);
    m.tampador = rampa(m.tampador, tampador ? 1 : 0, 1 / 0.3, dt);
    for (const g of m.garrafas) g.x += dx;

    const jato = m.bico * LINHA.vazao * dt;
    const alvo = m.garrafas.find((g) => Math.abs(g.x) <= LINHA.boca);
    if (alvo) alvo.volume += jato;
    else m.derramado += jato;
    if (alvo && alvo.volume > 1.15) m.falha ||= 'transbordou';
    if (m.derramado > 0.12) m.falha ||= 'derramou';

    const noTampador = m.garrafas.find((g) => Math.abs(g.x - LINHA.tampador) < 0.1);
    if (noTampador) {
      if (m.tampador > 0.6 && m.correia.velocidade > 0.02) m.falha ||= 'bateu';
      if (m.tampador >= 1 && Math.abs(noTampador.x - LINHA.tampador) <= LINHA.boca) noTampador.tampa = true;
    }

    if (m.garrafas[0].x >= LINHA.queda) {
      const g = m.garrafas.shift()!;
      if (g.volume < 0.9) m.falha ||= 'mal-cheia';
      else if (!g.tampa) m.falha ||= 'sem-tampa';
      m.encaixe.caindo.push(0);
    }
    const ultima = m.garrafas[m.garrafas.length - 1];
    if (ultima.x > -1.8) m.garrafas.push({ x: ultima.x - LINHA.espaco, volume: 0, tampa: false });

    const e = m.encaixe;
    andarEncaixe(e, troca, LINHA.capacidade, dt, LINHA.troca);
    if (e.noChao) m.falha ||= 'chao';
    if (e.aMais) m.falha ||= 'a-mais';
    if (e.aMenos) m.falha ||= 'a-menos';
    m.parada = m.correia.velocidade > 0 || m.bico > 0 || troca ? 0 : m.parada + dt;
    if (m.parada > 8) m.falha ||= 'parou';
  },
  sentir: (m) => [m.garrafas.some((g) => Math.abs(g.x - LINHA.sensor) <= RAIO_GARRAFA), vendoCair(m.encaixe), semCaixa(m.encaixe)],
  julgar(m) {
    if (m.falha) return { tipo: 'falhou', codigo: m.falha };
    const { feitas } = m.encaixe;
    if (feitas >= LINHA.meta) return { tipo: 'passou' };
    return { tipo: 'rodando', progresso: feitas / LINHA.meta, texto: `${feitas} de ${LINHA.meta} caixas` };
  },
};
