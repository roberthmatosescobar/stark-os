// EXPO 0.50 · el método: tu semana, pilares, historias, red, medios, escalera de speaker, Índice de Adopción de IA
// Empresarial, perfil y resultados de negocio. JARVIS propone; tú decides, publicas y envías.
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { Link } from '../lib/router';
import {
  ESTADOS_CONVOCATORIA,
  ESTADOS_ENCUESTA,
  ESTADOS_MEDIO,
  TIPOS_OPORTUNIDAD,
  TIPOS_PERSONA,
  fechaCorta,
  leerCsv,
  nf,
  type Charla,
  type Convocatoria,
  type Encuesta,
  type EstadoConvocatoria,
  type EstadoEncuesta,
  type EstadoMedio,
  type Historia,
  type Medio,
  type Persona,
  type Pieza,
  type Pilar,
  type Pregunta,
  type TipoOportunidad,
  type TipoPersona,
  type TipoPregunta,
} from '../lib/expo';
import { Ayuda, Copiar, Seccion, boton, botonFuerte, campo, enlace, tarjeta, type Hacer, type Props } from '../components/expo-ui';

const hace = (f: string | null, hoy: string) => (f ? Math.round((Date.parse(hoy) - Date.parse(f)) / 864e5) : null);

// ── Tu semana ────────────────────────────────────────────────────────────────────────────────────────────────────
export function SemanaResumen({ datos }: { datos: Props['datos'] }) {
  const s = datos.semana;
  const pctCom = Math.min(100, Math.round((s.comentarios / Math.max(1, s.meta_comentarios)) * 100));
  return (
    <Seccion titulo={`Tu semana · ${fechaCorta(s.desde).slice(0, 5)} al ${fechaCorta(s.hasta).slice(0, 5)}`}>
      <div className="grid grid-cols-2 gap-2.5">
        <div className={tarjeta}>
          <p className="text-[13px] text-muted">Publicaste</p>
          <p className="mt-1 font-display text-[24px] font-semibold">
            {s.publicadas} <span className="text-[16px] text-muted">de {s.planificadas}</span>
          </p>
        </div>
        <div className={tarjeta}>
          <p className="text-[13px] text-muted">Comentaste</p>
          <p className="mt-1 font-display text-[24px] font-semibold">
            {s.comentarios} <span className="text-[16px] text-muted">de {s.meta_comentarios}</span>
          </p>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-accent" style={{ width: `${pctCom}%` }} />
          </div>
        </div>
      </div>
      <div className={`${tarjeta} mt-2.5 space-y-1.5 text-[15px]`}>
        {s.meta ? (
          <p>
            Meta: {nf.format(s.meta.objetivo)} contactos al {fechaCorta(s.meta.fecha)}.{' '}
            {s.meta.actual != null ? `Tienes ${nf.format(s.meta.actual)}; necesitas unos ${nf.format(s.meta.por_semana ?? 0)} por semana.` : 'Registra tu número de hoy abajo.'}
          </p>
        ) : (
          <p className="text-muted">Agrega una meta de contactos abajo.</p>
        )}
        {s.siguiente && (
          <p>
            Lo próximo: <span className="font-semibold">{s.siguiente.titulo}</span> <span className="text-muted">({fechaCorta(s.siguiente.fecha)})</span>
          </p>
        )}
        {s.convocatoria && (
          <p>
            Convocatoria: <span className="font-semibold">{s.convocatoria.nombre}</span> <span className="text-muted">cierra el {fechaCorta(s.convocatoria.fecha_limite)}</span>
          </p>
        )}
      </div>
    </Seccion>
  );
}

/** Rutina de interacción: comentar con criterio en publicaciones de tus referentes (lo que más recomienda LinkedIn). */
export function Rutina({ datos, hacer, ocupado }: Props) {
  const [nota, setNota] = useState('');
  const referentes = datos.personas
    .filter((p) => p.tipo === 'referente')
    .sort((a, b) => (a.ultimo_contacto ?? '0000').localeCompare(b.ultimo_contacto ?? '0000'))
    .slice(0, 6);
  return (
    <Seccion titulo="Rutina de interacción">
      <Ayuda>15 a 30 minutos al día comentando con criterio en publicaciones de tus referentes. Primero los que hace más tiempo no comentas.</Ayuda>
      {referentes.length === 0 && (
        <p className={`${tarjeta} mb-2.5 text-[15px] text-muted`}>
          Agrega tus referentes (gerentes, líderes de gremios, voces de IA) en la pestaña{' '}
          <Link to="/explorar/expo?vista=red" className="text-accent underline">
            Red
          </Link>
          .
        </p>
      )}
      <ul className="space-y-2">
        {referentes.map((p) => {
          const dias = hace(p.ultimo_contacto, datos.hoy);
          return (
            <li key={p.id} className={`${tarjeta} flex items-center justify-between gap-2`}>
              <span className="min-w-0">
                <span className="block truncate text-[16px] font-semibold">{p.nombre}</span>
                <span className="block truncate text-[13px] text-muted">
                  {p.rol || 'Referente'} · {dias == null ? 'nunca comentaste' : dias === 0 ? 'hoy' : `hace ${dias} días`}
                </span>
              </span>
              <span className="flex shrink-0 gap-1.5">
                {p.enlace && (
                  <a className={`${boton} inline-flex items-center px-3`} href={p.enlace} target="_blank" rel="noreferrer">
                    Ver
                  </a>
                )}
                <button type="button" className={`${botonFuerte} px-3`} disabled={ocupado} onClick={() => hacer(() => api.post(`/api/private/expo/persona/${p.id}/comentario`, {}), `Comentario a ${p.nombre} anotado.`)}>
                  Comenté
                </button>
              </span>
            </li>
          );
        })}
      </ul>
      <form
        className="mt-2.5 flex gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await hacer(() => api.post('/api/private/expo/comentario', { nota }), 'Comentario anotado.')) setNota('');
        }}
      >
        <input className={`${campo} mt-0`} aria-label="Comentario a alguien fuera de tu lista" placeholder="Comenté a alguien más (opcional: a quién)" value={nota} onChange={(e) => setNota(e.target.value)} />
        <button type="submit" className={boton} disabled={ocupado}>
          Anotar
        </button>
      </form>
    </Seccion>
  );
}

// ── Pilares y historias ──────────────────────────────────────────────────────────────────────────────────────────
export function Pilares({ datos, hacer, ocupado }: Props) {
  const [nuevo, setNuevo] = useState('');
  return (
    <Seccion titulo="Tus pilares">
      <Ayuda>2 o 3 temas que lideras, cada uno con tu postura en una frase. Cada pieza se asigna a un pilar y JARVIS la conecta con tu postura.</Ayuda>
      <div className="space-y-2">
        {datos.pilares.map((p) => (
          <TarjetaPilar key={p.id} pilar={p} hacer={hacer} ocupado={ocupado} />
        ))}
      </div>
      {datos.pilares.length < 5 && (
        <form
          className="mt-2.5 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await hacer(() => api.post('/api/private/expo/pilar', { nombre: nuevo }), 'Pilar agregado: escribe tu postura.')) setNuevo('');
          }}
        >
          <input className={`${campo} mt-0`} aria-label="Nuevo pilar" placeholder="Nuevo pilar" value={nuevo} onChange={(e) => setNuevo(e.target.value)} />
          <button type="submit" className={boton} disabled={ocupado || !nuevo.trim()}>
            Agregar
          </button>
        </form>
      )}
    </Seccion>
  );
}

function TarjetaPilar({ pilar, hacer, ocupado }: { pilar: Pilar; hacer: Hacer; ocupado: boolean }) {
  const [tesis, setTesis] = useState(pilar.tesis);
  useEffect(() => setTesis(pilar.tesis), [pilar.tesis]);
  const url = `/api/private/expo/pilar/${pilar.id}`;
  return (
    <article className={tarjeta}>
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-display text-[18px] font-semibold">{pilar.nombre}</h3>
        <button type="button" className="text-[13px] text-muted underline" onClick={() => hacer(() => api.del(url), 'Pilar quitado.')}>
          Quitar
        </button>
      </div>
      <label className="mt-2 block text-[14px]">
        Tu postura (en una frase)
        <textarea className={`${campo} min-h-16`} value={tesis} onChange={(e) => setTesis(e.target.value)} placeholder="Qué crees tú sobre este tema que otros no dicen" />
      </label>
      {!pilar.tesis && tesis === '' && <p className="mt-1 text-[13px] text-amber-300">Sin postura, JARVIS no puede conectar tus piezas con tu punto de vista.</p>}
      {tesis !== pilar.tesis && (
        <button type="button" className={`${botonFuerte} mt-2`} disabled={ocupado} onClick={() => hacer(() => api.request(url, 'PATCH', { tesis }), 'Postura guardada.')}>
          Guardar postura
        </button>
      )}
    </article>
  );
}

export function Historias({ datos, hacer, ocupado }: Props) {
  const [abierta, setAbierta] = useState(false);
  const [f, setF] = useState({ titulo: '', que_paso: '', aprendizaje: '', pilar: '', fecha: '' });
  const libres = datos.historias.filter((h) => !h.usada);
  return (
    <Seccion
      titulo={`Banco de historias (${libres.length} sin usar)`}
      extra={
        <button type="button" className={enlace} onClick={() => setAbierta((v) => !v)}>
          {abierta ? 'Cerrar' : '+ Historia'}
        </button>
      }
    >
      <Ayuda>Experiencias reales tuyas (ELE, empresas, clases, tu equipo). Son la evidencia que ninguna IA puede inventar: tus posts de criterio salen de aquí.</Ayuda>
      {abierta && (
        <form
          className={`${tarjeta} mb-2.5`}
          onSubmit={async (e) => {
            e.preventDefault();
            if (await hacer(() => api.post('/api/private/expo/historia', { ...f, pilar: f.pilar || null, fecha: f.fecha || null }), 'Historia guardada.')) {
              setF({ titulo: '', que_paso: '', aprendizaje: '', pilar: '', fecha: '' });
              setAbierta(false);
            }
          }}
        >
          <label className="block text-[15px]">
            Título
            <input className={campo} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} placeholder="Ej. El piloto que nadie usó" />
          </label>
          <label className="mt-3 block text-[15px]">
            Qué pasó (con detalles concretos)
            <textarea className={`${campo} min-h-24`} value={f.que_paso} onChange={(e) => setF({ ...f, que_paso: e.target.value })} />
          </label>
          <label className="mt-3 block text-[15px]">
            Qué aprendiste
            <textarea className={`${campo} min-h-16`} value={f.aprendizaje} onChange={(e) => setF({ ...f, aprendizaje: e.target.value })} />
          </label>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <SelectorPilar pilares={datos.pilares} valor={f.pilar} cambiar={(pilar) => setF({ ...f, pilar })} />
            <label className="block text-[15px]">
              Cuándo
              <input type="date" className={campo} value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} />
            </label>
          </div>
          <button type="submit" className={`${botonFuerte} mt-3`} disabled={ocupado || !f.titulo.trim()}>
            Guardar historia
          </button>
        </form>
      )}
      <div className="space-y-2">
        {datos.historias.slice(0, 40).map((h) => (
          <TarjetaHistoria key={h.id} historia={h} datos={datos} hacer={hacer} ocupado={ocupado} />
        ))}
      </div>
    </Seccion>
  );
}

function TarjetaHistoria({ historia, datos, hacer, ocupado }: { historia: Historia } & Props) {
  const [abierta, setAbierta] = useState(false);
  const url = `/api/private/expo/historia/${historia.id}`;
  const proximoCriterio = datos.piezas.find((p) => p.tipo === 'criterio' && p.fecha >= datos.hoy && (p.estado === 'pendiente' || (p.estado === 'borrador' && !p.origen_id)));
  return (
    <article className={tarjeta}>
      <button type="button" className="block w-full text-left" aria-expanded={abierta} onClick={() => setAbierta((v) => !v)}>
        <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
          {historia.usada ? 'Usada' : 'Sin usar'}
          {historia.pilar ? ` · ${datos.pilares.find((p) => p.id === historia.pilar)?.nombre ?? ''}` : ''}
          {historia.fecha ? ` · ${fechaCorta(historia.fecha)}` : ''}
        </p>
        <h3 className="mt-1 text-[16px] font-semibold leading-snug">{historia.titulo}</h3>
      </button>
      {abierta && (
        <div className="mt-2 text-[15px]">
          {historia.que_paso && <p className="whitespace-pre-line">{historia.que_paso}</p>}
          {historia.aprendizaje && <p className="mt-2 text-muted">Aprendizaje: {historia.aprendizaje}</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            {proximoCriterio && !historia.usada && (
              <button
                type="button"
                className={botonFuerte}
                disabled={ocupado}
                onClick={() =>
                  hacer(
                    () => api.request(`/api/private/expo/pieza/${proximoCriterio.id}`, 'PATCH', { origen_tipo: 'historia', origen_id: String(historia.id), pilar: historia.pilar ?? proximoCriterio.pilar }),
                    `Asignada al criterio del ${fechaCorta(proximoCriterio.fecha)}. Redáctalo desde Contenido.`,
                  )
                }
              >
                Usar en el criterio del {fechaCorta(proximoCriterio.fecha).slice(0, 5)}
              </button>
            )}
            <button type="button" className={boton} disabled={ocupado} onClick={() => hacer(() => api.request(url, 'PATCH', { usada: !historia.usada }))}>
              {historia.usada ? 'Marcar sin usar' : 'Marcar usada'}
            </button>
            <button type="button" className="text-[13px] text-muted underline" onClick={() => hacer(() => api.del(url), 'Historia borrada.')}>
              Borrar
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

export function SelectorPilar({ pilares, valor, cambiar }: { pilares: Pilar[]; valor: string; cambiar: (v: string) => void }) {
  return (
    <label className="block text-[15px]">
      Pilar
      <select className={campo} value={valor} onChange={(e) => cambiar(e.target.value)}>
        <option value="">Sin pilar</option>
        {pilares.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nombre}
          </option>
        ))}
      </select>
    </label>
  );
}

// ── Extras de cada pieza: pilar, historia, revisión, carrusel, hora dorada y aliados ───────────────────────────────
export function ExtrasPieza({ pieza, datos, hacer }: { pieza: Pieza } & Props) {
  const url = `/api/private/expo/pieza/${pieza.id}`;
  const puedeHistoria = pieza.tipo === 'criterio' || pieza.tipo === 'post' || pieza.tipo === 'articulo';
  return (
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      <SelectorPilar pilares={datos.pilares} valor={pieza.pilar ?? ''} cambiar={(v) => hacer(() => api.request(url, 'PATCH', { pilar: v || null }), 'Pilar asignado.')} />
      {puedeHistoria && datos.historias.length > 0 && pieza.origen_tipo !== 'charla' && (
        <label className="block text-[15px]">
          Historia de tu banco
          <select
            className={campo}
            value={pieza.origen_tipo === 'historia' ? (pieza.origen_id ?? '') : ''}
            onChange={(e) => hacer(() => api.request(url, 'PATCH', e.target.value ? { origen_tipo: 'historia', origen_id: e.target.value } : { origen_tipo: null, origen_id: null }), 'Origen actualizado.')}
          >
            <option value="">{pieza.origen_tipo && pieza.origen_tipo !== 'historia' ? 'Otro origen' : 'Ninguna'}</option>
            {datos.historias.map((h) => (
              <option key={h.id} value={String(h.id)}>
                {h.usada ? '✓ ' : ''}
                {h.titulo.slice(0, 60)}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  );
}

/** Revisión de JARVIS por criterios (0.58): se guarda en la pieza; la de huella y riesgo es automática y está arriba. */
function RevisionJarvis({ pieza, hacer, ocupado }: { pieza: Pieza; hacer: Hacer; ocupado: boolean }) {
  let ev: { criterios: { nombre: string; ok: boolean; nota: string }[]; resumen: string; fecha: string } | null = null;
  try {
    ev = pieza.evaluacion ? JSON.parse(pieza.evaluacion) : null;
  } catch {
    ev = null;
  }
  return (
    <div className="mt-2">
      {ev && (
        <div aria-label="Revisión de JARVIS" className="rounded-xl border border-white/10 bg-bg/60 p-3 text-[14px]">
          <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Revisión de JARVIS</p>
          <ul className="mt-1.5 space-y-1">
            {ev.criterios.map((c) => (
              <li key={c.nombre}>
                <span aria-label={c.ok ? 'Cumple' : 'No cumple'} className={c.ok ? 'text-accent' : 'text-red-300'}>
                  {c.ok ? '✓' : '✕'}
                </span>{' '}
                <b className="font-medium">{c.nombre}:</b> {c.nota}
              </li>
            ))}
          </ul>
          {ev.resumen && <p className="mt-1.5 text-muted">{ev.resumen}</p>}
        </div>
      )}
      <button type="button" className={`${boton} mt-2`} disabled={ocupado} onClick={() => hacer(() => api.post(`/api/private/expo/pieza/${pieza.id}/calidad`), 'Revisión lista: mira qué cumple y qué no.')}>
        {ev ? 'Revisar de nuevo con JARVIS' : 'Revisar calidad con JARVIS'}
      </button>
    </div>
  );
}

export function RevisionPieza({ pieza, hacer, ocupado }: { pieza: Pieza; hacer: Hacer; ocupado: boolean }) {
  const diapos = pieza.carrusel ? (JSON.parse(pieza.carrusel) as { titulo: string; texto: string }[]) : null;
  return (
    <>
      {pieza.borrador && pieza.estado !== 'publicado' && <RevisionJarvis pieza={pieza} hacer={hacer} ocupado={ocupado} />}
      {pieza.calidad.length > 0 && (
        <ul className="mt-2 space-y-1 rounded-xl border border-amber-300/25 bg-amber-300/5 p-3 text-[14px]">
          {pieza.calidad.map((c) => (
            <li key={c}>• {c}</li>
          ))}
        </ul>
      )}
      {pieza.borrador && (pieza.tipo === 'post' || pieza.tipo === 'criterio' || pieza.tipo === 'semana_ia' || pieza.tipo === 'libro_mes' || pieza.tipo === 'infografia') && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button type="button" className={boton} disabled={ocupado} onClick={() => hacer(() => api.post(`/api/private/expo/pieza/${pieza.id}/carrusel`), 'Carrusel listo: ábrelo y descárgalo en PDF.')}>
            {diapos ? 'Rehacer carrusel' : 'Hacer carrusel (PDF)'}
          </button>
          {diapos && (
            <Link to={`/explorar/expo/carrusel?id=${pieza.id}`} className={`${boton} inline-flex items-center`}>
              Ver carrusel ({diapos.length})
            </Link>
          )}
        </div>
      )}
    </>
  );
}

/** Justo después de publicar: la hora dorada y tus aliados (a quienes puedes avisar, siempre de forma voluntaria). */
export function TrasPublicar({ pieza, datos }: { pieza: Pieza; datos: Props['datos'] }) {
  if (pieza.estado !== 'publicado' || !pieza.publicado_ts) return null;
  const min = Math.round((Date.now() - Date.parse(pieza.publicado_ts)) / 60e3);
  if (min > 24 * 60) return null;
  const aliados = datos.personas.filter((p) => p.tipo === 'aliado');
  const hasta = new Date(Date.parse(pieza.publicado_ts) + 90 * 60e3).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Lima' });
  const mensaje = `Hola, acabo de publicar «${pieza.titulo}». Si te parece útil, me ayudaría mucho tu comentario o que lo compartas con alguien a quien le sirva.${pieza.enlace ? ` ${pieza.enlace}` : ''}`;
  return (
    <div className="mt-3 rounded-xl border border-accent/30 bg-accent/5 p-3 text-[14px]">
      {min <= 90 && <p className="font-semibold">Hora dorada: responde cada comentario hasta las {hasta}. La primera hora decide cuánto se difunde.</p>}
      {aliados.length > 0 && (
        <>
          <p className={min <= 90 ? 'mt-2' : ''}>Tus aliados (solo si quieren ayudarte):</p>
          <ul className="mt-1 space-y-1">
            {aliados.slice(0, 8).map((a) => (
              <li key={a.id}>
                {a.enlace ? (
                  <a className="text-accent underline" href={a.enlace} target="_blank" rel="noreferrer">
                    {a.nombre}
                  </a>
                ) : (
                  a.nombre
                )}
              </li>
            ))}
          </ul>
          <div className="mt-2">
            <Copiar texto={mensaje} etiqueta="Copiar mensaje para aliados" />
          </div>
        </>
      )}
    </div>
  );
}

// ── Red: referentes, aliados, periodistas, organizadores; y medios ─────────────────────────────────────────────────
export function RedVista({ datos, hacer, ocupado }: Props) {
  const [f, setF] = useState({ nombre: '', rol: '', tipo: 'referente' as TipoPersona, enlace: '' });
  const [filtro, setFiltro] = useState<TipoPersona | ''>('');
  const lista = datos.personas.filter((p) => !filtro || p.tipo === filtro);
  return (
    <>
      <Seccion titulo={`Tu red (${datos.personas.length})`}>
        <Ayuda>Referentes: a quienes comentas. Aliados: quienes pueden ayudarte a difundir. Periodistas y organizadores: medios y escenarios.</Ayuda>
        <form
          className={`${tarjeta} mb-2.5 grid grid-cols-2 gap-2`}
          onSubmit={async (e) => {
            e.preventDefault();
            if (await hacer(() => api.post('/api/private/expo/persona', { ...f, enlace: f.enlace || null }), 'Agregado a tu red.')) setF({ nombre: '', rol: '', tipo: f.tipo, enlace: '' });
          }}
        >
          <input className={`${campo} col-span-2 mt-0`} aria-label="Nombre" placeholder="Nombre" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
          <input className={`${campo} col-span-2 mt-0`} aria-label="Cargo y organización" placeholder="Cargo y organización" value={f.rol} onChange={(e) => setF({ ...f, rol: e.target.value })} />
          <select className={`${campo} mt-0`} aria-label="Tipo" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoPersona })}>
            {(Object.keys(TIPOS_PERSONA) as TipoPersona[]).map((k) => (
              <option key={k} value={k}>
                {TIPOS_PERSONA[k]}
              </option>
            ))}
          </select>
          <input className={`${campo} mt-0`} aria-label="Perfil de LinkedIn" placeholder="https://linkedin.com/in/…" value={f.enlace} onChange={(e) => setF({ ...f, enlace: e.target.value })} />
          <button type="submit" className={`${botonFuerte} col-span-2`} disabled={ocupado || !f.nombre.trim()}>
            Agregar
          </button>
        </form>
        <div className="mb-2 flex flex-wrap gap-1.5">
          {(['', ...Object.keys(TIPOS_PERSONA)] as (TipoPersona | '')[]).map((k) => (
            <button key={k || 'todos'} type="button" onClick={() => setFiltro(k)} className={`min-h-9 rounded-full border px-3 text-[13px] font-semibold ${filtro === k ? 'border-accent bg-accent text-bg' : 'border-white/15'}`}>
              {k ? TIPOS_PERSONA[k] : 'Todos'} ({k ? datos.personas.filter((p) => p.tipo === k).length : datos.personas.length})
            </button>
          ))}
        </div>
        <div className="space-y-2">
          {lista.map((p) => (
            <TarjetaPersona key={p.id} persona={p} datos={datos} hacer={hacer} ocupado={ocupado} />
          ))}
        </div>
      </Seccion>
      <Medios datos={datos} hacer={hacer} ocupado={ocupado} />
    </>
  );
}

function TarjetaPersona({ persona, datos, hacer, ocupado }: { persona: Persona } & Props) {
  const [abierta, setAbierta] = useState(false);
  const [nota, setNota] = useState(persona.nota);
  const url = `/api/private/expo/persona/${persona.id}`;
  const coms = datos.comentarios.filter((c) => c.persona_id === persona.id).length;
  const dias = hace(persona.ultimo_contacto, datos.hoy);
  return (
    <article className={tarjeta}>
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={abierta} onClick={() => setAbierta((v) => !v)}>
        <span className="min-w-0">
          <span className="block truncate text-[16px] font-semibold">{persona.nombre}</span>
          <span className="block truncate text-[13px] text-muted">
            {TIPOS_PERSONA[persona.tipo]}
            {persona.rol ? ` · ${persona.rol}` : ''}
            {persona.tipo === 'referente' ? ` · ${dias == null ? 'sin comentarios' : `último hace ${dias} d`}` : ''}
          </span>
        </span>
        <span className="text-muted" aria-hidden>
          {abierta ? '−' : '+'}
        </span>
      </button>
      {abierta && (
        <div className="mt-3">
          <p className="text-[14px] text-muted">{coms} comentario{coms === 1 ? '' : 's'} en las últimas 8 semanas.</p>
          <label className="mt-2 block text-[14px]">
            Nota
            <textarea className={`${campo} min-h-16`} value={nota} onChange={(e) => setNota(e.target.value)} />
          </label>
          <div className="mt-2 flex flex-wrap gap-2">
            {persona.enlace && (
              <a className={`${boton} inline-flex items-center`} href={persona.enlace} target="_blank" rel="noreferrer">
                Abrir perfil
              </a>
            )}
            <button type="button" className={boton} disabled={ocupado} onClick={() => hacer(() => api.post(`${url}/comentario`, {}), 'Comentario anotado.')}>
              Comenté hoy
            </button>
            {nota !== persona.nota && (
              <button type="button" className={botonFuerte} disabled={ocupado} onClick={() => hacer(() => api.request(url, 'PATCH', { nota }), 'Nota guardada.')}>
                Guardar nota
              </button>
            )}
            <select className={`${campo} mt-0 w-auto`} aria-label="Cambiar tipo" value={persona.tipo} onChange={(e) => hacer(() => api.request(url, 'PATCH', { tipo: e.target.value }), 'Tipo cambiado.')}>
              {(Object.keys(TIPOS_PERSONA) as TipoPersona[]).map((k) => (
                <option key={k} value={k}>
                  {TIPOS_PERSONA[k]}
                </option>
              ))}
            </select>
            <button type="button" className="text-[13px] text-muted underline" onClick={() => hacer(() => api.del(url), 'Quitado de tu red.')}>
              Quitar
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function Medios({ datos, hacer, ocupado }: Props) {
  const [f, setF] = useState({ medio: '', seccion: '', tema: '' });
  return (
    <Seccion titulo="Medios">
      <Ayuda>Columnas de opinión que puedes proponer (una por trimestre). JARVIS redacta el correo con tu ángulo; tú lo revisas y lo envías.</Ayuda>
      <form
        className={`${tarjeta} mb-2.5 grid grid-cols-2 gap-2`}
        onSubmit={async (e) => {
          e.preventDefault();
          if (await hacer(() => api.post('/api/private/expo/medio', f), 'Medio agregado.')) setF({ medio: '', seccion: '', tema: '' });
        }}
      >
        <input className={`${campo} mt-0`} aria-label="Medio" placeholder="Medio" value={f.medio} onChange={(e) => setF({ ...f, medio: e.target.value })} />
        <input className={`${campo} mt-0`} aria-label="Sección" placeholder="Sección" value={f.seccion} onChange={(e) => setF({ ...f, seccion: e.target.value })} />
        <input className={`${campo} col-span-2 mt-0`} aria-label="Tema a proponer" placeholder="Tema a proponer" value={f.tema} onChange={(e) => setF({ ...f, tema: e.target.value })} />
        <button type="submit" className={`${boton} col-span-2`} disabled={ocupado || !f.medio.trim()}>
          Agregar medio
        </button>
      </form>
      <div className="space-y-2">
        {datos.medios.map((m) => (
          <TarjetaMedio key={m.id} medio={m} hacer={hacer} ocupado={ocupado} />
        ))}
      </div>
    </Seccion>
  );
}

function TarjetaMedio({ medio, hacer, ocupado }: { medio: Medio; hacer: Hacer; ocupado: boolean }) {
  const [abierta, setAbierta] = useState(false);
  const [f, setF] = useState(medio);
  useEffect(() => setF(medio), [medio]);
  const url = `/api/private/expo/medio/${medio.id}`;
  const cambiado = f.contacto !== medio.contacto || f.tema !== medio.tema || (f.propuesta ?? '') !== (medio.propuesta ?? '');
  return (
    <article className={tarjeta}>
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left" aria-expanded={abierta} onClick={() => setAbierta((v) => !v)}>
        <span>
          <span className="block text-[16px] font-semibold">
            {medio.medio}
            {medio.seccion ? ` · ${medio.seccion}` : ''}
          </span>
          <span className="block text-[13px] text-muted">{ESTADOS_MEDIO[medio.estado]}</span>
        </span>
        <span className="text-muted" aria-hidden>
          {abierta ? '−' : '+'}
        </span>
      </button>
      {abierta && (
        <div className="mt-3 space-y-2">
          <label className="block text-[14px]">
            Contacto (editor o periodista)
            <input className={campo} value={f.contacto} onChange={(e) => setF({ ...f, contacto: e.target.value })} />
          </label>
          <label className="block text-[14px]">
            Tema
            <input className={campo} value={f.tema} onChange={(e) => setF({ ...f, tema: e.target.value })} />
          </label>
          <label className="block text-[14px]">
            Etapa
            <select className={campo} value={medio.estado} onChange={(e) => hacer(() => api.request(url, 'PATCH', { estado: e.target.value as EstadoMedio }), 'Etapa actualizada.')}>
              {(Object.keys(ESTADOS_MEDIO) as EstadoMedio[]).map((k) => (
                <option key={k} value={k}>
                  {ESTADOS_MEDIO[k]}
                </option>
              ))}
            </select>
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={boton}
              disabled={ocupado}
              onClick={async () => {
                if (cambiado) await api.request(url, 'PATCH', f).catch(() => undefined);
                await hacer(() => api.post(`${url}/propuesta`), 'Propuesta lista: revísala y envíala tú.');
              }}
            >
              {medio.propuesta ? 'Rehacer propuesta' : 'Redactar propuesta con JARVIS'}
            </button>
            {cambiado && (
              <button type="button" className={botonFuerte} disabled={ocupado} onClick={() => hacer(() => api.request(url, 'PATCH', f), 'Guardado.')}>
                Guardar
              </button>
            )}
          </div>
          {(f.propuesta ?? '') !== '' && (
            <>
              <textarea className={`${campo} min-h-48 text-[15px] leading-relaxed`} aria-label="Propuesta" value={f.propuesta ?? ''} onChange={(e) => setF({ ...f, propuesta: e.target.value })} />
              <Copiar texto={f.propuesta ?? ''} />
            </>
          )}
          <button type="button" className="text-[13px] text-muted underline" onClick={() => hacer(() => api.del(url), 'Medio quitado.')}>
            Quitar
          </button>
        </div>
      )}
    </article>
  );
}

// ── Escalera de speaker, versiones, dictados, ficha y convocatorias ───────────────────────────────────────────────
export function Escalera({ datos }: { datos: Props['datos'] }) {
  const insignia = datos.charlas[0];
  const versiones = insignia ? Object.keys(JSON.parse(insignia.versiones ?? '{}')).length : 0;
  const testimonios = datos.dictados.filter((d) => d.testimonio.trim()).length;
  const grabaciones = datos.dictados.filter((d) => d.grabacion).length;
  const pasos = [
    { hecho: !!insignia?.estructura, texto: 'Charla insignia con estructura' },
    { hecho: versiones >= 2, texto: 'Versiones de 15 y 45 minutos (además de la principal)' },
    { hecho: datos.ensayos.length >= 3, texto: 'Al menos 3 ensayos medidos' },
    { hecho: datos.dictados.length >= 1, texto: 'Primer escenario (universidad o gremio)' },
    { hecho: testimonios >= 3, texto: `3 testimonios (${testimonios}/3) para tu ficha de speaker` },
    { hecho: !!datos.ficha, texto: 'Ficha de speaker lista para enviar' },
    { hecho: grabaciones >= 3, texto: `3 grabaciones (${grabaciones}/3): base de tu video de speaker, que llega después` },
  ];
  const n = pasos.filter((p) => p.hecho).length;
  return (
    <Seccion titulo={`Escalera de speaker · ${n} de ${pasos.length}`}>
      <ol className={`${tarjeta} space-y-1.5 text-[15px]`}>
        {pasos.map((p, i) => (
          <li key={i} className={p.hecho ? 'text-ink' : 'text-muted'}>
            <span className={p.hecho ? 'text-emerald-300' : ''}>{p.hecho ? '✓' : `${i + 1}.`}</span> {p.texto}
          </li>
        ))}
      </ol>
    </Seccion>
  );
}

export function VersionesCharla({ charla, hacer, ocupado }: { charla: Charla; hacer: Hacer; ocupado: boolean }) {
  const versiones = JSON.parse(charla.versiones ?? '{}') as Record<string, string>;
  const [ver, setVer] = useState<string | null>(null);
  const opciones = [15, 30, 45].filter((m) => m !== charla.duracion);
  return (
    <div className="mt-4 border-t border-white/10 pt-3">
      <h4 className="text-[15px] font-semibold">Versiones</h4>
      <p className="mt-1 text-[14px] text-muted">Los organizadores piden duraciones distintas: ten lista la misma charla en otros formatos.</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {opciones.map((m) => (
          <span key={m} className="flex gap-1.5">
            {versiones[String(m)] ? (
              <button type="button" className={boton} onClick={() => setVer(ver === String(m) ? null : String(m))}>
                {m} min ✓
              </button>
            ) : (
              <button
                type="button"
                className={boton}
                disabled={ocupado || !charla.estructura}
                onClick={() => hacer(() => api.post(`/api/private/expo/charla/${charla.id}/estructura`, { duracion: m }), `Versión de ${m} minutos lista.`)}
              >
                Crear versión de {m} min
              </button>
            )}
          </span>
        ))}
      </div>
      {!charla.estructura && <p className="mt-1 text-[13px] text-muted">Primero arma la estructura principal.</p>}
      {ver && versiones[ver] && <pre className="mt-2 whitespace-pre-wrap rounded-xl border border-white/10 bg-bg p-3 font-sans text-[14px] leading-relaxed">{versiones[ver]}</pre>}
    </div>
  );
}

export function DictadosCharla({ charla, datos, hacer, ocupado }: { charla: Charla } & Props) {
  const [f, setF] = useState({ lugar: '', fecha: datos.hoy, asistentes: '', testimonio: '', testimonio_autor: '', grabacion: '', nota: '' });
  const [abierto, setAbierto] = useState(false);
  const dictados = datos.dictados.filter((d) => d.charla_id === charla.id);
  return (
    <div className="mt-4 border-t border-white/10 pt-3">
      <div className="flex items-center justify-between">
        <h4 className="text-[15px] font-semibold">Dónde la diste ({dictados.length})</h4>
        <button type="button" className={enlace} onClick={() => setAbierto((v) => !v)}>
          {abierto ? 'Cerrar' : '+ La di'}
        </button>
      </div>
      {abierto && (
        <form
          className="mt-2 grid grid-cols-2 gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await hacer(
              () => api.post('/api/private/expo/dictado', { ...f, charla_id: charla.id, asistentes: f.asistentes ? Number(f.asistentes) : null, grabacion: f.grabacion || null }),
              'Anotado. Pide siempre un testimonio y la grabación.',
            );
            if (ok) {
              setF({ lugar: '', fecha: datos.hoy, asistentes: '', testimonio: '', testimonio_autor: '', grabacion: '', nota: '' });
              setAbierto(false);
            }
          }}
        >
          <input className={`${campo} col-span-2 mt-0`} aria-label="Dónde" placeholder="Dónde (organización o evento)" value={f.lugar} onChange={(e) => setF({ ...f, lugar: e.target.value })} />
          <input type="date" className={`${campo} mt-0`} aria-label="Fecha" value={f.fecha} onChange={(e) => setF({ ...f, fecha: e.target.value })} />
          <input className={`${campo} mt-0`} inputMode="numeric" aria-label="Asistentes" placeholder="Asistentes" value={f.asistentes} onChange={(e) => setF({ ...f, asistentes: e.target.value.replace(/\D/g, '') })} />
          <textarea className={`${campo} col-span-2 mt-0 min-h-16`} aria-label="Testimonio" placeholder="Testimonio textual de alguien del público" value={f.testimonio} onChange={(e) => setF({ ...f, testimonio: e.target.value })} />
          <input className={`${campo} mt-0`} aria-label="Autor del testimonio" placeholder="Autor y cargo" value={f.testimonio_autor} onChange={(e) => setF({ ...f, testimonio_autor: e.target.value })} />
          <input className={`${campo} mt-0`} aria-label="Grabación" placeholder="https:// grabación" value={f.grabacion} onChange={(e) => setF({ ...f, grabacion: e.target.value })} />
          <textarea className={`${campo} col-span-2 mt-0 min-h-16`} aria-label="Notas" placeholder="Qué funcionó, qué preguntaron, qué cambiarías" value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} />
          <button type="submit" className={`${botonFuerte} col-span-2`} disabled={ocupado || !f.lugar.trim()}>
            Guardar
          </button>
        </form>
      )}
      <ul className="mt-2 space-y-2 text-[14px]">
        {dictados.map((d) => (
          <li key={d.id} className="rounded-xl border border-white/10 p-3">
            <p className="font-semibold">
              {d.lugar} · {fechaCorta(d.fecha)}
              {d.asistentes ? ` · ${nf.format(d.asistentes)} personas` : ''}
            </p>
            {d.testimonio && (
              <p className="mt-1 text-muted">
                «{d.testimonio}» {d.testimonio_autor && `· ${d.testimonio_autor}`}
              </p>
            )}
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" className={boton} disabled={ocupado} onClick={() => hacer(() => api.post(`/api/private/expo/dictado/${d.id}/piezas`), 'Tres piezas creadas en tu calendario a partir de esta charla.')}>
                Convertir en 3 posts
              </button>
              {d.grabacion && (
                <a className={`${boton} inline-flex items-center`} href={d.grabacion} target="_blank" rel="noreferrer">
                  Grabación
                </a>
              )}
              <button type="button" className="text-[13px] text-muted underline" onClick={() => hacer(() => api.del(`/api/private/expo/dictado/${d.id}`))}>
                Quitar
              </button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Ficha({ datos, hacer, ocupado }: Props) {
  const [texto, setTexto] = useState(datos.ficha);
  useEffect(() => setTexto(datos.ficha), [datos.ficha]);
  return (
    <Seccion titulo="Ficha de speaker">
      <Ayuda>La hoja que envías a organizadores: tus charlas, dónde hablaste y qué dijeron de ti. Solo con datos que registraste.</Ayuda>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={boton} disabled={ocupado || datos.charlas.length === 0} onClick={() => hacer(() => api.post('/api/private/expo/ficha'), 'Ficha lista: revísala.')}>
          {datos.ficha ? 'Rehacer ficha' : 'Armar ficha con JARVIS'}
        </button>
        {texto !== datos.ficha && (
          <button type="button" className={botonFuerte} disabled={ocupado} onClick={() => hacer(() => api.request('/api/private/expo/ficha', 'PUT', { texto }), 'Ficha guardada.')}>
            Guardar
          </button>
        )}
        {texto && <Copiar texto={texto} />}
      </div>
      {texto && <textarea className={`${campo} mt-2 min-h-64 text-[15px] leading-relaxed`} aria-label="Ficha de speaker" value={texto} onChange={(e) => setTexto(e.target.value)} />}
    </Seccion>
  );
}

export function Convocatorias({ datos, hacer, ocupado }: Props) {
  const [f, setF] = useState({ nombre: '', organizador: '', fecha_limite: '', enlace: '' });
  return (
    <Seccion titulo="Convocatorias para hablar">
      <Ayuda>Congresos, foros y TEDx con fecha límite para postular. Te aviso 7 días y 1 día antes del cierre.</Ayuda>
      <form
        className={`${tarjeta} mb-2.5 grid grid-cols-2 gap-2`}
        onSubmit={async (e) => {
          e.preventDefault();
          if (await hacer(() => api.post('/api/private/expo/convocatoria', { ...f, fecha_limite: f.fecha_limite || null, enlace: f.enlace || null }), 'Convocatoria agregada.'))
            setF({ nombre: '', organizador: '', fecha_limite: '', enlace: '' });
        }}
      >
        <input className={`${campo} col-span-2 mt-0`} aria-label="Evento" placeholder="Evento o convocatoria" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
        <input className={`${campo} mt-0`} aria-label="Organizador" placeholder="Organizador" value={f.organizador} onChange={(e) => setF({ ...f, organizador: e.target.value })} />
        <input type="date" className={`${campo} mt-0`} aria-label="Fecha límite" value={f.fecha_limite} onChange={(e) => setF({ ...f, fecha_limite: e.target.value })} />
        <input className={`${campo} col-span-2 mt-0`} aria-label="Enlace" placeholder="https:// bases o formulario" value={f.enlace} onChange={(e) => setF({ ...f, enlace: e.target.value })} />
        <button type="submit" className={`${boton} col-span-2`} disabled={ocupado || !f.nombre.trim()}>
          Agregar convocatoria
        </button>
      </form>
      <div className="space-y-2">
        {datos.convocatorias.map((c) => (
          <TarjetaConvocatoria key={c.id} c={c} hoy={datos.hoy} hacer={hacer} ocupado={ocupado} />
        ))}
      </div>
    </Seccion>
  );
}

function TarjetaConvocatoria({ c, hoy, hacer, ocupado }: { c: Convocatoria; hoy: string; hacer: Hacer; ocupado: boolean }) {
  const url = `/api/private/expo/convocatoria/${c.id}`;
  const dias = c.fecha_limite ? Math.round((Date.parse(c.fecha_limite) - Date.parse(hoy)) / 864e5) : null;
  return (
    <article className={tarjeta}>
      <p className="text-[16px] font-semibold">{c.nombre}</p>
      <p className={`text-[13px] ${c.estado === 'abierta' && dias != null && dias <= 7 && dias >= 0 ? 'text-amber-300' : 'text-muted'}`}>
        {c.organizador ? `${c.organizador} · ` : ''}
        {c.fecha_limite ? `cierra el ${fechaCorta(c.fecha_limite)}${dias != null && dias >= 0 && c.estado === 'abierta' ? ` (en ${dias} d)` : ''}` : 'sin fecha límite'}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <select className={`${campo} mt-0 w-auto`} aria-label="Estado" value={c.estado} disabled={ocupado} onChange={(e) => hacer(() => api.request(url, 'PATCH', { estado: e.target.value as EstadoConvocatoria }), 'Estado actualizado.')}>
          {(Object.keys(ESTADOS_CONVOCATORIA) as EstadoConvocatoria[]).map((k) => (
            <option key={k} value={k}>
              {ESTADOS_CONVOCATORIA[k]}
            </option>
          ))}
        </select>
        {c.enlace && (
          <a className={`${boton} inline-flex items-center`} href={c.enlace} target="_blank" rel="noreferrer">
            Bases
          </a>
        )}
        <button type="button" className="text-[13px] text-muted underline" onClick={() => hacer(() => api.del(url), 'Convocatoria quitada.')}>
          Quitar
        </button>
      </div>
    </article>
  );
}

// ── Índice de Adopción de IA Empresarial ─────────────────────────────────────────────────────────────────────────
export function IndiceVista({ datos, hacer, ocupado }: Props) {
  const e = datos.encuestas[0];
  if (!e)
    return (
      <Seccion titulo="Índice de Adopción de IA Empresarial">
        <div className={tarjeta}>
          <p className="text-[15px]">
            Tu investigación propia: una encuesta anual a gerentes de tu red sobre cómo usan la IA en sus empresas. Es lo que más diferencia a un referente, porque los datos son tuyos y nadie más los tiene.
          </p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[14px] text-muted">
            <li>Tocas «Empezar»: JARVIS propone el cuestionario al instante y tú lo revisas.</li>
            <li>Tocas «Publicar»: te doy un enlace para enviar por WhatsApp o LinkedIn.</li>
            <li>Las respuestas llegan solas y el índice se calcula en vivo; te aviso cada 10 respuestas.</li>
          </ol>
          <button type="button" className={`${botonFuerte} mt-3`} disabled={ocupado} onClick={() => hacer(() => api.post('/api/private/expo/encuesta', {}), 'Cuestionario listo: revísalo y publícalo.')}>
            {ocupado ? 'JARVIS está armando el cuestionario…' : 'Empezar el índice'}
          </button>
        </div>
      </Seccion>
    );
  return <Encuestas e={e} hacer={hacer} ocupado={ocupado} />;
}

function Encuestas({ e, hacer, ocupado }: { e: Encuesta; hacer: Hacer; ocupado: boolean }) {
  const url = `/api/private/expo/encuesta/${e.id}`;
  const [preguntas, setPreguntas] = useState<Pregunta[]>(e.preguntas);
  const invitacion = `Estoy preparando el ${e.nombre}, un estudio sobre cómo las empresas en el Perú están adoptando la inteligencia artificial. Tu respuesta me ayudaría mucho: es anónima y toma menos de 6 minutos. ${e.enlace}`;
  const [archivo, setArchivo] = useState<{ encabezados: string[]; filas: string[][] } | null>(null);
  useEffect(() => setPreguntas(e.preguntas), [e.preguntas]);
  const cambiadas = JSON.stringify(preguntas) !== JSON.stringify(e.preguntas);
  const r = e.resultados;
  return (
    <>
      <Seccion titulo={e.nombre}>
        <div className={`${tarjeta} flex flex-wrap items-center gap-2`}>
          <label className="text-[14px]">
            Etapa{' '}
            <select className={`${campo} mt-0 inline-block w-auto`} value={e.estado} onChange={(ev) => hacer(() => api.request(url, 'PATCH', { estado: ev.target.value as EstadoEncuesta }), 'Etapa actualizada.')}>
              {(Object.keys(ESTADOS_ENCUESTA) as EstadoEncuesta[]).map((k) => (
                <option key={k} value={k}>
                  {ESTADOS_ENCUESTA[k]}
                </option>
              ))}
            </select>
          </label>
          <span className="text-[14px] text-muted">
            {e.preguntas.length} preguntas · {r.respuestas} respuestas
          </span>
        </div>
      </Seccion>
      <Seccion
        titulo="1. Cuestionario"
        extra={
          <button type="button" className={enlace} disabled={ocupado} onClick={() => hacer(() => api.post(`${url}/proponer`), 'Cuestionario propuesto: revísalo y ajústalo.')}>
            {e.preguntas.length ? 'Rehacer con JARVIS' : 'Proponer con JARVIS'}
          </button>
        }
      >
        <Ayuda>Afirmaciones de escala 1 a 5 (miden el índice), preguntas de perfil (opción) y alguna abierta. Ajusta lo que quieras antes de publicar: con respuestas ya no se puede cambiar.</Ayuda>
        <div className="space-y-2">
          {preguntas.map((p, i) => (
            <div key={i} className={tarjeta}>
              <div className="flex items-start gap-2">
                <span className="mt-2 text-[13px] text-muted">{i + 1}.</span>
                <textarea className={`${campo} mt-0 min-h-12`} aria-label={`Pregunta ${i + 1}`} value={p.texto} onChange={(ev) => setPreguntas(preguntas.map((x, j) => (j === i ? { ...x, texto: ev.target.value } : x)))} />
              </div>
              <div className="mt-2 grid grid-cols-[7rem_1fr_auto] gap-2">
                <select className={`${campo} mt-0`} aria-label="Tipo" value={p.tipo} onChange={(ev) => setPreguntas(preguntas.map((x, j) => (j === i ? { ...x, tipo: ev.target.value as TipoPregunta } : x)))}>
                  <option value="escala">Escala 1–5</option>
                  <option value="opcion">Opción</option>
                  <option value="texto">Abierta</option>
                </select>
                <input className={`${campo} mt-0`} aria-label="Dimensión" value={p.dimension} onChange={(ev) => setPreguntas(preguntas.map((x, j) => (j === i ? { ...x, dimension: ev.target.value } : x)))} />
                <button type="button" className="text-[13px] text-muted underline" onClick={() => setPreguntas(preguntas.filter((_, j) => j !== i))}>
                  Quitar
                </button>
              </div>
              {p.tipo === 'opcion' && (
                <input
                  className={`${campo} mt-2`}
                  aria-label="Opciones separadas por /"
                  value={p.opciones.join(' / ')}
                  onChange={(ev) => setPreguntas(preguntas.map((x, j) => (j === i ? { ...x, opciones: ev.target.value.split('/').map((o) => o.trim()) } : x)))}
                />
              )}
            </div>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={boton} onClick={() => setPreguntas([...preguntas, { texto: '', tipo: 'escala', dimension: 'General', opciones: [] }])}>
            + Pregunta
          </button>
          {cambiadas && (
            <button
              type="button"
              className={botonFuerte}
              disabled={ocupado}
              onClick={() => hacer(() => api.request(url, 'PATCH', { preguntas: preguntas.map((p) => ({ ...p, opciones: p.opciones.filter(Boolean) })).filter((p) => p.texto.trim()) }), 'Cuestionario guardado.')}
            >
              Guardar cuestionario
            </button>
          )}
        </div>
      </Seccion>
      <Seccion titulo="2. Publicar y compartir">
        {e.estado === 'diseno' ? (
          <div className={tarjeta}>
            <p className="text-[15px]">Cuando el cuestionario te guste, publícalo: tendrás un enlace que cualquiera puede responder desde el celular, sin cuentas ni formularios externos. Es anónima.</p>
            <button
              type="button"
              className={`${botonFuerte} mt-3`}
              disabled={ocupado || e.preguntas.length === 0 || cambiadas}
              onClick={() => hacer(() => api.request(url, 'PATCH', { estado: 'recoleccion' }), 'Encuesta publicada: comparte el enlace.')}
            >
              Publicar encuesta
            </button>
            {cambiadas && <p className="mt-1 text-[13px] text-muted">Guarda primero los cambios del cuestionario.</p>}
          </div>
        ) : (
          <div className={tarjeta}>
            {e.estado === 'recoleccion' ? (
              <>
                <p className="text-[15px] font-semibold text-emerald-300">Recibiendo respuestas</p>
                <p className="mt-1 break-all text-[14px] text-muted">{e.enlace}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Copiar texto={invitacion} etiqueta="Copiar invitación" />
                  <a className={`${boton} inline-flex items-center`} href={`https://wa.me/?text=${encodeURIComponent(invitacion)}`} target="_blank" rel="noreferrer">
                    WhatsApp
                  </a>
                  <a className={`${boton} inline-flex items-center`} href={`https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(invitacion)}`} target="_blank" rel="noreferrer">
                    LinkedIn
                  </a>
                  <a className={`${boton} inline-flex items-center`} href={e.enlace} target="_blank" rel="noreferrer">
                    Ver encuesta
                  </a>
                </div>
                <button type="button" className="mt-3 text-[13px] text-muted underline" onClick={() => hacer(() => api.request(url, 'PATCH', { estado: 'analisis' }), 'Recepción cerrada.')}>
                  Cerrar la recepción de respuestas
                </button>
              </>
            ) : (
              <>
                <p className="text-[15px]">La recepción está cerrada.</p>
                <button type="button" className={`${boton} mt-2`} disabled={ocupado} onClick={() => hacer(() => api.request(url, 'PATCH', { estado: 'recoleccion' }), 'Recepción reabierta.')}>
                  Reabrir
                </button>
              </>
            )}
          </div>
        )}
      </Seccion>
      <Seccion titulo={`3. Respuestas (${r.respuestas})`}>
        <Ayuda>Llegan solas desde el enlace. Meta: 30 para resultados preliminares, 100 o más para publicar con confianza.</Ayuda>
        <div className="h-2 overflow-hidden rounded-full bg-white/10">
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, r.respuestas)}%` }} />
        </div>
        <details className="mt-3">
          <summary className="cursor-pointer text-[14px] text-muted">¿Tienes respuestas de otro formulario (CSV)?</summary>
          <input
            type="file"
            accept=".csv,text/csv"
            className="mt-2 block text-[14px]"
            onChange={async (ev) => {
              const f = ev.target.files?.[0];
              if (!f) return;
              const filas = leerCsv(await f.text());
              setArchivo(filas.length > 1 ? { encabezados: filas[0], filas: filas.slice(1) } : null);
            }}
          />
          {archivo && (
            <div className={`${tarjeta} mt-2`}>
              <p className="text-[15px]">
                {archivo.filas.length} respuestas y {archivo.encabezados.length} columnas.
              </p>
              <button
                type="button"
                className={`${botonFuerte} mt-2`}
                disabled={ocupado}
                onClick={async () => {
                  if (await hacer(() => api.post(`${url}/respuestas`, { ...archivo, reemplazar: false }), 'Respuestas agregadas.')) setArchivo(null);
                }}
              >
                Agregar a las actuales
              </button>
            </div>
          )}
        </details>
      </Seccion>
      {r.respuestas > 0 && (
        <Seccion titulo="4. Resultados">
          <div className={tarjeta}>
            <p className="text-[13px] text-muted">Índice general ({r.respuestas} respuestas)</p>
            <p className="font-display text-[40px] font-semibold leading-none">
              {r.indice ?? '—'}
              <span className="text-[18px] text-muted"> / 100</span>
            </p>
            {r.respuestas < 30 && <p className="mt-2 text-[13px] text-amber-300">Con menos de 30 respuestas, preséntalo como resultado preliminar, no como representativo.</p>}
          </div>
          {r.dimensiones.length > 0 && (
            <ul className={`${tarjeta} mt-2.5 space-y-2`}>
              {r.dimensiones.map((d) => (
                <li key={d.dimension}>
                  <div className="flex justify-between text-[15px]">
                    <span>{d.dimension}</span>
                    <span className="font-semibold">{d.puntaje}</span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${d.puntaje}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2.5 space-y-2">
            {r.preguntas.map((p, i) => (
              <article key={i} className={`${tarjeta} text-[14px]`}>
                <p className="font-semibold">
                  {i + 1}. {p.texto}
                </p>
                <p className="text-muted">{p.n} respuestas</p>
                {p.tipo === 'escala' && p.promedio != null && (
                  <p className="mt-1">
                    Promedio {p.promedio} de 5 · {p.distribucion?.map((n, k) => `${k + 1}: ${n}`).join(' · ')}
                  </p>
                )}
                {p.tipo === 'opcion' && (
                  <ul className="mt-1">
                    {p.conteo?.map(([op, n]) => (
                      <li key={op}>
                        {op}: {n} ({Math.round((n / Math.max(1, p.n)) * 100)} %)
                      </li>
                    ))}
                  </ul>
                )}
                {p.tipo === 'texto' && (
                  <ul className="mt-1 space-y-1 text-muted">
                    {p.muestras?.map((m, k) => (
                      <li key={k}>«{m}»</li>
                    ))}
                  </ul>
                )}
              </article>
            ))}
          </div>
          <button type="button" className="mt-2 text-[13px] text-muted underline" onClick={() => hacer(() => api.del(`${url}/respuestas`), 'Respuestas borradas.')}>
            Borrar todas las respuestas
          </button>
        </Seccion>
      )}
    </>
  );
}

// ── Perfil y ajustes ─────────────────────────────────────────────────────────────────────────────────────────────
export function PerfilVista({ datos, hacer, ocupado }: Props) {
  const [datosP, setDatosP] = useState(datos.perfil.datos);
  const [titular, setTitular] = useState(datos.perfil.titular);
  const [news, setNews] = useState(datos.newsletter);
  const [serie, setSerie] = useState(datos.serie);
  const [autor, setAutor] = useState(datos.indice_autor);
  const [meta, setMeta] = useState(String(datos.meta_comentarios));
  const cambiado = datosP !== datos.perfil.datos || titular !== datos.perfil.titular;
  const p = datos.perfil.propuesta;
  return (
    <>
      <Seccion titulo="Tu perfil de LinkedIn">
        <Ayuda>Tu perfil debe decir lo mismo que tus pilares: LinkedIn usa tu perfil y tus temas para decidir a quién mostrar lo que publicas.</Ayuda>
        <div className={tarjeta}>
          <label className="block text-[15px]">
            Titular actual
            <input className={campo} value={titular} onChange={(e) => setTitular(e.target.value)} />
          </label>
          <label className="mt-3 block text-[15px]">
            Tus datos reales (cargos, logros, lo que haces; JARVIS no inventa nada fuera de esto)
            <textarea className={`${campo} min-h-32`} value={datosP} onChange={(e) => setDatosP(e.target.value)} />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            {cambiado && (
              <button type="button" className={botonFuerte} disabled={ocupado} onClick={() => hacer(() => api.request('/api/private/expo/perfil', 'PUT', { datos: datosP, titular }), 'Guardado.')}>
                Guardar
              </button>
            )}
            <button
              type="button"
              className={boton}
              disabled={ocupado || !datosP.trim()}
              onClick={async () => {
                if (cambiado) await api.request('/api/private/expo/perfil', 'PUT', { datos: datosP, titular }).catch(() => undefined);
                await hacer(() => api.post('/api/private/expo/perfil/proponer'), 'Propuesta lista: elige y ajusta.');
              }}
            >
              {p ? 'Rehacer propuesta' : 'Proponer mejoras con JARVIS'}
            </button>
          </div>
        </div>
        {p && (
          <div className="mt-2.5 space-y-2.5">
            {p.titulares.map((x, i) => (
              <article key={i} className={tarjeta}>
                <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Titular {i + 1}</p>
                <p className="mt-1 text-[15px]">{x}</p>
                <div className="mt-2">
                  <Copiar texto={x} />
                </div>
              </article>
            ))}
            <article className={tarjeta}>
              <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Acerca de</p>
              <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed">{p.acerca}</p>
              <div className="mt-2">
                <Copiar texto={p.acerca} />
              </div>
            </article>
            <article className={tarjeta}>
              <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">Para Destacados</p>
              <ul className="mt-1 space-y-1 text-[15px]">
                {p.destacados.map((d, i) => (
                  <li key={i}>• {d}</li>
                ))}
              </ul>
            </article>
          </div>
        )}
      </Seccion>
      <Seccion titulo="Bot de EXPO">
        {datos.bot ? (
          <p className={`${tarjeta} text-[15px]`}>
            <span className="font-semibold text-emerald-300">Conectado.</span> Te escribe los lunes y jueves con tu borrador, la hora dorada, tus resultados (respondes con 7 números), a quién comentar y las respuestas del Índice.
          </p>
        ) : (
          <div className={`${tarjeta} text-[15px]`}>
            <p>Mientras no lo conectes, los avisos de EXPO llegan por ntfy. Para tener tu bot propio (2 minutos, desde el iPhone):</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-[14px]">
              <li>En Telegram abre @BotFather, escribe /newbot y ponle un nombre (por ejemplo, «EXPO de STARK OS»).</li>
              <li>Copia el token que te da (no me lo envíes a mí).</li>
              <li>En GitHub: stark-os → Settings → Environments → produccion → Add secret, con el nombre EXPO_TELEGRAM_TOKEN y el token como valor.</li>
              <li>Avísame: despliego y el bot queda conectado solo. Luego escríbele /start.</li>
            </ol>
          </div>
        )}
      </Seccion>
      <Seccion titulo="Ajustes">
        <div className={`${tarjeta} space-y-3`}>
          <label className="block text-[15px]">
            Nombre de tu serie de los lunes
            <span className="mt-1 flex gap-2">
              <input className={`${campo} mt-0`} value={serie} onChange={(e) => setSerie(e.target.value)} placeholder="La señal de la semana" />
              {serie !== datos.serie && (
                <button type="button" className={botonFuerte} disabled={ocupado} onClick={() => hacer(() => api.request('/api/private/expo/ajuste/serie', 'PUT', { valor: serie }), 'Nombre guardado.')}>
                  Guardar
                </button>
              )}
            </span>
          </label>
          <label className="block text-[15px]">
            Firma del Índice (se muestra en la encuesta)
            <span className="mt-1 flex gap-2">
              <input className={`${campo} mt-0`} value={autor} onChange={(e) => setAutor(e.target.value)} placeholder="Un estudio de…" />
              {autor !== datos.indice_autor && (
                <button type="button" className={botonFuerte} disabled={ocupado} onClick={() => hacer(() => api.request('/api/private/expo/ajuste/indice-autor', 'PUT', { valor: autor }), 'Firma guardada.')}>
                  Guardar
                </button>
              )}
            </span>
          </label>
          <label className="block text-[15px]">
            Nombre de tu newsletter de LinkedIn
            <span className="mt-1 flex gap-2">
              <input className={`${campo} mt-0`} value={news} onChange={(e) => setNews(e.target.value)} placeholder="Ej. el nombre de tu charla insignia" />
              {news !== datos.newsletter && (
                <button type="button" className={botonFuerte} disabled={ocupado} onClick={() => hacer(() => api.request('/api/private/expo/ajuste/newsletter', 'PUT', { valor: news }), 'Nombre guardado.')}>
                  Guardar
                </button>
              )}
            </span>
          </label>
          <label className="block text-[15px]">
            Comentarios por semana (meta)
            <span className="mt-1 flex gap-2">
              <input className={`${campo} mt-0`} inputMode="numeric" value={meta} onChange={(e) => setMeta(e.target.value.replace(/\D/g, ''))} />
              {meta !== String(datos.meta_comentarios) && (
                <button type="button" className={botonFuerte} disabled={ocupado || !meta} onClick={() => hacer(() => api.request('/api/private/expo/ajuste/meta-comentarios', 'PUT', { valor: Number(meta) }), 'Meta guardada.')}>
                  Guardar
                </button>
              )}
            </span>
          </label>
        </div>
      </Seccion>
    </>
  );
}

// ── Resultados de negocio ────────────────────────────────────────────────────────────────────────────────────────
export function Oportunidades({ datos, hacer, ocupado }: Props) {
  const [f, setF] = useState({ tipo: 'conversacion' as TipoOportunidad, descripcion: '', pieza_id: '' });
  const publicadas = datos.piezas.filter((p) => p.estado === 'publicado').reverse();
  const r = datos.resultados;
  return (
    <>
      {r.por_pilar.length > 0 && (
        <Seccion titulo="Por pilar">
          <ul className={`${tarjeta} divide-y divide-white/5 text-[15px]`}>
            {r.por_pilar.map((x) => (
              <li key={x.pilar} className="flex justify-between gap-2 py-2">
                <span>
                  {x.nombre} <span className="text-muted">({x.publicaciones})</span>
                </span>
                <span className="text-right">
                  {x.impresiones_promedio != null ? `${nf.format(x.impresiones_promedio)} imp.` : ''}
                  {x.interaccion_promedio != null ? ` · ${x.interaccion_promedio} %` : ''}
                </span>
              </li>
            ))}
          </ul>
        </Seccion>
      )}
      <Seccion titulo={`Resultados de negocio (${datos.oportunidades.length})`}>
        <Ayuda>Lo que de verdad importa: conversaciones, invitaciones a hablar y oportunidades para CAENE que nacieron de lo que publicas. Mucho de lo que se comparte va por chat o correo y LinkedIn no lo cuenta.</Ayuda>
        <form
          className={`${tarjeta} mb-2.5 grid grid-cols-2 gap-2`}
          onSubmit={async (e) => {
            e.preventDefault();
            if (await hacer(() => api.post('/api/private/expo/oportunidad', { ...f, pieza_id: f.pieza_id ? Number(f.pieza_id) : null }), 'Anotado.')) setF({ ...f, descripcion: '', pieza_id: '' });
          }}
        >
          <select className={`${campo} mt-0`} aria-label="Tipo" value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value as TipoOportunidad })}>
            {(Object.keys(TIPOS_OPORTUNIDAD) as TipoOportunidad[]).map((k) => (
              <option key={k} value={k}>
                {TIPOS_OPORTUNIDAD[k]}
              </option>
            ))}
          </select>
          <select className={`${campo} mt-0`} aria-label="Nació de" value={f.pieza_id} onChange={(e) => setF({ ...f, pieza_id: e.target.value })}>
            <option value="">Nació de… (opcional)</option>
            {publicadas.slice(0, 30).map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.titulo.slice(0, 50)}
              </option>
            ))}
          </select>
          <input className={`${campo} col-span-2 mt-0`} aria-label="Descripción" placeholder="Qué pasó (quién te escribió, qué te propusieron)" value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} />
          <button type="submit" className={`${boton} col-span-2`} disabled={ocupado || !f.descripcion.trim()}>
            Anotar
          </button>
        </form>
        <ul className="space-y-2 text-[15px]">
          {datos.oportunidades.map((o) => (
            <li key={o.id} className={`${tarjeta} flex justify-between gap-2`}>
              <span>
                <span className="block text-[12px] font-semibold uppercase tracking-[0.12em] text-accent">
                  {TIPOS_OPORTUNIDAD[o.tipo]} · {fechaCorta(o.fecha)}
                </span>
                {o.descripcion}
                {o.pieza_id && <span className="block text-[13px] text-muted">De: {datos.piezas.find((p) => p.id === o.pieza_id)?.titulo ?? 'una publicación'}</span>}
              </span>
              <button type="button" className="self-start text-[13px] text-muted underline" onClick={() => hacer(() => api.del(`/api/private/expo/oportunidad/${o.id}`))}>
                Quitar
              </button>
            </li>
          ))}
        </ul>
      </Seccion>
    </>
  );
}
