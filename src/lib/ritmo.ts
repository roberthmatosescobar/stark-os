// 0.53 Ritmo diario: cliente del API privado (rutina de mañana, tres metas, briefing, ajustes y agenda del iPhone).
import { api } from './api';

export type TipoMeta = 'aprender' | 'probar' | 'mostrar';
export type Meta = { tipo: TipoMeta; texto: string; enlace: string; hecha: boolean; editada: boolean };
export type Paso = { id: string; titulo: string; minutos: number };
export type Bloque = { dias: number[]; inicio: string; fin: string; desde?: string };
export type Disponibilidad = { despertar: string; dormir: string; caene: Bloque; universidad: Bloque };
export type Presupuesto = { max: number; silencioInicio: string; silencioFin: string };
export type Tarjeta = { id: string; titulo: string; texto: string; enlace?: string; nivel?: 'verde' | 'amarillo' | 'rojo'; items?: string[] };
export type Ritmo = {
  fecha: string;
  rutina: { pasos: Paso[]; hechos: string[]; completa: boolean; racha: number };
  metas: Meta[];
  tarjetas: Tarjeta[];
  util: Record<string, number>;
  ajustes: { hora_briefing: string; hora_cierre?: string; disponibilidad: Disponibilidad; avisos?: Presupuesto };
  avisos_hoy?: { enviado?: number; guardado?: number };
  calendario_url: string;
};

export const NOMBRE_META: Record<TipoMeta, string> = { aprender: 'Aprender', probar: 'Probar', mostrar: 'Mostrar' };
export const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
export const COLOR_NIVEL = { verde: '#34d399', amarillo: '#fbbf24', rojo: '#f87171' } as const;

const B = '/api/private/ritmo';
export const ritmoApi = {
  estado: () => api.get<Ritmo>(B),
  paso: (id: string) => api.post<Ritmo>(`${B}/paso/${encodeURIComponent(id)}`),
  meta: (tipo: TipoMeta, cambio: { texto?: string; hecha?: boolean }) => api.request<Ritmo>(`${B}/meta/${tipo}`, 'PUT', cambio),
  util: (tarjeta: string, util: 1 | -1) => api.post<Ritmo>(`${B}/util`, { tarjeta, util }),
  actualizar: () => api.post<Ritmo>(`${B}/actualizar`),
  ajustes: (cambio: { avisos?: Partial<Presupuesto>; hora_briefing?: string; hora_cierre?: string; disponibilidad?: Partial<Disponibilidad>; rutina?: { titulo: string; minutos: number }[] }) =>
    api.request<Ritmo>(`${B}/ajustes`, 'PUT', cambio),
  renovarCalendario: () => api.post<Ritmo>(`${B}/calendario/renovar`),
};
