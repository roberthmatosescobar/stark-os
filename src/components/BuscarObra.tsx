// Chronos 0.33 · Buscar una obra en Open Library y guardarla como libro mencionado (o sin datos verificados).
import { useEffect, useState } from 'react';
import { chronos, type Obra } from '../lib/chronos';

const mensaje = (e: unknown) => (e instanceof Error ? e.message : 'Algo salió mal.');

/** Buscar una obra en Open Library y guardarla como mencionada (o guardarla sin datos). */
export function BuscarObra({
  libroId,
  inicial,
  lugar,
  cerrar,
  guardado,
  oscuro = true,
}: {
  libroId: string;
  inicial: string;
  lugar?: { n: number; b: number; donde: string; fragmento: string };
  cerrar: () => void;
  guardado: (t: string) => void;
  oscuro?: boolean;
}) {
  const [q, setQ] = useState(inicial.replace(/^[«"“\s]+|[»"”.,;:\s]+$/g, '').slice(0, 200));
  const [autor, setAutor] = useState('');
  const [res, setRes] = useState<Obra[] | null>(null);
  const [estado, setEstado] = useState('');
  const buscar = async () => {
    setEstado('Buscando en Open Library…');
    setRes(null);
    try {
      const r = await chronos.buscarObras(q, autor || undefined);
      setRes(r.resultados);
      setEstado(r.resultados.length ? '' : 'Open Library no encontró resultados. Puedes guardarla sin datos verificados.');
    } catch (e) {
      setEstado(mensaje(e));
    }
  };
  useEffect(() => {
    if (q.length >= 2) void buscar();
    // Solo al abrir, con el texto seleccionado.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const guardar = async (o: Obra | null) => {
    try {
      await chronos.mencionManual(libroId, {
        titulo: o ? o.titulo : q.trim(),
        ...(o
          ? {
              autor: o.autor,
              anio: o.anio,
              titulo_ol: o.titulo_ol,
              editorial: o.editorial,
              isbn: o.isbn,
              enlace: o.enlace,
            }
          : autor
            ? { autor }
            : {}),
        ...(lugar ?? {}),
      });
      guardado(o ? o.titulo : q.trim());
    } catch (e) {
      setEstado(mensaje(e));
    }
  };
  const campo = `mt-1 w-full rounded-xl border px-3 py-2.5 text-[16px] ${oscuro ? 'border-white/15 bg-black text-white' : 'border-black/20 bg-white text-black'}`;
  return (
    <div className="fixed inset-0 z-[60] flex items-end bg-black/50" onClick={cerrar}>
      <div
        role="dialog"
        aria-label="Agregar un libro mencionado"
        className={`max-h-[85vh] w-full overflow-y-auto rounded-t-2xl p-4 ${oscuro ? 'bg-[#1C1C1E] text-[#EDEDED]' : 'bg-white text-[#1A1A1A]'}`}
        style={{ paddingBottom: 'calc(var(--safe-bottom, 0px) + 16px)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-semibold">Es un libro</h2>
          <button type="button" aria-label="Cerrar" className="min-h-11 min-w-11 text-[20px]" onClick={cerrar}>
            ✕
          </button>
        </div>
        <label className="block text-[14px]">
          Título
          <input className={campo} value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        <label className="mt-2 block text-[14px]">
          Autor (opcional)
          <input className={campo} value={autor} onChange={(e) => setAutor(e.target.value)} />
        </label>
        <button type="button" className="mt-3 min-h-11 rounded-full border border-current/30 px-4 text-[15px]" disabled={q.trim().length < 2} onClick={() => void buscar()}>
          Buscar en Open Library
        </button>
        {estado && (
          <p role="status" className="mt-2 text-[14px] opacity-80">
            {estado}
          </p>
        )}
        {res && res.length > 0 && (
          <ul className="mt-3 space-y-2" aria-label="Resultados de Open Library">
            {res.map((o) => (
              <li key={o.olid}>
                <button type="button" className="w-full rounded-xl border border-current/20 p-3 text-left" onClick={() => void guardar(o)}>
                  <span className="block font-semibold">{o.titulo}</span>
                  <span className="block text-[14px] opacity-80">{[o.autor, o.anio, o.editorial].filter(Boolean).join(' · ')}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="mt-3 min-h-11 rounded-full border border-current/30 px-4 text-[14px] opacity-80"
          disabled={q.trim().length < 2}
          onClick={() => void guardar(null)}
        >
          Guardar sin datos verificados
        </button>
      </div>
    </div>
  );
}
