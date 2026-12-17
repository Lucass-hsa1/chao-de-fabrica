import { describe, expect, it } from 'vitest';
import { clp } from '../src/index.ts';
import type { MemoriaCLP, ProgramaST } from '../src/api.ts';
import { tokenizar, lerTempo } from '../src/lexico.ts';
import { MODELOS_ST, PROGRAMA_VAZIO } from '../src/modelos.ts';

function compilar(fonte: string): ProgramaST {
  const r = clp.compilarST(fonte);
  if (!r.ok) throw new Error(`não compilou: ${r.erros.map((e) => `${e.linha}:${e.coluna} ${e.mensagem}`).join(' | ')}`);
  return r.programa;
}

function erros(fonte: string) {
  const r = clp.compilarST(fonte);
  if (r.ok) throw new Error('deveria ter dado erro');
  return r.erros;
}

/** Compila, roda `ciclos` ciclos de `dt` ms e devolve as variáveis. */
function rodar(fonte: string, opcoes: { ciclos?: number; dt?: number; entradas?: boolean[]; memoria?: MemoriaCLP } = {}) {
  const p = compilar(fonte);
  const m = opcoes.memoria ?? clp.criarMemoria(16, 16);
  if (opcoes.entradas) opcoes.entradas.forEach((v, i) => (m.entradas[i] = v));
  for (let i = 0; i < (opcoes.ciclos ?? 1); i++) clp.executarCiclo(p, m, opcoes.dt ?? 10);
  return { p, m, v: clp.lerVariaveis(p, m) };
}

/** Avalia uma expressão guardando numa variável do tipo dado. */
function valor(expr: string, tipo = 'DINT', decl = '') {
  return rodar(`VAR r : ${tipo}; ${decl} END_VAR r := ${expr};`).v.r;
}

describe('léxico', () => {
  it('lê literais de tempo em ms', () => {
    expect(lerTempo('2s')).toBe(2000);
    expect(lerTempo('1m30s')).toBe(90000);
    expect(lerTempo('500ms')).toBe(500);
    expect(lerTempo('1h2m3s4ms')).toBe(3723004);
    expect(lerTempo('1.5s')).toBe(1500);
    expect(lerTempo('1d')).toBe(86400000);
    expect(lerTempo('1m_30s')).toBe(90000);
    expect(lerTempo('2x')).toBeNull();
    expect(lerTempo('2s1m')).toBeNull();
  });

  it('reconhece T#, TIME#, bases, reais, endereços e comentários', () => {
    const t = tokenizar('(* c *) x := T#2s + TIME#1m; // fim\n y := 16#FF + 2#1010 + 8#17 + 1_000 + 2.5E2; %IX0.3 %QX0.15 I0.2 Q1.0 /* bloco */');
    const tempos = t.filter((k) => k.tipo === 'tempo').map((k) => k.num);
    expect(tempos).toEqual([2000, 60000]);
    const ints = t.filter((k) => k.tipo === 'int').map((k) => k.num);
    expect(ints).toEqual([255, 10, 15, 1000]);
    expect(t.find((k) => k.tipo === 'real')!.num).toBe(250);
    const end = t.filter((k) => k.tipo === 'endereco').map((k) => `${k.area}${k.indice}`);
    expect(end).toEqual(['I3', 'Q15', 'I2', 'Q8']);
  });

  it('marca linha e coluna dos tokens', () => {
    const t = tokenizar('a := 1;\n  bb := 2;');
    const bb = t.find((k) => k.valor === 'BB')!;
    expect([bb.linha, bb.coluna]).toEqual([2, 3]);
  });

  it('não confunde faixa 1..5 com número real', () => {
    const t = tokenizar('1..5');
    expect(t.map((k) => k.valor)).toEqual(['1', '..', '5', '']);
  });
});

describe('expressões e precedência', () => {
  it('aritmética com precedência certa', () => {
    expect(valor('2 + 3 * 4')).toBe(14);
    expect(valor('(2 + 3) * 4')).toBe(20);
    expect(valor('10 - 4 - 3')).toBe(3);
    expect(valor('2 * 3 + 4 * 5')).toBe(26);
    expect(valor('-2 + 5')).toBe(3);
    expect(valor('100 / 10 / 2')).toBe(5);
  });

  it('divisão inteira trunca, real não', () => {
    expect(valor('7 / 2')).toBe(3);
    expect(valor('-7 / 2')).toBe(-3);
    expect(valor('7.0 / 2', 'REAL')).toBe(3.5);
    expect(valor('7 MOD 3')).toBe(1);
    expect(valor('-7 MOD 3')).toBe(-1);
  });

  it('potência ** é mais forte que o sinal e associa da esquerda', () => {
    expect(valor('2 ** 3', 'REAL')).toBe(8);
    expect(valor('-2 ** 2', 'REAL')).toBe(-4);
    expect(valor('2 ** 3 ** 2', 'REAL')).toBe(64);
    expect(valor('2 ** -1', 'REAL')).toBe(0.5);
  });

  it('lógica: NOT > AND > XOR > OR, comparação antes de AND', () => {
    const d = 'a : BOOL := TRUE; b : BOOL := FALSE; c : BOOL := TRUE; n : INT := 7;';
    expect(valor('a OR b AND FALSE', 'BOOL', d)).toBe(true); // a OR (b AND FALSE)
    expect(valor('NOT a AND b', 'BOOL', d)).toBe(false); // (NOT a) AND b
    expect(valor('NOT (a AND b)', 'BOOL', d)).toBe(true);
    expect(valor('a XOR c OR b', 'BOOL', d)).toBe(false); // (a XOR c) OR b
    expect(valor('a OR b XOR c', 'BOOL', d)).toBe(true); // a OR (b XOR c)
    expect(valor('n > 5 AND n < 10', 'BOOL', d)).toBe(true);
    expect(valor('n > 5 & n <> 7', 'BOOL', d)).toBe(false);
    expect(valor('n = 7 = a', 'BOOL', d)).toBe(true); // (n = 7) = a
  });

  it('operações bit a bit em inteiros', () => {
    expect(valor('16#F0 AND 16#3C', 'WORD')).toBe(0x30);
    expect(valor('16#F0 OR 16#0F', 'WORD')).toBe(0xff);
    expect(valor('16#FF XOR 16#0F', 'WORD')).toBe(0xf0);
    expect(valor('NOT w', 'WORD', 'w : WORD := 0;')).toBe(0xffff);
    expect(valor('SHL(w, 4)', 'WORD', 'w : WORD := 16#0F0F;')).toBe(0xf0f0);
    expect(valor('ROL(w, 4)', 'WORD', 'w : WORD := 16#F00F;')).toBe(0x00ff);
  });

  it('estouro de inteiro dá a volta como no CLP', () => {
    expect(valor('x + 1', 'INT', 'x : INT := 32767;')).toBe(-32768);
    expect(valor('x - 1', 'UINT', 'x : UINT := 0;')).toBe(65535);
    expect(valor('x * 2', 'SINT', 'x : SINT := 100;')).toBe(-56);
  });

  it('mistura inteiro e real vira real', () => {
    expect(valor('i * 1.5', 'REAL', 'i : INT := 3;')).toBe(4.5);
    expect(valor('i / 2', 'REAL', 'i : INT := 3;')).toBe(1); // inteiro / inteiro = inteiro, depois vira REAL
    expect(valor('INT_TO_REAL(i) / 2', 'REAL', 'i : INT := 3;')).toBe(1.5);
  });

  it('tempo: soma, comparação, multiplicação', () => {
    expect(valor('T#1s + T#500ms', 'TIME')).toBe(1500);
    expect(valor('T#2s * 3', 'TIME')).toBe(6000);
    expect(valor('T#3s / 2', 'TIME')).toBe(1500);
    expect(valor('T#1m > T#59s', 'BOOL')).toBe(true);
  });

  it('literais tipados e TRUE/FALSE', () => {
    expect(valor('INT#5 + 1', 'INT')).toBe(6);
    expect(valor('REAL#2.5 * 2', 'REAL')).toBe(5);
    expect(valor('WORD#16#FF', 'WORD')).toBe(255);
    expect(valor('BOOL#1', 'BOOL')).toBe(true);
  });
});

describe('funções padrão', () => {
  it('numéricas e seleção', () => {
    expect(valor('ABS(-5)')).toBe(5);
    expect(valor('ABS(x)', 'REAL', 'x : REAL := -2.5;')).toBe(2.5);
    expect(valor('MIN(4, 2, 8)')).toBe(2);
    expect(valor('MAX(4, 2, 8)')).toBe(8);
    expect(valor('LIMIT(0, 150, 100)')).toBe(100);
    expect(valor('LIMIT(MN := 0, IN := -3, MX := 100)')).toBe(0);
    expect(valor('SEL(TRUE, 10, 20)')).toBe(20);
    expect(valor('SEL(FALSE, 10, 20)')).toBe(10);
    expect(valor('MUX(2, 10, 20, 30)')).toBe(30);
    expect(valor('SQRT(16.0)', 'REAL')).toBe(4);
    expect(valor('SQRT(9)', 'REAL')).toBe(3);
    expect(valor('EXPT(2, 10)', 'REAL')).toBe(1024);
    expect(valor('MAX(T#1s, T#3s)', 'TIME')).toBe(3000);
  });

  it('conversões', () => {
    expect(valor('REAL_TO_INT(2.5)', 'INT')).toBe(3);
    expect(valor('REAL_TO_INT(-2.5)', 'INT')).toBe(-3);
    expect(valor('REAL_TO_INT(2.4)', 'INT')).toBe(2);
    expect(valor('TRUNC(2.9)')).toBe(2);
    expect(valor('INT_TO_REAL(7)', 'REAL')).toBe(7);
    expect(valor('BOOL_TO_INT(TRUE)', 'INT')).toBe(1);
    expect(valor('INT_TO_BOOL(5)', 'BOOL')).toBe(true);
    expect(valor('TIME_TO_DINT(T#1m)')).toBe(60000);
    expect(valor('DINT_TO_TIME(2500)', 'TIME')).toBe(2500);
    expect(valor('DINT_TO_INT(70000)', 'INT')).toBe(4464);
    expect(valor('TO_INT(3.7)', 'INT')).toBe(4);
  });
});

describe('comandos', () => {
  it('IF / ELSIF / ELSE', () => {
    const fonte = (n: number) => `VAR n : INT := ${n}; r : INT; END_VAR
      IF n < 0 THEN r := -1;
      ELSIF n = 0 THEN r := 0;
      ELSIF n < 10 THEN r := 1;
      ELSE r := 2;
      END_IF;`;
    expect(rodar(fonte(-5)).v.r).toBe(-1);
    expect(rodar(fonte(0)).v.r).toBe(0);
    expect(rodar(fonte(3)).v.r).toBe(1);
    expect(rodar(fonte(30)).v.r).toBe(2);
  });

  it('CASE com valor, lista, faixa e ELSE', () => {
    const fonte = (n: number) => `VAR n : INT := ${n}; r : INT; END_VAR
      CASE n OF
        1: r := 10;
        2, 3: r := 20;
        4..6, 9: r := 30;
        -2..-1: r := 40;
      ELSE
        r := 99;
      END_CASE;`;
    expect([1, 2, 3, 4, 5, 6, 9, -1, -2, 7, 0].map((n) => rodar(fonte(n)).v.r)).toEqual([10, 20, 20, 30, 30, 30, 30, 40, 40, 99, 99]);
  });

  it('CASE com vários comandos por ramo e sem ELSE', () => {
    const { v } = rodar(`VAR n : INT := 2; a : INT; b : INT; END_VAR
      CASE n OF
        1: a := 1;
        2: a := 2;
           b := 3;
        3: a := 3;
      END_CASE`);
    expect([v.a, v.b]).toEqual([2, 3]);
  });

  it('FOR com passo, para cima e para baixo', () => {
    expect(rodar('VAR i : INT; s : INT; END_VAR FOR i := 1 TO 10 DO s := s + i; END_FOR;').v.s).toBe(55);
    expect(rodar('VAR i : INT; s : INT; END_VAR FOR i := 0 TO 10 BY 2 DO s := s + i; END_FOR;').v.s).toBe(30);
    expect(rodar('VAR i : INT; s : INT; END_VAR FOR i := 10 TO 1 BY -3 DO s := s * 10 + i; END_FOR;').v.s).toBe(10741);
    expect(rodar('VAR i : INT; s : INT; END_VAR FOR i := 5 TO 1 DO s := s + 1; END_FOR;').v.s).toBe(0);
    expect(rodar('VAR i : INT; END_VAR FOR i := 1 TO 3 DO END_FOR;').v.i).toBe(4);
  });

  it('WHILE, REPEAT, EXIT e CONTINUE', () => {
    expect(rodar('VAR n : INT := 1; END_VAR WHILE n < 100 DO n := n * 2; END_WHILE;').v.n).toBe(128);
    expect(rodar('VAR n : INT; END_VAR REPEAT n := n + 3; UNTIL n > 10 END_REPEAT;').v.n).toBe(12);
    expect(rodar('VAR n : INT; END_VAR REPEAT n := n + 1; UNTIL TRUE END_REPEAT;').v.n).toBe(1);
    expect(rodar('VAR i : INT; s : INT; END_VAR FOR i := 1 TO 100 DO IF i > 4 THEN EXIT; END_IF; s := s + i; END_FOR;').v.s).toBe(10);
    expect(rodar('VAR i : INT; s : INT; END_VAR FOR i := 1 TO 6 DO IF i MOD 2 = 0 THEN CONTINUE; END_IF; s := s + i; END_FOR;').v.s).toBe(9);
    // EXIT só sai do laço de dentro
    const { v } = rodar(`VAR i : INT; j : INT; n : INT; END_VAR
      FOR i := 1 TO 3 DO
        FOR j := 1 TO 10 DO
          IF j > 2 THEN EXIT; END_IF;
          n := n + 1;
        END_FOR;
      END_FOR;`);
    expect(v.n).toBe(6);
  });

  it('RETURN encerra o ciclo', () => {
    expect(rodar('VAR a : INT; b : INT; END_VAR a := 1; RETURN; b := 1;').v).toMatchObject({ a: 1, b: 0 });
  });

  it('vetores com índice, valores iniciais e repetição', () => {
    const { v } = rodar(`VAR a : ARRAY[1..5] OF INT := [10, 20, 2(7)]; i : INT; s : INT; END_VAR
      FOR i := 1 TO 5 DO s := s + a[i]; END_FOR;
      a[5] := s;`);
    expect(v['a[1]']).toBe(10);
    expect(v['a[4]']).toBe(7);
    expect(v['a[5]']).toBe(44);
  });

  it('constantes e PROGRAM ... END_PROGRAM', () => {
    const { v } = rodar(`PROGRAM Teste
      VAR CONSTANT LIMITE : INT := 5; END_VAR
      VAR n : INT := LIMITE * 2; END_VAR
      n := n + LIMITE;
      END_PROGRAM`);
    expect(v.n).toBe(15);
    expect('LIMITE' in v).toBe(false);
  });

  it('variáveis guardam valor entre ciclos e nomes não diferenciam maiúsculas', () => {
    const { v } = rodar('VAR Contagem : INT; END_VAR contagem := CONTAGEM + 1;', { ciclos: 5 });
    expect(v.Contagem).toBe(5);
  });
});

describe('entradas e saídas', () => {
  it('I/Q, %IX/%QX, forma curta I0.3 e variáveis AT', () => {
    const fonte = `VAR botao AT %IX0.2 : BOOL; lampada AT %QX0.5 : BOOL; END_VAR
      Q0 := I0 AND NOT I1;
      %QX0.1 := %IX0.3;
      Q0.2 := I0.4;
      lampada := botao;
      Q15 := Q0;`;
    const { m, v } = rodar(fonte, { entradas: [true, false, true, true, true] });
    expect(m.saidas.slice(0, 6)).toEqual([true, true, true, false, false, true]);
    expect(m.saidas[15]).toBe(true);
    expect(v.botao).toBe(true);
    expect(v.lampada).toBe(true);
  });

  it('entrada inexistente lê FALSE e saída inexistente é ignorada', () => {
    const p = compilar('Q0 := I12; Q12 := TRUE;');
    const m = clp.criarMemoria(8, 8);
    m.entradas.fill(true);
    clp.executarCiclo(p, m, 10);
    expect(m.saidas.length).toBe(8);
    expect(m.saidas[0]).toBe(false);
  });

  it('informa as E/S usadas pelo programa', () => {
    const p = compilar('VAR liga AT %IX0.0 : BOOL; END_VAR Q3 := liga OR I5;');
    expect(p.es).toEqual([
      { area: 'I', indice: 0, nomes: ['liga'], escrita: false },
      { area: 'I', indice: 5, nomes: ['I5'], escrita: false },
      { area: 'Q', indice: 3, nomes: ['Q3'], escrita: true },
    ]);
  });
});

describe('blocos de função', () => {
  /** Roda ciclos com IN definido por uma função do tempo (ms). */
  function temporizar(tipo: string, pt: string, entrada: (t: number) => boolean, ate: number, dt = 100) {
    const p = compilar(`VAR t1 : ${tipo}; e : BOOL; END_VAR t1(IN := e, PT := ${pt});`);
    const m = clp.criarMemoria(0, 0);
    const linha: { t: number; Q: boolean; ET: number }[] = [];
    for (let t = 0; t <= ate; t += dt) {
      m.variaveis.E = entrada(t);
      clp.executarCiclo(p, m, t === 0 ? 0 : dt);
      const v = clp.lerVariaveis(p, m);
      linha.push({ t, Q: v['t1.Q'] as boolean, ET: v['t1.ET'] as number });
    }
    return (t: number) => linha.find((x) => x.t === t)!;
  }

  it('TON liga depois de PT e zera quando IN cai', () => {
    const r = temporizar('TON', 'T#2s', (t) => t >= 1000 && t < 5000, 6000);
    expect(r(900)).toMatchObject({ Q: false, ET: 0 });
    expect(r(1000)).toMatchObject({ Q: false, ET: 0 });
    expect(r(2500)).toMatchObject({ Q: false, ET: 1500 });
    expect(r(2900)).toMatchObject({ Q: false, ET: 1900 });
    expect(r(3000)).toMatchObject({ Q: true, ET: 2000 });
    expect(r(4500)).toMatchObject({ Q: true, ET: 2000 });
    expect(r(5000)).toMatchObject({ Q: false, ET: 0 });
  });

  it('TON reinicia a contagem se IN cair antes do tempo', () => {
    const r = temporizar('TON', 'T#1s', (t) => (t >= 0 && t < 500) || t >= 1000, 2500);
    expect(r(400).Q).toBe(false);
    expect(r(1900)).toMatchObject({ Q: false, ET: 900 });
    expect(r(2000)).toMatchObject({ Q: true, ET: 1000 });
  });

  it('TOF segura Q por PT depois que IN desliga', () => {
    const r = temporizar('TOF', 'T#1s', (t) => t >= 500 && t < 2000, 4000);
    expect(r(400)).toMatchObject({ Q: false, ET: 0 });
    expect(r(500)).toMatchObject({ Q: true, ET: 0 });
    expect(r(2000)).toMatchObject({ Q: true, ET: 0 });
    expect(r(2900)).toMatchObject({ Q: true, ET: 900 });
    expect(r(3000)).toMatchObject({ Q: false, ET: 1000 });
    expect(r(4000)).toMatchObject({ Q: false, ET: 1000 });
  });

  it('TP dá pulso de PT mesmo se IN cair antes, e ignora nova subida no meio', () => {
    const r = temporizar('TP', 'T#1s', (t) => (t >= 1000 && t < 1300) || (t >= 1600 && t < 1700) || t >= 3000, 4500);
    expect(r(900).Q).toBe(false);
    expect(r(1000)).toMatchObject({ Q: true, ET: 0 });
    expect(r(1500)).toMatchObject({ Q: true, ET: 500 });
    expect(r(1900)).toMatchObject({ Q: true, ET: 900 });
    expect(r(2000)).toMatchObject({ Q: false, ET: 0 }); // acabou e IN já está desligado -> ET zera
    expect(r(3000)).toMatchObject({ Q: true, ET: 0 });
    expect(r(4000)).toMatchObject({ Q: false, ET: 1000 }); // IN ainda ligado: ET fica em PT
  });

  it('temporizador com valor inicial de PT na declaração e campo atribuído', () => {
    const p = compilar('VAR t1 : TON := (PT := T#300ms); END_VAR t1.IN := TRUE; t1();');
    const m = clp.criarMemoria(0, 0);
    for (let i = 0; i < 4; i++) clp.executarCiclo(p, m, 100);
    expect(clp.lerVariaveis(p, m)['t1.Q']).toBe(true);
  });

  it('CTU conta bordas de subida, R zera, Q em PV', () => {
    const p = compilar('VAR c1 : CTU; pulso : BOOL; zera : BOOL; END_VAR c1(CU := pulso, R := zera, PV := 3);');
    const m = clp.criarMemoria(0, 0);
    const passo = (pulso: boolean, zera = false) => {
      m.variaveis.PULSO = pulso;
      m.variaveis.ZERA = zera;
      clp.executarCiclo(p, m, 10);
      return clp.lerVariaveis(p, m);
    };
    passo(true);
    passo(true); // segurar não conta de novo
    passo(false);
    expect(passo(true)['c1.CV']).toBe(2);
    passo(false);
    const v = passo(true);
    expect(v['c1.CV']).toBe(3);
    expect(v['c1.Q']).toBe(true);
    expect(passo(false, true)).toMatchObject({ 'c1.CV': 0, 'c1.Q': false });
  });

  it('CTD carrega PV e desce até Q', () => {
    const p = compilar('VAR c : CTD; d : BOOL; ld : BOOL; END_VAR c(CD := d, LD := ld, PV := 2);');
    const m = clp.criarMemoria(0, 0);
    const passo = (d: boolean, ld = false) => {
      m.variaveis.D = d;
      m.variaveis.LD = ld;
      clp.executarCiclo(p, m, 10);
      return clp.lerVariaveis(p, m);
    };
    expect(passo(false, true)).toMatchObject({ 'c.CV': 2, 'c.Q': false });
    passo(true);
    passo(false);
    expect(passo(true)).toMatchObject({ 'c.CV': 0, 'c.Q': true });
  });

  it('CTUD sobe e desce', () => {
    const p = compilar('VAR c : CTUD; u : BOOL; d : BOOL; END_VAR c(CU := u, CD := d, R := FALSE, LD := FALSE, PV := 2);');
    const m = clp.criarMemoria(0, 0);
    const passo = (u: boolean, d: boolean) => {
      m.variaveis.U = u;
      m.variaveis.D = d;
      clp.executarCiclo(p, m, 10);
      return clp.lerVariaveis(p, m);
    };
    passo(true, false);
    passo(false, false);
    expect(passo(true, false)).toMatchObject({ 'c.CV': 2, 'c.QU': true, 'c.QD': false });
    passo(false, false);
    passo(false, true);
    passo(false, false);
    expect(passo(false, true)).toMatchObject({ 'c.CV': 0, 'c.QU': false, 'c.QD': true });
  });

  it('R_TRIG e F_TRIG dão um ciclo de pulso (sem pulso falso no começo)', () => {
    const p = compilar('VAR s : R_TRIG; d : F_TRIG; x : BOOL; ns : INT; nd : INT; END_VAR s(CLK := x); d(CLK := x); IF s.Q THEN ns := ns + 1; END_IF; IF d.Q THEN nd := nd + 1; END_IF;');
    const m = clp.criarMemoria(0, 0);
    const seq = [false, false, true, true, true, false, false, true, false];
    for (const x of seq) {
      m.variaveis.X = x;
      clp.executarCiclo(p, m, 10);
    }
    const v = clp.lerVariaveis(p, m);
    expect(v.ns).toBe(2);
    expect(v.nd).toBe(2);
  });

  it('SR (set domina) e RS (reset domina)', () => {
    const p = compilar('VAR sr1 : SR; rs1 : RS; s : BOOL; r : BOOL; END_VAR sr1(S1 := s, R := r); rs1(S := s, R1 := r);');
    const m = clp.criarMemoria(0, 0);
    const passo = (s: boolean, r: boolean) => {
      m.variaveis.S = s;
      m.variaveis.R = r;
      clp.executarCiclo(p, m, 10);
      const v = clp.lerVariaveis(p, m);
      return [v['sr1.Q1'], v['rs1.Q1']];
    };
    expect(passo(true, false)).toEqual([true, true]);
    expect(passo(false, false)).toEqual([true, true]); // memória
    expect(passo(true, true)).toEqual([true, false]); // os dois juntos: SR liga, RS desliga
    expect(passo(false, true)).toEqual([false, false]);
  });

  it('saída do bloco com => vai direto para a variável', () => {
    const { v } = rodar('VAR t : TON; pronto : BOOL; decorrido : TIME; END_VAR t(IN := TRUE, PT := T#50ms, Q => pronto, ET => decorrido);', { ciclos: 6, dt: 10 });
    expect(v.pronto).toBe(true);
    expect(v.decorrido).toBe(50);
  });

  it('lerVariaveis traz .Q/.ET/.CV dos blocos e os leituras com tipo', () => {
    const p = compilar('VAR t1 : TON; c1 : CTU; x : REAL := 1.5; END_VAR t1(IN := TRUE, PT := T#1s); c1(CU := t1.Q, PV := 5);');
    const m = clp.criarMemoria(0, 0);
    clp.executarCiclo(p, m, 10);
    const v = clp.lerVariaveis(p, m);
    expect(Object.keys(v)).toEqual(expect.arrayContaining(['t1.Q', 't1.ET', 't1.PT', 'c1.CV', 'c1.Q', 'x']));
    expect(p.leituras).toEqual(expect.arrayContaining([{ nome: 't1.ET', tipo: 'TIME' }, { nome: 'c1.CV', tipo: 'INT' }, { nome: 'x', tipo: 'REAL' }]));
    expect(p.variaveis).toEqual(expect.arrayContaining([{ nome: 't1', tipo: 'TON' }]));
  });
});

describe('erros de compilação (português, com linha e coluna)', () => {
  it('esperava END_IF', () => {
    const [e] = erros('VAR a : BOOL; END_VAR\nIF a THEN\n  a := FALSE;\n');
    expect(e.mensagem).toMatch(/esperava END_IF para fechar o IF da linha 2/);
  });

  it('variável não declarada, com sugestão', () => {
    const [e] = erros('VAR motor : BOOL; END_VAR\nmotr := TRUE;');
    expect(e.mensagem).toBe("variável 'motr' não declarada — quis dizer 'motor'?");
    expect([e.linha, e.coluna]).toEqual([2, 1]);
    expect(e.fim! - e.inicio!).toBe(4);
  });

  it('tipo incompatível', () => {
    const [e] = erros('VAR x : INT; r : REAL := 1.5; END_VAR\nx := r;');
    expect(e.mensagem).toMatch(/^tipo incompatível: não dá pra guardar REAL em INT/);
    expect(e.mensagem).toMatch(/REAL_TO_INT/);
    expect(e.linha).toBe(2);
    expect(erros('VAR b : BOOL; END_VAR b := 1;')[0].mensagem).toMatch(/tipo incompatível/);
    expect(erros('VAR t : TIME; END_VAR t := 2000;')[0].mensagem).toMatch(/T#2s/);
    expect(erros('VAR a : BOOL; END_VAR IF 5 THEN a := TRUE; END_IF;')[0].mensagem).toMatch(/condição do IF precisa ser BOOL/);
    expect(erros('VAR a : BOOL; n : INT; END_VAR a := n AND TRUE;')[0].mensagem).toMatch(/AND precisa de dois BOOL/);
  });

  it('faltou ponto e vírgula aponta o fim da linha certa', () => {
    const [e] = erros('VAR a : INT; b : INT; END_VAR\na := 1\nb := 2;');
    expect(e.mensagem).toBe('faltou ";" no fim do comando');
    expect([e.linha, e.coluna]).toEqual([2, 7]);
  });

  it('= no lugar de :=', () => {
    expect(erros('VAR a : INT; END_VAR a = 1;')[0].mensagem).toMatch(/use ":="/);
  });

  it('valor fora da faixa, nome repetido, tipo desconhecido', () => {
    expect(erros('VAR a : INT := 40000; END_VAR')[0].mensagem).toMatch(/fora da faixa de INT/);
    expect(erros('VAR a : INT; a : BOOL; END_VAR')[0].mensagem).toMatch(/já foi declarada na linha 1/);
    expect(erros('VAR t : TONN; END_VAR')[0].mensagem).toMatch(/tipo 'TONN' desconhecido — quis dizer TON\?/);
    expect(erros('VAR I0 : BOOL; END_VAR')[0].mensagem).toMatch(/reservado/);
  });

  it('erros de blocos', () => {
    expect(erros('VAR t1 : TON; END_VAR t1(IN := TRUE, XX := T#1s);')[0].mensagem).toMatch(/TON não tem a entrada 'XX'/);
    expect(erros('VAR t1 : TON; END_VAR t1(IN := TRUE, PT := 5);')[0].mensagem).toMatch(/tipo incompatível em PT/);
    expect(erros('VAR t1 : TON; END_VAR t1.Q := TRUE;')[0].mensagem).toMatch(/é saída do TON/);
    expect(erros('VAR t1 : TON; a : BOOL; END_VAR a := t1;')[0].mensagem).toMatch(/é um bloco TON: leia um campo/);
    expect(erros('VAR a : BOOL; END_VAR TON(IN := a);')[0].mensagem).toMatch(/declare uma instância/);
    expect(erros('VAR t1 : TON; END_VAR t1(TRUE, T#1s);')[0].mensagem).toMatch(/parâmetros com nome/);
    expect(erros('VAR x : INT; END_VAR ABS(x);')[0].mensagem).toMatch(/precisa ir para uma variável/);
  });

  it('entrada não aceita escrita; EXIT fora de laço; CASE repetido; END_IFF', () => {
    expect(erros('I0 := TRUE;')[0].mensagem).toMatch(/I0 é uma entrada: só dá pra ler/);
    expect(erros('VAR b AT %IX0.1 : BOOL; END_VAR b := TRUE;')[0].mensagem).toMatch(/só dá pra ler/);
    expect(erros('EXIT;')[0].mensagem).toMatch(/EXIT fora de laço/);
    expect(erros('VAR n : INT; END_VAR CASE n OF 1: n := 1; 0..2: n := 2; END_CASE;')[0].mensagem).toMatch(/repete valores/);
    expect(erros('VAR a : BOOL; END_VAR IF a THEN a := FALSE; END_IFF')[0].mensagem).toMatch(/quis dizer END_IF/);
  });

  it('erros de sintaxe variados', () => {
    expect(erros('VAR a : INT; END_VAR a := (1 + 2;')[0].mensagem).toMatch(/faltou "\)"/);
    expect(erros('VAR a : INT; END_VAR a := 1 +;')[0].mensagem).toMatch(/faltou a expressão/);
    expect(erros('VAR a : INT; END_VAR\nWHILE a < 3\n a := a + 1;\nEND_WHILE;')[0].mensagem).toMatch(/esperava DO/);
    expect(erros('VAR a : INT;')[0].mensagem).toMatch(/esperava END_VAR/);
    expect(erros('(* sem fim')[0].mensagem).toMatch(/comentário/);
    expect(erros('VAR a : INT; END_VAR a := T#2x;')[0].mensagem).toMatch(/tempo inválido/);
    expect(erros('END_IF;')[0].mensagem).toMatch(/END_IF sem IF/);
    expect(erros('PROGRAM p\nVAR a : INT; END_VAR\na := 1;')[0].mensagem).toMatch(/esperava END_PROGRAM/);
  });

  it('junta vários erros de nome/tipo de uma vez', () => {
    const lista = erros('VAR a : INT; END_VAR\nb := 1;\na := TRUE;\nc := 2;');
    expect(lista.map((e) => e.linha)).toEqual([2, 3, 4]);
  });

  it('avisa bloco lido e nunca chamado', () => {
    const p = compilar('VAR t1 : TON; END_VAR Q0 := t1.Q;');
    expect(p.avisos?.[0].mensagem).toMatch(/nunca é chamado/);
  });
});

describe('execução protegida', () => {
  it('laço infinito para o CLP com erro, sem travar', () => {
    const p = compilar('VAR n : INT; END_VAR\nQ0 := TRUE;\nWHILE TRUE DO\n  n := n + 1;\nEND_WHILE;');
    const m = clp.criarMemoria(4, 4);
    m.saidas[1] = true;
    const t0 = Date.now();
    clp.executarCiclo(p, m, 10);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(m.erro?.linha).toBe(3);
    expect(m.erro?.mensagem).toMatch(/laço da linha 3 passou de 100.000 voltas/);
    expect(m.saidas).toEqual([false, false, false, false]);
    // em STOP: próximos ciclos não fazem nada
    clp.executarCiclo(p, m, 10);
    expect(m.saidas[0]).toBe(false);
  });

  it('FOR que nunca termina por estouro do INT também é pego', () => {
    const p = compilar('VAR i : SINT; END_VAR FOR i := 0 TO 127 DO END_FOR;');
    const m = clp.criarMemoria(0, 0);
    clp.executarCiclo(p, m, 10);
    expect(m.erro?.mensagem).toMatch(/voltas/);
  });

  it('divisão por zero e índice fora do vetor viram erro de execução', () => {
    const p = compilar('VAR a : INT := 10; b : INT; END_VAR\na := a / b;');
    const m = clp.criarMemoria(0, 0);
    clp.executarCiclo(p, m, 10);
    expect(m.erro).toMatchObject({ linha: 2, mensagem: 'divisão por zero' });
    const p2 = compilar('VAR v : ARRAY[0..3] OF INT; i : INT := 4; END_VAR\nv[i] := 1;');
    const m2 = clp.criarMemoria(0, 0);
    clp.executarCiclo(p2, m2, 10);
    expect(m2.erro?.mensagem).toMatch(/índice 4 fora do vetor v\[0..3\]/);
  });

  it('programa recompilado sai do STOP', () => {
    const m = clp.criarMemoria(1, 1);
    const ruim = compilar('VAR a : INT; END_VAR a := 1 / a;');
    clp.executarCiclo(ruim, m, 10);
    expect(m.erro).toBeDefined();
    const bom = compilar('VAR a : INT; END_VAR Q0 := TRUE;');
    clp.executarCiclo(bom, m, 10);
    expect(m.erro).toBeUndefined();
    expect(m.saidas[0]).toBe(true);
  });

  it('recompilar mantém os valores (troca a quente)', () => {
    const m = clp.criarMemoria(0, 0);
    const p1 = compilar('VAR n : INT; t : TON; END_VAR n := n + 1; t(IN := TRUE, PT := T#1s);');
    for (let i = 0; i < 5; i++) clp.executarCiclo(p1, m, 100);
    const p2 = compilar('VAR n : INT; t : TON; z : BOOL := TRUE; END_VAR n := n + 10; t(IN := TRUE, PT := T#1s);');
    for (let i = 0; i < 6; i++) clp.executarCiclo(p2, m, 100);
    const v = clp.lerVariaveis(p2, m);
    expect(v.n).toBe(65);
    expect(v['t.Q']).toBe(true);
    expect(v.z).toBe(true);
  });
});

describe('modelos prontos', () => {
  it('todos compilam sem erro e sem aviso', () => {
    for (const m of [...MODELOS_ST, { id: 'vazio', codigo: PROGRAMA_VAZIO }]) {
      const r = clp.compilarST(m.codigo);
      expect(r.ok ? 'ok' : `${m.id}: ${r.erros.map((e) => `${e.linha}: ${e.mensagem}`).join('; ')}`).toBe('ok');
      if (r.ok) expect(r.programa.avisos ?? []).toEqual([]);
    }
  });

  it('partida e parada com selo', () => {
    const p = compilar(MODELOS_ST.find((m) => m.id === 'partida-parada')!.codigo);
    const m = clp.criarMemoria(8, 8);
    const ciclo = (liga: boolean, desliga: boolean) => {
      m.entradas[0] = liga;
      m.entradas[1] = desliga;
      clp.executarCiclo(p, m, 10);
      return m.saidas[0];
    };
    expect(ciclo(false, false)).toBe(false);
    expect(ciclo(true, false)).toBe(true);
    expect(ciclo(false, false)).toBe(true); // selo
    expect(ciclo(false, true)).toBe(false);
    expect(ciclo(false, false)).toBe(false);
  });

  it('separador empurra cada peça uma vez, depois do atraso', () => {
    const p = compilar(MODELOS_ST.find((m) => m.id === 'separador')!.codigo);
    const m = clp.criarMemoria(8, 8);
    let empurroes = 0;
    let antes = false;
    for (let t = 0; t < 6000; t += 10) {
      // duas peças passam pelo sensor: 1,0–1,3 s e 3,0–3,3 s
      m.entradas[0] = (t >= 1000 && t < 1300) || (t >= 3000 && t < 3300);
      clp.executarCiclo(p, m, 10);
      if (m.saidas[1] && !antes) {
        empurroes++;
        expect(t === 1600 || t === 3600).toBe(true);
      }
      antes = m.saidas[1];
      expect(m.saidas[0]).toBe(true);
    }
    expect(empurroes).toBe(2);
    expect(clp.lerVariaveis(p, m).desviadas).toBe(2);
  });

  it('contador de peças para a esteira no lote', () => {
    const p = compilar(MODELOS_ST.find((m) => m.id === 'contador-pecas')!.codigo);
    const m = clp.criarMemoria(8, 8);
    for (let k = 0; k < 10; k++) {
      m.entradas[0] = true;
      clp.executarCiclo(p, m, 10);
      m.entradas[0] = false;
      clp.executarCiclo(p, m, 10);
    }
    expect(m.saidas[0]).toBe(false);
    expect(m.saidas[1]).toBe(true);
    m.entradas[1] = true;
    clp.executarCiclo(p, m, 10);
    expect(m.saidas[0]).toBe(true);
  });

  it('semáforo anda pelos passos com o tempo', () => {
    const p = compilar(MODELOS_ST.find((m) => m.id === 'semaforo')!.codigo);
    const m = clp.criarMemoria(8, 8);
    m.entradas[0] = true;
    const estado = () => m.saidas.slice(0, 3).map((x) => (x ? 1 : 0)).join('');
    clp.executarCiclo(p, m, 0);
    clp.executarCiclo(p, m, 100);
    expect(estado()).toBe('100');
    for (let t = 0; t < 4000; t += 100) clp.executarCiclo(p, m, 100);
    expect(estado()).toBe('010');
    for (let t = 0; t <= 1000; t += 100) clp.executarCiclo(p, m, 100);
    expect(estado()).toBe('001');
  });
});

describe('desempenho', () => {
  it('10 mil ciclos de um programa médio em menos de 1 s', () => {
    const p = compilar(MODELOS_ST.find((m) => m.id === 'separador-altura')!.codigo);
    const m = clp.criarMemoria(16, 16);
    const t0 = performance.now();
    for (let i = 0; i < 10000; i++) {
      m.entradas[0] = i % 50 < 10;
      m.entradas[1] = i % 100 < 10;
      clp.executarCiclo(p, m, 10);
    }
    expect(performance.now() - t0).toBeLessThan(1000);
  });
});
