// 0.43 Revisión semanal: tu semana en una sola vista, solo con cifras medidas (lunes a domingo, hora de Lima).
import { useEffect, useState, type ReactNode } from "react";
import { api, ApiError } from "../lib/api";
import { Link } from "../lib/router";
import { dinero, fechaCorta } from "../lib/argos";

type Por = Record<
  string,
  {
    atrasados: number;
    criticos: number;
    por_vencer: number;
    sin_respuesta: number;
  }
>;
export interface RevisionSemanal {
  semana: { desde: string; hasta: string };
  estudio: {
    executive: number;
    ia: number;
    ingles: number;
    anterior: { executive: number; ia: number; ingles: number };
  };
  finanzas: {
    gastos: number;
    ingresos: number;
    categorias: { nombre: string; monto: number }[];
    gastos_anterior: number;
  };
  productividad: {
    arc_completados: number;
    enfoque_min: number;
    sesiones_lectura: number;
    entrenos?: number;
    series_entreno?: number;
  };
  caene: {
    cobrado: { moneda: string; monto: number; evidencias: number }[];
    cobros_por_confirmar: number;
    emitidas: { moneda: string; monto: number; facturas: number }[];
    por_hacer: number;
    por_responsable: Por;
  };
  brujula?: {
    frentes: { id: string; minutos: number; acciones: number }[];
    sin_frente_min: number;
    ingles: { minutos: number; plan: number };
    alertas: string[];
  };
}

const NOMBRE_FRENTE: Record<string, string> = {
  competencia: "Competencia",
  prueba: "Prueba",
  pensamiento: "Pensamiento propio",
  presencia: "Presencia",
  escenario: "Escenario y docencia",
  red: "Red y validación",
  trayectoria: "Trayectoria ejecutiva",
};

/** Brújula: barras horizontales de tiempo por frente, con las acciones al lado y las alertas arriba. */
function Brujula({ b }: { b: NonNullable<RevisionSemanal["brujula"]> }) {
  const max = Math.max(1, ...b.frentes.map((f) => f.minutos));
  return (
    <Bloque titulo="Brújula · en qué frentes se fue tu semana">
      {b.alertas.length > 0 && (
        <ul className="mt-2 space-y-1" aria-label="Alertas">
          {b.alertas.map((a) => (
            <li key={a} className="text-[14px]" style={{ color: "var(--arc-p3)" }}>
              ⚠ {a}
            </li>
          ))}
        </ul>
      )}
      <table className="mt-3 w-full text-[14px]">
        <caption className="sr-only">Minutos y acciones por frente</caption>
        <thead className="sr-only">
          <tr>
            <th>Frente</th>
            <th>Tiempo</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          {b.frentes.map((f) => (
            <tr key={f.id}>
              <th scope="row" className="w-[42%] py-1.5 pr-2 text-left font-normal">
                {NOMBRE_FRENTE[f.id] ?? f.id}
              </th>
              <td className="py-1.5">
                <div className="flex items-center gap-2">
                  <div className="h-2.5 flex-1 rounded-full bg-white/5">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${(f.minutos / max) * 100}%`, minWidth: f.minutos ? 4 : 0 }} />
                  </div>
                  <span className="w-16 text-right tabular-nums text-muted">{f.minutos ? horas(f.minutos) : "—"}</span>
                </div>
              </td>
              <td className="w-20 py-1.5 text-right tabular-nums text-muted">
                {f.acciones ? `${f.acciones} acc.` : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-[12px] text-muted">
        Tiempo: enfoque con Pomodoro e inglés. Acciones: pendientes completados, logros, piezas publicadas, charlas y mediciones de casos.
        {b.sin_frente_min ? ` ${horas(b.sin_frente_min)} de enfoque sin frente: etiqueta tus pendientes para verlos aquí.` : ""}
      </p>
    </Bloque>
  );
}

const sumarDias = (f: string, n: number) =>
  new Date(Date.parse(`${f}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const horas = (m: number) =>
  m >= 60
    ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim()
    : `${m} min`;
const cambio = (ahora: number, antes: number, menosEsMejor = false) => {
  if (!antes) return null;
  const d = Math.round(((ahora - antes) / antes) * 100);
  if (!d) return "igual que la semana anterior";
  const bueno = menosEsMejor ? d < 0 : d > 0;
  return (
    <span
      style={{ color: bueno ? "var(--arc-p1, #8fbf9f)" : "var(--arc-p3)" }}
    >{`${d > 0 ? "+" : ""}${d} % vs. la semana anterior`}</span>
  );
};

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section
      aria-label={titulo}
      className="mt-4 rounded-2xl border border-white/10 bg-surface p-4"
    >
      <h2 className="text-[12px] font-semibold uppercase tracking-[0.14em] text-muted">
        {titulo}
      </h2>
      {children}
    </section>
  );
}

function Cifra({
  etiqueta,
  valor,
  nota,
}: {
  etiqueta: string;
  valor: string;
  nota?: ReactNode;
}) {
  return (
    <div className="py-2">
      <p className="text-[13px] text-muted">{etiqueta}</p>
      <p className="text-[24px] font-bold tabular-nums">{valor}</p>
      {nota ? <p className="text-[12px] text-muted">{nota}</p> : null}
    </div>
  );
}

export function Revision() {
  const [semana, setSemana] = useState<string | null>(
    new URLSearchParams(window.location.search).get("semana"),
  );
  const [r, setR] = useState<RevisionSemanal | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setErr(null);
    void api
      .get<RevisionSemanal>(
        `/api/private/revision${semana ? `?semana=${semana}` : ""}`,
      )
      .then(setR)
      .catch((e) =>
        setErr(
          e instanceof ApiError && e.status === 401
            ? "Tu revisión es privada: entra con tu passkey desde Perfil."
            : "No se pudo cargar la revisión.",
        ),
      );
  }, [semana]);
  const ir = (dias: number) => r && setSemana(sumarDias(r.semana.desde, dias));
  const equipo = r
    ? Object.entries(r.caene.por_responsable).sort(
        (a, b) =>
          b[1].sin_respuesta +
          b[1].criticos -
          (a[1].sin_respuesta + a[1].criticos),
      )
    : [];
  return (
    <>
      <header className="pt-6">
        <p className="text-[13px] text-muted">
          {r
            ? `Del ${fechaCorta(r.semana.desde)} al ${fechaCorta(r.semana.hasta)}`
            : " "}
        </p>
        <h1 className="mt-1 font-display text-[40px] font-semibold leading-none">
          Revisión semanal
        </h1>
        <p className="mt-2 text-[15px] text-muted">
          Solo lo que STARK OS registró. Lo que no se midió no aparece.
        </p>
        <div className="mt-3 flex gap-2">
          <button
            type="button"
            onClick={() => ir(-7)}
            className="min-h-11 rounded-full border border-white/15 px-4 text-[14px]"
          >
            ← Semana anterior
          </button>
          <button
            type="button"
            onClick={() => ir(7)}
            className="min-h-11 rounded-full border border-white/15 px-4 text-[14px]"
          >
            Siguiente →
          </button>
        </div>
      </header>
      {err ? <p className="mt-4 text-[15px]">{err}</p> : null}
      {r ? (
        <>
          {r.brujula && <Brujula b={r.brujula} />}
          <Bloque titulo="CAENE">
            <div className="grid grid-cols-2 gap-x-4">
              <Cifra
                etiqueta="Cobrado con evidencia"
                valor={
                  r.caene.cobrado.length
                    ? r.caene.cobrado
                        .map((c) => dinero(c.monto, c.moneda, false))
                        .join(" + ")
                    : "—"
                }
                nota={
                  r.caene.cobros_por_confirmar
                    ? `${r.caene.cobros_por_confirmar} por confirmar`
                    : undefined
                }
              />
              <Cifra
                etiqueta="Facturado"
                valor={
                  r.caene.emitidas.length
                    ? r.caene.emitidas
                        .map((e) => dinero(e.monto, e.moneda, false))
                        .join(" + ")
                    : "—"
                }
                nota={
                  r.caene.emitidas.length
                    ? `${r.caene.emitidas.reduce((a, e) => a + e.facturas, 0)} facturas`
                    : undefined
                }
              />
            </div>
            {r.caene.por_hacer ? (
              <p
                className="mt-1 text-[14px]"
                style={{ color: "var(--arc-p3)" }}
              >
                {r.caene.por_hacer} pago(s) o plazo(s) por hacer
              </p>
            ) : null}
            {equipo.length ? (
              <ul className="mt-2 divide-y divide-white/5 text-[14px]">
                {equipo.map(([n, x]) => (
                  <li key={n} className="flex justify-between py-1.5">
                    <span>{n}</span>
                    <span className="text-muted">
                      {[
                        x.criticos ? `${x.criticos} críticos` : "",
                        x.atrasados ? `${x.atrasados} atrasados` : "",
                        x.sin_respuesta
                          ? `${x.sin_respuesta} sin respuesta`
                          : "",
                      ]
                        .filter(Boolean)
                        .join(" · ") || "al día"}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <Link
              to="/argos"
              className="mt-2 inline-flex min-h-11 items-center text-[14px] font-medium text-accent"
            >
              Abrir ARGOS →
            </Link>
          </Bloque>

          <Bloque titulo="Finanzas · REACTOR">
            <div className="grid grid-cols-2 gap-x-4">
              <Cifra
                etiqueta="Gastos"
                valor={dinero(r.finanzas.gastos, "PEN", false)}
                nota={
                  cambio(r.finanzas.gastos, r.finanzas.gastos_anterior, true) ??
                  undefined
                }
              />
              <Cifra
                etiqueta="Ingresos"
                valor={dinero(r.finanzas.ingresos, "PEN", false)}
              />
            </div>
            {r.finanzas.categorias.length ? (
              <ul className="mt-1 text-[14px]">
                {r.finanzas.categorias.map((c) => (
                  <li key={c.nombre} className="flex justify-between py-1">
                    <span>{c.nombre}</span>
                    <span className="tabular-nums text-muted">
                      {dinero(c.monto, "PEN", false)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-[14px] text-muted">
                Sin gastos registrados esta semana.
              </p>
            )}
          </Bloque>

          <Bloque titulo="Academias · tiempo real">
            <div className="grid grid-cols-3 gap-x-3">
              <Cifra
                etiqueta="Executive"
                valor={horas(r.estudio.executive)}
                nota={
                  cambio(r.estudio.executive, r.estudio.anterior.executive) ??
                  undefined
                }
              />
              <Cifra
                etiqueta="IA"
                valor={horas(r.estudio.ia)}
                nota={cambio(r.estudio.ia, r.estudio.anterior.ia) ?? undefined}
              />
              <Cifra
                etiqueta="Inglés"
                valor={horas(r.estudio.ingles)}
                nota={
                  cambio(r.estudio.ingles, r.estudio.anterior.ingles) ??
                  undefined
                }
              />
            </div>
          </Bloque>

          <Bloque titulo="Productividad">
            <div className="grid grid-cols-3 gap-x-3">
              <Cifra
                etiqueta="Pendientes hechos"
                valor={String(r.productividad.arc_completados)}
              />
              <Cifra
                etiqueta="Enfoque"
                valor={horas(r.productividad.enfoque_min)}
              />
              <Cifra
                etiqueta="Lectura"
                valor={`${r.productividad.sesiones_lectura} ses.`}
              />
              <Cifra
                etiqueta="Entrenos (MARK)"
                valor={String(r.productividad.entrenos ?? 0)}
              />
              <Cifra
                etiqueta="Series hechas"
                valor={String(r.productividad.series_entreno ?? 0)}
              />
            </div>
          </Bloque>
        </>
      ) : null}
    </>
  );
}
