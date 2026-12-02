import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..', '..');
// Load the repo-root .env regardless of the cwd (npm workspaces run from ./server)
dotenv.config({ path: path.join(ROOT, '.env') });

const env = process.env;
export const isProd = env.NODE_ENV === 'production';

const dataDir = path.resolve(ROOT, env.DATA_DIR || 'server/data');
fs.mkdirSync(dataDir, { recursive: true });

function resolveSecret() {
  if (env.APP_SECRET && env.APP_SECRET.length >= 32) return env.APP_SECRET;
  if (isProd) {
    console.error('FATAL: APP_SECRET (>= 32 chars) is required in production.');
    process.exit(1);
  }
  const f = path.join(dataDir, '.dev-secret');
  try {
    return fs.readFileSync(f, 'utf8').trim();
  } catch {
    const s = crypto.randomBytes(48).toString('base64url');
    fs.writeFileSync(f, s, { mode: 0o600 });
    console.warn('[config] APP_SECRET not set - generated a development secret in', f);
    return s;
  }
}

const adminEmail = (env.ADMIN_EMAIL || 'admin@example.local').trim().toLowerCase();
let adminPassword = env.ADMIN_PASSWORD || '';
if (!env.ADMIN_PASSWORD && !env.ADMIN_PASSWORD_HASH) {
  if (isProd) {
    console.error('FATAL: set ADMIN_PASSWORD or ADMIN_PASSWORD_HASH in production.');
    process.exit(1);
  }
  adminPassword = 'change-me-now';
  console.warn('[config] ADMIN_PASSWORD not set - using the development default "change-me-now".');
}
if (isProd && adminPassword === 'change-me-now') {
  console.error('FATAL: refuse to start in production with the default admin password.');
  process.exit(1);
}

export const config = {
  port: Number(env.PORT) || 8787,
  isProd,
  publicUrl: env.PUBLIC_URL || `http://localhost:${Number(env.PORT) || 8787}`,
  dataDir,
  mongoUri: env.MONGODB_URI || '',
  mongoDb: env.MONGODB_DB || 'iphone_smart_hub',
  seedDemo: (env.SEED_DEMO_DATA ?? 'true') !== 'false',
  secret: resolveSecret(),
  admin: { email: adminEmail, password: adminPassword, hash: env.ADMIN_PASSWORD_HASH || '' },
  clientDist: path.join(ROOT, 'client', 'dist'),
};
