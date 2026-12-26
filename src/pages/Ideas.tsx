// Mis ideas: banco privado de ideas con destino (LinkedIn, conferencia, taller o libro).
// Lo que lees se vuelve criterio propio: cada idea guarda tu comentario y, para LinkedIn, un borrador que publicas tú.
import { useEffect, useState } from 'react';
import { api, ApiError } from '../lib/api';
import { Link } from '../lib/router';
import { armarPrompt, traspasar } from '../lib/traspaso';
import { DESTINOS, ESTADOS, type DestinoIdea, type Idea } from '../lib/ideas';

const boton = 'min-h-11 rounded-full border border-white/20 px-4 text-[15px] font-semibold hover:border-accent/60 disabled:opacity-45';
const campo = 'mt-1 block w-full rounded-xl border border-white/15 bg-bg px-3 py-2 text-[16px] text-ink';

function promptLinkedIn(i: Idea): string {
  return armarPrompt({
    pedido:
      'Escribe un post de LinkedIn en español (Perú), en primera persona, de 120 a 220 palabras, construido alrededor de mi comentario. Primera línea con gancho concreto, cierre con una pregunta, máximo 3 hashtags, sin emojis ni rayas largas. Usa solo cifras que estén en la fuente.',
    contexto: i.nota ? `Mi comentario: ${i.nota}` : undefined,
    fuentes: i.url ? [{ titulo: i.titulo, medio: i.medio ?? '', url: i.url }] : undefined,
  });
}

function TarjetaIdea({ idea, actualizar }: { idea: Idea; actualizar: (ideas: Idea[]) => void }) {
  const [nota, setNota] = useState(idea.nota);
  const [borrador, setBorrador] = useState(idea.borrador ?? '');
  const [enlace, setEnlace] = useState(idea.enlace ?? '');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);

  const enviar = async (fn: () => Promise<{ ideas: Idea[] }>, ok = '') => {
    setOcupado(true);
    setAviso('');
    try {
      const r = await fn();
      actualizar(r.ideas);
      if (ok) setAviso(ok);
    } catch (e) {
      setAviso(e instanceof ApiError ? e.message : 'No se pudo guardar.');
    } finally {
      setOcupado(false);
    }
  };
  const cambiar = (cambios: Record<string, unknown>, ok?: string) => enviar(() => api.request(`/api/private/ideas/${idea.id}`, 'PATCH', cambios), ok);
  const redactar = async () => {
    // Primero se guarda el comentario, que es el corazón del post.
    if (nota !== idea.nota) await api.request(`/api/private/ideas/${idea.id}`, 'PATCH', { nota }).catch(() => undefined);
    await enviar(() => api.post(`/api/private/ideas/${idea.id}/borrador`), 'Borrador listo: revísalo, ajústalo y publícalo tú.');
  };
  useEffect(() => setBorrador(idea.borrador ?? ''), [idea.borrador]);

  const terminada = idea.estado === 'publicada' || idea.estado === 'usada';
  return (
    <article aria-labelledby={`idea-${idea.id}`} className="rounded-2xl border border-white/10 bg-surface p-5">
      <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold uppercase tracking-[0.12em]">
        <span className="text-accent">{DESTINOS.find((d) => d.id === idea.destino)?.nombre}</span>
        <span aria-hidden="true" className="text-muted">
          ·
        </span>
        <span className={terminada ? 'text-accent' : 'text-muted'}>{ESTADOS[idea.estado]}</span>
      </div>
      <h3 id={`idea-${idea.id}`} className="mt-1 font-display text-[18px] font-semibold leading-snug">
        {idea.titulo}
      </h3>
      {idea.url && (
        <a href={idea.url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-flex min-h-11 items-center text-[14px] text-accent underline-offset-4 hover:underline">
          Fuente: {idea.medio}
          <span className="sr-only"> (se abre en otra pestaña)</span>
        </a>
      )}

      <label className="mt-2 block text-[14px] text-muted">
        Destino
        <select value={idea.destino} disabled={ocupado} onChange={(e) => void cambiar({ destino: e.target.value as DestinoIdea })} className={`${campo} min-h-11 bg-surface`}>
          {DESTINOS.map((d) => (
            <option key={d.id} value={d.id}>
              {d.nombre}
            </option>
          ))}
        </select>
      </label>

      <label className="mt-3 block text-[14px] text-muted">
        Tu comentario: qué piensas, a quién le sirve, qué evidencia lo apoya o lo contradice
        <textarea value={nota} onChange={(e) => setNota(e.target.value)} rows={3} maxLength={2000} className={campo} />
      </label>
      {nota !== idea.nota && (
        <button type="button" disabled={ocupado} onClick={() => void cambiar({ nota }, 'Comentario guardado.')} className={`${boton} mt-2`}>
          Guardar comentario
        </button>
      )}

      {idea.destino === 'linkedin' && (
        <section aria-label="Borrador para LinkedIn" className="mt-4 border-t border-white/10 pt-3">
          {borrador ? (
            <>
              <label className="block text-[14px] text-muted">
                Borrador (edítalo con tu voz antes de publicar)
                <textarea value={borrador} onChange={(e) => setBorrador(e.target.value)} rows={10} maxLength={3500} className={campo} />
              </label>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className={boton}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(borrador);
                      setAviso('Copiado: pégalo en LinkedIn.');
                    } catch {
                      setAviso('No pude copiar: mantén pulsado el texto y elige «Copiar».');
                    }
                  }}
                >
                  Copiar
                </button>
                <button type="button" disabled={ocupado || borrador === (idea.borrador ?? '')} onClick={() => void cambiar({ borrador }, 'Cambios guardados.')} className={boton}>
                  Guardar cambios
                </button>
              </div>
            </>
          ) : (
            <p className="text-[14px] text-muted">
              JARVIS redacta un borrador con la nota de origen y tu comentario. Se envían a Gemini (nivel gratuito): no escribas datos de CAENE ni personales.
            </p>
          )}
          <button type="button" disabled={ocupado} onClick={() => void redactar()} className={`${boton} mt-2 w-full border-accent/60 text-accent`}>
            {ocupado ? 'Redactando…' : borrador ? 'Redactar otra versión con JARVIS' : 'Redactar borrador con JARVIS'}
          </button>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" className={boton} onClick={async () => setAviso(await traspasar('claude', promptLinkedIn({ ...idea, nota })))}>
              En Claude
            </button>
            <button type="button" className={boton} onClick={async () => setAviso(await traspasar('chatgpt', promptLinkedIn({ ...idea, nota })))}>
              En ChatGPT
            </button>
          </div>
        </section>
      )}

      <section aria-label="Estado" className="mt-4 border-t border-white/10 pt-3">
        <label className="block text-[14px] text-muted">
          {idea.destino === 'linkedin' ? 'Enlace del post publicado (evidencia para tu scorecard)' : 'Dónde la usaste (enlace opcional)'}
          <input type="url" inputMode="url" value={enlace} onChange={(e) => setEnlace(e.target.value)} placeholder="https://" className={`${campo} min-h-11`} />
        </label>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {terminada ? (
            <button type="button" disabled={ocupado} onClick={() => void cambiar({ estado: idea.borrador ? 'borrador' : 'idea' })} className={boton}>
              Reabrir
            </button>
          ) : (
            <button
              type="button"
              disabled={ocupado}
              onClick={() =>
                void cambiar({ estado: idea.destino === 'linkedin' ? 'publicada' : 'usada', enlace }, idea.destino === 'linkedin' ? '¡Publicada!' : 'Marcada como usada.')
              }
              className={`${boton} border-accent/60 text-accent`}
            >
              {idea.destino === 'linkedin' ? 'Marcar publicada' : 'Marcar usada'}
            </button>
          )}
          <button
            type="button"
            disabled={ocupado}
            onClick={() => {
              if (window.confirm('¿Borrar esta idea? No se puede deshacer.')) void enviar(() => api.del(`/api/private/ideas/${idea.id}`));
            }}
            className={boton}
          >
            Borrar
          </button>
        </div>
      </section>
      <p role="status" aria-live="polite" className="mt-2 min-h-4 text-center text-[13px] text-accent">
        {aviso}
      </p>
    </article>
  );
}

export function Ideas() {
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [filtro, setFiltro] = useState<DestinoIdea | ''>('');
  const [titulo, setTitulo] = useState('');
  const [destino, setDestino] = useState<DestinoIdea>('linkedin');
  const [aviso, setAviso] = useState('');

  useEffect(() => {
    api
      .get<{ ideas: Idea[] }>('/api/private/ideas')
      .then((r) => {
        setIdeas(r.ideas);
        setEstado('ok');
      })
      .catch((e: unknown) => setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
  }, []);

  const crear = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await api.post<{ ideas: Idea[] }>('/api/private/ideas', { origen: { tipo: 'libre' }, titulo, destino });
      setIdeas(r.ideas);
      setTitulo('');
      setAviso('Idea creada.');
    } catch (err) {
      setAviso(err instanceof ApiError ? err.message : 'No se pudo crear.');
    }
  };

  const visibles = filtro ? ideas.filter((i) => i.destino === filtro) : ideas;
  const publicadas = ideas.filter((i) => i.estado === 'publicada').length;

  return (
    <>
      <header className="pb-2 pt-6">
        <Link to="/mostrar" className="text-[14px] text-accent">
          ← Mostrar
        </Link>
        <h1 className="mt-2 font-display text-[30px] font-bold leading-tight">Banco de ideas</h1>
        <p className="mt-1 text-[15px] text-muted">
          Lo que lees, convertido en criterio propio: para tus posts, tu conferencia, tus talleres y, algún día, tu libro. Solo tú lo ves.
        </p>
        <Link to="/mostrar?vista=contenido" className="mt-2 inline-flex min-h-11 items-center text-[15px] font-semibold text-accent">
          Tus historias reales, en Contenido →
        </Link>
      </header>

      {estado === 'cargando' && <p className="mt-4 text-muted">Cargando…</p>}
      {estado === 'error' && (
        <p role="alert" className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          No se pudieron cargar tus ideas.
        </p>
      )}
      {estado === 'sin_sesion' && (
        <div className="mt-4 rounded-2xl border border-white/10 bg-surface p-5">
          <p>Tus ideas son privadas: entra con tu passkey para verlas.</p>
          <Link to="/perfil" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-semibold text-bg">
            Ir a Perfil
          </Link>
        </div>
      )}

      {estado === 'ok' && (
        <>
          <p className="mt-2 text-[15px]">
            {ideas.length} {ideas.length === 1 ? 'idea' : 'ideas'} · {publicadas} {publicadas === 1 ? 'post publicado' : 'posts publicados'}
          </p>

          <form onSubmit={crear} className="mt-3 rounded-2xl border border-white/10 bg-surface p-4">
            <label className="block text-[14px] text-muted">
              Nueva idea desde cero
              <input
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                maxLength={200}
                required
                placeholder="Ej.: por qué los pilotos de IA no pasan a producción"
                className={`${campo} min-h-11`}
              />
            </label>
            <div className="mt-2 flex gap-2">
              <label className="sr-only" htmlFor="destino-nueva">
                Destino
              </label>
              <select
                id="destino-nueva"
                value={destino}
                onChange={(e) => setDestino(e.target.value as DestinoIdea)}
                className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-bg px-3 text-[16px]"
              >
                {DESTINOS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.nombre}
                  </option>
                ))}
              </select>
              <button type="submit" className="min-h-11 rounded-full bg-accent px-4 text-[15px] font-semibold text-bg">
                Crear
              </button>
            </div>
            <p role="status" aria-live="polite" className="mt-1 min-h-4 text-[13px] text-accent">
              {aviso}
            </p>
          </form>

          <div role="group" aria-label="Destino" className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {[{ id: '' as const, nombre: 'Todas' }, ...DESTINOS].map((d) => {
              const n = d.id ? ideas.filter((i) => i.destino === d.id).length : ideas.length;
              return (
                <button
                  key={d.id || 'todas'}
                  type="button"
                  aria-pressed={filtro === d.id}
                  onClick={() => setFiltro(d.id)}
                  className={`min-h-11 shrink-0 rounded-full border px-4 text-[15px] font-semibold ${filtro === d.id ? 'border-accent bg-accent/15 text-accent' : 'border-white/15'}`}
                >
                  {d.nombre} <span className="text-muted">{n}</span>
                </button>
              );
            })}
          </div>

          {visibles.length === 0 ? (
            <p className="mt-4 rounded-2xl border border-white/10 bg-surface p-5 text-[15px] text-muted">
              Todavía no hay ideas aquí. Toca «Idea» en el reverso de cualquier nota o «Guardar como idea» en un{' '}
              <Link to="/explorar/casos" className="text-accent underline">
                caso real
              </Link>
              .
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {visibles.map((i) => (
                <li key={i.id}>
                  <TarjetaIdea idea={i} actualizar={setIdeas} />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}
