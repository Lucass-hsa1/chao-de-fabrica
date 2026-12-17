import { bobina, compara, linha } from '../montar.ts';
import { contagens, rampa, type Fase, type Sinal } from '../tipos.ts';

export interface MundoBalanca {
  t: number;
  /** kg dentro do saco. */
  peso: number;
  /** kg que já saíram da comporta e ainda não caíram no saco. */
  noAr: number;
  grossa: number;
  fina: number;
  /** Segundos que faltam para o próximo saco chegar. 0 = tem saco na balança. */
  troca: number;
  /** Segundos com tudo fechado e o peso parado. */
  quieto: number;
  noSaco: number;
  prontos: number;
  derramado: number;
  leve: boolean;
}

export const BALANCA = { alvo: 40, margem: 0.5, grossa: 10, fina: 1.5, queda: 0.3, troca: 1.4, limite: 12, meta: 2 };

const PESO: Sinal = { nome: 'peso', endereco: '%IW0', rotulo: 'Balança (0 a 10 V)', ligado: '', desligado: '', escala: { max: 50, unidade: 'kg', passo: 0.5 } };
const kg = (v: number) => contagens(PESO, v);

export const balanca: Fase<MundoBalanca> = {
  id: 'balanca',
  numero: 7,
  nome: 'A balança',
  assunto: 'Entrada analógica e comparação',
  tarefa: 'Encha sacos de 40 kg, com erro de no máximo meio quilo, em até 12 segundos cada. A comporta grossa é rápida e imprecisa; a fina é lenta. O que já está caindo quando você fecha ainda vai pesar. Faça 2 sacos.',
  entradas: [{ nome: 'saco', endereco: '%IX0.0', rotulo: 'Sensor de saco', ligado: 'tem saco na balança', desligado: 'trocando o saco' }, PESO],
  saidas: [
    { nome: 'grossa', endereco: '%QX0.0', rotulo: 'Comporta grossa', ligado: 'aberta, 10 kg por segundo', desligado: 'fechada' },
    { nome: 'fina', endereco: '%QX0.1', rotulo: 'Comporta fina', ligado: 'aberta, 1,5 kg por segundo', desligado: 'fechada' },
  ],
  falhas: [
    { codigo: 'pesado', titulo: 'Passou do peso', oque: 'O saco ficou com mais de 40,5 kg.', pista: 'Feche antes: a grossa deixa mais de 3 kg no ar quando fecha, e a fina, quase meio quilo.' },
    { codigo: 'leve', titulo: 'Faltou peso', oque: 'As comportas fecharam e o saco não chegou a 39,5 kg.', pista: 'Alguma comporta precisa continuar aberta até perto dos 40 kg. Esse é o trabalho da fina.' },
    { codigo: 'demorou', titulo: 'Demorou demais', oque: 'O saco passou de 12 segundos na balança.', pista: 'Só a fina não dá conta. Use a grossa no começo e deixe a fina para o fim.' },
    { codigo: 'derramou', titulo: 'Ração no chão', oque: 'A comporta abriu durante a troca do saco.', pista: 'Sem saco, a balança marca 0 kg e o programa acha que é hora de encher. Coloque saco em série nas duas linhas.' },
  ],
  dicas: [
    'A balança não manda 0 ou 1: manda um número, que o controlador lê de 0 a 27648. O contato de peso compara com o limite que você escolher.',
    'Invertido, o contato conduz abaixo do limite. Feche a grossa uns 5 kg antes do alvo e deixe a fina terminar.',
    'Linha 1: saco em série com peso abaixo de 35 kg, saída grossa. Linha 2: saco em série com peso abaixo de 39,5 kg, saída fina.',
  ],
  ferramentas: ['bobina', 'set', 'reset', 'temporizador'],
  inicial: [linha(['saco', compara('/peso', kg(40))], bobina('grossa')), linha([null], bobina('fina'))],
  gabarito: [linha(['saco', compara('/peso', kg(35))], bobina('grossa')), linha(['saco', compara('/peso', kg(39.5))], bobina('fina'))],

  criar: () => ({ t: 0, peso: 0, noAr: 0, grossa: 0, fina: 0, troca: 0, quieto: 0, noSaco: 0, prontos: 0, derramado: 0, leve: false }),
  andar(m, [grossa, fina], dt) {
    m.t += dt;
    m.grossa = rampa(m.grossa, grossa ? 1 : 0, 10, dt);
    m.fina = rampa(m.fina, fina ? 1 : 0, 10, dt);
    m.noAr += (m.grossa * BALANCA.grossa + m.fina * BALANCA.fina) * dt;
    const chega = (m.noAr / BALANCA.queda) * dt;
    m.noAr -= chega;
    if (m.troca > 0) {
      m.derramado += chega;
      m.troca = Math.max(0, m.troca - dt);
      return;
    }
    m.peso += chega;
    m.noSaco += dt;
    m.quieto = m.grossa + m.fina === 0 && m.noAr < 0.03 ? m.quieto + dt : 0;
    if (m.quieto > 0.6 && m.peso > 1) {
      if (m.peso < BALANCA.alvo - BALANCA.margem) m.leve = true;
      else {
        m.prontos++;
        m.peso = m.noSaco = m.quieto = 0;
        m.troca = BALANCA.troca;
      }
    }
  },
  sentir: (m) => [m.troca === 0, kg(Math.min(50, m.troca > 0 ? 0 : m.peso))],
  julgar(m) {
    if (m.derramado > 1) return { tipo: 'falhou', codigo: 'derramou' };
    if (m.peso > BALANCA.alvo + BALANCA.margem) return { tipo: 'falhou', codigo: 'pesado' };
    if (m.leve) return { tipo: 'falhou', codigo: 'leve' };
    if (m.noSaco > BALANCA.limite) return { tipo: 'falhou', codigo: 'demorou' };
    if (m.prontos >= BALANCA.meta) return { tipo: 'passou' };
    return { tipo: 'rodando', progresso: m.prontos / BALANCA.meta, texto: `${m.prontos} de ${BALANCA.meta} sacos` };
  },
};
