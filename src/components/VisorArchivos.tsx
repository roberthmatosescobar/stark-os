// STARK OS 0.35.2 · Visor de archivos dentro de la app.
// En el iPhone, como app de inicio, abrir un PDF reemplaza la pantalla y no deja botón para volver.
// Este visor intercepta, en toda la app, los enlaces a PDF y a archivos de ARGOS: los muestra encima,
// con «Volver» (también el gesto o botón atrás) y «Compartir o guardar». Nada sale de tu sesión.
import { useCallback, useEffect, useRef, useState } from 'react';

type Abierto = { url: string; nombre: string };

/** ¿Este enlace es un archivo que debe verse dentro de la app? */
export function esArchivoInterno(href: string, base = location.href): URL | null {
  let u: URL;
  try {
    u = new URL(href, base);
  } catch {
    return null;
  }
  if (u.origin !== new URL(base).origin) return null;
  if (/^\/api\/private\/argos\/archivo\/[0-9a-f]{64}$/.test(u.pathname) || /\.pdf$/i.test(u.pathname)) return u;
  return null;
}

async function bajar(url: string) {
  const r = await fetch(url, { credentials: 'same-origin' });
  if (!r.ok) throw new Error(r.status === 401 ? 'Tu sesión venció: vuelve a entrar con tu passkey.' : 'No se pudo abrir el archivo.');
  return { datos: new Uint8Array(await r.arrayBuffer()), tipo: r.headers.get('content-type') ?? '' };
}

const nombreDe = (a: HTMLAnchorElement, u: URL) =>
  (a.getAttribute('aria-label') ?? '').replace(/^(Ver|Descargar)\s+/i, '').trim() || decodeURIComponent(u.pathname.split('/').pop() ?? 'archivo');

/** Compartir (iPhone: «Guardar en Archivos») o, si no se puede, descargar. */
async function compartirOGuardar(url: string, nombre: string) {
  const { datos, tipo } = await bajar(url);
  const esPdf = tipo.includes('pdf') || (datos[0] === 0x25 && datos[1] === 0x50);
  const fichero = new File([datos], /\.\w{2,4}$/.test(nombre) ? nombre : `${nombre}${esPdf ? '.pdf' : ''}`, { type: tipo || 'application/octet-stream' });
  if (navigator.canShare?.({ files: [fichero] })) {
    await navigator.share({ files: [fichero], title: fichero.name }).catch(() => undefined);
    return;
  }
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(fichero);
  enlace.download = fichero.name;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(enlace.href), 30_000);
}

export function VisorArchivos() {
  const [abierto, setAbierto] = useState<Abierto | null>(null);
  const abiertoRef = useRef<Abierto | null>(null);
  abiertoRef.current = abierto;

  const cerrar = useCallback(() => {
    if (history.state?.visorArchivo) history.back();
    else setAbierto(null);
  }, []);

  useEffect(() => {
    const alClic = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!a || a.hasAttribute('data-sin-visor')) return;
      const u = esArchivoInterno(a.getAttribute('href') ?? '');
      if (!u) return;
      e.preventDefault();
      const nombre = nombreDe(a, u);
      if (u.searchParams.has('descargar')) {
        u.searchParams.delete('descargar');
        void compartirOGuardar(u.toString(), nombre).catch((err) => alert(err instanceof Error ? err.message : 'No se pudo descargar.'));
        return;
      }
      history.pushState({ ...(history.state ?? {}), visorArchivo: true }, '');
      setAbierto({ url: u.toString(), nombre });
    };
    // Atrás (gesto, botón o «Volver») cierra el visor sin salir de la pantalla en la que estabas.
    const alVolver = () => {
      if (abiertoRef.current && !history.state?.visorArchivo) setAbierto(null);
    };
    document.addEventListener('click', alClic);
    window.addEventListener('popstate', alVolver);
    return () => {
      document.removeEventListener('click', alClic);
      window.removeEventListener('popstate', alVolver);
    };
  }, []);

  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && cerrar();
    document.addEventListener('keydown', tecla);
    const antes = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', tecla);
      document.body.style.overflow = antes;
    };
  }, [abierto, cerrar]);

  if (!abierto) return null;
  return <Visor a={abierto} cerrar={cerrar} />;
}

function Visor({ a, cerrar }: { a: Abierto; cerrar: () => void }) {
  const hoja = useRef<HTMLDivElement>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'error'>('cargando');
  const [msg, setMsg] = useState('');
  const [imagen, setImagen] = useState<string | null>(null);
  const [paginas, setPaginas] = useState(0);

  useEffect(() => {
    let vivo = true;
    let urlImagen: string | null = null;
    (async () => {
      const { datos, tipo } = await bajar(a.url);
      if (!vivo) return;
      if (tipo.startsWith('image/')) {
        urlImagen = URL.createObjectURL(new Blob([datos], { type: tipo }));
        setImagen(urlImagen);
        setEstado('ok');
        return;
      }
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
      const doc = await pdfjs.getDocument({ data: datos, isEvalSupported: false }).promise;
      if (!vivo) return;
      setPaginas(doc.numPages);
      setEstado('ok');
      const ancho = Math.min(hoja.current?.clientWidth ?? 380, 900);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      for (let n = 1; n <= Math.min(doc.numPages, 80) && vivo; n++) {
        const p = await doc.getPage(n);
        const v1 = p.getViewport({ scale: 1 });
        const vista = p.getViewport({ scale: (ancho / v1.width) * dpr });
        const lienzo = document.createElement('canvas');
        lienzo.width = Math.floor(vista.width);
        lienzo.height = Math.floor(vista.height);
        lienzo.style.width = '100%';
        lienzo.className = 'mb-3 rounded bg-white shadow';
        lienzo.setAttribute('aria-label', `Página ${n} de ${doc.numPages}`);
        lienzo.setAttribute('role', 'img');
        hoja.current?.appendChild(lienzo);
        await p.render({ canvasContext: lienzo.getContext('2d')!, viewport: vista }).promise;
      }
    })().catch((e) => {
      if (!vivo) return;
      setMsg(e instanceof Error ? e.message : 'No se pudo abrir el archivo.');
      setEstado('error');
    });
    return () => {
      vivo = false;
      if (urlImagen) URL.revokeObjectURL(urlImagen);
    };
  }, [a.url]);

  return (
    <div role="dialog" aria-modal="true" aria-label={a.nombre} className="fixed inset-0 z-[60] flex flex-col bg-bg">
      <div className="flex items-center gap-2 border-b border-white/10 bg-surface px-2 pb-2 pt-[calc(var(--safe-top,env(safe-area-inset-top))+8px)]">
        <button type="button" onClick={cerrar} className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 font-medium text-accent" aria-label="Volver">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
          Volver
        </button>
        <p className="min-w-0 flex-1 truncate text-center text-[14px] text-muted">
          {a.nombre}
          {paginas > 1 ? ` · ${paginas} págs.` : ''}
        </p>
        <button
          type="button"
          onClick={() => void compartirOGuardar(a.url, a.nombre).catch(() => undefined)}
          className="inline-flex min-h-11 items-center rounded-full px-3 text-[14px] text-accent"
          aria-label={`Compartir o guardar ${a.nombre}`}
        >
          Compartir
        </button>
      </div>
      <div className="flex-1 overflow-y-auto overscroll-contain px-3 py-3 pb-[calc(env(safe-area-inset-bottom)+16px)]">
        <div ref={hoja} className="mx-auto max-w-[900px]">
          {imagen ? <img src={imagen} alt={a.nombre} className="w-full rounded" /> : null}
        </div>
        {estado === 'cargando' ? (
          <p role="status" className="mt-8 text-center text-muted">
            Abriendo…
          </p>
        ) : null}
        {estado === 'error' ? <p className="mt-8 text-center text-muted">{msg}</p> : null}
        {paginas > 80 ? <p className="text-center text-[13px] text-muted">Se muestran las primeras 80 páginas. Usa «Compartir» para verlo completo.</p> : null}
      </div>
    </div>
  );
}
