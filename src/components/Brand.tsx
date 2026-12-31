/** Símbolo hexagonal de STARK OS (geometría del logotipo aprobado). */
export function HexMark({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={(size * 80) / 70} viewBox="0 0 70 80" aria-hidden="true" className="text-accent">
      <path d="M35 7 L64 23 V57 L35 73 L6 57 V23 Z" stroke="currentColor" strokeWidth="3" fill="none" />
      <path d="M35 19 L53 29 V51 L35 61 L17 51 V29 Z" stroke="currentColor" strokeWidth="2.2" fill="currentColor" fillOpacity=".12" />
      <circle cx="35" cy="40" r="8" fill="currentColor" />
    </svg>
  );
}

/** Logotipo completo: símbolo + STARK OS. */
export function BrandLogo() {
  return (
    <span className="flex items-center gap-2.5" aria-label="STARK OS">
      <HexMark size={30} />
      <span className="font-marca text-[23px] leading-none tracking-[0.04em]" aria-hidden="true">
        <span className="font-semibold text-ink">STARK</span> <span className="font-normal text-accent">OS</span>
      </span>
    </span>
  );
}

/** Emblema de JARVIS: anillos concéntricos con núcleo luminoso (derivado de la maqueta aprobada). */
export function JarvisEmblem({ size = 40, glow = true }: { size?: number; glow?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="text-accent">
      {glow && <circle cx="24" cy="24" r="22" fill="currentColor" fillOpacity=".08" />}
      <circle cx="24" cy="24" r="17" stroke="currentColor" strokeWidth="2" fill="none" />
      <circle cx="24" cy="24" r="10.5" stroke="currentColor" strokeWidth="2" fill="none" strokeOpacity=".85" />
      <circle cx="24" cy="24" r="5" fill="currentColor" />
    </svg>
  );
}

/** Emblema de navegación de JARVIS: núcleo, anillo sólido y dos anillos punteados (referencia del propietario). */
export function JarvisNavEmblem({ size = 46 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" className="jarvis-emblem text-accent">
      <circle cx="24" cy="24" r="22" stroke="currentColor" strokeWidth="1.2" strokeDasharray="3.2 2.6" fill="none" className="jarvis-ring-outer" />
      <circle cx="24" cy="24" r="17" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2.4 2.2" fill="none" strokeOpacity=".9" className="jarvis-ring-inner" />
      <circle cx="24" cy="24" r="11" stroke="currentColor" strokeWidth="2" fill="none" />
      <circle cx="24" cy="24" r="5.5" fill="currentColor" />
    </svg>
  );
}
