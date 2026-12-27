// Los siete frentes estratégicos de la ruta (documento de estrategia). Se usan en la captura, la bitácora, los
// pendientes de ARC y la Brújula de la revisión semanal.
export const FRENTES = ['competencia', 'prueba', 'pensamiento', 'presencia', 'escenario', 'red', 'trayectoria'] as const;
export type Frente = (typeof FRENTES)[number];
export const esFrente = (v: unknown): v is Frente => typeof v === 'string' && (FRENTES as readonly string[]).includes(v);
