import { bobina } from 'fabrica';
import { ehBobina, fluxoDaLinha, type Contato, type FluxoLadder, type LinhaLadder, type PassoRastro, type SaidaLadder } from 'motor-clp';
import { useEffect, useRef } from 'preact/hooks';
import { avisos, carregado, cicloNumero, editarLadder, etapa, fase, linhas, modo, passosVistos, problemas, pulso, selecao, visto } from '../estado.ts';
import { acharContato, apagarContato, apagarLinha, emParalelo, emSerie, mudarContato, mudarSaida, noFim, nomeLivre, novaLinha, novoContato } from './editar.ts';

const segundos = (ms: number) => (ms / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 });

/** O que o controlador viu ao passar por cada linha do Ladder, no ciclo em exame. */
function linhasAoVivo(todas: LinhaLadder[]): { fluxo: FluxoLadder; passo: PassoRastro; agora: boolean }[] | null {
  const prog = carregado.value;
  const c = visto();
  if (!c || !prog?.linhasST || modo.value === 'editando') return null;
  const atual = passosVistos(c);
  // Na câmera lenta, a linha que ainda não rodou mostra o resultado do ciclo anterior.
  const antes = etapa.value === null ? [] : (cicloNumero(c.n - 1)?.passos ?? []);
  const de = (ps: PassoRastro[], i: number) => ps.find((p) => p.linha === prog.linhasST![i]);
  const vivo = todas.map((l, i) => {
    const passo = de(atual, i) ?? de(antes, i);
    if (!passo) return null;
    const valores = new Map(passo.leituras.map((x) => [x.nome, x.valor === true]));
    return { passo, fluxo: fluxoDaLinha(l, (s) => valores.get(s) ?? false), agora: etapa.value !== null && atual.length > 0 && atual[atual.length - 1].linha === passo.linha && de(atual, i) !== undefined };
  });
  return vivo.every((v) => v !== null) ? vivo : null;
}

function Simbolo({ c, fluxo }: { c: Contato; fluxo?: FluxoLadder }) {
  const passa = fluxo?.energizados.has(c.id);
  const fechado = fluxo?.fechados.has(c.id);
  return (
    <svg class={`simbolo ${passa ? 'energia' : ''}`} viewBox="0 0 92 30" aria-hidden="true">
      <path class="fio" d="M0 15H36M56 15H92" />
      {fechado && <rect class="fechado" x="38" y="3" width="16" height="24" />}
      <path class="placa" d="M36 2V28M56 2V28" />
      {c.negado && <path class="placa" d="M34 28L58 2" />}
    </svg>
  );
}

function BotaoContato({ c, fluxo }: { c: Contato; fluxo?: FluxoLadder }) {
  const aberto = selecao.value === `c:${c.id}`;
  const erro = problemas.value.some((p) => p.contato === c.id);
  return (
    <button
      type="button"
      class={`contato ${aberto ? 'aberto' : ''} ${c.sinal ? '' : 'vazio'} ${erro ? 'com-erro' : ''}`}
      aria-pressed={aberto}
      aria-label={c.sinal ? `Contato ${c.sinal}${c.negado ? ' invertido' : ''}` : 'Contato sem sinal'}
      onClick={() => (selecao.value = aberto ? null : `c:${c.id}`)}
    >
      <span class="nome">{c.sinal ?? 'escolher'}</span>
      <Simbolo c={c} fluxo={fluxo} />
    </button>
  );
}

function Saida({ l, i, fluxo, passo }: { l: LinhaLadder; i: number; fluxo?: FluxoLadder; passo?: PassoRastro }) {
  const s = l.saida;
  const aberto = selecao.value === `s:${l.id}`;
  const erro = problemas.value.some((p) => p.linha === i && !p.contato && modo.value === 'editando');
  const comum = {
    type: 'button' as const,
    'aria-pressed': aberto,
    onClick: () => (selecao.value = aberto ? null : `s:${l.id}`),
  };
  if (ehBobina(s)) {
    const marca = s.k === 'set' ? 'S' : s.k === 'reset' ? 'R' : '';
    return (
      <button {...comum} class={`saida ${aberto ? 'aberto' : ''} ${erro ? 'com-erro' : ''}`} aria-label={`Saída ${s.sinal ?? 'sem sinal'}`}>
        <span class="nome">{s.sinal ?? 'escolher'}</span>
        <svg class={`simbolo ${fluxo?.saida ? 'energia' : ''}`} viewBox="0 0 92 30" aria-hidden="true">
          <path class="fio" d="M0 15H32M60 15H92" />
          {fluxo?.saida && <ellipse class="fechado" cx="46" cy="15" rx="12" ry="12" />}
          <path class="placa" d="M38 2Q27 15 38 28M54 2Q65 15 54 28" />
          <text x="46" y="20">{marca}</text>
        </svg>
      </button>
    );
  }
  const campos = passo?.campos;
  const andou = s.k === 'temporizador' ? (campos ? Number(campos.ET) / s.ptMs : 0) : campos ? Number(campos.CV) / s.pv : 0;
  return (
    <button {...comum} class={`saida bloco ${aberto ? 'aberto' : ''} ${fluxo?.saida ? 'energia' : ''}`} aria-label={`${s.k === 'temporizador' ? `Temporizador ${s.nome}, ${segundos(s.ptMs)} segundos` : `Contador ${s.nome}, até ${s.pv}`}`}>
      <i class="fio-bloco" />
      <span class="caixa">
        <b>{s.k === 'temporizador' ? s.bloco : 'CTU'}</b>
        <span>{s.nome}</span>
        <span class="valor">
          {s.k === 'temporizador' ? `${campos ? `${segundos(Math.floor(Number(campos.ET) / 100) * 100)} / ` : ''}${segundos(s.ptMs)} s` : `${campos ? `${campos.CV} / ` : ''}${s.pv}`}
        </span>
        <span class={`Q ${campos?.Q ? 'ligado' : ''}`}>.Q</span>
        <i class="andou" style={{ transform: `scaleX(${Math.min(1, andou)})` }} />
      </span>
    </button>
  );
}

function Linha({ l, i, vivo }: { l: LinhaLadder; i: number; vivo?: { fluxo: FluxoLadder; passo: PassoRastro; agora: boolean } }) {
  const f = vivo?.fluxo;
  return (
    <li class={`linha ${vivo ? 'viva' : ''} ${vivo?.agora ? 'agora' : ''}`}>
      <span class="numero">{i + 1}</span>
      <div class="caminho">
        {l.serie.map((e) =>
          e.k === 'contato' ? (
            <BotaoContato key={e.id} c={e} fluxo={f} />
          ) : (
            <div key={e.id} class={`paralelo ${f?.energizados.has(e.id) ? 'energia' : ''}`}>
              {e.ramos.map((r) => (
                <div class="ramo" key={r[0].id}>
                  {r.map((c) => (
                    <BotaoContato key={c.id} c={c} fluxo={f} />
                  ))}
                  <i class={`fio-livre ${f?.energizados.has(r[r.length - 1].id) ? 'energia' : ''}`} />
                </div>
              ))}
            </div>
          ),
        )}
        <button
          type="button"
          class={`mais ${f?.saida ? 'energia' : ''}`}
          aria-label={`Colocar contato no fim da linha ${i + 1}`}
          onClick={() => {
            const n = novoContato();
            editarLadder(noFim(linhas.value, l.id, n));
            selecao.value = `c:${n.id}`;
          }}
        >
          <span>+</span>
        </button>
        <Saida l={l} i={i} fluxo={f} passo={vivo?.passo} />
      </div>
    </li>
  );
}

/** Ferramentas do que está selecionado. Fica presa no fim da folha, ao alcance do polegar. */
function Regua() {
  const sel = selecao.value;
  const caixa = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sel) return;
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    // No celular a régua ocupa quase tudo: garante que a linha em edição fique à vista, logo abaixo da cena.
    if (matchMedia('(max-width: 760px)').matches) document.querySelector('.linha:has(.aberto)')?.scrollIntoView({ block: 'start', behavior });
    else caixa.current?.scrollIntoView({ block: 'nearest', behavior });
  }, [sel, linhas.value]);
  if (!sel) return null;
  const id = sel.slice(2);
  const f = fase.value;
  const todas = linhas.value;
  const fechar = (
    <button type="button" class="fechar" onClick={() => (selecao.value = null)}>
      Pronto
    </button>
  );

  if (sel.startsWith('c:')) {
    const c = acharContato(todas, id);
    if (!c) return null;
    const blocos = todas.flatMap((l) => (ehBobina(l.saida) ? [] : [{ nome: `${l.saida.nome}.Q`, rotulo: l.saida.k === 'contador' ? 'contagem completa' : 'tempo acabou' }]));
    const sinais = [...f.entradas, ...f.saidas, ...blocos];
    const acrescentar = (fn: typeof emSerie) => {
      const n = novoContato();
      editarLadder(fn(todas, id, n));
      selecao.value = `c:${n.id}`;
    };
    return (
      <div class="regua" ref={caixa}>
        <p class="regua-titulo">{c.sinal ? 'Este contato lê' : 'Qual sinal passa por aqui?'}</p>
        <div class="opcoes">
          {sinais.map((s) => (
            <button type="button" key={s.nome} class="sinal" aria-pressed={s.nome === c.sinal} onClick={() => editarLadder(mudarContato(todas, id, { sinal: s.nome }))}>
              <b>{s.nome}</b>
              <span>{s.rotulo}</span>
            </button>
          ))}
        </div>
        <div class="acoes">
          <button type="button" aria-pressed={c.negado} onClick={() => editarLadder(mudarContato(todas, id, { negado: !c.negado }))}>
            Inverter
          </button>
          <button type="button" onClick={() => acrescentar(emSerie)}>+ em série</button>
          <button type="button" onClick={() => acrescentar(emParalelo)}>+ em paralelo</button>
          <button
            type="button"
            onClick={() => {
              selecao.value = null;
              editarLadder(apagarContato(todas, id));
            }}
          >
            Apagar
          </button>
          {fechar}
        </div>
        {c.sinal && (
          <p class="explica">
            {c.negado ? 'Invertido: conduz quando ' : 'Conduz quando '}
            <strong>{explicar(c, f)}</strong>.
          </p>
        )}
      </div>
    );
  }

  const l = todas.find((x) => x.id === id);
  if (!l) return null;
  const s = l.saida;
  const mudar = (n: SaidaLadder) => editarLadder(mudarSaida(todas, id, n));
  const apagar = todas.length > 1 && (
    <button
      type="button"
      onClick={() => {
        selecao.value = null;
        editarLadder(apagarLinha(todas, id));
      }}
    >
      Apagar linha
    </button>
  );
  return (
    <div class="regua" ref={caixa}>
      {ehBobina(s) ? (
        <>
          <p class="regua-titulo">Esta linha aciona</p>
          <div class="opcoes">
            {f.saidas.map((o) => (
              <button type="button" key={o.nome} class="sinal" aria-pressed={o.nome === s.sinal} onClick={() => mudar({ ...s, sinal: o.nome })}>
                <b>{o.nome}</b>
                <span>{o.rotulo}</span>
              </button>
            ))}
          </div>
          <div class="acoes">
            {f.ferramentas.includes('set') &&
              ([['bobina', '( ) acompanha'], ['set', '(S) liga e fica'], ['reset', '(R) desliga e fica']] as const).map(([k, nome]) => (
                <button type="button" key={k} aria-pressed={s.k === k} onClick={() => mudar({ ...s, k })}>
                  {nome}
                </button>
              ))}
            {apagar}
            {fechar}
          </div>
        </>
      ) : (
        <>
          <p class="regua-titulo">{s.k === 'temporizador' ? `${s.nome}.Q liga depois que a linha fica ligada por` : `${s.nome}.Q liga quando a conta chega em`}</p>
          <div class="acoes">
            <div class="ajuste">
              <button type="button" aria-label="Diminuir" onClick={() => mudar(s.k === 'temporizador' ? { ...s, ptMs: Math.max(500, s.ptMs - 500) } : { ...s, pv: Math.max(1, s.pv - 1) })}>
                −
              </button>
              <output>{s.k === 'temporizador' ? `${segundos(s.ptMs)} s` : s.pv}</output>
              <button type="button" aria-label="Aumentar" onClick={() => mudar(s.k === 'temporizador' ? { ...s, ptMs: Math.min(60000, s.ptMs + 500) } : { ...s, pv: Math.min(999, s.pv + 1) })}>
                +
              </button>
            </div>
            {apagar}
            {fechar}
          </div>
        </>
      )}
    </div>
  );
}

function explicar(c: Contato, f: typeof fase.value): string {
  const s = [...f.entradas, ...f.saidas].find((x) => x.nome === c.sinal);
  if (!s) return c.negado ? 'o tempo ainda não acabou' : 'o tempo acabou';
  const ehSaida = f.saidas.includes(s);
  const estado = c.negado ? s.desligado : s.ligado;
  return ehSaida ? `${s.nome} está ${estado.split(',')[0]}` : estado;
}

export function Ladder() {
  void pulso.value;
  const todas = linhas.value;
  const vivo = linhasAoVivo(todas);
  const f = fase.value;
  const acrescentar = (s: SaidaLadder) => {
    const novas = novaLinha(linhas.value, s);
    editarLadder(novas);
    const c = novas[novas.length - 1].serie[0];
    selecao.value = `c:${c.id}`;
  };
  return (
    <div class="ladder">
      <ol class="linhas">
        {todas.map((l, i) => (
          <Linha key={l.id} l={l} i={i} vivo={vivo?.[i]} />
        ))}
      </ol>
      {(f.numero > 1 || todas.length === 0) && !selecao.value && (
        <div class="novas">
          <button type="button" onClick={() => acrescentar(bobina(f.saidas.length === 1 ? f.saidas[0].nome : null))}>
            + linha
          </button>
          {f.ferramentas.includes('temporizador') && (
            <button type="button" onClick={() => acrescentar({ k: 'temporizador', bloco: 'TON', nome: nomeLivre(linhas.value, 'tempo'), ptMs: 1000 })}>
              + temporizador
            </button>
          )}
        </div>
      )}
      <Regua />
      {avisos.value.map((a) => (
        <p class="recado" key={a.mensagem}>Atenção: {a.mensagem}.</p>
      ))}
    </div>
  );
}
