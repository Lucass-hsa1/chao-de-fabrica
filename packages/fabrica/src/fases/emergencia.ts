import { bobina, linha, paralelo } from '../montar.ts';
import { rampa, type Fase } from '../tipos.ts';

export interface MundoEmergencia {
  t: number;
  ligado: boolean;
  giro: number;
  angulo: number;
  /** Segundos que a saída está diferente do que deveria. */
  errado: number;
  falha: string;
}

/** O que o operador faz, em segundos. */
export const TURNO = { liga: [[1.5, 1.9], [6.2, 6.6], [8.5, 8.9]], emergencia: [5, 7.2], rompe: 11.5, fim: 13 };

const entre = (t: number, [a, b]: number[]) => t >= a && t < b;
export const apertandoLiga = (t: number) => TURNO.liga.some((x) => entre(t, x));
export const emergenciaApertada = (t: number) => entre(t, TURNO.emergencia);

/** A serra deveria estar girando? E, se não, qual é o nome do erro. */
function esperado(t: number): { ligada: boolean; falha: string } {
  if (t < TURNO.liga[0][0]) return { ligada: false, falha: 'sozinha' };
  if (t < TURNO.emergencia[0]) return { ligada: true, falha: 'nao-partiu' };
  if (t < TURNO.emergencia[1]) return { ligada: false, falha: 'nao-parou' };
  if (t < TURNO.liga[2][0]) return { ligada: false, falha: 'sozinha' };
  if (t < TURNO.rompe) return { ligada: true, falha: 'nao-partiu' };
  return { ligada: false, falha: 'fio' };
}

export const emergencia: Fase<MundoEmergencia> = {
  id: 'emergencia',
  numero: 4,
  nome: 'O botão vermelho',
  assunto: 'Partida, parada e contato NF',
  tarefa: 'Um toque em LIGA põe a serra para girar, e ela continua. O botão vermelho para na hora, e ela só volta com outro toque em LIGA. No fim o fio do botão vermelho vai se romper, e a serra também tem que parar.',
  entradas: [
    { nome: 'liga', endereco: '%IX0.0', rotulo: 'Botão LIGA', ligado: 'apertado', desligado: 'solto' },
    { nome: 'emergencia', endereco: '%IX0.1', rotulo: 'Emergência (contato NF)', ligado: 'botão solto e fio inteiro', desligado: 'botão apertado ou fio rompido' },
  ],
  saidas: [{ nome: 'serra', endereco: '%QX0.0', rotulo: 'Motor da serra', ligado: 'girando', desligado: 'parado' }],
  falhas: [
    { codigo: 'nao-partiu', titulo: 'A serra não pegou', oque: 'O operador tocou em LIGA e a serra não ligou, ou parou assim que ele soltou.', pista: 'O toque é curto: falta o selo. E repare que a emergência vale 1 com o botão solto, então o contato dela não leva inversão.' },
    { codigo: 'nao-parou', titulo: 'A emergência não segurou', oque: 'O botão vermelho estava apertado e a serra girou.', pista: 'A emergência precisa estar em série com a linha inteira, depois do paralelo. Nem o botão LIGA pode passar por cima dela.' },
    { codigo: 'sozinha', titulo: 'A serra ligou sozinha', oque: 'Ela girou sem ninguém tocar em LIGA.', pista: 'Soltar a emergência não pode dar partida. Quem liga é só o botão LIGA.' },
    { codigo: 'fio', titulo: 'O fio rompeu e ela continuou', oque: 'Sem o fio, o sinal da emergência caiu para 0 e o programa não percebeu.', pista: 'É para isso que serve o contato NF: 0 quer dizer perigo, seja dedo no botão ou fio partido.' },
  ],
  dicas: [
    'O selo é o mesmo da bomba: a própria serra em paralelo com o botão que dá a partida.',
    'A emergência é ligada ao contrário de propósito: manda 1 quando está tudo bem. Se o fio partir, vira 0 e a máquina para.',
    'Monte: liga com serra em paralelo, e depois emergencia em série, sem inverter.',
  ],
  ferramentas: ['bobina', 'set', 'reset'],
  inicial: [linha([null], bobina('serra'))],
  gabarito: [linha([paralelo(['liga'], ['serra']), 'emergencia'], bobina('serra'))],

  criar: () => ({ t: 0, ligado: false, giro: 0, angulo: 0, errado: 0, falha: '' }),
  andar(m, [serra], dt) {
    m.t += dt;
    m.ligado = serra;
    m.giro = rampa(m.giro, serra ? 1 : 0, serra ? 1.6 : 3, dt);
    m.angulo += m.giro * 22 * dt;
    const e = esperado(m.t);
    if (e.ligada === serra) m.errado = 0;
    else {
      m.errado += dt;
      // Para partir há meio segundo de tolerância (o operador ainda está apertando); para parar, quase nada.
      if (m.errado > (e.ligada ? 0.5 : 0.1)) m.falha = e.falha;
    }
  },
  sentir: (m) => [apertandoLiga(m.t), !emergenciaApertada(m.t) && m.t < TURNO.rompe],
  julgar(m) {
    if (m.falha) return { tipo: 'falhou', codigo: m.falha };
    if (m.t >= TURNO.fim) return { tipo: 'passou' };
    const texto = m.t < TURNO.emergencia[0] ? 'Partida' : m.t < TURNO.liga[2][0] ? 'Emergência' : m.t < TURNO.rompe ? 'Nova partida' : 'Fio rompido';
    return { tipo: 'rodando', progresso: m.t / TURNO.fim, texto };
  },
};
