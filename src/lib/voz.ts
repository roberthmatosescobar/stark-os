// Lectura en voz alta con la voz del propio iPhone (Web Speech API): gratis, sin servidor y sin conexión.
import { useEffect, useState } from 'react';

let actual: string | null = null;
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

export const vozDisponible = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

function vozEspanol(): SpeechSynthesisVoice | undefined {
  const voces = window.speechSynthesis.getVoices();
  return (
    voces.find((v) => v.lang === 'es-PE') ??
    voces.find((v) => v.lang === 'es-MX' || v.lang === 'es-US' || v.lang === 'es-419') ??
    voces.find((v) => v.lang.startsWith('es'))
  );
}

export function detener() {
  if (!vozDisponible()) return;
  window.speechSynthesis.cancel();
  actual = null;
  avisar();
}

export function useVoz(id: string) {
  const [, setV] = useState(0);
  useEffect(() => {
    const f = () => setV((v) => v + 1);
    oyentes.add(f);
    return () => {
      oyentes.delete(f);
      if (actual === id) detener();
    };
  }, [id]);

  function alternar(texto: string) {
    if (!vozDisponible()) return;
    if (actual === id) return detener();
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(texto);
    const voz = vozEspanol();
    if (voz) u.voice = voz;
    u.lang = voz?.lang ?? 'es-PE';
    u.rate = 1;
    u.onend = u.onerror = () => {
      if (actual === id) {
        actual = null;
        avisar();
      }
    };
    actual = id;
    avisar();
    window.speechSynthesis.speak(u);
  }

  return { hablando: actual === id, alternar, disponible: vozDisponible() };
}
