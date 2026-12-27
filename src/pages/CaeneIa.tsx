// 0.60 IA en CAENE: inventario de cada uso de IA (datos, riesgo, responsable, controles) y portafolio de iniciativas por
// valor y esfuerzo, enlazadas a su caso medido. La clasificación sigue las categorías del Reglamento de la Ley 31814;
// es una guía interna, no una opinión legal. Todo vive en tu base privada.
import { useEffect, useState } from 'react';
import { Link } from '../lib/router';
import { ApiError } from '../lib/api';
import {
  CONTROLES, CUADRANTE, DATOS, ESTADOS_INI, ESTADOS_USO, PREGUNTAS, REGLAMENTO, inventarioApi,
  type Control, type Dato, type EstadoUso, type Iniciativa, type Inventario, type Pregunta, type Uso,
} from '../lib/inventarioIa';

const caja = 'mt-4 rounded-2xl border border-white/10 bg-surface p-4';
const campo = 'mt-1 w-full rounded-xl border border-white/15 bg-bg px-3 py-2 text-[15px]';
const boton = 'min-h-11 rounded-full bg-accent px-4 text-[15px] font-semibold text-bg disabled:opacity-60';
const botonSec = 'min-h-10 rounded-full border border-white/15 px-3 text-[14px] disabled:opacity-60';
const COLOR_NIVEL = { alto: 'border-red-300/40 text-red-300', medio: 'border-amber-300/40 text-amber-200', bajo: 'border-accent/40 text-accent' } as const;
type Hacer = (p: Promise<Inventario>, ok?: string, siOk?: () => void) => Promise<void>;

export function CaeneIa() {
  const [d, setD] = useState<Inventario | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_sesion' | 'error'>('cargando');
  const [vista, setVista] = useState<'inventario' | 'portafolio'>('inventario');
  const [aviso, setAviso] = useState('');
  const [ocupado, setOcupado] = useState(false);
  useEffect(() => {
    inventarioApi
      .ver()
      .then((x) => (setD(x), setEstado('ok')))
      .catch((e) => setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
  }, []);
  const hacer: Hacer = (p, ok = '', siOk) => {
    setOcupado(true);
    return p
      .then((x) => (setD(x), setAviso(ok), siOk?.()))
      .catch((e) => setAviso(e instanceof ApiError ? e.message : 'No se pudo guardar.'))
      .finally(() => setOcupado(false));
  };
  const copiarInforme = async () => {
    try {
      const { markdown } = await inventarioApi.informe();
      await navigator.clipboard.writeText(markdown);
      setAviso('Informe copiado: pégalo en un correo o documento para los socios.');
    } catch {
      setAviso('No se pudo copiar el informe.');
    }
  };

  return (
    <>
      <header className="pt-6">
        <Link to="/caene" className="text-[14px] text-accent">
          ← CAENE
        </Link>
        <h1 className="mt-2 font-display text-[32px] font-semibold leading-tight">IA en CAENE</h1>
        <p className="mt-1 text-muted">Cada uso de IA con sus datos, riesgo y controles, y las iniciativas ordenadas por valor y esfuerzo.</p>
      </header>
      {estado === 'sin_sesion' && (
        <p className="mt-5 text-[15px] text-muted">
          Esta sección es privada.{' '}
          <Link to="/perfil" className="text-accent">
            Entra con tu passkey
          </Link>
          .
        </p>
      )}
      {estado === 'error' && <p className="mt-5 text-[15px] text-muted">No se pudo cargar el inventario.</p>}
      {d && (
        <>
          <p className="mt-3 rounded-xl border border-amber-300/25 bg-amber-300/5 p-3 text-[13px] text-muted">
            Registra solo con permiso de los socios. Vive en tu base privada. La clasificación sigue las categorías del Reglamento de la Ley 31814 y es una guía interna: para un caso de riesgo alto, confirma con asesoría legal.
          </p>
          <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
            {[
              ['Usos activos', d.resumen.usos],
              ['Nivel alto', d.resumen.alto],
              ['Controles pendientes', d.resumen.controles_pendientes],
              ['Revisiones vencidas', d.resumen.revisiones_vencidas],
              ['Iniciativas', d.resumen.iniciativas],
              ['Con caso medido', d.resumen.con_caso],
            ].map(([n, v]) => (
              <div key={n as string} className="rounded-xl border border-white/10 bg-surface px-2 py-2.5">
                <dd className="font-display text-[22px] font-semibold">{v}</dd>
                <dt className="text-[11px] leading-tight text-muted">{n}</dt>
              </div>
            ))}
          </dl>
          {d.resumen.indebido > 0 && (
            <p role="alert" className="mt-3 rounded-xl border border-red-300/40 bg-red-300/10 p-3 text-[14px] text-red-200">
              Hay {d.resumen.indebido} {d.resumen.indebido === 1 ? 'uso' : 'usos'} en la categoría de uso indebido: deben detenerse y revisarse.
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" onClick={() => void copiarInforme()} className={botonSec}>
              Copiar informe para los socios
            </button>
          </div>
          {aviso && (
            <p role="status" className="mt-3 text-[14px] text-accent">
              {aviso}
            </p>
          )}
          <div role="tablist" aria-label="Sección" className="mt-4 flex gap-2">
            {(['inventario', 'portafolio'] as const).map((v) => (
              <button key={v} role="tab" aria-selected={vista === v} type="button" onClick={() => setVista(v)} className={`min-h-10 flex-1 rounded-full border px-3 text-[15px] ${vista === v ? 'border-accent bg-accent/15 font-semibold text-accent' : 'border-white/15'}`}>
                {v === 'inventario' ? 'Inventario' : 'Portafolio'}
              </button>
            ))}
          </div>
          {vista === 'inventario' ? <SeccionInventario d={d} ocupado={ocupado} hacer={hacer} /> : <SeccionPortafolio d={d} ocupado={ocupado} hacer={hacer} />}
        </>
      )}
    </>
  );
}

// ── Inventario ──────────────────────────────────────────────────────────────────────────────────────────────────
function SeccionInventario({ d, ocupado, hacer }: { d: Inventario; ocupado: boolean; hacer: Hacer }) {
  return (
    <>
      {d.inventario.length === 0 && <p className="mt-4 text-[15px] text-muted">Aún no hay usos registrados. Empieza por las herramientas que el equipo ya usa cada semana.</p>}
      {d.inventario.map((u) => (
        <TarjetaUso key={u.id} u={u} ocupado={ocupado} hacer={hacer} />
      ))}
      <NuevoUso ocupado={ocupado} hacer={hacer} />
    </>
  );
}

function Marcas<T extends string>({ titulo, opciones, valor, onCambio }: { titulo: string; opciones: { id: T; nombre: string }[]; valor: T[]; onCambio: (v: T[]) => void }) {
  return (
    <fieldset className="mt-3">
      <legend className="text-[13px] text-muted">{titulo}</legend>
      {opciones.map((o) => (
        <label key={o.id} className="mt-1 flex min-h-9 items-start gap-2 text-[14px]">
          <input type="checkbox" className="mt-1" checked={valor.includes(o.id)} onChange={(e) => onCambio(e.target.checked ? [...valor, o.id] : valor.filter((x) => x !== o.id))} />
          <span>{o.nombre}</span>
        </label>
      ))}
    </fieldset>
  );
}

function TarjetaUso({ u, ocupado, hacer }: { u: Uso; ocupado: boolean; hacer: Hacer }) {
  const c = u.clasificacion;
  const nombreControl = (id: Control) => CONTROLES.find((x) => x.id === id)!.nombre;
  return (
    <section aria-label={u.nombre} className={`${caja} ${u.estado === 'retirado' ? 'opacity-60' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[17px] font-semibold leading-snug">{u.nombre}</h3>
        <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[12px] font-semibold ${COLOR_NIVEL[c.nivel]}`}>Nivel {c.nivel}</span>
      </div>
      <p className="mt-0.5 text-[13px] text-muted">
        {u.herramienta}
        {u.area ? ` · ${u.area}` : ''}
        {u.responsable ? ` · ${u.responsable}` : ''}
      </p>
      <p className="mt-1 text-[14px]">
        <b className="font-medium">{REGLAMENTO[c.reglamento]}</b>
        {c.motivos.length > 0 && <span className="text-muted"> · {c.motivos.join(' ')}</span>}
      </p>
      {u.proposito && <p className="mt-1 text-[14px] text-muted">{u.proposito}</p>}
      {u.datos.length > 0 && <p className="mt-1 text-[13px] text-muted">Datos: {u.datos.map((x) => DATOS.find((y) => y.id === x)!.nombre).join(' · ')}</p>}
      {c.pendientes.length > 0 ? (
        <div className="mt-2 rounded-xl border border-amber-300/25 bg-amber-300/5 p-3">
          <p className="text-[13px] font-semibold text-amber-200">Controles pendientes ({c.pendientes.length})</p>
          {c.pendientes.map((p) => (
            <label key={p} className="mt-1 flex min-h-9 items-start gap-2 text-[14px]">
              <input type="checkbox" className="mt-1" disabled={ocupado} checked={false} onChange={() => void hacer(inventarioApi.editarUso(u.id, { controles: [...u.controles, p] }), 'Control marcado como implementado.')} />
              <span>{nombreControl(p)}</span>
            </label>
          ))}
        </div>
      ) : (
        <p className="mt-2 text-[13px] text-accent">✓ Tiene los controles que su nivel requiere.</p>
      )}
      <p className={`mt-2 text-[12px] ${u.revision_vencida ? 'text-red-300' : 'text-muted'}`}>
        {u.revisado ? `Revisado el ${u.revisado}` : 'Sin revisión'}
        {u.proxima_revision ? ` · próxima revisión: ${u.proxima_revision}` : ''}
        {u.revision_vencida ? ' · revisión vencida' : ''}
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <select aria-label={`Estado de ${u.nombre}`} value={u.estado} disabled={ocupado} onChange={(e) => void hacer(inventarioApi.editarUso(u.id, { estado: e.target.value as EstadoUso }), 'Estado actualizado.')} className="min-h-10 rounded-full border border-white/15 bg-bg px-3 text-[14px]">
          {ESTADOS_USO.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre}
            </option>
          ))}
        </select>
        <button type="button" disabled={ocupado} onClick={() => void hacer(inventarioApi.editarUso(u.id, { revisado: true }), 'Revisión registrada hoy.')} className={botonSec}>
          Marcar revisado hoy
        </button>
        <button type="button" disabled={ocupado} onClick={() => confirm('¿Borrar este uso del inventario?') && void hacer(inventarioApi.borrarUso(u.id), 'Uso borrado.')} className={`${botonSec} text-red-300`}>
          Borrar
        </button>
      </div>
    </section>
  );
}

function NuevoUso({ ocupado, hacer }: { ocupado: boolean; hacer: Hacer }) {
  const vacio = { nombre: '', herramienta: '', area: '', proposito: '', responsable: '', estado: 'en_uso' as EstadoUso, datos: [] as Dato[], preguntas: [] as Pregunta[], controles: [] as Control[] };
  const [f, setF] = useState(vacio);
  const pon = (k: 'nombre' | 'herramienta' | 'area' | 'proposito' | 'responsable') => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  return (
    <details className={caja}>
      <summary className="min-h-8 cursor-pointer text-[15px] font-medium">+ Registrar un uso de IA</summary>
      <form
        aria-label="Nuevo uso de IA"
        onSubmit={(e) => {
          e.preventDefault();
          void hacer(
            inventarioApi.crearUso({ ...f, preguntas: Object.fromEntries(f.preguntas.map((p) => [p, true])) }),
            'Uso registrado con su clasificación.',
            () => setF(vacio),
          );
        }}
      >
        <input value={f.nombre} onChange={pon('nombre')} maxLength={120} aria-label="Uso" placeholder="Ej.: Resumen de encuestas de satisfacción" className={campo} />
        <input value={f.herramienta} onChange={pon('herramienta')} maxLength={80} aria-label="Herramienta" placeholder="Herramienta (ej.: ChatGPT, Claude, Gemini)" className={campo} />
        <div className="grid grid-cols-2 gap-2">
          <input value={f.area} onChange={pon('area')} maxLength={60} aria-label="Área" placeholder="Área" className={campo} />
          <input value={f.responsable} onChange={pon('responsable')} maxLength={80} aria-label="Responsable" placeholder="Responsable" className={campo} />
        </div>
        <textarea value={f.proposito} onChange={pon('proposito')} maxLength={500} rows={2} aria-label="Para qué se usa" placeholder="Para qué se usa" className={campo} />
        <select value={f.estado} onChange={(e) => setF({ ...f, estado: e.target.value as EstadoUso })} aria-label="Estado" className={campo}>
          {ESTADOS_USO.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre}
            </option>
          ))}
        </select>
        <Marcas titulo="¿Qué datos toca?" opciones={DATOS} valor={f.datos} onCambio={(datos) => setF({ ...f, datos })} />
        <Marcas titulo="Cuestionario de riesgo (marca las que sí)" opciones={PREGUNTAS.map((p) => ({ id: p.id, nombre: p.texto }))} valor={f.preguntas} onCambio={(preguntas) => setF({ ...f, preguntas })} />
        <Marcas titulo="Controles que ya tiene" opciones={CONTROLES} valor={f.controles} onCambio={(controles) => setF({ ...f, controles })} />
        <button type="submit" disabled={ocupado || f.nombre.trim().length < 3 || f.herramienta.trim().length < 2} className={`${boton} mt-3 w-full`}>
          Registrar uso
        </button>
      </form>
    </details>
  );
}

// ── Portafolio ──────────────────────────────────────────────────────────────────────────────────────────────────
function Matriz({ inis }: { inis: Iniciativa[] }) {
  const activas = inis.filter((i) => i.estado !== 'descartado');
  return (
    <figure className={caja} aria-label="Matriz de valor y esfuerzo">
      <div className="relative aspect-square w-full rounded-xl border border-white/10">
        <div className="absolute inset-x-0 top-1/2 border-t border-dashed border-white/10" />
        <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-white/10" />
        <span className="absolute left-2 top-2 text-[11px] text-accent">Ganancias rápidas</span>
        <span className="absolute right-2 top-2 text-[11px] text-muted">Apuestas grandes</span>
        <span className="absolute bottom-2 left-2 text-[11px] text-muted">Menores</span>
        <span className="absolute bottom-2 right-2 text-[11px] text-muted">Evitar</span>
        {activas.map((i, n) => (
          <span
            key={i.id}
            title={i.nombre}
            className="absolute flex h-7 min-w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-accent px-1.5 text-[12px] font-semibold text-bg"
            style={{ left: `${((i.esfuerzo - 0.5) / 5) * 100 + ((n % 3) - 1) * 2}%`, top: `${100 - ((i.valor - 0.5) / 5) * 100 + ((n % 2) - 0.5) * 3}%` }}
          >
            {n + 1}
          </span>
        ))}
      </div>
      <figcaption className="mt-2 flex justify-between text-[12px] text-muted">
        <span>↑ Valor</span>
        <span>Esfuerzo →</span>
      </figcaption>
      {activas.length > 0 && (
        <ol className="mt-2 list-decimal space-y-0.5 pl-5 text-[13px] text-muted">
          {activas.map((i) => (
            <li key={i.id}>{i.nombre}</li>
          ))}
        </ol>
      )}
    </figure>
  );
}

function SeccionPortafolio({ d, ocupado, hacer }: { d: Inventario; ocupado: boolean; hacer: Hacer }) {
  return (
    <>
      <Matriz inis={d.portafolio} />
      {d.portafolio.length === 0 && <p className="mt-4 text-[15px] text-muted">Aún no hay iniciativas. Anota ideas de IA para CAENE y califica su valor y su esfuerzo del 1 al 5.</p>}
      {d.portafolio.map((i) => (
        <TarjetaIni key={i.id} i={i} d={d} ocupado={ocupado} hacer={hacer} />
      ))}
      <NuevaIni d={d} ocupado={ocupado} hacer={hacer} />
    </>
  );
}

function Escala({ etiqueta, valor, onCambio, disabled }: { etiqueta: string; valor: number; onCambio: (v: number) => void; disabled?: boolean }) {
  return (
    <label className="text-[13px] text-muted">
      {etiqueta}{' '}
      <select aria-label={etiqueta} value={valor} disabled={disabled} onChange={(e) => onCambio(Number(e.target.value))} className="ml-1 min-h-9 rounded-lg border border-white/15 bg-bg px-2 text-[14px] text-ink">
        {[1, 2, 3, 4, 5].map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
}

function TarjetaIni({ i, d, ocupado, hacer }: { i: Iniciativa; d: Inventario; ocupado: boolean; hacer: Hacer }) {
  const q = CUADRANTE[i.cuadrante];
  const editar = (b: Partial<Iniciativa>, ok = 'Iniciativa actualizada.') => void hacer(inventarioApi.editarIni(i.id, b), ok);
  return (
    <section aria-label={i.nombre} className={`${caja} ${i.estado === 'descartado' ? 'opacity-60' : ''}`}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-[17px] font-semibold leading-snug">{i.nombre}</h3>
        <span className="shrink-0 rounded-full border border-accent/40 px-2 py-0.5 text-[12px] font-semibold text-accent">{q.nombre}</span>
      </div>
      <p className="mt-0.5 text-[13px] text-muted">{q.idea}</p>
      {i.problema && <p className="mt-1 text-[14px]">{i.problema}</p>}
      {i.metrica && <p className="mt-1 text-[13px] text-muted">Se medirá: {i.metrica}</p>}
      <div className="mt-3 flex flex-wrap gap-3">
        <Escala etiqueta="Valor" valor={i.valor} disabled={ocupado} onCambio={(valor) => editar({ valor })} />
        <Escala etiqueta="Esfuerzo" valor={i.esfuerzo} disabled={ocupado} onCambio={(esfuerzo) => editar({ esfuerzo })} />
        <select aria-label={`Estado de ${i.nombre}`} value={i.estado} disabled={ocupado} onChange={(e) => editar({ estado: e.target.value as Iniciativa['estado'] })} className="min-h-9 rounded-lg border border-white/15 bg-bg px-2 text-[14px]">
          {ESTADOS_INI.map((e) => (
            <option key={e.id} value={e.id}>
              {e.nombre}
            </option>
          ))}
        </select>
      </div>
      <div className="mt-2 grid gap-2">
        <select aria-label={`Uso del inventario de ${i.nombre}`} value={i.uso_id ?? ''} disabled={ocupado} onChange={(e) => editar({ uso_id: e.target.value ? Number(e.target.value) : null }, 'Enlace guardado.')} className={campo}>
          <option value="">Sin uso del inventario</option>
          {d.inventario.map((u) => (
            <option key={u.id} value={u.id}>
              Uso: {u.nombre}
            </option>
          ))}
        </select>
        <select aria-label={`Caso medido de ${i.nombre}`} value={i.caso_id ?? ''} disabled={ocupado} onChange={(e) => editar({ caso_id: e.target.value ? Number(e.target.value) : null }, 'Enlace guardado.')} className={campo}>
          <option value="">Sin caso medido</option>
          {d.casos.map((c) => (
            <option key={c.id} value={c.id}>
              Caso: {c.nombre}
            </option>
          ))}
        </select>
      </div>
      {i.caso_id && (
        <Link to="/mostrar/laboratorio" className="mt-2 inline-block text-[13px] text-accent">
          Ver el caso en el Laboratorio →
        </Link>
      )}
      <div className="mt-2">
        <button type="button" disabled={ocupado} onClick={() => confirm('¿Borrar esta iniciativa?') && void hacer(inventarioApi.borrarIni(i.id), 'Iniciativa borrada.')} className={`${botonSec} text-red-300`}>
          Borrar
        </button>
      </div>
    </section>
  );
}

function NuevaIni({ d, ocupado, hacer }: { d: Inventario; ocupado: boolean; hacer: Hacer }) {
  const vacio = { nombre: '', problema: '', metrica: '', responsable: '', valor: 3, esfuerzo: 3, uso_id: '', caso_id: '' };
  const [f, setF] = useState(vacio);
  return (
    <details className={caja}>
      <summary className="min-h-8 cursor-pointer text-[15px] font-medium">+ Agregar iniciativa</summary>
      <form
        aria-label="Nueva iniciativa"
        onSubmit={(e) => {
          e.preventDefault();
          void hacer(
            inventarioApi.crearIni({
              nombre: f.nombre,
              problema: f.problema || null,
              metrica: f.metrica || null,
              responsable: f.responsable || null,
              valor: f.valor,
              esfuerzo: f.esfuerzo,
              uso_id: f.uso_id ? Number(f.uso_id) : null,
              caso_id: f.caso_id ? Number(f.caso_id) : null,
            }),
            'Iniciativa agregada al portafolio.',
            () => setF(vacio),
          );
        }}
      >
        <input value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} maxLength={120} aria-label="Iniciativa" placeholder="Ej.: Automatizar el informe de cada evento" className={campo} />
        <textarea value={f.problema} onChange={(e) => setF({ ...f, problema: e.target.value })} maxLength={500} rows={2} aria-label="Problema que resuelve" placeholder="Qué problema resuelve" className={campo} />
        <input value={f.metrica} onChange={(e) => setF({ ...f, metrica: e.target.value })} maxLength={200} aria-label="Cómo se medirá" placeholder="Cómo se medirá (ej.: horas por informe)" className={campo} />
        <div className="mt-2 flex gap-4">
          <Escala etiqueta="Valor (1 a 5)" valor={f.valor} onCambio={(valor) => setF({ ...f, valor })} />
          <Escala etiqueta="Esfuerzo (1 a 5)" valor={f.esfuerzo} onCambio={(esfuerzo) => setF({ ...f, esfuerzo })} />
        </div>
        <select value={f.uso_id} onChange={(e) => setF({ ...f, uso_id: e.target.value })} aria-label="Uso del inventario" className={campo}>
          <option value="">Sin uso del inventario</option>
          {d.inventario.map((u) => (
            <option key={u.id} value={u.id}>
              {u.nombre}
            </option>
          ))}
        </select>
        <select value={f.caso_id} onChange={(e) => setF({ ...f, caso_id: e.target.value })} aria-label="Caso medido" className={campo}>
          <option value="">Sin caso medido</option>
          {d.casos.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
        <button type="submit" disabled={ocupado || f.nombre.trim().length < 3} className={`${boton} mt-3 w-full`}>
          Agregar iniciativa
        </button>
      </form>
    </details>
  );
}
