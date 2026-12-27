// 0.63 Escalera de la IA: cliente del API privado (solo lee el contenido del método).
import { api } from './api';
import type { Contenido } from './escalera-calculo';

export const escaleraApi = {
  ver: () => api.get<{ contenido: Contenido | null }>('/api/private/escalera'),
};
