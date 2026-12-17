import { bobina, borda, linha } from '../montar.ts';
import { rampa, type Fase } from '../tipos.ts';
import { andarCorreia, CORREIA, RAIO_GARRAFA, type Correia } from './correia.ts';

export interface MundoIntruso {
  t: number;
  correia: Correia;
  garrafas: { x: number; tampa: boolean }[];
  proxima: number;
  /** Curso do pistão, 0 recolhido e 1 avançado. */
  pistao: number;
  /** Garrafas empurradas para fora: segundos desde o empurrão. */
  fora: { x: number; t: number; tampa: boolean }[];
  certas: number;
  falha: string;
}

/** Quais garrafas vêm com tampa. */
const SEQUENCIA = [1, 1, 0, 1, 0, 0, 1, 1, 0, 1];
export const INTRUSO = { espaco: 0.35, tampa: -0.045, feixeTampa: 0.03, meta: 8 };

const nova = (i: number, x: number) => ({ x, tampa: SEQUENCIA[i % SEQUENCIA.length] === 1 });

export const intruso: Fase<MundoIntruso> = {
  id: 'intruso',
  numero: 6,
  nome: 'O intruso',
  assunto: 'Borda de subida (R_TRIG) e memória',
  tarefa: 'Tem garrafa sem tampa no meio das boas, e a esteira não para. Olhe a tampa no instante em que a garrafa chega e empurre só as ruins. Acerte 8 garrafas seguidas.',
  entradas: [
    { nome: 'garrafa', endereco: '%IX0.0', rotulo: 'Sensor de garrafa', ligado: 'tem garrafa na frente do pistão', desligado: 'nada na frente do pistão' },
    { nome: 'tampa', endereco: '%IX0.1', rotulo: 'Sensor de tampa', ligado: 'vendo uma tampa', desligado: 'nenhuma tampa à vista' },
    { nome: 'avancado', endereco: '%IX0.2', rotulo: 'Fim de curso do pistão', ligado: 'pistão todo para fora', desligado: 'pistão ainda não chegou no fim' },
  ],
  saidas: [{ nome: 'pistao', endereco: '%QX0.0', rotulo: 'Válvula do pistão', ligado: 'avançando', desligado: 'recolhendo' }],
  falhas: [
    { codigo: 'boa-fora', titulo: 'Empurrou garrafa boa', oque: 'Foi para o refugo uma garrafa com tampa.', pista: 'A tampa passa pelo sensor antes de a garrafa terminar de passar. Só vale olhar no instante da chegada: use um detector de borda.' },
    { codigo: 'passou-ruim', titulo: 'Passou garrafa sem tampa', oque: 'Uma garrafa sem tampa seguiu pela linha.', pista: 'Na chegada da garrafa, se não tem tampa, o pistão precisa avançar até o fim. Um pulso de um ciclo não basta: use a bobina (S).' },
    { codigo: 'tombou', titulo: 'A garrafa bateu no pistão', oque: 'O pistão ficou no caminho e derrubou a garrafa seguinte.', pista: 'Ele precisa recolher sozinho: quando avancado ligar, desligue o pistão com uma bobina (R).' },
  ],
  dicas: [
    'O detector de borda transforma “tem garrafa” em “acabou de chegar garrafa”: borda1.Q fica ligado por um ciclo só, 10 ms.',
    'Um ciclo é pouco para o pistão. A bobina (S) liga e guarda; a (R), em outra linha, desliga.',
    'Linha 1: garrafa no detector. Linha 2: borda1.Q em série com tampa invertida, saída (S) pistao. Linha 3: avancado, saída (R) pistao.',
  ],
  ferramentas: ['bobina', 'set', 'reset', 'borda', 'temporizador'],
  inicial: [linha(['garrafa'], borda('borda1')), linha([null], bobina('pistao'))],
  gabarito: [linha(['garrafa'], borda('borda1')), linha(['borda1.Q', '/tampa'], bobina('pistao', 'set')), linha(['avancado'], bobina('pistao', 'reset'))],

  criar: () => ({
    t: 0,
    correia: { velocidade: CORREIA.velocidade, andado: 0 },
    garrafas: [0, 1, 2, 3, 4, 5].map((i) => nova(i, -0.4 - i * INTRUSO.espaco)),
    proxima: 6,
    pistao: 0,
    fora: [],
    certas: 0,
    falha: '',
  }),
  andar(m, [pistao], dt) {
    m.t += dt;
    const dx = andarCorreia(m.correia, true, dt);
    const antes = m.pistao;
    m.pistao = rampa(m.pistao, pistao ? 1 : 0, 1 / 0.15, dt);
    for (const g of m.garrafas) {
      const x = g.x;
      g.x += dx;
      if (m.pistao > 0.5 && x < -0.075 && g.x >= -0.075) m.falha ||= 'tombou';
      if (x < 0.25 && g.x >= 0.25) {
        if (g.tampa) m.certas++;
        else m.falha ||= 'passou-ruim';
      }
    }
    if (antes < 0.6 && m.pistao >= 0.6) {
      const i = m.garrafas.findIndex((g) => Math.abs(g.x) < 0.05);
      if (i >= 0) {
        const [g] = m.garrafas.splice(i, 1);
        m.fora.push({ x: g.x, t: 0, tampa: g.tampa });
        if (g.tampa) m.falha ||= 'boa-fora';
        else m.certas++;
      }
    }
    m.fora = m.fora.map((g) => ({ ...g, t: g.t + dt })).filter((g) => g.t < 0.7);
    if (m.garrafas[0].x > 2) m.garrafas.shift();
    const ultima = m.garrafas[m.garrafas.length - 1];
    if (ultima.x > -2) m.garrafas.push(nova(m.proxima++, ultima.x - INTRUSO.espaco));
  },
  sentir: (m) => [m.garrafas.some((g) => Math.abs(g.x) <= RAIO_GARRAFA), m.garrafas.some((g) => g.tampa && Math.abs(g.x - INTRUSO.tampa) <= INTRUSO.feixeTampa), m.pistao >= 1],
  julgar(m) {
    if (m.falha) return { tipo: 'falhou', codigo: m.falha };
    if (m.certas >= INTRUSO.meta) return { tipo: 'passou' };
    return { tipo: 'rodando', progresso: m.certas / INTRUSO.meta, texto: `${m.certas} de ${INTRUSO.meta} garrafas` };
  },
};
