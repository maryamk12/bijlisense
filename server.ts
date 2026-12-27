import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ApiError, mapGeminiError } from './api/_lib/gemini.ts';
import {
  handleDecodeBill,
  handleDraftComplaint,
  handleExplainCharges,
  handleReadMeter,
  handleSavingTips,
} from './api/_lib/handlers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function wrapExpressHandler<T>(handler: (body: unknown) => Promise<T>) {
  return async (req: Request, res: Response): Promise<void> => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
      const result = await handler(req.body);
      res.status(200).json(result);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : mapGeminiError(err);
      res.status(apiErr.status).json({
        error: apiErr.message,
        code: apiErr.code,
      });
    }
  };
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/decode-bill', wrapExpressHandler(handleDecodeBill));
  app.post('/api/explain-charges', wrapExpressHandler(handleExplainCharges));
  app.post('/api/read-meter', wrapExpressHandler(handleReadMeter));
  app.post('/api/saving-tips', wrapExpressHandler(handleSavingTips));
  app.post('/api/draft-complaint', wrapExpressHandler(handleDraftComplaint));

  app.use('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Production build not found. Run npm run build first.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`BijliSense server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BijliSense server:', err);
  process.exit(1);
});
