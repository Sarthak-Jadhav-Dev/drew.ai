import cors from 'cors';
import 'dotenv/config';
import express from 'express';
import { connectDatabase } from './db.js';
import { apiRouter } from './routes/api.js';
import { authRouter } from './routes/auth.js';
import { byokRouter } from './routes/byok.js';
import { byosRouter } from './routes/byos.js';
import { startKeepAlive } from './utils/keepAlive.js';

const PORT = Number(process.env.PORT) || 5000;
const CORS_ORIGIN = process.env.CORS_ORIGIN?.trim() || 'http://localhost:5173';

export const app = express();
app.use(
  cors({
    origin: CORS_ORIGIN === '*' ? true : CORS_ORIGIN.split(',').map((s) => s.trim()),
    credentials: true,
  })
);
app.use(express.json({ limit: '15mb' }));

app.use('/api/auth', authRouter);
app.use('/api/byok', byokRouter);
app.use('/api/byos', byosRouter);
app.use('/api', apiRouter);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[server] Unhandled error:', err);
  res.status(500).json({
    error: err instanceof Error ? err.message : 'Internal server error',
  });
});

async function bootstrap() {
  const dbMode = await connectDatabase();
  app.listen(PORT, () => {
    console.log(`[server] Drew Backend listening on http://localhost:${PORT} (db=${dbMode})`);
    startKeepAlive();
  });
}

// Start server only when executed directly (allows importing `app` in tests)
const isDirectRun =
  typeof process.argv[1] === 'string' &&
  (process.argv[1].endsWith('server.js') || process.argv[1].endsWith('server.ts'));

if (isDirectRun) {
  bootstrap().catch((err) => {
    console.error('[server] Failed to bootstrap:', err);
    process.exit(1);
  });
}
