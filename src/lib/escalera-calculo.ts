// 0.63 Escalera de la IA: cálculo del autodiagnóstico (puro, corre en tu navegador; no se guarda nada).
// Regla de oro: se sube por evidencia. Un peldaño cuenta solo si sus dos preguntas son «sí»; «en parte» no alcanza.
export const EJES = ['p1', 'p2', 'p3', 'p4', 'A', 'B'] as const;
export type Eje = (typeof EJES)[number];
export type Respuesta = 'si' | 'parte' | 'no';
export type Contenido = {
  version: string;
  peldanos: { n: number; nombre: string; descripcion: string; paso: string }[];
  barandas: { id: 'A' | 'B'; nombre: string; descripcion: string }[];
  preguntas: { id: string; eje: Eje; texto: string }[];
  pasos: Record<Eje, string[]>;
};
export type EstadoBaranda = 'firme' | 'parcial' | 'falta';
export type Diagnostico = {
  peldano: number; // 0 = todavía no llega al primero
  barandas: { id: 'A' | 'B'; estado: EstadoBaranda }[];
  alerta: string | null;
  pasos: string[];
};

const valor = (r: Respuesta | undefined) => (r === 'si' ? 1 : r === 'parte' ? 0.5 : 0);

export function diagnosticar(c: Contenido, resp: Record<string, Respuesta>): Diagnostico | null {
  if (c.preguntas.some((q) => !resp[q.id])) return null;
  const del = (e: Eje) => c.preguntas.filter((q) => q.eje === e).map((q) => valor(resp[q.id]));
  const cumple = (e: Eje) => del(e).every((v) => v === 1);
  let peldano = 0;
  for (const e of ['p1', 'p2', 'p3', 'p4'] as const) {
    if (!cumple(e)) break;
    peldano++;
  }
  const barandas = (['A', 'B'] as const).map((id) => {
    const v = del(id);
    const estado: EstadoBaranda = v.every((x) => x === 1) ? 'firme' : v.some((x) => x > 0) ? 'parcial' : 'falta';
    return { id, estado };
  });
  const flojas = barandas.filter((b) => b.estado !== 'firme');
  const alerta =
    peldano >= 2 && flojas.length
      ? `Subió sin baranda: ${flojas.map((b) => c.barandas.find((x) => x.id === b.id)?.nombre ?? b.id).join(' y ')}. Afírmala antes de seguir.`
      : null;
  // Próximos 3 pasos: primero la baranda más débil, luego el peldaño siguiente.
  const orden = [...flojas].sort((a, b) => (a.estado === 'falta' ? -1 : 0) - (b.estado === 'falta' ? -1 : 0));
  const pasos: string[] = [];
  if (orden[0]) pasos.push(c.pasos[orden[0].id][0]);
  const sig = peldano < 4 ? (`p${peldano + 1}` as Eje) : 'p4';
  for (const p of c.pasos[sig]) if (pasos.length < 3 && !pasos.includes(p)) pasos.push(p);
  if (orden[1] && pasos.length < 3) pasos.push(c.pasos[orden[1].id][0]);
  for (const b of orden) for (const p of c.pasos[b.id]) if (pasos.length < 3 && !pasos.includes(p)) pasos.push(p);
  return { peldano, barandas, alerta, pasos: pasos.slice(0, 3) };
}
