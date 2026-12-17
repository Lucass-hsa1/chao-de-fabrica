// CodeMirror para Texto Estruturado: destaque (StreamLanguage), autocompletar de palavras-chave, blocos,
// funções, variáveis declaradas e E/S, e marcação de erros ao vivo com o próprio compilador do CLP.

import { snippetCompletion, type Completion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete';
import { indentWithTab } from '@codemirror/commands';
import { HighlightStyle, StreamLanguage, indentUnit, syntaxHighlighting, type StringStream } from '@codemirror/language';
import { linter, lintGutter, type Diagnostic } from '@codemirror/lint';
import { Annotation, Compartment, EditorState, Prec, StateEffect, type Extension, type Text } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { tags as t } from '@lezer/highlight';
import { basicSetup } from 'codemirror';
import { clp, ESCALA_ANALOGICA, type ErroST, type ResultadoST } from 'motor-clp';
import { BLOCOS, buscarFuncao, funcoesParaCompletar, PALAVRAS_CHAVE, TIPOS_ELEMENTARES } from 'motor-clp/linguagem';

// ---------------------------------------------------------------- destaque

interface EstadoST {
  comentario: '' | '(*' | '/*';
  nivel: number;
}

const ABREM = new Set(['IF', 'CASE', 'FOR', 'WHILE', 'REPEAT', 'VAR', 'VAR_INPUT', 'VAR_OUTPUT', 'VAR_IN_OUT', 'VAR_GLOBAL', 'VAR_TEMP', 'VAR_EXTERNAL']);
const OPERADORES_PALAVRA = new Set(['AND', 'OR', 'XOR', 'NOT', 'MOD']);
const TIPOS = new Set<string>([...TIPOS_ELEMENTARES, 'LTIME', 'ARRAY', 'STRING']);

function lerComentario(stream: StringStream, estado: EstadoST): string {
  const fim = estado.comentario === '(*' ? '*)' : '*/';
  const i = stream.string.indexOf(fim, stream.pos);
  if (i < 0) stream.skipToEnd();
  else {
    stream.pos = i + 2;
    estado.comentario = '';
  }
  return 'comment';
}

const linguagemST = StreamLanguage.define<EstadoST>({
  name: 'st',
  startState: () => ({ comentario: '', nivel: 0 }),
  copyState: (e) => ({ ...e }),
  token(stream, estado) {
    if (estado.comentario) return lerComentario(stream, estado);
    if (stream.eatSpace()) return null;
    if (stream.match('(*')) {
      estado.comentario = '(*';
      return lerComentario(stream, estado);
    }
    if (stream.match('/*')) {
      estado.comentario = '/*';
      return lerComentario(stream, estado);
    }
    if (stream.match('//')) {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match(/^\{[^}]*\}?/)) return 'meta';
    if (stream.match(/^%[A-Za-z][A-Za-z]?\d+(\.\d+)?/)) return 'variableName.special';
    if (stream.match(/^(T|TIME|LT|LTIME)#[-+]?[\w.]+/i)) return 'number';
    if (stream.match(/^[A-Za-z]+#[-+]?[\w.#]+/)) return 'number';
    if (stream.match(/^\d[\d_]*(#[0-9A-Fa-f_]+)?(\.\d[\d_]*)?([eE][+-]?\d+)?/)) return 'number';
    const id = stream.match(/^[A-Za-z_]\w*/) as RegExpMatchArray | null;
    if (id) {
      const p = id[0].toUpperCase();
      if (/^[IQ]\d+$/.test(p)) {
        stream.match(/^\.\d+/);
        return 'variableName.special';
      }
      if (/^AI\d+$/.test(p)) return 'variableName.special';
      if (p === 'TRUE' || p === 'FALSE') return 'bool';
      if (OPERADORES_PALAVRA.has(p)) return 'operatorKeyword';
      if (PALAVRAS_CHAVE.has(p)) {
        if (ABREM.has(p)) estado.nivel++;
        else if (p.startsWith('END_') && p !== 'END_PROGRAM') estado.nivel = Math.max(0, estado.nivel - 1);
        return 'keyword';
      }
      if (TIPOS.has(p)) return 'typeName';
      if (BLOCOS[p]) return 'className';
      if (stream.match(/^\s*\(/, false) && buscarFuncao(p)) return 'variableName.function';
      return 'variableName';
    }
    if (stream.match(/^(:=|=>|<=|>=|<>|\*\*|\.\.|[+\-*/=<>&])/)) return 'operator';
    if (stream.match(/^[()[\],;:.]/)) return 'punctuation';
    stream.next();
    return null;
  },
  indent(estado, textoDepois, contexto) {
    const fecha = /^\s*(END_\w+|ELSE|ELSIF|UNTIL)\b/i.test(textoDepois) ? 1 : 0;
    return Math.max(0, estado.nivel - fecha) * contexto.unit;
  },
  languageData: {
    commentTokens: { line: '//', block: { open: '(*', close: '*)' } },
    indentOnInput: /^\s*(END_\w+|ELSE|ELSIF|UNTIL)$/i,
    closeBrackets: { brackets: ['(', '['] },
  },
});

const cores = HighlightStyle.define([
  { tag: [t.keyword, t.operatorKeyword], color: 'var(--st-palavra, #c4a7f2)' },
  { tag: [t.typeName, t.className], color: 'var(--st-tipo, #7ec4ff)' },
  { tag: [t.number, t.bool], color: 'var(--st-numero, #f2b84b)' },
  { tag: t.comment, color: 'var(--st-comentario, #6f7883)', fontStyle: 'italic' },
  { tag: t.function(t.variableName), color: 'var(--st-funcao, #e6e9ec)', fontWeight: '600' },
  { tag: t.special(t.variableName), color: 'var(--st-endereco, #8fd6b4)' },
  { tag: t.meta, color: 'var(--st-comentario, #6f7883)' },
  { tag: [t.operator, t.punctuation], color: 'var(--st-sinal, #a3abb5)' },
]);

const tema = EditorView.theme(
  {
    '&': { height: '100%', backgroundColor: 'var(--campo)', color: 'var(--texto)', fontSize: 'var(--st-tamanho, 12.5px)' },
    '&.cm-focused': { outline: 'none' },
    '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6' },
    '.cm-content': { caretColor: 'var(--destaque)', padding: '6px 0' },
    '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--destaque)', borderLeftWidth: '2px' },
    '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection': {
      backgroundColor: 'rgba(61, 220, 132, 0.16)',
    },
    '.cm-gutters': { backgroundColor: 'var(--campo)', color: 'var(--texto-3)', border: 'none', borderRight: '1px solid var(--linha)' },
    '.cm-lineNumbers .cm-gutterElement': { padding: '0 8px 0 10px', minWidth: '34px' },
    '.cm-activeLine': { backgroundColor: 'rgba(255, 255, 255, 0.028)' },
    '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--texto-2)' },
    '.cm-foldPlaceholder': { backgroundColor: 'var(--painel-2)', border: '1px solid var(--linha-forte)', color: 'var(--texto-2)' },
    '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': { backgroundColor: 'rgba(61, 220, 132, 0.14)', outline: '1px solid rgba(61, 220, 132, 0.35)' },
    '.cm-nonmatchingBracket': { backgroundColor: 'rgba(255, 107, 95, 0.18)' },
    '.cm-selectionMatch': { backgroundColor: 'rgba(95, 179, 255, 0.12)' },
    '.cm-searchMatch': { backgroundColor: 'rgba(242, 184, 75, 0.2)', outline: '1px solid rgba(242, 184, 75, 0.45)' },
    '.cm-panels': { backgroundColor: 'var(--painel)', color: 'var(--texto)', borderColor: 'var(--linha)' },
    '.cm-panel input, .cm-panel button, .cm-textfield': {
      background: 'var(--campo)',
      color: 'var(--texto)',
      border: '1px solid var(--linha)',
      borderRadius: '4px',
      font: 'inherit',
      fontSize: '12px',
    },
    '.cm-button': { backgroundImage: 'none', background: 'var(--painel-2)', border: '1px solid var(--linha-forte)', color: 'var(--texto)' },
    '.cm-tooltip': { backgroundColor: 'var(--painel-2)', border: '1px solid var(--linha-forte)', borderRadius: '6px', color: 'var(--texto)', boxShadow: 'var(--sombra)' },
    '.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--mono)', fontSize: '12px', maxHeight: '16em' },
    '.cm-tooltip-autocomplete > ul > li': { padding: '2px 8px !important' },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--destaque-fundo)', color: 'var(--texto)' },
    '.cm-completionDetail': { color: 'var(--texto-3)', fontStyle: 'normal', marginLeft: '8px' },
    '.cm-completionInfo': { padding: '6px 9px', fontFamily: 'var(--fonte)', fontSize: '12px', maxWidth: '320px' },
    '.cm-completionMatchedText': { textDecoration: 'none', color: 'var(--destaque)' },
    '.cm-completionIcon': { opacity: '0.55' },
    '.cm-diagnostic': { padding: '4px 8px', fontFamily: 'var(--fonte)', fontSize: '12px', whiteSpace: 'pre-wrap' },
    '.cm-diagnostic-error': { borderLeft: '3px solid var(--perigo)' },
    '.cm-diagnostic-warning': { borderLeft: '3px solid var(--aviso)' },
    '.cm-diagnostic-info': { borderLeft: '3px solid var(--info)' },
    '.cm-lintRange-error': { backgroundImage: 'none', textDecoration: 'underline wavy var(--perigo)', textUnderlineOffset: '3px' },
    '.cm-lintRange-warning': { backgroundImage: 'none', textDecoration: 'underline wavy var(--aviso)', textUnderlineOffset: '3px' },
    '.cm-lint-marker': { width: '0.9em', height: '0.9em' },
    '.cm-tooltip-lint': { maxWidth: '520px' },
    '.cm-linha-erro-execucao': { backgroundColor: 'rgba(255, 107, 95, 0.12)' },
  },
  { dark: true },
);

// ---------------------------------------------------------------- autocompletar

/** Informação de E/S para o autocompletar e para avisos (quantas existem e o que está ligado em cada uma). */
export interface ContextoES {
  entradas: number;
  saidas: number;
  /** Entradas analógicas AI0.. (sem o campo = nenhuma). */
  analogicas?: number;
  /** 'I0' -> 'Sensor de peça (Saída)' */
  ligacoes: Record<string, string>;
}

const k = (modelo: string, label: string, detail: string, info?: string): Completion => snippetCompletion(modelo, { label, detail, info, type: 'keyword' });

const PALAVRAS: Completion[] = [
  k('IF ${condicao} THEN\n\t${}\nEND_IF;', 'IF', 'THEN ... END_IF', 'Executa se a condição for TRUE.'),
  k('IF ${condicao} THEN\n\t${}\nELSE\n\t\nEND_IF;', 'IF ELSE', 'THEN ... ELSE ... END_IF'),
  k('ELSIF ${condicao} THEN\n\t', 'ELSIF', 'outra condição'),
  k('CASE ${passo} OF\n\t0: ${}\n\t1: \nEND_CASE;', 'CASE', 'OF ... END_CASE', 'Escolhe pelo valor inteiro: 1:, 2, 3:, 4..6:'),
  k('FOR ${i} := ${1} TO ${10} DO\n\t${}\nEND_FOR;', 'FOR', 'TO ... DO ... END_FOR'),
  k('WHILE ${condicao} DO\n\t${}\nEND_WHILE;', 'WHILE', 'DO ... END_WHILE'),
  k('REPEAT\n\t${}\nUNTIL ${condicao}\nEND_REPEAT;', 'REPEAT', 'UNTIL ... END_REPEAT'),
  k('VAR\n\t${}\nEND_VAR', 'VAR', '... END_VAR', 'Bloco de declaração de variáveis.'),
  k('PROGRAM ${Principal}\nVAR\n\t\nEND_VAR\n\n${}\n\nEND_PROGRAM', 'PROGRAM', 'esqueleto'),
  k('${nome} AT %IX0.${0} : BOOL;', 'AT %IX', 'variável numa entrada', 'Dá nome a uma entrada: botao AT %IX0.0 : BOOL;'),
  k('${nome} AT %QX0.${0} : BOOL;', 'AT %QX', 'variável numa saída', 'Dá nome a uma saída: motor AT %QX0.0 : BOOL;'),
  k(
    '${nome} AT %IW${0} : INT;',
    'AT %IW',
    'variável numa entrada analógica',
    `Dá nome a uma entrada analógica 0–10 V (INT 0..${ESCALA_ANALOGICA}): balanca AT %IW0 : INT;`,
  ),
  ...['THEN', 'ELSE', 'END_IF', 'END_CASE', 'END_FOR', 'END_WHILE', 'END_REPEAT', 'END_VAR', 'END_PROGRAM', 'DO', 'TO', 'BY', 'OF', 'UNTIL', 'EXIT', 'RETURN', 'CONTINUE', 'CONSTANT'].map(
    (p): Completion => ({ label: p, type: 'keyword' }),
  ),
  ...['AND', 'OR', 'XOR', 'NOT', 'MOD'].map((p): Completion => ({ label: p, type: 'keyword', detail: 'operador' })),
  { label: 'TRUE', type: 'constant' },
  { label: 'FALSE', type: 'constant' },
];

const TIPOS_COMPLETAR: Completion[] = [
  ...['BOOL', 'INT', 'DINT', 'UINT', 'SINT', 'USINT', 'UDINT', 'LINT', 'REAL', 'LREAL', 'TIME', 'BYTE', 'WORD', 'DWORD'].map(
    (p): Completion => ({ label: p, type: 'type', detail: 'tipo' }),
  ),
  ...Object.values(BLOCOS).map((b): Completion => ({ label: b.nome, type: 'class', detail: 'bloco', info: b.descricao })),
];

const FUNCOES_COMPLETAR: Completion[] = funcoesParaCompletar().map((f) =>
  snippetCompletion(`${f.nome}(\${})`, { label: f.nome, detail: f.assinatura.slice(f.nome.length), info: f.descricao, type: 'function' }),
);

/** Variáveis declaradas no texto (sem depender de o programa compilar). */
export function declaracoesNoTexto(texto: string): { nome: string; tipo: string }[] {
  const saida: { nome: string; tipo: string }[] = [];
  const semComentario = texto.replace(/\(\*[\s\S]*?(\*\)|$)/g, ' ').replace(/\/\*[\s\S]*?(\*\/|$)/g, ' ').replace(/\/\/.*$/gm, ' ');
  const re = /\bVAR(?:_\w+)?\b([\s\S]*?)(\bEND_VAR\b|$)/gi;
  for (let m = re.exec(semComentario); m; m = re.exec(semComentario)) {
    const corpo = m[1].replace(/^\s*(CONSTANT|RETAIN|PERSISTENT)\b/i, '');
    for (const d of corpo.split(';')) {
      const dm = /^\s*([A-Za-z_][\w\s,]*?)\s*(?:AT\s+%?[\w.]+\s*)?:\s*(ARRAY\s*\[[^\]]*\]\s*OF\s+\w+|\w+)/i.exec(d);
      if (!dm) continue;
      for (const n of dm[1].split(',')) {
        const nome = n.trim();
        if (/^[A-Za-z_]\w*$/.test(nome)) saida.push({ nome, tipo: dm[2].replace(/\s+/g, ' ').toUpperCase() });
      }
    }
    if (m[0].length === 0) re.lastIndex++;
  }
  return saida;
}

function completarST(obterES: () => ContextoES) {
  return (ctx: CompletionContext): CompletionResult | null => {
    // Nada dentro de comentário
    const antes = ctx.state.sliceDoc(Math.max(0, ctx.pos - 2000), ctx.pos);
    const abre = antes.lastIndexOf('(*');
    if (abre >= 0 && antes.indexOf('*)', abre) < 0) return null;
    if (/\/\/[^\n]*$/.test(antes)) return null;
    const texto = ctx.state.doc.toString();
    const declaradas = declaracoesNoTexto(texto);
    // Campo de bloco: t1.|
    const membro = ctx.matchBefore(/[A-Za-z_]\w*\.\w*$/);
    if (membro) {
      const ponto = membro.text.indexOf('.');
      const nome = membro.text.slice(0, ponto).toUpperCase();
      const decl = declaradas.find((d) => d.nome.toUpperCase() === nome);
      const bloco = decl ? BLOCOS[decl.tipo] : undefined;
      if (!bloco) return null;
      const opcoes: Completion[] = [
        ...Object.entries(bloco.saidas).map(([c, tp]): Completion => ({ label: c, type: 'property', detail: `${tp} (saída)` })),
        ...Object.entries(bloco.entradas).map(([c, tp]): Completion => ({ label: c, type: 'property', detail: `${tp} (entrada)` })),
      ];
      return { from: membro.from + ponto + 1, options: opcoes, validFor: /^\w*$/ };
    }
    const palavra = ctx.matchBefore(/%?[A-Za-z_][\w.]*$/);
    if (!palavra && !ctx.explicit) return null;
    const es = obterES();
    const opcoes: Completion[] = [...PALAVRAS, ...TIPOS_COMPLETAR, ...FUNCOES_COMPLETAR];
    for (const d of declaradas) {
      const bloco = BLOCOS[d.tipo];
      opcoes.push({ label: d.nome, type: bloco ? 'variable' : 'variable', detail: d.tipo, boost: 2 });
      if (bloco) {
        opcoes.push(
          snippetCompletion(`${d.nome}(${Object.keys(bloco.entradas).map((c, i) => `${c} := \${${i === 0 ? '' : c.toLowerCase()}}`).join(', ')});`, {
            label: `${d.nome}(...)`,
            detail: `chamar ${d.tipo}`,
            info: bloco.descricao,
            type: 'function',
            boost: 1,
          }),
        );
      }
    }
    for (let i = 0; i < es.entradas; i++) opcoes.push({ label: `I${i}`, type: 'constant', detail: es.ligacoes[`I${i}`] ?? `entrada %IX0.${i}` });
    for (let i = 0; i < es.saidas; i++) opcoes.push({ label: `Q${i}`, type: 'constant', detail: es.ligacoes[`Q${i}`] ?? `saída %QX0.${i}` });
    for (let i = 0; i < (es.analogicas ?? 0); i++) {
      opcoes.push({ label: `AI${i}`, type: 'constant', detail: es.ligacoes[`AI${i}`] ?? `entrada analógica %IW${i}`, info: `INT 0..${ESCALA_ANALOGICA} (0–10 V)` });
    }
    return { from: palavra?.from ?? ctx.pos, options: opcoes, validFor: /^%?\w*$/ };
  };
}

// ---------------------------------------------------------------- erros ao vivo

function posicao(doc: Text, e: ErroST): { from: number; to: number } {
  if (typeof e.inicio === 'number' && typeof e.fim === 'number' && e.fim <= doc.length) {
    return { from: e.inicio, to: Math.max(e.fim, e.inicio) };
  }
  const linha = doc.line(Math.min(Math.max(1, e.linha), doc.lines));
  const from = Math.min(linha.from + Math.max(0, e.coluna - 1), linha.to);
  return { from, to: Math.min(linha.to, from + 1) };
}

/** Diagnósticos de um resultado de compilação (erros, avisos e E/S que não existem neste CLP). */
export function diagnosticos(doc: Text, r: ResultadoST, es: ContextoES): Diagnostic[] {
  if (!r.ok) return r.erros.map((e) => ({ ...posicao(doc, e), severity: 'error', message: e.mensagem, source: 'CLP' }));
  const lista: Diagnostic[] = (r.programa.avisos ?? []).map((e) => ({ ...posicao(doc, e), severity: 'warning', message: e.mensagem, source: 'CLP' }));
  // E/S fora da quantidade do CLP: procura as ocorrências no texto para marcar.
  const texto = doc.toString();
  for (const u of r.programa.es ?? []) {
    const total = u.area === 'I' ? es.entradas : u.area === 'Q' ? es.saidas : (es.analogicas ?? 0);
    if (u.indice < total) continue;
    const msg =
      u.area === 'AI'
        ? total
          ? `a entrada analógica AI${u.indice} não existe neste CLP (tem ${total === 1 ? '1 entrada analógica: AI0' : `${total} entradas analógicas: AI0 a AI${total - 1}`}) — lê sempre 0`
          : `este CLP não tem entradas analógicas: AI${u.indice} lê sempre 0`
        : `${u.area === 'I' ? 'a entrada' : 'a saída'} ${u.area}${u.indice} não existe neste CLP (tem ${total} ${u.area === 'I' ? 'entradas' : 'saídas'}: ${u.area}0 a ${u.area}${total - 1})`;
    for (const nome of u.nomes) {
      const re = new RegExp(`(^|[^\\w%.])(${nome.replace(/[.%]/g, (c) => `\\${c}`)})(?![\\w.])`, 'gi');
      for (let m = re.exec(texto); m; m = re.exec(texto)) {
        const from = m.index + m[1].length;
        lista.push({ from, to: from + m[2].length, severity: 'warning', message: msg, source: 'CLP' });
      }
    }
  }
  return lista;
}

// ---------------------------------------------------------------- montagem

/** Marca transações que vêm do documento (desfazer, troca de modelo): não viram edição nova. */
export const vemDoDocumento = Annotation.define<boolean>();

const reverificar = StateEffect.define<null>();

/** Roda a verificação de novo (ex.: o CLP mudou de modelo e agora tem outra quantidade de E/S). */
export function pedirVerificacao(view: EditorView) {
  view.dispatch({ effects: reverificar.of(null) });
}

export interface OpcoesEditorST {
  codigo: string;
  aoMudar: (codigo: string) => void;
  /** Resultado da compilação a cada verificação (para o painel mostrar o estado). */
  aoCompilar: (r: ResultadoST) => void;
  obterES: () => ContextoES;
}

export function criarEstadoST(o: OpcoesEditorST, leitura: Compartment, somenteLeitura: boolean): EditorState {
  const extensoes: Extension[] = [
    basicSetup,
    linguagemST,
    syntaxHighlighting(cores),
    tema,
    indentUnit.of('  '),
    EditorState.tabSize.of(2),
    Prec.high(keymap.of([indentWithTab])),
    // A fonte precisa ser sempre a mesma função: o autocompletar compara as fontes por identidade.
    linguagemST.data.of({ autocomplete: completarST(o.obterES) }),
    lintGutter(),
    linter(
      (view) => {
        const r = clp.compilarST(view.state.doc.toString());
        o.aoCompilar(r);
        return diagnosticos(view.state.doc, r, o.obterES());
      },
      { delay: 350, needsRefresh: (u) => u.transactions.some((tr) => tr.effects.some((e) => e.is(reverificar))) },
    ),
    leitura.of(modoLeitura(somenteLeitura)),
    EditorView.updateListener.of((u) => {
      if (!u.docChanged) return;
      if (u.transactions.some((tr) => tr.annotation(vemDoDocumento))) return;
      o.aoMudar(u.state.doc.toString());
    }),
  ];
  return EditorState.create({ doc: o.codigo, extensions: extensoes });
}

export function modoLeitura(somenteLeitura: boolean): Extension {
  return [EditorState.readOnly.of(somenteLeitura), EditorView.editable.of(!somenteLeitura)];
}

/** Troca todo o texto sem gerar edição nova (veio do documento). */
export function substituirTexto(view: EditorView, codigo: string) {
  if (view.state.doc.toString() === codigo) return;
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: codigo }, annotations: vemDoDocumento.of(true) });
}

export function irPara(view: EditorView, linha: number, coluna = 1) {
  const doc = view.state.doc;
  const l = doc.line(Math.min(Math.max(1, linha), doc.lines));
  const pos = Math.min(l.from + Math.max(0, coluna - 1), l.to);
  view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'center' }) });
  view.focus();
}
