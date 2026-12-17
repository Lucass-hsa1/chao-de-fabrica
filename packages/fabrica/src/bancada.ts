// A bancada liga o controlador ao mundo: lê os sensores, roda um ciclo do programa, escreve as saídas e deixa a
// física andar 10 ms. É a mesma para o jogo, para o "Por dentro" e para os testes.

import { clp, ladderParaST, type LinhaLadder, type MemoriaCLP, type PassoRastro, type ProgramaLadder, type ProgramaST, type Rastro } from 'motor-clp';
import { PERIODO_MS, type Fase, type Situacao } from './tipos.ts';

/** Tudo o que aconteceu num ciclo. Não é alterado depois de criado: dá para guardar e voltar no tempo. */
export interface Ciclo {
  /** Número do ciclo, a partir de 1. */
  n: number;
  /** Na ordem de `fase.entradas`. Analógica vem em contagens (0..27648). */
  entradas: (boolean | number)[];
  passos: PassoRastro[];
  saidas: boolean[];
  /** O mundo depois que as saídas deste ciclo agiram. */
  mundo: any;
  situacao: Situacao;
  erro?: string;
}

export function programaDaFase(fase: Fase, linhas: LinhaLadder[]): ProgramaLadder {
  return { nome: `Fase${fase.numero}`, sinais: [...fase.entradas, ...fase.saidas].map(({ nome, endereco, escala }) => ({ nome, endereco, ...(escala ? { tipo: 'INT' as const } : {}) })), linhas };
}

/** Copia os sensores para a memória: digitais em %IX, analógicas em %IW, cada tipo na sua ordem. */
export function lerEntradas(m: MemoriaCLP, entradas: (boolean | number)[]) {
  let digital = 0;
  let analogica = 0;
  for (const v of entradas) {
    if (typeof v === 'number') m.analogicas![analogica++] = v;
    else m.entradas[digital++] = v;
  }
}

export class Bancada {
  readonly memoria: MemoriaCLP;
  private mundo: any;
  private n = 0;
  private rastro: Rastro = { passos: [], cortado: false };

  constructor(
    readonly fase: Fase,
    readonly programa: ProgramaST,
  ) {
    this.memoria = clp.criarMemoria(8, 8, 4);
    this.mundo = fase.criar();
  }

  ciclo(): Ciclo {
    const { fase, memoria: m } = this;
    const entradas = fase.sentir(this.mundo);
    lerEntradas(m, entradas); // 1. lê as entradas
    clp.executarCiclo(this.programa, m, PERIODO_MS, this.rastro); // 2. executa
    const saidas = m.saidas.slice(0, fase.saidas.length); // 3. escreve as saídas
    this.mundo = structuredClone(this.mundo);
    fase.andar(this.mundo, saidas, PERIODO_MS / 1000);
    return { n: ++this.n, entradas, passos: this.rastro.passos, saidas, mundo: this.mundo, situacao: fase.julgar(this.mundo), erro: m.erro?.mensagem };
  }
}

/** Roda uma fase sem tela até ela terminar (ou até o limite). */
export function simular(fase: Fase, programa: LinhaLadder[] | string, limiteSegundos = 60): Ciclo {
  let fonte = programa as string;
  if (typeof programa !== 'string') {
    const r = ladderParaST(programaDaFase(fase, programa));
    if (!r.ok) throw new Error(r.erros[0].mensagem);
    fonte = r.fonte;
  }
  const r = clp.compilarST(fonte);
  if (!r.ok) throw new Error(r.erros[0].mensagem);
  const b = new Bancada(fase, r.programa);
  let c = b.ciclo();
  while (c.situacao.tipo === 'rodando' && c.n * PERIODO_MS < limiteSegundos * 1000) c = b.ciclo();
  return c;
}
