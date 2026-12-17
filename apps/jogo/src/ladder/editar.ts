// Edição do Ladder como funções puras: recebem as linhas e devolvem linhas novas.
import type { Contato, ElementoLadder, LinhaLadder, SaidaLadder } from 'motor-clp';

let n = 0;
export const novoId = () => `c${Date.now().toString(36)}${(n++).toString(36)}`;
export const novoContato = (): Contato => ({ k: 'contato', id: novoId(), sinal: null, negado: false });

/** Aplica `f` em cada contato da linha; f devolve o que fica no lugar dele (vazio = apagar). */
function trocar(serie: ElementoLadder[], id: string, f: (c: Contato) => Contato[]): ElementoLadder[] {
  return serie.flatMap((e): ElementoLadder[] => {
    if (e.k === 'contato') return e.id === id ? f(e) : [e];
    const ramos = e.ramos.map((r) => r.flatMap((c) => (c.id === id ? f(c) : [c]))).filter((r) => r.length);
    if (!ramos.length) return [];
    return ramos.length === 1 ? ramos[0] : [{ ...e, ramos }]; // um ramo só não é paralelo
  });
}

const naSerie = (linhas: LinhaLadder[], f: (s: ElementoLadder[]) => ElementoLadder[]) => linhas.map((l) => ({ ...l, serie: f(l.serie) }));

export const mudarContato = (linhas: LinhaLadder[], id: string, muda: Partial<Pick<Contato, 'sinal' | 'negado' | 'limite'>>) =>
  naSerie(linhas, (s) => trocar(s, id, (c) => [{ ...c, ...muda }]));

export const apagarContato = (linhas: LinhaLadder[], id: string) => naSerie(linhas, (s) => trocar(s, id, () => []));

/** Contato novo logo depois deste, no mesmo ramo. */
export const emSerie = (linhas: LinhaLadder[], id: string, novo: Contato) => naSerie(linhas, (s) => trocar(s, id, (c) => [c, novo]));

/** Contato novo num ramo em paralelo com este. */
export function emParalelo(linhas: LinhaLadder[], id: string, novo: Contato): LinhaLadder[] {
  return naSerie(linhas, (s) =>
    s.map((e): ElementoLadder => {
      if (e.k === 'contato') return e.id === id ? { k: 'paralelo', id: novoId(), ramos: [[e], [novo]] } : e;
      return e.ramos.some((r) => r.some((c) => c.id === id)) ? { ...e, ramos: [...e.ramos, [novo]] } : e;
    }),
  );
}

/** Contato novo no fim da linha. */
export const noFim = (linhas: LinhaLadder[], linha: string, novo: Contato) => linhas.map((l) => (l.id === linha ? { ...l, serie: [...l.serie, novo] } : l));

export const mudarSaida = (linhas: LinhaLadder[], linha: string, saida: SaidaLadder) => linhas.map((l) => (l.id === linha ? { ...l, saida } : l));

export const apagarLinha = (linhas: LinhaLadder[], linha: string) => linhas.filter((l) => l.id !== linha);

export const novaLinha = (linhas: LinhaLadder[], saida: SaidaLadder): LinhaLadder[] => [...linhas, { id: novoId(), serie: [novoContato()], saida }];

/** tempo1, tempo2... o primeiro que ainda não existe. */
export function nomeLivre(linhas: LinhaLadder[], base: string): string {
  const usados = new Set(linhas.map((l) => ('nome' in l.saida ? l.saida.nome : '')));
  let i = 1;
  while (usados.has(`${base}${i}`)) i++;
  return `${base}${i}`;
}

export function acharContato(linhas: LinhaLadder[], id: string): Contato | null {
  for (const l of linhas) for (const e of l.serie) for (const c of e.k === 'contato' ? [e] : e.ramos.flat()) if (c.id === id) return c;
  return null;
}
