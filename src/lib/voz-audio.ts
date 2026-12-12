/** Audio del laboratorio de voz (0.16): decodificar, pasar a WAV de 16 kHz y guardar solo en este teléfono. */

const CANDIDATOS = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'];
export const formatoGrabacion = () => (typeof MediaRecorder === 'undefined' ? '' : (CANDIDATOS.find((t) => MediaRecorder.isTypeSupported(t)) ?? ''));

type CtxClase = typeof AudioContext;
export function nuevoContexto(): AudioContext {
  const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: CtxClase }).webkitAudioContext;
  return new C();
}

/** Decodifica la grabación y la deja en mono a 16 kHz (lo que espera Whisper y basta para medir pausas). */
export async function aMono16k(blob: Blob): Promise<Float32Array> {
  const ctx = nuevoContexto();
  try {
    const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
    const offline = new OfflineAudioContext(1, Math.ceil(buffer.duration * 16_000), 16_000);
    const fuente = offline.createBufferSource();
    fuente.buffer = buffer;
    fuente.connect(offline.destination);
    fuente.start();
    return (await offline.startRendering()).getChannelData(0);
  } finally {
    void ctx.close().catch(() => undefined);
  }
}

/** WAV PCM de 16 bits, mono, 16 kHz. */
export function aWav(muestras: Float32Array, frecuencia = 16_000): Blob {
  const datos = new DataView(new ArrayBuffer(44 + muestras.length * 2));
  const texto = (o: number, s: string) => [...s].forEach((c, i) => datos.setUint8(o + i, c.charCodeAt(0)));
  texto(0, 'RIFF');
  datos.setUint32(4, 36 + muestras.length * 2, true);
  texto(8, 'WAVE');
  texto(12, 'fmt ');
  datos.setUint32(16, 16, true);
  datos.setUint16(20, 1, true);
  datos.setUint16(22, 1, true);
  datos.setUint32(24, frecuencia, true);
  datos.setUint32(28, frecuencia * 2, true);
  datos.setUint16(32, 2, true);
  datos.setUint16(34, 16, true);
  texto(36, 'data');
  datos.setUint32(40, muestras.length * 2, true);
  for (let i = 0; i < muestras.length; i++) {
    const s = Math.max(-1, Math.min(1, muestras[i]));
    datos.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([datos.buffer], { type: 'audio/wav' });
}

// ── Audios guardados solo en este teléfono (IndexedDB) ───────────────────────
const BASE = 'stark-voz';
const ALMACEN = 'audios';

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, mal) => {
    const r = indexedDB.open(BASE, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(ALMACEN);
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
}

async function operar<T>(modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  try {
    return await new Promise<T>((ok, mal) => {
      const r = f(db.transaction(ALMACEN, modo).objectStore(ALMACEN));
      r.onsuccess = () => ok(r.result);
      r.onerror = () => mal(r.error);
    });
  } finally {
    db.close();
  }
}

export const audiosLocales = {
  guardar: (id: string, blob: Blob) => operar('readwrite', (s) => s.put(blob, id)).catch(() => undefined),
  leer: (id: string) => operar<Blob | undefined>('readonly', (s) => s.get(id)).catch(() => undefined),
  borrar: (id: string) => operar('readwrite', (s) => s.delete(id)).catch(() => undefined),
  /** Cada audio guardado y su tamaño. */
  listar: async (): Promise<{ id: string; bytes: number }[]> => {
    try {
      const ids = (await operar<IDBValidKey[]>('readonly', (s) => s.getAllKeys())).map(String);
      const blobs = await operar<Blob[]>('readonly', (s) => s.getAll());
      return ids.map((id, i) => ({ id, bytes: blobs[i]?.size ?? 0 }));
    } catch {
      return [];
    }
  },
};
