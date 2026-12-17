// Entradas analógicas do CLP: AI0 / %IW0 (INT 0..27648 = 0–10 V), só leitura.

import { describe, expect, it } from 'vitest';
import { ESCALA_ANALOGICA, type MemoriaCLP, type ProgramaST } from '../src/api.ts';
import { clp } from '../src/index.ts';
import { tokenizar } from '../src/lexico.ts';

function compilar(fonte: string): ProgramaST {
  const r = clp.compilarST(fonte);
  if (!r.ok) throw new Error(`não compilou: ${r.erros.map((e) => `${e.linha}:${e.coluna} ${e.mensagem}`).join(' | ')}`);
  return r.programa;
}

function erro(fonte: string): string {
  const r = clp.compilarST(fonte);
  if (r.ok) throw new Error('deveria ter dado erro');
  return r.erros[0].mensagem;
}

/** Roda um ciclo com as contagens dadas nas analógicas e devolve as variáveis. */
function rodar(fonte: string, analogicas: number[], m: MemoriaCLP = clp.criarMemoria(8, 8, analogicas.length)) {
  const p = compilar(fonte);
  analogicas.forEach((v, i) => (m.analogicas![i] = v));
  clp.executarCiclo(p, m, 10);
  return { p, m, v: clp.lerVariaveis(p, m) };
}

describe('entradas analógicas', () => {
  it('escala padrão 0–10 V = 0..27648', () => {
    expect(ESCALA_ANALOGICA).toBe(27648);
  });

  it('memória: criarMemoria(e, s, analógicas), com 0 por padrão', () => {
    expect(clp.criarMemoria(8, 8, 2).analogicas).toEqual([0, 0]);
    expect(clp.criarMemoria(8, 8).analogicas).toEqual([]);
    expect(clp.criarMemoria(1, 1, -3).analogicas).toEqual([]);
  });

  it('léxico: %IW0 é endereço da área AI (o número é o índice, sem byte.bit)', () => {
    const t = tokenizar('%IW0 %iw3 %IW12').filter((k) => k.tipo === 'endereco');
    expect(t.map((k) => [k.area, k.indice])).toEqual([
      ['AI', 0],
      ['AI', 3],
      ['AI', 12],
    ]);
    expect(erro('VAR x : INT; END_VAR x := %IW0.1;')).toMatch(/não tem bit — use %IW0/);
    expect(erro('%QW0 := 5;')).toMatch(/não tem saída analógica/);
    expect(erro('VAR x : INT; END_VAR x := %MW0;')).toMatch(/%IW \(analógicas\)/);
    expect(erro('VAR x : INT; END_VAR x := %ID0;')).toMatch(/ou %IW para entrada analógica/);
  });

  it('lê AI0 e %IW1 como INT', () => {
    const { v } = rodar('VAR soma : DINT; a : INT; END_VAR a := AI0; soma := a + %IW1;', [100, 27648]);
    expect(v.a).toBe(100);
    expect(v.soma).toBe(27748);
  });

  it('variável AT %IW: lê o valor da entrada, aparece nas variáveis e nas E/S do programa', () => {
    const fonte = 'VAR balanca AT %IW0 : INT; nivel AT %IW1 : DINT; maior : BOOL; END_VAR maior := balanca > nivel;';
    const { p, v } = rodar(fonte, [13824, 100]);
    expect(v.balanca).toBe(13824);
    expect(v.nivel).toBe(100);
    expect(v.maior).toBe(true);
    expect(p.variaveis.find((x) => x.nome === 'balanca')).toEqual({ nome: 'balanca', tipo: 'INT', endereco: '%IW0' });
    expect(p.leituras?.find((x) => x.nome === 'balanca')).toEqual({ nome: 'balanca', tipo: 'INT' });
    expect(p.es).toEqual([
      { area: 'AI', indice: 0, nomes: ['balanca'], escrita: false },
      { area: 'AI', indice: 1, nomes: ['nivel'], escrita: false },
    ]);
  });

  it('E/S do programa: entradas digitais, analógicas e saídas, nessa ordem', () => {
    const p = compilar('VAR x : INT; END_VAR Q1 := I2; x := AI1 + %IW0 + AI1;');
    expect(p.es).toEqual([
      { area: 'I', indice: 2, nomes: ['I2'], escrita: false },
      { area: 'AI', indice: 0, nomes: ['%IW0'], escrita: false },
      { area: 'AI', indice: 1, nomes: ['AI1'], escrita: false },
      { area: 'Q', indice: 1, nomes: ['Q1'], escrita: true },
    ]);
  });

  it('AT %IW aceita INT, UINT, DINT e WORD; recusa BOOL, REAL e inteiro curto', () => {
    for (const t of ['INT', 'UINT', 'DINT', 'WORD']) expect(clp.compilarST(`VAR x AT %IW0 : ${t}; END_VAR`).ok, t).toBe(true);
    expect(erro('VAR x AT %IW0 : BOOL; END_VAR')).toMatch(/precisa ser INT/);
    expect(erro('VAR x AT %IW0 : REAL; END_VAR')).toMatch(/precisa ser INT/);
    expect(erro('VAR x AT %IW0 : SINT; END_VAR')).toMatch(/precisa ser INT/);
    expect(erro('VAR x AT %IW0 : TON; END_VAR')).toMatch(/AT em entrada analógica só vale para variável INT simples/);
    // As digitais continuam exigindo BOOL.
    expect(erro('VAR x AT %IX0.0 : INT; END_VAR')).toMatch(/precisa ser BOOL/);
  });

  it('entrada analógica só dá pra ler', () => {
    expect(erro('AI0 := 5;')).toMatch(/AI0 é uma entrada analógica: só dá pra ler/);
    expect(erro('%IW1 := 5;')).toMatch(/%IW1 é uma entrada analógica: só dá pra ler/);
    expect(erro('VAR b AT %IW0 : INT; END_VAR b := 1;')).toMatch(/'b' está ligada na entrada analógica %IW0: só dá pra ler/);
    expect(erro('VAR c : CTU; END_VAR c(CU := I0, PV := 5, CV => AI0);')).toMatch(/só dá pra ler/);
  });

  it('nomes AI0.. são reservados e AT pede o endereço %IW', () => {
    expect(erro('VAR AI0 : INT; END_VAR')).toMatch(/reservado para a entrada analógica AI0.*AT %IW0 : INT/);
    expect(erro('VAR x AT AI2 : INT; END_VAR')).toMatch(/use o endereço %IW2/);
    expect(erro('VAR %IW0 : INT; END_VAR')).toMatch(/nome AT %IW0 : INT/);
  });

  it('escala para kg em REAL (com conversão ou com literal real)', () => {
    const fonte = `VAR
  balanca AT %IW0 : INT;
  peso, peso2 : REAL;
  gramas : DINT;
  bruto : INT;
  volta : DINT;
END_VAR
peso := INT_TO_REAL(%IW0) * 20.0 / 27648.0;   (* célula de 0–20 kg *)
peso2 := balanca * 20.0 / 27648.0;            (* INT com REAL já vira REAL *)
gramas := REAL_TO_DINT(peso * 1000.0);
bruto := REAL_TO_INT(DINT_TO_REAL(gramas) / 1000.0 * 27648.0 / 20.0);
volta := INT_TO_DINT(balanca);`;
    const { v } = rodar(fonte, [13000]);
    expect(v.peso).toBeCloseTo((13000 * 20) / 27648, 5);
    expect(v.peso2).toBeCloseTo(v.peso as number, 9);
    expect(v.gramas).toBe(Math.round((13000 * 20000) / 27648));
    expect(v.bruto).toBe(13000);
    expect(v.volta).toBe(13000);
    // Só com inteiros a divisão corta as casas (9,40 kg vira 9).
    expect(rodar('VAR kg : REAL; END_VAR kg := %IW0 * 20 / 27648;', [13000]).v.kg).toBe(9);
  });

  it('compara com limite e liga saída', () => {
    const fonte = 'VAR peso : REAL; END_VAR peso := INT_TO_REAL(AI0) * 20.0 / 27648.0; Q0 := peso < 5.0; Q1 := AI0 >= 13824;';
    expect(rodar(fonte, [0]).m.saidas.slice(0, 2)).toEqual([true, false]);
    expect(rodar(fonte, [13824]).m.saidas.slice(0, 2)).toEqual([false, true]);
  });

  it('entrada analógica que o CLP não tem lê 0 (como a digital lê FALSE)', () => {
    const p = compilar('VAR x, y : INT; z AT %IW5 : INT; END_VAR x := AI5; y := AI0;');
    const m = clp.criarMemoria(8, 8, 2);
    m.analogicas = [100, 200];
    clp.executarCiclo(p, m, 10);
    expect(clp.lerVariaveis(p, m)).toMatchObject({ x: 0, y: 100, z: 0 });
    // Memória montada à mão, sem o campo: tudo lê 0.
    const velha: MemoriaCLP = { entradas: [], saidas: [], variaveis: {} };
    clp.executarCiclo(p, velha, 10);
    expect(velha.erro).toBeUndefined();
    expect(clp.lerVariaveis(p, velha)).toMatchObject({ x: 0, y: 0, z: 0 });
  });
});
