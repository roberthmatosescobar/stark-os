// Cuaderno de frases (0.27): lo que tú decides guardar (del diccionario, de JARVIS, de una conversación o escrito a mano).
// Si la frase tiene su significado en español, puede entrar a tus repasos espaciados desde mañana.
import { useEffect, useState } from 'react';
import { inglesApi, uid, type FraseCuaderno } from '../lib/ingles';
import { EscucharMini } from './KitIngles';

const ORIGEN: Record<FraseCuaderno['origen'], string> = {
  manual: 'escrita por ti', diccionario: 'del diccionario', conversacion: 'de una conversación', correccion: 'de una corrección', lectura: 'de una lectura',
};

/** Botón pequeño «+ Cuaderno» para guardar una frase desde cualquier pantalla. */
export function GuardarFrase({ en, es, origen, nota }: { en: string; es?: string | null; origen: FraseCuaderno['origen']; nota?: string }) {
  const [estado, setEstado] = useState<'' | 'guardando' | 'ok' | 'ya' | 'error'>('');
  return (
    <button
      type="button"
      disabled={estado === 'guardando' || estado === 'ok' || estado === 'ya'}
      onClick={async () => {
        setEstado('guardando');
        try {
          const r = await inglesApi.guardarFrase({ cliente_id: uid(), en, es: es ?? null, nota, origen, repasar: !!es });
          setEstado(r.repetido ? 'ya' : 'ok');
        } catch {
          setEstado('error');
        }
      }}
      aria-label={`Guardar «${en}» en el cuaderno`}
      className="min-h-9 shrink-0 rounded-full border border-white/15 px-3 text-[13px] text-accent disabled:text-emerald-300"
    >
      {estado === 'ok' ? '✓ En tu cuaderno' : estado === 'ya' ? '✓ Ya estaba' : estado === 'guardando' ? 'Guardando…' : estado === 'error' ? 'Reintentar' : '+ Cuaderno'}
    </button>
  );
}

export function Cuaderno() {
  const [frases, setFrases] = useState<FraseCuaderno[] | null>(null);
  const [en, setEn] = useState('');
  const [es, setEs] = useState('');
  const [nota, setNota] = useState('');
  const [buscar, setBuscar] = useState('');
  const [aviso, setAviso] = useState('');
  const cargar = () => inglesApi.cuaderno().then((r) => setFrases(r.frases)).catch((e) => setAviso(e instanceof Error ? e.message : 'No se pudo cargar.'));
  useEffect(() => void cargar(), []);

  async function agregar() {
    setAviso('');
    if (!en.trim()) return setAviso('Escribe la frase en inglés.');
    try {
      const r = await inglesApi.guardarFrase({ cliente_id: uid(), en: en.trim(), es: es.trim() || null, nota: nota.trim() || undefined, origen: 'manual', repasar: !!es.trim() });
      if (r.repetido) setAviso('Esa frase ya estaba en tu cuaderno.');
      setEn('');
      setEs('');
      setNota('');
      void cargar();
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
  }
  const q = buscar.trim().toLowerCase();
  const lista = (frases ?? []).filter((f) => !q || f.en.toLowerCase().includes(q) || (f.es ?? '').toLowerCase().includes(q));

  return (
    <section aria-label="Cuaderno de frases" className="mt-3 rounded-2xl border border-white/10 bg-card/70 p-4" data-testid="ingles-cuaderno">
      <p className="text-[12px] font-semibold uppercase tracking-[0.12em] text-muted">Mi cuaderno de frases · {frases?.length ?? 0}</p>
      <p className="mt-1 text-[14px] text-muted">Guarda frases completas, no palabras sueltas. Con el significado en español entran a tus repasos desde mañana.</p>
      <form className="mt-2 grid gap-2" onSubmit={(e) => (e.preventDefault(), void agregar())}>
        <input value={en} onChange={(e) => setEn(e.target.value)} maxLength={300} lang="en" placeholder="Frase en inglés" aria-label="Frase en inglés" className="min-h-11 rounded-xl border border-white/15 bg-surface px-3 text-[16px]" />
        <input value={es} onChange={(e) => setEs(e.target.value)} maxLength={300} placeholder="Significado en español (para repasarla)" aria-label="Significado en español" className="min-h-11 rounded-xl border border-white/15 bg-surface px-3 text-[16px]" />
        <input value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} placeholder="Nota (dónde la oíste, cuándo usarla)" aria-label="Nota" className="min-h-11 rounded-xl border border-white/15 bg-surface px-3 text-[16px]" />
        <button type="submit" className="min-h-11 rounded-full bg-accent font-semibold text-bg">
          Guardar frase
        </button>
      </form>
      {aviso && <p role="status" className="mt-2 text-[14px] text-amber-200">{aviso}</p>}
      {(frases?.length ?? 0) > 5 && (
        <input value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar en el cuaderno" aria-label="Buscar en el cuaderno" className="mt-3 min-h-11 w-full rounded-xl border border-white/15 bg-surface px-3 text-[16px]" />
      )}
      <ul className="mt-2 divide-y divide-white/5">
        {lista.map((f) => (
          <FraseItem key={f.id} f={f} onCambio={cargar} />
        ))}
      </ul>
      {frases && !frases.length && <p className="mt-2 text-[14px] text-muted">Aún no hay frases. Toca una palabra en tus clases y usa «+ Cuaderno», o escribe una aquí.</p>}
    </section>
  );
}

function FraseItem({ f, onCambio }: { f: FraseCuaderno; onCambio: () => void }) {
  const [es, setEs] = useState(f.es ?? '');
  const [aviso, setAviso] = useState('');
  const accion = async (p: Promise<unknown>) => {
    setAviso('');
    try {
      await p;
      onCambio();
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se pudo guardar.');
    }
  };
  return (
    <li className="py-2.5">
      <div className="flex items-start gap-2">
        <EscucharMini id={`cuaderno-${f.id}`} texto={f.en} />
        <div className="min-w-0 flex-1">
          <p className="text-[16px] font-medium" lang="en-GB">
            {f.en}
          </p>
          {f.es ? (
            <p className="text-[14px] text-muted">{f.es}</p>
          ) : (
            <form className="mt-1 flex gap-1.5" onSubmit={(e) => (e.preventDefault(), void accion(inglesApi.editarFrase(f.id, { es, repasar: true })))}>
              <input value={es} onChange={(e) => setEs(e.target.value)} maxLength={300} placeholder="¿Qué significa?" aria-label={`Significado de ${f.en}`} className="min-h-9 min-w-0 flex-1 rounded-lg border border-white/15 bg-surface px-2 text-[15px]" />
              <button type="submit" disabled={!es.trim()} className="min-h-9 rounded-full border border-white/15 px-3 text-[13px] disabled:opacity-50">
                Guardar
              </button>
            </form>
          )}
          {f.nota && <p className="text-[13px] text-muted">📝 {f.nota}</p>}
          <p className="mt-0.5 text-[12px] text-muted">
            {ORIGEN[f.origen]}
            {f.es && (
              <>
                {' · '}
                <button type="button" onClick={() => void accion(inglesApi.editarFrase(f.id, { repasar: !f.repasar }))} className="text-accent">
                  {f.repasar ? '✓ en repasos (quitar)' : 'Agregar a repasos'}
                </button>
              </>
            )}
            {' · '}
            <button type="button" onClick={() => void accion(inglesApi.borrarFrase(f.id))} className="text-red-300" aria-label={`Borrar «${f.en}»`}>
              Borrar
            </button>
          </p>
          {aviso && <p role="alert" className="text-[13px] text-amber-200">{aviso}</p>}
        </div>
      </div>
    </li>
  );
}
