// Os sinais no tempo, como num analisador lógico. Arrastar leva a fábrica inteira para aquele ciclo.
import { PERIODO_MS, type Ciclo } from 'fabrica';
import { ESCALA_ANALOGICA } from 'motor-clp';
import { useEffect, useRef } from 'preact/hooks';
import { cicloNumero, continuar, cursor, fase, historico, modo, moverCiclo, pulso, ultimo, verCiclo, visto } from '../estado.ts';

const JANELA = 1000; // ciclos na tela: 10 s
const ALTURA = 34;

interface Traco {
  nome: string;
  valor(c: Ciclo): number;
  rampa?: boolean;
}

function tracos(): Traco[] {
  const f = fase.value;
  const lista: Traco[] = [
    ...f.entradas.map((s, i): Traco => 
      s.escala ? { nome: s.nome, rampa: true, valor: (c) => Number(c.entradas[i]) / ESCALA_ANALOGICA } : { nome: s.nome, valor: (c) => (c.entradas[i] ? 1 : 0) },
    ),
    ...f.saidas.map((s, i): Traco => ({ nome: s.nome, valor: (c) => (c.saidas[i] ? 1 : 0) })),
  ];
  // Temporizadores e contadores do programa: quanto já andaram, de 0 a 1
  for (const p of ultimo()?.passos ?? []) {
    if (p.tipo !== 'bloco' || !p.campos || lista.some((t) => t.nome === p.destino)) continue;
    const tempo = 'ET' in p.campos;
    if (!tempo && !('CV' in p.campos)) continue;
    const [v, alvo] = tempo ? ['ET', 'PT'] : ['CV', 'PV'];
    lista.splice(f.entradas.length, 0, {
      nome: p.destino!,
      rampa: true,
      valor: (c) => {
        const x = c.passos.find((y) => y.destino === p.destino && y.campos)?.campos;
        return x ? Math.min(1, Number(x[v]) / Math.max(1, Number(x[alvo]))) : 0;
      },
    });
  }
  return lista;
}

export function Sinais() {
  void pulso.value;
  const tela = useRef<HTMLCanvasElement>(null);
  const lista = tracos();
  const altura = lista.length * ALTURA + 24;
  const agora = ultimo()?.n ?? 0;
  // Parado, a janela fica onde está enquanto o cursor couber nela
  const inicio = Math.max(historico[0]?.n ?? 1, agora - JANELA + 1);
  const inicioJanela = cursor.value !== null && cursor.value < inicio ? cursor.value : inicio;

  useEffect(() => {
    const cv = tela.current!;
    const larg = cv.clientWidth;
    const d = Math.min(2, devicePixelRatio || 1);
    if (cv.width !== Math.round(larg * d) || cv.height !== altura * d) {
      cv.width = Math.round(larg * d);
      cv.height = altura * d;
    }
    const g = cv.getContext('2d')!;
    g.setTransform(d, 0, 0, d, 0, 0);
    g.clearRect(0, 0, larg, altura);
    const x = (n: number) => ((n - inicioJanela) / JANELA) * larg;

    g.font = '400 12px "JetBrains Mono", monospace';
    g.textBaseline = 'alphabetic';
    for (let n = Math.ceil(inicioJanela / 100) * 100; n < inicioJanela + JANELA; n += 100) {
      g.fillStyle = '#2a2d2f';
      g.fillRect(x(n), 0, 1, altura - 20);
      const s = (n * PERIODO_MS) / 1000;
      if (larg > 500 || s % 2 === 0) {
        g.fillStyle = '#a3a6a6';
        g.fillText(`${s} s`, x(n) + 4, altura - 5);
      }
    }
    lista.forEach((t, i) => {
      const base = (i + 1) * ALTURA - 6;
      const h = ALTURA - 13;
      g.fillStyle = '#3a3d40';
      g.fillRect(0, base, larg, 1);
      const fim = Math.min(agora, inicioJanela + JANELA - 1);
      g.beginPath();
      g.moveTo(0, base);
      let antes = -1;
      let dentro = false;
      for (let n = inicioJanela; n <= fim; n++) {
        const c = cicloNumero(n);
        if (!c) continue;
        const v = t.valor(c);
        if (!dentro) g.moveTo(x(n), base - v * h);
        else if (!t.rampa && v !== antes) g.lineTo(x(n), base - antes * h);
        g.lineTo(x(n), base - v * h);
        antes = v;
        dentro = true;
      }
      if (!dentro) return;
      g.lineWidth = 2;
      g.lineJoin = 'miter';
      g.strokeStyle = '#ffd21f';
      g.stroke();
      g.lineTo(x(fim), base);
      g.lineTo(x(inicioJanela), base);
      g.fillStyle = '#ffd21f2e';
      g.fill();
    });
    const c = visto();
    if (c) {
      g.fillStyle = cursor.value === null ? '#ffd21f88' : '#fff';
      g.fillRect(x(c.n) - 1, 0, 2, altura - 20);
    }
  });

  const apontar = (e: PointerEvent) => {
    const r = tela.current!.getBoundingClientRect();
    verCiclo(inicioJanela + ((e.clientX - r.left) / r.width) * JANELA);
  };
  const c = visto();
  return (
    <section class="pd-sinais">
      <header>
        <h2>Sinais no tempo</h2>
        {cursor.value === null ? (
          <p>Arraste para voltar: a fábrica volta junto.</p>
        ) : (
          <button type="button" onClick={modo.value === 'pausado' ? continuar : () => (cursor.value = null)}>{modo.value === 'pausado' ? 'Voltar ao presente' : 'Ir para o fim'}</button>
        )}
      </header>
      <div class="pd-grade">
        <ul aria-hidden="true">
          {lista.map((t) => (
            <li key={t.nome} style={{ height: `${ALTURA}px` }}>{t.nome}</li>
          ))}
        </ul>
        <canvas
          ref={tela}
          style={{ height: `${altura}px` }}
          role="slider"
          tabIndex={0}
          aria-label="Ciclo em exame"
          aria-valuemin={historico[0]?.n ?? 0}
          aria-valuemax={agora}
          aria-valuenow={c?.n ?? 0}
          aria-valuetext={c ? `ciclo ${c.n}` : 'parado'}
          onPointerDown={(e) => {
            tela.current!.setPointerCapture(e.pointerId);
            apontar(e);
          }}
          onPointerMove={(e) => e.buttons && apontar(e)}
          onKeyDown={(e) => {
            const d = { ArrowLeft: -1, ArrowRight: 1, PageUp: -50, PageDown: 50 }[e.key];
            if (d) (e.preventDefault(), moverCiclo(d));
          }}
        />
      </div>
    </section>
  );
}
