// 0.58 Radar de preguntas: lo que gerentes y empresas te preguntan sobre IA, por tema y por cuántas veces se repite.
// Las más repetidas son tus mejores piezas y charlas: cada una pasa al banco de ideas con un toque.
import { useEffect, useState } from 'react';
import { Link } from '../lib/router';
import { ApiError } from '../lib/api';
import { radarApi, type PreguntaRadar, type Radar as Datos } from '../lib/radar';

const caja = 'mt-4 rounded-2xl border border-white/10 bg-surface p-4';
const h2 = 'text-[12px] font-semibold uppercase tracking-[0.14em] text-muted';
const campo = 'mt-1 w-full rounded-xl border border-white/15 bg-bg px-3 py-2 text-[15px]';
const boton = 'min-h-11 rounded-full bg-accent px-4 text-[15px] font-semibold text-bg disabled:opacity-60';
const botonSec = 'min-h-10 rounded-full border border-white/15 px-3 text-[14px]';

export function RadarPreguntas() {
  const [d, setD] = useState<Datos | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [aviso, setAviso] = useState('');
  const [texto, setTexto] = useState('');
  const [tema, setTema] = useState('');
  const [vetados, setVetados] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    radarApi
      .ver()
      .then((x) => (setD(x), setVetados(x.vetados.join(', ')), setEstado('ok')))
      .catch((e) => setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
  }, []);
  const hacer = (p: Promise<Datos>, ok = '') => {
    setOcupado(true);
    return p
      .then((x) => (setD(x), setAviso(ok)))
      .catch((e) => setAviso(e instanceof ApiError ? e.message : 'No se pudo guardar.'))
      .finally(() => setOcupado(false));
  };

  return (
    <>
      <header className="pt-6">
        <Link to="/mostrar" className="text-[14px] text-accent">
          ← Mostrar
        </Link>
        <h1 className="mt-2 font-display text-[34px] font-semibold leading-tight">Radar de preguntas</h1>
        <p className="mt-1 text-muted">Las preguntas reales que te hacen sobre IA, por tema. Las que más se repiten son tus mejores piezas y charlas.</p>
      </header>
      {estado === 'sin_sesion' && (
        <p className="mt-5 text-[15px] text-muted">
          Tu radar es privado.{' '}
          <Link to="/perfil" className="text-accent">
            Entra con tu passkey
          </Link>
          .
        </p>
      )}
      {estado === 'error' && <p className="mt-5 text-[15px] text-muted">No se pudo cargar el radar.</p>}
      {aviso && (
        <p role="status" className="mt-3 text-[14px] text-accent">
          {aviso}
        </p>
      )}
      {d && (
        <>
          <form
            aria-label="Nueva pregunta"
            className={caja}
            onSubmit={(e) => {
              e.preventDefault();
              if (texto.trim().length < 5) return setAviso('Escribe la pregunta tal como te la hicieron.');
              void hacer(radarApi.agregar(texto.trim(), tema.trim() || undefined), 'Pregunta en el radar.').then(() => (setTexto(''), setTema('')));
            }}
          >
            <h2 className={h2}>Anotar una pregunta</h2>
            <textarea value={texto} onChange={(e) => setTexto(e.target.value)} maxLength={500} rows={2} aria-label="Pregunta" placeholder="Ej.: ¿cómo sé si la IA me está ahorrando dinero?" className={campo} />
            <input value={tema} onChange={(e) => setTema(e.target.value)} maxLength={60} aria-label="Tema (opcional)" placeholder="Tema (opcional)" className={campo} />
            <button type="submit" disabled={ocupado} className={`${boton} mt-2 w-full`}>
              Agregar al radar
            </button>
            <p className="mt-2 text-[13px] text-muted">
              También llegan solas: las que confirmas como «Pregunta» en tu <Link to="/capturar" className="text-accent">bandeja</Link>.
            </p>
          </form>

          <div className="mt-5 flex items-center justify-between gap-2">
            <h2 className={h2}>Por tema ({d.total})</h2>
            {d.total >= 2 && (
              <button type="button" disabled={ocupado} onClick={() => hacer(radarApi.agrupar(), 'JARVIS agrupó tus preguntas por tema.')} className={botonSec}>
                Agrupar con JARVIS
              </button>
            )}
          </div>
          {d.total === 0 && <p className="mt-2 text-[15px] text-muted">Aún no hay preguntas. Anota la próxima que te hagan en una reunión, una clase o un evento.</p>}
          {d.grupos.map((g) => (
            <section key={g.tema} aria-label={g.tema} className={caja}>
              <h3 className="flex items-baseline justify-between gap-2 text-[16px] font-semibold">
                <span>{g.tema}</span>
                <span className="text-[13px] font-normal text-muted">{g.veces} {g.veces === 1 ? 'vez' : 'veces'}</span>
              </h3>
              <ul className="mt-2 divide-y divide-white/5">
                {g.preguntas.map((p) => (
                  <FilaPregunta key={p.id} p={p} ocupado={ocupado} hacer={hacer} />
                ))}
              </ul>
            </section>
          ))}

          {d.usadas.length > 0 && (
            <details className={caja}>
              <summary className="min-h-8 cursor-pointer text-[15px] font-medium">Ya usadas o respondidas ({d.usadas.length})</summary>
              <ul className="mt-2 space-y-1.5 text-[14px] text-muted">
                {d.usadas.map((p) => (
                  <li key={p.id}>
                    {p.texto} · {p.estado === 'en_idea' ? 'en el banco de ideas' : 'respondida'}
                  </li>
                ))}
              </ul>
            </details>
          )}

          <section aria-label="Nombres que no mencionas" className={caja}>
            <h2 className={h2}>Control de calidad · nombres que no mencionas</h2>
            <p className="mt-2 text-[14px] text-muted">Cada borrador de EXPO se revisa contra esta lista, además de la huella de IA, las cifras sin fuente y los datos privados. Sepáralos con comas.</p>
            <textarea value={vetados} onChange={(e) => setVetados(e.target.value)} rows={2} aria-label="Nombres que no mencionas" className={campo} />
            <button
              type="button"
              disabled={ocupado}
              onClick={() => hacer(radarApi.vetados(vetados.split(',').map((v) => v.trim()).filter(Boolean)), 'Lista guardada.')}
              className={`${botonSec} mt-2`}
            >
              Guardar lista
            </button>
          </section>
        </>
      )}
    </>
  );
}

function FilaPregunta({ p, ocupado, hacer }: { p: PreguntaRadar; ocupado: boolean; hacer: (x: Promise<Datos>, ok?: string) => Promise<void> }) {
  return (
    <li className="py-3">
      <p className="text-[15px]">{p.texto}</p>
      <p className="mt-0.5 text-[12px] text-muted">
        {p.veces > 1 ? `Te la hicieron ${p.veces} veces` : 'Una vez'} · {p.fuente === 'captura' ? 'desde la bandeja' : 'anotada aquí'}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <button type="button" disabled={ocupado} onClick={() => hacer(radarApi.repetir(p.id), 'Sumada una vez más.')} className={botonSec}>
          +1 me la volvieron a hacer
        </button>
        <button type="button" disabled={ocupado} onClick={() => hacer(radarApi.idea(p.id), 'Lista en tu banco de ideas para convertirla en pieza.')} className={botonSec}>
          Llevar al banco de ideas
        </button>
        <button type="button" disabled={ocupado} onClick={() => hacer(radarApi.editar(p.id, { estado: 'respondida' }), 'Marcada como respondida.')} className={botonSec}>
          Ya la respondí
        </button>
      </div>
    </li>
  );
}
