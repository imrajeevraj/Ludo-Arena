const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

// Allows the largest supported V1 histories. V2 separately caps history at 250 entries.
export const MAX_STORED_MATCH_CHARACTERS = 16 * 1024 * 1024;

export function parseBoundedJson(raw: string, maxCharacters: number): unknown {
  if (typeof raw !== 'string' || raw.length > maxCharacters) {
    throw new RangeError('Stored JSON exceeds its size limit');
  }
  return JSON.parse(raw) as unknown;
}

export function hasDangerousPrototypeKeys(value: unknown, maxDepth = 12): boolean {
  if (maxDepth < 0) return true;
  if (!value || typeof value !== 'object') return false;
  if (Array.isArray(value)) {
    return value.some(item => item && typeof item === 'object' && hasDangerousPrototypeKeys(item, maxDepth - 1));
  }
  const record = value as Record<string, unknown>;
  return Object.keys(record).some(key => {
    if (DANGEROUS_KEYS.has(key)) return true;
    const child = record[key];
    return !!child && typeof child === 'object' && hasDangerousPrototypeKeys(child, maxDepth - 1);
  });
}
