import crypto from 'node:crypto';
import { config } from './config.js';

// Sub-keys derived from the single APP_SECRET (domain separation).
const encKey = crypto.createHash('sha256').update('ish:enc:' + config.secret).digest(); // 32 bytes
export const jwtSecret = crypto.createHash('sha256').update('ish:jwt:' + config.secret).digest('hex');

/** AES-256-GCM. Output format: v1.<iv>.<tag>.<ciphertext> (base64url) */
export function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encKey, iv);
  const ct = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), ct.toString('base64url')].join('.');
}

export function decryptSecret(blob) {
  const [v, iv, tag, ct] = String(blob).split('.');
  if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Invalid encrypted value');
  const d = crypto.createDecipheriv('aes-256-gcm', encKey, Buffer.from(iv, 'base64url'));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
}

export function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

export const uid = () => crypto.randomUUID();
export const randomToken = (n = 24) => crypto.randomBytes(n).toString('base64url');
