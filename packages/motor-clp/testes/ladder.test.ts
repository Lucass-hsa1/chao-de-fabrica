import { describe, expect, it } from 'vitest';
import { clp, fluxoDaLinha, ladderParaST, type Contato, type LinhaLadder, type ProgramaLadder, type SaidaLadder } from '../src/index.ts';

const c = (sinal: string | null, negado = false): Contato => ({ k: 'contato', id: `${negado ? '/' : ''}${sinal}`, sinal, negado });
const linha = (serie: LinhaLadder['serie'], saida: SaidaLadder, id = 'l'): LinhaLadder => ({ id, serie, saida });
const bobina = (sinal: string | null): SaidaLadder => ({ k: 'bobina', sinal });

const programa = (...linhas: LinhaLadder[]): ProgramaLadder => ({
  nome: 'Teste',
  sinais: [
    { nome: 'liga', endereco: '%IX0.0' },
    { nome: 'desliga', endereco: '%IX0.1' },
    { nome: 'motor', endereco: '%QX0.0' },
  ],
  linhas,
});

const selo = linha([{ k: 'paralelo', id: 'p', ramos: [[c('liga')], [c('motor')]] }, c('desliga', true)], bobina('motor'));

function gerar(p: ProgramaLadder) {
  const r = ladderParaST(p);
  if (!r.ok) throw new Error(r.erros[0].mensagem);
  return r;
}

describe('Ladder para Texto Estruturado', () => {
  it('selo: paralelo em série com contato NF', () => {
    const r = gerar(programa(selo));
    expect(r.fonte).toContain('motor := (liga OR motor) AND NOT desliga;');
    expect(r.fonte.split('\n')[r.linhasST[0] - 1]).toContain('motor :=');
  });

  it('o texto gerado compila e o selo segura o motor', () => {
    const p = clp.compilarST(gerar(programa(selo)).fonte);
    if (!p.ok) throw new Error(p.erros[0].mensagem);
    const m = clp.criarMemoria(8, 8);
    const ciclo = (liga: boolean, desliga: boolean) => {
      m.entradas[0] = liga;
      m.entradas[1] = desliga;
      clp.executarCiclo(p.programa, m, 10);
      return m.saidas[0];
    };
    expect([ciclo(false, false), ciclo(true, false), ciclo(false, false), ciclo(false, true), ciclo(false, false)]).toEqual([false, true, true, false, false]);
    expect(ciclo(true, true)).toBe(false);
  });

  it('set, reset, temporizador, contador e saída direta no barramento', () => {
    const { fonte } = gerar(
      programa(
        linha([c('liga')], { k: 'set', sinal: 'motor' }),
        linha([c('desliga')], { k: 'reset', sinal: 'motor' }),
        linha([c('motor')], { k: 'temporizador', bloco: 'TON', nome: 'tempo1', ptMs: 2500 }),
        linha([c('tempo1.Q')], { k: 'contador', nome: 'conta1', pv: 6, reset: 'desliga' }),
      ),
    );
    expect(fonte).toContain('tempo1 : TON;');
    expect(fonte).toContain('tempo1(IN := motor, PT := T#2s500ms);');
    expect(fonte).toContain('conta1(CU := tempo1.Q, R := desliga, PV := 6);');
    expect(clp.compilarST(fonte).ok).toBe(true);
    expect(gerar(programa(linha([], bobina('motor')))).fonte).toContain('motor := TRUE;');
  });

  it('aponta contato sem sinal, saída sem sinal e ramo vazio', () => {
    const r = ladderParaST(programa(linha([c(null)], bobina(null)), linha([{ k: 'paralelo', id: 'p', ramos: [[c('liga')], []] }], bobina('motor'))));
    expect(r.ok ? [] : r.erros.map((e) => [e.linha, e.contato])).toEqual([[0, 'null'], [0, undefined], [1, undefined]]);
  });

  it('contato com limite compara entrada analógica, e o fluxo concorda com o motor', () => {
    const l = linha([{ k: 'contato', id: 'a', sinal: 'peso', negado: true, limite: 19354 }], bobina('motor'));
    const { fonte } = gerar({ nome: 'T', sinais: [{ nome: 'peso', endereco: '%IW0', tipo: 'INT' }, { nome: 'motor', endereco: '%QX0.0' }], linhas: [l] });
    expect(fonte).toContain('peso AT %IW0 : INT;');
    expect(fonte).toContain('motor := (peso < 19354);');
    const p = clp.compilarST(fonte);
    if (!p.ok) throw new Error(p.erros[0].mensagem);
    const m = clp.criarMemoria(1, 1, 1);
    for (const peso of [0, 19353, 19354, 27648]) {
      m.analogicas![0] = peso;
      clp.executarCiclo(p.programa, m, 10);
      expect(m.saidas[0]).toBe(peso < 19354);
      expect(fluxoDaLinha(l, () => peso).saida).toBe(peso < 19354);
    }
  });

  it('detector de borda liga por um ciclo só', () => {
    const p = clp.compilarST(gerar(programa(linha([c('liga')], { k: 'borda', nome: 'borda1' }), linha([c('borda1.Q')], bobina('motor')))).fonte);
    if (!p.ok) throw new Error(p.erros[0].mensagem);
    const m = clp.criarMemoria(8, 8);
    m.entradas[0] = true;
    const visto = [0, 1, 2].map(() => (clp.executarCiclo(p.programa, m, 10), m.saidas[0]));
    expect(visto).toEqual([true, false, false]);
  });

  it('avisa bobina repetida', () => {
    const r = gerar(programa(linha([c('liga')], bobina('motor')), linha([c('desliga')], bobina('motor'))));
    expect(r.avisos).toHaveLength(1);
    expect(r.avisos[0].mensagem).toContain('linha 1 não tem efeito');
  });
});

describe('fluxo de energia', () => {
  const com = (v: Record<string, boolean>) => fluxoDaLinha(selo, (s) => v[s] ?? false);

  it('marca contato fechado e por onde a energia passa', () => {
    const f = com({ motor: true });
    expect(f.saida).toBe(true);
    expect([...f.energizados].sort()).toEqual(['/desliga', 'motor', 'p']);
    expect(com({}).fechados.has('/desliga')).toBe(true); // fechado, mas sem energia chegando
    expect(com({}).energizados.size).toBe(0);
  });

  it('a energia na saída bate com o que o motor calcula, para toda combinação', () => {
    const p = clp.compilarST(gerar(programa(selo)).fonte);
    if (!p.ok) throw new Error('não compilou');
    for (let b = 0; b < 8; b++) {
      const [liga, desliga, motor] = [1, 2, 4].map((x) => (b & x) !== 0);
      const m = clp.criarMemoria(2, 1);
      [m.entradas[0], m.entradas[1], m.saidas[0]] = [liga, desliga, motor];
      const esperado = com({ liga, desliga, motor }).saida;
      clp.executarCiclo(p.programa, m, 10);
      expect(m.saidas[0]).toBe(esperado);
    }
  });
});
