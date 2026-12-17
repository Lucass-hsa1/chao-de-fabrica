// Contrato público do motor: interpretador de Texto Estruturado (IEC 61131-3, subconjunto).

/**
 * Escala das entradas analógicas 0–10 V: 0 V = 0 e 10 V = 27648 (a escala padrão dos CLPs de mercado). No programa,
 * AI0 / %IW0 é um INT nessa faixa; quem roda o CLP converte a rede (0..1) em contagens antes de cada ciclo.
 */
export const ESCALA_ANALOGICA = 27648;

export interface ErroST {
  linha: number;
  coluna: number;
  mensagem: string;
  /** Opcional: trecho exato no fonte (offsets de caractere), para sublinhar no editor. */
  inicio?: number;
  fim?: number;
}

/** Programa compilado (árvore pronta para executar). Opaco para quem usa. */
export interface ProgramaST {
  /** Variáveis declaradas. `tipo` é BOOL/INT/REAL/TIME..., o nome do bloco (TON, CTU...) ou ARRAY[a..b] OF T. */
  readonly variaveis: { nome: string; tipo: string; endereco?: string; constante?: boolean }[];
  /** Opcional: o que `lerVariaveis` devolve, com o tipo de cada chave (t1.ET é TIME, c1.CV é INT...). */
  readonly leituras?: { nome: string; tipo: string }[];
  /**
   * Opcional: entradas/saídas usadas pelo programa e com que nome (variável AT, I0, %IX0.0, AI0, %IW0...).
   * Área: I = entrada digital, Q = saída digital, AI = entrada analógica.
   */
  readonly es?: { area: 'I' | 'Q' | 'AI'; indice: number; nomes: string[]; escrita: boolean }[];
  /** Opcional: avisos que não impedem rodar (ex.: bloco lido mas nunca chamado). */
  readonly avisos?: ErroST[];
}

export type ResultadoST = { ok: true; programa: ProgramaST } | { ok: false; erros: ErroST[] };

export interface MemoriaCLP {
  /** I0..In (entradas digitais). */
  entradas: boolean[];
  /** Q0..Qn (saídas digitais). Escritas pelo programa. */
  saidas: boolean[];
  /**
   * AI0..AIn (entradas analógicas 0–10 V) em contagens INT 0..ESCALA_ANALOGICA (27648 = 10 V). Quem roda o CLP
   * escreve aqui antes de cada ciclo. `criarMemoria` sempre cria; opcional só para memórias montadas à mão
   * (sem ele, toda entrada analógica lê 0).
   */
  analogicas?: number[];
  /** Variáveis declaradas e estado interno dos blocos (TON, CTU...). */
  variaveis: Record<string, unknown>;
  /**
   * Opcional: erro de execução (laço sem fim, divisão por zero, índice fora do vetor). Quando presente o CLP está
   * em STOP: as saídas foram desligadas e `executarCiclo` não faz mais nada até um programa recompilado.
   */
  erro?: ErroST;
}

/** Um sinal lido durante a execução, com o trecho do fonte onde ele aparece. */
export interface LeituraRastro {
  nome: string;
  valor: number | boolean;
  inicio: number;
  fim: number;
}

/** Um comando executado dentro do ciclo, na ordem em que o CLP passou por ele. */
export interface PassoRastro {
  tipo: 'atribuicao' | 'condicao' | 'bloco' | 'controle';
  linha: number;
  inicio: number;
  fim: number;
  /** Valor de cada sinal no momento em que o comando rodou (não no fim do ciclo). */
  leituras: LeituraRastro[];
  /** Variável escrita, ou nome da instância do bloco. */
  destino?: string;
  antes?: number | boolean;
  /** Valor gravado, ou resultado da condição. */
  valor?: number | boolean;
  /** Estado do bloco depois da chamada (Q, ET, CV...). */
  campos?: Record<string, number | boolean>;
}

/** Preenchido por `executarCiclo` quando o programa foi compilado com `{ rastro: true }`. */
export interface Rastro {
  passos: PassoRastro[];
  /** Passou de LIMITE_PASSOS comandos num ciclo: o resto rodou, mas não foi anotado. */
  cortado: boolean;
}

export interface OpcoesCompilacao {
  /** Gera o programa instrumentado. Sem isso, o código do rastro nem é gerado e o ciclo não paga nada por ele. */
  rastro?: boolean;
}

export interface CLPApi {
  compilarST(fonte: string, opcoes?: OpcoesCompilacao): ResultadoST;
  /** `analogicas` = quantidade de entradas analógicas (padrão 0). */
  criarMemoria(entradas: number, saidas: number, analogicas?: number): MemoriaCLP;
  /**
   * Executa um ciclo de varredura. `dtMs` = tempo desde o ciclo anterior (alimenta os temporizadores).
   * Nunca lança: erro de execução vai para `memoria.erro`.
   */
  executarCiclo(programa: ProgramaST, memoria: MemoriaCLP, dtMs: number, rastro?: Rastro): void;
  /** Variáveis legíveis para a tela (BOOL/INT/REAL/TIME, .Q/.ET dos blocos e variáveis AT com o valor da E/S). */
  lerVariaveis(programa: ProgramaST, memoria: MemoriaCLP): Record<string, number | boolean>;
}
