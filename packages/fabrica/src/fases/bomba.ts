import { bobina, linha, paralelo } from '../montar.ts';
import { boia, rampa, type Fase } from '../tipos.ts';

export interface MundoBomba {
  t: number;
  volume: number;
  /** Rotação do motor, 0..1. */
  giro: number;
  /** Ângulo do rotor, em radianos (só para desenhar). */
  angulo: number;
  ligada: boolean;
  partidas: number;
  /** Aquecimento do motor, 0..1. Em 1 o relé térmico desarma. */
  calor: number;
  boiaBaixa: boolean;
  boiaAlta: boolean;
  /** Já desceu da boia baixa e está a caminho da alta. */
  enchendo: boolean;
  enchimentos: number;
  derramado: number;
}

export const BOMBA = { baixa: 0.28, alta: 0.82, vazao: 0.22, consumo: 0.07, calorPorPartida: 0.2, resfria: 0.05, meta: 2 };

export const bomba: Fase<MundoBomba> = {
  id: 'bomba',
  numero: 2,
  nome: 'A bomba nervosa',
  assunto: 'Selo: a saída que se segura',
  tarefa: 'Agora quem enche é uma bomba, e cada partida esquenta o motor. Ligue quando a água descer da boia baixa e só desligue quando chegar na alta. Complete 2 enchimentos inteiros.',
  entradas: [
    { nome: 'boia_baixa', endereco: '%IX0.0', rotulo: 'Boia baixa', ligado: 'tem água na boia baixa', desligado: 'a água desceu da boia baixa' },
    { nome: 'boia_alta', endereco: '%IX0.1', rotulo: 'Boia alta', ligado: 'a água chegou na boia alta', desligado: 'a água está abaixo da boia alta' },
  ],
  saidas: [{ nome: 'bomba', endereco: '%QX0.0', rotulo: 'Motor da bomba', ligado: 'girando', desligado: 'parado' }],
  falhas: [
    { codigo: 'desarmou', titulo: 'O motor desarmou', oque: 'A bomba ligou e desligou tantas vezes seguidas que esquentou, e o relé térmico cortou.', pista: 'Ela está decidindo por uma boia só. Depois de ligar, alguma coisa precisa mantê-la ligada até a água chegar na outra boia.' },
    { codigo: 'secou', titulo: 'O tanque secou', oque: 'A água passou da boia baixa e a bomba não ligou.', pista: 'Quem dá a partida é a boia baixa seca: contato invertido.' },
    { codigo: 'transbordou', titulo: 'Transbordou', oque: 'A bomba ligou e ninguém a desligou.', pista: 'A boia alta precisa cortar a linha inteira, inclusive o ramo que segura a bomba.' },
  ],
  dicas: [
    'Com uma boia só, a bomba liga e desliga no mesmo nível, sem parar. Use uma para ligar e a outra para desligar.',
    'Uma saída também pode ser contato. Com a própria bomba em paralelo com a boia baixa, depois que ela liga ela mesma se segura. O nome disso é selo.',
    'Monte: boia_baixa invertida, com bomba em paralelo, e depois boia_alta invertida em série.',
  ],
  ferramentas: ['bobina', 'set', 'reset'],
  inicial: [linha([null], bobina('bomba'))],
  gabarito: [linha([paralelo(['/boia_baixa'], ['bomba']), '/boia_alta'], bobina('bomba'))],

  criar: () => ({ t: 0, volume: 0.42, giro: 0, angulo: 0, ligada: false, partidas: 0, calor: 0, boiaBaixa: true, boiaAlta: false, enchendo: false, enchimentos: 0, derramado: 0 }),
  andar(m, [ligar], dt) {
    m.t += dt;
    if (ligar && !m.ligada) {
      m.partidas++;
      m.calor += BOMBA.calorPorPartida;
    }
    m.ligada = ligar;
    m.calor = Math.max(0, m.calor - BOMBA.resfria * dt);
    m.giro = rampa(m.giro, ligar ? 1 : 0, 5, dt);
    m.angulo += m.giro * 18 * dt;
    m.volume += (m.giro * BOMBA.vazao - BOMBA.consumo) * dt;
    if (m.volume > 1) {
      m.derramado += m.volume - 1;
      m.volume = 1;
    }
    m.volume = Math.max(0, m.volume);
    m.boiaBaixa = boia(m.boiaBaixa, m.volume, BOMBA.baixa);
    m.boiaAlta = boia(m.boiaAlta, m.volume, BOMBA.alta);
    if (!m.boiaBaixa) m.enchendo = true;
    if (m.enchendo && m.boiaAlta) {
      m.enchendo = false;
      m.enchimentos++;
    }
  },
  sentir: (m) => [m.boiaBaixa, m.boiaAlta],
  julgar(m) {
    if (m.calor >= 1) return { tipo: 'falhou', codigo: 'desarmou' };
    if (m.derramado > 0.08) return { tipo: 'falhou', codigo: 'transbordou' };
    if (m.volume <= 0) return { tipo: 'falhou', codigo: 'secou' };
    if (m.enchimentos >= BOMBA.meta) return { tipo: 'passou' };
    return { tipo: 'rodando', progresso: m.enchimentos / BOMBA.meta, texto: `${m.enchimentos} de ${BOMBA.meta} enchimentos` };
  },
};
