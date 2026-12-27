// 0.53 Ritmo diario › ajustes: tu rutina de mañana, la hora del briefing, tu disponibilidad real y la agenda del iPhone.
import { useEffect, useState } from 'react';
import { Link } from '../lib/router';
import { ApiError } from '../lib/api';
import { DIAS, ritmoApi, type Bloque, type Presupuesto, type Ritmo } from '../lib/ritmo';

const caja = 'mt-5 rounded-2xl border border-white/10 bg-surface p-4';
const h2 = 'text-[12px] font-semibold uppercase tracking-[0.14em] text-muted';
const campo = 'min-h-11 rounded-xl border border-white/15 bg-bg px-3 text-[15px]';

function EditorBloque({ nombre, valor, cambiar, conDesde }: { nombre: string; valor: Bloque; cambiar: (b: Bloque) => void; conDesde?: boolean }) {
  const alternar = (d: number) => cambiar({ ...valor, dias: valor.dias.includes(d) ? valor.dias.filter((x) => x !== d) : [...valor.dias, d].sort() });
  return (
    <fieldset className="mt-3">
      <legend className="text-[15px] font-medium">{nombre}</legend>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {DIAS.map((d, i) => (
          <button key={d} type="button" aria-pressed={valor.dias.includes(i)} onClick={() => alternar(i)} className={`min-h-10 min-w-11 rounded-full px-2 text-[14px] ${valor.dias.includes(i) ? 'bg-accent font-semibold text-bg' : 'border border-white/15 text-muted'}`}>
            {d}
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[14px]">
        <input type="time" aria-label={`${nombre}: inicio`} value={valor.inicio} onChange={(e) => cambiar({ ...valor, inicio: e.target.value })} className={campo} />
        <span className="text-muted">a</span>
        <input type="time" aria-label={`${nombre}: fin`} value={valor.fin} onChange={(e) => cambiar({ ...valor, fin: e.target.value })} className={campo} />
        {conDesde && (
          <label className="flex items-center gap-2 text-muted">
            desde
            <input type="date" aria-label={`${nombre}: desde`} value={valor.desde ?? ''} onChange={(e) => cambiar({ ...valor, desde: e.target.value || undefined })} className={campo} />
          </label>
        )}
      </div>
    </fieldset>
  );
}

export function AjustesRitmo() {
  const [r, setR] = useState<Ritmo | null>(null);
  const [error, setError] = useState('');
  const [aviso, setAviso] = useState('');
  const [hora, setHora] = useState('08:00');
  const [cierre, setCierre] = useState('23:30');
  const [avisos, setAvisos] = useState<Presupuesto>({ max: 8, silencioInicio: '00:00', silencioFin: '07:00' });
  const [disp, setDisp] = useState<Ritmo['ajustes']['disponibilidad'] | null>(null);
  const [pasos, setPasos] = useState<{ titulo: string; minutos: number }[]>([]);
  const cargar = (d: Ritmo) => {
    setR(d);
    setHora(d.ajustes.hora_briefing);
    setCierre(d.ajustes.hora_cierre ?? '23:30');
    if (d.ajustes.avisos) setAvisos(d.ajustes.avisos);
    setDisp(d.ajustes.disponibilidad);
    setPasos(d.rutina.pasos.map((p) => ({ titulo: p.titulo, minutos: p.minutos })));
  };
  useEffect(() => {
    ritmoApi.estado().then(cargar).catch((e) => setError(e instanceof ApiError && e.status === 401 ? 'Tu ritmo diario es privado. Entra con tu passkey desde Perfil.' : 'No se pudo cargar.'));
  }, []);
  const guardar = (p: Promise<Ritmo>, ok: string) =>
    p.then((d) => (cargar(d), setAviso(ok))).catch((e) => setAviso(e instanceof ApiError ? e.message : 'No se pudo guardar.'));

  const volver = (
    <Link to="/explorar" className="text-[14px] text-accent">
      ← Personal
    </Link>
  );
  if (error || !r || !disp)
    return (
      <header className="pt-6">
        {volver}
        <h1 className="mt-2 font-display text-[34px] font-semibold">Ritmo diario</h1>
        <p className="mt-2 text-muted">{error || 'Cargando…'}</p>
      </header>
    );

  return (
    <>
      <header className="pb-1 pt-6">
        {volver}
        <h1 className="mt-2 font-display text-[34px] font-semibold leading-tight">Ritmo diario</h1>
        <p className="mt-1 text-muted">Tu mañana, tu briefing, tus horarios reales y la agenda en tu iPhone.</p>
      </header>
      {aviso && (
        <p role="status" className="mt-3 text-[14px] text-accent">
          {aviso}
        </p>
      )}

      <section aria-label="Rutina de mañana" className={caja}>
        <h2 className={h2}>Rutina de mañana</h2>
        <ol className="mt-2 space-y-2">
          {pasos.map((p, i) => (
            <li key={i} className="flex items-center gap-2">
              <input value={p.titulo} maxLength={80} aria-label={`Paso ${i + 1}`} onChange={(e) => setPasos(pasos.map((x, j) => (j === i ? { ...x, titulo: e.target.value } : x)))} className={`${campo} min-w-0 flex-1`} />
              <input type="number" min={0} max={180} value={p.minutos} aria-label={`Minutos del paso ${i + 1}`} onChange={(e) => setPasos(pasos.map((x, j) => (j === i ? { ...x, minutos: Number(e.target.value) } : x)))} className={`${campo} w-20`} />
              <button type="button" aria-label={`Quitar paso ${i + 1}`} onClick={() => setPasos(pasos.filter((_, j) => j !== i))} className="min-h-11 min-w-11 text-muted">
                ✕
              </button>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex gap-2">
          {pasos.length < 12 && (
            <button type="button" onClick={() => setPasos([...pasos, { titulo: '', minutos: 0 }])} className="min-h-11 rounded-full border border-white/15 px-4 text-[14px]">
              Añadir paso
            </button>
          )}
          <button type="button" onClick={() => guardar(ritmoApi.ajustes({ rutina: pasos }), 'Rutina guardada.')} className="min-h-11 rounded-full bg-accent px-4 text-[14px] font-semibold text-bg">
            Guardar rutina
          </button>
        </div>
      </section>

      <section aria-label="Horarios" className={caja}>
        <h2 className={h2}>Horarios</h2>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[14px]">
          <label className="flex items-center gap-2">
            Despertar
            <input type="time" value={disp.despertar} onChange={(e) => setDisp({ ...disp, despertar: e.target.value })} className={campo} />
          </label>
          <label className="flex items-center gap-2">
            Dormir
            <input type="time" value={disp.dormir} onChange={(e) => setDisp({ ...disp, dormir: e.target.value })} className={campo} />
          </label>
          <label className="flex items-center gap-2">
            Briefing
            <input type="time" value={hora} onChange={(e) => setHora(e.target.value)} className={campo} />
          </label>
          <label className="flex items-center gap-2">
            Cierre
            <input type="time" value={cierre} onChange={(e) => setCierre(e.target.value)} className={campo} />
          </label>
        </div>
        <EditorBloque nombre="CAENE" valor={disp.caene} cambiar={(caene) => setDisp({ ...disp, caene })} />
        <EditorBloque nombre="Universidad" valor={disp.universidad} cambiar={(universidad) => setDisp({ ...disp, universidad })} conDesde />
        <p className="mt-2 text-[13px] text-muted">Con esto se calculan tus horas libres de cada día. La universidad cuenta solo desde la fecha que pongas.</p>
        <button type="button" onClick={() => guardar(ritmoApi.ajustes({ hora_briefing: hora, hora_cierre: cierre, disponibilidad: disp }), 'Horarios guardados.')} className="mt-3 min-h-11 rounded-full bg-accent px-4 text-[14px] font-semibold text-bg">
          Guardar horarios
        </button>
      </section>

      <section aria-label="Presupuesto de avisos" className={caja}>
        <h2 className={h2}>Presupuesto de avisos</h2>
        <p className="mt-2 text-[14px] text-muted">
          Los recordatorios de ARC con hora, el briefing y el cierre siempre llegan. El resto respeta tu máximo diario y tus horas de silencio; lo que no cabe llega junto en el siguiente briefing.
        </p>
        <p className="mt-2 text-[14px]">
          Hoy: {r.avisos_hoy?.enviado ?? 0} enviados{r.avisos_hoy?.guardado ? ` · ${r.avisos_hoy.guardado} guardados para el briefing` : ''}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[14px]">
          <label className="flex items-center gap-2">
            Máximo al día
            <input type="number" min={1} max={30} value={avisos.max} onChange={(e) => setAvisos({ ...avisos, max: Number(e.target.value) })} className={`${campo} w-20`} />
          </label>
          <label className="flex items-center gap-2">
            Silencio de
            <input type="time" value={avisos.silencioInicio} onChange={(e) => setAvisos({ ...avisos, silencioInicio: e.target.value })} className={campo} />
          </label>
          <label className="flex items-center gap-2">
            a
            <input type="time" value={avisos.silencioFin} onChange={(e) => setAvisos({ ...avisos, silencioFin: e.target.value })} className={campo} />
          </label>
        </div>
        <button type="button" onClick={() => guardar(ritmoApi.ajustes({ avisos }), 'Presupuesto de avisos guardado.')} className="mt-3 min-h-11 rounded-full bg-accent px-4 text-[14px] font-semibold text-bg">
          Guardar avisos
        </button>
      </section>

      <section aria-label="Agenda en tu iPhone" className={caja}>
        <h2 className={h2}>Agenda en tu iPhone</h2>
        <p className="mt-2 text-[14px] text-muted">Tus pendientes de ARC, publicaciones, convocatorias y charlas en el Calendario del iPhone. Se actualiza solo.</p>
        <p className="mt-2 break-all rounded-xl bg-bg/60 p-3 text-[13px]">{r.calendario_url}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => navigator.clipboard?.writeText(r.calendario_url).then(() => setAviso('Enlace copiado.'), () => setAviso('Cópialo a mano.'))}
            className="min-h-11 rounded-full bg-accent px-4 text-[14px] font-semibold text-bg"
          >
            Copiar enlace
          </button>
          <button type="button" onClick={() => guardar(ritmoApi.renovarCalendario(), 'Enlace renovado. Vuelve a suscribirte con el nuevo.')} className="min-h-11 rounded-full border border-white/15 px-4 text-[14px]">
            Renovar enlace
          </button>
        </div>
        <ol className="mt-3 list-decimal space-y-1 pl-5 text-[14px] text-muted">
          <li>Copia el enlace.</li>
          <li>En el iPhone: Ajustes › Calendario › Cuentas › Añadir cuenta › Otra.</li>
          <li>Toca «Añadir calendario suscrito», pega el enlace y guarda.</li>
        </ol>
        <p className="mt-2 text-[13px] text-muted">El enlace es privado: no lo compartas. Si se filtra, renuévalo.</p>
      </section>
    </>
  );
}
