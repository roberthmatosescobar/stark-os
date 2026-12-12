import { useState } from 'react';
import { Link } from '../lib/router';
import catalogo from '../data/catalogo.json';

interface Fuente {
  titulo: string;
  url: string;
  verificado?: string;
}
interface Item {
  id: string;
  nombre: string;
  empresa: string;
  categoria: string;
  tuPlan: boolean;
  precio: string;
  incluye: string[];
  nota: string;
  fuentes: Fuente[];
}
const CATALOGO = catalogo as { nota: string; verificadoContenido: string; items: Item[] };

const FILTROS: { id: string; nombre: string; aplica: (i: Item) => boolean }[] = [
  { id: 'todo', nombre: 'Todo', aplica: () => true },
  { id: 'tuyo', nombre: 'Lo que ya tienes', aplica: (i) => i.tuPlan },
  { id: 'asistente', nombre: 'Asistentes', aplica: (i) => i.categoria === 'asistente' },
  { id: 'programacion', nombre: 'Programación', aplica: (i) => i.categoria === 'programacion' },
  { id: 'api', nombre: 'APIs', aplica: (i) => i.categoria === 'api' },
  { id: 'automatizacion', nombre: 'Automatización', aplica: (i) => i.categoria === 'automatizacion' },
];

const fecha = new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Lima' });
const f = (d: string) => fecha.format(new Date(`${d}T12:00:00-05:00`));

const chip = (activo: boolean) =>
  `min-h-11 shrink-0 rounded-full border px-3.5 text-[15px] font-medium ${activo ? 'border-accent bg-accent text-bg' : 'border-white/15 bg-surface/80 hover:border-accent/50'}`;

export function Catalogo() {
  const [filtro, setFiltro] = useState('todo');
  const lista = CATALOGO.items.filter(FILTROS.find((x) => x.id === filtro)!.aplica);
  return (
    <>
      <header className="pb-2 pt-6">
        <Link to="/explorar" className="text-[14px] text-accent">
          ← Mi espacio
        </Link>
        <h1 className="mt-2 font-display text-[30px] font-bold leading-tight">Catálogo verificado</h1>
        <p className="mt-1 text-[15px] text-muted">{CATALOGO.nota}</p>
        <p className="mt-1 text-[13px] text-muted">Contenido revisado en las fuentes oficiales el {f(CATALOGO.verificadoContenido)}.</p>
      </header>
      <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtrar el catálogo">
        {FILTROS.map((x) => (
          <button key={x.id} type="button" aria-pressed={filtro === x.id} className={chip(filtro === x.id)} onClick={() => setFiltro(x.id)}>
            {x.nombre}
          </button>
        ))}
      </div>
      <ul className="mt-4 space-y-3">
        {lista.map((i) => (
          <li key={i.id} className={`rounded-2xl border p-5 ${i.tuPlan ? 'border-accent/50 bg-card/70' : 'border-white/10 bg-surface'}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">{i.empresa}</p>
                <h2 className="font-display text-[19px] font-semibold leading-snug">{i.nombre}</h2>
              </div>
              {i.tuPlan && <span className="shrink-0 rounded-full bg-accent px-2.5 py-0.5 text-[12px] font-semibold text-bg">Ya lo tienes</span>}
            </div>
            <p className="mt-2 text-[16px] font-semibold text-accent">{i.precio}</p>
            <ul className="mt-2 space-y-1 text-[15px]">
              {i.incluye.map((x) => (
                <li key={x} className="flex gap-2">
                  <span aria-hidden="true" className="mt-[9px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                  <span>{x}</span>
                </li>
              ))}
            </ul>
            {i.nota && <p className="mt-2 text-[14px] text-muted">{i.nota}</p>}
            <p className="mt-3 text-[13px] text-muted">
              Fuente oficial:{' '}
              {i.fuentes.map((fu, k) => (
                <span key={fu.url}>
                  {k > 0 && ' · '}
                  <a href={fu.url} target="_blank" rel="noopener noreferrer" className="text-accent underline decoration-accent/50 underline-offset-4 hover:decoration-accent">
                    {fu.titulo}
                  </a>
                  {fu.verificado && <span> (enlace verificado el {f(fu.verificado)})</span>}
                </span>
              ))}
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
