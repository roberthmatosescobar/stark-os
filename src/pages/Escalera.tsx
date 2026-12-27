// 0.63 Autodiagnóstico de la Escalera de la IA (Mostrar › Escalera). Solo para ti: necesita tu sesión.
// Respondes 12 preguntas sobre una empresa y ves su peldaño, la baranda que le falta y sus 3 próximos pasos.
// Las respuestas viven solo en esta pantalla: no se envían ni se guardan.
import { useEffect, useMemo, useState } from 'react';
import { Link } from '../lib/router';
import { ApiError } from '../lib/api';
import { escaleraApi } from '../lib/escalera';
import { diagnosticar, type Contenido, type EstadoBaranda, type Respuesta } from '../lib/escalera-calculo';

const caja = 'mt-4 rounded-2xl border border-white/10 bg-surface p-4';
const h2 = 'text-[12px] font-semibold uppercase tracking-[0.14em] text-muted';
const OPCIONES: { v: Respuesta; t: string }[] = [
  { v: 'si', t: 'Sí' },
  { v: 'parte', t: 'En parte' },
  { v: 'no', t: 'No' },
];
const BARANDA: Record<EstadoBaranda, { icono: string; texto: string }> = {
  firme: { icono: '●', texto: 'Firme' },
  parcial: { icono: '◑', texto: 'Parcial' },
  falta: { icono: '○', texto: 'Falta' },
};

export function Escalera() {
  const [c, setC] = useState<Contenido | null>(null);
  const [estado, setEstado] = useState<'cargando' | 'ok' | 'sin_contenido' | 'sin_sesion' | 'error'>('cargando');
  const [empresa, setEmpresa] = useState('');
  const [resp, setResp] = useState<Record<string, Respuesta>>({});
  useEffect(() => {
    escaleraApi
      .ver()
      .then((x) => (x.contenido ? (setC(x.contenido), setEstado('ok')) : setEstado('sin_contenido')))
      .catch((e) => setEstado(e instanceof ApiError && e.status === 401 ? 'sin_sesion' : 'error'));
  }, []);
  const d = useMemo(() => (c ? diagnosticar(c, resp) : null), [c, resp]);
  const faltan = c ? c.preguntas.filter((q) => !resp[q.id]).length : 0;
  const grupos = c
    ? [
        ...c.peldanos.map((p) => ({ eje: `p${p.n}`, titulo: `Peldaño ${p.n} · ${p.nombre}` })),
        ...c.barandas.map((b) => ({ eje: b.id, titulo: `Baranda ${b.id} · ${b.nombre}` })),
      ]
    : [];
  const reiniciar = () => (setResp({}), setEmpresa(''));

  return (
    <>
      <header className="pt-6">
        <Link to="/mostrar" className="text-[14px] text-accent">
          ← Mostrar
        </Link>
        <h1 className="mt-2 font-display text-[32px] font-semibold leading-tight">Escalera de la IA</h1>
        <p className="mt-1 text-muted">Autodiagnóstico de una empresa: en qué peldaño está, qué baranda le falta y qué hacer después. Solo se sube con evidencia.</p>
        <p className="mt-2 text-[13px] text-muted">Nada se guarda ni se envía: al salir de esta pantalla las respuestas se borran.</p>
      </header>
      {estado === 'sin_sesion' && (
        <p className="mt-5 text-[15px] text-muted">
          La Escalera es privada.{' '}
          <Link to="/perfil" className="text-accent">
            Entra con tu passkey
          </Link>
          .
        </p>
      )}
      {estado === 'sin_contenido' && <p className="mt-5 text-[15px] text-muted">El contenido de la Escalera todavía no está cargado en tu base privada.</p>}
      {estado === 'error' && <p className="mt-5 text-[15px] text-muted">No se pudo cargar la Escalera.</p>}
      {c && (
        <>
          <p className="mt-3 inline-block rounded-full border border-white/15 px-3 py-1 text-[12px] text-muted">Versión {c.version} · por validar con el Índice</p>
          <label className="mt-4 block text-[14px]">
            Empresa que diagnosticas (opcional, no se guarda)
            <input value={empresa} onChange={(e) => setEmpresa(e.target.value)} maxLength={80} className="mt-1 w-full rounded-xl border border-white/15 bg-bg px-3 py-2 text-[15px]" />
          </label>
          {grupos.map((g) => (
            <section key={g.eje} aria-label={g.titulo} className={caja}>
              <h2 className={h2}>{g.titulo}</h2>
              {c.preguntas
                .filter((q) => q.eje === g.eje)
                .map((q) => (
                  <fieldset key={q.id} className="mt-3">
                    <legend className="text-[15px]">{q.texto}</legend>
                    <div className="mt-2 flex gap-2">
                      {OPCIONES.map((o) => (
                        <label
                          key={o.v}
                          className={`flex min-h-10 flex-1 cursor-pointer items-center justify-center rounded-full border text-[14px] focus-within:ring-2 focus-within:ring-accent ${resp[q.id] === o.v ? 'border-accent bg-accent text-bg' : 'border-white/15'}`}
                        >
                          <input type="radio" name={q.id} value={o.v} checked={resp[q.id] === o.v} onChange={() => setResp((r) => ({ ...r, [q.id]: o.v }))} className="sr-only" />
                          {o.t}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                ))}
            </section>
          ))}
          <section aria-label="Resultado" aria-live="polite" className={caja}>
            <h2 className={h2}>Resultado{empresa.trim() ? ` · ${empresa.trim()}` : ''}</h2>
            {!d && <p className="mt-2 text-[15px] text-muted">{faltan === 1 ? 'Falta 1 respuesta.' : `Faltan ${faltan} respuestas.`}</p>}
            {d && (
              <>
                <p className="mt-2 font-display text-[24px] font-semibold">
                  {d.peldano === 0 ? 'Antes del peldaño 1' : `Peldaño ${d.peldano} · ${c.peldanos[d.peldano - 1].nombre}`}
                </p>
                <p className="mt-1 text-[14px] text-muted">
                  {d.peldano === 0 ? c.peldanos[0].descripcion : c.peldanos[d.peldano - 1].descripcion}
                </p>
                {d.peldano < 4 && (
                  <p className="mt-2 text-[14px]">
                    Para llegar al peldaño {d.peldano + 1}: {c.peldanos[d.peldano].paso}
                  </p>
                )}
                <ul className="mt-3 space-y-1 text-[15px]">
                  {d.barandas.map((b) => (
                    <li key={b.id}>
                      <span aria-hidden="true">{BARANDA[b.estado].icono}</span> Baranda {b.id} · {c.barandas.find((x) => x.id === b.id)?.nombre}: {BARANDA[b.estado].texto}
                    </li>
                  ))}
                </ul>
                {d.alerta && <p className="mt-3 rounded-xl border border-amber-300/40 px-3 py-2 text-[14px] text-amber-200">⚠ {d.alerta}</p>}
                <h3 className="mt-4 text-[14px] font-semibold">Próximos 3 pasos</h3>
                <ol className="mt-1 list-decimal space-y-1 pl-5 text-[15px]">
                  {d.pasos.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ol>
              </>
            )}
            <button type="button" onClick={reiniciar} className="mt-4 min-h-10 rounded-full border border-white/15 px-4 text-[14px]">
              Empezar otra empresa
            </button>
          </section>
          <p className="mt-4 text-[12px] text-muted">Base: modelo de madurez de MIT CISR, McKinsey State of AI y Gartner. Lo propio: pruebas de paso y barandas atadas a la ley peruana (Ley 31814 y su reglamento, Ley 29733).</p>
        </>
      )}
    </>
  );
}
