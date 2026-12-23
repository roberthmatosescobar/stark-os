// Chronos 0.33 · Lector del libro completo, como la app de Kindle en el iPhone (y con lo que Chronos suma):
// - Páginas que se pasan tocando los bordes o deslizando, con animación de página (o desplazamiento continuo).
// - Menú al seleccionar: color (5 del Kindle), Nota, Copiar, Compartir, Buscar y «Es un libro».
// - Ficha de consulta: diccionario (Wikcionario), Wikipedia y traducción, sin salir del libro.
// - Marcadores, búsqueda en el libro, barra para saltar a cualquier parte con «Volver», Mi cuaderno (resaltados, notas,
//   marcadores y tarjetas), X-Ray básico (nombres que más aparecen, sin IA), escuchar desde donde vas y atenuar.
// - Aa: Fuente, Diseño (color de página, márgenes, interlineado), Temas y Más (progreso, paso de página).
// - El avance y los minutos de lectura se guardan solos.
// El texto llega como bloques de texto plano y se dibuja con nodos de texto de React: nunca se inserta HTML.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  chronos,
  COLORES,
  NOMBRE_COLOR,
  porcentajeLeido,
  rangosEnBloque,
  tramos,
  uid,
  type Bloque,
  type Color,
  type Marcador,
  type Resaltado,
  type TextoLibro,
} from '../lib/chronos';
import { conCursivas, TONO_COLOR } from '../../worker/chronos-lector';
import { IDIOMAS_TRADUCCION } from '../../worker/chronos-consulta';
import { BuscarObra } from './BuscarObra';
import { CLAVE_VELOCIDAD, formatoMin, minutosRestantes, ubicacion } from '../lib/lectura';
export { minutosRestantes, ubicacion } from '../lib/lectura';
import { crearCurl, zonaDe, type Curl, type Zona } from './PasoDePagina';
import { Escuchar } from './Escuchar';

// ── Ajustes (se guardan solo en este navegador) ──────────────────────────────
export type Pagina = 'blanco' | 'sepia' | 'menta' | 'negro';
export type InfoProgreso = 'ubicacion' | 'capitulo' | 'libro' | 'ninguno';
export type Animacion = 'pagina' | 'deslizar' | 'ninguna';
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
  continuo: boolean;
  animacion: Animacion;
  consultaAuto: boolean;
  atenuar: number;
  color: Color;
  idioma: keyof typeof IDIOMAS_TRADUCCION;
}
export const PAGINAS: Record<
  Pagina,
  {
    nombre: string;
    fondo: string;
    texto: string;
    suave: string;
    oscuro: boolean;
  }
> = {
  blanco: {
    nombre: 'Blanco',
    fondo: '#FFFFFF',
    texto: '#1A1A1A',
    suave: '#6B6B6B',
    oscuro: false,
  },
  sepia: {
    nombre: 'Sepia',
    fondo: '#FBF0DA',
    texto: '#5B4636',
    suave: '#8A7563',
    oscuro: false,
  },
  menta: {
    nombre: 'Menta',
    fondo: '#C5E6D3',
    texto: '#1F2D25',
    suave: '#4E6357',
    oscuro: false,
  },
  negro: {
    nombre: 'Negro',
    fondo: '#000000',
    texto: '#D9D9D9',
    suave: '#8C8C8C',
    oscuro: true,
  },
};
// Fuentes del iPhone parecidas a las del Kindle (Bookerly → Charter; Ember → la del sistema).
export const FUENTES = {
  charter: {
    nombre: 'Charter',
    pila: "Charter, 'Bitstream Charter', 'Iowan Old Style', Georgia, serif",
  },
  serif: {
    nombre: 'Iowan',
    pila: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif",
  },
  georgia: { nombre: 'Georgia', pila: 'Georgia, serif' },
  baskerville: {
    nombre: 'Baskerville',
    pila: "Baskerville, 'Baskerville Old Face', Georgia, serif",
  },
  palatino: {
    nombre: 'Palatino',
    pila: "Palatino, 'Palatino Linotype', 'Book Antiqua', serif",
  },
  sans: {
    nombre: 'Sistema',
    pila: "-apple-system, BlinkMacSystemFont, 'Helvetica Neue', Arial, sans-serif",
  },
  avenir: {
    nombre: 'Avenir',
    pila: "'Avenir Next', Avenir, 'Segoe UI', sans-serif",
  },
  helvetica: {
    nombre: 'Helvetica',
    pila: "'Helvetica Neue', Helvetica, Arial, sans-serif",
  },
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
  pagina: 'blanco',
  sistema: false,
  fuente: 'charter',
  tamano: 19,
  negrita: false,
  margen: 'normal',
  interlineado: 'normal',
  alineacion: 'justificado',
  info: 'capitulo',
  porcentaje: true,
  reloj: false,
  continuo: false,
  animacion: 'pagina',
  consultaAuto: true,
  atenuar: 0,
  color: 'amarillo',
  idioma: 'en',
};
const TEMAS_BASE: { nombre: string; ajustes: Partial<AjustesLector> }[] = [
  {
    nombre: 'Estándar',
    ajustes: {
      fuente: 'charter',
      tamano: 19,
      negrita: false,
      margen: 'normal',
      interlineado: 'normal',
      alineacion: 'justificado',
    },
  },
  {
    nombre: 'Compacto',
    ajustes: {
      fuente: 'charter',
      tamano: 16,
      negrita: false,
      margen: 'estrecho',
      interlineado: 'compacto',
      alineacion: 'justificado',
    },
  },
  {
    nombre: 'Baja visión',
    ajustes: {
      fuente: 'sans',
      tamano: 26,
      negrita: true,
      margen: 'normal',
      interlineado: 'amplio',
      alineacion: 'izquierda',
    },
  },
];
const CLAVE_AJUSTES = 'chronos-lector-ajustes';
const CLAVE_TEMAS = 'chronos-lector-temas';
const leerLocal = <T,>(k: string, d: T): T => {
  try {
    const v = localStorage.getItem(k);
    const x = v ? { ...(d as object), ...JSON.parse(v) } : d;
    if (k === CLAVE_AJUSTES && !((x as AjustesLector).fuente in FUENTES)) (x as AjustesLector).fuente = 'charter';
    return x as T;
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


/** Capítulo y caracteres dentro de él que corresponden a un porcentaje del libro. */
export function posicionDePorcentaje(caracteres: number[], pct: number): { n: number; resto: number } {
  const total = caracteres.reduce((a, c) => a + c, 0);
  let objetivo = Math.max(0, Math.min(1, pct / 100)) * total;
  for (let n = 0; n < caracteres.length; n++) {
    if (objetivo < caracteres[n] || n === caracteres.length - 1) return { n, resto: Math.min(objetivo, caracteres[n]) };
    objetivo -= caracteres[n];
  }
  return { n: 0, resto: 0 };
}
const bloqueDeResto = (bloques: Bloque[], resto: number) => {
  let a = 0;
  for (let i = 0; i < bloques.length; i++) {
    a += bloques[i].x.length;
    if (a > resto) return i;
  }
  return Math.max(0, bloques.length - 1);
};

const sinTildes = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const COMUNES = new Set(
  'El La Los Las Un Una Unos Unas Y O Pero Si No Sí En De Del Al Por Para Con Sin Su Sus Mi Mis Tu Tus Lo Le Les Se Que Qué Cuando Cuándo Como Cómo Donde Dónde Este Esta Estos Estas Ese Esa Eso Aquel Aquella Ahora Entonces Luego Después Antes Hoy Ayer Mañana Ya Más Muy También Tal Aquí Allí Ahí Todo Toda Todos Todas Nada Nadie Algo Alguien Cada Otro Otra Señor Señora Capítulo Parte Él Ella Ellos Ellas Nosotros Usted Ustedes Yo Tú Dios Pues Bueno Gracias Hola Oh Ah Mira Vamos Quizá Quizás Tras Hasta Desde Entre Hacia Durante Mientras Aunque Porque Así Bien Mal Sólo Solo Incluso Pese Según Sobre Bajo Ante Contra'.split(
    ' ',
  ),
);
/** X-Ray básico (sin IA): nombres propios que más aparecen. No cuenta la palabra que abre una oración. */
export function nombresFrecuentes(caps: { n: number; bloques: Bloque[] }[], max = 40): { nombre: string; veces: number; lugares: { n: number; b: number }[] }[] {
  const cuenta = new Map<string, { veces: number; lugares: { n: number; b: number }[] }>();
  const re = /([A-ZÁÉÍÓÚÑ][a-záéíóúñü]{2,}(?:\s+(?:de\s+|del\s+|la\s+|van\s+|von\s+)?[A-ZÁÉÍÓÚÑ][a-záéíóúñü]{2,}){0,2})/gu;
  for (const c of caps)
    c.bloques.forEach((bl, b) => {
      if (bl.k === 'h') return;
      for (const m of bl.x.matchAll(re)) {
        const i = m.index!;
        const previo = bl.x.slice(Math.max(0, i - 3), i);
        if (i === 0 || /[.!?¿¡«"“—:]\s*$/.test(previo) || (i > 0 && /[\p{L}]/u.test(bl.x[i - 1]))) continue; // inicio de oración o parte de otra palabra
        const nombre = m[1];
        if (COMUNES.has(nombre.split(/\s+/)[0])) continue;
        const e = cuenta.get(nombre) ?? { veces: 0, lugares: [] };
        e.veces++;
        if (e.lugares.length < 60 && !e.lugares.some((l) => l.n === c.n && l.b === b)) e.lugares.push({ n: c.n, b });
        cuenta.set(nombre, e);
      }
    });
  return [...cuenta.entries()]
    .filter(([, e]) => e.veces >= 4)
    .map(([nombre, e]) => ({ nombre, ...e }))
    .sort((a, b) => b.veces - a.veces)
    .slice(0, max);
}

/** Iconos de línea, como los del Kindle. */
const Icono = ({ d, relleno = false }: { d: string; relleno?: boolean }) => (
  <svg
    viewBox="0 0 24 24"
    width="22"
    height="22"
    fill={relleno ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth="1.7"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={d} />
  </svg>
);
const I_BUSCAR = 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4.2-4.2';
const I_INDICE = 'M4 6h16M4 12h16M4 18h10';
const I_CUADERNO = 'M6 3h10l3 3v15H6zM9 8h7M9 12h7M9 16h4';
const I_MARCADOR = 'M7 3h10v18l-5-4-5 4z';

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

type Sel = {
  b: number;
  ini: number;
  b2: number;
  fin: number;
  texto: string;
  arriba: number;
  abajo: number;
};
type Cap = { n: number; titulo: string; bloques: Bloque[] };
type Panel = null | 'ajustes' | 'indice' | 'cuaderno' | 'buscar' | 'xray' | 'escuchar' | 'fin';
type Estilo = (typeof PAGINAS)[Pagina];

export function LectorChronos({ id, cerrar, inicio, titulo: tituloLibro }: { id: string; cerrar: () => void; inicio?: { n: number; b: number }; titulo?: string }) {
  const [t, setT] = useState<TextoLibro | null>(null);
  const [error, setError] = useState('');
  const [n, setN] = useState(0);
  const [cap, setCap] = useState<Cap | null>(null);
  const [res, setRes] = useState<Resaltado[]>([]);
  const [marcadores, setMarcadores] = useState<Marcador[]>([]);
  const [aj, setAj] = useState<AjustesLector>(() => leerLocal(CLAVE_AJUSTES, AJUSTES_BASE));
  const [temas, setTemas] = useState<{ nombre: string; ajustes: Partial<AjustesLector> }[]>(() => leerLista(CLAVE_TEMAS));
  const [oscuroSis, setOscuroSis] = useState(() => typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches);
  const [panel, setPanel] = useState<Panel>(null);
  const [pestana, setPestana] = useState<'fuente' | 'diseno' | 'temas' | 'mas'>('fuente');
  const [barras, setBarras] = useState(false); // como el Kindle: se abre con la página limpia; el centro muestra los menús
  const [sel, setSel] = useState<Sel | null>(null);
  const [paleta, setPaleta] = useState(false);
  const [consulta, setConsulta] = useState<string | null>(null);
  const [abierto, setAbierto] = useState<Resaltado | null>(null);
  const [obra, setObra] = useState<Sel | null>(null);
  const [bloqueActual, setBloqueActual] = useState(0);
  const [bloqueFin, setBloqueFin] = useState(0);
  const [pag, setPag] = useState(0);
  const [paginas, setPaginas] = useState(1);
  const [aviso, setAviso] = useState('');
  const [volver, setVolver] = useState<{
    n: number;
    b: number;
    pct: number;
  } | null>(null);
  const [velocidad, setVelocidad] = useState<{ chars: number; ms: number }>(() => leerLocal(CLAVE_VELOCIDAD, { chars: 0, ms: 0 }));
  const [ahora, setAhora] = useState(() => new Date());
  const [destinoBarra, setDestinoBarra] = useState<number | null>(null);
  const [giros, setGiros] = useState(0);
  const caja = useRef<HTMLDivElement>(null);
  const capaCurl = useRef<HTMLDivElement>(null);
  const curl = useRef<Curl | null>(null);
  const articulo = useRef<HTMLElement>(null);
  const irABloque = useRef<number | null>(null);
  const irAlFinal = useRef(false);
  const ultimo = useRef<{ pos: number; t: number } | null>(null);
  const activo = useRef({ ms: 0, ultimo: Date.now() });
  const pctInicio = useRef<number | null>(null); // dónde empezó la sesión (para medir tu ritmo en %)
  const caches = useRef(new Map<number, Promise<Cap>>());
  const toque = useRef<{ x: number; y: number; t: number } | null>(null);

  useEffect(() => guardarLocal(CLAVE_AJUSTES, aj), [aj]);
  useEffect(() => guardarLocal(CLAVE_TEMAS, temas), [temas]);
  useEffect(() => guardarLocal(CLAVE_VELOCIDAD, velocidad), [velocidad]);
  useEffect(() => {
    if (!aviso) return;
    const x = setTimeout(() => setAviso(''), aviso.startsWith('Toca el centro') ? 5000 : 2500);
    return () => clearTimeout(x);
  }, [aviso]);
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
    // La primera vez, una pista de cómo se usa.
    try {
      if (!localStorage.getItem('chronos-lector-pista')) {
        setAviso('Toca el centro para ver el menú. Los bordes (o deslizar) pasan la página.');
        localStorage.setItem('chronos-lector-pista', '1');
      }
    } catch {
      /* sin almacenamiento */
    }
  }, []);
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = '';
    };
  }, []);

  const obtenerCap = useCallback(
    (k: number) => {
      let p = caches.current.get(k);
      if (!p) {
        p = chronos.capitulo(id, k).then((c) => c as Cap);
        p.catch(() => caches.current.delete(k));
        caches.current.set(k, p);
      }
      return p;
    },
    [id],
  );

  // Índice, posición guardada, resaltados y marcadores.
  useEffect(() => {
    chronos
      .texto(id)
      .then((x) => {
        setT(x);
        setRes(x.resaltados);
        setMarcadores(x.marcadores ?? []);
        const p = inicio && inicio.n < x.indice.length ? inicio : x.posicion && x.posicion.n < x.indice.length ? x.posicion : null;
        setN(p?.n ?? 0);
        irABloque.current = p?.b ?? 0;
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'No pude abrir el libro.'));
  }, [id, inicio]);
  useEffect(() => {
    if (!t?.indice.length) return;
    let vivo = true;
    obtenerCap(n)
      .then((c) => vivo && setCap(c))
      .catch((e) => setError(e instanceof Error ? e.message : 'No pude abrir ese capítulo.'));
    if (n + 1 < t.indice.length) void obtenerCap(n + 1).catch(() => undefined); // el siguiente, listo de antemano
    return () => {
      vivo = false;
    };
  }, [n, t, obtenerCap]);

  const caracteres = useMemo(() => t?.indice.map((c) => c.caracteres) ?? [], [t]);
  const total = caracteres.reduce((a, c) => a + c, 0);
  const antesCap = caracteres.slice(0, n).reduce((a, c) => a + c, 0);
  const capOk = cap && cap.n === n ? cap : null;
  const enCap = capOk ? capOk.bloques.slice(0, bloqueActual).reduce((a, x) => a + x.x.length, 0) : 0;
  const pct = porcentajeLeido(caracteres, n, bloqueActual, capOk?.bloques ?? null);
  const ultimoCap = !!t && n >= t.indice.length - 1;

  // ── Paginación (como el Kindle): columnas del ancho de la pantalla ─────────
  const anchoPagina = () => caja.current?.clientWidth || window.innerWidth || 1;
  const medir = useCallback(() => {
    const a = articulo.current;
    if (!a || aj.continuo) return 1;
    const p = Math.max(1, Math.round(a.scrollWidth / anchoPagina()));
    setPaginas(p);
    return p;
  }, [aj.continuo]);
  const paginaDeBloque = (b: number) => {
    const a = articulo.current;
    const el = a?.querySelector<HTMLElement>(`[data-b="${b}"]`);
    if (!a || !el) return 0;
    const izq = el.getBoundingClientRect().left - a.getBoundingClientRect().left;
    return Math.max(0, Math.floor((izq + 2) / anchoPagina()));
  };
  const bloquesDePagina = useCallback((p: number) => {
    const a = articulo.current;
    if (!a) return [0, 0];
    const base = a.getBoundingClientRect().left;
    const w = anchoPagina();
    let primero = -1;
    let ultimoB = 0;
    for (const el of Array.from(a.querySelectorAll<HTMLElement>('[data-b]'))) {
      for (const r of Array.from(el.getClientRects())) {
        const desde = r.left - base,
          hasta = r.right - base;
        if (hasta > p * w + 2 && desde < (p + 1) * w - 2) {
          const b = Number(el.dataset.b);
          if (primero === -1) primero = b;
          ultimoB = b;
          break;
        }
      }
    }
    return [Math.max(primero, 0), ultimoB];
  }, []);

  const sumarActividad = useCallback(() => {
    const ya = Date.now();
    const dt = ya - activo.current.ultimo;
    if (dt < 120_000) activo.current.ms += dt;
    activo.current.ultimo = ya;
  }, []);
  const guardarPos = useRef<ReturnType<typeof setTimeout> | null>(null);
  const registrar = useCallback(
    (b: number) => {
      if (!capOk) return;
      setBloqueActual(b);
      const pos = antesCap + capOk.bloques.slice(0, b).reduce((a, x) => a + x.x.length, 0);
      const ya = Date.now();
      if (ultimo.current) {
        const dt = ya - ultimo.current.t,
          dc = pos - ultimo.current.pos;
        if (dc > 0 && dc < 6000 && dt > 0 && dt < 120_000) setVelocidad((v) => ({ chars: v.chars + dc, ms: v.ms + dt }));
      }
      ultimo.current = { pos, t: ya };
      if (pctInicio.current === null && total > 0) pctInicio.current = Math.round((1000 * pos) / total) / 10;
      sumarActividad();
      if (guardarPos.current) clearTimeout(guardarPos.current);
      guardarPos.current = setTimeout(() => void chronos.posicion(id, n, b).catch(() => undefined), 1200);
    },
    [capOk, antesCap, id, n, sumarActividad, total],
  );

  // Al cargar un capítulo: ir al bloque pedido (o a la última página si veníamos de atrás).
  useEffect(() => {
    if (!capOk || !caja.current) return;
    const b = irABloque.current ?? 0;
    irABloque.current = null;
    requestAnimationFrame(() => {
      if (!caja.current) return;
      if (aj.continuo) {
        const el = caja.current.querySelector<HTMLElement>(`[data-b="${b}"]`);
        caja.current.scrollTop = el && b > 0 ? el.offsetTop - 12 : 0;
        registrar(b);
      } else {
        const tot = medir();
        const p = irAlFinal.current ? tot - 1 : paginaDeBloque(b);
        irAlFinal.current = false;
        setPag(p);
        const [a, z] = bloquesDePagina(p);
        setBloqueFin(z);
        registrar(Math.max(a, Math.min(b, z)));
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capOk]);
  // Cambian los ajustes o el tamaño: se vuelve a medir sin perder el lugar.
  useEffect(() => {
    if (!capOk || aj.continuo) return;
    const b = bloqueActual;
    requestAnimationFrame(() => {
      medir();
      setPag(paginaDeBloque(b));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aj.tamano, aj.fuente, aj.margen, aj.interlineado, aj.negrita, aj.alineacion, aj.continuo]);
  useEffect(() => {
    const f = () => {
      if (!capOk || aj.continuo) return;
      const b = bloqueActual;
      medir();
      setPag(paginaDeBloque(b));
    };
    window.addEventListener('resize', f);
    return () => window.removeEventListener('resize', f);
  });

  const alMover = useCallback(() => {
    const c = caja.current;
    if (!c || !capOk || !aj.continuo) return;
    const arriba = c.scrollTop;
    let b = -1;
    let z = 0;
    for (const el of Array.from(c.querySelectorAll<HTMLElement>('[data-b]'))) {
      if (b === -1 && el.offsetTop + el.offsetHeight > arriba + 8) b = Number(el.dataset.b);
      if (el.offsetTop < arriba + c.clientHeight) z = Number(el.dataset.b);
    }
    setBloqueFin(z);
    registrar(Math.max(b, 0));
  }, [capOk, aj.continuo, registrar]);

  const irPagina = (p: number) => {
    setPag(p);
    requestAnimationFrame(() => {
      const [a, z] = bloquesDePagina(p);
      setBloqueFin(z);
      registrar(a);
    });
  };

  // ── Pasar página como el Kindle (page curl) ─────────────────────────────────
  const reducirMovimiento = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const usaCurl = () => aj.animacion === 'pagina' && !aj.continuo && !reducirMovimiento() && !!capaCurl.current && !!articulo.current;
  const copiaPagina = () => {
    const c = articulo.current!.cloneNode(true) as HTMLElement;
    c.querySelectorAll('[data-b]').forEach((e) => e.removeAttribute('data-b'));
    c.style.transition = 'none';
    return c;
  };
  const dosCuadros = () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  const nuevoCurl = (frente: HTMLElement, debajo?: HTMLElement, zona: Zona = 'abajo') => {
    curl.current?.quitar();
    const c = crearCurl(capaCurl.current!, frente, { fondo: pg.fondo, oscuro: pg.oscuro, debajo, zona });
    curl.current = c;
    setGiros((g) => g + 1);
    return c;
  };
  const terminarCurl = (c: Curl) => {
    c.quitar();
    if (curl.current === c) curl.current = null;
  };
  // Al volver a un capítulo anterior, la hoja se despliega cuando el capítulo ya está a la vista.
  const curlPendiente = useRef<HTMLElement | null>(null);

  function pasar(dir: 1 | -1, zona: Zona = 'abajo') {
    if (!capOk || !t) return;
    setSel(null);
    setConsulta(null);
    curl.current?.quitar();
    curl.current = null;
    const destino = pag + dir;
    const dentro = destino >= 0 && destino < paginas;
    const cambiar = () => {
      if (dentro) irPagina(destino);
      else if (dir === 1) ir(n + 1, 0, false);
      else {
        irAlFinal.current = true;
        ir(n - 1, 0, false);
      }
    };
    if (!dentro && dir === 1 && !(n + 1 < t.indice.length)) return ultimoCap ? setPanel('fin') : undefined;
    if (!dentro && dir === -1 && n === 0) return;
    if (!usaCurl()) return cambiar(); // «Deslizar» lo hace la transición del texto; «Ninguna», directo.
    if (dir === 1) {
      // Avanzar: la página actual se levanta desde la esquina y deja ver la siguiente.
      const c = nuevoCurl(copiaPagina(), undefined, zona);
      cambiar();
      void c.animar(0, 1).then(() => terminarCurl(c));
    } else if (dentro) {
      // Volver: la página anterior vuelve desde la izquierda y se posa sobre la actual.
      const debajo = copiaPagina();
      cambiar();
      void dosCuadros().then(() => {
        const c = nuevoCurl(copiaPagina(), debajo, zona);
        c.mover(1);
        void c.animar(1, 0).then(() => terminarCurl(c));
      });
    } else {
      curlPendiente.current = copiaPagina();
      cambiar();
    }
  }
  useEffect(() => {
    if (!curlPendiente.current || !capOk) return;
    const debajo = curlPendiente.current;
    curlPendiente.current = null;
    void dosCuadros()
      .then(dosCuadros)
      .then(() => {
        if (!usaCurl()) return;
        const c = nuevoCurl(copiaPagina(), debajo);
        c.mover(1);
        void c.animar(1, 0).then(() => terminarCurl(c));
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capOk]);

  // Toques: bordes pasan página, centro muestra u oculta los menús. Arrastrar: la hoja sigue tu dedo (como el Kindle).
  const arrastre = useRef<null | {
    dir: 1 | -1;
    origen: number;
    curl: Curl | null;
    listo: Promise<Curl | null>;
    w: number;
    ultimoX: number;
    ultimoT: number;
    vel: number;
    zona: Zona;
  }>(null);
  const alTocar = (e: React.PointerEvent) => {
    toque.current = { x: e.clientX, y: e.clientY, t: Date.now() };
  };
  const yLocal = (y: number) => y - (caja.current?.getBoundingClientRect().top ?? 0);
  const alMoverDedo = (e: React.PointerEvent) => {
    const ini = toque.current;
    if (!ini || aj.continuo) return;
    const dx = e.clientX - ini.x,
      dy = e.clientY - ini.y;
    const ar = arrastre.current;
    if (!ar) {
      // Con el dedo la hoja te sigue; con el mouse, arrastrar selecciona texto (como en cualquier app).
      if (e.pointerType === 'mouse' || Math.abs(dx) < 14 || Math.abs(dx) < Math.abs(dy) * 1.3 || document.getSelection()?.toString() || !usaCurl() || !capOk) return;
      const dir: 1 | -1 = dx < 0 ? 1 : -1;
      const destino = pag + dir;
      if (destino < 0 || destino >= paginas) return; // entre capítulos se pasa al soltar
      curl.current?.quitar();
      const w = caja.current!.clientWidth;
      const zona = zonaDe(yLocal(ini.y), caja.current!.clientHeight);
      setSel(null);
      setConsulta(null);
      let listo: Promise<Curl | null>;
      if (dir === 1) {
        const c = nuevoCurl(copiaPagina(), undefined, zona);
        irPagina(destino);
        listo = Promise.resolve(c);
      } else {
        const debajo = copiaPagina();
        irPagina(destino);
        listo = dosCuadros().then(() => {
          const c = nuevoCurl(copiaPagina(), debajo, zona);
          c.mover(1, yLocal(e.clientY));
          return c;
        });
      }
      document.getSelection()?.removeAllRanges();
      const nuevo = { dir, origen: pag, curl: null as Curl | null, listo, w, ultimoX: e.clientX, ultimoT: Date.now(), vel: 0, zona };
      void listo.then((c) => (nuevo.curl = c));
      arrastre.current = nuevo;
      return;
    }
    const ahoraT = Date.now();
    ar.vel = (e.clientX - ar.ultimoX) / Math.max(1, ahoraT - ar.ultimoT);
    ar.ultimoX = e.clientX;
    ar.ultimoT = ahoraT;
    const p = ar.dir === 1 ? Math.min(1, Math.max(0, -dx / (ar.w * 0.95))) : Math.min(1, Math.max(0, 1 - dx / (ar.w * 0.95)));
    ar.curl?.mover(p, yLocal(e.clientY));
  };
  const soltarArrastre = async () => {
    const ar = arrastre.current;
    arrastre.current = null;
    if (!ar) return false;
    const c = await ar.listo;
    if (!c) return true;
    const p = c.p();
    // Se completa si pasaste un cuarto de la hoja o la lanzaste con el dedo; si no, la hoja vuelve a su lugar.
    const completa = ar.dir === 1 ? p > 0.25 || ar.vel < -0.4 : p < 0.75 || ar.vel > 0.4;
    if (completa) await c.animar(p, ar.dir === 1 ? 1 : 0, 420);
    else {
      await c.animar(p, ar.dir === 1 ? 0 : 1, 300);
      irPagina(ar.origen);
      await dosCuadros();
    }
    terminarCurl(c);
    return true;
  };
  const alSoltar = (e: React.PointerEvent) => {
    const ini = toque.current;
    toque.current = null;
    if (arrastre.current) return void soltarArrastre();
    if (!ini) return;
    const m = (e.target as HTMLElement).closest<HTMLElement>('[data-res]');
    const dx = e.clientX - ini.x,
      dy = e.clientY - ini.y;
    if (document.getSelection()?.toString()) return;
    const zona = zonaDe(yLocal(ini.y), caja.current?.clientHeight ?? 0);
    if (!aj.continuo && Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - ini.t < 700) return pasar(dx < 0 ? 1 : -1, zona);
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10 || Date.now() - ini.t > 500) return;
    if (m) return setAbierto(res.find((r) => r.id === m.dataset.res) ?? null);
    const w = window.innerWidth;
    if (!aj.continuo && e.clientX < w * 0.22) return pasar(-1, zona);
    if (!aj.continuo && e.clientX > w * 0.78) return pasar(1, zona);
    setBarras((v) => !v);
  };
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (panel || aj.continuo) return;
      if (e.key === 'ArrowRight') pasar(1);
      if (e.key === 'ArrowLeft') pasar(-1);
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  });

  // Selección de texto → menú flotante (y consulta automática si es una sola palabra).
  useEffect(() => {
    const f = () => {
      const s = document.getSelection();
      if (!s || s.isCollapsed || !s.rangeCount || !caja.current) return setSel(null);
      const r = s.getRangeAt(0);
      if (!caja.current.contains(r.commonAncestorContainer)) return setSel(null);
      const a = puntoEn(r.startContainer, r.startOffset),
        z = puntoEn(r.endContainer, r.endOffset);
      if (!a || !z || !capOk) return setSel(null);
      if (z.b < a.b || (z.b === a.b && z.o <= a.o)) return setSel(null);
      const texto = s.toString().trim();
      if (!texto) return setSel(null);
      const rect = r.getBoundingClientRect();
      setSel({
        b: a.b,
        ini: a.o,
        b2: z.b,
        fin: Math.min(z.o, capOk.bloques[z.b]?.x.length ?? z.o),
        texto,
        arriba: rect.top,
        abajo: rect.bottom,
      });
      setPaleta(false);
      if (aj.consultaAuto && /^[\p{L}\p{N}'’-]{2,40}$/u.test(texto)) setConsulta(texto);
    };
    document.addEventListener('selectionchange', f);
    return () => document.removeEventListener('selectionchange', f);
  }, [capOk, aj.consultaAuto]);

  // Resaltar es instantáneo: el color aparece en cuanto lo eliges y se guarda en segundo plano (si falla, se quita y avisa).
  async function resaltar(color: Color, nota?: string) {
    if (!sel || !capOk) return;
    const r = { cliente_id: uid(), n: capOk.n, b: sel.b, ini: sel.ini, b2: sel.b2, fin: sel.fin, color, ...(nota ? { nota } : {}) };
    const ya = new Date().toISOString();
    const provisional: Resaltado = { id: r.cliente_id, n: r.n, b: r.b, ini: r.ini, b2: r.b2, fin: r.fin, texto: sel.texto, color, nota: nota ?? null, creado: ya, actualizado: ya };
    setRes((rs) => [...rs, provisional]);
    document.getSelection()?.removeAllRanges();
    setSel(null);
    setConsulta(null);
    setAj((a) => ({ ...a, color }));
    try {
      const x = await chronos.resaltar(id, r);
      setRes((rs) => rs.map((y) => (y.id === provisional.id ? x.resaltado : y)));
    } catch (e) {
      setRes((rs) => rs.filter((y) => y.id !== provisional.id));
      setAviso(e instanceof Error ? `No se guardó el resaltado: ${e.message}` : 'No se guardó el resaltado. Intenta de nuevo.');
    }
  }
  // Cambiar color, nota o quitar: también al instante, y se revierte si el servidor no responde.
  async function editar(r: Resaltado, b: { color?: Color; nota?: string | null; borrar?: boolean }) {
    const antes = res;
    if (b.borrar) setRes((rs) => rs.filter((y) => y.id !== r.id));
    else setRes((rs) => rs.map((y) => (y.id === r.id ? { ...y, ...(b.color ? { color: b.color } : {}), ...(b.nota !== undefined ? { nota: b.nota } : {}) } : y)));
    setAbierto(b.borrar ? null : { ...r, ...(b.color ? { color: b.color } : {}), ...(b.nota !== undefined ? { nota: b.nota } : {}) });
    try {
      const x = await chronos.editarResaltado(r.id, b);
      if (!b.borrar && x.resaltado) setRes((rs) => rs.map((y) => (y.id === r.id ? x.resaltado! : y)));
    } catch (e) {
      setRes(antes);
      setAviso(e instanceof Error ? e.message : 'No pude cambiar el resaltado.');
    }
  }
  function ir(nuevo: number, b = 0, guardarVolver = true) {
    if (!t || nuevo < 0 || nuevo >= t.indice.length) return;
    if (guardarVolver) setVolver({ n, b: bloqueActual, pct });
    ultimo.current = null;
    if (nuevo === n && capOk) {
      if (aj.continuo) {
        const el = caja.current?.querySelector<HTMLElement>(`[data-b="${b}"]`);
        if (el && caja.current) caja.current.scrollTop = el.offsetTop - 12;
      } else irPagina(paginaDeBloque(b));
    } else {
      irABloque.current = b;
      setN(nuevo);
    }
    setPanel(null);
    void chronos.posicion(id, nuevo, b).catch(() => undefined);
  }
  async function irAPorcentaje(p: number) {
    const { n: m, resto } = posicionDePorcentaje(caracteres, p);
    const c = await obtenerCap(m).catch(() => null);
    if (!c) return;
    ir(m, bloqueDeResto(c.bloques, resto));
  }
  async function alternarMarcador() {
    if (!capOk) return;
    try {
      const r = await chronos.marcador(id, {
        n: capOk.n,
        b: bloqueActual,
        texto: capOk.bloques[bloqueActual]?.x.slice(0, 200) ?? '',
      });
      if (r.quitado) {
        setMarcadores((ms) => ms.filter((m) => m.id !== r.quitado));
        setAviso('Marcador quitado.');
      } else if (r.marcador) {
        setMarcadores((ms) => [...ms, r.marcador!]);
        setAviso('Página marcada.');
      }
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No pude guardar el marcador.');
    }
  }
  // Sesión de lectura: los minutos reales van a tu avance y a tu meta semanal (al cerrar o al salir de la app).
  const enviarSesion = useCallback(() => {
    sumarActividad();
    const min = Math.round(activo.current.ms / 60_000);
    activo.current.ms = 0;
    if (min >= 1 && t) void chronos.avance(id, { porcentaje: pct, porcentaje_desde: pctInicio.current ?? pct, minutos: Math.min(min, 600) }).catch(() => undefined);
    pctInicio.current = pct;
  }, [id, pct, t, sumarActividad]);
  useEffect(() => {
    const f = () => document.visibilityState === 'hidden' && enviarSesion();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [enviarSesion]);
  const salir = () => {
    enviarSesion();
    cerrar();
  };

  const pg = PAGINAS[paginaEfectiva(aj, oscuroSis)];
  const deCap = useMemo(() => res.filter((r) => r.n === n), [res, n]);
  const marcado = marcadores.some((m) => m.n === n && m.b >= bloqueActual && m.b <= Math.max(bloqueActual, bloqueFin));
  const restanteCap = capOk ? capOk.bloques.reduce((a, x) => a + x.x.length, 0) - enCap : 0;
  const restanteLibro = total - antesCap - enCap;
  const infoIzq = (() => {
    if (aj.info === 'ninguno') return '';
    if (aj.info === 'ubicacion') return `Ubicación ${ubicacion(antesCap + enCap)} de ${ubicacion(total)}`;
    const m = minutosRestantes(aj.info === 'capitulo' ? restanteCap : restanteLibro, velocidad);
    if (m === null) return 'Aprendiendo tu velocidad de lectura';
    return `${formatoMin(m)} restantes en el ${aj.info === 'capitulo' ? 'capítulo' : 'libro'}`;
  })();
  const ciclar = () =>
    setAj((a) => ({
      ...a,
      info: (['ubicacion', 'capitulo', 'libro', 'ninguno'] as const)[(['ubicacion', 'capitulo', 'libro', 'ninguno'].indexOf(a.info) + 1) % 4],
    }));
  const marca = (c: Color) => (pg.oscuro ? `${TONO_COLOR[c]}80` : TONO_COLOR[c]);
  const chip = (activo: boolean) => `min-h-11 rounded-xl border px-3 text-[15px] ${activo ? 'border-current font-semibold' : 'border-current/20 opacity-80'}`;
  const M = MARGEN[aj.margen];
  const estiloTexto = {
    fontFamily: FUENTES[aj.fuente].pila,
    fontSize: `${aj.tamano}px`,
    fontWeight: aj.negrita ? 600 : 400,
    lineHeight: INTERLINEADO[aj.interlineado],
    textAlign: aj.alineacion === 'justificado' ? ('justify' as const) : ('left' as const),
    hyphens: 'auto' as const,
  };

  const contenido = capOk && (
    <article
      ref={articulo}
      lang="es"
      style={
        aj.continuo
          ? {
              ...estiloTexto,
              padding: `16px ${M}px 0`,
              maxWidth: 680,
              margin: '0 auto',
            }
          : {
              ...estiloTexto,
              height: '100%',
              width: '100%',
              boxSizing: 'border-box',
              columnWidth: `calc(100vw - ${2 * M}px)`,
              columnGap: `${2 * M}px`,
              columnFill: 'auto',
              padding: `0 ${M}px`,
              transform: `translateX(-${pag * 100}%)`,
              transition: aj.animacion === 'deslizar' ? 'transform 280ms ease-out' : 'none',
            }
      }
    >
      {capOk.bloques.map((bl, i) => {
        const ts = tramos(bl.x.length, rangosEnBloque(i, bl.x.length, deCap));
        const trozos = (desde: number, hasta: number) =>
          conCursivas(desde, hasta, bl.c).map((c) => (c.cursiva ? <em key={c.desde}>{bl.x.slice(c.desde, c.hasta)}</em> : bl.x.slice(c.desde, c.hasta)));
        const hijos = ts.map((s) =>
          s.id ? (
            <mark
              key={s.desde}
              data-res={s.id}
              data-color={s.color}
              style={{
                background: marca(s.color!),
                color: pg.oscuro ? pg.texto : '#111',
                borderRadius: 2,
              }}
            >
              {trozos(s.desde, s.hasta)}
            </mark>
          ) : (
            <span key={s.desde}>{trozos(s.desde, s.hasta)}</span>
          ),
        );
        if (bl.k === 'h')
          return (
            <h2
              key={i}
              data-b={i}
              className="mb-4 mt-6 font-semibold"
              style={{
                fontSize: '1.25em',
                lineHeight: 1.3,
                textAlign: 'center',
                breakAfter: 'avoid',
              }}
            >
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
      {aj.continuo && (
        <div className="mt-10 flex justify-between gap-3 pb-32" style={{ fontFamily: FUENTES.sans.pila, fontSize: 15 }}>
          <button type="button" disabled={n === 0} className={`${chip(false)} disabled:opacity-30`} onClick={(e) => (e.stopPropagation(), ir(n - 1, 0, false))}>
            ← Anterior
          </button>
          {ultimoCap ? (
            <button type="button" className={chip(true)} onClick={(e) => (e.stopPropagation(), setPanel('fin'))}>
              Fin del libro
            </button>
          ) : (
            <button type="button" className={chip(true)} onClick={(e) => (e.stopPropagation(), ir(n + 1, 0, false))}>
              Siguiente capítulo →
            </button>
          )}
        </div>
      )}
    </article>
  );

  // Menú de selección: encima del texto, o debajo si no hay espacio.
  const menuArriba = sel ? sel.arriba > 150 : true;
  const menuTop = sel ? (menuArriba ? Math.max(8, sel.arriba - 76) : Math.min(window.innerHeight - 150, sel.abajo + 12)) : 0;
  const zonaTexto = {
    top: 'calc(var(--safe-top, 0px) + 18px)',
    bottom: 'calc(var(--safe-bottom, 0px) + 30px)',
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Leer ${t?.titulo ?? tituloLibro ?? 'el libro'}`}
      className="fixed inset-0 z-50 overflow-hidden"
      style={{ background: pg.fondo, color: pg.texto }}
      data-pagina={paginaEfectiva(aj, oscuroSis)}
      data-modo={aj.continuo ? 'continuo' : 'paginas'}
      data-giros={giros}
    >
      {/* Texto */}
      <div
        ref={caja}
        onScroll={alMover}
        onPointerDown={alTocar}
        onPointerMove={alMoverDedo}
        onPointerUp={alSoltar}
        onPointerCancel={() => {
          toque.current = null;
          void soltarArrastre();
        }}
        className={`absolute inset-x-0 ${aj.continuo ? 'overflow-y-auto overscroll-contain' : 'overflow-hidden'}`}
        style={{ ...zonaTexto, WebkitOverflowScrolling: 'touch', touchAction: aj.continuo ? 'pan-y' : 'pinch-zoom' }}
        data-testid="pagina-lector"
        data-pag={pag}
        data-paginas={paginas}
      >
        {error && (
          <p role="alert" className="p-6 text-[16px]">
            {error}
          </p>
        )}
        {!error && !capOk && (
          <p role="status" className="p-6 text-center" style={{ color: pg.suave }}>
            Abriendo…
          </p>
        )}
        {contenido}
      </div>

      {!aj.continuo && <div ref={capaCurl} aria-hidden="true" className="pointer-events-none absolute inset-x-0 z-[4]" style={zonaTexto} />}

      {marcado && (
        <div
          aria-label="Página marcada"
          role="img"
          className="pointer-events-none absolute right-6 top-0 z-[6] h-9 w-5"
          style={{
            background: '#2F7DF6',
            clipPath: 'polygon(0 0,100% 0,100% 100%,50% 75%,0 100%)',
          }}
        />
      )}

      {aj.atenuar > 0 && <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[7] bg-black" style={{ opacity: aj.atenuar / 100 }} />}

      {barras && (
        <>
          <div
            className="absolute inset-x-0 top-0 z-10 flex items-center gap-0.5 border-b px-1 pb-1 shadow-sm"
            style={{
              background: pg.fondo,
              borderColor: `${pg.suave}40`,
              paddingTop: 'calc(var(--safe-top, 0px) + 6px)',
            }}
          >
            <button type="button" aria-label="Cerrar el lector" className="min-h-11 min-w-11 text-[22px]" onClick={salir}>
              ✕
            </button>
            <p className="min-w-0 flex-1 truncate text-center text-[13px]" style={{ color: pg.suave }}>
              {capOk?.titulo ?? t?.titulo ?? ''}
            </p>
            <button type="button" aria-label="Buscar en el libro" className="flex min-h-11 min-w-10 items-center justify-center" onClick={() => setPanel('buscar')}>
              <Icono d={I_BUSCAR} />
            </button>
            <button type="button" aria-label="Índice" className="flex min-h-11 min-w-10 items-center justify-center" onClick={() => setPanel('indice')}>
              <Icono d={I_INDICE} />
            </button>
            <button type="button" aria-label="Mi cuaderno" className="flex min-h-11 min-w-10 items-center justify-center" onClick={() => setPanel('cuaderno')}>
              <Icono d={I_CUADERNO} />
            </button>
            <button
              type="button"
              aria-label={marcado ? 'Quitar marcador' : 'Marcar esta página'}
              aria-pressed={marcado}
              className="flex min-h-11 min-w-10 items-center justify-center"
              onClick={() => void alternarMarcador()}
            >
              <span style={marcado ? { color: '#2F7DF6' } : undefined}>
                <Icono d={I_MARCADOR} relleno={marcado} />
              </span>
            </button>
            <button type="button" aria-label="Ajustes de lectura" className="min-h-11 min-w-10 font-serif text-[19px]" onClick={() => setPanel('ajustes')}>
              Aa
            </button>
          </div>
          {/* Barra para saltar a cualquier parte del libro, con X-Ray, Escuchar y «Volver» */}
          <div
            className="absolute inset-x-0 z-10 border-t px-4 pt-1"
            style={{
              background: pg.fondo,
              borderColor: `${pg.suave}40`,
              bottom: 'calc(var(--safe-bottom, 0px) + 30px)',
            }}
          >
            <div className="flex items-center gap-3 text-[13px]" style={{ color: pg.suave }}>
              <button type="button" className="min-h-9 shrink-0 underline" onClick={() => setPanel('xray')}>
                X-Ray
              </button>
              <button type="button" className="min-h-9 shrink-0 underline" onClick={() => setPanel('escuchar')}>
                Escuchar
              </button>
              {volver && (
                <button
                  type="button"
                  className="ml-auto min-h-9 shrink-0 rounded-full border px-3"
                  style={{ borderColor: `${pg.suave}60` }}
                  onClick={() => (ir(volver.n, volver.b, false), setVolver(null))}
                >
                  ↩ Volver al {Math.floor(volver.pct)} %
                </button>
              )}
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={0.5}
              value={destinoBarra ?? pct}
              aria-label="Ir a otra parte del libro"
              className="w-full"
              onChange={(e) => setDestinoBarra(Number(e.target.value))}
              onPointerUp={() => {
                if (destinoBarra !== null) void irAPorcentaje(destinoBarra);
                setDestinoBarra(null);
              }}
              onKeyUp={(e) => {
                if (e.key.startsWith('Arrow') && destinoBarra !== null) void irAPorcentaje(destinoBarra);
                setDestinoBarra(null);
              }}
            />
            <p className="pb-1 text-center text-[11px]" style={{ color: pg.suave }}>
              {destinoBarra !== null ? `Ir al ${Math.floor(destinoBarra)} %` : capOk ? `${capOk.titulo} · ${Math.floor(pct)} %` : ''}
            </p>
          </div>
        </>
      )}

      {/* Pie al estilo Kindle */}
      <div
        className="absolute inset-x-0 bottom-0 z-[8] flex items-center justify-between gap-2 px-4 text-[12px]"
        style={{
          color: pg.suave,
          paddingBottom: 'calc(var(--safe-bottom, 0px) + 6px)',
          minHeight: 30,
          background: pg.fondo,
        }}
      >
        <button type="button" className="min-h-8 truncate text-left" onClick={ciclar} aria-label="Cambiar la información de progreso">
          {infoIzq}
        </button>
        {aj.reloj && (
          <span>
            {ahora.toLocaleTimeString('es-PE', {
              hour: '2-digit',
              minute: '2-digit',
            })}
          </span>
        )}
        {aj.porcentaje && <span data-testid="porcentaje">{Math.floor(pct)} %</span>}
      </div>

      {aviso && (
        <p role="status" className="pointer-events-none absolute inset-x-4 top-20 z-30 rounded-xl bg-black/80 px-3 py-2 text-center text-[14px] text-white">
          {aviso}
        </p>
      )}

      {/* Menú de selección como el del Kindle */}
      {sel && !obra && (
        <div
          role="toolbar"
          aria-label="Resaltar la selección"
          className="absolute inset-x-2 z-30 mx-auto max-w-[460px] rounded-2xl bg-[#2b2b2b] p-1.5 text-white shadow-xl"
          style={{ top: menuTop }}
        >
          {paleta ? (
            <div className="flex items-center justify-around gap-2 px-1 py-1">
              {COLORES.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Resaltar en ${NOMBRE_COLOR[c].toLowerCase()}`}
                  className="h-10 w-10 rounded-full ring-2 ring-white/30"
                  style={{ background: TONO_COLOR[c] }}
                  onPointerDown={(e) => e.preventDefault()}
                  onClick={() => void resaltar(c)}
                />
              ))}
            </div>
          ) : (
            <div className="flex items-stretch justify-around text-[11px]">
              <BotonMenu etiqueta="Subrayar" titulo={`Subrayar en ${NOMBRE_COLOR[aj.color].toLowerCase()}`} onClick={() => void resaltar(aj.color)}>
                <span className="block h-6 w-6 rounded-full" style={{ background: TONO_COLOR[aj.color] }} />
              </BotonMenu>
              <BotonMenu etiqueta="Colores" onClick={() => setPaleta(true)}>
                <span className="flex gap-0.5">
                  {COLORES.map((c) => (
                    <span key={c} className="block h-4 w-1.5 rounded-sm" style={{ background: TONO_COLOR[c] }} />
                  ))}
                </span>
              </BotonMenu>
              <BotonMenu
                etiqueta="Nota"
                onClick={() => {
                  const nota = prompt('Nota para este resaltado');
                  if (nota !== null) void resaltar(aj.color, nota.trim() || undefined);
                }}
              >
                ✎
              </BotonMenu>
              <BotonMenu
                etiqueta="Copiar"
                onClick={() =>
                  void navigator.clipboard?.writeText(sel.texto).then(
                    () => setAviso('Copiado.'),
                    () => undefined,
                  )
                }
              >
                ⧉
              </BotonMenu>
              {typeof navigator !== 'undefined' && 'share' in navigator && (
                <BotonMenu
                  etiqueta="Compartir"
                  onClick={() =>
                    void navigator
                      .share({
                        text: `«${sel.texto}»${t ? ` (${t.titulo}, ${t.autor})` : ''}`,
                      })
                      .catch(() => undefined)
                  }
                >
                  ⇪
                </BotonMenu>
              )}
              <BotonMenu etiqueta="Buscar" onClick={() => setConsulta(sel.texto)}>
                ⌕
              </BotonMenu>
              <BotonMenu
                etiqueta="Es un libro"
                onClick={() => {
                  setObra(sel);
                  document.getSelection()?.removeAllRanges();
                  setSel(null);
                  setConsulta(null);
                }}
              >
                📖
              </BotonMenu>
            </div>
          )}
        </div>
      )}

      {consulta && !obra && <FichaConsulta termino={consulta} idioma={aj.idioma} cambiarIdioma={(i) => setAj({ ...aj, idioma: i })} cerrar={() => setConsulta(null)} />}

      {obra && capOk && (
        <BuscarObra
          libroId={id}
          inicial={obra.texto}
          oscuro={pg.oscuro}
          lugar={{
            n: capOk.n,
            b: obra.b,
            donde: capOk.titulo.slice(0, 120),
            fragmento: obra.texto.slice(0, 300),
          }}
          cerrar={() => setObra(null)}
          guardado={(titulo) => {
            setObra(null);
            setAviso(`«${titulo}» quedó en «Libros que menciona».`);
          }}
        />
      )}

      {abierto && (
        <Hoja titulo="Resaltado" cerrar={() => setAbierto(null)} pag={pg}>
          <p
            className="line-clamp-4 rounded-lg p-2 text-[15px]"
            style={{
              background: marca(abierto.color),
              color: pg.oscuro ? pg.texto : '#111',
            }}
          >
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
            <button
              type="button"
              className={chip(false)}
              onClick={() =>
                void navigator.clipboard?.writeText(abierto.texto).then(
                  () => setAviso('Copiado.'),
                  () => undefined,
                )
              }
            >
              Copiar
            </button>
            <button type="button" className={chip(false)} onClick={() => void editar(abierto, { borrar: true })}>
              Quitar resaltado
            </button>
          </div>
        </Hoja>
      )}

      {panel === 'indice' && t && (
        <Hoja titulo="Índice" cerrar={() => setPanel(null)} pag={pg}>
          <ol className="max-h-[60vh] overflow-y-auto">
            {t.indice.map((c, i) => (
              <li key={c.n}>
                <button
                  type="button"
                  aria-current={c.n === n ? 'true' : undefined}
                  className={`flex min-h-11 w-full items-center justify-between gap-3 border-b py-2 text-left text-[15px] ${c.n === n ? 'font-semibold' : ''}`}
                  style={{ borderColor: `${pg.suave}30` }}
                  onClick={() => ir(c.n)}
                >
                  <span className="min-w-0 truncate">{c.titulo}</span>
                  <span className="shrink-0 text-[12px]" style={{ color: pg.suave }}>
                    {Math.floor(porcentajeLeido(caracteres, i, 0, null))} %
                  </span>
                </button>
              </li>
            ))}
          </ol>
        </Hoja>
      )}

      {panel === 'cuaderno' && t && (
        <Cuaderno
          t={t}
          res={res}
          marcadores={marcadores}
          caracteres={caracteres}
          pag={pg}
          ir={ir}
          cerrar={() => setPanel(null)}
          quitarMarcador={async (m) => {
            const r = await chronos.marcador(id, { n: m.n, b: m.b, texto: '' }).catch(() => null);
            if (r?.quitado) setMarcadores((ms) => ms.filter((x) => x.id !== r.quitado));
          }}
        />
      )}

      {panel === 'buscar' && t && <BuscarEnLibro t={t} obtenerCap={obtenerCap} pag={pg} ir={ir} cerrar={() => setPanel(null)} />}

      {panel === 'xray' && t && <XRay t={t} obtenerCap={obtenerCap} pag={pg} ir={ir} cerrar={() => setPanel(null)} />}

      {panel === 'escuchar' && capOk && (
        <Hoja titulo="Escuchar desde aquí" cerrar={() => setPanel(null)} pag={pg}>
          <p className="text-[14px]" style={{ color: pg.suave }}>
            Lee en voz alta el resto de «{capOk.titulo}» con la voz del iPhone, desde donde vas.
          </p>
          <div className="mt-2">
            <Escuchar
              etiqueta="Escuchar el capítulo"
              texto={capOk.bloques
                .slice(bloqueActual)
                .map((b) => b.x)
                .join('\n\n')}
            />
          </div>
        </Hoja>
      )}

      {panel === 'fin' && (
        <Hoja titulo="Fin del libro" cerrar={() => setPanel(null)} pag={pg}>
          <p className="text-[15px]">Llegaste al final de «{t?.titulo ?? tituloLibro}». ¿Lo marcamos como terminado?</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              className={chip(true)}
              onClick={() => {
                enviarSesion();
                void chronos.avance(id, { terminar: true }).then(
                  () => (setAviso('¡Terminado! Quedó en tu progreso.'), setPanel(null)),
                  (e) => setAviso(e instanceof Error ? e.message : 'No pude marcarlo.'),
                );
              }}
            >
              Marcar como terminado
            </button>
            <button type="button" className={chip(false)} onClick={() => setPanel('cuaderno')}>
              Ver mi cuaderno
            </button>
            <button type="button" className={chip(false)} onClick={salir}>
              Volver a la ficha
            </button>
          </div>
        </Hoja>
      )}

      {panel === 'ajustes' && (
        <Hoja titulo="" cerrar={() => setPanel(null)} pag={pg}>
          <div role="tablist" aria-label="Ajustes" className="grid grid-cols-4 gap-1 border-b pb-1" style={{ borderColor: `${pg.suave}40` }}>
            {(
              [
                ['fuente', 'Fuente'],
                ['diseno', 'Diseño'],
                ['temas', 'Temas'],
                ['mas', 'Más'],
              ] as const
            ).map(([k, txt]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={pestana === k}
                className={`min-h-11 border-b-2 text-[15px] ${pestana === k ? 'border-current font-semibold' : 'border-transparent opacity-70'}`}
                onClick={() => setPestana(k)}
              >
                {txt}
              </button>
            ))}
          </div>
          <div className="mt-3 max-h-[55vh] space-y-4 overflow-y-auto text-[15px]">
            {pestana === 'fuente' && (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {(Object.keys(FUENTES) as (keyof typeof FUENTES)[]).map((f) => (
                    <button
                      key={f}
                      type="button"
                      aria-pressed={aj.fuente === f}
                      className={chip(aj.fuente === f)}
                      style={{ fontFamily: FUENTES[f].pila }}
                      onClick={() => setAj({ ...aj, fuente: f })}
                    >
                      {FUENTES[f].nombre}
                    </button>
                  ))}
                </div>
                <label className="block">
                  Tamaño · {aj.tamano}
                  <div className="mt-1 flex items-center gap-3">
                    <span className="text-[13px]">A</span>
                    <input
                      type="range"
                      min={14}
                      max={32}
                      step={1}
                      value={aj.tamano}
                      onChange={(e) => setAj({ ...aj, tamano: Number(e.target.value) })}
                      className="flex-1"
                      aria-label="Tamaño de letra"
                    />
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
                        style={{
                          background: PAGINAS[p].fondo,
                          color: PAGINAS[p].texto,
                        }}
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
                <label className="block">
                  Atenuar · {aj.atenuar} %
                  <input
                    type="range"
                    min={0}
                    max={70}
                    step={5}
                    value={aj.atenuar}
                    onChange={(e) => setAj({ ...aj, atenuar: Number(e.target.value) })}
                    className="mt-1 w-full"
                    aria-label="Atenuar la pantalla"
                  />
                  <span className="text-[12px]" style={{ color: pg.suave }}>
                    Oscurece la página dentro de Chronos. El brillo del iPhone se cambia en el Centro de control.
                  </span>
                </label>
                <Opciones
                  etiqueta="Márgenes"
                  valor={aj.margen}
                  opciones={[
                    ['estrecho', 'Estrechos'],
                    ['normal', 'Normales'],
                    ['ancho', 'Anchos'],
                  ]}
                  cambiar={(v) => setAj({ ...aj, margen: v })}
                  chip={chip}
                />
                <Opciones
                  etiqueta="Interlineado"
                  valor={aj.interlineado}
                  opciones={[
                    ['compacto', 'Compacto'],
                    ['normal', 'Normal'],
                    ['amplio', 'Amplio'],
                  ]}
                  cambiar={(v) => setAj({ ...aj, interlineado: v })}
                  chip={chip}
                />
                <Opciones
                  etiqueta="Alineación"
                  valor={aj.alineacion}
                  opciones={[
                    ['justificado', 'Justificada'],
                    ['izquierda', 'A la izquierda'],
                  ]}
                  cambiar={(v) => setAj({ ...aj, alineacion: v })}
                  chip={chip}
                />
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
                        <button
                          type="button"
                          aria-label={`Borrar el tema ${tm.nombre}`}
                          className="min-h-11 min-w-11"
                          onClick={() => setTemas(temas.filter((_, j) => j !== i - TEMAS_BASE.length))}
                        >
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
                      setTemas([
                        ...temas,
                        {
                          nombre: nombre.trim().slice(0, 40),
                          ajustes: {
                            fuente,
                            tamano,
                            negrita,
                            margen,
                            interlineado,
                            alineacion,
                            pagina,
                            sistema,
                          },
                        },
                      ]);
                    }
                  }}
                >
                  + Guardar los ajustes actuales como tema
                </button>
              </>
            )}
            {pestana === 'mas' && (
              <>
                <Opciones
                  etiqueta="Paso de página"
                  valor={aj.continuo ? 'continuo' : 'paginas'}
                  opciones={[
                    ['paginas', 'Páginas'],
                    ['continuo', 'Desplazamiento continuo'],
                  ]}
                  cambiar={(v) => setAj({ ...aj, continuo: v === 'continuo' })}
                  chip={chip}
                />
                {!aj.continuo && (
                  <Opciones
                    etiqueta="Animación al pasar página"
                    valor={aj.animacion}
                    opciones={[
                      ['pagina', 'Pasar página'],
                      ['deslizar', 'Deslizar'],
                      ['ninguna', 'Ninguna'],
                    ]}
                    cambiar={(v) => setAj({ ...aj, animacion: v })}
                    chip={chip}
                  />
                )}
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
                  <p className="text-[13px]" style={{ color: pg.suave }}>
                    El tiempo restante sale de tu velocidad real en este lector; hasta reunir unos minutos de lectura dice «Aprendiendo tu velocidad de lectura». Una ubicación
                    equivale a unos 150 caracteres.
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
                <label className="flex min-h-11 items-center justify-between gap-3">
                  Abrir el diccionario al seleccionar una palabra
                  <input type="checkbox" checked={aj.consultaAuto} onChange={(e) => setAj({ ...aj, consultaAuto: e.target.checked })} className="h-6 w-6 shrink-0" />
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

function BotonMenu({ etiqueta, titulo, onClick, children }: { etiqueta: string; titulo?: string; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-label={titulo ?? etiqueta}
      className="flex min-h-12 min-w-10 flex-col items-center justify-center gap-1 px-1"
      onPointerDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      <span className="flex h-6 items-center text-[17px]">{children}</span>
      <span>{etiqueta}</span>
    </button>
  );
}

/** Ficha de consulta: Diccionario (Wikcionario), Wikipedia y Traducción, como la del Kindle. */
function FichaConsulta({
  termino,
  idioma,
  cambiarIdioma,
  cerrar,
}: {
  termino: string;
  idioma: keyof typeof IDIOMAS_TRADUCCION;
  cambiarIdioma: (i: keyof typeof IDIOMAS_TRADUCCION) => void;
  cerrar: () => void;
}) {
  type R = Awaited<ReturnType<typeof chronos.consulta>>;
  const [dic, setDic] = useState<R | null | 'cargando'>('cargando');
  const [wiki, setWiki] = useState<R | null | 'cargando'>('cargando');
  const [trad, setTrad] = useState<string | null>(null);
  const [estadoTrad, setEstadoTrad] = useState('');
  const palabra = /^[\p{L}\p{N}'’-]+$/u.test(termino);
  useEffect(() => {
    setDic(palabra ? 'cargando' : null);
    setWiki('cargando');
    setTrad(null);
    setEstadoTrad('');
    if (palabra) chronos.consulta(termino, 'diccionario').then(setDic, () => setDic(null));
    chronos.consulta(termino.slice(0, 120), 'wikipedia').then(setWiki, () => setWiki(null));
  }, [termino, palabra]);
  const traducir = (a: string) => {
    setEstadoTrad('Traduciendo…');
    chronos.traducir(termino.slice(0, 1500), a).then(
      (r) => (setTrad(r.traduccion), setEstadoTrad('')),
      (e) => setEstadoTrad(e instanceof Error ? e.message : 'No pude traducir ahora.'),
    );
  };
  const d = dic && dic !== 'cargando' ? dic.diccionario : null;
  const w = wiki && wiki !== 'cargando' ? wiki.wikipedia : null;
  return (
    <div
      role="dialog"
      aria-label="Consulta"
      className="absolute inset-x-0 bottom-0 z-20 max-h-[50vh] overflow-y-auto rounded-t-2xl bg-[#1C1C1E] p-4 text-[#EDEDED] shadow-2xl"
      style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 16px)' }}
    >
      <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/30" />
      <div className="flex items-center justify-between">
        <p className="truncate text-[17px] font-semibold">{termino}</p>
        <button type="button" aria-label="Cerrar la consulta" className="min-h-11 min-w-11 text-[20px]" onClick={cerrar}>
          ✕
        </button>
      </div>
      {palabra && (
        <section className="mt-2 rounded-xl bg-black/60 p-3" aria-label="Diccionario">
          <h3 className="text-[15px] font-semibold">Diccionario</h3>
          {dic === 'cargando' && <p className="text-[14px] opacity-70">Buscando…</p>}
          {dic !== 'cargando' && !d && <p className="text-[14px] opacity-70">El Wikcionario no tiene esta palabra en español.</p>}
          {d && (
            <div className="mt-1 text-[14px]">
              <p className="font-semibold">
                {d.palabra}
                {d.forma ? <span className="font-normal opacity-70"> (de «{d.forma}»)</span> : null}
              </p>
              {d.etimologia && <p className="opacity-80">{d.etimologia}</p>}
              {d.entradas.map((e, i) => (
                <div key={i} className="mt-1">
                  <p className="italic opacity-80">{e.categoria}</p>
                  <ol className="list-decimal pl-5">
                    {e.acepciones.slice(0, 4).map((a, j) => (
                      <li key={j}>{a}</li>
                    ))}
                  </ol>
                </div>
              ))}
              {dic && dic !== 'cargando' && dic.enlace && (
                <a href={dic.enlace} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[13px] text-[#6FA8FF] underline">
                  Fuente: Wikcionario ↗
                </a>
              )}
            </div>
          )}
        </section>
      )}
      <section className="mt-2 rounded-xl bg-black/60 p-3" aria-label="Wikipedia">
        <h3 className="text-[15px] font-semibold">Wikipedia</h3>
        {wiki === 'cargando' && <p className="text-[14px] opacity-70">Buscando…</p>}
        {wiki !== 'cargando' && !w && <p className="text-[14px] opacity-70">Wikipedia en español no tiene un artículo con ese nombre.</p>}
        {w && (
          <div className="mt-1 text-[14px]">
            <p className="font-semibold">{w.titulo}</p>
            {w.desambiguacion && <p className="opacity-70">Tiene varios significados; abre el artículo para elegir.</p>}
            <p className="line-clamp-6">{w.resumen}</p>
            {w.enlace && (
              <a href={w.enlace} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-[13px] text-[#6FA8FF] underline">
                Abrir en Wikipedia ↗
              </a>
            )}
          </div>
        )}
      </section>
      <section className="mt-2 rounded-xl bg-black/60 p-3" aria-label="Traducción">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[15px] font-semibold">Traducción</h3>
          <select
            aria-label="Idioma de la traducción"
            value={idioma}
            onChange={(e) => cambiarIdioma(e.target.value as keyof typeof IDIOMAS_TRADUCCION)}
            className="rounded-lg bg-black px-2 py-1 text-[14px]"
          >
            {(Object.keys(IDIOMAS_TRADUCCION) as (keyof typeof IDIOMAS_TRADUCCION)[])
              .filter((k) => k !== 'es')
              .map((k) => (
                <option key={k} value={k}>
                  {IDIOMAS_TRADUCCION[k]}
                </option>
              ))}
          </select>
        </div>
        {trad && <p className="mt-1 text-[15px]">{trad}</p>}
        {estadoTrad && <p className="mt-1 text-[14px] opacity-70">{estadoTrad}</p>}
        <button type="button" className="mt-2 min-h-10 rounded-full border border-white/25 px-4 text-[14px]" onClick={() => traducir(idioma)}>
          Traducir al {IDIOMAS_TRADUCCION[idioma].toLowerCase()}
        </button>
        <p className="mt-1 text-[11px] opacity-60">Traducción automática.</p>
      </section>
    </div>
  );
}

/** Mi cuaderno (como «My Notebook» del Kindle): resaltados, notas, marcadores y tarjetas para repasar. */
function Cuaderno({
  t,
  res,
  marcadores,
  caracteres,
  pag,
  ir,
  cerrar,
  quitarMarcador,
}: {
  t: TextoLibro;
  res: Resaltado[];
  marcadores: Marcador[];
  caracteres: number[];
  pag: Estilo;
  ir: (n: number, b?: number) => void;
  cerrar: () => void;
  quitarMarcador: (m: Marcador) => Promise<void>;
}) {
  const [vista, setVista] = useState<'resaltados' | 'notas' | 'marcadores' | 'tarjetas'>('resaltados');
  const [filtro, setFiltro] = useState<Color | 'todos'>('todos');
  const [i, setI] = useState(0);
  const [vuelta, setVuelta] = useState(false);
  const orden = [...res].sort((a, b) => a.n - b.n || a.b - b.b || a.ini - b.ini);
  const conNota = orden.filter((r) => r.nota);
  const ubic = (n: number) => Math.floor(caracteres.slice(0, n).reduce((a, c) => a + c, 0) / 150) + 1;
  const exportar = () => {
    const md = [
      `# ${t.titulo}`,
      t.autor ? `*${t.autor}*` : '',
      '',
      '## Resaltados',
      ...orden.map(
        (r) =>
          `> ${r.texto.replace(/\n/g, '\n> ')}\n\n— ${NOMBRE_COLOR[r.color]} · ${t.indice[r.n]?.titulo ?? ''} · ubicación ${ubic(r.n)}${r.nota ? `\n\nNota: ${r.nota}` : ''}\n`,
      ),
      ...(marcadores.length ? ['## Marcadores', ...marcadores.map((m) => `- ${t.indice[m.n]?.titulo ?? ''}: ${m.texto.slice(0, 120)}…`)] : []),
    ].join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
    a.download = `Cuaderno - ${t.titulo.replace(/[^\p{L}\p{N} ._-]/gu, '')}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const chip = (activo: boolean) => `min-h-10 rounded-full border px-3 text-[13px] ${activo ? 'border-current font-semibold' : 'border-current/20 opacity-80'}`;
  const tarjeta = orden[Math.min(i, Math.max(0, orden.length - 1))];
  return (
    <Hoja titulo={`Mi cuaderno (${res.length})`} cerrar={cerrar} pag={pag}>
      <div className="flex flex-wrap gap-1" role="tablist">
        {(
          [
            ['resaltados', `Resaltados (${res.length})`],
            ['notas', `Notas (${conNota.length})`],
            ['marcadores', `Marcadores (${marcadores.length})`],
            ['tarjetas', 'Tarjetas'],
          ] as const
        ).map(([k, txt]) => (
          <button key={k} type="button" role="tab" aria-selected={vista === k} className={chip(vista === k)} onClick={() => (setVista(k), setI(0), setVuelta(false))}>
            {txt}
          </button>
        ))}
        <button type="button" disabled={!res.length && !marcadores.length} className={`${chip(false)} ml-auto disabled:opacity-40`} onClick={exportar}>
          Exportar
        </button>
      </div>
      {vista === 'resaltados' && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={filtro === 'todos'} className={chip(filtro === 'todos')} onClick={() => setFiltro('todos')}>
            Todos
          </button>
          {COLORES.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={filtro === c}
              aria-label={`Solo ${NOMBRE_COLOR[c].toLowerCase()}`}
              className={`h-9 w-9 rounded-full ${filtro === c ? 'ring-4 ring-current' : ''}`}
              style={{ background: TONO_COLOR[c] }}
              onClick={() => setFiltro(c)}
            />
          ))}
        </div>
      )}
      {(vista === 'resaltados' || vista === 'notas') && (
        <ul className="mt-3 max-h-[50vh] space-y-2 overflow-y-auto">
          {(vista === 'notas' ? conNota : orden.filter((r) => filtro === 'todos' || r.color === filtro)).map((r) => (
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
          {!res.length && (
            <li className="text-[14px]" style={{ color: pag.suave }}>
              Mantén presionado el texto, ajusta la selección y elige un color.
            </li>
          )}
        </ul>
      )}
      {vista === 'marcadores' && (
        <ul className="mt-3 max-h-[50vh] space-y-2 overflow-y-auto">
          {marcadores.map((m) => (
            <li key={m.id} className="flex items-start gap-2">
              <button type="button" className="flex-1 rounded-xl border p-3 text-left" style={{ borderColor: `${pag.suave}40` }} onClick={() => ir(m.n, m.b)}>
                <span className="block text-[12px]" style={{ color: pag.suave }}>
                  🔖 {t.indice[m.n]?.titulo}
                </span>
                <span className="line-clamp-2 text-[14px]">{m.texto}</span>
              </button>
              <button type="button" aria-label="Quitar marcador" className="min-h-11 min-w-11" onClick={() => void quitarMarcador(m)}>
                ✕
              </button>
            </li>
          ))}
          {!marcadores.length && (
            <li className="text-[14px]" style={{ color: pag.suave }}>
              Toca el marcador arriba para marcar la página donde vas.
            </li>
          )}
        </ul>
      )}
      {vista === 'tarjetas' &&
        (tarjeta ? (
          <div className="mt-3">
            <p className="text-[12px]" style={{ color: pag.suave }}>
              Tarjeta {i + 1} de {orden.length}: el resaltado al frente; atrás, tu nota y dónde está.
            </p>
            <button
              type="button"
              className="mt-2 min-h-40 w-full rounded-2xl border-2 p-4 text-left text-[16px]"
              style={{ borderColor: TONO_COLOR[tarjeta.color] }}
              onClick={() => setVuelta((v) => !v)}
              aria-label="Voltear la tarjeta"
            >
              {vuelta ? (
                <>
                  <span className="block text-[13px]" style={{ color: pag.suave }}>
                    {t.indice[tarjeta.n]?.titulo}
                  </span>
                  <span className="mt-1 block">{tarjeta.nota ?? 'Sin nota: ¿qué te dice este pasaje? Escríbelo al tocar el resaltado.'}</span>
                </>
              ) : (
                <span className="line-clamp-6">{tarjeta.texto}</span>
              )}
            </button>
            <div className="mt-2 flex justify-between gap-2">
              <button type="button" className={chip(false)} disabled={i === 0} onClick={() => (setI(i - 1), setVuelta(false))}>
                ← Anterior
              </button>
              <button type="button" className={chip(false)} onClick={() => ir(tarjeta.n, tarjeta.b)}>
                Ir al pasaje
              </button>
              <button type="button" className={chip(false)} disabled={i >= orden.length - 1} onClick={() => (setI(i + 1), setVuelta(false))}>
                Siguiente →
              </button>
            </div>
          </div>
        ) : (
          <p className="mt-3 text-[14px]" style={{ color: pag.suave }}>
            Resalta pasajes y aquí se vuelven tarjetas para repasar.
          </p>
        ))}
    </Hoja>
  );
}

/** Todos los capítulos (de a 4), para buscar y para el X-Ray. */
async function todosLosCapitulos(t: TextoLibro, obtenerCap: (n: number) => Promise<Cap>, progreso: (a: number, b: number) => void) {
  const caps: Cap[] = [];
  for (let i = 0; i < t.indice.length; i += 4) {
    caps.push(...(await Promise.all(t.indice.slice(i, i + 4).map((c) => obtenerCap(c.n)))));
    progreso(Math.min(i + 4, t.indice.length), t.indice.length);
  }
  return caps;
}

function BuscarEnLibro({
  t,
  obtenerCap,
  pag,
  ir,
  cerrar,
}: {
  t: TextoLibro;
  obtenerCap: (n: number) => Promise<Cap>;
  pag: Estilo;
  ir: (n: number, b?: number) => void;
  cerrar: () => void;
}) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<{ n: number; b: number; antes: string; hit: string; despues: string }[] | null>(null);
  const [estado, setEstado] = useState('');
  const buscar = async () => {
    const qq = sinTildes(q.trim());
    if (qq.length < 2) return;
    setRes(null);
    try {
      const caps = await todosLosCapitulos(t, obtenerCap, (a, b) => setEstado(`Buscando… capítulo ${a} de ${b}`));
      const out: {
        n: number;
        b: number;
        antes: string;
        hit: string;
        despues: string;
      }[] = [];
      for (const c of caps)
        c.bloques.forEach((bl, b) => {
          const x = sinTildes(bl.x);
          let k = x.indexOf(qq);
          while (k !== -1 && out.length < 300) {
            out.push({
              n: c.n,
              b,
              antes: bl.x.slice(Math.max(0, k - 60), k),
              hit: bl.x.slice(k, k + qq.length),
              despues: bl.x.slice(k + qq.length, k + qq.length + 60),
            });
            k = x.indexOf(qq, k + qq.length);
          }
        });
      setRes(out);
      setEstado(out.length ? `${out.length}${out.length === 300 ? '+' : ''} resultados` : 'Sin resultados.');
    } catch {
      setEstado('No pude buscar ahora.');
    }
  };
  return (
    <Hoja titulo="Buscar en el libro" cerrar={cerrar} pag={pag}>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void buscar();
        }}
      >
        <input
          aria-label="Qué buscas"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-h-11 flex-1 rounded-xl border border-current/20 bg-transparent px-3 text-[16px]"
          placeholder="Palabra o frase"
        />
        <button type="submit" className="min-h-11 rounded-xl border border-current/30 px-4">
          Buscar
        </button>
      </form>
      {estado && (
        <p role="status" className="mt-2 text-[13px]" style={{ color: pag.suave }}>
          {estado}
        </p>
      )}
      <ul className="mt-2 max-h-[50vh] space-y-1 overflow-y-auto" aria-label="Resultados de la búsqueda">
        {res?.map((r, i) => (
          <li key={i}>
            <button type="button" className="w-full border-b py-2 text-left text-[14px]" style={{ borderColor: `${pag.suave}30` }} onClick={() => ir(r.n, r.b)}>
              <span className="block text-[11px]" style={{ color: pag.suave }}>
                {t.indice[r.n]?.titulo}
              </span>
              …{r.antes}
              <b className="rounded bg-[#ffe769] px-0.5 text-black">{r.hit}</b>
              {r.despues}…
            </button>
          </li>
        ))}
      </ul>
    </Hoja>
  );
}

function XRay({
  t,
  obtenerCap,
  pag,
  ir,
  cerrar,
}: {
  t: TextoLibro;
  obtenerCap: (n: number) => Promise<Cap>;
  pag: Estilo;
  ir: (n: number, b?: number) => void;
  cerrar: () => void;
}) {
  const [lista, setLista] = useState<ReturnType<typeof nombresFrecuentes> | null>(null);
  const [estado, setEstado] = useState('Preparando…');
  const [abierto, setAbierto] = useState<string | null>(null);
  useEffect(() => {
    todosLosCapitulos(t, obtenerCap, (a, b) => setEstado(`Leyendo el libro… ${a} de ${b}`)).then(
      (caps) => {
        const l = nombresFrecuentes(caps);
        setLista(l);
        setEstado(l.length ? '' : 'No encontré nombres que se repitan lo suficiente.');
      },
      () => setEstado('No pude preparar el X-Ray ahora.'),
    );
  }, [t, obtenerCap]);
  return (
    <Hoja titulo="X-Ray" cerrar={cerrar} pag={pag}>
      <p className="text-[13px]" style={{ color: pag.suave }}>
        Personajes, lugares y términos que más aparecen en el libro (por frecuencia, sin IA). Toca uno para ver dónde aparece.
      </p>
      {estado && (
        <p role="status" className="mt-2 text-[13px]">
          {estado}
        </p>
      )}
      <ul className="mt-2 max-h-[50vh] overflow-y-auto" aria-label="Nombres del X-Ray">
        {lista?.map((x) => (
          <li key={x.nombre} className="border-b" style={{ borderColor: `${pag.suave}30` }}>
            <button type="button" className="flex min-h-11 w-full items-center gap-3 text-left" onClick={() => setAbierto(abierto === x.nombre ? null : x.nombre)}>
              <span className="flex-1 font-semibold">{x.nombre}</span>
              <span className="text-[12px]" style={{ color: pag.suave }}>
                {x.veces} menciones
              </span>
              <span className="h-1.5 w-16 overflow-hidden rounded-full" style={{ background: `${pag.suave}30` }}>
                <span
                  className="block h-full"
                  style={{
                    width: `${Math.min(100, (x.veces / (lista[0]?.veces || 1)) * 100)}%`,
                    background: pag.suave,
                  }}
                />
              </span>
            </button>
            {abierto === x.nombre && (
              <div className="flex flex-wrap gap-1 pb-2">
                {x.lugares.slice(0, 30).map((l, i) => (
                  <button key={i} type="button" className="min-h-9 rounded-full border px-2 text-[12px]" style={{ borderColor: `${pag.suave}50` }} onClick={() => ir(l.n, l.b)}>
                    {t.indice[l.n]?.titulo.slice(0, 24)}
                  </button>
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
    </Hoja>
  );
}

function Opciones<T extends string>({
  etiqueta,
  valor,
  opciones,
  cambiar,
  chip,
}: {
  etiqueta: string;
  valor: T;
  opciones: [T, string][];
  cambiar: (v: T) => void;
  chip: (a: boolean) => string;
}) {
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

function Hoja({ titulo, cerrar, pag, children }: { titulo: string; cerrar: () => void; pag: Estilo; children: ReactNode }) {
  const fondo = pag.oscuro ? '#1C1C1E' : '#FFFFFF';
  return (
    <div className="absolute inset-0 z-40 flex items-end bg-black/40" onClick={cerrar}>
      <div
        role="dialog"
        aria-label={titulo || 'Ajustes de lectura'}
        className="w-full rounded-t-2xl p-4 shadow-2xl"
        style={{
          background: fondo,
          color: pag.oscuro ? '#EDEDED' : '#1A1A1A',
          paddingBottom: 'calc(var(--safe-bottom, 0px) + 16px)',
        }}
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
