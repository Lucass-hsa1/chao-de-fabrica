// Estado do jogo. A tela lê sinais; o laço de animação chama `quadro` e empurra os ciclos para o histórico.
import { computed, signal } from '@preact/signals';
import { Bancada, FASES, PERIODO_MS, programaDaFase, type Ciclo } from 'fabrica';
import { clp, ladderParaST, type LinhaLadder, type PassoRastro } from 'motor-clp';

/** 15 segundos de ciclos para voltar no tempo. */
export const HISTORICO = 1500;
/** Câmera lenta: quanto dura cada etapa do ciclo na tela. */
const LENTO_MS = 700;

export type Modo = 'editando' | 'rodando' | 'pausado' | 'fim';

export interface Problema {
  mensagem: string;
  /** Linha do Ladder (0 = primeira), ou do texto (1 = primeira). */
  linha?: number;
  contato?: string;
}

interface Salvo {
  passou: string[];
  ladder: Record<string, LinhaLadder[]>;
  texto: Record<string, string>;
  dias: number;
}

const CHAVE = 'chao-de-fabrica:1';
const salvo: Salvo = { passou: [], ladder: {}, texto: {}, dias: 127 };
try {
  Object.assign(salvo, JSON.parse(localStorage.getItem(CHAVE) ?? '{}'));
} catch {
  // Sem armazenamento (aba anônima, bloqueio): o jogo funciona, só não lembra.
}
const guardar = () => {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(salvo));
  } catch {
    // idem
  }
};

const primeiraAberta = Math.min(FASES.length - 1, FASES.findIndex((f) => !salvo.passou.includes(f.id)) >>> 0);

export const indiceFase = signal(primeiraAberta);
export const fase = computed(() => FASES[indiceFase.value]);
export const passou = signal<string[]>(salvo.passou);
export const dias = signal(salvo.dias);

export const linguagem = signal<'ladder' | 'texto'>('ladder');
export const linhas = signal<LinhaLadder[]>(salvo.ladder[fase.value.id] ?? fase.value.inicial);
export const texto = signal(salvo.texto[fase.value.id] ?? '');
/** Contato ("c:id") ou saída ("s:id da linha") aberto na régua. */
export const selecao = signal<string | null>(null);
export const problemas = signal<Problema[]>([]);
export const avisos = signal<Problema[]>([]);
export const dica = signal(0);

export const modo = signal<Modo>('editando');
export const velocidade = signal(1);
export const porDentro = signal(false);
export const lento = signal(false);

/** Programa que está no controlador agora. */
export const carregado = signal<{ fonte: string; linhasST: number[] | null } | null>(null);
export const custo = signal<{ us: number; comRastro: number; ciclos: number } | null>(null);

/** Sobe a cada atualização da tela: quem mostra dado ao vivo depende dele. */
export const pulso = signal(0);
/** Ciclo em exame (número). null = o mais recente. */
export const cursor = signal<number | null>(null);
/** Etapa dentro do ciclo: 0 lê, 1..k comandos, k+1 escreve. null = ciclo completo. */
export const etapa = signal<number | null>(null);

export let historico: Ciclo[] = [];
let bancada: Bancada | null = null;
let acumulado = 0;
let relogioLento = 0;
/** Instante da falha, para a água continuar caindo na cena depois que os ciclos param. */
export let fimEm = 0;
/** O ciclo em que a fase terminou. */
export const cicloFinal = signal<Ciclo | null>(null);
/** O controlador está em RUN. Fase vencida segue produzindo. */
export const emRun = computed(() => modo.value === 'rodando' || modo.value === 'pausado' || (modo.value === 'fim' && cicloFinal.value?.situacao.tipo === 'passou'));

export const ultimo = (): Ciclo | undefined => historico[historico.length - 1];

export function cicloNumero(n: number): Ciclo | undefined {
  return historico.length ? historico[n - historico[0].n] : undefined;
}

export const visto = (): Ciclo | undefined => (cursor.value === null ? ultimo() : cicloNumero(cursor.value));

/** O ciclo cujas saídas já valem no mundo, levando em conta a etapa em exame. */
export function cicloDaCena(): Ciclo | undefined {
  const c = visto();
  if (c && etapa.value !== null && etapa.value <= c.passos.length) return cicloNumero(c.n - 1);
  return c;
}

/** Passos já executados no ciclo em exame. */
export function passosVistos(c: Ciclo): PassoRastro[] {
  return etapa.value === null ? c.passos : c.passos.slice(0, etapa.value);
}

// ------------------------------------------------------------------ programa

function editado() {
  if (modo.value !== 'editando') parar();
  problemas.value = [];
  avisos.value = [];
}

export function editarLadder(novas: LinhaLadder[]) {
  linhas.value = novas;
  salvo.ladder[fase.value.id] = novas;
  guardar();
  editado();
}

export function editarTexto(novo: string) {
  texto.value = novo;
  salvo.texto[fase.value.id] = novo;
  guardar();
  editado();
}

function gerarTexto(): string {
  const r = ladderParaST(programaDaFase(fase.value, linhas.value));
  if (r.ok) return r.fonte;
  // Ladder incompleto: entrega pelo menos as declarações.
  const vazio = ladderParaST(programaDaFase(fase.value, []));
  return vazio.ok ? vazio.fonte.replace('END_VAR\n\n', 'END_VAR\n\n(* escreva aqui *)\n') : '';
}

export function trocarLinguagem(l: 'ladder' | 'texto') {
  if (l === linguagem.value) return;
  if (l === 'texto' && !texto.value) texto.value = gerarTexto();
  parar();
  problemas.value = [];
  selecao.value = null;
  linguagem.value = l;
}

/** Joga fora o texto escrito e traz de novo o que o Ladder gera. */
export function textoDoLadder() {
  editarTexto(gerarTexto());
}

export function irParaFase(i: number) {
  parar();
  indiceFase.value = i;
  const f = FASES[i];
  linhas.value = salvo.ladder[f.id] ?? f.inicial;
  texto.value = salvo.texto[f.id] ?? '';
  linguagem.value = 'ladder';
  selecao.value = null;
  problemas.value = [];
  avisos.value = [];
  dica.value = 0;
}

export function recomecar() {
  dica.value = 0;
  selecao.value = null;
  if (linguagem.value === 'ladder') editarLadder(fase.value.inicial);
  else textoDoLadder();
}

// ------------------------------------------------------------------ execução

export function rodar() {
  if (modo.value === 'pausado') return continuar();
  selecao.value = null;
  let fonte = texto.value;
  let linhasST: number[] | null = null;
  avisos.value = [];
  if (linguagem.value === 'ladder') {
    const r = ladderParaST(programaDaFase(fase.value, linhas.value));
    if (!r.ok) {
      problemas.value = r.erros;
      return;
    }
    ({ fonte, linhasST } = r);
    avisos.value = r.avisos;
  }
  const r = clp.compilarST(fonte, { rastro: true });
  if (!r.ok) {
    problemas.value = r.erros.map((e) => ({ mensagem: linguagem.value === 'texto' ? `linha ${e.linha}: ${e.mensagem}` : e.mensagem, linha: e.linha }));
    return;
  }
  problemas.value = [];
  historico = [];
  acumulado = 0;
  cursor.value = null;
  etapa.value = lento.value ? 0 : null;
  bancada = new Bancada(fase.value, r.programa);
  carregado.value = { fonte, linhasST };
  custo.value = null;
  modo.value = 'rodando';
  setTimeout(medirCusto, 400);
}

export function parar() {
  modo.value = 'editando';
  historico = [];
  bancada = null;
  cursor.value = null;
  etapa.value = null;
  pulso.value++;
}

export function pausar() {
  if (modo.value === 'rodando') modo.value = 'pausado';
}

/** Volta para o presente e segue. */
export function continuar() {
  cursor.value = null;
  etapa.value = lento.value ? (etapa.value ?? 0) : null;
  acumulado = 0;
  if (modo.value === 'pausado') modo.value = 'rodando';
}

function registrar(c: Ciclo) {
  historico.push(c);
  if (historico.length > HISTORICO) historico.shift();
  if (c.erro) problemas.value = [{ mensagem: `o controlador parou: ${c.erro}` }];
  if (c.situacao.tipo === 'rodando' || modo.peek() === 'fim') return;
  cicloFinal.value = c;
  modo.value = 'fim';
  etapa.value = null;
  fimEm = performance.now();
  if (c.situacao.tipo === 'passou') {
    salvo.dias++;
    if (!salvo.passou.includes(fase.value.id)) salvo.passou = [...salvo.passou, fase.value.id];
    passou.value = salvo.passou;
  } else salvo.dias = 0;
  dias.value = salvo.dias;
  guardar();
}

export function quadro(dtMs: number) {
  const vencida = modo.value === 'fim' && emRun.value && cursor.value === null;
  if ((modo.value !== 'rodando' && !vencida) || !bancada) return;
  if (lento.value && !vencida) {
    relogioLento += dtMs;
    if (relogioLento < LENTO_MS) return;
    relogioLento = 0;
    proximaEtapa();
    return;
  }
  // Aba em segundo plano volta com um dt enorme: não tenta recuperar.
  acumulado += Math.min(dtMs, 100) * velocidade.value;
  while (acumulado >= PERIODO_MS && (modo.peek() === 'rodando' || vencida)) {
    acumulado -= PERIODO_MS;
    registrar(bancada.ciclo());
  }
}

export function ligarLento(v: boolean) {
  lento.value = v;
  relogioLento = 0;
  if (modo.value === 'pausado' || modo.value === 'rodando') {
    cursor.value = null;
    etapa.value = v ? 0 : null;
    modo.value = 'rodando';
  }
}

/** Avança uma linha do programa. No fim do ciclo, passa para o seguinte. */
export function proximaEtapa() {
  const c = visto();
  if (c && etapa.value !== null && etapa.value <= c.passos.length) {
    etapa.value++;
    pulso.value++;
    return;
  }
  if (c && cursor.value !== null && cicloNumero(cursor.value + 1)) cursor.value++;
  else if (bancada && modo.value !== 'fim') {
    cursor.value = null;
    registrar(bancada.ciclo());
  } else return;
  if (modo.peek() !== 'fim') etapa.value = 0;
  pulso.value++;
}

/** Anda `d` ciclos para trás ou para a frente, pausando. */
export function moverCiclo(d: number) {
  pausar();
  etapa.value = null;
  const c = visto();
  if (!c) return;
  const alvo = c.n + d;
  if (cicloNumero(alvo)) cursor.value = alvo;
  else if (d > 0 && bancada && modo.value === 'pausado') {
    cursor.value = null;
    registrar(bancada.ciclo());
  }
  pulso.value++;
}

export function verCiclo(n: number) {
  if (!historico.length) return;
  pausar();
  etapa.value = null;
  cursor.value = Math.max(historico[0].n, Math.min(ultimo()!.n, Math.round(n)));
  pulso.value++;
}

/** Cronometra o programa carregado neste aparelho, sem mexer no jogo. */
export function medirCusto() {
  const p = carregado.value;
  const c = ultimo();
  if (!p || !c) return;
  const medir = (rastro: boolean) => {
    const r = clp.compilarST(p.fonte, { rastro });
    if (!r.ok) return { us: 0, ciclos: 0 };
    const m = clp.criarMemoria(8, 8);
    c.entradas.forEach((v, i) => (m.entradas[i] = v));
    const anotado = rastro ? { passos: [], cortado: false } : undefined;
    for (let i = 0; i < 20000; i++) clp.executarCiclo(r.programa, m, PERIODO_MS, anotado); // aquece
    let ciclos = 0;
    const inicio = performance.now();
    let fim = inicio;
    while (fim - inicio < 8) {
      for (let i = 0; i < 1000; i++) clp.executarCiclo(r.programa, m, PERIODO_MS, anotado);
      ciclos += 1000;
      fim = performance.now();
    }
    return { us: ((fim - inicio) * 1000) / ciclos, ciclos };
  };
  const puro = medir(false);
  custo.value = { us: puro.us, ciclos: puro.ciclos, comRastro: medir(true).us };
}
