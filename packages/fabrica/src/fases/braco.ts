import { bobina, linha, paralelo, ton } from '../montar.ts';
import { rampa, type Fase } from '../tipos.ts';

export interface MundoBraco {
  t: number;
  /** 0 = em cima da mesa, 1 = em cima do palete. */
  x: number;
  /** 0 = em cima, 1 = embaixo. */
  y: number;
  /** 0 = aberta, 1 = fechada. */
  garra: number;
  peca: 'mesa' | 'garra' | 'caindo' | 'vindo';
  /** Segundos até a próxima peça chegar, ou desde que caiu. */
  relogio: number;
  feitas: number;
  parada: number;
  falha: string;
}

export const BRACO = { meta: 3, avanco: 1 / 0.8, descida: 1 / 0.5, garra: 1 / 0.3 };

export const braco: Fase<MundoBraco> = {
  id: 'braco',
  numero: 9,
  nome: 'O braço',
  assunto: 'Sequência de movimentos',
  tarefa: 'Descer, fechar a garra, subir, avançar, descer, abrir, subir e voltar. Cada movimento só começa quando o sensor confirma que o anterior terminou. Leve 3 peças da mesa para o palete.',
  entradas: [
    { nome: 'peca', endereco: '%IX0.0', rotulo: 'Peça na mesa', ligado: 'tem peça esperando', desligado: 'mesa vazia' },
    { nome: 'em_cima', endereco: '%IX0.1', rotulo: 'Braço em cima', ligado: 'chegou em cima', desligado: 'fora do alto' },
    { nome: 'embaixo', endereco: '%IX0.2', rotulo: 'Braço embaixo', ligado: 'chegou embaixo', desligado: 'fora do fundo' },
    { nome: 'na_mesa', endereco: '%IX0.3', rotulo: 'Carro na mesa', ligado: 'em cima da mesa', desligado: 'fora da mesa' },
    { nome: 'no_palete', endereco: '%IX0.4', rotulo: 'Carro no palete', ligado: 'em cima do palete', desligado: 'fora do palete' },
  ],
  saidas: [
    { nome: 'desce', endereco: '%QX0.0', rotulo: 'Cilindro vertical', ligado: 'descendo', desligado: 'subindo' },
    { nome: 'garra', endereco: '%QX0.1', rotulo: 'Garra', ligado: 'fechada', desligado: 'aberta' },
    { nome: 'avanca', endereco: '%QX0.2', rotulo: 'Carro', ligado: 'indo para o palete', desligado: 'voltando para a mesa' },
  ],
  falhas: [
    { codigo: 'derrubou', titulo: 'Derrubou a peça', oque: 'A garra abriu fora do palete.', pista: 'A garra só pode abrir com o braço embaixo e o carro no palete.' },
    { codigo: 'bateu', titulo: 'O braço bateu', oque: 'O carro andou com o braço abaixado.', pista: 'Para avançar ou voltar, em_cima precisa estar na linha.' },
    { codigo: 'vazio', titulo: 'Foi de mão vazia', oque: 'O carro chegou no palete sem peça na garra.', pista: 'A garra leva 0,3 s para fechar. Espere um pouco embaixo antes de mandar subir.' },
    { codigo: 'parou', titulo: 'O braço ficou parado', oque: 'Nada se mexe há 5 segundos.', pista: 'Veja em que posição ele parou e qual linha deveria disparar dali. O “Por dentro” mostra os sensores naquele instante.' },
  ],
  dicas: [
    'As três primeiras linhas já pegam a peça. Falta subir, avançar, descer no palete, soltar e voltar.',
    'A garra diz em que metade do trabalho você está: fechada, está levando; aberta, está voltando. Em cima e com a garra fechada, avance. Em cima e com a garra aberta, volte.',
    'Faltam: tempo1.Q → (R) desce; em_cima e garra → (S) avanca; em_cima, no_palete e garra → (S) desce; embaixo e no_palete → (R) garra; em_cima e garra invertida → (R) avanca.',
  ],
  ferramentas: ['bobina', 'set', 'reset', 'temporizador', 'borda'],
  inicial: [linha(['peca', 'na_mesa', 'em_cima', '/garra'], bobina('desce', 'set')), linha(['embaixo', 'na_mesa'], bobina('garra', 'set')), linha(['embaixo'], ton('tempo1', 500))],
  gabarito: [
    linha([paralelo(['peca', 'na_mesa', '/garra'], ['no_palete', 'garra']), 'em_cima'], bobina('desce', 'set')),
    linha(['embaixo', 'na_mesa'], bobina('garra', 'set')),
    linha(['embaixo', 'no_palete'], bobina('garra', 'reset')),
    linha(['embaixo'], ton('tempo1', 500)),
    linha(['tempo1.Q'], bobina('desce', 'reset')),
    linha(['em_cima', 'garra'], bobina('avanca', 'set')),
    linha(['em_cima', '/garra'], bobina('avanca', 'reset')),
  ],

  criar: () => ({ t: 0, x: 0, y: 0, garra: 0, peca: 'mesa', relogio: 0, feitas: 0, parada: 0, falha: '' }),
  andar(m, [desce, garra, avanca], dt) {
    m.t += dt;
    const { x, y, garra: g } = m;
    m.y = rampa(y, desce ? 1 : 0, BRACO.descida, dt);
    m.garra = rampa(g, garra ? 1 : 0, BRACO.garra, dt);
    m.x = rampa(x, avanca ? 1 : 0, BRACO.avanco, dt);
    if (m.x !== x && m.y > 0.15) m.falha ||= 'bateu';
    if (m.peca === 'mesa' && m.x === 0 && m.y >= 0.97 && m.garra === 1) m.peca = 'garra';
    if (m.peca === 'garra' && m.garra < 0.5) {
      if (m.x === 1 && m.y >= 0.97) {
        m.feitas++;
        m.peca = 'vindo';
        m.relogio = 0.8;
      } else {
        m.peca = 'caindo';
        m.relogio = 0;
        m.falha ||= 'derrubou';
      }
    } else if (m.peca === 'vindo') {
      m.relogio -= dt;
      if (m.relogio <= 0) m.peca = 'mesa';
    } else if (m.x === 1 && x < 1 && m.peca !== 'garra') m.falha ||= 'vazio';
    m.parada = m.x !== x || m.y !== y || m.garra !== g ? 0 : m.parada + dt;
  },
  sentir: (m) => [m.peca === 'mesa', m.y <= 0, m.y >= 1, m.x <= 0, m.x >= 1],
  julgar(m) {
    if (m.falha) return { tipo: 'falhou', codigo: m.falha };
    if (m.parada > 5) return { tipo: 'falhou', codigo: 'parou' };
    if (m.feitas >= BRACO.meta) return { tipo: 'passou' };
    return { tipo: 'rodando', progresso: m.feitas / BRACO.meta, texto: `${m.feitas} de ${BRACO.meta} peças` };
  },
};
