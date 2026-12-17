import { Text } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import { declaracoesNoTexto, diagnosticos } from '../src/editorST.ts';
import { clp } from 'motor-clp';
import { MODELOS_ST } from 'motor-clp';

describe('apoio do editor de ST', () => {
  it('acha as variáveis declaradas mesmo com o programa incompleto', () => {
    const fonte = `VAR
  a, b : INT;
  t1 : TON; (* x : BOOL; *)
  motor AT %QX0.0 : BOOL;
  v : ARRAY[0..3] OF REAL;
END_VAR
VAR CONSTANT
  LIMITE : INT := 5;
END_VAR
a := `;
    expect(declaracoesNoTexto(fonte)).toEqual([
      { nome: 'a', tipo: 'INT' },
      { nome: 'b', tipo: 'INT' },
      { nome: 't1', tipo: 'TON' },
      { nome: 'motor', tipo: 'BOOL' },
      { nome: 'v', tipo: 'ARRAY[0..3] OF REAL' },
      { nome: 'LIMITE', tipo: 'INT' },
    ]);
  });

  it('erros de compilação viram diagnósticos na posição certa', () => {
    const fonte = 'VAR x : INT; END_VAR\nx := y;';
    const doc = Text.of(fonte.split('\n'));
    const d = diagnosticos(doc, clp.compilarST(fonte), { entradas: 8, saidas: 8, ligacoes: {} });
    expect(d).toHaveLength(1);
    expect(d[0].severity).toBe('error');
    expect(fonte.slice(d[0].from, d[0].to)).toBe('y');
  });

  it('avisa E/S que não existe no CLP escolhido', () => {
    const fonte = 'VAR\n  lampada AT %QX1.2 : BOOL;\nEND_VAR\nQ9 := I12;\nlampada := TRUE;';
    const doc = Text.of(fonte.split('\n'));
    const d = diagnosticos(doc, clp.compilarST(fonte), { entradas: 8, saidas: 8, ligacoes: {} });
    const marcados = d.map((x) => fonte.slice(x.from, x.to)).sort();
    expect(marcados).toEqual(['I12', 'Q9', 'lampada', 'lampada'].sort());
    expect(d.every((x) => x.severity === 'warning')).toBe(true);
    expect(d.find((x) => fonte.slice(x.from, x.to) === 'I12')?.message).toBe('a entrada I12 não existe neste CLP (tem 8 entradas: I0 a I7)');
    // com 16 E/S está tudo certo
    expect(diagnosticos(doc, clp.compilarST(fonte), { entradas: 16, saidas: 16, ligacoes: {} })).toEqual([]);
  });

  it('modelos prontos não geram nenhum diagnóstico num CLP de 8 E/S', () => {
    for (const m of MODELOS_ST) {
      const doc = Text.of(m.codigo.split('\n'));
      expect(diagnosticos(doc, clp.compilarST(m.codigo), { entradas: 8, saidas: 8, ligacoes: {} }), m.id).toEqual([]);
    }
  });

  it('editor: avisa entrada analógica que não existe no CLP escolhido', () => {
    const fonte = 'VAR\n  carga AT %IW3 : INT;\n  x : INT;\nEND_VAR\nx := AI2 + carga;';
    const doc = Text.of(fonte.split('\n'));
    const r = clp.compilarST(fonte);
    const marcados = (analogicas?: number) =>
      diagnosticos(doc, r, { entradas: 8, saidas: 8, analogicas, ligacoes: {} }).map((d) => [fonte.slice(d.from, d.to), d.severity, d.message]);
    expect(marcados(4)).toEqual([]);
    const com2 = marcados(2);
    expect(com2.map((x) => x[0]).sort()).toEqual(['AI2', 'carga', 'carga']);
    expect(com2.every((x) => x[1] === 'warning')).toBe(true);
    expect(com2.find((x) => x[0] === 'AI2')?.[2]).toBe('a entrada analógica AI2 não existe neste CLP (tem 2 entradas analógicas: AI0 a AI1) — lê sempre 0');
    expect(marcados(undefined).find((x) => x[0] === 'AI2')?.[2]).toBe('este CLP não tem entradas analógicas: AI2 lê sempre 0');
  });
});
