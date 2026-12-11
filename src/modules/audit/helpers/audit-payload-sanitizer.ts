const SENSITIVE_KEYS = [
  'password',
  'token',
  'secret',
  'accesstoken',
  'refreshtoken',
];

const isSensitiveKey = (key: string): boolean =>
  SENSITIVE_KEYS.some((sensitive) => key.toLowerCase().includes(sensitive));

/** Oculta credenciales y tokens del payload antes de persistirlo en la auditoría. */
export const sanitizeAuditPayload = (payload: any): any => {
  if (!payload) return payload;
  if (Array.isArray(payload)) return payload.map(sanitizeAuditPayload);
  if (typeof payload !== 'object') return payload;

  return Object.fromEntries(
    Object.entries(payload).map(([key, value]) => {
      if (isSensitiveKey(key)) return [key, '[ENCRIPTADO/OCULTO]'];
      if (value !== null && typeof value === 'object')
        return [key, sanitizeAuditPayload(value)];
      return [key, value];
    }),
  );
};
