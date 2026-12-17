import { describe, expect, it } from 'vitest';
import { clp, LIMITE_PASSOS, MODELOS_ST, type Rastro } from '../src/index.ts';

function preparar(fonte: string, rastro = true) {
  const r = clp.compilarST(fonte, { rastro });
  if (!r.ok) throw new Error(r.erros.map((e) => e.mensagem).join(' | '));
  const m = clp.criarMemoria(8, 8);
  const anotado: Rastro = { passos: [], cortado: false };
  return { m, anotado, ciclo: (dt = 10) => (clp.executarCiclo(r.programa, m, dt, anotado), anotado.passos) };
}

describe('rastro de execução', () => {
  it('atribuição: anota leituras com o trecho do fonte, antes e depois', () => {
    const fonte = 'VAR\n  boia AT %IX0.0 : BOOL;\n  valvula AT %QX0.0 : BOOL;\nEND_VAR\nvalvula := NOT boia;';
    const { ciclo } = preparar(fonte);
    const [p] = ciclo();
    expect(p).toMatchObject({ tipo: 'atribuicao', linha: 5, destino: 'valvula', antes: false, valor: true });
    expect(p.leituras).toHaveLength(1);
    expect(p.leituras[0]).toMatchObject({ nome: 'boia', valor: false });
    expect(fonte.slice(p.leituras[0].inicio, p.leituras[0].fim)).toBe('boia');
    expect(ciclo()[0].antes).toBe(true);
  });

  it('guarda o valor do sinal na hora do comando, não no fim do ciclo', () => {
    const { ciclo } = preparar('VAR a, b, c : BOOL; END_VAR a := TRUE; b := a; a := FALSE; c := a;');
    const passos = ciclo();
    expect(passos[1].leituras[0].valor).toBe(true);
    expect(passos[3].leituras[0].valor).toBe(false);
  });

  it('só aparece o ramo do IF que rodou', () => {
    const { m, ciclo } = preparar('VAR x : INT; END_VAR\nIF I0 THEN\n  x := 1;\nELSIF I1 THEN\n  x := 2;\nELSE\n  x := 3;\nEND_IF;');
    m.entradas[1] = true;
    expect(ciclo().map((p) => [p.tipo, p.linha, p.valor])).toEqual([
      ['condicao', 2, false],
      ['condicao', 4, true],
      ['atribuicao', 5, 2],
    ]);
  });

  it('bloco: anota as entradas lidas e o estado depois da chamada', () => {
    const { m, ciclo } = preparar('VAR t : TON; END_VAR\nt(IN := I0, PT := T#20ms, Q => Q0);');
    m.entradas[0] = true;
    ciclo();
    ciclo();
    const [p] = ciclo();
    expect(p).toMatchObject({ tipo: 'bloco', destino: 't', campos: { Q: true, ET: 20, PT: 20, IN: true } });
    expect(p.leituras.map((l) => l.nome)).toEqual(['I0']);
    expect(m.saidas[0]).toBe(true);
  });

  it('laço longo é cortado no rastro, mas roda inteiro', () => {
    const { m, anotado, ciclo } = preparar('VAR i : DINT; s : DINT; END_VAR FOR i := 1 TO 5000 DO s := s + 1; END_FOR;');
    expect(ciclo()).toHaveLength(LIMITE_PASSOS);
    expect(anotado.cortado).toBe(true);
    expect(m.variaveis.S).toBe(5000);
  });

  it('programa compilado sem rastro não anota nada', () => {
    expect(preparar('Q0 := I0;', false).ciclo()).toEqual([]);
  });

  it('índice fora do vetor continua virando erro de execução', () => {
    const { m, ciclo } = preparar('VAR a : ARRAY[0..2] OF INT; i : INT := 9; END_VAR\na[0] := a[i];');
    ciclo();
    expect(m.erro?.mensagem).toContain('índice 9 fora do vetor');
  });

  it.each(MODELOS_ST)('com e sem rastro o resultado é o mesmo: $nome', ({ codigo }) => {
    const a = preparar(codigo, true);
    const b = preparar(codigo, false);
    let semente = 7;
    for (let i = 0; i < 2000; i++) {
      semente = (semente * 1103515245 + 12345) % 2147483648;
      if (i % 25 === 0) for (let k = 0; k < 3; k++) a.m.entradas[k] = b.m.entradas[k] = ((semente >> (k + 8)) & 1) === 1;
      a.ciclo();
      b.ciclo();
      expect(a.m.saidas).toEqual(b.m.saidas);
    }
    const semId = ({ $programa: _, ...v }: Record<string, unknown>) => v;
    expect(semId(a.m.variaveis)).toEqual(semId(b.m.variaveis));
  });
});
