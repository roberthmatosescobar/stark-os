// Piezas de habla de la English Academy (0.26): diferencias entre lo dicho y lo esperado, ritmo,
// escucha comparada (modelo → tu toma) y diccionario al tocar una palabra.
import { Fragment, useEffect, useState } from 'react';
import { alinear, type PalabraAlineada } from '../../worker/ingles-voz';
import { inglesApi, reproducirToma, useHablar, type EntradaDiccionario } from '../lib/ingles';
import { GuardarFrase } from './CuadernoIngles';

export interface Ritmo {
  pausas: { despues: string; segundos: number; entreIdeas: boolean }[];
  entreIdeas: number;
  aMitad: number;
  palabrasPorMinuto: number | null;
}

const COLOR: Record<PalabraAlineada['estado'], string> = {
  ok: 'text-emerald-300',
  cambiada: 'rounded bg-amber-400/15 px-0.5 text-amber-200',
  omitida: 'rounded bg-red-400/15 px-0.5 text-red-300 line-through',
  agregada: 'rounded bg-white/10 px-0.5 text-muted italic',
};

/** Lo que debías decir, palabra por palabra: verde reconocida, ámbar cambiada, rojo omitida, gris agregada. */
export function Diferencias({ esperado, dicho }: { esperado: string; dicho: string }) {
  const r = alinear(esperado, dicho);
  if (r.reconocido === null) return null;
  const cambiadas = r.palabras.filter((p) => p.estado === 'cambiada');
  return (
    <div className="mt-2 rounded-xl bg-surface/70 p-3" data-testid="ingles-diferencias">
      <p className="text-[13px] text-muted">
        Se reconoció el <span className={`font-semibold ${r.reconocido >= 85 ? 'text-emerald-300' : r.reconocido >= 60 ? 'text-amber-200' : 'text-red-300'}`}>{r.reconocido}%</span> de lo que debías decir
      </p>
      <p className="mt-1 flex flex-wrap gap-x-1.5 gap-y-1 text-[16px]" lang="en-GB">
        {r.palabras.map((p, i) => (
          <span key={i} className={COLOR[p.estado]} title={p.estado === 'cambiada' ? `Se oyó «${p.dicha}»` : undefined}>
            {p.esperada ?? p.dicha}
          </span>
        ))}
      </p>
      {cambiadas.length > 0 && (
        <p className="mt-1 text-[13px] text-amber-100">
          Se oyó: {cambiadas.map((p, i) => (
            <Fragment key={i}>
              {i > 0 && ', '}«{p.dicha}» en vez de «{p.esperada}»
            </Fragment>
          ))}
        </p>
      )}
      <p className="mt-1 text-[12px] text-muted">El transcriptor no mide tu acento: si una palabra sale distinta, escúchala, repítela más clara y vuelve a grabar.</p>
    </div>
  );
}

/** Pausas, velocidad y muletillas. Solo se muestra lo que Whisper permitió medir. */
export function RitmoHabla({ ritmo, muletillas }: { ritmo: Ritmo | null; muletillas: { total: number; detalle: Record<string, number> } | null }) {
  if (!ritmo && !muletillas?.total) return null;
  return (
    <div className="mt-2 rounded-xl bg-surface/70 p-3 text-[14px]" data-testid="ingles-ritmo">
      {ritmo && (
        <>
          <p>
            {ritmo.palabrasPorMinuto !== null && <span>{ritmo.palabrasPorMinuto} palabras por minuto · </span>}
            {ritmo.entreIdeas} pausas entre ideas · <span className={ritmo.aMitad ? 'text-amber-200' : ''}>{ritmo.aMitad} a mitad de frase</span>
          </p>
          {ritmo.pausas.some((p) => !p.entreIdeas) && (
            <p className="mt-1 text-[13px] text-muted">
              Te detuviste después de: {ritmo.pausas.filter((p) => !p.entreIdeas).map((p) => `«${p.despues}» (${p.segundos} s)`).join(', ')}. Agrupa esas palabras en un solo bloque.
            </p>
          )}
        </>
      )}
      {!!muletillas?.total && (
        <p className="mt-1">
          Muletillas: {Object.entries(muletillas.detalle).map(([k, n]) => `${k} ×${n}`).join(', ')}. Prueba a hacer una pausa en silencio en su lugar.
        </p>
      )}
    </div>
  );
}

/** Escucha comparada: primero el modelo, luego tu toma, en un solo toque. */
export function EscuchaComparada({ id, modelo, miUrl }: { id: string; modelo: string; miUrl: string }) {
  const h = useHablar(`${id}-comparar`);
  const [fase, setFase] = useState<'' | 'modelo' | 'yo'>('');
  return (
    <button
      type="button"
      data-testid="ingles-comparar"
      onClick={async () => {
        setFase('modelo');
        await h.hablar(modelo, 1);
        setFase('yo');
        await reproducirToma(miUrl);
        setFase('');
      }}
      className="mt-2 min-h-11 w-full rounded-full border border-accent/50 text-[15px] text-accent"
    >
      {fase === 'modelo' ? 'Sonando el modelo…' : fase === 'yo' ? 'Sonando tu toma…' : '▶ Comparar: modelo y luego yo'}
    </button>
  );
}

// ── Diccionario ──────────────────────────────────────────────────────────────
function Diccionario({ palabra, onCerrar }: { palabra: string; onCerrar: () => void }) {
  const [e, setE] = useState<EntradaDiccionario | null>(null);
  const [aviso, setAviso] = useState('');
  const h = useHablar(`dic-${palabra}`);
  useEffect(() => {
    inglesApi
      .diccionario(palabra)
      .then((r) => setE(r.entrada))
      .catch((x) => setAviso(x instanceof Error ? x.message : 'No se pudo consultar.'));
  }, [palabra]);
  return (
    <div role="dialog" aria-modal="true" aria-label={`Diccionario: ${palabra}`} className="fixed inset-0 z-50 flex items-end bg-black/50" onClick={onCerrar}>
      <div className="max-h-[70vh] w-full overflow-y-auto rounded-t-3xl border-t border-white/10 bg-card p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)]" onClick={(x) => x.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="font-display text-[24px] font-semibold" lang="en-GB">
              {palabra}
            </p>
            {e?.fonetica && <p className="text-[15px] text-muted">{e.fonetica}</p>}
            {e?.es && <p className="mt-1 text-[16px]">{e.es}</p>}
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar diccionario" className="grid h-11 w-11 place-items-center rounded-full border border-white/15">
            ✕
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => h.hablar(palabra, 0.9)} className="min-h-11 rounded-full border border-white/15 px-4 text-[15px]">
            {h.cargando ? 'Cargando…' : h.hablando ? '■ Detener' : '▶ Escuchar'}
          </button>
          {e && <GuardarFrase en={palabra} es={e.es} origen="diccionario" nota={e.significados[0]?.ejemplo ? `Ejemplo: ${e.significados[0].ejemplo}` : undefined} />}
        </div>
        {!e && !aviso && <p className="mt-3 text-[14px] text-muted">Buscando…</p>}
        {aviso && <p role="alert" className="mt-3 text-[14px] text-amber-200">{aviso}</p>}
        {e && (
          <ul className="mt-3 space-y-2">
            {e.significados.map((s, i) => (
              <li key={i} className="text-[15px]">
                <span className="mr-1 rounded bg-white/10 px-1.5 text-[12px] text-muted">{s.tipo}</span>
                <span lang="en">{s.definicion}</span>
                {s.ejemplo && (
                  <span className="block text-[14px] italic text-muted" lang="en">
                    «{s.ejemplo}»
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {e && <p className="mt-3 text-[11px] text-muted">Fuente: {e.fuente}. Traducción breve de JARVIS; el audio es la voz de la academia.</p>}
      </div>
    </div>
  );
}

/** Texto en inglés con palabras tocables: un toque abre el diccionario. */
export function PalabrasTocables({ texto, className = '' }: { texto: string; className?: string }) {
  const [palabra, setPalabra] = useState<string | null>(null);
  const partes = texto.split(/([A-Za-z][A-Za-z'’-]*)/);
  return (
    <>
      <span className={className} lang="en-GB">
        {partes.map((p, i) =>
          i % 2 === 1 ? (
            <button key={i} type="button" onClick={() => setPalabra(p.replace(/’/g, "'"))} className="inline cursor-pointer rounded underline decoration-white/20 decoration-dotted underline-offset-4 active:bg-accent/20">
              {p}
            </button>
          ) : (
            <Fragment key={i}>{p}</Fragment>
          ),
        )}
      </span>
      {palabra && <Diccionario palabra={palabra} onCerrar={() => setPalabra(null)} />}
    </>
  );
}
