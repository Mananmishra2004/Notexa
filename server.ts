import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response, type NextFunction } from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import { env } from './server/config/env.ts';
import { connectDatabase } from './server/config/database.ts';
import { verifyCsrfForMutations } from './server/middleware/auth.ts';
import authRoutes from './server/routes/authRoutes.ts';
import pdfRoutes from './server/routes/pdfRoutes.ts';
import noteRoutes from './server/routes/noteRoutes.ts';
import dashboardRoutes from './server/routes/dashboardRoutes.ts';
import aiRoutes from './server/routes/aiRoutes.js';

async function startServer() {
  await connectDatabase();

  const app = express();
  app.set('trust proxy', 1);

  app.use(cookieParser());
  app.use(express.json({ limit: '12mb' }));
  app.use(express.urlencoded({ extended: true }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.use('/api', verifyCsrfForMutations);
  app.use('/api/auth', authRoutes);
  app.use('/api/pdfs', pdfRoutes);
  app.use('/api/notes', noteRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/ai', aiRoutes);

  // API error handler including Multer upload limits
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      return next(err);
    }
    if (err instanceof multer.MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ error: 'Uploaded file exceeds the maximum allowed size.' });
      }
      return res.status(400).json({ error: err.message });
    }
    if (err instanceof Error) {
      return res.status(400).json({ error: err.message });
    }
    return res.status(500).json({ error: 'Unexpected server error.' });
  });

  if (env.nodeEnv !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Application build not found.');
      }
    });
  }

  app.listen(process.env.PORT|| 5000,  () => {
    console.log(`NoteSpace server listening on :${process.env.PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start NoteSpace server:', err);
  process.exit(1);
});
