/**
 * Mediciones de una grabación (0.16), calculadas en el iPhone a partir del audio, sin enviarlo a nadie.
 * Función pura: recibe las muestras y devuelve cifras. Las definiciones se muestran en la app («Cómo se mide»).
 *
 * - Ventanas de 20 ms. El nivel de cada ventana es su RMS en dBFS.
 * - Piso de ruido: el percentil 10 de los niveles de la grabación.
 * - Hay voz en una ventana si su nivel supera el piso en 12 dB o más y además pasa de −55 dBFS.
 * - Pausa: un silencio de 250 ms o más entre dos tramos con voz. Pausa larga: 1 s o más.
 *   No cuentan el silencio del comienzo ni el del final.
 * - Duración: de la primera a la última ventana con voz. Tiempo hablando: la duración menos las pausas.
 * - Volumen: el nivel medio (en dBFS) de las ventanas con voz. Depende del micrófono: compara solo grabaciones del mismo teléfono.
 */

export const VENTANA_MS = 20;
export const PAUSA_MIN_MS = 250;
export const PAUSA_LARGA_MS = 1000;
export const MARGEN_DB = 12;
export const UMBRAL_MIN_DB = -55;

export interface Medicion {
  duracion_ms: number;
  habla_ms: number;
  pausas: number;
  pausas_largas: number;
  pausa_media_ms: number | null;
  volumen_db: number | null;
  /** Momentos de cada pausa, para dibujarlas. En ms desde el inicio de la grabación. */
  tramos: { inicio: number; fin: number }[];
  /** Inicio de la voz, en ms desde el inicio de la grabación. */
  inicio_ms: number;
}

const db = (rms: number) => (rms > 0 ? 20 * Math.log10(rms) : -120);

export function medir(muestras: Float32Array, frecuencia: number): Medicion | null {
  const porVentana = Math.max(1, Math.round((frecuencia * VENTANA_MS) / 1000));
  const niveles: number[] = [];
  for (let i = 0; i + porVentana <= muestras.length; i += porVentana) {
    let suma = 0;
    for (let j = i; j < i + porVentana; j++) suma += muestras[j] * muestras[j];
    niveles.push(db(Math.sqrt(suma / porVentana)));
  }
  if (niveles.length === 0) return null;
  const ordenados = [...niveles].sort((a, b) => a - b);
  const piso = ordenados[Math.floor(ordenados.length * 0.1)];
  const umbral = Math.max(piso + MARGEN_DB, UMBRAL_MIN_DB);
  const voz = niveles.map((n) => n >= umbral);
  const primera = voz.indexOf(true);
  const ultima = voz.lastIndexOf(true);
  if (primera < 0) return null;

  const pausas: { inicio: number; fin: number }[] = [];
  let silencioDesde = -1;
  for (let i = primera; i <= ultima; i++) {
    if (!voz[i] && silencioDesde < 0) silencioDesde = i;
    if (voz[i] && silencioDesde >= 0) {
      const largo = (i - silencioDesde) * VENTANA_MS;
      if (largo >= PAUSA_MIN_MS) pausas.push({ inicio: silencioDesde * VENTANA_MS, fin: i * VENTANA_MS });
      silencioDesde = -1;
    }
  }
  const duracion = (ultima - primera + 1) * VENTANA_MS;
  const enPausa = pausas.reduce((a, p) => a + (p.fin - p.inicio), 0);
  const conVoz = niveles.filter((_, i) => voz[i]);
  // El volumen se promedia en energía (no en dB) y se vuelve a pasar a dBFS.
  const energia = conVoz.reduce((a, n) => a + 10 ** (n / 10), 0) / conVoz.length;
  return {
    duracion_ms: duracion,
    habla_ms: duracion - enPausa,
    pausas: pausas.length,
    pausas_largas: pausas.filter((p) => p.fin - p.inicio >= PAUSA_LARGA_MS).length,
    pausa_media_ms: pausas.length ? Math.round(enPausa / pausas.length) : null,
    volumen_db: Math.round(10 * Math.log10(energia) * 10) / 10,
    tramos: pausas,
    inicio_ms: primera * VENTANA_MS,
  };
}

/** Palabras por minuto sobre la duración total, y sin contar las pausas. Null si no hay texto. */
export function velocidad(palabras: number | null, m: { duracion_ms: number; habla_ms: number }) {
  if (palabras === null || m.duracion_ms <= 0) return null;
  return {
    total: Math.round(palabras / (m.duracion_ms / 60_000)),
    articulacion: m.habla_ms > 0 ? Math.round(palabras / (m.habla_ms / 60_000)) : null,
  };
}
