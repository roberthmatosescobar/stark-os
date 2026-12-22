// Escuchar (0.29): lee un texto en voz alta con la voz del propio dispositivo (Web Speech API). Gratis y sin servidor.
// iOS corta los textos largos, así que se lee por trozos cortos en cola. Si el navegador no tiene voz, no se muestra nada.
import { useEffect, useRef, useState } from 'react';

const VELOCIDADES = [1, 1.25, 1.5] as const;
let activo: symbol | null = null; // solo un lector a la vez en toda la app

/** Trozos de hasta ~220 caracteres, cortados en finales de oración o, si no hay, en comas o espacios. */
export function trozos(texto: string, max = 220): string[] {
  const limpio = texto.replace(/\s+/g, ' ').trim();
  const r: string[] = [];
  let resto = limpio;
  while (resto.length > max) {
    const ventana = resto.slice(0, max + 1);
    let corte = Math.max(ventana.lastIndexOf('. '), ventana.lastIndexOf('? '), ventana.lastIndexOf('! '), ventana.lastIndexOf(': '));
    if (corte < max * 0.4) corte = Math.max(ventana.lastIndexOf(', '), ventana.lastIndexOf('; '));
    if (corte < max * 0.4) corte = ventana.lastIndexOf(' ');
    if (corte <= 0) corte = max;
    r.push(resto.slice(0, corte + 1).trim());
    resto = resto.slice(corte + 1).trim();
  }
  if (resto) r.push(resto);
  return r;
}

/** La mejor voz en español disponible: latinoamericana primero, luego España, luego cualquiera en español. */
function vozEspanol(): SpeechSynthesisVoice | null {
  const voces = window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('es'));
  const pref = ['es-mx', 'es-us', 'es-419', 'es-co', 'es-pe', 'es-ar', 'es-cl', 'es-es'];
  for (const p of pref) {
    const v = voces.find((x) => x.lang.toLowerCase().replace('_', '-') === p);
    if (v) return v;
  }
  return voces[0] ?? null;
}

export function Escuchar({ texto, etiqueta = 'Escuchar' }: { texto: string; etiqueta?: string }) {
  const disponible = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  const [estado, setEstado] = useState<'quieto' | 'hablando' | 'pausa'>('quieto');
  const [vel, setVel] = useState<(typeof VELOCIDADES)[number]>(1);
  const yo = useRef(Symbol('lector'));
  const cola = useRef<string[]>([]);
  const indice = useRef(0);
  const velRef = useRef(vel);
  const gen = useRef(0); // cada cancelación invalida los trozos en vuelo (Safari dispara «end» al cancelar)
  velRef.current = vel;

  useEffect(
    () => () => {
      if (activo === yo.current) {
        window.speechSynthesis.cancel();
        activo = null;
      }
    },
    [],
  );
  // Si otro lector empieza, este vuelve a quieto.
  useEffect(() => {
    if (estado === 'quieto') return;
    const t = setInterval(() => {
      if (activo !== yo.current) setEstado('quieto');
    }, 500);
    return () => clearInterval(t);
  }, [estado]);

  if (!disponible || !texto.trim()) return null;

  function decir() {
    const s = window.speechSynthesis;
    if (activo !== yo.current) return;
    if (indice.current >= cola.current.length) {
      activo = null;
      setEstado('quieto');
      return;
    }
    const g = gen.current;
    const u = new SpeechSynthesisUtterance(cola.current[indice.current]);
    const v = vozEspanol();
    if (v) u.voice = v;
    u.lang = v?.lang ?? 'es-419';
    u.rate = velRef.current;
    u.onend = () => {
      if (g !== gen.current) return;
      indice.current++;
      decir();
    };
    u.onerror = (e) => {
      if (g !== gen.current) return;
      if (e.error === 'interrupted' || e.error === 'canceled') return;
      activo = null;
      setEstado('quieto');
    };
    s.speak(u);
  }

  function empezar() {
    gen.current++;
    window.speechSynthesis.cancel();
    activo = yo.current;
    cola.current = trozos(texto);
    indice.current = 0;
    setEstado('hablando');
    decir();
  }
  function pausar() {
    window.speechSynthesis.pause();
    setEstado('pausa');
  }
  function seguir() {
    window.speechSynthesis.resume();
    setEstado('hablando');
  }
  function detener() {
    gen.current++;
    activo = null;
    window.speechSynthesis.cancel();
    setEstado('quieto');
  }
  function cambiarVelocidad() {
    const nueva = VELOCIDADES[(VELOCIDADES.indexOf(vel) + 1) % VELOCIDADES.length];
    setVel(nueva);
    velRef.current = nueva;
    // La velocidad se aplica desde el trozo actual: se reinicia ese trozo con la nueva velocidad.
    if (estado === 'hablando' && activo === yo.current) {
      gen.current++;
      window.speechSynthesis.cancel();
      setTimeout(decir, 60);
    }
  }

  const btn = 'min-h-10 rounded-full border border-white/15 px-3 text-[14px] font-medium';
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2" role="group" aria-label="Lectura en voz alta">
      {estado === 'quieto' ? (
        <button type="button" onClick={empezar} className={`${btn} border-accent/60 text-accent`}>
          ▶ {etiqueta}
        </button>
      ) : (
        <>
          {estado === 'hablando' ? (
            <button type="button" onClick={pausar} className={btn}>
              Pausa
            </button>
          ) : (
            <button type="button" onClick={seguir} className={btn}>
              Seguir
            </button>
          )}
          <button type="button" onClick={detener} className={btn}>
            Detener
          </button>
        </>
      )}
      <button type="button" onClick={cambiarVelocidad} className={btn} aria-label={`Velocidad ${String(vel).replace('.', ',')} por uno`}>
        {String(vel).replace('.', ',')}×
      </button>
    </div>
  );
}
