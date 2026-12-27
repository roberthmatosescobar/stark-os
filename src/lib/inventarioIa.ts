// 0.60 Inventario y portafolio de IA de CAENE: cliente del API privado y textos.
import { api } from './api';

export type Dato = 'publicos' | 'internos' | 'personales' | 'sensibles' | 'clientes';
export type Pregunta = 'manipula' | 'vigila' | 'biometria' | 'personal' | 'estudiantes' | 'decide_solo';
export type Control = 'responsable' | 'revision_humana' | 'base_legal' | 'minimiza' | 'proveedor' | 'supervision' | 'transparencia' | 'registro';
export type EstadoUso = 'propuesto' | 'piloto' | 'en_uso' | 'retirado';
export type EstadoIni = 'idea' | 'evaluando' | 'piloto' | 'escalado' | 'descartado';
export type Cuadrante = 'rapida' | 'apuesta' | 'menor' | 'evitar' | 'evaluar';

export type Uso = {
  id: number;
  nombre: string;
  herramienta: string;
  area: string | null;
  proposito: string | null;
  responsable: string | null;
  estado: EstadoUso;
  datos: Dato[];
  preguntas: Partial<Record<Pregunta, boolean>>;
  controles: Control[];
  revisado: string | null;
  proxima_revision: string | null;
  revision_vencida: boolean;
  clasificacion: { reglamento: 'indebido' | 'alto' | 'aceptable'; nivel: 'alto' | 'medio' | 'bajo'; requeridos: Control[]; pendientes: Control[]; motivos: string[] };
};
export type Iniciativa = {
  id: number;
  nombre: string;
  problema: string | null;
  area: string | null;
  valor: number;
  esfuerzo: number;
  estado: EstadoIni;
  metrica: string | null;
  responsable: string | null;
  uso_id: number | null;
  caso_id: number | null;
  cuadrante: Cuadrante;
};
export type Inventario = {
  inventario: Uso[];
  portafolio: Iniciativa[];
  casos: { id: number; nombre: string; estado: string }[];
  resumen: { usos: number; alto: number; indebido: number; controles_pendientes: number; revisiones_vencidas: number; iniciativas: number; con_caso: number };
};

export const DATOS: { id: Dato; nombre: string }[] = [
  { id: 'publicos', nombre: 'Públicos' },
  { id: 'internos', nombre: 'Internos de CAENE' },
  { id: 'personales', nombre: 'Personales (nombres, correos, DNI)' },
  { id: 'sensibles', nombre: 'Sensibles (salud, biometría y similares)' },
  { id: 'clientes', nombre: 'Confidenciales de clientes o aliados' },
];
export const PREGUNTAS: { id: Pregunta; texto: string }[] = [
  { id: 'manipula', texto: '¿Busca manipular emociones o decisiones de las personas?' },
  { id: 'vigila', texto: '¿Vigila a personas de forma desproporcionada?' },
  { id: 'biometria', texto: '¿Deduce datos biométricos sensibles (rostro, voz, emociones)?' },
  { id: 'personal', texto: '¿Interviene en selección, evaluación, contratación o cese de personal?' },
  { id: 'estudiantes', texto: '¿Interviene en la evaluación o admisión de estudiantes?' },
  { id: 'decide_solo', texto: '¿Decide sin que una persona revise antes?' },
];
export const CONTROLES: { id: Control; nombre: string }[] = [
  { id: 'responsable', nombre: 'Responsable asignado' },
  { id: 'revision_humana', nombre: 'Una persona revisa lo que produce antes de usarlo' },
  { id: 'base_legal', nombre: 'Base legal o consentimiento para los datos personales (Ley 29733)' },
  { id: 'minimiza', nombre: 'Solo usa los datos personales necesarios' },
  { id: 'proveedor', nombre: 'Condiciones del proveedor revisadas (no entrena con nuestros datos)' },
  { id: 'supervision', nombre: 'Supervisión humana capaz de detener o corregir decisiones' },
  { id: 'transparencia', nombre: 'Se informa antes a las personas para qué se usa y qué decide' },
  { id: 'registro', nombre: 'Registro actualizado de funcionamiento, fuentes de datos y lógica' },
];
export const ESTADOS_USO: { id: EstadoUso; nombre: string }[] = [
  { id: 'propuesto', nombre: 'Propuesto' },
  { id: 'piloto', nombre: 'Piloto' },
  { id: 'en_uso', nombre: 'En uso' },
  { id: 'retirado', nombre: 'Retirado' },
];
export const ESTADOS_INI: { id: EstadoIni; nombre: string }[] = [
  { id: 'idea', nombre: 'Idea' },
  { id: 'evaluando', nombre: 'Evaluando' },
  { id: 'piloto', nombre: 'Piloto' },
  { id: 'escalado', nombre: 'Escalado' },
  { id: 'descartado', nombre: 'Descartado' },
];
export const CUADRANTE: Record<Cuadrante, { nombre: string; idea: string }> = {
  rapida: { nombre: 'Ganancia rápida', idea: 'Mucho valor sin mucho esfuerzo: buen candidato a piloto.' },
  apuesta: { nombre: 'Apuesta grande', idea: 'Mucho valor y mucho esfuerzo: planifícala por etapas.' },
  menor: { nombre: 'Menor', idea: 'Poco valor y poco esfuerzo: solo si sobra tiempo.' },
  evitar: { nombre: 'Evitar', idea: 'Poco valor y mucho esfuerzo.' },
  evaluar: { nombre: 'Por evaluar', idea: 'Valor o esfuerzo intermedio: afina la estimación.' },
};
export const REGLAMENTO = { indebido: 'Uso indebido', alto: 'Riesgo alto', aceptable: 'Riesgo aceptable' } as const;

const B = '/api/private/inventario-ia';
export const inventarioApi = {
  ver: () => api.get<Inventario>(B),
  crearUso: (b: Partial<Omit<Uso, 'id' | 'clasificacion'>>) => api.post<Inventario>(`${B}/uso`, b),
  editarUso: (id: number, b: Partial<Omit<Uso, 'id' | 'clasificacion' | 'revisado'>> & { revisado?: boolean }) => api.request<Inventario>(`${B}/uso/${id}`, 'PATCH', b),
  borrarUso: (id: number) => api.del<Inventario>(`${B}/uso/${id}`),
  crearIni: (b: Partial<Omit<Iniciativa, 'id' | 'cuadrante'>>) => api.post<Inventario>(`${B}/iniciativa`, b),
  editarIni: (id: number, b: Partial<Omit<Iniciativa, 'id' | 'cuadrante'>>) => api.request<Inventario>(`${B}/iniciativa/${id}`, 'PATCH', b),
  borrarIni: (id: number) => api.del<Inventario>(`${B}/iniciativa/${id}`),
  informe: () => api.get<{ markdown: string }>(`${B}/informe`),
};
