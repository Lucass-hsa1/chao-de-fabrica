// "Por dentro" do Chão de Fábrica: a varredura do controlador, linha por linha.
// Cores, fonte e nomes de classe (pd-*) seguem o padrão do projeto Perfil Vivo: amarelo é a máquina falando.
import { PERIODO_MS, type Ciclo } from 'fabrica';
import { formatarTempo, type PassoRastro } from 'motor-clp';
import type { ComponentChildren } from 'preact';
import { carregado, continuar, cursor, custo, etapa, fase, lento, ligarLento, medirCusto, modo, moverCiclo, pausar, porDentro, proximaEtapa, pulso, rodar, visto } from '../estado.ts';
import { Sinais } from './Sinais.tsx';

const bit = (v: unknown) => (v === true ? '1' : v === false ? '0' : String(v));
const numero = (n: number, casas = 0) => n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

export function Interruptor() {
  return (
    <button type="button" class="pd-interruptor" role="switch" aria-checked={porDentro.value} onClick={() => (porDentro.value = !porDentro.value)}>
      <span>Por dentro</span>
      <span class="pd-chave" />
    </button>
  );
}

function Bits({ titulo, sinais, valores, antes }: { titulo: string; sinais: { nome: string; endereco: string; ligado: string; desligado: string }[]; valores: boolean[] | null; antes?: boolean[] }) {
  return (
    <ul class="pd-bits" aria-label={titulo}>
      {sinais.map((s, i) => {
        const v = valores?.[i];
        const mudou = antes !== undefined && valores !== null && antes[i] !== v;
        return (
          <li key={s.nome} class={`${v ? 'um' : ''} ${mudou ? 'mudou' : ''}`}>
            <b>{valores ? bit(v) : '–'}</b>
            <span>
              <code>{s.nome}</code>
              <small>{valores ? (v ? s.ligado : s.desligado) : s.endereco}</small>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function resultado(p: PassoRastro): string {
  if (p.tipo === 'condicao') return bit(p.valor);
  if (p.tipo === 'atribuicao') return `${p.destino} = ${bit(p.valor)}`;
  if (p.tipo === 'bloco') {
    const c = p.campos!;
    if ('ET' in c) return `${p.destino}.Q = ${bit(c.Q)}, ${formatarTempo(Number(c.ET)).slice(2)} de ${formatarTempo(Number(c.PT)).slice(2)}`;
    return Object.entries(c).map(([k, v]) => `${k} = ${bit(v)}`).join(', ');
  }
  return '';
}

/** O programa com o valor de cada sinal escrito embaixo dele, como estava quando a linha rodou. */
function Programa({ c, vistos }: { c: Ciclo | undefined; vistos: PassoRastro[] }) {
  const prog = carregado.value;
  if (!prog) return null;
  const fontes = prog.fonte.replace(/\s+$/, '').split('\n');
  const fimVar = fontes.findLastIndex((l) => /^\s*END_VAR/i.test(l)) + 1;
  const agora = etapa.value !== null && etapa.value > 0 && c && etapa.value <= c.passos.length ? c.passos[etapa.value - 1] : null;
  let inicio = 0;
  const linhas = fontes.map((txt, i) => {
    const ini = inicio;
    inicio += txt.length + 1;
    return { txt, n: i + 1, ini };
  });
  return (
    <div class="pd-programa" tabIndex={0} aria-label="Programa em execução">
      {fimVar > 0 && <p class="pd-dobra">{`${fimVar} linhas de declaração`}</p>}
      {linhas.slice(fimVar).map(({ txt, n, ini }) => {
        if (!txt.trim()) return null;
        const passos = vistos.filter((p) => p.linha === n);
        const p = passos[passos.length - 1];
        const partes: ComponentChildren[] = [];
        let pos = 0;
        if (p) {
          for (const l of [...p.leituras].sort((a, b) => a.inicio - b.inicio)) {
            const a = l.inicio - ini;
            if (a < pos || l.fim - ini > txt.length) continue;
            partes.push(txt.slice(pos, a), <span class={`pd-lido ${l.valor === true ? 'um' : ''}`} data-valor={bit(l.valor)}>{txt.slice(a, l.fim - ini)}</span>);
            pos = l.fim - ini;
          }
        }
        partes.push(txt.slice(pos));
        return (
          <div key={n} class={`pd-linha ${p ? 'rodou' : ''} ${agora?.linha === n ? 'agora' : ''}`}>
            <i>{n}</i>
            <code>{partes}</code>
            {p && <output>{resultado(p)}{passos.length > 2 ? ` (${passos.length} vezes)` : ''}</output>}
          </div>
        );
      })}
    </div>
  );
}

export function PorDentro() {
  void pulso.value;
  const f = fase.value;
  const c = visto();
  const k = c?.passos.length ?? 0;
  const e = etapa.value;
  const vistos = c ? (e === null ? c.passos : c.passos.slice(0, e)) : [];
  const onde = e === null ? -1 : e === 0 ? 0 : e <= k ? 1 : 2;
  const escreveu = c && (e === null || e > k);
  const andando = modo.value === 'rodando';
  const cu = custo.value;
  const pare = c?.entradas;

  return (
    <section class="pd" aria-label="Por dentro">
      <div class="pd-barra">
        <p class="pd-ciclo">
          ciclo <b>{c ? numero(c.n) : '–'}</b>
          <span>{c ? `${numero((c.n * PERIODO_MS) / 1000, 2)} s` : ''}</span>
        </p>
        <div class="pd-comandos">
          <button type="button" onClick={() => moverCiclo(-1)} disabled={!c} aria-label="Ciclo anterior">‹ ciclo</button>
          {andando ? (
            <button type="button" class="principal" onClick={pausar}>Pausar</button>
          ) : (
            <button type="button" class="principal" onClick={modo.value === 'pausado' ? continuar : rodar}>{modo.value === 'pausado' ? 'Seguir' : 'Rodar'}</button>
          )}
          <button type="button" onClick={() => moverCiclo(1)} disabled={!c} aria-label="Próximo ciclo">ciclo ›</button>
          <button type="button" onClick={() => (pausar(), proximaEtapa())} disabled={!c || (modo.value === 'fim' && cursor.value === null && e === null)}>linha ›</button>
        </div>
        <button type="button" class="pd-lenta" aria-pressed={lento.value} onClick={() => ligarLento(!lento.value)}>Câmera lenta</button>
      </div>

      <div class="pd-regua" data-onde={onde}>
        <section class={`pd-etapa ${onde === 0 ? 'agora' : ''}`}>
          <h2>1. Lê as entradas</h2>
          <p>Fotografa todos os sensores de uma vez. O programa usa a foto, não o sensor.</p>
          <Bits titulo="Entradas" sinais={f.entradas} valores={pare ?? null} />
        </section>
        <section class={`pd-etapa pd-executa ${onde === 1 ? 'agora' : ''}`}>
          <h2>2. Executa o programa</h2>
          {c ? <Programa c={c} vistos={vistos} /> : <p>Aperte Rodar para ver cada linha sendo executada, com o valor de cada sinal na hora.</p>}
        </section>
        <section class={`pd-etapa ${onde === 2 ? 'agora' : ''}`}>
          <h2>3. Escreve as saídas</h2>
          <p>Só agora as máquinas recebem a ordem, todas juntas. Aí volta para o 1.</p>
          <Bits titulo="Saídas" sinais={f.saidas} valores={c ? (escreveu ? c.saidas : null) : null} />
        </section>
      </div>

      <Sinais />

      <p class="pd-custo">
        {cu ? (
          <>
            Neste aparelho, um ciclo deste programa leva <b>{numero(cu.us, 2)} µs</b> (média de {numero(cu.ciclos)} ciclos), ou <b>{numero(cu.comRastro, 2)} µs</b> anotando o que aparece aqui em cima. O controlador da fábrica começa um ciclo a cada {PERIODO_MS} ms.{' '}
            <button type="button" onClick={medirCusto}>Medir de novo</button>
          </>
        ) : (
          'A duração do ciclo é medida neste aparelho assim que o programa roda.'
        )}
      </p>
    </section>
  );
}
