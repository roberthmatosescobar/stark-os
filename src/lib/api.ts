export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: 'same-origin', ...init });
  } catch {
    throw new ApiError(0, 'offline', 'Sin conexión. Lo público sigue disponible; lo privado necesita conexión.');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? 'error', data.message ?? 'Algo salió mal.');
  return data as T;
}

export const api = {
  get: <T,>(path: string) => request<T>(path),
  post: <T,>(path: string, body: unknown = {}) =>
    request<T>(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  put: <T,>(path: string) => request<T>(path, { method: 'PUT' }),
  request: <T,>(path: string, method: string, body: unknown) =>
    request<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  del: <T,>(path: string) => request<T>(path, { method: 'DELETE' }),
};

export interface AuthState {
  authenticated: boolean;
  enrolled: boolean;
  enrollmentOpen: boolean;
}

export interface Whoami {
  owner: string;
  session: { createdAt: string; expiresAt: string; method: string };
  passkeys: number;
  recoveryCodesLeft: number;
}
