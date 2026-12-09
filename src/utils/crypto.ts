// Real Web Crypto API (SHA-256 & AES-256-GCM) security helpers

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  // Fallback deterministic digest if subtle is unavailable in non-secure context
  let h1 = 0x811c9dc5;
  for (let i = 0; i < data.length; i++) {
    h1 ^= data[i];
    h1 = Math.imul(h1, 0x01000193);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0');
}

export async function hashPinWithSalt(pin: string, salt: string): Promise<string> {
  return sha256Hex(`echolive-pin-v1:${salt}:${pin}`);
}

export function generateSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return toBase64(bytes);
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function deriveAesKey(passphrase: string, roomId: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(`echolive-e2ee-v1:${roomId}`),
      iterations: 100000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export const E2EE_PREFIX = 'enc:v1:';

export function isEncryptedPayload(content: string): boolean {
  return typeof content === 'string' && content.startsWith(E2EE_PREFIX);
}

export async function encryptRoomText(
  plaintext: string,
  passphrase: string,
  roomId: string
): Promise<string> {
  if (!passphrase || typeof crypto === 'undefined' || !crypto.subtle) {
    return plaintext;
  }
  const key = await deriveAesKey(passphrase, roomId);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, encoded);
  const cipherBytes = new Uint8Array(cipherBuffer);
  return `${E2EE_PREFIX}${toBase64(iv)}.${toBase64(cipherBytes)}`;
}

export async function decryptRoomText(
  payload: string,
  passphrase: string,
  roomId: string
): Promise<{ text: string; decrypted: boolean; locked: boolean }> {
  if (!isEncryptedPayload(payload)) {
    return { text: payload, decrypted: false, locked: false };
  }
  if (!passphrase || typeof crypto === 'undefined' || !crypto.subtle) {
    return {
      text: '🔒 Encrypted message — enter room E2E passphrase to unlock',
      decrypted: false,
      locked: true,
    };
  }
  try {
    const raw = payload.slice(E2EE_PREFIX.length);
    const [ivB64, cipherB64] = raw.split('.');
    if (!ivB64 || !cipherB64) {
      return { text: '🔒 Encrypted message (invalid format)', decrypted: false, locked: true };
    }
    const iv = fromBase64(ivB64);
    const cipherBytes = fromBase64(cipherB64);
    const key = await deriveAesKey(passphrase, roomId);
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: new Uint8Array(iv) },
      key,
      new Uint8Array(cipherBytes)
    );
    return {
      text: new TextDecoder().decode(plainBuffer),
      decrypted: true,
      locked: false,
    };
  } catch {
    return {
      text: '🔒 Encrypted message — incorrect room passphrase',
      decrypted: false,
      locked: true,
    };
  }
}
