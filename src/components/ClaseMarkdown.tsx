// Aula de la Executive Academy: Markdown seguro + componentes interactivos.
// - Nunca se inserta HTML: cada elemento se construye con React. Los enlaces solo admiten http(s).
// - Los diagramas Mermaid se dibujan con un componente propio (sin ejecutar código del archivo).
// - Los controles descritos en la clase (agenda, simulador, gráficos, selector, casillas, prompts) se reconstruyen
//   a partir de sus tablas y textos. Las fórmulas del simulador se evalúan con un intérprete aritmético mínimo.
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { marked, type Token, type Tokens } from 'marked';
import { claveDe } from '../lib/executive';

export interface Contexto {
  claseId: string;
  seccion: string;
  progreso: Record<string, string>;
  marcar: (clave: string, valor: string | null) => void;
}

// ── En línea ──────────────────────────────────────────────────────────────────
const enlaceSeguro = (href: string) => /^https?:\/\//i.test(href.trim());
function enLinea(tokens: Token[] | undefined, k = 'i'): ReactNode {
  if (!tokens) return null;
  return tokens.map((t, i) => {
    const key = `${k}${i}`;
    switch (t.type) {
      case 'strong':
        return <strong key={key}>{enLinea((t as Tokens.Strong).tokens, key)}</strong>;
      case 'em':
        return <em key={key}>{enLinea((t as Tokens.Em).tokens, key)}</em>;
      case 'del':
        return <del key={key}>{enLinea((t as Tokens.Del).tokens, key)}</del>;
      case 'codespan':
        return (
          <code key={key} className="rounded bg-white/10 px-1 py-0.5 text-[0.92em]">
            {decodificar((t as Tokens.Codespan).text)}
          </code>
        );
      case 'br':
        return <br key={key} />;
      case 'link': {
        const l = t as Tokens.Link;
        return enlaceSeguro(l.href) ? (
          <a key={key} href={l.href} target="_blank" rel="noopener noreferrer" className="font-medium text-accent underline decoration-accent/40 underline-offset-2">
            {enLinea(l.tokens, key)}
            <span className="sr-only"> (se abre en otra pestaña)</span> ↗
          </a>
        ) : (
          <Fragment key={key}>{enLinea(l.tokens, key)}</Fragment>
        );
      }
      case 'image':
        return <Fragment key={key}>{(t as Tokens.Image).text}</Fragment>;
      case 'text': {
        const x = t as Tokens.Text;
        return x.tokens ? <Fragment key={key}>{enLinea(x.tokens, key)}</Fragment> : <Fragment key={key}>{decodificar(x.text)}</Fragment>;
      }
      case 'escape':
        return <Fragment key={key}>{(t as Tokens.Escape).text}</Fragment>;
      default:
        // html y cualquier otro: como texto plano, nunca interpretado.
        return <Fragment key={key}>{decodificar(t.raw)}</Fragment>;
    }
  });
}
const decodificar = (s: string) =>
  s.replace(/&(amp|lt|gt|quot|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" })[e as 'amp']!);
const textoPlano = (tokens: Token[] | undefined): string =>
  (tokens ?? []).map((t) => ('tokens' in t && t.tokens ? textoPlano(t.tokens as Token[]) : 'text' in t ? String(t.text) : '')).join('');

// ── Bloques ───────────────────────────────────────────────────────────────────
const NOTA_EXPORTACION = /^(\*\*)?(Control interactivo|Visualización|Fórmulas originales|Mostrar contribución|Botón «|Comparación visual de la clase)/;

export function ClaseMarkdown({ markdown, ctx, entregables }: { markdown: string; ctx: Contexto; entregables?: boolean }) {
  const tokens = useMemo(() => marked.lexer(markdown, { gfm: true }), [markdown]);
  const salida: ReactNode[] = [];
  const bloques = tokens.filter((t) => t.type !== 'space');
  const tareasTotales = entregables ? bloques.filter((t) => t.type === 'list').flatMap((l) => (l as Tokens.List).items.filter((i) => i.task)) : [];
  const hechasEntregables = tareasTotales.filter((i) => ctx.progreso[claveTarea(ctx, i)] === '1').length;

  for (let i = 0; i < bloques.length; i++) {
    const t = bloques[i];
    const k = `b${i}`;
    const sig = bloques[i + 1];
    const ant = bloques[i - 1];

    if (t.type === 'heading') {
      const h = t as Tokens.Heading;
      const Tag = (`h${Math.min(6, h.depth + 1)}` as 'h3');
      salida.push(
        <Tag key={k} className={h.depth <= 2 ? 'mt-7 font-display text-[21px] font-semibold leading-snug' : 'mt-5 text-[17px] font-semibold'}>
          {enLinea(h.tokens)}
        </Tag>,
      );
      continue;
    }

    if (t.type === 'paragraph') {
      const p = t as Tokens.Paragraph;
      // Selector de 15/30/60 segundos: párrafos consecutivos que empiezan con «**N segundos:**».
      const dur = /^\*\*(\d+) segundos:\*\*/.exec(p.raw);
      if (dur) {
        const grupo: { s: string; texto: Token[] }[] = [];
        let j = i;
        while (j < bloques.length && bloques[j].type === 'paragraph' && /^\*\*(\d+) segundos:\*\*/.test(bloques[j].raw)) {
          const pj = bloques[j] as Tokens.Paragraph;
          grupo.push({ s: /^\*\*(\d+)/.exec(pj.raw)![1], texto: pj.tokens.slice(1) });
          j++;
        }
        if (grupo.length > 1) {
          salida.push(<SelectorDuracion key={k} opciones={grupo} />);
          i = j - 1;
          continue;
        }
      }
      if (NOTA_EXPORTACION.test(p.raw.trim())) {
        salida.push(
          <p key={k} className="mt-3 rounded-xl border border-dashed border-white/15 px-3 py-2 text-[13px] leading-relaxed text-muted">
            <span className="font-semibold">Nota de la versión original · </span>
            {enLinea(p.tokens)}
          </p>,
        );
        continue;
      }
      salida.push(
        <p key={k} className="mt-3 text-[16px] leading-relaxed">
          {enLinea(p.tokens)}
        </p>,
      );
      continue;
    }

    if (t.type === 'table') {
      const tb = t as Tokens.Table;
      const cab = tb.header.map((c) => c.text.trim());
      if (/^(estudio|medición|medicion)$/i.test(cab[0]) && cab.some((c) => /^efecto/i.test(c)) && cab.some((c) => /^IC\b/i.test(c))) {
        salida.push(<Evidencia key={k} tabla={tb} />);
        continue;
      }
      if (/^recurso$/i.test(cab[0]) && cab.some((c) => /^tipo$/i.test(c))) {
        salida.push(<Recursos key={k} tabla={tb} />);
        continue;
      }
      if (/^mito$/i.test(cab[0]) && cab.length >= 2) {
        salida.push(<Mitos key={k} tabla={tb} />);
        continue;
      }
      if (/^unidad$/i.test(cab[0]) && /^minutos$/i.test(cab[1] ?? '')) {
        salida.push(<AgendaInteractiva key={k} tabla={tb} ctx={ctx} />);
        continue;
      }
      if (/^variable interactiva$/i.test(cab[0]) && sig?.type === 'paragraph' && bloques[i + 2]?.type === 'code') {
        // Tabla de variables + «Fórmulas originales:» + bloque de código.
        salida.push(<Simulador key={k} tabla={tb} codigo={(bloques[i + 2] as Tokens.Code).text} />);
        salida.push(
          <details key={`${k}f`} className="mt-2 text-[13px] text-muted">
            <summary className="cursor-pointer">Fórmulas de la versión original</summary>
            <pre className="mt-1 overflow-x-auto rounded-xl bg-black/30 p-3 text-[12px]">{(bloques[i + 2] as Tokens.Code).text}</pre>
          </details>,
        );
        i += 2;
        continue;
      }
      salida.push(<Tabla key={k} tabla={tb} />);
      if (/^indicador$/i.test(cab[0]) && cab.slice(1).every((c) => /^\d{4}$/.test(c))) salida.push(<GraficoAnual key={`${k}g`} tabla={tb} />);
      if (/^indicador$/i.test(cab[0]) && tb.rows.some((r) => /g\s*=/.test(r[1]?.text ?? ''))) salida.push(<Efecto key={`${k}e`} tabla={tb} />);
      continue;
    }

    if (t.type === 'list') {
      const l = t as Tokens.List;
      if (l.items.some((it) => it.task)) {
        salida.push(<ListaTareas key={k} lista={l} ctx={ctx} />);
        continue;
      }
      const Tag = l.ordered ? 'ol' : 'ul';
      salida.push(
        <Tag key={k} className={`mt-3 grid gap-1.5 pl-6 text-[16px] leading-relaxed ${l.ordered ? 'list-decimal' : 'list-disc'}`} start={l.ordered && l.start ? Number(l.start) : undefined}>
          {l.items.map((it, n) => (
            <li key={n}>{enLinea(it.tokens.flatMap((x) => ('tokens' in x && x.type === 'text' ? (x.tokens as Token[]) : x.type === 'paragraph' ? (x as Tokens.Paragraph).tokens : [x])))}</li>
          ))}
        </Tag>,
      );
      continue;
    }

    if (t.type === 'blockquote') {
      const q = t as Tokens.Blockquote;
      const esPrompt = ant?.type === 'paragraph' && /prompt/i.test(ant.raw);
      const texto = q.text.trim();
      salida.push(
        <figure key={k} className={`mt-3 rounded-2xl border-l-4 px-4 py-3 ${esPrompt ? 'border-accent bg-accent/10' : 'border-white/25 bg-white/5'}`}>
          <blockquote className="text-[15px] leading-relaxed">
            {q.tokens.map((x, n) => (
              <p key={n} className={n ? 'mt-2' : ''}>
                {x.type === 'paragraph' ? enLinea((x as Tokens.Paragraph).tokens) : decodificar(x.raw)}
              </p>
            ))}
          </blockquote>
          {esPrompt && <CopiarPrompt texto={texto} bloqueado={entregables && hechasEntregables < tareasTotales.length ? `Completa los ${tareasTotales.length} entregables para solicitar el cierre.` : undefined} />}
        </figure>,
      );
      continue;
    }

    if (t.type === 'code') {
      const c = t as Tokens.Code;
      if (c.lang === 'mermaid') salida.push(<Diagrama key={k} codigo={c.text} />);
      else
        salida.push(
          <pre key={k} className="mt-3 overflow-x-auto rounded-xl bg-black/30 p-3 text-[13px]">
            {c.text}
          </pre>,
        );
      continue;
    }
    if (t.type === 'hr') {
      salida.push(<hr key={k} className="my-6 border-white/10" />);
      continue;
    }
    salida.push(
      <p key={k} className="mt-3 whitespace-pre-wrap text-[15px] text-muted">
        {decodificar(t.raw)}
      </p>,
    );
  }

  return (
    <div className="clase">
      {entregables && tareasTotales.length > 0 && (
        <div className="mt-3 rounded-2xl border border-white/10 bg-surface p-3">
          <div className="flex items-baseline justify-between">
            <p className="font-semibold">Entregables confirmados</p>
            <p className="tabular-nums text-muted">
              {hechasEntregables}/{tareasTotales.length} · {Math.round((hechasEntregables / tareasTotales.length) * 100)} %
            </p>
          </div>
          <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Entregables confirmados" aria-valuemin={0} aria-valuemax={tareasTotales.length} aria-valuenow={hechasEntregables}>
            <div className="h-full rounded-full bg-accent" style={{ width: `${(hechasEntregables / tareasTotales.length) * 100}%` }} />
          </div>
          <p className="mt-1.5 text-[12px] text-muted">Marca solo lo que realmente hiciste.</p>
        </div>
      )}
      {salida}
    </div>
  );
}

const claveTarea = (ctx: Contexto, it: Tokens.ListItem) => `check:${claveDe(`${ctx.seccion}|${it.text}`)}`;

function Tabla({ tabla }: { tabla: Tokens.Table }) {
  const alinear = (a: string | null) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');
  return (
    <div className="mt-3 overflow-x-auto rounded-2xl border border-white/10" tabIndex={0} role="region" aria-label="Tabla">
      <table className="w-full min-w-[22rem] border-collapse text-[14px]">
        <thead className="bg-white/5">
          <tr>
            {tabla.header.map((c, n) => (
              <th key={n} scope="col" className={`px-3 py-2 font-semibold ${alinear(tabla.align[n])}`}>
                {enLinea(c.tokens)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tabla.rows.map((r, n) => (
            <tr key={n} className="border-t border-white/10">
              {r.map((c, m) => (
                <td key={m} className={`px-3 py-2 align-top ${alinear(tabla.align[m])} ${m === 0 ? 'font-medium' : ''}`}>
                  {enLinea(c.tokens)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ListaTareas({ lista, ctx }: { lista: Tokens.List; ctx: Contexto }) {
  return (
    <ul className="mt-3 grid gap-1">
      {lista.items.map((it, n) => {
        const clave = claveTarea(ctx, it);
        const hecho = ctx.progreso[clave] === '1';
        const contenido = it.tokens.filter((x) => x.type !== 'checkbox');
        return (
          <li key={n}>
            <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl px-2 py-2 hover:bg-white/5">
              <input type="checkbox" checked={hecho} onChange={() => ctx.marcar(clave, hecho ? null : '1')} className="mt-1 h-5 w-5 shrink-0 accent-[var(--color-accent)]" />
              <span className={`text-[16px] leading-relaxed ${hecho ? 'text-muted' : ''}`}>
                {enLinea(contenido.flatMap((x) => ('tokens' in x && x.tokens ? (x.tokens as Token[]) : [x])))}
              </span>
            </label>
          </li>
        );
      })}
    </ul>
  );
}

function CopiarPrompt({ texto, bloqueado }: { texto: string; bloqueado?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="mt-3">
      <button
        type="button"
        disabled={!!bloqueado}
        onClick={() =>
          void navigator.clipboard.writeText(texto).then(
            () => (setOk(true), setTimeout(() => setOk(false), 2500)),
            () => setOk(false),
          )
        }
        className="min-h-11 rounded-xl bg-accent px-4 text-[15px] font-semibold text-bg disabled:opacity-40"
      >
        {ok ? '✓ Copiado' : '📋 Copiar prompt para ChatGPT o Claude'}
      </button>
      <p className="mt-1.5 text-[12px] text-muted" aria-live="polite">
        {bloqueado ?? 'Pégalo en ChatGPT o Claude para iniciar la práctica. STARK OS no lo envía por su cuenta.'}
      </p>
    </div>
  );
}

// ── Agenda con casillas ───────────────────────────────────────────────────────
function AgendaInteractiva({ tabla, ctx }: { tabla: Tokens.Table; ctx: Contexto }) {
  const filas = tabla.rows.filter((r) => !/^\**total\**$/i.test(r[0].text.trim()));
  const minutos = (r: Tokens.TableCell[]) => Number(r[1].text.replace(/[^\d]/g, '')) || 0;
  const total = filas.reduce((a, r) => a + minutos(r), 0);
  const marcados = filas.filter((_, n) => ctx.progreso[`agenda:${n}`] === '1');
  const suma = marcados.reduce((a, r) => a + minutos(r), 0);
  const colTipo = tabla.header.findIndex((c) => /^tipo$/i.test(c.text.trim()));
  const tipoDe = (r: Tokens.TableCell[]) => (colTipo >= 0 ? (r[colTipo]?.text.trim() ?? '') : '');
  const tipos = colTipo >= 0 ? [...new Set(filas.map(tipoDe).filter(Boolean))] : [];
  const porTipo = tipos.map((t) => ({ t, min: filas.filter((r) => tipoDe(r) === t).reduce((a, r) => a + minutos(r), 0), color: colorTipo(t) }));
  return (
    <div className="mt-3 rounded-2xl border border-white/10 bg-surface">
      {porTipo.length > 0 && (
        <figure className="border-b border-white/10 px-3 py-3" aria-label="Distribución de la clase">
          <div className="flex h-3 overflow-hidden rounded-full" aria-hidden="true">
            {porTipo.map((x) => (
              <span key={x.t} style={{ width: `${total ? (x.min / total) * 100 : 0}%`, background: x.color }} />
            ))}
          </div>
          <figcaption className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
            {porTipo.map((x) => (
              <span key={x.t} className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm" style={{ background: x.color }} aria-hidden="true" />
                {x.t}: <strong className="tabular-nums">{x.min} min</strong>
                <span className="text-muted">({total ? Math.round((x.min / total) * 100) : 0} %)</span>
              </span>
            ))}
          </figcaption>
        </figure>
      )}
      <ul>
        {filas.map((r, n) => {
          const hecho = ctx.progreso[`agenda:${n}`] === '1';
          return (
            <li key={n} className="border-t border-white/5 first:border-t-0">
              <label className="flex min-h-12 cursor-pointer items-center gap-3 px-3 py-2">
                <input type="checkbox" checked={hecho} onChange={() => ctx.marcar(`agenda:${n}`, hecho ? null : '1')} className="h-5 w-5 shrink-0 accent-[var(--color-accent)]" />
                <span className={`flex-1 text-[15px] ${hecho ? 'text-muted line-through' : ''}`}>{enLinea(r[0].tokens)}</span>
                <span className="shrink-0 text-right text-[13px] tabular-nums text-muted">
                  {minutos(r)} min{r[2]?.text.trim() && colTipo !== 2 ? ` · ${r[2].text.trim()}` : ''}
                  {tipoDe(r) && (
                    <span className="ml-1.5 inline-block rounded-full px-1.5 py-px text-[11px] font-semibold text-bg" style={{ background: colorTipo(tipoDe(r)) }}>
                      {tipoDe(r)}
                    </span>
                  )}
                </span>
              </label>
            </li>
          );
        })}
      </ul>
      <div className="border-t border-white/10 px-3 py-2.5">
        <div className="flex items-baseline justify-between text-[14px]">
          <span className="font-semibold">Bloques confirmados</span>
          <span className="tabular-nums text-muted">
            {suma} de {total} min · {total ? Math.round((suma / total) * 100) : 0} %
          </span>
        </div>
        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
          <div className="h-full rounded-full bg-accent" style={{ width: `${total ? (suma / total) * 100 : 0}%` }} />
        </div>
        <p className="mt-1.5 text-[12px] text-muted">Minutos planificados de los bloques que marcaste; no es tiempo medido. El tiempo real lo registra el Pomodoro.</p>
      </div>
    </div>
  );
}

// ── Selector 15/30/60 s ───────────────────────────────────────────────────────
function SelectorDuracion({ opciones }: { opciones: { s: string; texto: Token[] }[] }) {
  const [sel, setSel] = useState(opciones.find((o) => o.s === '30')?.s ?? opciones[0].s);
  const actual = opciones.find((o) => o.s === sel)!;
  return (
    <div className="mt-3 rounded-2xl border border-white/10 bg-surface p-3">
      <div role="tablist" aria-label="Duración de la intervención" className="grid gap-1 rounded-xl bg-bg/60 p-1" style={{ gridTemplateColumns: `repeat(${opciones.length}, 1fr)` }}>
        {opciones.map((o) => (
          <button key={o.s} role="tab" type="button" aria-selected={sel === o.s} onClick={() => setSel(o.s)} className={`min-h-10 rounded-lg text-[14px] font-semibold ${sel === o.s ? 'bg-accent text-bg' : 'text-ink/80'}`}>
            {o.s} s
          </button>
        ))}
      </div>
      <p className="mt-3 text-[16px] leading-relaxed" role="tabpanel">
        {enLinea(actual.texto)}
      </p>
    </div>
  );
}

// ── Diagramas (Mermaid «flowchart» simple, dibujado con componentes) ──────────
interface Nodo {
  id: string;
  etiqueta: string;
}
export function analizarFlujo(codigo: string): { nodos: Nodo[]; aristas: { de: string; a: string; tipo: 'flecha' | 'linea' | 'punteada' }[] } {
  const nodos = new Map<string, string>();
  const aristas: { de: string; a: string; tipo: 'flecha' | 'linea' | 'punteada' }[] = [];
  const nodo = (txt: string) => {
    const m = /^\s*([A-Za-z0-9_]+)\s*(?:\[(.*)\]|\((.*)\)|\{(.*)\})?\s*$/.exec(txt);
    if (!m) return null;
    const etiqueta = (m[2] ?? m[3] ?? m[4] ?? '').replace(/^["']|["']$/g, '').trim();
    if (etiqueta || !nodos.has(m[1])) nodos.set(m[1], etiqueta || nodos.get(m[1]) || m[1]);
    return m[1];
  };
  for (const linea of codigo.split('\n').slice(1)) {
    const l = linea.trim();
    if (!l || l.startsWith('%%')) continue;
    const partes = l.split(/\s*(-\.->|-->|---)\s*/);
    if (partes.length === 1) {
      nodo(l);
      continue;
    }
    for (let i = 0; i + 2 < partes.length; i += 2) {
      const de = nodo(partes[i]);
      const a = nodo(partes[i + 2]);
      if (de && a) aristas.push({ de, a, tipo: partes[i + 1] === '-->' ? 'flecha' : partes[i + 1] === '---' ? 'linea' : 'punteada' });
    }
  }
  return { nodos: [...nodos].map(([id, etiqueta]) => ({ id, etiqueta })), aristas };
}

function Diagrama({ codigo }: { codigo: string }) {
  const { nodos, aristas } = useMemo(() => analizarFlujo(codigo), [codigo]);
  // Niveles por el camino más largo desde los nodos de origen.
  const nivel = new Map<string, number>(nodos.map((n) => [n.id, 0]));
  for (let vuelta = 0; vuelta < nodos.length; vuelta++)
    for (const e of aristas) if ((nivel.get(e.a) ?? 0) < (nivel.get(e.de) ?? 0) + 1) nivel.set(e.a, (nivel.get(e.de) ?? 0) + 1);
  const filas: Nodo[][] = [];
  for (const n of nodos) (filas[nivel.get(n.id)!] ??= []).push(n);
  const etiqueta = (id: string) => nodos.find((n) => n.id === id)?.etiqueta ?? id;
  return (
    <figure className="mt-4 rounded-2xl border border-white/10 bg-surface p-3" aria-label="Diagrama">
      <div className="grid gap-1">
        {filas.filter(Boolean).map((fila, n) => (
          <Fragment key={n}>
            {n > 0 && (
              <p className="text-center text-[18px] leading-none text-accent" aria-hidden="true">
                ↓
              </p>
            )}
            <div className="flex flex-wrap justify-center gap-2">
              {fila.map((nd) => {
                const [titulo, ...resto] = nd.etiqueta.split(':');
                return (
                  <div key={nd.id} className="min-w-[8rem] max-w-[17rem] flex-1 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-center">
                    <p className="text-[14px] font-semibold leading-snug">{titulo.trim()}</p>
                    {resto.length > 0 && <p className="mt-0.5 text-[12px] leading-snug text-muted">{resto.join(':').trim()}</p>}
                  </div>
                );
              })}
            </div>
          </Fragment>
        ))}
      </div>
      <details className="mt-3 text-[13px] text-muted">
        <summary className="cursor-pointer">Ver relaciones en texto</summary>
        <ul className="mt-1 list-disc pl-5">
          {aristas.map((e, n) => (
            <li key={n}>
              {etiqueta(e.de)} {e.tipo === 'flecha' ? '→' : e.tipo === 'punteada' ? '⇢ (cuestiona)' : '—'} {etiqueta(e.a)}
            </li>
          ))}
        </ul>
      </details>
    </figure>
  );
}

// ── Gráfico anual (tabla Indicador | 2024 | 2025 | 2026) ──────────────────────
const numero = (s: string) => {
  const t = s.replace(/[S/\s]/g, '').replace(/,/g, '');
  const n = Number(t.replace('%', ''));
  return Number.isFinite(n) ? n : null;
};
const corto = (n: number) => (Math.abs(n) >= 1e6 ? `${(n / 1e6).toFixed(2)} M` : Math.abs(n) >= 1e3 ? `${Math.round(n / 1e3)} mil` : String(n));

function GraficoAnual({ tabla }: { tabla: Tokens.Table }) {
  const anios = tabla.header.slice(1).map((c) => c.text.trim());
  const moneda = tabla.rows.filter((r) => /S\//.test(r[1]?.text ?? '') || /^(ingresos|costos)/i.test(r[0].text)).slice(0, 2);
  const pct = tabla.rows.find((r) => /%/.test(r[1]?.text ?? ''));
  if (moneda.length < 1) return null;
  const series = moneda.map((r, n) => ({ nombre: r[0].text.replace(/\*/g, ''), color: n ? 'var(--arc-p2)' : 'var(--color-accent)', valores: r.slice(1).map((c) => numero(c.text) ?? 0) }));
  const max = Math.max(...series.flatMap((s) => s.valores), 1);
  return (
    <figure className="mt-3 rounded-2xl border border-white/10 bg-surface p-3">
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
        {series.map((s) => (
          <span key={s.nombre} className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} aria-hidden="true" />
            {s.nombre}
          </span>
        ))}
      </figcaption>
      <div className="mt-3 grid h-44 items-end gap-4" style={{ gridTemplateColumns: `repeat(${anios.length}, 1fr)` }}>
        {anios.map((a, i) => (
          <div key={a} className="flex h-full items-end justify-center gap-[2px]">
            {series.map((s) => (
              <div key={s.nombre} className="flex h-full w-1/3 max-w-10 flex-col justify-end" title={`${s.nombre} ${a}: S/${s.valores[i].toLocaleString('es-PE')}`}>
                <span className="mb-1 text-center text-[10px] tabular-nums text-muted">{corto(s.valores[i])}</span>
                <span className="block rounded-t-[4px]" style={{ height: `${(s.valores[i] / max) * 78}%`, background: s.color }} aria-hidden="true" />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="mt-1 grid gap-4 text-center text-[12px] text-muted" style={{ gridTemplateColumns: `repeat(${anios.length}, 1fr)` }} aria-hidden="true">
        {anios.map((a, i) => (
          <span key={a}>
            {a}
            {pct && <span className="block font-semibold text-ink">Margen {pct[i + 1]?.text}</span>}
          </span>
        ))}
      </div>
      <p className="sr-only">
        {series.map((s) => `${s.nombre}: ${anios.map((a, i) => `${a} S/${s.valores[i].toLocaleString('es-PE')}`).join(', ')}.`).join(' ')}
      </p>
    </figure>
  );
}

const colorTipo = (t: string) =>
  /teor/i.test(t) ? 'var(--color-accent)' : /pr[aá]ct/i.test(t) ? '#f5b544' : /descanso/i.test(t) ? 'rgba(255,255,255,0.35)' : '#9b8cff';

// ── Evidencia: varios tamaños de efecto con su intervalo (forest plot) ───────
function Evidencia({ tabla }: { tabla: Tokens.Table }) {
  const cab = tabla.header.map((c) => c.text.trim());
  const iEf = cab.findIndex((c) => /^efecto/i.test(c));
  const iIc = cab.findIndex((c) => /^IC\b/i.test(c));
  const filas = tabla.rows
    .map((r) => {
      const g = Number(/(-?\d+(?:\.\d+)?)/.exec(r[iEf]?.text.replace(',', '.') ?? '')?.[1]);
      const ic = /(-?\d+(?:\.\d+)?)\s*[–-]\s*(-?\d+(?:\.\d+)?)/.exec(r[iIc]?.text.replace(/,/g, '.') ?? '');
      return { r, g, lo: ic ? Number(ic[1]) : NaN, hi: ic ? Number(ic[2]) : NaN };
    })
    .filter((f) => Number.isFinite(f.g) && Number.isFinite(f.lo) && Number.isFinite(f.hi));
  if (!filas.length) return <Tabla tabla={tabla} />;
  const min = Math.min(0, ...filas.map((f) => f.lo));
  const max = Math.max(1, Math.ceil(Math.max(...filas.map((f) => f.hi)) * 4) / 4);
  const x = (v: number) => `${((v - min) / (max - min)) * 100}%`;
  const marcas = [min, ...[0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].filter((m) => m > min && m <= max)];
  return (
    <figure className="mt-3 rounded-2xl border border-white/10 bg-surface p-3">
      <figcaption className="text-[13px] text-muted">Tamaño del efecto (punto) e intervalo de confianza del 95 % (línea)</figcaption>
      <ul className="mt-3 grid gap-3">
        {filas.map((f, n) => (
          <li key={n}>
            <div className="flex items-baseline justify-between gap-3 text-[14px]">
              <span className="min-w-0">{enLinea(f.r[0].tokens)}</span>
              <span className="shrink-0 font-semibold tabular-nums">{f.r[iEf].text.trim()}</span>
            </div>
            <div className="relative mx-1 mt-1 h-5" role="img" aria-label={`${textoPlano(f.r[0].tokens)}: ${f.g}, intervalo de ${f.lo} a ${f.hi}`}>
              <div className="absolute inset-x-0 top-1/2 border-t border-white/10" />
              <div className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-accent/70" style={{ left: x(f.lo), width: `calc(${x(f.hi)} - ${x(f.lo)})` }} />
              <div className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg bg-accent" style={{ left: x(f.g) }} />
            </div>
          </li>
        ))}
      </ul>
      <div className="relative mx-1 mt-1 h-4 border-t border-white/20 text-[11px] text-muted" aria-hidden="true">
        {marcas.map((m) => (
          <span key={m} className="absolute -translate-x-1/2 pt-0.5" style={{ left: x(m) }}>
            {m}
          </span>
        ))}
      </div>
      <p className="mt-3 text-[12px] text-muted">Un tamaño del efecto no es un porcentaje de mejora. Valores cercanos a 0.2 se consideran pequeños, a 0.5 moderados y a 0.8 grandes (convención de Cohen).</p>
      <details className="mt-2 text-[13px]">
        <summary className="cursor-pointer text-muted">Ver los datos en tabla</summary>
        <Tabla tabla={tabla} />
      </details>
    </figure>
  );
}

// ── Fichas de recursos: libros, podcasts, videos, lecturas y cursos ──────────
const ICONO_RECURSO: [RegExp, string][] = [
  [/libro/i, '📘'],
  [/podcast/i, '🎧'],
  [/video|conferencia|clase grabada|charla/i, '🎬'],
  [/curso/i, '🎓'],
  [/art[ií]culo cient|investigaci|metaan|estudio/i, '🔬'],
  [/lectura|art[ií]culo|gu[ií]a|informe|est[aá]ndar/i, '📄'],
];
function Recursos({ tabla }: { tabla: Tokens.Table }) {
  const cab = tabla.header.map((c) => c.text.trim());
  const iTipo = cab.findIndex((c) => /^tipo$/i.test(c));
  return (
    <ul className="mt-3 grid gap-2 sm:grid-cols-2">
      {tabla.rows.map((r, n) => {
        const tipo = r[iTipo]?.text.trim() ?? '';
        const icono = ICONO_RECURSO.find(([re]) => re.test(tipo))?.[1] ?? '📌';
        return (
          <li key={n} className="rounded-2xl border border-white/10 bg-surface p-3">
            <p className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted">
              <span aria-hidden="true">{icono} </span>
              {tipo}
            </p>
            <p className="mt-1 text-[15px] font-semibold leading-snug">{enLinea(r[0].tokens)}</p>
            <dl className="mt-1.5 grid gap-0.5 text-[13px]">
              {r.map((c, m) =>
                m === 0 || m === iTipo || !c.text.trim() ? null : (
                  <div key={m} className="flex gap-1.5">
                    <dt className="shrink-0 text-muted">{cab[m]}:</dt>
                    <dd className="min-w-0">{enLinea(c.tokens)}</dd>
                  </div>
                ),
              )}
            </dl>
          </li>
        );
      })}
    </ul>
  );
}

// ── Mitos frente a evidencia ─────────────────────────────────────────────────
function Mitos({ tabla }: { tabla: Tokens.Table }) {
  const cab = tabla.header.map((c) => c.text.trim());
  return (
    <ul className="mt-3 grid gap-2">
      {tabla.rows.map((r, n) => (
        <li key={n} className="overflow-hidden rounded-2xl border border-white/10 bg-surface">
          <p className="flex gap-2 border-b border-white/10 bg-[var(--arc-p3)]/10 px-3 py-2 text-[14px]">
            <span aria-hidden="true">✗</span>
            <span>
              <span className="sr-only">{cab[0]}: </span>
              {enLinea(r[0].tokens)}
            </span>
          </p>
          <div className="px-3 py-2 text-[14px]">
            {r.slice(1).map((c, m) => (
              <p key={m} className={m ? 'mt-1 text-[13px] text-muted' : 'flex gap-2'}>
                {m === 0 && <span aria-hidden="true" className="text-accent">✓</span>}
                <span>
                  {m > 0 && <span className="font-semibold">{cab[m + 1]}: </span>}
                  {m === 0 && <span className="sr-only">{cab[1]}: </span>}
                  {enLinea(c.tokens)}
                </span>
              </p>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

// ── Tamaño del efecto con intervalo de confianza ──────────────────────────────
function Efecto({ tabla }: { tabla: Tokens.Table }) {
  const fila = (re: RegExp) => tabla.rows.find((r) => re.test(r[0].text))?.[1]?.text ?? '';
  const g = Number(/g\s*=\s*([\d.]+)/.exec(fila(/efecto/i))?.[1]);
  const ic = /([\d.]+)\s*[–-]\s*([\d.]+)/.exec(fila(/^IC\b/i));
  if (!Number.isFinite(g) || !ic) return null;
  const [lo, hi] = [Number(ic[1]), Number(ic[2])];
  const x = (v: number) => `${Math.min(100, Math.max(0, v * 100))}%`;
  return (
    <figure className="mt-3 rounded-2xl border border-white/10 bg-surface p-3">
      <figcaption className="text-[13px] text-muted">Tamaño del efecto (g de Hedges) e intervalo de confianza del 95 %</figcaption>
      <div className="relative mx-2 mt-6 h-10" role="img" aria-label={`g = ${g}, intervalo de confianza del 95 % entre ${lo} y ${hi}`}>
        <div className="absolute inset-x-0 top-1/2 border-t border-white/20" />
        {[0, 0.25, 0.5, 0.75, 1].map((t) => (
          <span key={t} className="absolute top-1/2 -translate-x-1/2 pt-3 text-[11px] text-muted" style={{ left: x(t) }}>
            {t}
          </span>
        ))}
        <div className="absolute top-1/2 h-[3px] -translate-y-1/2 rounded-full bg-accent" style={{ left: x(lo), width: `${(hi - lo) * 100}%` }} />
        <div className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg bg-accent" style={{ left: x(g) }} />
        <span className="absolute -top-5 -translate-x-1/2 text-[12px] font-semibold" style={{ left: x(g) }}>
          {g}
        </span>
      </div>
      <p className="mt-5 text-[12px] text-muted">El tamaño del efecto no es un porcentaje de mejora.</p>
    </figure>
  );
}

// ── Simulador de decisión ─────────────────────────────────────────────────────
/** Intérprete aritmético mínimo: números, variables, + − × ÷ y paréntesis. Nada más. */
export function evaluar(expr: string, vars: Record<string, number>): number {
  const toks = expr.match(/\d+(?:\.\d+)?|[A-Za-z_]\w*|[-+*/()]/g) ?? [];
  if (toks.join('') !== expr.replace(/\s+/g, '')) throw new Error('Expresión no permitida');
  let i = 0;
  const prim = (): number => {
    const t = toks[i++];
    if (t === '(') {
      const v = suma();
      i++;
      return v;
    }
    if (t === '-') return -prim();
    if (/^\d/.test(t)) return Number(t);
    if (t in vars) return vars[t];
    throw new Error(`Variable desconocida: ${t}`);
  };
  const prod = (): number => {
    let v = prim();
    while (toks[i] === '*' || toks[i] === '/') v = toks[i++] === '*' ? v * prim() : v / prim();
    return v;
  };
  const suma = (): number => {
    let v = prod();
    while (toks[i] === '+' || toks[i] === '-') v = toks[i++] === '+' ? v + prod() : v - prod();
    return v;
  };
  const r = suma();
  if (i !== toks.length) throw new Error('Expresión incompleta');
  return r;
}

function Simulador({ tabla, codigo }: { tabla: Tokens.Table; codigo: string }) {
  const formulas = [...codigo.matchAll(/name:\s*'([^']+)'\s*,\s*value:\s*([^}]+?)\s*\}/g)].map((m) => ({ nombre: m[1], expr: m[2] }));
  // Las variables de las fórmulas se asignan, en orden de aparición, a las filas de la tabla.
  const nombres = [...new Set(formulas.flatMap((f) => f.expr.match(/[A-Za-z_]\w*/g) ?? []))];
  const filas = tabla.rows.map((r, n) => ({
    var: nombres[n],
    etiqueta: r[0].text,
    inicial: numero(r[1].text) ?? 0,
    min: numero(r[2].text) ?? 0,
    max: numero(r[3].text) ?? 0,
    paso: numero(r[4].text) ?? 1,
  }));
  const iniciales = Object.fromEntries(filas.map((f) => [f.var, f.inicial]));
  const [vals, setVals] = useState<Record<string, number>>(iniciales);
  let resultados: { nombre: string; valor: number }[] = [];
  let falla = '';
  try {
    resultados = formulas.map((f) => ({ nombre: f.nombre, valor: evaluar(f.expr, vals) }));
  } catch (e) {
    falla = e instanceof Error ? e.message : 'Fórmula no válida';
  }
  if (!formulas.length || filas.some((f) => !f.var)) return null;
  const maxAbs = Math.max(1, ...resultados.map((r) => Math.abs(r.valor)));
  const sol = (n: number) => `${n < 0 ? '−' : ''}S/${Math.abs(n).toLocaleString('es-PE')}`;
  return (
    <div className="mt-3 rounded-2xl border border-accent/30 bg-surface p-3">
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Founder Decision Simulator</p>
      <div className="mt-2 grid gap-3">
        {filas.map((f) => (
          <label key={f.var} className="block">
            <span className="flex items-baseline justify-between text-[14px]">
              <span>{f.etiqueta}</span>
              <span className="font-semibold tabular-nums">{sol(vals[f.var])}</span>
            </span>
            <input type="range" min={f.min} max={f.max} step={f.paso} value={vals[f.var]} onChange={(e) => setVals({ ...vals, [f.var]: Number(e.target.value) })} className="mt-1 w-full accent-[var(--color-accent)]" />
          </label>
        ))}
      </div>
      <p className="mt-4 text-[13px] font-semibold">Contribución incremental simplificada del primer año</p>
      {falla ? (
        <p className="mt-2 text-[13px] text-[var(--arc-p3)]">No se pudo calcular: {falla}</p>
      ) : (
        <ul className="mt-2 grid gap-2" aria-live="polite">
          {resultados.map((r) => (
            <li key={r.nombre}>
              <div className="flex items-baseline justify-between text-[14px]">
                <span>{r.nombre}</span>
                <span className="font-semibold tabular-nums">{sol(r.valor)}</span>
              </div>
              <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
                <div className="h-full rounded-full" style={{ width: `${(Math.abs(r.valor) / maxAbs) * 100}%`, background: r.valor < 0 ? 'var(--arc-p3)' : 'var(--color-accent)' }} />
              </div>
            </li>
          ))}
        </ul>
      )}
      <button type="button" onClick={() => setVals(iniciales)} className="mt-3 min-h-10 rounded-xl border border-white/15 px-3 text-[14px] font-semibold">
        Restablecer supuestos
      </button>
      <p className="mt-2 text-[12px] text-muted">No es una valoración empresarial ni un flujo de caja descontado.</p>
    </div>
  );
}
