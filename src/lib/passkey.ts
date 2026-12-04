import { browserSupportsWebAuthn, startAuthentication, startRegistration } from '@simplewebauthn/browser';
import type { PublicKeyCredentialCreationOptionsJSON, PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import { api } from './api';

export const passkeysSupported = () => browserSupportsWebAuthn();

export async function enroll(code: string): Promise<string[]> {
  const { options, challengeId } = await api.post<{ options: PublicKeyCredentialCreationOptionsJSON; challengeId: string }>(
    '/api/auth/enroll/options',
    { code },
  );
  const response = await startRegistration({ optionsJSON: options });
  const { recoveryCodes } = await api.post<{ recoveryCodes: string[] }>('/api/auth/enroll/verify', { challengeId, response });
  return recoveryCodes;
}

export async function login(): Promise<void> {
  const { options, challengeId } = await api.post<{ options: PublicKeyCredentialRequestOptionsJSON; challengeId: string }>(
    '/api/auth/login/options',
  );
  const response = await startAuthentication({ optionsJSON: options });
  await api.post('/api/auth/login/verify', { challengeId, response });
}

export async function addPasskey(): Promise<void> {
  const { options, challengeId } = await api.post<{ options: PublicKeyCredentialCreationOptionsJSON; challengeId: string }>(
    '/api/auth/passkey/add/options',
  );
  const response = await startRegistration({ optionsJSON: options });
  await api.post('/api/auth/passkey/add/verify', { challengeId, response });
}

export const recover = (code: string) => api.post('/api/auth/recover', { code });
export const logout = () => api.post('/api/auth/logout');

/** Traduce los errores del navegador a mensajes claros. */
export function passkeyErrorMessage(err: unknown): string {
  if (err instanceof Error) {
    if (err.name === 'NotAllowedError') return 'Se canceló o venció la solicitud de Face ID. Inténtalo de nuevo.';
    if (err.name === 'InvalidStateError') return 'Esta passkey ya está registrada en este dispositivo.';
    return err.message;
  }
  return 'No se pudo completar la operación.';
}
