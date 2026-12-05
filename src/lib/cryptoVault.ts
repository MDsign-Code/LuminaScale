/**
 * Client-side End-to-End Encryption Vault (Web Crypto API — AES-256-GCM + PBKDF2-SHA256).
 * Encrypts sensitive user presets, edit histories, and cloud sync snapshots before leaving the device.
 */

const PBKDF2_ITERATIONS = 150_000;
const VERIFIER_MAGIC = 'LUMINASCALE_VAULT_OK_V1';

interface EncryptedEnvelope {
  v: 1;
  alg: 'AES-256-GCM';
  kdf: 'PBKDF2-SHA256';
  iter: number;
  salt: string;
  iv: string;
  ct: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptPayload(plaintext: string, passphrase: string): Promise<string> {
  if (!passphrase || passphrase.length < 6) {
    throw new Error('Kata sandi enkripsi minimal 6 karakter.');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const encoded = new TextEncoder().encode(plaintext);

  const cipherBuffer = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    encoded
  );

  const envelope: EncryptedEnvelope = {
    v: 1,
    alg: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iter: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ct: bytesToBase64(new Uint8Array(cipherBuffer)),
  };

  return btoa(JSON.stringify(envelope));
}

export async function decryptPayload(encodedEnvelope: string, passphrase: string): Promise<string> {
  if (!passphrase) {
    throw new Error('Masukkan kata sandi brankas untuk mendekripsi data.');
  }

  let envelope: EncryptedEnvelope;
  try {
    envelope = JSON.parse(atob(encodedEnvelope)) as EncryptedEnvelope;
  } catch {
    throw new Error('Format paket enkripsi tidak valid atau rusak.');
  }

  if (
    !envelope ||
    envelope.v !== 1 ||
    envelope.alg !== 'AES-256-GCM' ||
    !envelope.salt ||
    !envelope.iv ||
    !envelope.ct
  ) {
    throw new Error('Header enkripsi AES-256-GCM tidak dikenali.');
  }

  const salt = base64ToBytes(envelope.salt);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.ct);
  const key = await deriveKey(passphrase, salt);

  try {
    const plainBuffer = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
    return new TextDecoder().decode(plainBuffer);
  } catch {
    throw new Error('Kata sandi brankas salah atau data telah termodifikasi.');
  }
}

export async function createVaultVerifier(passphrase: string): Promise<string> {
  return encryptPayload(VERIFIER_MAGIC, passphrase);
}

export async function verifyVaultPassphrase(passphrase: string, verifier: string): Promise<boolean> {
  try {
    const plain = await decryptPayload(verifier, passphrase);
    return plain === VERIFIER_MAGIC;
  } catch {
    return false;
  }
}

export async function encryptJsonObject<T>(data: T, passphrase: string): Promise<string> {
  return encryptPayload(JSON.stringify(data), passphrase);
}

export async function decryptJsonObject<T>(encodedEnvelope: string, passphrase: string): Promise<T> {
  const plain = await decryptPayload(encodedEnvelope, passphrase);
  return JSON.parse(plain) as T;
}
