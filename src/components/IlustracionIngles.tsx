// Ilustraciones propias de la English Academy (SVG dibujado por la app: sin imágenes de terceros).
// Formato del id: «nombre» o «nombre:parámetro», por ejemplo «reloj:9» o «bandera:gb».
import type { ReactNode } from 'react';

const ORO = '#c9a96a';
const TINTA = 'currentColor';

function Reloj({ h }: { h: number }) {
  const ang = ((h % 12) / 12) * 360;
  const rad = (g: number) => ((g - 90) * Math.PI) / 180;
  const dia = h >= 6 && h < 18;
  const etiqueta = h === 0 ? '12:00 a. m.' : h < 12 ? `${h}:00 a. m.` : h === 12 ? '12:00 p. m.' : `${h - 12}:00 p. m.`;
  return (
    <svg viewBox="0 0 120 120" role="img" aria-label={`Reloj: ${etiqueta}${dia ? ', de día' : ', de noche'}`} className="h-24 w-24">
      <circle cx="56" cy="62" r="40" fill="none" stroke={TINTA} strokeWidth="3" opacity="0.85" />
      {[...Array(12)].map((_, i) => (
        <line key={i} x1={56 + 34 * Math.cos(rad(i * 30))} y1={62 + 34 * Math.sin(rad(i * 30))} x2={56 + 38 * Math.cos(rad(i * 30))} y2={62 + 38 * Math.sin(rad(i * 30))} stroke={TINTA} strokeWidth="2" opacity="0.6" />
      ))}
      <line x1="56" y1="62" x2={56 + 20 * Math.cos(rad(ang))} y2={62 + 20 * Math.sin(rad(ang))} stroke={ORO} strokeWidth="5" strokeLinecap="round" />
      <line x1="56" y1="62" x2="56" y2="30" stroke={TINTA} strokeWidth="3" strokeLinecap="round" />
      <circle cx="56" cy="62" r="3.5" fill={ORO} />
      {dia ? (
        <g>
          <circle cx="102" cy="18" r="9" fill="#f2c14e" />
          {[...Array(8)].map((_, i) => (
            <line key={i} x1={102 + 12 * Math.cos(i * 0.785)} y1={18 + 12 * Math.sin(i * 0.785)} x2={102 + 16 * Math.cos(i * 0.785)} y2={18 + 16 * Math.sin(i * 0.785)} stroke="#f2c14e" strokeWidth="2" />
          ))}
        </g>
      ) : (
        <path d="M108 10 a12 12 0 1 0 6 20 a9 9 0 1 1 -6 -20z" fill="#b8c4e6" />
      )}
    </svg>
  );
}

const BANDERAS: Record<string, { nombre: string; dibujo: ReactNode }> = {
  pe: { nombre: 'Perú', dibujo: <><rect width="30" height="40" fill="#d91023" /><rect x="30" width="30" height="40" fill="#fff" /><rect x="60" width="30" height="40" fill="#d91023" /></> },
  gb: {
    nombre: 'Reino Unido',
    dibujo: (
      <>
        <rect width="90" height="40" fill="#012169" />
        <path d="M0 0L90 40M90 0L0 40" stroke="#fff" strokeWidth="8" />
        <path d="M0 0L90 40M90 0L0 40" stroke="#c8102e" strokeWidth="3" />
        <path d="M45 0V40M0 20H90" stroke="#fff" strokeWidth="12" />
        <path d="M45 0V40M0 20H90" stroke="#c8102e" strokeWidth="7" />
      </>
    ),
  },
  us: {
    nombre: 'Estados Unidos',
    dibujo: (
      <>
        {[...Array(7)].map((_, i) => (
          <rect key={i} y={i * 5.72} width="90" height="2.86" fill="#b22234" />
        ))}
        <rect width="38" height="20" fill="#3c3b6e" />
      </>
    ),
  },
  es: { nombre: 'España', dibujo: <><rect width="90" height="40" fill="#aa151b" /><rect y="10" width="90" height="20" fill="#f1bf00" /></> },
  mx: { nombre: 'México', dibujo: <><rect width="30" height="40" fill="#006847" /><rect x="30" width="30" height="40" fill="#fff" /><rect x="60" width="30" height="40" fill="#ce1126" /><circle cx="45" cy="20" r="5" fill="#8a6d3b" /></> },
  co: { nombre: 'Colombia', dibujo: <><rect width="90" height="20" fill="#fcd116" /><rect y="20" width="90" height="10" fill="#003893" /><rect y="30" width="90" height="10" fill="#ce1126" /></> },
  ar: { nombre: 'Argentina', dibujo: <><rect width="90" height="40" fill="#74acdf" /><rect y="13.3" width="90" height="13.4" fill="#fff" /><circle cx="45" cy="20" r="4" fill="#f6b40e" /></> },
  cl: { nombre: 'Chile', dibujo: <><rect width="90" height="20" fill="#fff" /><rect y="20" width="90" height="20" fill="#d52b1e" /><rect width="30" height="20" fill="#0039a6" /><circle cx="15" cy="10" r="4" fill="#fff" /></> },
  br: { nombre: 'Brasil', dibujo: <><rect width="90" height="40" fill="#009c3b" /><path d="M45 4L84 20L45 36L6 20Z" fill="#ffdf00" /><circle cx="45" cy="20" r="9" fill="#002776" /></> },
  fr: { nombre: 'Francia', dibujo: <><rect width="30" height="40" fill="#0055a4" /><rect x="30" width="30" height="40" fill="#fff" /><rect x="60" width="30" height="40" fill="#ef4135" /></> },
  it: { nombre: 'Italia', dibujo: <><rect width="30" height="40" fill="#009246" /><rect x="30" width="30" height="40" fill="#fff" /><rect x="60" width="30" height="40" fill="#ce2b37" /></> },
  de: { nombre: 'Alemania', dibujo: <><rect width="90" height="13.3" fill="#000" /><rect y="13.3" width="90" height="13.4" fill="#dd0000" /><rect y="26.7" width="90" height="13.3" fill="#ffce00" /></> },
  jp: { nombre: 'Japón', dibujo: <><rect width="90" height="40" fill="#fff" /><circle cx="45" cy="20" r="11" fill="#bc002d" /></> },
  cn: { nombre: 'China', dibujo: <><rect width="90" height="40" fill="#de2910" /><path d="M14 6l2 6h6l-5 4 2 6-5-4-5 4 2-6-5-4h6z" fill="#ffde00" /></> },
  ca: { nombre: 'Canadá', dibujo: <><rect width="90" height="40" fill="#fff" /><rect width="22" height="40" fill="#d80621" /><rect x="68" width="22" height="40" fill="#d80621" /><path d="M45 9l3 6 5-2-2 7 4 1-10 7-10-7 4-1-2-7 5 2z" fill="#d80621" /></> },
  in: { nombre: 'India', dibujo: <><rect width="90" height="13.3" fill="#ff9933" /><rect y="13.3" width="90" height="13.4" fill="#fff" /><rect y="26.7" width="90" height="13.3" fill="#138808" /><circle cx="45" cy="20" r="4.5" fill="none" stroke="#000080" strokeWidth="1.2" /></> },
};

function Bandera({ pais }: { pais: string }) {
  const b = BANDERAS[pais];
  if (!b) return null;
  return (
    <svg viewBox="0 0 90 40" role="img" aria-label={`Bandera de ${b.nombre}`} className="h-12 w-[108px] rounded-[4px] ring-1 ring-white/15">
      {pais === 'us' ? (
        <>
          <rect width="90" height="40" fill="#fff" />
          {b.dibujo}
        </>
      ) : (
        b.dibujo
      )}
    </svg>
  );
}

/** Íconos de trazo: sencillos, del mismo estilo que la app. */
const ICONOS: Record<string, { nombre: string; trazo: ReactNode }> = {
  mano: { nombre: 'Saludo con la mano', trazo: <path d="M30 70V38a5 5 0 0 1 10 0v22M40 56V30a5 5 0 0 1 10 0v26M50 56V34a5 5 0 0 1 10 0v24M60 58V44a5 5 0 0 1 10 0v18c0 14-9 24-22 24-10 0-15-5-20-12L18 58a5 5 0 0 1 8-6l4 6M76 24l6-6M80 34h8M70 16l2-8" /> },
  credencial: { nombre: 'Tarjeta de identificación', trazo: <><rect x="14" y="22" width="68" height="46" rx="6" /><circle cx="34" cy="42" r="8" /><path d="M22 60c2-6 7-8 12-8s10 2 12 8M54 38h20M54 46h20M54 54h12" /></> },
  maletin: { nombre: 'Maletín de trabajo', trazo: <><rect x="14" y="30" width="68" height="40" rx="6" /><path d="M36 30v-6a4 4 0 0 1 4-4h16a4 4 0 0 1 4 4v6M14 46h68M44 46v6h8v-6" /></> },
  abc: { nombre: 'El alfabeto', trazo: <><path d="M14 66l10-34 10 34M18 54h12M42 32h10a8 8 0 0 1 0 16H42zM42 48h12a9 9 0 0 1 0 18H42zM84 36a14 14 0 1 0 0 26" /></> },
  mochila: { nombre: 'Mochila con objetos', trazo: <><path d="M30 34a18 18 0 0 1 36 0v36a6 6 0 0 1-6 6H36a6 6 0 0 1-6-6z" /><path d="M40 22a8 8 0 0 1 16 0M36 50h24v14H36z" /></> },
  numeros: { nombre: 'Números', trazo: <><path d="M16 36l8-6v36M36 38a8 8 0 1 1 14 6L36 66h16M62 32h14l-8 12a10 10 0 1 1-8 16" /></> },
  personas: { nombre: 'Personas', trazo: <><circle cx="34" cy="34" r="10" /><circle cx="64" cy="38" r="8" /><path d="M14 74c2-14 10-20 20-20s18 6 20 20M50 74c1-10 7-16 14-16s13 6 14 16" /></> },
  mundo: { nombre: 'El mundo', trazo: <><circle cx="48" cy="48" r="30" /><path d="M18 48h60M48 18c10 10 10 50 0 60M48 18c-10 10-10 50 0 60" /></> },
  recepcion: { nombre: 'Recepción de hotel', trazo: <><path d="M18 64h60M24 64a24 24 0 0 1 48 0M48 40v-6M42 34h12" /><path d="M14 72h68" /></> },
  familia: { nombre: 'Familia', trazo: <><circle cx="28" cy="30" r="8" /><circle cx="68" cy="30" r="8" /><circle cx="48" cy="48" r="6" /><path d="M14 70c1-12 7-18 14-18s13 6 14 18M54 70c1-12 7-18 14-18s13 6 14 18M40 72c1-8 4-12 8-12s7 4 8 12" /></> },
  casa: { nombre: 'Casa', trazo: <><path d="M16 46L48 20l32 26M24 40v34h48V40M42 74V56h12v18" /></> },
};

function Icono({ id }: { id: string }) {
  const i = ICONOS[id];
  if (!i) return null;
  return (
    <svg viewBox="0 0 96 96" role="img" aria-label={i.nombre} className="h-20 w-20" fill="none" stroke={ORO} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
      {i.trazo}
    </svg>
  );
}

/** Muestra la ilustración si el id es conocido; si no, nada (una lección nueva no rompe la pantalla). */
export function IlustracionIngles({ id, className = '' }: { id?: string; className?: string }) {
  if (!id) return null;
  const [nombre, param] = id.split(':');
  const dibujo =
    nombre === 'reloj' && param !== undefined && /^\d{1,2}$/.test(param) && Number(param) < 24 ? (
      <Reloj h={Number(param)} />
    ) : nombre === 'bandera' && param ? (
      <Bandera pais={param} />
    ) : ICONOS[nombre] ? (
      <Icono id={nombre} />
    ) : null;
  if (!dibujo || (nombre === 'bandera' && !BANDERAS[param ?? ''])) return null;
  return <div className={`flex justify-center py-1 text-ink ${className}`}>{dibujo}</div>;
}

export const ILUSTRACIONES = { iconos: Object.keys(ICONOS), banderas: Object.keys(BANDERAS) };
