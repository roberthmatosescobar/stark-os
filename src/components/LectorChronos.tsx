// Chronos 0.32 · Lector del libro completo, con las opciones del Kindle:
// cinco colores de resaltado (aguamarina, rosa, naranja, amarillo, verde), color de página (blanco, sepia, menta, negro
// o según el tema del sistema), fuente, márgenes, interlineado, temas guardados y el progreso de lectura abajo
// (ubicación, tiempo restante en el capítulo o en el libro) con el porcentaje a la derecha.
// El texto llega como bloques de texto plano y se dibuja con nodos de texto de React: nunca se inserta HTML.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { chronos, COLORES, NOMBRE_COLOR, porcentajeLeido, rangosEnBloque, tramos, uid, type Bloque, type Color, type Resaltado, type TextoLibro } from '../lib/chronos';
import { conCursivas, TONO_COLOR } from '../../worker/chronos-lector';
import { BuscarObra } from './BuscarObra';

// ── Ajustes (se guardan solo en este navegador) ──────────────────────────────
export type Pagina = 'blanco' | 'sepia' | 'menta' | 'negro';
export type InfoProgreso = 'ubicacion' | 'capitulo' | 'libro' | 'ninguno';
export interface AjustesLector {
  pagina: Pagina;
  sistema: boolean;
  fuente: keyof typeof FUENTES;
  tamano: number;
  negrita: boolean;
  margen: 'estrecho' | 'normal' | 'ancho';
  interlineado: 'compacto' | 'normal' | 'amplio';
  alineacion: 'justificado' | 'izquierda';
  info: InfoProgreso;
  porcentaje: boolean;
  reloj: boolean;
}
export const PAGINAS: Record<Pagina, { nombre: string; fondo: string; texto: string; suave: string; oscuro: boolean }> = {
  blanco: { nombre: 'Blanco', fondo: '#FFFFFF', texto: '#1A1A1A', suave: '#6B6B6B', oscuro: false },
  sepia: { nombre: 'Sepia', fondo: '#FBF0DA', texto: '#5B4636', suave: '#8A7563', oscuro: false },
  menta: { nombre: 'Menta', fondo: '#C5E6D3', texto: '#1F2D25', suave: '#4E6357', oscuro: false },
  negro: { nombre: 'Negro', fondo: '#000000', texto: '#D9D9D9', suave: '#8C8C8C', oscuro: true },
};
export const FUENTES = {
  serif: { nombre: 'Serif', pila: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif" },
  georgia: { nombre: 'Georgia', pila: 'Georgia, serif' },
  sans: { nombre: 'Sans', pila: "-apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif" },
  avenir: { nombre: 'Avenir', pila: "'Avenir Next', Avenir, 'Segoe UI', sans-serif" },
} as const;
const MARGEN = { estrecho: 14, normal: 26, ancho: 44 } as const;
const INTERLINEADO = { compacto: 1.35, normal: 1.6, amplio: 1.9 } as const;
const NOMBRE_INFO: Record<InfoProgreso, string> = {
  ubicacion: 'Ubicación en el libro',
  capitulo: 'Tiempo restante en el capítulo',
  libro: 'Tiempo restante en el libro',
  ninguno: 'Ninguno',
};
export const AJUSTES_BASE: AjustesLector = {
  pagina: 'blanco', sistema: false, fuente: 'serif', tamano: 19, negrita: false, margen: 'normal', interlineado: 'normal', alineacion: 'justificado', info: 'capitulo', porcentaje: true, reloj: false,
};
const TEMAS_BASE: { nombre: string; ajustes: Partial<AjustesLector> }[] = [
  { nombre: 'Estándar', ajustes: { fuente: 'serif', tamano: 19, negrita: false, margen: 'normal', interlineado: 'normal', alineacion: 'justificado' } },
  { nombre: 'Compacto', ajustes: { fuente: 'serif', tamano: 16, negrita: false, margen: 'estrecho', interlineado: 'compacto', alineacion: 'justificado' } },
  { nombre: 'Baja visión', ajustes: { fuente: 'sans', tamano: 26, negrita: true, margen: 'normal', interlineado: 'amplio', alineacion: 'izquierda' } },
];
const CLAVE_AJUSTES = 'chronos-lector-ajustes';
const CLAVE_TEMAS = 'chronos-lector-temas';
const CLAVE_VELOCIDAD = 'chronos-lector-velocidad';
const leerLocal = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    return v ? { ...(d as object), ...JSON.parse(v) } : d;
  } catch {
    return d;
  }
};
const leerLista = <T,>(k: string): T[] => {
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
};
const guardarLocal = (k: string, v: unknown) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
  } catch {
    /* sin almacenamiento: los ajustes duran esta visita */
  }
};

/** Página efectiva: si sigue al sistema, blanco o negro según el modo del iPhone. */
export function paginaEfectiva(a: Pick<AjustesLector, 'pagina' | 'sistema'>, oscuroSistema: boolean): Pagina {
  return a.sistema ? (oscuroSistema ? 'negro' : 'blanco') : a.pagina;
}

/** Ubicación al estilo Kindle: una cada 150 caracteres (aproximada; el Kindle usa una unidad parecida). */
export const ubicacion = (caracteres: number) => Math.floor(caracteres / 150) + 1;

/** Minutos que faltan según tu velocidad medida (caracteres por minuto). Sin medición suficiente, null. */
export function minutosRestantes(caracteres: number, velocidad: { chars: number; ms: number }): number | null {
  if (velocidad.ms < 3 * 60_000 || velocidad.chars < 2000) return null;
  const porMin = velocidad.chars / (velocidad.ms / 60_000);
  return Math.max(1, Math.round(caracteres / porMin));
}
const formatoMin = (m: number) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`);

// ── Selección → (bloque, desplazamiento) ─────────────────────────────────────
function puntoEn(nodo: Node, off: number): { b: number; o: number } | null {
  const el = (nodo.nodeType === 1 ? (nodo as Element) : nodo.parentElement)?.closest<HTMLElement>('[data-b]');
  if (!el) return null;
  const r = document.createRange();
  r.selectNodeContents(el);
  try {
    r.setEnd(nodo, off);
  } catch {
    return null;
  }
  return { b: Number(el.dataset.b), o: r.toString().length };
}

type Sel = { b: number; ini: number; b2: number; fin: number; texto: string };

export function LectorChronos({ id, cerrar, inicio }: { id: string; cerrar: () => void; inicio?: { n: number; b: number } }) {
  const [t, setT] = useState<TextoLibro | null>(null);
  const [error, setError] = useState('');
  const [n, setN] = useState(0);
  const [cap, setCap] = useState<{ n: number; titulo: string; bloques: Bloque[] } | null>(null);
  const [res, setRes] = useState<Resaltado[]>([]);
  const [aj, setAj] = useState<AjustesLector>(() => leerLocal(CLAVE_AJUSTES, AJUSTES_BASE));
  const [temas, setTemas] = useState<{ nombre: string; ajustes: Partial<AjustesLector> }[]>(() => leerLista(CLAVE_TEMAS));
  const [oscuroSis, setOscuroSis] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches);
  const [panel, setPanel] = useState<null | 'ajustes' | 'indice' | 'resaltados'>(null);
  const [pestana, setPestana] = useState<'fuente' | 'diseno' | 'temas' | 'mas'>('fuente');
  const [barras, setBarras] = useState(true);
  const [sel, setSel] = useState<Sel | null>(null);
  const [abierto, setAbierto] = useState<Resaltado | null>(null);
  const [bloqueActual, setBloqueActual] = useState(0);
  const [aviso, setAviso] = useState('');
  const [filtro, setFiltro] = useState<Color | 'todos'>('todos');
  const [obra, setObra] = useState<Sel | null>(null);
  const [velocidad, setVelocidad] = useState<{ chars: number; ms: number }>(() => leerLocal(CLAVE_VELOCIDAD, { chars: 0, ms: 0 }));
  const [ahora, setAhora] = useState(() => new Date());
  const caja = useRef<HTMLDivElement>(null);
  const irABloque = useRef<number | null>(null);
  const ultimo = useRef<{ pos: number; t: number } | null>(null);

  useEffect(() => guardarLocal(CLAVE_AJUSTES, aj), [aj]);
  useEffect(() => {
    if (!aviso) return;
    const x = setTimeout(() => setAviso(''), 2500);
    return () => clearTimeout(x);
  }, [aviso]);
  useEffect(() => guardarLocal(CLAVE_TEMAS, temas), [temas]);
  useEffect(() => guardarLocal(CLAVE_VELOCIDAD, velocidad), [velocidad]);
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const m = matchMedia('(prefers-color-scheme: dark)');
    const f = () => setOscuroSis(m.matches);
    m.addEventListener?.('change', f);
    return () => m.removeEventListener?.('change', f);
  }, []);
  useEffect(() => {
    const i = setInterval(() => setAhora(new Date()), 30_000);
    return () => clearInterval(i);
  }, []);
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  // Carga del índice, la posición guardada y los resaltados.
  useEffect(() => {
    chronos
      .texto(id)
      .then((x) => {
        setT(x);
        setRes(x.resaltados);
        const p = inicio && inicio.n < x.indice.length ? inicio : x.posicion && x.posicion.n < x.indice.length ? x.posicion : null;
        setN(p?.n ?? 0);
        irABloque.current = p?.b ?? 0;
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'No pude abrir el libro.'));
  }, [id, inicio]);
  useEffect(() => {
    if (!t?.indice.length) return;
    setCap(null);
    chronos
      .capitulo(id, n)
      .then(setCap)
      .catch((e) => setError(e instanceof Error ? e.message : 'No pude abrir ese capítulo.'));
  }, [id, n, t]);
  useEffect(() => {
    if (!cap || !caja.current) return;
    const b = irABloque.current ?? 0;
    irABloque.current = null;
    requestAnimationFrame(() => {
      const el = caja.current?.querySelector<HTMLElement>(`[data-b="${b}"]`);
      if (el && b > 0) caja.current!.scrollTop = el.offsetTop - 12;
      else caja.current!.scrollTop = 0;
      setBloqueActual(b);
    });
  }, [cap]);

  const caracteres = useMemo(() => t?.indice.map((c) => c.caracteres) ?? [], [t]);
  const total = caracteres.reduce((a, c) => a + c, 0);
  const antesCap = caracteres.slice(0, n).reduce((a, c) => a + c, 0);
  const enCap = cap ? cap.bloques.slice(0, bloqueActual).reduce((a, x) => a + x.x.length, 0) : 0;
  const pct = porcentajeLeido(caracteres, n, bloqueActual, cap?.bloques ?? null);

  // Posición: el primer bloque visible; se guarda con una pausa para no llamar en cada movimiento.
  const guardar = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alMover = useCallback(() => {
    const c = caja.current;
    if (!c || !cap) return;
    const arriba = c.scrollTop;
    let b = 0;
    for (const el of Array.from(c.querySelectorAll<HTMLElement>('[data-b]'))) {
      if (el.offsetTop + el.offsetHeight > arriba + 8) {
        b = Number(el.dataset.b);
        break;
      }
    }
    setBloqueActual(b);
    const pos = antesCap + cap.bloques.slice(0, b).reduce((a, x) => a + x.x.length, 0);
    const ya = Date.now();
    if (ultimo.current) {
      const dt = ya - ultimo.current.t, dc = pos - ultimo.current.pos;
      // Solo cuenta lectura hacia adelante, sin saltos ni pausas largas.
      if (dc > 0 && dc < 6000 && dt > 0 && dt < 120_000) setVelocidad((v) => ({ chars: v.chars + dc, ms: v.ms + dt }));
    }
    ultimo.current = { pos, t: ya };
    if (guardar.current) clearTimeout(guardar.current);
    guardar.current = setTimeout(() => void chronos.posicion(id, n, b).catch(() => undefined), 1200);
  }, [cap, antesCap, id, n]);

  // Selección de texto → barra de colores.
  useEffect(() => {
    const f = () => {
      const s = document.getSelection();
      if (!s || s.isCollapsed || !s.rangeCount || !caja.current) return setSel(null);
      const r = s.getRangeAt(0);
      if (!caja.current.contains(r.commonAncestorContainer)) return setSel(null);
      const a = puntoEn(r.startContainer, r.startOffset), z = puntoEn(r.endContainer, r.endOffset);
      if (!a || !z || !cap) return setSel(null);
      if (z.b < a.b || (z.b === a.b && z.o <= a.o)) return setSel(null);
      const texto = s.toString().trim();
      if (!texto) return setSel(null);
      setSel({ b: a.b, ini: a.o, b2: z.b, fin: Math.min(z.o, cap.bloques[z.b]?.x.length ?? z.o), texto });
    };
    document.addEventListener('selectionchange', f);
    return () => document.removeEventListener('selectionchange', f);
  }, [cap]);

  async function resaltar(color: Color, nota?: string) {
    if (!sel || !cap) return;
    const r = { cliente_id: uid(), n: cap.n, b: sel.b, ini: sel.ini, b2: sel.b2, fin: sel.fin, color, ...(nota ? { nota } : {}) };
    try {
      const x = await chronos.resaltar(id, r);
      setRes((rs) => [...rs.filter((y) => y.id !== x.resaltado.id), x.resaltado]);
      document.getSelection()?.removeAllRanges();
      setSel(null);
      setAviso(`Resaltado en ${NOMBRE_COLOR[color].toLowerCase()}.`);
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No pude guardar el resaltado.');
    }
  }
  async function editar(r: Resaltado, b: { color?: Color; nota?: string | null; borrar?: boolean }) {
    try {
      const x = await chronos.editarResaltado(r.id, b);
      if (b.borrar) setRes((rs) => rs.filter((y) => y.id !== r.id));
      else if (x.resaltado) setRes((rs) => rs.map((y) => (y.id === r.id ? x.resaltado! : y)));
      setAbierto(b.borrar ? null : (x.resaltado ?? null));
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No pude cambiar el resaltado.');
    }
  }
  function ir(nuevo: number, b = 0) {
    if (!t || nuevo < 0 || nuevo >= t.indice.length) return;
    irABloque.current = b;
    ultimo.current = null;
    if (nuevo === n && cap) {
      const el = caja.current?.querySelector<HTMLElement>(`[data-b="${b}"]`);
      if (el && caja.current) caja.current.scrollTop = el.offsetTop - 12;
    } else setN(nuevo);
    setPanel(null);
    void chronos.posicion(id, nuevo, b).catch(() => undefined);
  }

  const pag = PAGINAS[paginaEfectiva(aj, oscuroSis)];
  const deCap = useMemo(() => res.filter((r) => r.n === n), [res, n]);
  const restanteCap = cap ? cap.bloques.reduce((a, x) => a + x.x.length, 0) - enCap : 0;
  const restanteLibro = total - antesCap - enCap;
  const infoIzq = (() => {
    if (aj.info === 'ninguno') return '';
    if (aj.info === 'ubicacion') return `Ubicación ${ubicacion(antesCap + enCap)} de ${ubicacion(total)}`;
    const m = minutosRestantes(aj.info === 'capitulo' ? restanteCap : restanteLibro, velocidad);
    if (m === null) return 'Aprendiendo tu velocidad de lectura';
    return `${formatoMin(m)} restantes en el ${aj.info === 'capitulo' ? 'capítulo' : 'libro'}`;
  })();
  const ciclar = () => setAj((a) => ({ ...a, info: (['ubicacion', 'capitulo', 'libro', 'ninguno'] as const)[(['ubicacion', 'capitulo', 'libro', 'ninguno'].indexOf(a.info) + 1) % 4] }));
  const marca = (c: Color) => (pag.oscuro ? `${TONO_COLOR[c]}80` : TONO_COLOR[c]);
  const exportar = () => {
    if (!t) return;
    const md = [`# ${t.titulo}`, t.autor ? `*${t.autor}*` : '', '', ...res.map((r) => `> ${r.texto.replace(/\n/g, '\n> ')}\n\n— ${NOMBRE_COLOR[r.color]} · ${t.indice[r.n]?.titulo ?? ''} · ubicación ${ubicacion(caracteres.slice(0, r.n).reduce((a, c) => a + c, 0))}${r.nota ? `\n\nNota: ${r.nota}` : ''}\n`)].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
    a.download = `Resaltados - ${t.titulo.replace(/[^\p{L}\p{N} ._-]/gu, '')}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };

  const estiloTexto = {
    fontFamily: FUENTES[aj.fuente].pila,
    fontSize: `${aj.tamano}px`,
    fontWeight: aj.negrita ? 600 : 400,
    lineHeight: INTERLINEADO[aj.interlineado],
    textAlign: aj.alineacion === 'justificado' ? ('justify' as const) : ('left' as const),
    paddingLeft: MARGEN[aj.margen],
    paddingRight: MARGEN[aj.margen],
    hyphens: 'auto' as const,
  };
  const chip = (activo: boolean) => `min-h-11 rounded-xl border px-3 text-[15px] ${activo ? 'border-current font-semibold' : 'border-current/20 opacity-80'}`;

  return (
    <div role="dialog" aria-modal="true" aria-label={`Leer ${t?.titulo ?? 'el libro'}`} className="fixed inset-0 z-50 flex flex-col" style={{ background: pag.fondo, color: pag.texto }} data-pagina={paginaEfectiva(aj, oscuroSis)}>
      {barras && (
        <div className="flex items-center gap-1 border-b px-2 pb-1" style={{ borderColor: `${pag.suave}40`, paddingTop: 'calc(var(--safe-top, 0px) + 6px)' }}>
          <button type="button" aria-label="Cerrar el lector" className="min-h-11 min-w-11 text-[22px]" onClick={cerrar}>
            ✕
          </button>
          <p className="min-w-0 flex-1 truncate text-center text-[14px]" style={{ color: pag.suave }}>
            {cap?.titulo ?? t?.titulo ?? ''}
          </p>
          <button type="button" aria-label="Índice" className="min-h-11 min-w-11 text-[20px]" onClick={() => setPanel('indice')}>
            ☰
          </button>
          <button type="button" aria-label="Mis resaltados" className="min-h-11 min-w-11 text-[18px]" onClick={() => setPanel('resaltados')}>
            🖍
          </button>
          <button type="button" aria-label="Ajustes de lectura" className="min-h-11 min-w-11 font-serif text-[20px]" onClick={() => setPanel('ajustes')}>
            Aa
          </button>
        </div>
      )}

      <div
        ref={caja}
        onScroll={alMover}
        onClick={(e) => {
          const m = (e.target as HTMLElement).closest<HTMLElement>('[data-res]');
          if (m) return setAbierto(res.find((r) => r.id === m.dataset.res) ?? null);
          if (!document.getSelection()?.toString()) setBarras((v) => !v);
        }}
        className="flex-1 overflow-y-auto overscroll-contain"
        style={{ WebkitOverflowScrolling: 'touch' }}
      >
        {error && (
          <p role="alert" className="p-6 text-[16px]">
            {error}
          </p>
        )}
        {!error && !cap && (
          <p role="status" className="p-6 text-center" style={{ color: pag.suave }}>
            Abriendo…
          </p>
        )}
        {cap && (
          <article className="mx-auto max-w-[680px] py-6" style={estiloTexto} lang="es">
            {cap.bloques.map((bl, i) => {
              const ts = tramos(bl.x.length, rangosEnBloque(i, bl.x.length, deCap));
              const trozos = (desde: number, hasta: number) =>
                conCursivas(desde, hasta, bl.c).map((c) => (c.cursiva ? <em key={c.desde}>{bl.x.slice(c.desde, c.hasta)}</em> : bl.x.slice(c.desde, c.hasta)));
              const hijos = ts.map((s) =>
                s.id ? (
                  <mark key={s.desde} data-res={s.id} data-color={s.color} style={{ background: marca(s.color!), color: pag.oscuro ? pag.texto : '#111', borderRadius: 2 }}>
                    {trozos(s.desde, s.hasta)}
                  </mark>
                ) : (
                  <span key={s.desde}>{trozos(s.desde, s.hasta)}</span>
                ),
              );
              if (bl.k === 'h')
                return (
                  <h2 key={i} data-b={i} className="mb-4 mt-8 text-center font-semibold" style={{ fontSize: '1.25em', lineHeight: 1.3, textAlign: 'center' }}>
                    {hijos}
                  </h2>
                );
              if (bl.k === 'q')
                return (
                  <blockquote key={i} data-b={i} className="my-3 pl-5 italic" style={{ textIndent: 0 }}>
                    {hijos}
                  </blockquote>
                );
              return (
                <p key={i} data-b={i} className="mb-2" style={{ textIndent: '1.4em' }}>
                  {hijos}
                </p>
              );
            })}
            <div className="mt-10 flex justify-between gap-3 pb-16" style={{ fontFamily: FUENTES.sans.pila, fontSize: 15 }}>
              <button type="button" disabled={n === 0} className={`${chip(false)} disabled:opacity-30`} onClick={(e) => (e.stopPropagation(), ir(n - 1))}>
                ← Anterior
              </button>
              <button type="button" disabled={!t || n >= t.indice.length - 1} className={`${chip(true)} disabled:opacity-30`} onClick={(e) => (e.stopPropagation(), ir(n + 1))}>
                Siguiente capítulo →
              </button>
            </div>
          </article>
        )}
      </div>

      {/* Pie al estilo Kindle: información a la izquierda (toca para cambiar) y porcentaje a la derecha. */}
      <div className="flex items-center justify-between gap-2 px-4 text-[12px]" style={{ color: pag.suave, paddingBottom: 'calc(var(--safe-bottom, 0px) + 6px)', minHeight: 30 }}>
        <button type="button" className="min-h-8 truncate text-left" onClick={ciclar} aria-label="Cambiar la información de progreso">
          {infoIzq}
        </button>
        {aj.reloj && <span>{ahora.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}</span>}
        {aj.porcentaje && <span data-testid="porcentaje">{Math.floor(pct)} %</span>}
      </div>

      {aviso && (
        <p role="status" className="absolute inset-x-4 top-16 rounded-xl bg-black/80 px-3 py-2 text-center text-[14px] text-white">
          {aviso}
          <button type="button" className="ml-3 underline" onClick={() => setAviso('')}>
            OK
          </button>
        </p>
      )}

      {/* Barra de resaltado con los 5 colores del Kindle. */}
      {sel && (
        <div role="toolbar" aria-label="Resaltar la selección" className="absolute inset-x-2 flex flex-wrap items-center justify-center gap-2 rounded-2xl bg-[#2b2b2b] p-3 shadow-xl" style={{ bottom: 'calc(var(--safe-bottom, 0px) + 40px)' }}>
          {COLORES.map((c) => (
            <button key={c} type="button" aria-label={`Resaltar en ${NOMBRE_COLOR[c].toLowerCase()}`} className="h-9 w-9 rounded-full ring-2 ring-white/30" style={{ background: TONO_COLOR[c] }} onClick={() => void resaltar(c)} />
          ))}
          <button
            type="button"
            className="min-h-10 rounded-full border border-white/30 px-3 text-[14px] text-white"
            onClick={() => {
              setObra(sel);
              document.getSelection()?.removeAllRanges();
              setSel(null);
            }}
          >
            Es un libro
          </button>
          <button
            type="button"
            className="min-h-10 rounded-full border border-white/30 px-3 text-[14px] text-white"
            onClick={() => {
              const nota = prompt('Nota para este resaltado');
              if (nota !== null) void resaltar('amarillo', nota.trim() || undefined);
            }}
          >
            Nota
          </button>
        </div>
      )}

      {obra && cap && (
        <BuscarObra
          libroId={id}
          inicial={obra.texto}
          oscuro={pag.oscuro}
          lugar={{ n: cap.n, b: obra.b, donde: cap.titulo.slice(0, 120), fragmento: obra.texto.slice(0, 300) }}
          cerrar={() => setObra(null)}
          guardado={(titulo) => {
            setObra(null);
            setAviso(`«${titulo}» quedó en «Libros que menciona».`);
          }}
        />
      )}

      {abierto && (
        <Hoja titulo="Resaltado" cerrar={() => setAbierto(null)} pag={pag}>
          <p className="line-clamp-4 rounded-lg p-2 text-[15px]" style={{ background: marca(abierto.color), color: pag.oscuro ? pag.texto : '#111' }}>
            {abierto.texto}
          </p>
          <div className="mt-3 flex items-center gap-3">
            {COLORES.map((c) => (
              <button
                key={c}
                type="button"
                aria-label={`Cambiar a ${NOMBRE_COLOR[c].toLowerCase()}`}
                aria-pressed={abierto.color === c}
                className={`h-10 w-10 rounded-full ${abierto.color === c ? 'ring-4 ring-current' : 'ring-1 ring-current/20'}`}
                style={{ background: TONO_COLOR[c] }}
                onClick={() => void editar(abierto, { color: c })}
              />
            ))}
          </div>
          {abierto.nota && <p className="mt-3 text-[15px]">Nota: {abierto.nota}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={chip(false)}
              onClick={() => {
                const nota = prompt('Nota', abierto.nota ?? '');
                if (nota !== null) void editar(abierto, { nota: nota.trim() || null });
              }}
            >
              {abierto.nota ? 'Editar nota' : 'Añadir nota'}
            </button>
            <button type="button" className={chip(false)} onClick={() => void navigator.clipboard?.writeText(abierto.texto).then(() => setAviso('Copiado.'), () => undefined)}>
              Copiar
            </button>
            <button type="button" className={chip(false)} onClick={() => void editar(abierto, { borrar: true })}>
              Quitar resaltado
            </button>
          </div>
        </Hoja>
      )}

      {panel === 'indice' && t && (
        <Hoja titulo="Índice" cerrar={() => setPanel(null)} pag={pag}>
          <ol className="max-h-[60vh] overflow-y-auto">
            {t.indice.map((c, i) => (
              <li key={c.n}>
                <button type="button" aria-current={c.n === n ? 'true' : undefined} className={`flex min-h-11 w-full items-center justify-between gap-3 border-b py-2 text-left text-[15px] ${c.n === n ? 'font-semibold' : ''}`} style={{ borderColor: `${pag.suave}30` }} onClick={() => ir(c.n)}>
                  <span className="min-w-0 truncate">{c.titulo}</span>
                  <span className="shrink-0 text-[12px]" style={{ color: pag.suave }}>
                    {Math.floor(porcentajeLeido(caracteres, i, 0, null))} %
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </Hoja>
      )}

      {panel === 'resaltados' && t && (
        <Hoja titulo={`Mis resaltados (${res.length})`} cerrar={() => setPanel(null)} pag={pag}>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" aria-pressed={filtro === 'todos'} className={chip(filtro === 'todos')} onClick={() => setFiltro('todos')}>
              Todos
            </button>
            {COLORES.map((c) => (
              <button key={c} type="button" aria-pressed={filtro === c} aria-label={`Solo ${NOMBRE_COLOR[c].toLowerCase()}`} className={`h-9 w-9 rounded-full ${filtro === c ? 'ring-4 ring-current' : ''}`} style={{ background: TONO_COLOR[c] }} onClick={() => setFiltro(c)} />
            ))}
            <button type="button" disabled={!res.length} className={`${chip(false)} ml-auto disabled:opacity-40`} onClick={exportar}>
              Exportar
            </button>
          </div>
          <ul className="mt-3 max-h-[55vh] space-y-2 overflow-y-auto">
            {res
              .filter((r) => filtro === 'todos' || r.color === filtro)
              .sort((a, b) => a.n - b.n || a.b - b.b || a.ini - b.ini)
              .map((r) => (
                <li key={r.id}>
                  <button type="button" className="w-full rounded-xl border p-3 text-left" style={{ borderColor: `${pag.suave}40` }} onClick={() => ir(r.n, r.b)}>
                    <span className="mb-1 flex items-center gap-2 text-[12px]" style={{ color: pag.suave }}>
                      <span className="inline-block h-3 w-3 rounded-full" style={{ background: TONO_COLOR[r.color] }} />
                      {NOMBRE_COLOR[r.color]} · {t.indice[r.n]?.titulo}
                    </span>
                    <span className="line-clamp-3 text-[15px]">{r.texto}</span>
                    {r.nota && <span className="mt-1 block text-[13px] italic">Nota: {r.nota}</span>}
                  </button>
                </li>
              ))}
            {!res.length && <li className="text-[14px]" style={{ color: pag.suave }}>Mantén presionado el texto, ajusta la selección y elige un color.</li>}
          </ul>
        </Hoja>
      )}

      {panel === 'ajustes' && (
        <Hoja titulo="" cerrar={() => setPanel(null)} pag={pag}>
          <div role="tablist" aria-label="Ajustes" className="grid grid-cols-4 gap-1 border-b pb-1" style={{ borderColor: `${pag.suave}40` }}>
            {(
              [
                ['fuente', 'Fuente'],
                ['diseno', 'Diseño'],
                ['temas', 'Temas'],
                ['mas', 'Más'],
              ] as const
            ).map(([k, txt]) => (
              <button key={k} type="button" role="tab" aria-selected={pestana === k} className={`min-h-11 border-b-2 text-[15px] ${pestana === k ? 'border-current font-semibold' : 'border-transparent opacity-70'}`} onClick={() => setPestana(k)}>
                {txt}
              </button>
            ))}
          </div>
          <div className="mt-3 max-h-[55vh] space-y-4 overflow-y-auto text-[15px]">
            {pestana === 'fuente' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(FUENTES) as (keyof typeof FUENTES)[]).map((f) => (
                    <button key={f} type="button" aria-pressed={aj.fuente === f} className={chip(aj.fuente === f)} style={{ fontFamily: FUENTES[f].pila }} onClick={() => setAj({ ...aj, fuente: f })}>
                      {FUENTES[f].nombre}
                    </button>
                  ))}
                </div>
                <label className="block">
                  Tamaño · {aj.tamano}
                  <div className="mt-1 flex items-center gap-3">
                    <span className="text-[13px]">A</span>
                    <input type="range" min={14} max={32} step={1} value={aj.tamano} onChange={(e) => setAj({ ...aj, tamano: Number(e.target.value) })} className="flex-1" aria-label="Tamaño de letra" />
                    <span className="text-[22px]">A</span>
                  </div>
                </label>
                <label className="flex min-h-11 items-center justify-between">
                  Negrita
                  <input type="checkbox" checked={aj.negrita} onChange={(e) => setAj({ ...aj, negrita: e.target.checked })} className="h-6 w-6" />
                </label>
              </>
            )}
            {pestana === 'diseno' && (
              <>
                <div>
                  <p>Color de página</p>
                  <div className="mt-2 grid grid-cols-4 gap-2">
                    {(Object.keys(PAGINAS) as Pagina[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={!aj.sistema && aj.pagina === p}
                        aria-label={`Página ${PAGINAS[p].nombre.toLowerCase()}`}
                        className={`flex aspect-[4/3] flex-col items-center justify-center rounded-xl border-2 text-[13px] ${!aj.sistema && aj.pagina === p ? 'border-[#2F7DF6]' : 'border-black/15'}`}
                        style={{ background: PAGINAS[p].fondo, color: PAGINAS[p].texto }}
                        onClick={() => setAj({ ...aj, pagina: p, sistema: false })}
                      >
                        <span className="font-serif text-[18px]">Aa</span>
                        {PAGINAS[p].nombre}
                      </button>
                    ))}
                  </div>
                </div>
                <label className="flex min-h-11 items-center justify-between gap-3">
                  Actualizar página mediante el tema del sistema
                  <input type="checkbox" checked={aj.sistema} onChange={(e) => setAj({ ...aj, sistema: e.target.checked })} className="h-6 w-6 shrink-0" />
                </label>
                <Opciones etiqueta="Márgenes" valor={aj.margen} opciones={[['estrecho', 'Estrechos'], ['normal', 'Normales'], ['ancho', 'Anchos']]} cambiar={(v) => setAj({ ...aj, margen: v })} chip={chip} />
                <Opciones etiqueta="Interlineado" valor={aj.interlineado} opciones={[['compacto', 'Compacto'], ['normal', 'Normal'], ['amplio', 'Amplio']]} cambiar={(v) => setAj({ ...aj, interlineado: v })} chip={chip} />
                <Opciones etiqueta="Alineación" valor={aj.alineacion} opciones={[['justificado', 'Justificada'], ['izquierda', 'A la izquierda']]} cambiar={(v) => setAj({ ...aj, alineacion: v })} chip={chip} />
                <p className="text-[13px]" style={{ color: pag.suave }}>
                  El brillo se cambia en el Centro de control del iPhone; una página web no puede moverlo.
                </p>
              </>
            )}
            {pestana === 'temas' && (
              <>
                <ul className="space-y-2">
                  {[...TEMAS_BASE, ...temas].map((tm, i) => (
                    <li key={`${tm.nombre}-${i}`} className="flex items-center gap-2">
                      <button type="button" className={`${chip(false)} flex-1 text-left`} onClick={() => setAj({ ...aj, ...tm.ajustes })}>
                        {tm.nombre}
                      </button>
                      {i >= TEMAS_BASE.length && (
                        <button type="button" aria-label={`Borrar el tema ${tm.nombre}`} className="min-h-11 min-w-11" onClick={() => setTemas(temas.filter((_, j) => j !== i - TEMAS_BASE.length))}>
                          ✕
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className={chip(true)}
                  onClick={() => {
                    const nombre = prompt('Nombre del tema');
                    if (nombre?.trim()) {
                      const { fuente, tamano, negrita, margen, interlineado, alineacion, pagina, sistema } = aj;
                      setTemas([...temas, { nombre: nombre.trim().slice(0, 40), ajustes: { fuente, tamano, negrita, margen, interlineado, alineacion, pagina, sistema } }]);
                    }
                  }}
                >
                  + Guardar los ajustes actuales como tema
                </button>
              </>
            )}
            {pestana === 'mas' && (
              <>
                <div>
                  <p>Progreso de lectura</p>
                  <div className="mt-2 space-y-1">
                    {(Object.keys(NOMBRE_INFO) as InfoProgreso[]).map((k) => (
                      <label key={k} className="flex min-h-11 items-center justify-between">
                        {NOMBRE_INFO[k]}
                        <input type="radio" name="info" checked={aj.info === k} onChange={() => setAj({ ...aj, info: k })} className="h-5 w-5" />
                      </label>
                    ))}
                  </div>
                  <p className="text-[13px]" style={{ color: pag.suave }}>
                    El tiempo restante sale de tu velocidad real en este lector; hasta reunir unos minutos de lectura dice «Aprendiendo tu velocidad de lectura». Una ubicación equivale a unos 150 caracteres.
                  </p>
                </div>
                <label className="flex min-h-11 items-center justify-between">
                  Mostrar porcentaje leído
                  <input type="checkbox" checked={aj.porcentaje} onChange={(e) => setAj({ ...aj, porcentaje: e.target.checked })} className="h-6 w-6" />
                </label>
                <label className="flex min-h-11 items-center justify-between">
                  Mostrar reloj
                  <input type="checkbox" checked={aj.reloj} onChange={(e) => setAj({ ...aj, reloj: e.target.checked })} className="h-6 w-6" />
                </label>
                <button type="button" className={chip(false)} onClick={() => setAj(AJUSTES_BASE)}>
                  Restablecer ajustes
                </button>
              </>
            )}
          </div>
        </Hoja>
      )}
    </div>
  );
}

function Opciones<T extends string>({ etiqueta, valor, opciones, cambiar, chip }: { etiqueta: string; valor: T; opciones: [T, string][]; cambiar: (v: T) => void; chip: (a: boolean) => string }) {
  return (
    <div>
      <p>{etiqueta}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {opciones.map(([v, txt]) => (
          <button key={v} type="button" aria-pressed={valor === v} className={chip(valor === v)} onClick={() => cambiar(v)}>
            {txt}
          </button>
        ))}
      </div>
    </div>
  );
}

function Hoja({ titulo, cerrar, pag, children }: { titulo: string; cerrar: () => void; pag: (typeof PAGINAS)[Pagina]; children: React.ReactNode }) {
  const fondo = pag.oscuro ? '#1C1C1E' : '#FFFFFF';
  return (
    <div className="absolute inset-0 z-10 flex items-end bg-black/40" onClick={cerrar}>
      <div
        role="dialog"
        aria-label={titulo || 'Ajustes de lectura'}
        className="w-full rounded-t-2xl p-4 shadow-2xl"
        style={{ background: fondo, color: pag.oscuro ? '#EDEDED' : '#1A1A1A', paddingBottom: 'calc(var(--safe-bottom, 0px) + 16px)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[17px] font-semibold">{titulo}</h2>
          <button type="button" aria-label="Cerrar" className="min-h-11 min-w-11 text-[20px]" onClick={cerrar}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
