import '@fontsource-variable/national-park';
import '@fontsource/jetbrains-mono/latin-400.css';
import '@fontsource/jetbrains-mono/latin-500.css';
import './estilo.css';
import { FASES, PERIODO_MS, unidade } from 'fabrica';
import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import { Cena } from './cena/Cena.tsx';
import { carregado, cicloFinal, cursor, dica, emRun, fase, historico, indiceFase, irParaFase, linguagem, linhas, modo, parar, passou, porDentro, problemas, pulso, recomecar, rodar, selecao, trocarLinguagem, velocidade, verCiclo, visto } from './estado.ts';
import { Ladder } from './ladder/Ladder.tsx';
import { Texto } from './ladder/Texto.tsx';
import { Interruptor, PorDentro } from './pordentro/PorDentro.tsx';

function Topo() {
  return (
    <header class="topo">
      <h1>Chão de Fábrica</h1>
      <nav aria-label="Fases">
        {FASES.map((f, i) => (
          <button type="button" key={f.id} aria-current={i === indiceFase.value ? 'step' : undefined} class={passou.value.includes(f.id) ? 'feita' : ''} onClick={() => irParaFase(i)} aria-label={`Fase ${f.numero}: ${f.nome}${passou.value.includes(f.id) ? ', concluída' : ''}`}>
            <b>{f.numero}</b>
            <span>{f.nome}</span>
          </button>
        ))}
      </nav>
      <Interruptor />
    </header>
  );
}

function Progresso() {
  void pulso.value;
  const s = visto()?.situacao;
  if (modo.value === 'editando') return <p class="progresso parada">Fábrica parada</p>;
  if (s?.tipo !== 'rodando') return null;
  return (
    <p class="progresso">
      {s.texto}
      <i style={{ transform: `scaleX(${s.progresso})` }} />
    </p>
  );
}

function Fim() {
  const acabou = modo.value === 'fim' && cursor.value === null;
  // No celular o cartão fica embaixo da cena, para não tapar o que aconteceu.
  useEffect(() => {
    if (acabou) scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [acabou]);
  const c = cicloFinal.value;
  if (!acabou || !c || c.situacao.tipo === 'rodando') return null;
  const s = c.situacao;
  const f = fase.value;
  if (s.tipo === 'falhou') {
    const falha = f.falhas.find((x) => x.codigo === s.codigo)!;
    return (
      <div class="fim falhou" role="status">
        <h2>{falha.titulo}</h2>
        <p>{falha.oque}</p>
        <p class="pista">{falha.pista}</p>
        <div>
          <button type="button" class="cheio" onClick={parar}>Corrigir o programa</button>
          <button
            type="button"
            onClick={() => {
              porDentro.value = true;
              verCiclo(Math.max(historico[0].n, c.n - 100));
            }}
          >
            Rever o que aconteceu
          </button>
        </div>
      </div>
    );
  }
  const n = linguagem.value === 'ladder' ? linhas.value.length : 0;
  const proxima = FASES[indiceFase.value + 1];
  return (
    <div class="fim passou" role="status">
      <h2>Fase {f.numero} rodando</h2>
      <p>
        {((c.n * PERIODO_MS) / 1000).toLocaleString('pt-BR')} s de produção, {c.n.toLocaleString('pt-BR')} ciclos do controlador{n ? ` e ${n} ${n === 1 ? 'linha' : 'linhas'} de programa` : ''}.
      </p>
      <div>
        {proxima ? (
          <button type="button" class="cheio" onClick={() => irParaFase(indiceFase.value + 1)}>
            Fase {proxima.numero}: {proxima.nome}
          </button>
        ) : (
          <p class="pista">{passou.value.length === FASES.length ? 'A fábrica inteira está de pé. Agora tente de novo em Texto estruturado.' : 'Esta era a última. Ainda falta fase lá atrás.'}</p>
        )}
        <button type="button" onClick={() => (porDentro.value = true, verCiclo(c.n))}>Ver por dentro</button>
      </div>
    </div>
  );
}

function Ordem() {
  const f = fase.value;
  return (
    <section class="ordem" aria-label="Tarefa">
      <h2>{f.nome}</h2>
      <p>{f.tarefa}</p>
      {f.dicas.slice(0, dica.value).map((d) => (
        <p class="dica" key={d}>{d}</p>
      ))}
      {dica.value < f.dicas.length && (
        <button type="button" onClick={() => dica.value++}>{dica.value === 0 ? 'Quero uma dica' : 'Mais uma dica'}</button>
      )}
    </section>
  );
}

function Folha() {
  const f = fase.value;
  return (
    <section class="folha" aria-label="Programa">
      <div class="abas" role="tablist" aria-label="Linguagem">
        <button type="button" role="tab" aria-selected={linguagem.value === 'ladder'} onClick={() => trocarLinguagem('ladder')}>Ladder</button>
        <button type="button" role="tab" aria-selected={linguagem.value === 'texto'} onClick={() => trocarLinguagem('texto')}>Texto estruturado</button>
        <button type="button" class="recomecar" onClick={recomecar}>Recomeçar</button>
      </div>
      {linguagem.value === 'ladder' ? <Ladder /> : <Texto />}
      {problemas.value.length > 0 && (
        <div class="problemas" role="alert">
          {problemas.value.slice(0, 4).map((p) => (
            <p key={p.mensagem}>{p.mensagem.charAt(0).toUpperCase() + p.mensagem.slice(1) + (/[.?!)]$/.test(p.mensagem) ? '' : '.')}</p>
          ))}
        </div>
      )}
      <dl class="carimbo">
        <div><dt>Folha</dt><dd>{f.numero}</dd></div>
        <div><dt>Desenho</dt><dd>{f.nome}</dd></div>
        <div><dt>Assunto</dt><dd>{f.assunto}</dd></div>
      </dl>
    </section>
  );
}

/** O controlador, com as lâmpadas de cada entrada e saída. */
function Controlador() {
  void pulso.value;
  const f = fase.value;
  const c = visto();
  const ligado = modo.value === 'rodando' || modo.value === 'pausado';
  const lampadas = (nome: string, letra: string, sinais: typeof f.entradas, valores?: (boolean | number)[]) => (
    <div class="bornes">
      <h3>{nome}</h3>
      <ul>
        {sinais.map((s, i) => (
          <li key={s.nome} class={valores?.[i] ? 'aceso' : ''}>
            <i />
            <b>{s.escala ? s.endereco.slice(1) : `${letra}${s.endereco.split('.')[1]}`}</b>
            <span>{s.nome}</span>
            {s.escala && <output>{valores ? Math.round(unidade(s, Number(valores[i]))) : '–'} {s.escala.unidade}</output>}
          </li>
        ))}
      </ul>
    </div>
  );
  return (
    <section class="clp" aria-label="Controlador">
      <div class="modulo">
        <header>
          <b>CLP</b>
          <span class={`run ${emRun.value ? 'aceso' : ''}`}><i />RUN</span>
          <span class={`stop ${emRun.value ? '' : 'aceso'}`}><i />STOP</span>
        </header>
        {lampadas('Entradas', 'I', f.entradas, c?.entradas)}
        {lampadas('Saídas', 'Q', f.saidas, c?.saidas)}
      </div>
      <div class="botoeira">
        {ligado ? (
          <button type="button" class="parar" onClick={parar}>Parar</button>
        ) : (
          <button type="button" class="rodar" onClick={rodar}>{modo.value === 'fim' ? 'Rodar de novo' : 'Rodar'}</button>
        )}
        <button type="button" class="veloz" aria-pressed={velocidade.value > 1} onClick={() => (velocidade.value = velocidade.value > 1 ? 1 : 3)} aria-label="Acelerar o tempo três vezes">3×</button>
      </div>
    </section>
  );
}

function App() {
  void carregado.value;
  return (
    <div class={`jogo ${porDentro.value ? 'aberto-por-dentro' : ''} ${selecao.value ? 'mexendo' : ''}`}>
      <Topo />
      <main>
        <div class="palco">
          <Cena />
          <Progresso />
        </div>
        <Fim />
        {porDentro.value ? (
          <PorDentro />
        ) : (
          <div class="porta">
            <Ordem />
            <Folha />
            <Controlador />
          </div>
        )}
      </main>
    </div>
  );
}

render(<App />, document.getElementById('app')!);
