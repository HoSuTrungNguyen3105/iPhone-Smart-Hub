import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { ZodError } from 'zod';
import { config } from './config.js';
import { createStore } from './store/index.js';
import { seedIfNeeded } from './seed.js';
import { buildApi } from './routes.js';
import { envelope } from './envelope.js';

export async function createApp() {
  const store = await createStore();
  await seedIfNeeded(store, { seedDemo: config.seedDemo });

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind Render/Fly/nginx; needed for rate limiting + secure cookies
  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: true,
        directives: {
          'img-src': ["'self'", 'data:'],
          'style-src': ["'self'", "'unsafe-inline'"],
          'connect-src': ["'self'"],
          'upgrade-insecure-requests': config.isProd ? [] : null,
        },
      },
      hsts: config.isProd,
    }),
  );
  app.use(cookieParser());
  app.use(express.json({ limit: '1mb' }));
  app.use(express.text({ type: ['text/plain'], limit: '256kb' }));

  app.use('/api', envelope);
  app.use('/api', buildApi(store));
  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

  // Serve the built client (single-process deploy)
  if (fs.existsSync(path.join(config.clientDist, 'index.html'))) {
    app.use(express.static(config.clientDist, { maxAge: '1h', index: false }));
    app.get('*', (req, res) => {
      res.setHeader('cache-control', 'no-cache');
      res.sendFile(path.join(config.clientDist, 'index.html'));
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof ZodError) {
      return res.status(400).json({ error: err.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; ') });
    }
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON body' });
    const status = err.status && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) console.error('[error]', err);
    res.status(status).json({ error: status >= 500 && config.isProd ? 'Internal server error' : err.message });
  });

  return { app, store };
}

// Start only when run directly (not when imported by tests).
// Compare via pathToFileURL so it also matches on Windows, where
// process.argv[1] uses backslashes and import.meta.url is file:///C:/...
const isMain = process.argv[1] ? pathToFileURL(process.argv[1]).href === import.meta.url : false;
if (isMain) {
  const { app, store } = await createApp();
  const server = app.listen(config.port, () => {
    console.log(`iPhone Smart Hub API listening on :${config.port}  (storage: ${store.kind}, env: ${config.isProd ? 'production' : 'development'})`);
  });
  const stop = async () => {
    server.close();
    await store.close?.();
    process.exit(0);
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}
