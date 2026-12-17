import { FASES, PERIODO_MS } from 'fabrica';
import { useEffect, useRef } from 'preact/hooks';
import { cicloDaCena, cursor, dias, emRun, fase, fimEm, lento, modo, pulso, quadro, ultimo } from '../estado.ts';
import { CENAS } from './fases.ts';

const iniciais = new Map(FASES.map((f) => [f.id, f.criar()]));
/** Intervalo entre atualizações dos painéis. A cena é redesenhada a cada quadro; o resto não precisa. */
const PAINEL_MS = 50;

export function Cena() {
  const tela = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = tela.current!;
    const c = cv.getContext('2d')!;
    let antes = performance.now();
    let painel = 0;
    let id = 0;
    let largura = 0;
    let altura = 0;
    const medir = new ResizeObserver(() => {
      const r = cv.getBoundingClientRect();
      const d = Math.min(2, devicePixelRatio || 1);
      largura = r.width;
      altura = r.height;
      cv.width = Math.round(largura * d);
      cv.height = Math.round(altura * d);
    });
    medir.observe(cv);

    const laco = (agora: number) => {
      id = requestAnimationFrame(laco);
      quadro(agora - antes);
      antes = agora;
      if (agora - painel > PAINEL_MS && emRun.peek() && modo.peek() !== 'pausado') {
        painel = agora;
        pulso.value++;
      }
      if (!largura || !altura) return;

      const ciclo = cicloDaCena();
      const { foco, desenhar } = CENAS[fase.peek().id];
      const escala = Math.min(largura / (foco.x1 - foco.x0), altura / (foco.y1 - foco.y0));
      const meioX = (foco.x0 + foco.x1) / 2;
      // Sobrou altura: o piso desce, e aparece mais parede.
      const baixo = foco.y1;
      const v = { x0: meioX - largura / 2 / escala, x1: meioX + largura / 2 / escala, y0: baixo - altura / escala, y1: baixo };
      const d = cv.width / largura;
      c.setTransform(escala * d, 0, 0, escala * d, -v.x0 * escala * d, -v.y0 * escala * d);

      // Terminou: os ciclos param, mas a água continua caindo.
      const aoVivo = cursor.peek() === null;
      const extra = modo.peek() === 'fim' && aoVivo && !emRun.peek() ? (agora - fimEm) / 1000 : 0;
      const t = (ciclo ? (ciclo.n * PERIODO_MS) / 1000 : 0) + extra;
      const s = ciclo?.situacao.tipo;
      desenhar({ c, ...v, px: 1 / escala, t, dias: dias.peek() }, ciclo?.mundo ?? iniciais.get(fase.peek().id), ciclo?.saidas ?? fase.peek().saidas.map(() => false), s === 'falhou' || !ciclo ? 'parada' : s === 'passou' || ciclo.saidas.some(Boolean) ? 'rodando' : 'esperando');
    };
    id = requestAnimationFrame(laco);
    return () => {
      cancelAnimationFrame(id);
      medir.disconnect();
    };
  }, []);

  void lento.value;
  return <canvas ref={tela} class="cena" role="img" aria-label={`${fase.value.nome}: vista da fábrica. ${ultimo()?.situacao.tipo === 'rodando' ? 'Em funcionamento.' : ''}`} />;
}
