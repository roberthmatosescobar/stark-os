// Repaso diario unificado (0.40): una sola cola con las tarjetas de Executive (SEA), IA (SAI) e inglés,
// y el acceso al repaso de CHRONOS. También «Empezar de cero»: archiva el progreso de las academias elegidas.
import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { inglesApi } from '../lib/ingles';
import { Link } from '../lib/router';

interface TarjetaAc {
  id: string;
  clase_id: string;
  frente: string;
  reverso: string;
  paso: number;
  vence: string;
}
interface Datos {
  hoy: string;
  tarjetas: TarjetaAc[];
  por_academia: { SEA: number; SAI: number; ENG: number; CHRONOS: number };
  proxima: string | null;
  programadas: number;
}
type Item = { tipo: 'ac'; t: TarjetaAc } | { tipo: 'eng'; t: { id: string; leccion_id: string; es: string } };

const NOMBRE: Record<string, string> = { SEA: 'Executive', SAI: 'IA', ENG: 'Inglés' };

export function Repaso() {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [cola, setCola] = useState<Item[]>([]);
  const [error, setError] = useState('');
  const [hechas, setHechas] = useState(0);
  const cargar = async () => {
    try {
      const [d, p] = await Promise.all([api.get<Datos>('/api/private/aula/repaso'), inglesApi.practica().catch(() => null)]);
      setDatos(d);
      // Intercaladas: alternar academias ayuda a recordar mejor que repasar por bloques.
      const ac: Item[] = d.tarjetas.map((t) => ({ tipo: 'ac', t }));
      const en: Item[] = (p?.tarjetas ?? []).map((t) => ({ tipo: 'eng', t }));
      const mezcla: Item[] = [];
      for (let i = 0; i < Math.max(ac.length, en.length); i++) {
        if (ac[i]) mezcla.push(ac[i]);
        if (en[i]) mezcla.push(en[i]);
      }
      setCola(mezcla);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No pude cargar el repaso.');
    }
  };
  useEffect(() => {
    void cargar();
  }, []);
  const siguiente = (repetir?: Item) => {
    setHechas((h) => h + 1);
    setCola((c) => (repetir ? [...c.slice(1), repetir] : c.slice(1)));
  };
  const actual = cola[0];

  return (
    <div data-testid="repaso">
      <div className="flex items-center justify-between pt-4">
        <Link to="/explorar" className="text-[14px] text-accent">
          ← Mi espacio
        </Link>
        <span className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Repaso diario</span>
      </div>
      <h1 className="mt-3 font-display text-[30px] font-semibold leading-tight">Repaso de hoy</h1>
      <p className="mt-1 text-[14px] text-muted">Executive, IA e inglés en una sola cola. Responde antes de voltear: recordar es lo que fija.</p>
      {error && (
        <p role="alert" className="mt-3 text-red-300">
          {error}
        </p>
      )}
      {datos && (
        <ul className="mt-4 grid grid-cols-4 gap-2 text-center">
          {(['SEA', 'SAI', 'ENG', 'CHRONOS'] as const).map((k) => (
            <li key={k} className="rounded-xl border border-white/10 bg-surface p-2">
              <p className="text-[20px] font-semibold">{datos.por_academia[k]}</p>
              <p className="text-[11px] text-muted">{k === 'CHRONOS' ? 'Chronos' : NOMBRE[k]}</p>
            </li>
          ))}
        </ul>
      )}

      {datos && !actual && (
        <div className="mt-5 rounded-2xl border border-emerald-400/40 bg-emerald-500/5 p-4">
          <p className="font-semibold">{hechas ? `¡Listo! Repasaste ${hechas} tarjetas.` : 'No tienes tarjetas pendientes hoy.'}</p>
          <p className="mt-1 text-[14px] text-muted">
            {datos.proxima ? `Próximo repaso de Executive/IA: ${datos.proxima} (${datos.programadas} programadas).` : 'Añade tarjetas desde tus clases 2.0.'}
          </p>
        </div>
      )}
      {actual?.tipo === 'ac' && <TarjetaAula key={actual.t.id} t={actual.t} listo={(otraVez) => siguiente(otraVez ? actual : undefined)} />}
      {actual?.tipo === 'eng' && <TarjetaIngles key={actual.t.id} t={actual.t} listo={(otraVez) => siguiente(otraVez ? actual : undefined)} />}
      {actual && <p className="mt-2 text-center text-[12px] text-muted">Quedan {cola.length}</p>}

      {datos && datos.por_academia.CHRONOS > 0 && (
        <Link to="/explorar/chronos?ver=repaso" className="mt-5 flex min-h-12 items-center justify-between rounded-2xl border border-white/15 px-4">
          <span>📚 {datos.por_academia.CHRONOS} tarjetas de tus libros en Chronos</span>
          <span className="text-accent">→</span>
        </Link>
      )}

      <EmpezarDeCero alTerminar={cargar} />
    </div>
  );
}

function TarjetaAula({ t, listo }: { t: TarjetaAc; listo: (otraVez: boolean) => void }) {
  const [volteada, setVolteada] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const responder = async (resultado: 'autonomo' | 'ayuda' | 'fallo') => {
    setEnviando(true);
    try {
      const r = await api.post<{ otra_vez_hoy: boolean }>(`/api/private/aula/tarjeta/${encodeURIComponent(t.id)}`, { resultado });
      listo(r.otra_vez_hoy);
    } finally {
      setEnviando(false);
    }
  };
  return (
    <section className="mt-5 rounded-2xl border border-violet-400/40 bg-card/70 p-5">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">
        {NOMBRE[t.clase_id.slice(0, 3)] ?? t.clase_id} · {t.clase_id}
      </p>
      <p className="mt-2 text-[18px] font-semibold">{t.frente}</p>
      {volteada ? (
        <>
          <p className="mt-3 whitespace-pre-wrap rounded-xl bg-white/5 p-3 text-[15px]">{t.reverso}</p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            <button type="button" disabled={enviando} onClick={() => responder('fallo')} className="min-h-12 rounded-xl border border-red-400/50 text-[14px]">
              No la sabía
            </button>
            <button type="button" disabled={enviando} onClick={() => responder('ayuda')} className="min-h-12 rounded-xl border border-amber-400/50 text-[14px]">
              Dudé
            </button>
            <button type="button" disabled={enviando} onClick={() => responder('autonomo')} className="min-h-12 rounded-xl border border-emerald-400/50 text-[14px]">
              La sabía
            </button>
          </div>
        </>
      ) : (
        <button type="button" onClick={() => setVolteada(true)} className="mt-4 min-h-12 w-full rounded-xl bg-accent font-semibold text-black">
          Ya lo pensé · voltear
        </button>
      )}
    </section>
  );
}

function TarjetaIngles({ t, listo }: { t: { id: string; leccion_id: string; es: string }; listo: (otraVez: boolean) => void }) {
  const [respuesta, setRespuesta] = useState('');
  const [r, setR] = useState<{ correcto: boolean; respuestas: string[]; otra_vez_hoy: boolean } | null>(null);
  const enviar = async () => setR(await inglesApi.tarjeta(t.id, respuesta));
  return (
    <section className="mt-5 rounded-2xl border border-sky-400/40 bg-card/70 p-5">
      <p className="text-[12px] font-semibold uppercase tracking-wide text-muted">Inglés · {t.leccion_id}</p>
      <p className="mt-2 text-[18px] font-semibold">{t.es}</p>
      <input
        value={respuesta}
        onChange={(e) => setRespuesta(e.target.value)}
        disabled={!!r}
        placeholder="Escríbelo en inglés"
        aria-label="Tu respuesta en inglés"
        className="mt-3 min-h-12 w-full rounded-xl border border-white/15 bg-transparent px-3"
        onKeyDown={(e) => e.key === 'Enter' && !r && respuesta.trim() && void enviar()}
      />
      {r ? (
        <>
          <p className={`mt-3 ${r.correcto ? 'text-emerald-300' : 'text-red-300'}`}>{r.correcto ? '✓ Correcto.' : `✗ Se dice: ${r.respuestas[0]}`}</p>
          <button type="button" onClick={() => listo(r.otra_vez_hoy)} className="mt-3 min-h-12 w-full rounded-xl bg-accent font-semibold text-black">
            Siguiente
          </button>
        </>
      ) : (
        <button type="button" disabled={!respuesta.trim()} onClick={() => void enviar()} className="mt-3 min-h-12 w-full rounded-xl bg-accent font-semibold text-black disabled:opacity-50">
          Comprobar
        </button>
      )}
    </section>
  );
}

function EmpezarDeCero({ alTerminar }: { alTerminar: () => void }) {
  const [abierto, setAbierto] = useState(false);
  const [elegidas, setElegidas] = useState<string[]>(['SEA', 'SAI', 'ENG']);
  const [vista, setVista] = useState<Record<string, number> | null>(null);
  const [estado, setEstado] = useState('');
  const alternar = (a: string) => (setVista(null), setElegidas((e) => (e.includes(a) ? e.filter((x) => x !== a) : [...e, a])));
  const revisar = async () => setVista((await api.post<{ vista_previa: Record<string, number> }>('/api/private/aula/archivar', { academias: elegidas })).vista_previa);
  const archivar = async () => {
    setEstado('Archivando…');
    try {
      const r = await api.post<{ resumen: Record<string, number> }>('/api/private/aula/archivar', { academias: elegidas, confirmar: true });
      const total = Object.values(r.resumen).reduce((a, b) => a + b, 0);
      setEstado(`Listo: archivé ${total} registros. Tus academias empiezan de cero.`);
      setVista(null);
      alTerminar();
    } catch (e) {
      setEstado(e instanceof Error ? e.message : 'No pude archivar.');
    }
  };
  return (
    <section className="mt-8 rounded-2xl border border-white/10 p-4">
      <button type="button" onClick={() => setAbierto(!abierto)} className="flex w-full items-center justify-between text-left">
        <span className="font-semibold">Empezar de cero</span>
        <span className="text-muted">{abierto ? '−' : '+'}</span>
      </button>
      {abierto && (
        <>
          <p className="mt-2 text-[14px] text-muted">
            Guarda una copia de tu progreso (casillas, apuntes, respuestas, tarjetas, errores y tiempo de clase) en el archivo y deja las academias en cero. Se conservan tus
            Pomodoros, tus grabaciones de voz, tus prácticas del Laboratorio de IA y tu cuaderno de inglés.
          </p>
          <div className="mt-3 flex gap-2">
            {(['SEA', 'SAI', 'ENG'] as const).map((a) => (
              <button
                key={a}
                type="button"
                onClick={() => alternar(a)}
                className={`min-h-10 flex-1 rounded-xl border text-[14px] ${elegidas.includes(a) ? 'border-accent bg-accent/15' : 'border-white/15'}`}
              >
                {NOMBRE[a]}
              </button>
            ))}
          </div>
          {!vista ? (
            <button type="button" disabled={!elegidas.length} onClick={() => void revisar()} className="mt-3 min-h-11 w-full rounded-xl border border-white/20 text-[14px]">
              Ver qué se archivará
            </button>
          ) : (
            <>
              <ul className="mt-3 space-y-1 text-[13px] text-muted">
                {Object.entries(vista).map(([k, n]) => (
                  <li key={k}>
                    {k}: {n}
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => void archivar()} className="mt-3 min-h-11 w-full rounded-xl bg-red-500/80 font-semibold text-white">
                Archivar y empezar de cero
              </button>
            </>
          )}
          {estado && <p className="mt-2 text-[13px]">{estado}</p>}
        </>
      )}
    </section>
  );
}
