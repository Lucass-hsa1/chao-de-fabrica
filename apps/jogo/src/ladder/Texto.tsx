import { useEffect, useRef, useState } from 'preact/hooks';
import { editarTexto, fase, texto, textoDoLadder } from '../estado.ts';

/** Editor de Texto Estruturado. O CodeMirror só é baixado quando alguém abre esta aba. */
export function Texto() {
  const caixa = useRef<HTMLDivElement>(null);
  const [falhou, setFalhou] = useState(false);

  useEffect(() => {
    let vivo = true;
    let desfazer = () => {};
    Promise.all([import('editor-st'), import('@codemirror/view'), import('@codemirror/state')])
      .then(([ed, { EditorView }, { Compartment }]) => {
        if (!vivo || !caixa.current) return;
        const f = fase.peek();
        const ligacoes: Record<string, string> = {};
        const digitais = f.entradas.filter((s) => !s.escala);
        const analogicas = f.entradas.filter((s) => s.escala);
        digitais.forEach((s, i) => (ligacoes[`I${i}`] = s.rotulo));
        analogicas.forEach((s, i) => (ligacoes[`AI${i}`] = s.rotulo));
        f.saidas.forEach((s, i) => (ligacoes[`Q${i}`] = s.rotulo));
        const view = new EditorView({
          parent: caixa.current,
          state: ed.criarEstadoST(
            { codigo: texto.peek(), aoMudar: editarTexto, aoCompilar: () => {}, obterES: () => ({ entradas: digitais.length, analogicas: analogicas.length, saidas: f.saidas.length, ligacoes }) },
            new Compartment(),
            false,
          ),
        });
        const parar = texto.subscribe((t) => ed.substituirTexto(view, t));
        desfazer = () => (parar(), view.destroy());
      })
      .catch(() => vivo && setFalhou(true));
    return () => {
      vivo = false;
      desfazer();
    };
  }, [fase.value.id]);

  return (
    <div class="texto">
      <div class="codigo" ref={caixa}>
        {falhou && <p class="recado">O editor não carregou. Confira a conexão e abra esta aba de novo.</p>}
      </div>
      <div class="novas">
        <button type="button" onClick={textoDoLadder}>Trazer de novo do Ladder</button>
      </div>
    </div>
  );
}
