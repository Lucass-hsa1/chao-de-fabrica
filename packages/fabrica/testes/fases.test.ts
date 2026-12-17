import type { LinhaLadder } from 'motor-clp';
import { describe, expect, it } from 'vitest';
import { bobina, bomba, envase, FASES, linha, paralelo, PERIODO_MS, simular, tanque, ton, type Fase, type MundoBomba, type MundoEnvase } from '../src/index.ts';

/** 'passou' ou o código da falha. */
function fim(fase: Fase, programa: LinhaLadder[] | string) {
  const { situacao: s } = simular(fase, programa);
  return s.tipo === 'falhou' ? s.codigo : s.tipo;
}

describe('toda fase', () => {
  it.each(FASES)('$numero $nome: o gabarito passa em menos de 40 s', (f) => {
    const c = simular(f, f.gabarito);
    expect(c.situacao).toEqual({ tipo: 'passou' });
    expect((c.n * PERIODO_MS) / 1000).toBeLessThan(40);
  });

  it.each(FASES)('$numero $nome: é determinística', (f) => {
    expect(simular(f, f.gabarito)).toEqual(simular(f, f.gabarito));
  });

  it.each(FASES)('$numero $nome: o programa inicial não passa sozinho e não fazer nada também não', (f) => {
    expect(() => simular(f, f.inicial)).toThrow(/sem sinal/);
    expect(fim(f, '')).not.toBe('passou');
    expect(fim(f, '')).not.toBe('rodando');
  });

  it.each(FASES)('$numero $nome: nomes de sinais e falhas não se repetem', (f) => {
    const nomes = [...f.entradas, ...f.saidas].map((s) => s.nome);
    expect(new Set(nomes).size).toBe(nomes.length);
    expect(new Set(f.falhas.map((x) => x.codigo)).size).toBe(f.falhas.length);
  });
});

describe('1 tanque: erros típicos', () => {
  it('contato sem inverter seca', () => expect(fim(tanque, [linha(['boia_alta'], bobina('valvula'))])).toBe('secou'));
  it('válvula direto no barramento transborda', () => expect(fim(tanque, [linha([], bobina('valvula'))])).toBe('transbordou'));
  it('contato da própria válvula invertido fica batendo e não resolve', () => expect(fim(tanque, [linha(['/valvula'], bobina('valvula'))])).not.toBe('passou'));
});

describe('2 bomba: erros típicos', () => {
  it('só a boia alta: bate no nível alto e desarma', () => expect(fim(bomba, [linha(['/boia_alta'], bobina('bomba'))])).toBe('desarmou'));
  it('só a boia baixa: bate no nível baixo e desarma', () => expect(fim(bomba, [linha(['/boia_baixa'], bobina('bomba'))])).toBe('desarmou'));
  it('selo sem a boia alta transborda', () => expect(fim(bomba, [linha([paralelo(['/boia_baixa'], ['bomba'])], bobina('bomba'))])).toBe('transbordou'));
  it('partida pela boia errada seca', () => expect(fim(bomba, [linha(['boia_alta'], bobina('bomba'))])).toBe('secou'));
  it('também passa com liga/desliga retentivo (S e R)', () => {
    expect(fim(bomba, [linha(['/boia_baixa'], bobina('bomba', 'set')), linha(['boia_alta'], bobina('bomba', 'reset'))])).toBe('passou');
  });
  it('com o selo o motor parte só duas vezes', () => expect((simular(bomba, bomba.gabarito).mundo as MundoBomba).partidas).toBe(2));
});

describe('3 envase: erros típicos', () => {
  const [tempo, bico, esteira] = envase.gabarito;
  it('tempo curto entrega garrafa pela metade', () => expect(fim(envase, [linha(['garrafa'], ton('tempo1', 500)), bico, esteira])).toBe('mal-cheia'));
  it('tempo longo transborda', () => expect(fim(envase, [linha(['garrafa'], ton('tempo1', 3000)), bico, esteira])).toBe('transbordou'));
  it('bico que ignora o tempo molha a esteira ou transborda', () => {
    expect(['derramou', 'transbordou']).toContain(fim(envase, [tempo, linha([], bobina('bico')), esteira]));
  });
  it('esteira que nunca volta deixa a linha parada', () => expect(fim(envase, [tempo, bico, linha(['/garrafa'], bobina('esteira'))])).toBe('parou'));
  it('esteira sempre ligada não enche', () => expect(fim(envase, [tempo, bico, linha([], bobina('esteira'))])).toBe('mal-cheia'));
  it('a garrafa certa sai entre 90% e 110%', () => {
    const { garrafas } = simular(envase, envase.gabarito).mundo as MundoEnvase;
    for (const g of garrafas.filter((x) => x.x > 0.1)) expect(Math.abs(g.volume - 1)).toBeLessThan(0.1);
  });
  it('em Texto Estruturado também passa', () => {
    expect(fim(envase, 'VAR t : TON; END_VAR t(IN := I0, PT := T#2s); Q1 := I0 AND NOT t.Q; Q0 := NOT I0 OR t.Q;')).toBe('passou');
  });
});
