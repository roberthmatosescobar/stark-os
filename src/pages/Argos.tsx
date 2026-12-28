// ARGOS 0.35.1 · CAENE → ARGOS. Memoria comercial, contractual y documental de CAENE (privado, solo tu passkey).
// Todo lo que se ve es facturación electrónica neta de notas de crédito: nunca se presenta como cobranza sin evidencia.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type SVGProps } from 'react';
import { api, ApiError } from '../lib/api';
import { Link, useRouter } from '../lib/router';
import { dinero, fechaCorta, importarPaquete, leerDocumentos, leerPaquete, type CobranzaArgos, type CobroFactura, type Contacto, type EstadoCobro, type FichaArgos, type OrgLista, type Paquete, type ResumenArgos, type SeguimientoArgos } from '../lib/argos';

type Vista = 'resumen' | 'cobranza' | 'organizaciones' | 'importar';
const VISTAS: { id: Vista; nombre: string }[] = [
  { id: 'resumen', nombre: 'Resumen' },
  { id: 'cobranza', nombre: 'Cobranza' },
  { id: 'organizaciones', nombre: 'Organizaciones' },
  { id: 'importar', nombre: 'Importar' },
];

const ic = (p: SVGProps<SVGSVGElement>) => ({
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
  'aria-hidden': true,
  ...p,
});
const IconoVer = (p: SVGProps<SVGSVGElement>) => (
  <svg {...ic(p)}>
    <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
    <circle cx="12" cy="12" r="3" />
  </svg>
);
const IconoBajar = (p: SVGProps<SVGSVGElement>) => (
  <svg {...ic(p)}>
    <path d="M12 3v12M7 10l5 5 5-5M5 21h14" />
  </svg>
);
const IconoVolver = (p: SVGProps<SVGSVGElement>) => (
  <svg {...ic(p)}>
    <path d="m15 18-6-6 6-6" />
  </svg>
);

const tarjeta = 'rounded-2xl border border-white/10 bg-surface p-4';
const chip = (activo: boolean) =>
  `min-h-11 shrink-0 rounded-full border px-4 text-[14px] font-medium ${activo ? 'border-accent bg-accent text-bg' : 'border-white/15 text-muted'}`;

const ETIQUETA_DOC: Record<string, string> = {
  firmado: 'Firmado',
  propuesto: 'Propuesta',
  negociado: 'En negociación',
  observado: 'Observado',
  pendiente: 'Pendiente de ubicar',
  citado: 'Citado en factura',
};
const TIPO_DOC: Record<string, string> = {
  contrato: 'Contrato',
  propuesta: 'Propuesta',
  adenda: 'Adenda',
  convenio: 'Convenio',
  oc: 'Orden de compra',
  os: 'Orden de servicio',
  hes: 'HES',
  acta: 'Acta de conformidad',
  cotizacion: 'Cotización',
  comunicacion: 'Comunicación',
  otro: 'Documento',
};
const ETIQUETA_OBL: Record<string, string> = { pendiente: 'Pendiente', cumplido: 'Cumplido', sin_verificar: 'Sin verificar', anulado: 'Anulado' };
const EMISOR_CORTO: Record<string, string> = { HIST: 'Centro de Altos Estudios (histórica)', CC: 'Corporación CAENE', CEE: 'CAENE Educación Ejecutiva' };

function Estado({ children, fuerte = false }: { children: ReactNode; fuerte?: boolean }) {
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[12px] font-medium ${fuerte ? 'border-accent text-accent' : 'border-white/15 text-muted'}`}>{children}</span>
  );
}

function Marco({ children, volver }: { children: ReactNode; volver?: { a: string; texto: string } }) {
  return (
    <>
      <header className="pb-2 pt-6">
        <Link to={volver?.a ?? '/caene'} className="inline-flex min-h-11 items-center gap-1 text-[14px] text-muted">
          <IconoVolver /> {volver?.texto ?? 'CAENE'}
        </Link>
        <h1 className="font-display text-[32px] font-bold leading-tight">ARGOS</h1>
        <p className="mt-1 text-muted">Memoria comercial, contractual y documental de CAENE.</p>
      </header>
      {children}
    </>
  );
}

/** Lo último que se leyó de cada ruta en esta sesión: al volver a una pantalla se muestra al instante y se refresca detrás. */
const memo = new Map<string, unknown>();
const leer = <T,>(ruta: string) =>
  api.get<T>(ruta).then((d) => {
    memo.set(ruta, d);
    return d;
  });
const guardado = <T,>(ruta: string) => memo.get(ruta) as T | undefined;

function BotonesArchivo({ sha, nombre }: { sha: string; nombre: string }) {
  return (
    <span className="flex gap-2">
      <a href={`/api/private/argos/archivo/${sha}`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/15 px-3 text-[13px]" aria-label={`Ver ${nombre}`}>
        <IconoVer /> Ver
      </a>
      <a href={`/api/private/argos/archivo/${sha}?descargar=1`} className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/15 px-3 text-[13px]" aria-label={`Descargar ${nombre}`}>
        <IconoBajar /> Descargar
      </a>
    </span>
  );
}

/** Barras por año con su tabla equivalente (accesible y para leer cifras exactas). */
function Barras({ datos, resaltar }: { datos: { etiqueta: string; valor: number; nota?: string }[]; resaltar?: string }) {
  const [tabla, setTabla] = useState(false);
  const max = Math.max(1, ...datos.map((d) => d.valor));
  const W = 340,
    H = 150,
    paso = W / Math.max(1, datos.length),
    ancho = Math.min(30, paso * 0.62);
  const corto = (v: number) => (v >= 1e6 ? `${(v / 1e6).toFixed(1)} M` : v >= 1e3 ? `${Math.round(v / 1e3)} mil` : String(Math.round(v)));
  return (
    <div>
      {tabla ? (
        <table className="w-full text-[14px]">
          <thead>
            <tr className="text-left text-muted">
              <th className="py-1 font-medium">Año</th>
              <th className="py-1 text-right font-medium">Sin IGV</th>
            </tr>
          </thead>
          <tbody>
            {datos.map((d) => (
              <tr key={d.etiqueta} className="border-t border-white/10">
                <td className="py-1.5">
                  {d.etiqueta}
                  {d.nota ? <span className="text-muted"> · {d.nota}</span> : null}
                </td>
                <td className="py-1.5 text-right tabular-nums">{dinero(d.valor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <svg viewBox={`0 0 ${W} ${H + 34}`} className="w-full" role="img" aria-label={datos.map((d) => `${d.etiqueta}: ${dinero(d.valor, 'PEN', false)}`).join('; ')}>
          {datos.map((d, i) => {
            const h = Math.max(2, (d.valor / max) * H);
            const x = i * paso + (paso - ancho) / 2;
            const fuerte = d.etiqueta === resaltar;
            return (
              <g key={d.etiqueta}>
                <rect x={x} y={H - h + 14} width={ancho} height={h} rx={4} fill="var(--color-accent)" opacity={fuerte ? 1 : 0.55} />
                <text x={x + ancho / 2} y={H - h + 9} textAnchor="middle" fontSize="10" fill="var(--color-muted)">
                  {corto(d.valor)}
                </text>
                <text x={x + ancho / 2} y={H + 30} textAnchor="middle" fontSize="11" fill="var(--color-ink)">
                  {d.etiqueta}
                </text>
              </g>
            );
          })}
        </svg>
      )}
      <button type="button" onClick={() => setTabla((t) => !t)} className="mt-1 min-h-11 text-[13px] text-accent">
        {tabla ? 'Ver gráfico' : 'Ver como tabla'}
      </button>
    </div>
  );
}


/** «Por hacer» para pagos y plazos; «Sin respuesta N días hábiles» para lo que una empresa espera de CAENE. */
const etiquetaPendiente = (c: { motivo?: string; dias_habiles: number }) =>
  c.motivo === 'accion' ? 'Por hacer (pago o plazo)' : `Sin respuesta ${c.dias_habiles} días hábiles`;
const NIVEL: Record<string, string> = { critico: 'Crítico', atrasado: 'Atrasado', hoy: 'Vence hoy', por_vencer: 'Por vencer' };
const LECTURA: Record<string, string> = { ok: 'al día', en_curso: 'leyendo ahora', sesion_vencida: 'sesión de SiteGround vencida', alerta_lectura: 'detenido por seguridad', error: 'con error' };

/** Quién está atrasado y en qué (compromisos escalonados y correos de empresas sin respuesta). */
/** Compromisos que Gemini leyó en los correos de empresas: no cuentan hasta que los confirmas. */
interface Propuesto {
  id: string;
  grupo: string;
  organizacion: string;
  parte: string;
  descripcion: string;
  fecha: string | null;
  evidencia: string | null;
  responsable: string | null;
  asunto: string | null;
  recibido: string | null;
}
function PorConfirmar({ alCambiar }: { alCambiar: () => void }) {
  const [lista, setLista] = useState<Propuesto[] | null>(() => guardado<{ propuestos: Propuesto[] }>('/api/private/argos/propuestos')?.propuestos ?? null);
  const [fechas, setFechas] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [orgs, setOrgs] = useState<Record<string, { grupo: string; nombre: string }>>({});
  const cargar = useCallback(() => {
    void leer<{ propuestos: Propuesto[] }>('/api/private/argos/propuestos')
      .then((r) => setLista(r.propuestos))
      .catch(() => setLista(null));
  }, []);
  useEffect(cargar, [cargar]);
  if (!lista?.length) return null;
  const decidir = async (p: Propuesto, accion: 'confirmar' | 'descartar') => {
    setMsg(null);
    try {
      await api.post('/api/private/argos/propuesto', {
        id: p.id,
        accion,
        ...(accion === 'confirmar' && p.id in fechas ? { fecha: fechas[p.id] || null } : {}),
        ...(accion === 'confirmar' && orgs[p.id] ? { grupo: orgs[p.id].grupo } : {}),
      });
      cargar();
      alCambiar();
    } catch (x) {
      setMsg(x instanceof ApiError ? x.message : 'No se pudo guardar.');
    }
  };
  return (
    <section className={tarjeta} aria-labelledby="t-porconf">
      <h2 id="t-porconf" className="font-semibold">
        Por confirmar ({lista.length})
      </h2>
      <p className="text-[13px] text-muted">Compromisos que Gemini leyó en correos de empresas. No cuentan ni se ven en la web hasta que los confirmas.</p>
      <ul className="mt-2 divide-y divide-white/10">
        {lista.map((p) => (
          <li key={p.id} className="py-2 text-[14px]">
            <p>
              {p.grupo.startsWith('dom:') ? (
                <span className="font-medium">{p.organizacion}</span>
              ) : (
                <Link to={`/argos?org=${p.grupo}`} className="font-medium">
                  {p.organizacion}
                </Link>
              )}
              : {p.descripcion}
            </p>
            <p className="text-[13px] text-muted">
              {p.parte === 'caene' ? `Le toca a CAENE${p.responsable ? ` (${p.responsable})` : ''}` : 'Le toca a la empresa'} · del correo «
              {p.asunto ?? 'sin asunto'}» del {fechaCorta(p.recibido?.slice(0, 10))}
            </p>
            {p.evidencia ? <p className="mt-1 text-[13px] italic text-muted">{p.evidencia}</p> : null}
            {p.grupo.startsWith('dom:') ? (
              <ElegirOrganizacion
                dominio={p.organizacion}
                elegida={orgs[p.id] ?? null}
                alElegir={(o) => setOrgs((x) => ({ ...x, [p.id]: o }))}
              />
            ) : null}
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <label className="text-[12px] text-muted">
                Plazo
                <input
                  type="date"
                  aria-label={`Plazo de ${p.descripcion}`}
                  className="mt-1 block min-h-11 rounded-lg border border-white/15 bg-black/20 px-3 text-[15px]"
                  value={p.id in fechas ? fechas[p.id] : (p.fecha ?? '')}
                  onChange={(x) => setFechas((f) => ({ ...f, [p.id]: x.target.value }))}
                />
              </label>
              <button
                type="button"
                disabled={p.grupo.startsWith('dom:') && !orgs[p.id]}
                onClick={() => void decidir(p, 'confirmar')}
                className="min-h-11 rounded-lg bg-accent px-4 font-medium text-bg disabled:opacity-40"
              >
                Confirmar
              </button>
              <button type="button" onClick={() => void decidir(p, 'descartar')} className="min-h-11 rounded-lg border border-white/15 px-4">
                Descartar
              </button>
            </div>
          </li>
        ))}
      </ul>
      {msg ? <p className="mt-1 text-[13px] text-red-300">{msg}</p> : null}
    </section>
  );
}

/** Un dominio que ARGOS aún no conoce: se busca la organización una vez y queda enlazado para los próximos correos. */
function ElegirOrganizacion({
  dominio,
  elegida,
  alElegir,
}: {
  dominio: string;
  elegida: { grupo: string; nombre: string } | null;
  alElegir: (o: { grupo: string; nombre: string }) => void;
}) {
  const [q, setQ] = useState('');
  const [res, setRes] = useState<{ grupo: string; nombre: string }[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) return setRes([]);
    const t = setTimeout(() => {
      void api
        .get<{ organizaciones: { grupo: string; nombre: string }[] }>(`/api/private/argos/organizaciones?q=${encodeURIComponent(q.trim())}`)
        .then((r) => setRes(r.organizaciones.slice(0, 5)))
        .catch(() => setRes([]));
    }, 300);
    return () => clearTimeout(t);
  }, [q]);
  if (elegida) return <p className="mt-1 text-[13px]">Organización: {elegida.nombre} (ARGOS enlazará {dominio} con ella)</p>;
  return (
    <div className="mt-2">
      <label className="block text-[12px] text-muted">
        {dominio} aún no está enlazado. ¿A qué organización de ARGOS pertenece?
        <input
          className="mt-1 block min-h-11 w-full rounded-lg border border-white/15 bg-black/20 px-3 text-[15px]"
          value={q}
          onChange={(x) => setQ(x.target.value)}
          placeholder="Escribe el nombre o el RUC"
        />
      </label>
      {res.length ? (
        <ul className="mt-1">
          {res.map((o) => (
            <li key={o.grupo}>
              <button type="button" onClick={() => alElegir(o)} className="flex min-h-11 w-full items-center text-left text-accent">
                {o.nombre}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function Seguimiento() {
  const [s, setS] = useState<SeguimientoArgos | null>(() => guardado<SeguimientoArgos>('/api/private/argos/seguimiento') ?? null);
  const cargar = useCallback(() => {
    void leer<SeguimientoArgos>('/api/private/argos/seguimiento')
      .then(setS)
      .catch(() => setS(null));
  }, []);
  useEffect(cargar, [cargar]);
  if (!s) return <PorConfirmar alCambiar={cargar} />;
  const nombres = [...new Set([...Object.keys(s.por_responsable), ...Object.keys(s.buzones ?? {})])].sort((a, b) => a.localeCompare(b, 'es'));
  return (
    <>
      <PorConfirmar alCambiar={cargar} />
      <section className={tarjeta} aria-labelledby="t-seg">
      <h2 id="t-seg" className="font-semibold">
        Seguimiento por responsable
      </h2>
      <p className="text-[13px] text-muted">
        Correo: {s.corrida ? `última lectura ${fechaCorta(s.corrida.inicio.slice(0, 10))}, ${LECTURA[s.corrida.estado] ?? s.corrida.estado}` : 'ARGOS Mail aún no ha leído los buzones'}.
      </p>
      {nombres.length ? (
        <div className="mt-2 divide-y divide-white/10">
          {nombres.map((n) => {
            const x = s.por_responsable[n] ?? { atrasados: 0, criticos: 0, por_vencer: 0, sin_respuesta: 0 };
            const b = s.buzones?.[n];
            const comp = s.compromisos.filter((c) => c.responsable === n);
            const resp = s.sin_respuesta.filter((c) => c.responsables.includes(n));
            return (
              <details key={n} className="py-1">
                <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2">
                  <span className="font-medium">{n}</span>
                  <span className="text-[13px] text-muted">
                    {[x.criticos ? `${x.criticos} críticos` : '', x.atrasados ? `${x.atrasados} atrasados` : '', x.por_vencer ? `${x.por_vencer} por vencer` : '', x.sin_respuesta ? `${x.sin_respuesta} sin respuesta` : '']
                      .filter(Boolean)
                      .join(' · ') || 'Al día'}
                  </span>
                </summary>
                {b ? (
                  <p className="text-[13px] text-muted">
                    Buzón leído: {b.recibidos_30d} recibidos y {b.enviados_30d} enviados en 30 días · último correo {fechaCorta(b.ultimo.slice(0, 10))}
                  </p>
                ) : null}
                <ul className="pb-2 text-[14px]">
                  {comp.map((c) => (
                    <li key={c.id} className="py-1">
                      <Link to={`/argos?org=${c.grupo}`} className="block">
                        {NIVEL[c.nivel] ?? c.nivel}: {c.descripcion} <span className="text-muted">— {c.nombre}, {fechaCorta(c.fecha)}</span>
                      </Link>
                    </li>
                  ))}
                  {resp.slice(0, 10).map((c) => (
                    <li key={c.hilo} className="py-1">
                      {c.grupo ? (
                        <Link to={`/argos?org=${c.grupo}`} className="block">
                          {etiquetaPendiente(c)}: «{c.asunto}» <span className="text-muted">— {c.nombre}</span>
                        </Link>
                      ) : (
                        <span className="block">
                          {etiquetaPendiente(c)}: «{c.asunto}» <span className="text-muted">— {c.nombre ?? c.de}</span>
                        </span>
                      )}
                      <MarcarAtendido p={c} alCambiar={cargar} />
                    </li>
                  ))}
                </ul>
              </details>
            );
          })}
        </div>
      ) : (
        <p className="mt-2 text-[14px]">Todo al día: sin compromisos por vencer ni correos de empresas sin respuesta.</p>
      )}
      {s.atendidos?.length ? (
        <details className="mt-2 border-t border-white/10 pt-1">
          <summary className="flex min-h-11 cursor-pointer items-center text-[14px] text-muted">Atendidos fuera del correo ({s.atendidos.length})</summary>
          <ul className="pb-2 text-[13px]">
            {s.atendidos.map((a) => (
              <li key={a.hilo} className="flex items-start justify-between gap-2 py-1">
                <span>
                  «{a.asunto ?? 'sin asunto'}»<span className="block text-muted">{a.nota} · {fechaCorta(a.creado.slice(0, 10))}</span>
                </span>
                <button
                  type="button"
                  className="min-h-11 shrink-0 px-2 text-accent"
                  aria-label={`Deshacer atendido: ${a.asunto ?? ''}`}
                  onClick={() => void api.post('/api/private/argos/seguimiento/atendido', { hilo: a.hilo, deshacer: true }).then(cargar)}
                >
                  Deshacer
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      </section>
    </>
  );
}

/** Un pendiente que se resolvió por WhatsApp, teléfono o en persona: sale de la lista con una nota. */
function MarcarAtendido({ p, alCambiar }: { p: SeguimientoArgos['sin_respuesta'][number]; alCambiar: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [nota, setNota] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const guardar = async () => {
    setMsg(null);
    try {
      await api.post('/api/private/argos/seguimiento/atendido', { hilo: p.hilo, desde: p.desde, nota, asunto: p.asunto, grupo: p.grupo });
      setAbierto(false);
      alCambiar();
    } catch (x) {
      setMsg(x instanceof ApiError ? x.message : 'No se pudo guardar.');
    }
  };
  if (!abierto)
    return (
      <button type="button" onClick={() => setAbierto(true)} className="flex min-h-11 items-center text-[13px] text-accent" aria-label={`Atendido fuera del correo: ${p.asunto ?? ''}`}>
        Atendido fuera del correo
      </button>
    );
  return (
    <div className="mt-1 space-y-2">
      <label className="block text-[12px] text-muted">
        ¿Cómo se atendió?
        <input
          className="mt-1 block min-h-11 w-full rounded-lg border border-white/15 bg-black/20 px-3 text-[15px]"
          value={nota}
          onChange={(x) => setNota(x.target.value)}
          maxLength={200}
          placeholder="Confirmado por WhatsApp"
        />
      </label>
      <div className="flex gap-2">
        <button type="button" onClick={() => void guardar()} className="min-h-11 rounded-lg bg-accent px-4 font-medium text-bg">
          Guardar
        </button>
        <button type="button" onClick={() => setAbierto(false)} className="min-h-11 rounded-lg border border-white/15 px-4">
          Cancelar
        </button>
      </div>
      {msg ? <p className="text-[13px] text-red-300">{msg}</p> : null}
    </div>
  );
}

/** Qué tan al día están los datos: última factura, última lectura del correo y facturas que llegaron y faltan. */
function Vigencia({ f }: { f: NonNullable<ResumenArgos['frescura']> }) {
  const viejo = f.dias_sin_correo != null && f.dias_sin_correo >= 2;
  return (
    <div className="mt-3 border-t border-white/10 pt-2 text-[13px]" aria-label="Vigencia de los datos">
      <p className="text-muted">
        Última factura: {f.ultima ? `${f.ultima.id} del ${fechaCorta(f.ultima.fecha)}` : 'ninguna'} · Correo leído{' '}
        {f.correo ? `el ${fechaCorta(f.correo.fecha.slice(0, 10))}` : 'nunca'}
      </p>
      {viejo ? <p className="mt-1 text-amber-300">ARGOS Mail no lee los correos desde hace {f.dias_sin_correo} días: los datos pueden estar desactualizados.</p> : null}
      {f.sin_importar.length ? (
        <p className="mt-1 text-amber-300">
          Llegaron al correo y faltan en ARGOS: {f.sin_importar.map((x) => `${x.id} (${fechaCorta(x.fecha)})`).join(', ')}.
        </p>
      ) : null}
    </div>
  );
}

/** 0.71 Preguntas libres: ARGOS responde con sus datos (Gemini solo entiende y redacta) y adjunta las facturas citadas. */
interface RespuestaArgos {
  texto: string;
  facturas: { id: string; fecha: string; empresa: string; soles: number; dolares?: number; sha: string | null }[];
  correos?: { rid: number; fecha: string; de: string; asunto: string | null; responsables: string[]; adjuntos: { nombre: string; sha: string | null }[] }[];
  documentos?: { rid: number; nombre: string; sha: string; fecha: string; asunto: string | null; de: string }[];
  fuente: 'gemini' | 'argos';
}
function Compartir({ sha, nombre }: { sha: string; nombre: string }) {
  const [msg, setMsg] = useState<string | null>(null);
  const compartir = async () => {
    setMsg(null);
    try {
      const r = await fetch(`/api/private/argos/archivo/${sha}?descargar=1`, { credentials: 'same-origin' });
      if (!r.ok) throw new Error('archivo');
      const blob = await r.blob();
      const archivo = new File([blob], /\.[a-z0-9]{2,5}$/i.test(nombre) ? nombre : `${nombre}.pdf`, { type: blob.type || 'application/pdf' });
      if (navigator.canShare?.({ files: [archivo] })) await navigator.share({ files: [archivo], title: nombre });
      else setMsg('Este equipo no permite compartir archivos: usa Descargar.');
    } catch (e) {
      if ((e as Error)?.name !== 'AbortError') setMsg('No se pudo compartir.');
    }
  };
  return (
    <>
      <button type="button" onClick={() => void compartir()} className="inline-flex min-h-11 items-center rounded-full border border-white/15 px-3 text-[13px]" aria-label={`Compartir ${nombre}`}>
        Compartir
      </button>
      {msg ? <span className="text-[12px] text-muted">{msg}</span> : null}
    </>
  );
}
function Preguntar() {
  const [q, setQ] = useState('');
  const [r, setR] = useState<RespuestaArgos | null>(null);
  const [espera, setEspera] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const enviar = async () => {
    if (q.trim().length < 3) return setMsg('Escribe tu pregunta.');
    setMsg(null);
    setEspera(true);
    try {
      setR(await api.post<RespuestaArgos>('/api/private/argos/pregunta', { pregunta: q.trim() }));
    } catch (x) {
      setMsg(x instanceof ApiError ? x.message : 'No se pudo responder ahora.');
    } finally {
      setEspera(false);
    }
  };
  return (
    <section className={tarjeta} aria-labelledby="t-preg">
      <h2 id="t-preg" className="font-semibold">
        Pregúntale a ARGOS
      </h2>
      <form
        className="mt-2 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void enviar();
        }}
      >
        <input
          className="min-h-11 min-w-0 flex-1 rounded-lg border border-white/15 bg-black/20 px-3 text-[16px]"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          maxLength={500}
          placeholder="¿Quién nos auspicia hace más años?"
          aria-label="Tu pregunta a ARGOS"
          aria-describedby="preg-msg"
        />
        <button type="submit" disabled={espera} className="min-h-11 rounded-lg bg-accent px-4 font-medium text-bg disabled:opacity-50">
          {espera ? 'Pensando…' : 'Preguntar'}
        </button>
      </form>
      <p id="preg-msg" className="mt-1 text-[13px] text-red-300" aria-live="polite">
        {msg}
      </p>
      {r ? (
        <div className="mt-2" aria-live="polite">
          <p className="whitespace-pre-line text-[15px]">{r.texto}</p>
          {r.facturas.length ? (
            <ul className="mt-2 space-y-2">
              {r.facturas.map((f) => (
                <li key={f.id} className="text-[14px]">
                  <span className="block">
                    {f.id} · {fechaCorta(f.fecha)} · {f.dolares ? `${dinero(f.dolares, 'USD')} (${dinero(f.soles)})` : dinero(f.soles)}
                  </span>
                  {f.sha ? (
                    <span className="mt-1 flex flex-wrap items-center gap-2">
                      <BotonesArchivo sha={f.sha} nombre={f.id} />
                      <Compartir sha={f.sha} nombre={f.id} />
                    </span>
                  ) : (
                    <span className="text-[12px] text-muted">Sin PDF en ARGOS</span>
                  )}
                </li>
              ))}
            </ul>
          ) : null}
          {r.documentos?.length ? (
            <ul className="mt-3 space-y-2" aria-label="Documentos">
              {r.documentos.map((d) => (
                <li key={d.sha} className="text-[14px]">
                  <span className="block break-words font-medium">{d.nombre}</span>
                  <span className="block text-[12px] text-muted">
                    {fechaCorta(d.fecha.slice(0, 10))} · {d.de} · «{d.asunto ?? 'sin asunto'}»
                  </span>
                  <span className="mt-1 flex flex-wrap items-center gap-2">
                    <BotonesArchivo sha={d.sha} nombre={d.nombre} />
                    <Compartir sha={d.sha} nombre={d.nombre} />
                  </span>
                </li>
              ))}
            </ul>
          ) : null}
          {r.correos?.length ? (
            <ul className="mt-3 divide-y divide-white/10" aria-label="Correos">
              {r.correos.map((c) => (
                <li key={c.rid} className="py-2 text-[14px]">
                  <span className="block font-medium">{c.asunto ?? '(sin asunto)'}</span>
                  <span className="block text-[12px] text-muted">
                    {fechaCorta(c.fecha.slice(0, 10))} · {c.de}
                    {c.responsables.length ? ` · buzón de ${c.responsables.join(', ')}` : ''}
                  </span>
                  {c.adjuntos.filter((j) => j.sha).map((j) => (
                    <span key={j.sha} className="mt-1 flex flex-wrap items-center gap-2">
                      <span className="w-full break-words text-[12px]">📎 {j.nombre}</span>
                      <BotonesArchivo sha={j.sha!} nombre={j.nombre} />
                    </span>
                  ))}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function Resumen({ r, cambiarVista }: { r: ResumenArgos; cambiarVista: (v: Vista) => void }) {
  const anios = r.anios ?? [];
  const ultimo = anios.at(-1);
  const mc = r.mismo_corte ?? [];
  const actual = mc.at(-1),
    previo = mc.at(-2);
  const variacion = actual && previo && previo.soles > 0 ? Math.round(((actual.soles - previo.soles) / previo.soles) * 1000) / 10 : null;
  const [abierto, setAbierto] = useState<string | null>(null);
  const grupos = useMemo(() => {
    const m: Record<string, { grupo: string; nombre: string }[]> = {};
    for (const x of r.cartera?.movimientos ?? []) (m[x.estado] ??= []).push(x);
    return m;
  }, [r.cartera]);
  return (
    <div className="mt-4 space-y-4">
      <Preguntar />
      <section className={tarjeta} aria-labelledby="t-total">
        <p id="t-total" className="text-[13px] uppercase tracking-wide text-muted">
          Facturado sin IGV · {anios[0]?.anio}–{ultimo?.anio}
        </p>
        <p className="mt-1 font-display text-[34px] font-semibold tabular-nums leading-tight">{dinero(r.total ?? 0)}</p>
        <p className="mt-1 text-[13px] text-muted">
          Neto de notas de crédito, al {fechaCorta(r.corte)}. Dólares a S/ {r.tc} (tipo de cambio del informe). Es facturación, no cobranza.
        </p>
        <p className="mt-2">
          {r.certificado ? <Estado fuerte>Cuadra sin incidencias</Estado> : <Estado>{r.incidencias} incidencias: total no certificado</Estado>}
        </p>
        {r.frescura ? <Vigencia f={r.frescura} /> : null}
      </section>

      {actual && previo ? (
        <section className={tarjeta} aria-labelledby="t-corte">
          <h2 id="t-corte" className="font-semibold">
            Al mismo corte ({fechaCorta(actual.corte).slice(0, 5)})
          </h2>
          <div className="mt-2 grid grid-cols-2 gap-3">
            <div>
              <p className="text-[13px] text-muted">{actual.anio}</p>
              <p className="text-[20px] font-semibold tabular-nums">{dinero(actual.soles, 'PEN', false)}</p>
            </div>
            <div>
              <p className="text-[13px] text-muted">{previo.anio}</p>
              <p className="text-[20px] font-semibold tabular-nums">{dinero(previo.soles, 'PEN', false)}</p>
            </div>
          </div>
          {variacion !== null ? (
            <p className="mt-2 text-[14px]">
              {variacion >= 0 ? 'Arriba' : 'Abajo'} {Math.abs(variacion).toLocaleString('es-PE')} % frente a {previo.anio} en el mismo tramo del año.
            </p>
          ) : null}
        </section>
      ) : null}

      <section className={tarjeta} aria-labelledby="t-anios">
        <h2 id="t-anios" className="font-semibold">
          Evolución anual
        </h2>
        <p className="text-[13px] text-muted">{ultimo ? `${ultimo.anio} va al ${fechaCorta(r.corte)}.` : ''}</p>
        <div className="mt-2">
          <Barras datos={anios.map((a) => ({ etiqueta: String(a.anio), valor: a.soles, nota: `${a.facturas} facturas · ${a.notas} NC` }))} resaltar={String(ultimo?.anio)} />
        </div>
      </section>

      <section aria-labelledby="t-emisores">
        <h2 id="t-emisores" className="mb-2 font-semibold">
          Por razón social
        </h2>
        <div className="space-y-2">
          {(r.emisores ?? []).map((e) => {
            const suma = anios.reduce((s, a) => s + (a.por_emisor[e.codigo as 'CC'] ?? 0), 0);
            return (
              <div key={e.codigo} className={tarjeta}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{e.razon}</p>
                    <p className="text-[13px] text-muted">
                      RUC {e.ruc} · {e.activa ? 'activa' : 'dada de baja, solo histórico'}
                    </p>
                  </div>
                  <p className="shrink-0 text-right font-semibold tabular-nums">{dinero(suma, 'PEN', false)}</p>
                </div>
                <p className="mt-1 text-[13px] text-muted">
                  {e.facturas} facturas y {e.notas} NC · {fechaCorta(e.desde)} a {fechaCorta(e.hasta)}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {r.cartera ? (
        <section className={tarjeta} aria-labelledby="t-cartera">
          <h2 id="t-cartera" className="font-semibold">
            Cartera {r.cartera.anio}: {r.cartera.total} organizaciones sobre S/ 3,000
          </h2>
          <p className="text-[13px] text-muted">Organizaciones con más de S/ 3,000 sin IGV en el año. «Fuera del umbral» no significa que se perdieron.</p>
          <div className="mt-2 divide-y divide-white/10">
            {['primera vez en registros', 'continúa', 'regresa', 'fuera del umbral'].map((k) => (
              <div key={k}>
                <button type="button" aria-expanded={abierto === k} onClick={() => setAbierto(abierto === k ? null : k)} className="flex min-h-11 w-full items-center justify-between text-left">
                  <span className="first-letter:uppercase">{k}</span>
                  <span className="tabular-nums text-muted">{grupos[k]?.length ?? 0}</span>
                </button>
                {abierto === k ? (
                  <ul className="pb-2">
                    {(grupos[k] ?? []).map((g) => (
                      <li key={g.grupo}>
                        <Link to={`/argos?org=${g.grupo}`} className="block min-h-11 py-2 text-[14px] text-accent">
                          {g.nombre}
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ))}
          </div>
        </section>
      ) : null}

      <section className="grid grid-cols-2 gap-2" aria-label="Indicadores">
        <div className={tarjeta}>
          <p className="text-[13px] text-muted">5 principales en {ultimo?.anio}</p>
          <p className="text-[22px] font-semibold tabular-nums">{(r.concentracion_top5 ?? 0).toLocaleString('es-PE')} %</p>
          <p className="text-[12px] text-muted">de lo facturado</p>
        </div>
        <div className={tarjeta}>
          <p className="text-[13px] text-muted">Ticket promedio {ultimo?.anio}</p>
          <p className="text-[22px] font-semibold tabular-nums">{dinero(r.ticket_promedio ?? 0, 'PEN', false)}</p>
          <p className="text-[12px] text-muted">por factura, sin IGV</p>
        </div>
      </section>

      {r.top?.length ? (
        <section className={tarjeta} aria-labelledby="t-top">
          <h2 id="t-top" className="font-semibold">
            Principales de {ultimo?.anio}
          </h2>
          <ol className="mt-1 divide-y divide-white/10">
            {r.top.map((t) => (
              <li key={t.grupo}>
                <Link to={`/argos?org=${t.grupo}`} className="flex min-h-11 items-center justify-between gap-3 py-2">
                  <span className="truncate">{t.nombre}</span>
                  <span className="shrink-0 tabular-nums text-muted">{dinero(t.soles, 'PEN', false)}</span>
                </Link>
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => cambiarVista('organizaciones')} className="mt-1 min-h-11 text-[14px] text-accent">
            Ver las {r.organizaciones} organizaciones
          </button>
        </section>
      ) : null}

      <Seguimiento />

      <section className={tarjeta} aria-labelledby="t-prox">
        <h2 id="t-prox" className="font-semibold">
          Compromisos próximos (90 días)
        </h2>
        {r.proximos?.length ? (
          <ul className="mt-1 divide-y divide-white/10">
            {r.proximos.map((o) => (
              <li key={o.id}>
                <Link to={`/argos?org=${o.grupo}`} className="block min-h-11 py-2">
                  <p className="text-[14px]">{o.descripcion}</p>
                  <p className="text-[13px] text-muted">
                    {o.nombre} · {o.fecha ? fechaCorta(o.fecha) : 'sin fecha'}
                    {o.monto != null ? ` · ${dinero(o.monto, o.moneda ?? 'PEN')}` : ''} · {o.vencido ? 'Vencido' : ETIQUETA_OBL[o.estado] ?? o.estado}
                  </p>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[14px] text-muted">Aún no hay compromisos cargados. Llegarán con los expedientes y ARGOS Mail.</p>
        )}
      </section>

      <section className="grid grid-cols-3 gap-2" aria-label="Pendientes">
        {[
          [r.documentos_pendientes ?? 0, 'documentos por ubicar o aclarar'],
          [r.revisiones ?? 0, 'filas por revisar'],
          [r.sin_pdf ?? 0, 'comprobantes sin PDF'],
        ].map(([n, t]) => (
          <div key={String(t)} className={tarjeta}>
            <p className="text-[22px] font-semibold tabular-nums">{n}</p>
            <p className="text-[12px] leading-snug text-muted">{t}</p>
          </div>
        ))}
      </section>
    </div>
  );
}

function Organizaciones({ anio }: { anio: number | undefined }) {
  const [q, setQ] = useState('');
  const [cartera, setCartera] = useState(false);
  const [datos, setDatos] = useState<{ anio: number; organizaciones: OrgLista[] } | null>(null);
  useEffect(() => {
    const t = setTimeout(() => {
      void api
        .get<{ anio: number; organizaciones: OrgLista[] }>(`/api/private/argos/organizaciones?q=${encodeURIComponent(q)}${cartera ? '&cartera=1' : ''}`)
        .then(setDatos)
        .catch(() => setDatos({ anio: 0, organizaciones: [] }));
    }, 180);
    return () => clearTimeout(t);
  }, [q, cartera]);
  const [limite, setLimite] = useState(40);
  return (
    <div className="mt-4">
      <label className="block">
        <span className="sr-only">Buscar organización o RUC</span>
        <input
          type="search"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setLimite(40);
          }}
          placeholder="Buscar por nombre o RUC"
          className="min-h-11 w-full rounded-xl border border-white/15 bg-surface px-4"
        />
      </label>
      <label className="mt-3 flex min-h-11 items-center gap-2 text-[14px]">
        <input type="checkbox" checked={cartera} onChange={(e) => setCartera(e.target.checked)} className="h-5 w-5 accent-[var(--color-accent)]" />
        Solo cartera {anio}
      </label>
      {!datos ? (
        <p role="status" className="mt-4 text-muted">
          Buscando…
        </p>
      ) : (
        <>
          <p className="mt-2 text-[13px] text-muted">{datos.organizaciones.length} organizaciones · orden por facturación histórica</p>
          <ul className="mt-2 space-y-2">
            {datos.organizaciones.slice(0, limite).map((o) => (
              <li key={o.grupo}>
                <Link to={`/argos?org=${o.grupo}`} className={`${tarjeta} block`}>
                  <div className="flex items-start justify-between gap-3">
                    <p className="font-medium leading-snug">{o.nombre}</p>
                    <p className="shrink-0 tabular-nums">{dinero(o.total, 'PEN', false)}</p>
                  </div>
                  <p className="mt-1 text-[13px] text-muted">
                    RUC {o.rucs.join(' · ')} · {o.facturas} facturas · última {fechaCorta(o.ultima)}
                  </p>
                  {o.estado ? (
                    <p className="mt-1">
                      <Estado fuerte={o.estado !== 'fuera del umbral'}>{o.estado}</Estado>
                    </p>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
          {datos.organizaciones.length > limite ? (
            <button type="button" onClick={() => setLimite((l) => l + 40)} className="mt-3 min-h-11 w-full rounded-full border border-white/15">
              Ver más
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}

const ESTADO_COBRO: Record<EstadoCobro, string> = {
  cobrada: 'Cobrada',
  parcial: 'Cobro parcial',
  por_confirmar: 'Por confirmar',
  programada: 'Pago programado',
  vencida: 'Vencida sin evidencia de cobro',
  por_vencer: 'Por vencer',
  sin_evidencia: 'Sin evidencia de cobro',
  anulada: 'Anulada por nota de crédito',
};
const TIPO_EVIDENCIA: Record<string, string> = { detraccion: 'Detracción depositada', pago: 'Pago del cliente', programado: 'Pago programado', manual: 'Cobro registrado por ti' };

/** Lee en segundo plano los PDF que faltan (mientras la pantalla esté abierta). */
function LectorDocumentos({ porLeer, alTerminar }: { porLeer: number; alTerminar: () => void }) {
  const [av, setAv] = useState<{ h: number; t: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    if (!porLeer) return;
    setAv({ h: 0, t: porLeer });
    leerDocumentos(
      (h, t) => setAv({ h, t }),
      () => vivo.current,
    )
      .then(() => vivo.current && alTerminar())
      .catch(() => setErr('Se detuvo la lectura de documentos; se retoma al volver a abrir Cobranza.'));
    return () => {
      vivo.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (err) return <p className={`${tarjeta} mt-3 text-[14px] text-muted`}>{err}</p>;
  if (!av) return null;
  return (
    <div role="status" className={`${tarjeta} mt-3`}>
      <p className="text-[14px]">
        Leyendo documentos en tu equipo: {av.h} de {av.t}
      </p>
      <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10" aria-hidden="true">
        <div className="h-full bg-accent" style={{ width: `${Math.min(100, (av.h / Math.max(av.t, 1)) * 100)}%` }} />
      </div>
      <p className="mt-2 text-[12px] text-muted">Facturas, constancias de detracción y avisos de pago. Solo se envía el texto; puedes seguir usando la app.</p>
    </div>
  );
}

function Cobranza() {
  const [anio, setAnio] = useState<number | null>(new Date().getFullYear());
  const rutaC = (a: number | null) => `/api/private/argos/cobranza${a ? `?anio=${a}` : ''}`;
  const [c, setC] = useState<CobranzaArgos | null>(() => guardado<CobranzaArgos>(rutaC(anio)) ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  useEffect(() => {
    setErr(null);
    const antes = guardado<CobranzaArgos>(rutaC(anio));
    if (antes) setC(antes);
    void leer<CobranzaArgos>(rutaC(anio))
      .then((d) => {
        setC(d);
        if (anio && d.anios.length && !d.anios.includes(anio)) setAnio(d.anios.at(-1)!);
      })
      .catch((e) => setErr(e instanceof ApiError ? e.message : 'No se pudo cargar la cobranza.'));
  }, [anio, vez]);
  if (err) return <p className={`${tarjeta} mt-4 text-muted`}>{err}</p>;
  if (!c)
    return (
      <p role="status" className="mt-8 text-center text-muted">
        Cargando cobranza…
      </p>
    );
  const t = c.totales;
  const S = (v: number) => dinero(v, 'PEN', false);
  return (
    <div className="mt-4 space-y-4">
      <LectorDocumentos porLeer={c.documentos.por_leer} alTerminar={() => setVez((v) => v + 1)} />
      <div role="group" aria-label="Año" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {[...c.anios].reverse().map((a) => (
          <button key={a} type="button" aria-pressed={anio === a} onClick={() => setAnio(a)} className={chip(anio === a)}>
            {a}
          </button>
        ))}
        <button type="button" aria-pressed={anio === null} onClick={() => setAnio(null)} className={chip(anio === null)}>
          Todos
        </button>
      </div>
      <section className={tarjeta} aria-labelledby="t-cob">
        <h2 id="t-cob" className="font-semibold">
          Cobranza {c.anio ?? '(todos los años)'}
        </h2>
        <p className="mt-1 text-[13px] text-muted">
          Solo cuenta como cobrado lo que tiene evidencia: constancia de detracción, aviso de pago del cliente o un cobro que registres tú. «Sin evidencia» no quiere decir que no se pagó.
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-3">
          {(
            [
              ['Facturado (neto de notas)', t.facturado],
              ['Cobrado con evidencia', t.cobrado],
              ['Vencido sin evidencia', t.vencido],
              ['Por vencer', t.por_vencer],
              ['Por confirmar', t.por_confirmar],
              ['Sin fecha de vencimiento', t.sin_fecha],
            ] as const
          ).map(([k, v]) => (
            <div key={k}>
              <dt className="text-[12px] text-muted">{k}</dt>
              <dd className="font-display text-[20px] font-semibold tabular-nums">{S(v)}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-[12px] text-muted">Montos con IGV, en soles (dólares al TC del informe). Documentos leídos: {Object.values(c.documentos.leidos).reduce((a, b) => a + b, 0)}.</p>
      </section>

      {c.por_confirmar.length ? (
        <section className={tarjeta} aria-labelledby="t-pc">
          <h2 id="t-pc" className="font-semibold">
            Por confirmar ({c.por_confirmar.length})
          </h2>
          <p className="mt-1 text-[13px] text-muted">Avisos que citan una factura pero sin un monto que calce. Tú decides.</p>
          <ul className="mt-1 divide-y divide-white/10">
            {c.por_confirmar.map((e) => (
              <li key={e.id} className="py-3">
                <Link to={`/argos?org=${encodeURIComponent(e.grupo)}`} className="font-medium text-accent">
                  {e.nombre}
                </Link>
                <p className="text-[13px] text-muted">
                  {e.comprobante_id} · {dinero(e.total, e.moneda_factura)} · {e.fuente}
                </p>
                <DecidirEvidencia e={e} moneda={e.moneda_factura} alCambiar={() => setVez((v) => v + 1)} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className={tarjeta} aria-labelledby="t-deu">
        <h2 id="t-deu" className="font-semibold">
          Por empresa
        </h2>
        {c.organizaciones.length ? (
          <ul className="mt-1 divide-y divide-white/10">
            {c.organizaciones.map((o) => (
              <li key={o.grupo} className="py-2">
                <Link to={`/argos?org=${encodeURIComponent(o.grupo)}`} className="flex min-h-11 items-center justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{o.nombre}</span>
                    <span className="block text-[12px] text-muted">
                      {o.facturas} {o.facturas === 1 ? 'factura' : 'facturas'} sin cobro completo
                      {o.dias_max ? ` · la más antigua vencida hace ${o.dias_max} días` : ''}
                    </span>
                  </span>
                  <span className="shrink-0 text-right tabular-nums">
                    {o.vencido ? <span className="block text-[15px] font-semibold">{S(o.vencido)} vencido</span> : null}
                    {o.por_vencer ? <span className="block text-[12px] text-muted">{S(o.por_vencer)} por vencer</span> : null}
                    {o.por_confirmar ? <span className="block text-[12px] text-muted">{S(o.por_confirmar)} por confirmar</span> : null}
                    {o.sin_fecha ? <span className="block text-[12px] text-muted">{S(o.sin_fecha)} sin fecha</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-1 text-[14px] text-muted">Todas las facturas de este periodo tienen evidencia de cobro.</p>
        )}
      </section>
    </div>
  );
}

function DecidirEvidencia({ e, moneda, alCambiar }: { e: { id: string; monto: number | null }; moneda: string; alCambiar: () => void }) {
  const [monto, setMonto] = useState(e.monto != null ? String(e.monto) : '');
  const [msg, setMsg] = useState<string | null>(null);
  const enviar = async (accion: 'confirmar' | 'descartar') => {
    setMsg(null);
    try {
      await api.post('/api/private/argos/cobro', { accion, id: e.id, monto: accion === 'confirmar' && monto ? Number(monto.replace(/,/g, '')) : null });
      alCambiar();
    } catch (x) {
      setMsg(x instanceof ApiError ? x.message : 'No se pudo guardar.');
    }
  };
  return (
    <div className="mt-2 flex flex-wrap items-end gap-2">
      <label className="text-[12px] text-muted">
        Monto cobrado ({moneda === 'USD' ? 'US$' : 'S/'})
        <input value={monto} onChange={(x) => setMonto(x.target.value)} inputMode="decimal" className="mt-1 block min-h-11 w-32 rounded-lg border border-white/15 bg-black/20 px-3 text-[15px]" />
      </label>
      <button type="button" onClick={() => void enviar('confirmar')} className="min-h-11 rounded-lg bg-accent px-4 font-medium text-bg">
        Confirmar
      </button>
      <button type="button" onClick={() => void enviar('descartar')} className="min-h-11 rounded-lg border border-white/15 px-4">
        Descartar
      </button>
      {msg ? <p className="w-full text-[13px] text-red-300">{msg}</p> : null}
    </div>
  );
}

function CobroDeFactura({ id, moneda, cobro, alCambiar }: { id: string; moneda: string; cobro: CobroFactura; alCambiar: () => void }) {
  const [registrar, setRegistrar] = useState(false);
  const [monto, setMonto] = useState('');
  const [fecha, setFecha] = useState('');
  const [nota, setNota] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const bien = cobro.estado === 'cobrada' || cobro.estado === 'anulada';
  const guardar = async () => {
    setMsg(null);
    try {
      await api.post('/api/private/argos/cobro', { accion: 'registrar', comprobante_id: id, monto: Number(monto.replace(/,/g, '')), fecha: fecha || null, nota });
      setRegistrar(false);
      alCambiar();
    } catch (x) {
      setMsg(x instanceof ApiError ? x.message : 'No se pudo guardar.');
    }
  };
  const campo = 'mt-1 block min-h-11 w-full rounded-lg border border-white/15 bg-black/20 px-3 text-[15px]';
  return (
    <div className="mt-2 border-t border-white/10 pt-2">
      <p className="flex flex-wrap items-center gap-2 text-[13px]">
        <Estado fuerte={bien}>{ESTADO_COBRO[cobro.estado]}</Estado>
        {cobro.estado === 'vencida' && cobro.dias ? <span className="text-muted">hace {cobro.dias} días</span> : null}
        {cobro.vence && cobro.estado !== 'cobrada' && cobro.estado !== 'vencida' ? <span className="text-muted">vence {fechaCorta(cobro.vence)}</span> : null}
        {cobro.falta > 0 && cobro.estado !== 'anulada' ? <span className="text-muted">falta {dinero(cobro.falta, moneda)}</span> : null}
      </p>
      {cobro.detraccion != null ? <p className="mt-1 text-[12px] text-muted">Detracción según la factura: {dinero(cobro.detraccion)}</p> : null}
      {cobro.evidencias.length ? (
        <ul className="mt-1 space-y-1">
          {cobro.evidencias.map((e) => (
            <li key={e.id} className={`text-[13px] ${e.estado === 'descartado' ? 'text-muted line-through' : ''}`}>
              {TIPO_EVIDENCIA[e.tipo] ?? e.tipo}
              {e.monto != null ? `: ${dinero(e.monto, e.moneda ?? 'PEN')}` : ''}
              {e.fecha ? ` · ${fechaCorta(e.fecha)}` : ''}
              {e.referencia ? ` · n.° ${e.referencia}` : ''}
              <span className="block text-[12px] text-muted">{e.fuente}</span>
              {e.archivo_sha ? (
                <a href={`/api/private/argos/archivo/${e.archivo_sha}`} className="inline-flex min-h-11 items-center text-[13px] text-accent" aria-label={`Ver evidencia de ${id}`}>
                  Ver evidencia
                </a>
              ) : null}
              {e.estado === 'detectado' && (e.confianza === 'media' || e.monto == null) ? <DecidirEvidencia e={e} moneda={moneda} alCambiar={alCambiar} /> : null}
            </li>
          ))}
        </ul>
      ) : null}
      {!bien ? (
        registrar ? (
          <div className="mt-2 space-y-2">
            <div className="flex gap-2">
              <label className="flex-1 text-[12px] text-muted">
                Monto ({moneda === 'USD' ? 'US$' : 'S/'})
                <input className={campo} value={monto} onChange={(x) => setMonto(x.target.value)} inputMode="decimal" />
              </label>
              <label className="flex-1 text-[12px] text-muted">
                Fecha
                <input className={campo} type="date" value={fecha} onChange={(x) => setFecha(x.target.value)} />
              </label>
            </div>
            <label className="block text-[12px] text-muted">
              ¿De dónde sale?
              <input className={campo} value={nota} onChange={(x) => setNota(x.target.value)} maxLength={200} placeholder="Estado de cuenta BCP, abono del 05/11" />
            </label>
            <div className="flex gap-2">
              <button type="button" onClick={() => void guardar()} className="min-h-11 rounded-lg bg-accent px-4 font-medium text-bg">
                Guardar cobro
              </button>
              <button type="button" onClick={() => setRegistrar(false)} className="min-h-11 rounded-lg border border-white/15 px-4">
                Cancelar
              </button>
            </div>
            {msg ? <p className="text-[13px] text-red-300">{msg}</p> : null}
          </div>
        ) : (
          <button type="button" onClick={() => setRegistrar(true)} className="mt-1 inline-flex min-h-11 items-center text-[14px] text-accent" aria-label={`Registrar cobro de ${id}`}>
            Registrar cobro
          </button>
        )
      ) : null}
    </div>
  );
}

function FilaContacto({ c: inicial }: { c: Contacto }) {
  const [c, setC] = useState(inicial);
  const [editando, setEditando] = useState(false);
  const [cargo, setCargo] = useState(c.cargo ?? '');
  const [tel, setTel] = useState(c.telefono ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  const guardar = async () => {
    setMsg(null);
    try {
      await api.post('/api/private/argos/contacto', { id: c.id, cargo: cargo.trim() || null, telefono: tel.trim() || null });
      const hoy = new Date().toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric' });
      setC({ ...c, cargo: cargo.trim() || null, telefono: tel.trim() || null, cargo_manual: 1, cargo_fuente: `ingresado por ti el ${hoy}` });
      setEditando(false);
    } catch (e) {
      setMsg(e instanceof ApiError ? e.message : 'No se pudo guardar.');
    }
  };
  const campo = 'mt-1 min-h-11 w-full rounded-lg border border-white/15 bg-black/20 px-3 text-[15px]';
  return (
    <li className="py-2">
      <p className="font-medium">{c.nombre}</p>
      {editando ? (
        <div className="mt-1 space-y-2">
          <label className="block text-[13px] text-muted">
            Cargo
            <input className={campo} value={cargo} onChange={(e) => setCargo(e.target.value)} maxLength={120} />
          </label>
          <label className="block text-[13px] text-muted">
            Teléfono
            <input className={campo} value={tel} onChange={(e) => setTel(e.target.value)} maxLength={40} inputMode="tel" />
          </label>
          <div className="flex gap-2">
            <button type="button" onClick={() => void guardar()} className="min-h-11 rounded-lg bg-accent px-4 font-medium text-black">
              Guardar
            </button>
            <button type="button" onClick={() => setEditando(false)} className="min-h-11 rounded-lg border border-white/15 px-4">
              Cancelar
            </button>
          </div>
          {msg ? <p className="text-[13px] text-red-300">{msg}</p> : null}
        </div>
      ) : (
        <>
          <p className="text-[13px] text-muted">
            {[c.cargo, c.telefono].filter(Boolean).join(' · ') || 'Cargo por confirmar'}
            <button type="button" onClick={() => setEditando(true)} className="ml-2 inline-flex min-h-11 items-center text-accent" aria-label={`Editar cargo de ${c.nombre}`}>
              Editar
            </button>
          </p>
          {c.cargo && c.cargo_fuente ? <p className="text-[12px] text-muted">Cargo: {c.cargo_fuente}</p> : null}
        </>
      )}
      {c.correo ? (
        <a href={`mailto:${c.correo}`} className="inline-flex min-h-11 items-center text-[14px] text-accent">
          {c.correo}
        </a>
      ) : null}
      <p className="text-[12px] text-muted">Fuente: {c.fuente}</p>
    </li>
  );
}

function Ficha({ grupo }: { grupo: string }) {
  const rutaF = `/api/private/argos/org/${encodeURIComponent(grupo)}`;
  const [f, setF] = useState<FichaArgos | null>(() => guardado<FichaArgos>(rutaF) ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  useEffect(() => {
    if (!vez) setF(guardado<FichaArgos>(rutaF) ?? null);
    setErr(null);
    void leer<FichaArgos>(rutaF)
      .then(setF)
      .catch((e) => setErr(e instanceof ApiError ? e.message : 'No se pudo abrir la ficha.'));
  }, [grupo, vez, rutaF]);
  if (err) return <p className={`${tarjeta} mt-4 text-muted`}>{err}</p>;
  if (!f)
    return (
      <p role="status" className="mt-8 text-center text-muted">
        Abriendo la ficha…
      </p>
    );
  const porEstado = ['firmado', 'negociado', 'propuesto', 'citado', 'observado', 'pendiente'];
  const docs = [...f.documentos].sort((a, b) => porEstado.indexOf(a.estado) - porEstado.indexOf(b.estado));
  return (
    <div className="mt-2 space-y-4">
      <section className={tarjeta} aria-labelledby="t-org">
        <h2 id="t-org" className="font-display text-[24px] font-semibold leading-tight">
          {f.org?.nombre_comercial || f.nombre}
        </h2>
        {f.org?.nombre_comercial ? <p className="text-[14px] text-muted">{f.nombre}</p> : null}
        <p className="mt-1 text-[13px] text-muted">
          RUC {f.rucs.join(' · ') || '—'}
          {f.org?.categoria ? ` · ${f.org.categoria}` : ''}
          {f.org?.sector ? ` · ${f.org.sector}` : ''}
        </p>
        <p className="mt-3 text-[13px] uppercase tracking-wide text-muted">Facturado sin IGV, histórico</p>
        <p className="font-display text-[28px] font-semibold tabular-nums">{dinero(f.total)}</p>
        <p className="text-[13px] text-muted">
          {f.usd ? `Incluye ${dinero(f.usd, 'USD')} convertidos al tipo del informe. ` : ''}Primera factura {fechaCorta(f.primera)} · última {fechaCorta(f.ultima)}. Sin evidencia de cobro en
          ARGOS todavía.
        </p>
        {f.org?.notas ? <p className="mt-2 whitespace-pre-line text-[14px]">{f.org.notas}</p> : null}
      </section>

      {f.anios.length > 1 ? (
        <section className={tarjeta} aria-labelledby="t-fa">
          <h2 id="t-fa" className="font-semibold">
            Por año
          </h2>
          <Barras datos={f.anios.map((a) => ({ etiqueta: String(a.anio), valor: a.soles, nota: a.cartera ? 'en cartera' : 'bajo el umbral' }))} />
        </section>
      ) : null}

      <section aria-labelledby="t-exp">
        <h2 id="t-exp" className="mb-2 font-semibold">
          Expediente
        </h2>
        {docs.length ? (
          <ul className="space-y-2">
            {docs.map((d) => (
              <li key={d.id} className={tarjeta}>
                <div className="flex flex-wrap items-center gap-2">
                  <Estado fuerte={d.estado === 'firmado'}>{ETIQUETA_DOC[d.estado] ?? d.estado}</Estado>
                  {(TIPO_DOC[d.tipo] ?? d.tipo) !== ETIQUETA_DOC[d.estado] ? <span className="text-[13px] text-muted">{TIPO_DOC[d.tipo] ?? d.tipo}</span> : null}
                </div>
                <p className="mt-1 font-medium">{d.titulo}</p>
                <p className="text-[13px] text-muted">
                  {[
                    d.fecha ? fechaCorta(d.fecha) : null,
                    d.numero ? `N.° ${d.numero}` : null,
                    d.vigencia_desde || d.vigencia_hasta ? `vigencia ${fechaCorta(d.vigencia_desde)} – ${fechaCorta(d.vigencia_hasta)}` : null,
                    d.renovacion_automatica === 0 ? 'sin renovación automática' : d.renovacion_automatica === 1 ? 'renovación automática' : null,
                    d.monto_c != null ? `${dinero(d.monto_c / 100, d.moneda ?? 'PEN')} sin IGV` : null,
                    d.comprobante_id ? `citado en ${d.comprobante_id}` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {d.notas ? <p className="mt-1 text-[14px]">{d.notas}</p> : null}
                <p className="mt-1 text-[12px] text-muted">Fuente: {d.fuente}</p>
                {d.archivo_sha ? (
                  <div className="mt-2">
                    <BotonesArchivo sha={d.archivo_sha} nombre={d.titulo} />
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className={`${tarjeta} text-[14px] text-muted`}>Sin contratos, OC ni convenios cargados aún. ARGOS Mail los buscará en el correo.</p>
        )}
      </section>

      {f.obligaciones.length ? (
        <section className={tarjeta} aria-labelledby="t-obl">
          <h2 id="t-obl" className="font-semibold">
            Compromisos y seguimiento
          </h2>
          <ul className="mt-1 divide-y divide-white/10">
            {f.obligaciones.map((o) => (
              <li key={o.id} className="py-2">
                <p className="text-[14px]">{o.descripcion}</p>
                <p className="text-[13px] text-muted">
                  {o.fecha ? fechaCorta(o.fecha) : 'Sin fecha'}
                  {o.monto != null ? ` · ${dinero(o.monto, o.moneda ?? 'PEN')}` : ''} · {o.parte === 'caene' ? 'le toca a CAENE' : 'le toca a la contraparte'} ·{' '}
                  {ETIQUETA_OBL[o.estado] ?? o.estado}
                </p>
                {o.evidencia ? <p className="text-[12px] text-muted">Evidencia: {o.evidencia}</p> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {f.contactos.length ? (
        <section className={tarjeta} aria-labelledby="t-con">
          <h2 id="t-con" className="font-semibold">
            Contactos
          </h2>
          <ul className="mt-1 divide-y divide-white/10">
            {f.contactos.map((c) => (
              <FilaContacto key={c.id} c={c} />
            ))}
          </ul>
        </section>
      ) : null}

      {f.correos?.length ? (
        <section className={tarjeta} aria-labelledby="t-cor">
          <h2 id="t-cor" className="font-semibold">
            Correos ({f.correos.length})
          </h2>
          <ul className="mt-1 divide-y divide-white/10">
            {f.correos.map((c) => (
              <li key={c.id} className="py-2">
                <p className="text-[14px] font-medium">{c.asunto || '(sin asunto)'}</p>
                <p className="text-[13px] text-muted">
                  {fechaCorta(c.fecha.slice(0, 10))} · {c.direccion === 'saliente' ? `enviado por ${c.responsable ?? c.buzon}` : `de ${c.de_nombre || c.de_correo} a ${c.responsable ?? c.buzon}`}
                  {c.etiquetas.length ? ` · ${c.etiquetas.join(', ').toUpperCase()}` : ''}
                </p>
                {c.extracto ? <p className="mt-1 line-clamp-2 text-[13px]">{c.extracto}</p> : null}
                {c.adjuntos
                  .filter((a) => a.disponible)
                  .map((a) => (
                    <div key={a.sha} className="mt-2">
                      <p className="text-[12px] text-muted">{a.nombre}</p>
                      <BotonesArchivo sha={a.sha} nombre={a.nombre} />
                    </div>
                  ))}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="t-comp">
        <h2 id="t-comp" className="mb-2 font-semibold">
          Facturas ({f.comprobantes.length})
        </h2>
        <ul className="space-y-2">
          {f.comprobantes.map((c) => (
            <li key={c.id} className={tarjeta}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{c.id}</p>
                  <p className="text-[13px] text-muted">
                    {fechaCorta(c.fecha)} · {EMISOR_CORTO[c.emisor] ?? c.emisor}
                  </p>
                </div>
                <div className="text-right">
                  <p className="tabular-nums">{dinero(c.base, c.moneda)}</p>
                  <p className="text-[12px] text-muted">con IGV {dinero(c.total, c.moneda)}</p>
                </div>
              </div>
              {c.notas.map((n) => (
                <p key={n.id} className="mt-1 text-[13px] text-muted">
                  Nota de crédito {n.id} ({fechaCorta(n.fecha)}): −{dinero(n.base, c.moneda)}
                </p>
              ))}
              {c.pdf ? (
                <div className="mt-2">
                  <BotonesArchivo sha={c.pdf} nombre={c.id} />
                </div>
              ) : (
                <p className="mt-1 text-[12px] text-muted">PDF no cargado.</p>
              )}
              {c.cobro ? <CobroDeFactura id={c.id} moneda={c.moneda} cobro={c.cobro} alCambiar={() => setVez((v) => v + 1)} /> : null}
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Importar({ alTerminar }: { alTerminar: () => void }) {
  const [paquete, setPaquete] = useState<Paquete | null>(null);
  const [nombre, setNombre] = useState('');
  const [sim, setSim] = useState<Awaited<ReturnType<typeof importarPaquete>> | null>(null);
  const [final, setFinal] = useState<Awaited<ReturnType<typeof importarPaquete>> | null>(null);
  const [avance, setAvance] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function elegir(f: File | undefined) {
    if (!f) return;
    setErr(null);
    setSim(null);
    setFinal(null);
    setNombre(f.name);
    try {
      setAvance('Leyendo el paquete en tu dispositivo…');
      const p = await leerPaquete(new Uint8Array(await f.arrayBuffer()));
      setPaquete(p);
      setSim(await importarPaquete(p, true, setAvance));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'No se pudo leer el paquete.');
    } finally {
      setAvance(null);
    }
  }
  async function confirmar() {
    if (!paquete) return;
    setErr(null);
    try {
      setFinal(await importarPaquete(paquete, false, setAvance));
      alTerminar();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'La importación se detuvo. Puedes repetirla: no duplica nada.');
    } finally {
      setAvance(null);
    }
  }
  return (
    <div className="mt-4 space-y-4">
      <section className={tarjeta}>
        <h2 className="font-semibold">Importar el paquete de ARGOS</h2>
        <p className="mt-1 text-[14px] text-muted">
          Elige el ZIP del paquete. Se lee aquí mismo; solo llegan a tu base privada los comprobantes, sus PDF y los expedientes. Puedes repetirlo cuando quieras: lo ya
          cargado no se duplica y lo que no cuadre queda en revisión, sin sobrescribir nada.
        </p>
        <label className="mt-3 inline-flex min-h-11 cursor-pointer items-center rounded-full bg-accent px-4 font-semibold text-bg">
          Elegir ZIP
          <input type="file" accept=".zip,application/zip" className="sr-only" onChange={(e) => void elegir(e.target.files?.[0])} />
        </label>
        {nombre ? <p className="mt-2 text-[13px] text-muted">{nombre}</p> : null}
      </section>
      {avance ? (
        <p role="status" className={`${tarjeta} text-[14px]`}>
          {avance}
        </p>
      ) : null}
      {err ? (
        <p role="alert" className={`${tarjeta} text-[14px]`}>
          {err}
        </p>
      ) : null}
      {sim && !final ? (
        <section className={tarjeta} aria-labelledby="t-sim">
          <h2 id="t-sim" className="font-semibold">
            Simulación (aún no se guardó nada)
          </h2>
          <ul className="mt-2 space-y-1 text-[14px]">
            <li>{sim.filas} comprobantes en el paquete</li>
            <li>{sim.nuevos} nuevos</li>
            <li>{sim.repetidos} ya estaban (no se duplican)</li>
            <li>{sim.conflictos} por revisar</li>
            <li>{sim.expedientes} expedientes</li>
          </ul>
          {sim.rechazos.length ? (
            <ul className="mt-2 text-[13px] text-muted">
              {sim.rechazos.slice(0, 10).map((r) => (
                <li key={r.documento + r.motivo}>
                  {r.documento}: {r.motivo}
                </li>
              ))}
            </ul>
          ) : null}
          <button type="button" onClick={() => void confirmar()} disabled={!!avance} className="mt-3 min-h-11 rounded-full bg-accent px-4 font-semibold text-bg disabled:opacity-60">
            Importar ahora
          </button>
        </section>
      ) : null}
      {final ? (
        <section className={tarjeta} role="status">
          <h2 className="font-semibold">Listo</h2>
          <p className="mt-1 text-[14px]">
            {final.nuevos} comprobantes nuevos, {final.repetidos} que ya estaban, {final.conflictos} por revisar, {final.archivos} documentos guardados y {final.expedientes}{' '}
            expedientes.
          </p>
        </section>
      ) : null}
    </div>
  );
}

export function Argos() {
  const { ubicacion } = useRouter();
  const params = new URLSearchParams(ubicacion.split('?')[1] ?? '');
  const org = params.get('org');
  const [vista, setVista] = useState<Vista>((VISTAS.find((v) => v.id === params.get('vista'))?.id as Vista) ?? 'resumen');
  const [r, setR] = useState<ResumenArgos | null>(() => guardado<ResumenArgos>('/api/private/argos') ?? null);
  const [carga, setCarga] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>(() => (guardado('/api/private/argos') ? 'ok' : 'cargando'));
  const cargar = useCallback(async () => {
    try {
      setR(await leer<ResumenArgos>('/api/private/argos'));
      setCarga('ok');
    } catch (e) {
      // Sin red, lo ya leído en esta sesión sigue a la vista; sin sesión, nunca.
      if (e instanceof ApiError && e.status === 401) {
        memo.clear();
        setCarga('sin_sesion');
      } else if (!guardado('/api/private/argos')) setCarga('error');
    }
  }, []);
  useEffect(() => {
    void cargar();
  }, [cargar]);
  const cambiarVista = (v: Vista) => {
    setVista(v);
    window.history.replaceState(null, '', v === 'resumen' ? '/argos' : `/argos?vista=${v}`);
  };

  if (org) return <Marco volver={{ a: '/argos?vista=organizaciones', texto: 'Organizaciones' }}>{<Ficha grupo={org} />}</Marco>;
  if (carga === 'cargando')
    return (
      <Marco>
        <p role="status" className="mt-8 text-center text-muted">
          Cargando ARGOS…
        </p>
      </Marco>
    );
  if (carga === 'sin_sesion')
    return (
      <Marco>
        <div className={`${tarjeta} mt-4`}>
          <p>ARGOS es privado: entra con tu passkey para verlo.</p>
          <Link to="/perfil" className="mt-3 inline-flex min-h-11 items-center rounded-full bg-accent px-4 font-semibold text-bg">
            Ir a Perfil
          </Link>
        </div>
      </Marco>
    );
  if (carga === 'error' || !r)
    return (
      <Marco>
        <p className={`${tarjeta} mt-4 text-muted`}>No se pudo cargar ARGOS.</p>
      </Marco>
    );
  const vistaReal = !r.importado ? 'importar' : vista;
  return (
    <Marco>
      {r.importado ? (
        <div role="group" aria-label="Secciones de ARGOS" className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
          {VISTAS.map((v) => (
            <button key={v.id} type="button" aria-pressed={vistaReal === v.id} onClick={() => cambiarVista(v.id)} className={chip(vistaReal === v.id)}>
              {v.nombre}
            </button>
          ))}
        </div>
      ) : null}
      {vistaReal === 'resumen' ? <Resumen r={r} cambiarVista={cambiarVista} /> : null}
      {vistaReal === 'cobranza' ? <Cobranza /> : null}
      {vistaReal === 'organizaciones' ? <Organizaciones anio={r.cartera?.anio} /> : null}
      {vistaReal === 'importar' ? <Importar alTerminar={() => void cargar()} /> : null}
    </Marco>
  );
}
