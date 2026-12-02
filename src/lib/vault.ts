import type { VaultCheck, VaultPayload } from './types';

const enc = new TextEncoder();
const dec = new TextDecoder();
const ITERATIONS = 210000;

export function cryptoAvailable(): boolean {
  return !!globalThis.crypto?.subtle;
}

function assertCrypto() {
  if (!cryptoAvailable()) {
    throw new Error('Web Crypto is not available. Open this app over HTTPS or on localhost.');
  }
}

export function bytesToB64(bytes: Uint8Array): string {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(s);
}

export function b64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveKey(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  assertCrypto();
  const material = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** AES-GCM + PBKDF2. The passphrase is never stored. */
export async function encryptText(passphrase: string, plaintext: string): Promise<VaultPayload> {
  assertCrypto();
  if (!passphrase) throw new Error('Passphrase is required');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, ITERATIONS);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext));
  return { version: 1, ciphertext: bytesToB64(new Uint8Array(ct)), iv: bytesToB64(iv), salt: bytesToB64(salt), iterations: ITERATIONS };
}

export async function decryptText(passphrase: string, payload: VaultPayload): Promise<string> {
  assertCrypto();
  if (!passphrase) throw new Error('Passphrase is required');
  const salt = b64ToBytes(payload.salt);
  const iv = b64ToBytes(payload.iv);
  const key = await deriveKey(passphrase, salt, payload.iterations || ITERATIONS);
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, b64ToBytes(payload.ciphertext));
    return dec.decode(pt);
  } catch {
    throw new Error('Wrong passphrase, or the encrypted data is corrupted.');
  }
}

export async function encryptJson(passphrase: string, value: unknown): Promise<VaultPayload> {
  return encryptText(passphrase, JSON.stringify(value));
}

export async function decryptJson<T>(passphrase: string, payload: VaultPayload): Promise<T> {
  return JSON.parse(await decryptText(passphrase, payload)) as T;
}

const CHECK_TEXT = 'iphone-smart-hub-vault-check-v1';

export async function createVaultCheck(passphrase: string): Promise<VaultCheck> {
  return { payload: await encryptText(passphrase, CHECK_TEXT), createdAt: new Date().toISOString() };
}

export async function verifyVaultCheck(passphrase: string, check: VaultCheck | null): Promise<boolean> {
  if (!check) return false;
  try {
    return (await decryptText(passphrase, check.payload)) === CHECK_TEXT;
  } catch {
    return false;
  }
}

export interface PasswordOptions {
  length: number;
  upper: boolean;
  lower: boolean;
  digits: boolean;
  symbols: boolean;
  excludeAmbiguous: boolean;
}

const SETS = {
  upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lower: 'abcdefghijklmnopqrstuvwxyz',
  digits: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{};:,.?/',
};
const AMBIGUOUS = /[Il1O0o]/g;

export function generatePassword(opts: PasswordOptions): string {
  let pool = '';
  if (opts.upper) pool += SETS.upper;
  if (opts.lower) pool += SETS.lower;
  if (opts.digits) pool += SETS.digits;
  if (opts.symbols) pool += SETS.symbols;
  if (opts.excludeAmbiguous) pool = pool.replace(AMBIGUOUS, '');
  if (!pool) pool = SETS.lower;
  const len = Math.max(6, Math.min(128, Math.floor(opts.length) || 20));
  const out: string[] = [];
  const arr = new Uint32Array(len);
  crypto.getRandomValues(arr);
  for (let i = 0; i < len; i++) out.push(pool[arr[i] % pool.length]);
  return out.join('');
}

export function passwordStrength(pw: string): { score: number; label: string; tone: string } {
  let score = 0;
  if (pw.length >= 12) score++;
  if (pw.length >= 18) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^a-zA-Z0-9]/.test(pw)) score++;
  if (score <= 1) return { score, label: 'Weak', tone: 'bad' };
  if (score <= 3) return { score, label: 'Fair', tone: 'warn' };
  return { score, label: 'Strong', tone: 'good' };
}

/** A self-contained encrypted package that can be copied, downloaded or put in a QR code. */
export function payloadToShareCode(payload: VaultPayload): string {
  return `ISHVAULT1:${bytesToB64(enc.encode(JSON.stringify(payload)))}`;
}

export function parseShareCode(code: string): VaultPayload {
  const t = code.trim();
  if (!t.startsWith('ISHVAULT1:')) throw new Error('Not an iPhone Smart Hub vault package');
  const payload = JSON.parse(dec.decode(b64ToBytes(t.slice('ISHVAULT1:'.length))));
  if (!payload || payload.version !== 1 || !payload.ciphertext || !payload.iv || !payload.salt) {
    throw new Error('Malformed vault package');
  }
  return payload;
}
