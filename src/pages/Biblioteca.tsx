import { useState } from 'react';
import { Link } from '../lib/router';
import biblioteca from '../data/biblioteca.json';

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

const fecha = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Lima' });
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

const TIPO: Record<Recurso['tipo'], string> = { libro: 'Libro', podcast: 'Podcast', canal: 'Canal de YouTube' };

export function Biblioteca() {
  const [pestana, setPestana] = useState<'prompts' | 'libros' | 'escuchar'>(() => {
    const p = new URLSearchParams(window.location.search).get('ver');
    return p === 'libros' || p === 'escuchar' ? p : 'prompts';
  });
  const recursos = B.recursos.filter((r) => (pestana === 'libros' ? r.tipo === 'libro' : r.tipo !== 'libro'));
  return (
    <>
      <header className="pb-2 pt-6">
        <Link to="/explorar" className="text-[14px] text-accent">
          ← Explorar
        </Link>
        <h1 className="mt-2 font-display text-[30px] font-bold leading-tight">Biblioteca</h1>
        <p className="mt-1 text-[15px] text-muted">Prompts listos para tu Claude Pro y tu ChatGPT Plus, y una selección de libros, podcasts y canales.</p>
      </header>
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Secciones de la biblioteca">
        <button type="button" aria-pressed={pestana === 'prompts'} className={chip(pestana === 'prompts')} onClick={() => setPestana('prompts')}>
          Prompts · {B.prompts.length}
        </button>
        <button type="button" aria-pressed={pestana === 'libros'} className={chip(pestana === 'libros')} onClick={() => setPestana('libros')}>
          Libros
        </button>
        <button type="button" aria-pressed={pestana === 'escuchar'} className={chip(pestana === 'escuchar')} onClick={() => setPestana('escuchar')}>
          Podcasts y canales
        </button>
      </div>

      {pestana === 'prompts' ? (
        <>
          <p className="mt-3 text-[14px] text-muted">{B.notaPrompts}</p>
          <ul className="mt-3 space-y-3">
            {B.prompts.map((p) => (
              <TarjetaPrompt key={p.id} p={p} />
            ))}
          </ul>
        </>
      ) : (
        <ul className="mt-4 space-y-3">
          {recursos.map((r) => (
            <li key={r.id} className="rounded-2xl border border-white/10 bg-surface p-5">
              <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">
                {TIPO[r.tipo]} · {r.idioma === 'es' ? 'Español' : 'Inglés'}
                {r.anio ? ` · ${r.anio}` : ''}
              </p>
              <a href={r.url} target="_blank" rel="noopener noreferrer" className="mt-1 block font-display text-[18px] font-semibold leading-snug text-accent underline-offset-4 hover:underline">
                {r.titulo}
                <span className="sr-only"> (se abre en otra pestaña)</span>
              </a>
              <p className="text-[14px] text-muted">
                {r.autor}
                {r.editorial ? ` · ${r.editorial}` : ''}
              </p>
              <p className="mt-2 text-[15px] leading-relaxed">{r.porque}</p>
              {r.verificado && <p className="mt-1 text-[12px] text-muted">Enlace verificado el {fecha.format(new Date(`${r.verificado}T12:00:00-05:00`))}</p>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
