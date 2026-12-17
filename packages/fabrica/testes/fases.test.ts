import { clp, ladderParaST, type LinhaLadder } from 'motor-clp';
import { describe, expect, it } from 'vitest';
import { balanca, Bancada, bobina, bomba, borda, braco, caixa, compara, contagens, ctu, emergencia, envase, FASES, intruso, linha, linhaInteira, paralelo, PERIODO_MS, prensa, programaDaFase, simular, tanque, ton, type Fase, type MundoBalanca, type MundoBomba, type MundoEnvase } from '../src/index.ts';

/** 'passou' ou o código da falha. */
function fim(fase: Fase, programa: LinhaLadder[] | string) {
  const { situacao: s } = simular(fase, programa);
  return s.tipo === 'falhou' ? s.codigo : s.tipo;
}

/** Roda por um tempo fixo, sem parar na vitória. Devolve 'falhou' se quebrar em algum momento. */
function seguir(f: Fase, linhas: LinhaLadder[], segundos: number) {
  const st = ladderParaST(programaDaFase(f, linhas));
  if (!st.ok) throw new Error(st.erros[0].mensagem);
  const p = clp.compilarST(st.fonte);
  if (!p.ok) throw new Error(p.erros[0].mensagem);
  const b = new Bancada(f, p.programa);
  let c = b.ciclo();
  while (c.n * PERIODO_MS < segundos * 1000) {
    c = b.ciclo();
    if (c.situacao.tipo === 'falhou') return 'falhou';
  }
  return c.situacao.tipo;
}

describe('toda fase', () => {
  it.each(FASES)('$numero $nome: o gabarito passa em menos de 50 s', (f) => {
    const c = simular(f, f.gabarito);
    expect(c.situacao).toEqual({ tipo: 'passou' });
    expect((c.n * PERIODO_MS) / 1000).toBeLessThan(50);
  });

  it.each(FASES)('$numero $nome: depois de vencida, a fábrica segue produzindo sem falhar', (f) => {
    expect(seguir(f, f.gabarito, 60)).not.toBe('falhou');
  });

  it.each(FASES)('$numero $nome: é determinística', (f) => {
    expect(simular(f, f.gabarito)).toEqual(simular(f, f.gabarito));
  });

  it.each(FASES)('$numero $nome: o programa inicial não passa sozinho e não fazer nada também não', (f) => {
    let inicial = 'incompleto';
    try {
      inicial = fim(f, f.inicial);
    } catch {
      // contato sem sinal: nem roda
    }
    expect(inicial).not.toBe('passou');
    expect(inicial).not.toBe('rodando');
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

/** Gabarito com uma linha trocada (ou tirada). */
const troca = (f: Fase, i: number, ...novas: LinhaLadder[]) => f.gabarito.toSpliced(i, 1, ...novas);

describe('4 botão vermelho: erros típicos', () => {
  it('sem selo a serra não fica ligada', () => expect(fim(emergencia, [linha(['liga', 'emergencia'], bobina('serra'))])).toBe('nao-partiu'));
  it('emergência invertida não deixa partir', () => expect(fim(emergencia, [linha([paralelo(['liga'], ['serra']), '/emergencia'], bobina('serra'))])).toBe('nao-partiu'));
  it('emergência só no selo: LIGA passa por cima dela', () => expect(fim(emergencia, [linha([paralelo(['liga'], ['serra', 'emergencia'])], bobina('serra'))])).toBe('nao-parou'));
  it('sem emergência não para', () => expect(fim(emergencia, [linha([paralelo(['liga'], ['serra'])], bobina('serra'))])).toBe('nao-parou'));
  it('só a emergência liga sozinha', () => expect(fim(emergencia, [linha(['emergencia'], bobina('serra'))])).toBe('sozinha'));
  it('S e R também passam', () => expect(fim(emergencia, [linha(['liga'], bobina('serra', 'set')), linha(['/emergencia'], bobina('serra', 'reset'))])).toBe('passou'));
});

describe('5 caixa de seis: erros típicos', () => {
  it('contador em 4 despacha caixa incompleta', () => expect(fim(caixa, troca(caixa, 0, linha(['caiu'], ctu('conta1', 4, 'sem_caixa'))))).toBe('a-menos'));
  it('contador em 7 põe garrafa a mais', () => expect(fim(caixa, troca(caixa, 0, linha(['caiu'], ctu('conta1', 7, 'sem_caixa'))))).toBe('a-mais'));
  it('sem zerar, a segunda caixa sai vazia', () => expect(fim(caixa, troca(caixa, 0, linha(['caiu'], ctu('conta1', 6, null))))).toBe('a-menos'));
  it('esteira que não espera a caixa derruba garrafa', () => expect(fim(caixa, troca(caixa, 2, linha(['/conta1.Q'], bobina('esteira'))))).toBe('chao'));
  it('troca que não continua para a linha', () => expect(fim(caixa, troca(caixa, 1, linha(['conta1.Q'], bobina('troca'))))).toBe('parou'));
});

describe('6 intruso: erros típicos', () => {
  it('sem borda, empurra garrafa boa', () => expect(fim(intruso, [linha(['garrafa', '/tampa'], bobina('pistao'))])).toBe('boa-fora'));
  it('sem memória, o pulso é curto demais', () => expect(fim(intruso, troca(intruso, 1, linha(['borda1.Q', '/tampa'], bobina('pistao'))).slice(0, 2))).toBe('passou-ruim'));
  it('pistão que não recolhe derruba a próxima', () => expect(fim(intruso, intruso.gabarito.slice(0, 2))).toBe('tombou'));
  it('pistão parado deixa passar', () => expect(fim(intruso, [linha(['garrafa'], borda('borda1'))])).toBe('passou-ruim'));
});

describe('7 balança: erros típicos', () => {
  const kg = (v: number) => contagens(balanca.entradas[1], v);
  const [grossa, fina] = balanca.gabarito;
  it('grossa até 40 kg passa do peso', () => expect(fim(balanca, [linha(['saco', compara('/peso', kg(40))], bobina('grossa'))])).toBe('pesado'));
  it('fina até 40 kg passa por pouco', () => expect(fim(balanca, [grossa, linha(['saco', compara('/peso', kg(40))], bobina('fina'))])).toBe('pesado'));
  it('só a fina demora', () => expect(fim(balanca, [fina])).toBe('demorou'));
  it('só a grossa, cortando cedo, deixa leve', () => expect(fim(balanca, [grossa])).toBe('leve'));
  it('sem olhar o saco, derrama na troca', () => expect(fim(balanca, [linha([compara('/peso', kg(35))], bobina('grossa')), linha([compara('/peso', kg(39.5))], bobina('fina'))])).toBe('derramou'));
  it('o controlador lê contagens, não kg', () => {
    const c = simular(balanca, '', 1);
    expect(c.entradas).toEqual([true, 0]);
    expect(kg(50)).toBe(27648);
    expect((simular(balanca, balanca.gabarito).mundo as MundoBalanca).prontos).toBe(2);
  });
});

describe('8 prensa: erros típicos', () => {
  it('só as duas mãos em série: o botão calçado vence', () => expect(fim(prensa, [linha(['mao_esq', 'mao_dir'], bobina('prensa'))])).toBe('perigo'));
  it('sem selo, ela sobe no meio do curso', () => expect(fim(prensa, troca(prensa, 1, linha(['mao_esq', 'mao_dir', '/tempo1.Q'], bobina('prensa'))))).toBe('nao-desceu'));
  it('uma mão basta: perigo', () => expect(fim(prensa, [linha([paralelo(['mao_esq'], ['mao_dir'])], bobina('prensa'))])).toBe('perigo'));
});

describe('9 braço: erros típicos', () => {
  it('avançar sem esperar subir bate', () => expect(fim(braco, troca(braco, 5, linha(['garra'], bobina('avanca', 'set'))))).toBe('bateu'));
  it('subir antes de a garra fechar leva nada', () => expect(fim(braco, troca(braco, 4, linha(['embaixo'], bobina('desce', 'reset'))))).toBe('vazio'));
  it('abrir no alto derruba', () => expect(fim(braco, troca(braco, 2, linha(['em_cima', 'avanca'], bobina('garra', 'reset'))))).toBe('derrubou'));
  it('sem a linha que sobe, fica parado', () => expect(fim(braco, troca(braco, 4))).toBe('parou'));
  it('com CASE, em Texto Estruturado, também passa', () => {
    const st = `VAR passo : INT; t : TON; END_VAR
      t(IN := I2, PT := T#400ms);
      CASE passo OF
        0: IF I0 AND I1 AND I3 THEN passo := 1; END_IF;
        1: Q0 := TRUE; Q1 := I2; IF t.Q THEN Q0 := FALSE; passo := 2; END_IF;
        2: IF I1 THEN Q2 := TRUE; END_IF; IF I4 THEN passo := 3; END_IF;
        3: Q0 := TRUE; IF I2 THEN Q1 := FALSE; END_IF; IF t.Q THEN Q0 := FALSE; passo := 4; END_IF;
        4: IF I1 THEN Q2 := FALSE; END_IF; IF I3 THEN passo := 0; END_IF;
      END_CASE;`;
    expect(fim(braco, st)).toBe('passou');
  });
});

describe('10 linha inteira: erros típicos', () => {
  const f = linhaInteira;
  it('tampador preso ao tempo do bico bate', () => expect(fim(f, troca(f, 3, linha(['garrafa', '/tempo1.Q'], bobina('tampador'))))).toBe('bateu'));
  it('sem tampador sai sem tampa', () => expect(fim(f, troca(f, 3))).toBe('sem-tampa'));
  it('tempo curto entrega pela metade', () => expect(fim(f, [linha(['garrafa'], ton('tempo1', 1000)), linha(['garrafa'], ton('tempo2', 500)), ...f.gabarito.slice(2)])).toBe('mal-cheia'));
  it('esteira que não espera o bico passa por baixo do tampador', () => expect(fim(f, troca(f, 6, linha(['/conta1.Q', '/sem_caixa'], bobina('esteira'))))).toBe('bateu'));
  it('esteira sem intertravar com a caixa põe garrafa no chão ou a mais', () => expect(['chao', 'a-mais', 'a-menos']).toContain(fim(f, troca(f, 6, linha([paralelo(['/garrafa'], ['tempo1.Q'])], bobina('esteira'))))));
  it('contador errado despacha incompleta', () => expect(fim(f, troca(f, 4, linha(['caiu'], ctu('conta1', 3, 'sem_caixa'))))).toBe('a-menos'));
});
