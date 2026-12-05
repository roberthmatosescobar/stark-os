// Lectura en voz alta con la voz del propio iPhone (Web Speech API): gratis, sin servidor y sin conexión.
// Particularidades de iOS que este módulo atiende:
// - El interruptor de silencio del iPhone también silencia esta voz (a diferencia de un video).
// - Safari puede descartar un speak() que llega justo después de cancel(): solo se cancela si algo suena.
// - Los textos largos se leen por frases para que no se corten.
import { useEffect, useState } from 'react';

let actual: string | null = null;
let mensaje = '';
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

export const vozDisponible = () => typeof window !== 'undefined' && 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;

function vozEspanol(): SpeechSynthesisVoice | undefined {
  const voces = window.speechSynthesis.getVoices();
  return (
    voces.find((v) => v.lang === 'es-PE') ??
    voces.find((v) => v.lang === 'es-MX' || v.lang === 'es-US' || v.lang === 'es-419') ??
    voces.find((v) => v.lang.startsWith('es'))
  );
}

/** Frases de hasta ~220 caracteres. */
export function trozos(texto: string): string[] {
  const frases = texto.replace(/\s+/g, ' ').match(/[^.!?;:]+[.!?;:]?/g) ?? [texto];
  const salida: string[] = [];
  let buf = '';
  for (const f of frases) {
    if ((buf + f).length > 220 && buf) {
      salida.push(buf.trim());
      buf = '';
    }
    buf += f;
  }
  if (buf.trim()) salida.push(buf.trim());
  return salida;
}

export function detener() {
  if (!vozDisponible()) return;
  actual = null;
  mensaje = '';
  if (window.speechSynthesis.speaking || window.speechSynthesis.pending) window.speechSynthesis.cancel();
  avisar();
}

export function useVoz(id: string) {
  const [, setV] = useState(0);
  useEffect(() => {
    const f = () => setV((v) => v + 1);
    oyentes.add(f);
    // En iOS la lista de voces llega tarde: se pide una vez para que esté lista al tocar «Escuchar».
    if (vozDisponible()) window.speechSynthesis.getVoices();
    return () => {
      oyentes.delete(f);
      if (actual === id) detener();
    };
  }, [id]);

  function alternar(texto: string) {
    if (!vozDisponible()) return;
    if (actual === id) return detener();
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) synth.cancel();
    const voz = vozEspanol();
    const partes = trozos(texto);
    actual = id;
    mensaje = '';
    partes.forEach((t, i) => {
      const u = new SpeechSynthesisUtterance(t);
      if (voz) u.voice = voz;
      u.lang = voz?.lang ?? 'es-ES';
      u.rate = 1;
      u.volume = 1;
      if (i === partes.length - 1)
        u.onend = () => {
          if (actual === id) {
            actual = null;
            avisar();
          }
        };
      u.onerror = (e) => {
        if (actual === id && e.error !== 'interrupted' && e.error !== 'canceled') {
          actual = null;
          mensaje = 'El iPhone no pudo leer este texto.';
          avisar();
        }
      };
      synth.speak(u); // dentro del toque del usuario: iOS lo exige
    });
    if (synth.paused) synth.resume();
    avisar();
    // Si en 2,5 s no empezó a hablar, casi siempre es el modo silencio del iPhone.
    window.setTimeout(() => {
      if (actual === id && !synth.speaking) {
        actual = null;
        if (synth.pending) synth.cancel();
        mensaje = 'No se oyó nada: revisa que el iPhone no esté en silencio (interruptor lateral) y que el volumen esté alto.';
        avisar();
      }
    }, 2500);
  }

  return { hablando: actual === id, alternar, disponible: vozDisponible(), mensaje: actual === null ? mensaje : '' };
}
