// Encuesta pública del Índice de Adopción de IA Empresarial: se abre con el enlace, sin iniciar sesión, y es anónima.
import { useEffect, useState } from 'react';

type Pregunta = { texto: string; tipo: 'escala' | 'opcion' | 'texto'; opciones: string[] };
type Datos = { nombre: string; autor: string; intro: string; preguntas: Pregunta[]; boleto: string };
const ESCALA = ['Totalmente en desacuerdo', 'En desacuerdo', 'Ni de acuerdo ni en desacuerdo', 'De acuerdo', 'Totalmente de acuerdo'];

export function IndicePublico() {
  const id = new URLSearchParams(window.location.search).get('e') ?? '';
  const [d, setD] = useState<Datos | null>(null);
  const [r, setR] = useState<string[]>([]);
  const [sitio, setSitio] = useState('');
  const [estado, setEstado] = useState<'cargando' | 'listo' | 'enviando' | 'gracias' | 'error'>('cargando');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    if (!/^indice-\d{4}$/.test(id)) {
      setEstado('error');
      setMsg('El enlace no es válido.');
      return;
    }
    fetch(`/api/indice/${id}`)
      .then(async (res) => {
        const j = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(j?.message ?? 'Esta encuesta no está disponible.');
        setD(j);
        setR(j.preguntas.map(() => ''));
        document.title = j.nombre;
        setEstado('listo');
      })
      .catch((e) => {
        setEstado('error');
        setMsg(e instanceof Error ? e.message : 'Esta encuesta no está disponible.');
      });
    return () => meta.remove();
  }, [id]);

  const faltan = d ? d.preguntas.filter((p, i) => p.tipo !== 'texto' && !r[i]).length : 0;
  const enviar = async () => {
    if (!d) return;
    setEstado('enviando');
    setMsg('');
    try {
      const res = await fetch(`/api/indice/${id}/respuesta`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ respuestas: r, boleto: d.boleto, sitio }) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok && res.status !== 429) throw new Error(j?.message ?? 'No se pudo enviar.');
      setEstado('gracias');
    } catch (e) {
      setEstado('listo');
      setMsg(e instanceof Error ? e.message : 'No se pudo enviar.');
    }
  };

  return (
    <main className="mx-auto min-h-screen max-w-xl px-4 pb-16 pt-[calc(var(--safe-top,0px)+28px)]">
      {estado === 'cargando' && <p className="mt-10 text-center text-[15px] text-muted">Cargando…</p>}
      {estado === 'error' && <p className="mt-10 rounded-2xl border border-white/10 bg-surface p-5 text-[16px]">{msg}</p>}
      {estado === 'gracias' && (
        <section className="mt-10 rounded-2xl border border-white/10 bg-surface p-6 text-center">
          <h1 className="font-display text-[26px] font-bold">¡Gracias!</h1>
          <p className="mt-2 text-[16px] text-muted">Tus respuestas ya son parte del {d?.nombre}. Los resultados se publicarán de forma agregada, sin identificar a nadie.</p>
        </section>
      )}
      {d && (estado === 'listo' || estado === 'enviando') && (
        <>
          <header>
            <p className="text-[12px] font-semibold uppercase tracking-[0.14em] text-accent">Encuesta · menos de 6 minutos</p>
            <h1 className="mt-2 font-display text-[28px] font-bold leading-tight">{d.nombre}</h1>
            {d.autor && <p className="mt-1 text-[15px] text-muted">{d.autor}</p>}
            <p className="mt-3 text-[15px] leading-relaxed">
              {d.intro || 'Un estudio sobre cómo las empresas en el Perú están adoptando la inteligencia artificial.'} Es anónima: no pedimos tu nombre ni tu correo, y los resultados se publican solo de forma agregada.
            </p>
          </header>
          <form
            className="mt-6 space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void enviar();
            }}
          >
            <input type="text" tabIndex={-1} autoComplete="off" aria-hidden="true" className="absolute left-[-9999px]" value={sitio} onChange={(e) => setSitio(e.target.value)} />
            {d.preguntas.map((p, i) => (
              <fieldset key={i} className="rounded-2xl border border-white/10 bg-surface p-4">
                <legend className="sr-only">Pregunta {i + 1}</legend>
                <p className="text-[16px] font-semibold leading-snug">
                  <span className="text-muted">{i + 1}.</span> {p.texto}
                </p>
                {p.tipo === 'escala' && (
                  <div className="mt-3 grid grid-cols-5 gap-1.5">
                    {ESCALA.map((nombre, k) => {
                      const v = String(k + 1);
                      return (
                        <button
                          key={v}
                          type="button"
                          aria-pressed={r[i] === v}
                          aria-label={`${v}: ${nombre}`}
                          onClick={() => setR(r.map((x, j) => (j === i ? v : x)))}
                          className={`min-h-12 rounded-xl border text-[17px] font-semibold ${r[i] === v ? 'border-accent bg-accent text-bg' : 'border-white/15'}`}
                        >
                          {v}
                        </button>
                      );
                    })}
                    <span className="col-span-2 text-[12px] text-muted">Totalmente en desacuerdo</span>
                    <span />
                    <span className="col-span-2 text-right text-[12px] text-muted">Totalmente de acuerdo</span>
                  </div>
                )}
                {p.tipo === 'opcion' && (
                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {p.opciones.map((o) => (
                      <button
                        key={o}
                        type="button"
                        aria-pressed={r[i] === o}
                        onClick={() => setR(r.map((x, j) => (j === i ? o : x)))}
                        className={`min-h-11 rounded-full border px-4 text-[15px] ${r[i] === o ? 'border-accent bg-accent font-semibold text-bg' : 'border-white/15'}`}
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                )}
                {p.tipo === 'texto' && (
                  <textarea
                    className="mt-3 block min-h-20 w-full rounded-xl border border-white/15 bg-bg px-3 py-2 text-[16px] text-ink"
                    aria-label={`Respuesta a la pregunta ${i + 1}`}
                    placeholder="Opcional"
                    maxLength={1000}
                    value={r[i]}
                    onChange={(e) => setR(r.map((x, j) => (j === i ? e.target.value : x)))}
                  />
                )}
              </fieldset>
            ))}
            {msg && (
              <p role="alert" className="rounded-xl border border-red-400/30 bg-surface px-4 py-3 text-[15px]">
                {msg}
              </p>
            )}
            <button type="submit" disabled={faltan > 0 || estado === 'enviando'} className="min-h-12 w-full rounded-full bg-accent text-[16px] font-semibold text-bg disabled:opacity-45">
              {estado === 'enviando' ? 'Enviando…' : faltan > 0 ? `Faltan ${faltan} respuesta${faltan === 1 ? '' : 's'}` : 'Enviar mis respuestas'}
            </button>
          </form>
        </>
      )}
    </main>
  );
}
