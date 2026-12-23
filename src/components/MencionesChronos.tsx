// Chronos 0.33 · «Libros que menciona»: sección propia dentro de cada libro.
// La búsqueda corre en tu iPhone sobre el texto del libro (sin IA) y cada obra se verifica en Open Library.
// Los datos que se muestran vienen solo de Open Library; lo que no coincide queda «sin verificar» y lo decides tú.
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { chronos, type Ficha, type Mencion } from '../lib/chronos';
import { candidatosMencion } from '../../worker/chronos-menciones';
import { BuscarObra } from './BuscarObra';
const LectorChronos = lazy(() => import('./LectorChronos').then((m) => ({ default: m.LectorChronos })));

const boton = 'min-h-11 rounded-full border border-white/15 px-4 text-[15px] font-medium disabled:opacity-50';
const botonPrincipal = 'min-h-11 rounded-full bg-accent px-5 text-[15px] font-semibold text-bg disabled:opacity-50';
const mensaje = (e: unknown) => (e instanceof Error ? e.message : 'Algo salió mal.');

/** Recorre el libro y verifica los candidatos en Open Library, por tandas. */
async function buscarEnLibro(id: string, propio: string, progreso: (t: string) => void) {
  const t = await chronos.texto(id);
  const caps: {
    n: number;
    titulo: string;
    bloques: Awaited<ReturnType<typeof chronos.capitulo>>['bloques'];
  }[] = [];
  // De a 4 capítulos a la vez: más rápido sin cargar de más al servidor.
  for (let i = 0; i < t.indice.length; i += 4) {
    const lote = await Promise.all(t.indice.slice(i, i + 4).map((c) => chronos.capitulo(id, c.n)));
    caps.push(...lote);
    progreso(`Leyendo el libro: capítulo ${Math.min(i + 4, t.indice.length)} de ${t.indice.length}…`);
  }
  const cand = candidatosMencion(caps, propio);
  let hechos = 0;
  let verificados = 0;
  if (!cand.length) await chronos.verificarMenciones(id, [], { total: 0 });
  for (let i = 0; i < cand.length; i += 10) {
    const lote = cand.slice(i, i + 10);
    const fin = i + 10 >= cand.length;
    const r = await chronos.verificarMenciones(id, lote, fin ? { total: cand.length } : undefined);
    hechos += lote.length;
    verificados += r.verificados;
    progreso(`Verificando en Open Library: ${hechos} de ${cand.length} posibles obras…`);
  }
  return { candidatos: cand.length, verificados };
}

export function MencionesLibro({ ficha }: { ficha: Ficha }) {
  const id = ficha.libro.id;
  const [lista, setLista] = useState<Mencion[] | null>(null);
  const [busqueda, setBusqueda] = useState<{
    fecha: string;
    candidatos: number;
    verificados: number;
  } | null>(null);
  const [progreso, setProgreso] = useState('');
  const [aviso, setAviso] = useState('');
  const [vista, setVista] = useState<'confirmado' | 'pendiente' | 'descartado'>('confirmado');
  const [leer, setLeer] = useState<{ n: number; b: number } | null>(null);
  const [agregar, setAgregar] = useState(false);
  const cargar = useCallback(() => {
    chronos
      .menciones(id)
      .then((r) => (setLista(r.menciones), setBusqueda(r.busqueda)))
      .catch((e) => setAviso(mensaje(e)));
  }, [id]);
  useEffect(cargar, [cargar]);
  const conTexto = !!ficha.lector?.disponible;
  const de = (e: Mencion['estado']) => (lista ?? []).filter((m) => m.estado === e);
  const pendientes = de('pendiente');
  const verificadasPendientes = pendientes.filter((m) => m.verificado).length;

  async function buscar() {
    setAviso('');
    setProgreso('Abriendo el libro…');
    try {
      const r = await buscarEnLibro(id, ficha.libro.titulo, setProgreso);
      setAviso(
        r.candidatos
          ? `Listo: revisé ${r.candidatos} posibles obras y ${r.verificados} coinciden con Open Library. Revísalas en «Por revisar».`
          : 'No encontré títulos de obras en el texto. Puedes agregarlas a mano.',
      );
      setVista('pendiente');
      cargar();
    } catch (e) {
      setAviso(mensaje(e));
    } finally {
      setProgreso('');
    }
  }
  async function cambiar(m: Mencion, estado: Mencion['estado']) {
    await chronos.estadoMencion(m.id, { estado }).catch((e) => setAviso(mensaje(e)));
    cargar();
  }
  async function alEstante(m: Mencion) {
    try {
      await chronos.crear({
        cliente_id: crypto.randomUUID(),
        titulo: m.titulo,
        autor: m.autor ?? '',
        formato: 'otro',
        ...(m.isbn ? { isbn: m.isbn } : {}),
      });
      setAviso(`«${m.titulo}» quedó en tu estante como pendiente.`);
    } catch (e) {
      setAviso(mensaje(e));
    }
  }

  return (
    <section aria-labelledby={`menciones-${id}`} className="rounded-2xl border border-white/10 bg-surface p-4" data-testid="menciones">
      <h2 id={`menciones-${id}`} className="font-display text-[19px] font-semibold">
        Libros que menciona{lista ? ` (${de('confirmado').length})` : ''}
      </h2>
      <p className="mt-1 text-[14px] leading-relaxed text-muted">
        Las obras que el autor cita en este libro, con autor, año y datos verificados en Open Library, y el lugar exacto donde aparecen.
      </p>

      <div className="mt-3 flex flex-wrap gap-2">
        {conTexto ? (
          <button type="button" className={botonPrincipal} disabled={!!progreso} onClick={() => void buscar()}>
            {busqueda ? 'Buscar de nuevo' : 'Buscar libros mencionados'}
          </button>
        ) : (
          <p className="text-[13px] text-muted">Para buscarlos solo, primero agrega el texto del libro («Leer el libro»).</p>
        )}
        <button type="button" className={boton} onClick={() => setAgregar(true)}>
          + Agregar a mano
        </button>
      </div>
      {busqueda && !progreso && (
        <p className="mt-2 text-[12px] text-muted">
          Última búsqueda:{' '}
          {new Date(busqueda.fecha).toLocaleDateString('es-PE', {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}{' '}
          · {busqueda.candidatos} posibles, {busqueda.verificados} verificadas
        </p>
      )}
      {progreso && (
        <p role="status" className="mt-2 text-[14px] text-accent">
          {progreso}
        </p>
      )}
      {aviso && (
        <p role="status" className="mt-2 text-[14px] text-accent">
          {aviso}
        </p>
      )}

      {lista && lista.length > 0 && (
        <>
          <div role="tablist" className="mt-4 flex gap-1 border-b border-white/10">
            {(
              [
                ['confirmado', 'Confirmados'],
                ['pendiente', 'Por revisar'],
                ['descartado', 'Descartados'],
              ] as const
            ).map(([k, t]) => (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={vista === k}
                className={`min-h-11 border-b-2 px-3 text-[14px] ${vista === k ? 'border-accent font-semibold' : 'border-transparent text-muted'}`}
                onClick={() => setVista(k)}
              >
                {t} ({de(k).length})
              </button>
            ))}
          </div>
          {vista === 'pendiente' && verificadasPendientes > 0 && (
            <button type="button" className={`${boton} mt-3`} onClick={() => void chronos.confirmarVerificadas(id).then(cargar)}>
              Confirmar las {verificadasPendientes} verificadas
            </button>
          )}
          <ul className="mt-3 space-y-3">
            {de(vista)
              .sort((a, b) => Number(b.verificado) - Number(a.verificado) || (a.n ?? 9e4) - (b.n ?? 9e4) || (a.b ?? 0) - (b.b ?? 0))
              .map((m) => (
                <li key={m.id} className="rounded-xl border border-white/10 bg-bg p-3">
                  <p className="font-display text-[17px] font-semibold leading-snug">{m.titulo}</p>
                  <p className="text-[14px]">
                    {[m.autor, m.anio !== null ? (m.anio < 0 ? `${-m.anio} a. C.` : String(m.anio)) : null].filter(Boolean).join(' · ') || (
                      <span className="text-muted">Autor y año sin verificar</span>
                    )}
                  </p>
                  {m.verificado ? (
                    <p className="mt-1 text-[12px] text-muted">
                      {[
                        m.titulo_ol && m.titulo_ol !== m.titulo ? `En Open Library: «${m.titulo_ol}»` : null,
                        m.editorial && `Editorial: ${m.editorial}`,
                        m.isbn && `ISBN ${m.isbn}`,
                        'Datos: Open Library',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  ) : (
                    <p className="mt-1 text-[12px] text-amber-300">Sin datos verificados: Open Library no tiene una obra con este título{m.autor ? ' y autor' : ''}.</p>
                  )}
                  {m.donde && (
                    <p className="mt-2 text-[13px] text-muted">
                      Aparece en: {m.donde}
                      {m.veces > 1 ? ` · ${m.veces} veces` : ''}
                    </p>
                  )}
                  {m.fragmento && <blockquote className="mt-1 border-l-2 border-accent/50 pl-3 text-[14px] italic text-muted">{m.fragmento}</blockquote>}
                  <div className="mt-3 flex flex-wrap gap-2">
                    {m.estado !== 'confirmado' && (
                      <button type="button" className={boton} onClick={() => void cambiar(m, 'confirmado')}>
                        {m.estado === 'descartado' ? 'Restaurar' : 'Confirmar'}
                      </button>
                    )}
                    {m.estado !== 'descartado' && (
                      <button type="button" className={boton} onClick={() => void cambiar(m, 'descartado')}>
                        Descartar
                      </button>
                    )}
                    {conTexto && m.n !== null && (
                      <button type="button" className={boton} onClick={() => setLeer({ n: m.n!, b: m.b ?? 0 })}>
                        Ver en el libro
                      </button>
                    )}
                    {m.enlace && (
                      <a href={m.enlace} target="_blank" rel="noopener noreferrer" className={`${boton} inline-flex items-center`}>
                        Open Library ↗
                      </a>
                    )}
                    {m.estado === 'confirmado' && m.autor && (
                      <button type="button" className={boton} onClick={() => void alEstante(m)}>
                        Agregar a mi estante
                      </button>
                    )}
                  </div>
                </li>
              ))}
            {!de(vista).length && <li className="text-[14px] text-muted">{vista === 'confirmado' ? 'Aún no confirmas ninguna. Revisa «Por revisar».' : 'Nada por aquí.'}</li>}
          </ul>
        </>
      )}
      {lista && !lista.length && !progreso && <p className="mt-3 text-[14px] text-muted">Todavía no hay obras registradas para este libro.</p>}

      {agregar && (
        <BuscarObra
          libroId={id}
          inicial=""
          cerrar={() => setAgregar(false)}
          guardado={() => {
            setAgregar(false);
            setVista('confirmado');
            cargar();
          }}
        />
      )}
      {leer && (
        <Suspense fallback={null}>
          <LectorChronos id={id} inicio={leer} cerrar={() => setLeer(null)} />
        </Suspense>
      )}
    </section>
  );
}
