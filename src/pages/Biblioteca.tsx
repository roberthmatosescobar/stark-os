import { useState } from 'react';
import { Link } from '../lib/router';
import biblioteca from '../data/biblioteca.json';
import { Volteable } from '../components/Volteable';
import { NOMBRE_TEMA, REGIONES_BIB, fechaCorta, useBiblioteca, type Biblioteca as DatosBiblioteca, type Libro, type Novedad } from '../lib/biblioteca';

interface Prompt {
  id: string;
  titulo: string;
  categoria: string;
  para: string;
  uso: string;
  texto: string;
}
interface Recurso {
  id: string;
  tipo: 'libro' | 'podcast' | 'canal';
  titulo: string;
  autor: string;
  anio?: number;
  editorial?: string;
  idioma: string;
  url: string;
  porque: string;
  verificado?: string;
}
const B = biblioteca as { notaPrompts: string; prompts: Prompt[]; recursos: Recurso[] };

const chip = (activo: boolean) =>
  `min-h-11 shrink-0 rounded-full border px-3.5 text-[15px] font-medium ${activo ? 'border-accent bg-accent text-bg' : 'border-white/15 bg-surface/80 hover:border-accent/50'}`;

function TarjetaPrompt({ p }: { p: Prompt }) {
  const [abierto, setAbierto] = useState(false);
  const [aviso, setAviso] = useState('');
  async function copiar() {
    try {
      await navigator.clipboard.writeText(p.texto);
      setAviso('Copiado. Pégalo en Claude o ChatGPT.');
    } catch {
      setAviso('No se pudo copiar: mantén presionado el texto para copiarlo.');
      setAbierto(true);
    }
  }
  return (
    <li className="rounded-2xl border border-white/10 bg-surface p-5">
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
        {p.categoria} · {p.para}
      </p>
      <h3 className="mt-1 font-display text-[18px] font-semibold leading-snug">{p.titulo}</h3>
      <p className="mt-1 text-[15px] text-muted">{p.uso}</p>
      {abierto && <pre className="mt-3 whitespace-pre-wrap rounded-xl border border-white/10 bg-bg p-3 font-sans text-[15px] leading-relaxed">{p.texto}</pre>}
      <div className="mt-3 flex gap-2">
        <button type="button" onClick={() => void copiar()} className="min-h-11 flex-1 rounded-full bg-accent px-4 font-semibold text-bg">
          Copiar prompt
        </button>
        <button type="button" onClick={() => setAbierto((v) => !v)} aria-expanded={abierto} className="min-h-11 flex-1 rounded-full border border-white/20 px-4 font-semibold">
          {abierto ? 'Ocultar' : 'Ver texto'}
        </button>
      </div>
      <p role="status" aria-live="polite" className="mt-2 min-h-5 text-[14px] text-accent">
        {aviso}
      </p>
    </li>
  );
}

function Portada({ src, alt }: { src: string | null; alt: string }) {
  const [rota, setRota] = useState(false);
  if (!src || rota) return <div className="grid h-[150px] w-[100px] shrink-0 place-items-center rounded-lg bg-white/5 text-[12px] text-muted">Sin portada</div>;
  return <img src={src} alt={alt} loading="lazy" decoding="async" onError={() => setRota(true)} className="h-[150px] w-[100px] shrink-0 rounded-lg object-cover shadow-lg" />;
}

function TarjetaLibro({ l, especial = false }: { l: Libro; especial?: boolean }) {
  const titulo = l.tituloEs ?? l.titulo;
  return (
    <Volteable
      titulo={titulo}
      destacada={especial}
      frente={
        <div className="flex gap-4">
          <Portada src={l.portada} alt={`Portada de ${l.titulo}`} />
          <div className="min-w-0">
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
              {especial
                ? 'Recomendación especial'
                : l.temas
                    .map((t) => NOMBRE_TEMA[t] ?? t)
                    .slice(0, 2)
                    .join(' · ')}
            </p>
            <h3 className="mt-1 font-display text-[18px] font-semibold leading-snug">{titulo}</h3>
            {l.tituloEs && l.tituloEs !== l.titulo && <p className="mt-0.5 text-[13px] text-muted">Título original: {l.titulo}</p>}
            <p className="mt-1 text-[14px] text-muted">
              {l.autor} · {l.anio}
            </p>
          </div>
        </div>
      }
      reverso={
        <>
          <h3 className="font-display text-[18px] font-semibold leading-snug">{titulo}</h3>
          <h4 className="mt-3 text-[13px] font-semibold uppercase tracking-wide text-accent">De qué trata</h4>
          <p className="mt-1 text-[15px] leading-relaxed">{l.resumen}</p>
          <h4 className="mt-3 text-[13px] font-semibold uppercase tracking-wide text-accent">Por qué te importa</h4>
          <p className="mt-1 text-[15px] leading-relaxed">{l.importancia}</p>
          {especial && l.notaEspecial && <p className="mt-3 rounded-xl border border-accent/40 p-3 text-[14px]">{l.notaEspecial}</p>}
          <a
            href={l.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 flex min-h-11 items-center justify-center rounded-full bg-accent px-4 text-[15px] font-semibold text-bg"
          >
            Ver ficha en Open Library
          </a>
        </>
      }
    />
  );
}

function TarjetaNovedad({ n }: { n: Novedad }) {
  return (
    <Volteable
      titulo={n.titulo}
      frente={
        <div className="flex gap-4">
          <Portada src={n.portada} alt={`Portada de ${n.titulo}`} />
          <div className="min-w-0">
            <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Novedad · {n.publicado}</p>
            <h3 className="mt-1 font-display text-[17px] font-semibold leading-snug">{n.titulo}</h3>
            <p className="mt-1 text-[14px] text-muted">
              {n.autor}
              {n.editorial ? ` · ${n.editorial}` : ''}
            </p>
            {n.idioma !== 'es' && <p className="mt-1 text-[12px] text-muted">Título original (libro en inglés)</p>}
          </div>
        </div>
      }
      reverso={
        <>
          <h3 className="font-display text-[17px] font-semibold leading-snug">{n.titulo}</h3>
          <h4 className="mt-3 text-[13px] font-semibold uppercase tracking-wide text-accent">De qué trata (según la editorial)</h4>
          <p className="mt-1 text-[15px] leading-relaxed">{n.resumen}</p>
          <a
            href={n.url}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 flex min-h-11 items-center justify-center rounded-full bg-accent px-4 text-[15px] font-semibold text-bg"
          >
            Ver ficha en Open Library
          </a>
        </>
      }
    />
  );
}

function ListaMedios({ grupo, tipo }: { grupo: DatosBiblioteca['podcasts']; tipo: 'podcast' | 'canal' }) {
  return (
    <div className="mt-4 space-y-6">
      {REGIONES_BIB.map((r) => (
        <section key={r.id} aria-labelledby={`${tipo}-${r.id}`}>
          <h3 id={`${tipo}-${r.id}`} className="font-display text-[20px] font-semibold">
            {r.nombre}
          </h3>
          {(grupo[r.id] ?? []).length === 0 ? (
            <p className="mt-1 text-[14px] text-muted">
              Esta semana no encontré {tipo === 'podcast' ? 'podcasts' : 'canales'} activos de {r.nombre === 'Perú' ? 'Perú' : r.nombre.toLowerCase()} sobre tus temas.
            </p>
          ) : (
            <ul className="mt-2 space-y-3">
              {grupo[r.id].map((m) => (
                <li key={m.id} className="rounded-2xl border border-white/10 bg-surface p-4">
                  <div className="flex gap-3">
                    {m.imagen ? (
                      <img src={m.imagen} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-xl object-cover" />
                    ) : (
                      <div className="h-16 w-16 shrink-0 rounded-xl bg-white/5" />
                    )}
                    <div className="min-w-0">
                      <a href={m.url} target="_blank" rel="noopener noreferrer" className="font-display text-[17px] font-semibold leading-snug hover:underline">
                        {m.nombre}
                      </a>
                      {m.autor && <p className="text-[13px] text-muted">{m.autor}</p>}
                    </div>
                  </div>
                  {m.ultimo && (
                    <a href={m.ultimo.url} target="_blank" rel="noopener noreferrer" className="mt-3 block rounded-xl border border-white/10 p-3 hover:border-accent/50">
                      <p className="text-[12px] font-semibold uppercase tracking-wide text-accent">
                        {tipo === 'podcast' ? 'Último episodio' : 'Video recomendado'} · {fechaCorta(m.ultimo.fecha)}
                      </p>
                      <p className="mt-1 text-[15px] leading-snug">{m.ultimo.titulo ?? (tipo === 'podcast' ? 'Escuchar el episodio más reciente' : 'Ver el video más reciente')}</p>
                    </a>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

type Pestana = 'libros' | 'podcasts' | 'canales' | 'prompts';

export function Biblioteca() {
  const [pestana, setPestana] = useState<Pestana>(() => {
    const p = new URLSearchParams(window.location.search).get('ver');
    return p === 'podcasts' || p === 'canales' || p === 'prompts' ? p : 'libros';
  });
  const { datos, estado, error } = useBiblioteca();
  const cambiar = (p: Pestana) => {
    setPestana(p);
    window.history.replaceState(null, '', `/explorar/biblioteca${p === 'libros' ? '' : `?ver=${p}`}`);
  };
  return (
    <>
      <header className="pb-2 pt-6">
        <Link to="/explorar/chronos" className="text-[14px] text-accent">
          ← Chronos
        </Link>
        <h1 className="mt-2 font-display text-[30px] font-bold leading-tight">Biblioteca</h1>
        <p className="mt-1 text-[15px] text-muted">Cada lunes: 7 libros elegidos para ti más una recomendación especial, novedades, podcasts y canales.</p>
      </header>
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Secciones de la biblioteca">
        {(
          [
            ['libros', 'Libros'],
            ['podcasts', 'Podcasts'],
            ['canales', 'Canales'],
            ['prompts', `Prompts · ${B.prompts.length}`],
          ] as [Pestana, string][]
        ).map(([id, nombre]) => (
          <button key={id} type="button" aria-pressed={pestana === id} className={chip(pestana === id)} onClick={() => cambiar(id)}>
            {nombre}
          </button>
        ))}
      </div>

      {pestana === 'prompts' && (
        <>
          <p className="mt-3 text-[14px] text-muted">{B.notaPrompts}</p>
          <ul className="mt-3 space-y-3">
            {B.prompts.map((p) => (
              <TarjetaPrompt key={p.id} p={p} />
            ))}
          </ul>
        </>
      )}

      {pestana !== 'prompts' && estado === 'cargando' && <p className="mt-4 text-muted">Cargando la biblioteca de la semana…</p>}
      {pestana !== 'prompts' && estado === 'error' && (
        <p role="alert" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          {error}
        </p>
      )}
      {pestana !== 'prompts' && estado === 'vacia' && (
        <p className="mt-4 rounded-2xl border border-white/10 bg-surface p-5 text-muted">La biblioteca de esta semana todavía no está lista.</p>
      )}

      {estado === 'ok' && datos && pestana === 'libros' && (
        <>
          <p className="mt-3 text-[14px] text-muted">
            Semana {datos.semana.slice(-2)} · Tema del mes: {NOMBRE_TEMA[datos.tema] ?? datos.tema}. Toca un libro para ver de qué trata y por qué te importa.
          </p>
          <section aria-labelledby="libros-semana" className="mt-3">
            <h2 id="libros-semana" className="sr-only">
              Libros de la semana
            </h2>
            <div className="space-y-3">
              {datos.libros.map((l) => (
                <TarjetaLibro key={l.id} l={l} />
              ))}
            </div>
          </section>
          {datos.especial && (
            <section aria-labelledby="libro-especial" className="mt-6">
              <h2 id="libro-especial" className="font-display text-[22px] font-semibold">
                El octavo: recomendación especial
              </h2>
              <div className="mt-3">
                <TarjetaLibro l={datos.especial} especial />
              </div>
            </section>
          )}
          {datos.novedades.length > 0 && (
            <section aria-labelledby="novedades" className="mt-6">
              <h2 id="novedades" className="font-display text-[22px] font-semibold">
                Novedades editoriales
              </h2>
              <p className="mt-1 text-[14px] text-muted">
                Libros recientes sobre IA y negocios de editoriales reconocidas. La descripción es la de la editorial, traducida al español.
              </p>
              <div className="mt-3 space-y-3">
                {datos.novedades.map((n) => (
                  <TarjetaNovedad key={n.id} n={n} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
      {estado === 'ok' && datos && pestana === 'podcasts' && <ListaMedios grupo={datos.podcasts} tipo="podcast" />}
      {estado === 'ok' && datos && pestana === 'canales' && <ListaMedios grupo={datos.canales} tipo="canal" />}
    </>
  );
}
