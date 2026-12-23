import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './services/logger.js';
import { apiRouter } from './routes/index.js';
import { errorHandler, notFound } from './middleware/error.js';
import { authClient } from './config/supabase.js';
import { hooksRouter } from './routes/hooks.js';

export const app = express();

app.disable('x-powered-by');
// Behind Render's proxy: use the real client IP for rate limiting.
if (env.NODE_ENV === 'production') app.set('trust proxy', 1);
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        ...helmet.contentSecurityPolicy.getDefaultDirectives(),
        // the browser talks to Supabase directly for sign-in
        'connect-src': ["'self'", env.SUPABASE_URL],
      },
    },
  }),
);
app.use(cors({ origin: env.CLIENT_ORIGIN }));
app.use(express.json({ limit: '1mb' }));
app.use(pinoHttp({ logger }));
app.use('/api', rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false }));
app.use('/api', apiRouter);
app.use(hooksRouter);

// Public one-click opt-out. The secret token in the link is the only credential; the database function does the rest.
const page = (title: string, text: string) =>
  `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><body style="font-family:system-ui,sans-serif;max-width:480px;margin:15vh auto;padding:0 20px;color:#0f1f1c"><h1 style="font-size:24px">${title}</h1><p style="color:#555">${text}</p></body>`;
app.get(
  '/unsubscribe/:token',
  rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }),
  async (req, res) => {
    const token = String(req.params.token);
    if (!/^[0-9a-f-]{36}$/i.test(token)) return void res.status(400).send(page('Invalid link', 'This unsubscribe link is not valid.'));
    const { data, error } = await authClient.rpc('opt_out_by_token', { p_token: token });
    if (error) {
      logger.error({ error }, 'Opt-out failed');
      return void res.status(500).send(page('Something went wrong', 'We could not process your request. Please reply to the email and ask to be removed.'));
    }
    if (!data) return void res.status(404).send(page('Link not found', 'This link is no longer valid.'));
    res.send(page('You’re unsubscribed', 'We won’t contact you again. Sorry for the interruption.'));
  },
);

// In production one service serves both the API and the built React app.
if (env.NODE_ENV === 'production') {
  const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../client/dist');
  app.use(express.static(clientDist));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api')) return next();
    res.sendFile(path.join(clientDist, 'index.html'));
  });
}

app.use(notFound);
app.use(errorHandler);
