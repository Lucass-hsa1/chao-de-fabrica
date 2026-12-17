import { bobina, linha } from '../montar.ts';
import { boia, rampa, type Fase } from '../tipos.ts';

export interface MundoTanque {
  t: number;
  /** 0 = seco, 1 = na borda. */
  volume: number;
  /** Abertura da válvula, 0..1 (o disco leva um tempo para girar). */
  abertura: number;
  boiaAlta: boolean;
  /** Segundos com o nível na faixa. */
  naFaixa: number;
  derramado: number;
}

export const TANQUE = { boia: 0.8, faixa: 0.6, entrada: 0.12, consumo: 0.035, meta: 12 };

export const tanque: Fase<MundoTanque> = {
  id: 'tanque',
  numero: 1,
  nome: 'O tanque',
  assunto: 'Contato e bobina',
  tarefa: 'A fábrica bebe água deste tanque o tempo todo. Faça a válvula abrir e fechar sozinha para manter a água na faixa verde por 12 segundos, sem secar e sem transbordar.',
  entradas: [{ nome: 'boia_alta', endereco: '%IX0.0', rotulo: 'Boia alta', ligado: 'a água chegou na boia', desligado: 'a água está abaixo da boia' }],
  saidas: [{ nome: 'valvula', endereco: '%QX0.0', rotulo: 'Válvula de entrada', ligado: 'aberta, a água entra', desligado: 'fechada' }],
  falhas: [
    { codigo: 'secou', titulo: 'O tanque secou', oque: 'A válvula ficou fechada e a fábrica bebeu tudo.', pista: 'Ela precisa abrir enquanto a boia está seca. Um contato normal só conduz com a boia molhada: experimente inverter.' },
    { codigo: 'transbordou', titulo: 'Transbordou', oque: 'A água passou da boia e a válvula continuou aberta.', pista: 'Alguma coisa na linha precisa cortar a válvula quando a boia molha.' },
  ],
  dicas: [
    'Uma linha de Ladder é um caminho: se tudo entre a esquerda e a direita conduz, a saída liga. Toque no espaço vazio e coloque a boia no caminho.',
    'O contato normal conduz quando o sensor está ligado. A válvula precisa do contrário: abrir enquanto a boia está seca.',
    'Coloque boia_alta e toque em “Inverter”. O traço no contato quer dizer “quando não”.',
  ],
  ferramentas: ['bobina'],
  inicial: [linha([null], bobina('valvula'))],
  gabarito: [linha(['/boia_alta'], bobina('valvula'))],

  criar: () => ({ t: 0, volume: 0.22, abertura: 0, boiaAlta: false, naFaixa: 0, derramado: 0 }),
  andar(m, [valvula], dt) {
    m.t += dt;
    m.abertura = rampa(m.abertura, valvula ? 1 : 0, 2.5, dt);
    m.volume += (m.abertura * TANQUE.entrada - TANQUE.consumo) * dt;
    if (m.volume > 1) {
      m.derramado += m.volume - 1;
      m.volume = 1;
    }
    m.volume = Math.max(0, m.volume);
    m.boiaAlta = boia(m.boiaAlta, m.volume, TANQUE.boia);
    if (m.volume >= TANQUE.faixa && m.volume < 1) m.naFaixa += dt;
  },
  sentir: (m) => [m.boiaAlta],
  julgar(m) {
    if (m.derramado > 0.05) return { tipo: 'falhou', codigo: 'transbordou' };
    if (m.volume <= 0) return { tipo: 'falhou', codigo: 'secou' };
    if (m.naFaixa >= TANQUE.meta) return { tipo: 'passou' };
    return { tipo: 'rodando', progresso: m.naFaixa / TANQUE.meta, texto: `${Math.floor(m.naFaixa)} de ${TANQUE.meta} s na faixa` };
  },
};
