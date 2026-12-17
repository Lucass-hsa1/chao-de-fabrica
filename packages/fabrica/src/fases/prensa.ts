import { bobina, linha, paralelo, ton } from '../montar.ts';
import { rampa, type Fase } from '../tipos.ts';

export interface MundoPrensa {
  t: number;
  ligada: boolean;
  /** 0 em cima, 1 na peça. */
  curso: number;
  /** Encostou na peça desde a última subida. */
  bateu: boolean;
  pecas: number;
  errado: number;
  falha: string;
}

/** Quando cada mão aperta, em segundos. De 4 a 8,5 o botão esquerdo está calçado com um pedaço de pau. */
export const MAOS = { esq: [[1, 3], [4, 8.5], [10, 11.6], [12.6, 14.2]], dir: [[1.2, 3], [5.5, 6.5], [7, 8], [10.1, 10.6], [12.7, 14.2]], fim: 14.6 };

const apertando = (t: number, vezes: number[][]) => vezes.some(([a, b]) => t >= a && t < b);
export const maoEsquerda = (t: number) => apertando(t, MAOS.esq);
export const maoDireita = (t: number) => apertando(t, MAOS.dir);
export const calcado = (t: number) => t >= 4 && t < 8.5;

/** true = tem que estar descendo, false = não pode, null = tanto faz (transição). */
function esperado(t: number): boolean | null {
  if (t >= 1.25 && t < 3) return true;
  if (t >= 12.75 && t < 14.2) return true;
  if (t >= 10.1 && t < 10.6) return null;
  return maoEsquerda(t) && maoDireita(t) && !calcado(t) ? null : false;
}

export const prensa: Fase<MundoPrensa> = {
  id: 'prensa',
  numero: 8,
  nome: 'A prensa',
  assunto: 'Comando bimanual',
  tarefa: 'A prensa só desce com as duas mãos nos botões, apertados com menos de meio segundo de diferença. Soltou uma, ela sobe. E fique de olho: alguém vai calçar um botão para trabalhar com uma mão só.',
  entradas: [
    { nome: 'mao_esq', endereco: '%IX0.0', rotulo: 'Botão da esquerda', ligado: 'apertado', desligado: 'solto' },
    { nome: 'mao_dir', endereco: '%IX0.1', rotulo: 'Botão da direita', ligado: 'apertado', desligado: 'solto' },
  ],
  saidas: [{ nome: 'prensa', endereco: '%QX0.0', rotulo: 'Válvula da prensa', ligado: 'descendo', desligado: 'subindo' }],
  falhas: [
    { codigo: 'perigo', titulo: 'Desceu com uma mão livre', oque: 'A prensa desceu sem as duas mãos estarem nos botões, ou com um deles calçado.', pista: 'Conte o tempo desde o primeiro botão. Se tempo1.Q já ligou quando o segundo chega, não vale mais: a prensa não pode partir.' },
    { codigo: 'nao-desceu', titulo: 'A prensa não desceu', oque: 'As duas mãos estavam nos botões e ela não desceu, ou subiu antes da hora.', pista: 'O tempo só serve para a partida. Depois que desceu, a prensa precisa se segurar (selo) enquanto as duas mãos continuarem lá.' },
  ],
  dicas: [
    'Duas mãos em série não bastam: com um botão calçado, a outra mão sozinha comanda a prensa.',
    'Um temporizador que começa quando qualquer um dos dois é apertado diz se o segundo chegou a tempo. Para ela não parar no meio, use o selo em paralelo com o tempo.',
    'Linha 1: mao_esq em paralelo com mao_dir, TON de 0,5 s. Linha 2: mao_esq, mao_dir, e em série tempo1.Q invertido com prensa em paralelo.',
  ],
  ferramentas: ['bobina', 'set', 'reset', 'temporizador', 'borda'],
  inicial: [linha(['mao_esq', 'mao_dir'], bobina('prensa'))],
  gabarito: [linha([paralelo(['mao_esq'], ['mao_dir'])], ton('tempo1', 500)), linha(['mao_esq', 'mao_dir', paralelo(['/tempo1.Q'], ['prensa'])], bobina('prensa'))],

  criar: () => ({ t: 0, ligada: false, curso: 0, bateu: false, pecas: 0, errado: 0, falha: '' }),
  andar(m, [ligada], dt) {
    m.t += dt;
    m.ligada = ligada;
    m.curso = rampa(m.curso, ligada ? 1 : 0, ligada ? 1.6 : 2.6, dt);
    if (m.curso >= 1 && !m.bateu) {
      m.bateu = true;
      m.pecas++;
    }
    if (m.curso <= 0) m.bateu = false;
    const e = esperado(m.t);
    if (e === null || e === ligada) m.errado = 0;
    else {
      m.errado += dt;
      if (m.errado > 0.1) m.falha = e ? 'nao-desceu' : 'perigo';
    }
  },
  sentir: (m) => [maoEsquerda(m.t), maoDireita(m.t)],
  julgar(m) {
    if (m.falha) return { tipo: 'falhou', codigo: m.falha };
    if (m.t >= MAOS.fim) return { tipo: 'passou' };
    const texto = m.t < 4 ? 'Duas mãos' : m.t < 8.5 ? 'Botão calçado' : m.t < 11.6 ? 'Soltou uma mão' : 'Duas mãos de novo';
    return { tipo: 'rodando', progresso: m.t / MAOS.fim, texto };
  },
};
