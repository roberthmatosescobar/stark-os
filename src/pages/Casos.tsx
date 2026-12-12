// Radar de casos reales: organizaciones que reportan un resultado medible con IA, con la cifra tal como la publicó el medio.
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Link } from '../lib/router';
import { haceCuanto } from '../lib/noticias';
import { guardarComoIdea } from '../lib/ideas';

export interface Caso {
  id: string;
  titulo: string;
  url: string;
  medio: string;
  publicado: string | null;
  region: 'PE' | 'LATAM' | 'INT';
  pais: string | null;
  cifra: string;
  resultado: string;
  empresa: string | null;
  sector: string;
  uso: string;
}

export const SECTORES: Record<string, string> = {
  finanzas: 'Banca y finanzas',
  retail: 'Retail y consumo',
  mineria: 'Minería y energía',
  salud: 'Salud',
  educacion: 'Educación',
  agro: 'Agro y pesca',
  logistica: 'Logística y transporte',
  industria: 'Industria',
  telecom: 'Telecomunicaciones',
  publico: 'Sector público',
  servicios: 'Servicios profesionales',
  otros: 'Otros sectores',
};

export const USOS: Record<string, string> = {
  atencion: 'Atención al cliente',
  ventas: 'Ventas y marketing',
  riesgo: 'Finanzas y riesgo',
  talento: 'Talento y RR. HH.',
  logistica: 'Logística e inventario',
  software: 'Desarrollo de software',
  operaciones: 'Operaciones y procesos',
  otros: 'Otros usos',
};

const REGIONES = [
  { id: '', nombre: 'Todos' },
  { id: 'PE', nombre: 'Perú' },
  { id: 'LATAM', nombre: 'Latinoamérica' },
  { id: 'INT', nombre: 'Mundo' },
];

const chip = 'min-h-11 shrink-0 rounded-full border px-4 text-[15px] font-semibold';

function TarjetaCaso({ c }: { c: Caso }) {
  const [aviso, setAviso] = useState('');
  return (
    <article aria-labelledby={`caso-${c.id}`} className="rounded-2xl border border-white/10 bg-surface p-5">
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
        {SECTORES[c.sector] ?? SECTORES.otros} · {USOS[c.uso] ?? USOS.otros}
      </p>
      <p className="mt-2 font-display text-[30px] font-bold leading-none text-accent" aria-label={`Resultado: ${c.cifra}`}>
        {c.cifra}
      </p>
      {c.empresa && <p className="mt-1 text-[15px] font-semibold">{c.empresa}</p>}
      <h3 id={`caso-${c.id}`} className="mt-2 font-display text-[18px] font-semibold leading-snug">
        {c.titulo}
      </h3>
      {c.resultado !== c.titulo && <blockquote className="mt-2 border-l-2 border-accent/50 pl-3 text-[15px] text-ink/90">«{c.resultado}»</blockquote>}
      <p className="mt-2 text-[14px] text-muted">
        {c.medio} · <time dateTime={c.publicado ?? undefined}>{haceCuanto(c.publicado)}</time> · {c.region === 'PE' ? 'Perú' : c.region === 'LATAM' ? 'Latinoamérica' : 'Mundo'}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <a
          href={c.url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center justify-center rounded-full bg-accent px-3 text-[15px] font-semibold text-bg"
        >
          Fuente<span className="sr-only"> en {c.medio} (se abre en otra pestaña)</span>
        </a>
        <button
          type="button"
          onClick={async () => setAviso(await guardarComoIdea('caso', c.id))}
          className="min-h-11 rounded-full border border-white/20 px-3 text-[15px] font-semibold hover:border-accent/60"
        >
          Guardar como idea
        </button>
      </div>
      <p role="status" aria-live="polite" className="mt-1 min-h-4 text-center text-[13px] text-accent">
        {aviso}
      </p>
    </article>
  );
}

export function Casos() {
  const [region, setRegion] = useState('');
  const [sector, setSector] = useState('');
  const [datos, setDatos] = useState<{ casos: Caso[]; porRegion: Record<string, number> } | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'error'>('cargando');

  useEffect(() => {
    const q = new URLSearchParams();
    if (region) q.set('region', region);
    if (sector) q.set('sector', sector);
    setEstado('cargando');
    api
      .get<{ casos: Caso[]; porRegion: Record<string, number> }>(`/api/public/casos${q.size ? `?${q}` : ''}`)
      .then((d) => {
        setDatos(d);
        setEstado('ok');
      })
      .catch(() => setEstado('error'));
  }, [region, sector]);

  return (
    <>
      <header className="pb-2 pt-6">
        <Link to="/inteligencia" className="text-[14px] text-accent">
          ← Inteligencia
        </Link>
        <h1 className="mt-2 font-display text-[30px] font-bold leading-tight">Casos reales de IA</h1>
        <p className="mt-1 text-[15px] text-muted">
          Organizaciones que reportan un resultado medible con IA. La cifra es la que publicó el medio, sin estimaciones: ábrela antes de citarla.
        </p>
      </header>

      <div role="group" aria-label="Región" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
        {REGIONES.map((r) => (
          <button
            key={r.id}
            type="button"
            aria-pressed={region === r.id}
            onClick={() => setRegion(r.id)}
            className={`${chip} ${region === r.id ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}
          >
            {r.nombre}
            {r.id && datos?.porRegion[r.id] ? <span className="ml-1 text-muted">{datos.porRegion[r.id]}</span> : null}
          </button>
        ))}
      </div>
      <label className="mt-3 block text-[14px] text-muted">
        Sector
        <select
          value={sector}
          onChange={(e) => setSector(e.target.value)}
          className="mt-1 block min-h-11 w-full rounded-xl border border-white/15 bg-surface px-3 text-[16px] text-ink"
        >
          <option value="">Todos los sectores</option>
          {Object.entries(SECTORES).map(([id, nombre]) => (
            <option key={id} value={id}>
              {nombre}
            </option>
          ))}
        </select>
      </label>

      {estado === 'cargando' && <p className="mt-4 text-muted">Cargando…</p>}
      {estado === 'error' && (
        <p role="alert" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          No se pudo cargar el radar de casos.
        </p>
      )}
      {estado === 'ok' && datos && datos.casos.length === 0 && (
        <p className="mt-4 rounded-2xl border border-white/10 bg-surface p-5 text-[15px] text-muted">
          Aún no hay casos con cifra verificada {region || sector ? 'con este filtro' : ''}. Cada edición revisa las fuentes y suma los que encuentra.
        </p>
      )}
      {estado === 'ok' && datos && datos.casos.length > 0 && (
        <section aria-labelledby="lista-casos">
          <h2 id="lista-casos" className="sr-only">Casos</h2>
          <ul className="mt-4 space-y-3">
          {datos.casos.map((c) => (
            <li key={c.id}>
              <TarjetaCaso c={c} />
            </li>
          ))}
          </ul>
        </section>
      )}
    </>
  );
}
