// 0.55 Una propuesta de la bandeja: JARVIS sugiere el destino y tú lo ajustas antes de confirmar. Nada se guarda en su
// destino (ARC, bitácora, banco de ideas o preguntas) hasta que tocas «Confirmar».
import { useState } from 'react';
import { ApiError } from '../lib/api';
import { DESTINO, FRENTES, TIPOS, capturaApi, type Bandeja, type Entrada, type Frente, type Tipo } from '../lib/captura';

const campo = 'min-h-11 w-full rounded-xl border border-white/15 bg-bg px-3 text-[15px]';
const ORIGEN: Record<string, string> = { app: 'Captura', siri: 'Siri', telegram: 'Bot de EXPO', cierre: 'Cierre del día' };

export function Propuesta({ entrada, alCambiar }: { entrada: Entrada; alCambiar: (b: Bandeja, aviso: string) => void }) {
  const [tipo, setTipo] = useState<Tipo>(entrada.tipo);
  const [titulo, setTitulo] = useState(entrada.titulo);
  const [frente, setFrente] = useState<Frente | ''>(entrada.frente ?? '');
  const [cuando, setCuando] = useState(entrada.cuando ?? '');
  const [prueba, setPrueba] = useState('');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const accion = (p: Promise<Bandeja>, aviso: string) => {
    setOcupado(true);
    setError('');
    p.then((b) => alCambiar(b, aviso))
      .catch((e) => setError(e instanceof ApiError ? e.message : 'No se pudo guardar.'))
      .finally(() => setOcupado(false));
  };
  const confirmar = () => {
    if (!titulo.trim()) return setError('Escribe el título.');
    if (tipo === 'logro' && !frente) return setError('Elige el frente del logro.');
    accion(capturaApi.confirmar(entrada.id, { tipo, titulo: titulo.trim(), frente: frente || null, cuando: tipo === 'pendiente' ? cuando || null : null, prueba: prueba.trim() || undefined }), `Guardado en ${DESTINO[tipo]}.`);
  };
  return (
    <article aria-label={`Propuesta: ${entrada.titulo}`} className="rounded-2xl border border-white/10 bg-surface p-4">
      <p className="text-[12px] text-muted">
        {ORIGEN[entrada.origen] ?? 'Captura'} · {new Date(entrada.creado).toLocaleString('es-PE', { timeZone: 'America/Lima', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
      </p>
      {entrada.texto !== entrada.titulo && <p className="mt-1 line-clamp-3 text-[13px] text-muted">«{entrada.texto}»</p>}
      <div role="radiogroup" aria-label="Destino" className="mt-2 flex flex-wrap gap-1.5">
        {TIPOS.map((t) => (
          <button key={t.id} type="button" role="radio" aria-checked={tipo === t.id} onClick={() => setTipo(t.id)} className={`min-h-10 rounded-full px-3 text-[14px] ${tipo === t.id ? 'bg-accent font-semibold text-bg' : 'border border-white/15 text-muted'}`}>
            {t.nombre}
          </button>
        ))}
      </div>
      <label className="mt-2 block text-[13px] text-muted">
        Título
        <input value={titulo} maxLength={160} onChange={(e) => setTitulo(e.target.value)} className={`${campo} mt-1 text-ink`} />
      </label>
      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block text-[13px] text-muted">
          Frente
          <select value={frente} onChange={(e) => setFrente(e.target.value as Frente | '')} className={`${campo} mt-1 text-ink`}>
            <option value="">Sin frente</option>
            {FRENTES.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nombre}
              </option>
            ))}
          </select>
        </label>
        {tipo === 'pendiente' && (
          <label className="block text-[13px] text-muted">
            Cuándo (opcional)
            <input type="datetime-local" value={cuando} onChange={(e) => setCuando(e.target.value)} className={`${campo} mt-1 text-ink`} />
          </label>
        )}
        {tipo === 'logro' && (
          <label className="block text-[13px] text-muted">
            Prueba (enlace o dato, opcional)
            <input value={prueba} maxLength={500} onChange={(e) => setPrueba(e.target.value)} className={`${campo} mt-1 text-ink`} />
          </label>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-[14px] text-red-300">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={ocupado} onClick={confirmar} className="min-h-11 flex-1 rounded-full bg-accent px-4 text-[15px] font-semibold text-bg disabled:opacity-60">
          Confirmar
        </button>
        <button type="button" disabled={ocupado} onClick={() => accion(capturaApi.descartar(entrada.id), 'Descartado.')} className="min-h-11 rounded-full border border-white/15 px-4 text-[15px]">
          Descartar
        </button>
      </div>
    </article>
  );
}
