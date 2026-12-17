import { linha, bobina } from 'fabrica';
import type { Contato } from 'motor-clp';
import { describe, expect, it } from 'vitest';
import { apagarContato, emParalelo, emSerie, mudarContato, nomeLivre, novaLinha } from '../src/ladder/editar.ts';

const novo = (id: string): Contato => ({ k: 'contato', id, sinal: id, negado: false });
const base = () => [linha([novo('a') as never], bobina('q'))];

describe('edição do Ladder', () => {
  it('paralelo embrulha o contato e aceita mais ramos', () => {
    let l = emParalelo(base(), 'a', novo('b'));
    expect(l[0].serie).toMatchObject([{ k: 'paralelo', ramos: [[{ id: 'a' }], [{ id: 'b' }]] }]);
    l = emParalelo(l, 'b', novo('c'));
    expect(l[0].serie).toMatchObject([{ ramos: [[{ id: 'a' }], [{ id: 'b' }], [{ id: 'c' }]] }]);
  });
  it('série entra no mesmo ramo', () => {
    const l = emSerie(emParalelo(base(), 'a', novo('b')), 'b', novo('c'));
    expect(l[0].serie).toMatchObject([{ ramos: [[{ id: 'a' }], [{ id: 'b' }, { id: 'c' }]] }]);
  });
  it('apagar o penúltimo ramo desfaz o paralelo', () => {
    const l = apagarContato(emParalelo(base(), 'a', novo('b')), 'b');
    expect(l[0].serie).toMatchObject([{ k: 'contato', id: 'a' }]);
    expect(apagarContato(l, 'a')[0].serie).toEqual([]);
  });
  it('não altera as linhas recebidas', () => {
    const l = base();
    const copia = structuredClone(l);
    mudarContato(l, 'a', { negado: true });
    emParalelo(l, 'a', novo('b'));
    expect(l).toEqual(copia);
  });
  it('nome livre de temporizador', () => {
    const l = novaLinha(base(), { k: 'temporizador', bloco: 'TON', nome: 'tempo1', ptMs: 1 });
    expect(nomeLivre(l, 'tempo')).toBe('tempo2');
  });
});
