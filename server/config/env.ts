import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';

const serverEnvPath = path.resolve(process.cwd(), 'server/.env');
const rootEnvPath = path.resolve(process.cwd(), '.env');

// Load server/.env first (without overriding platform-injected secrets), then root .env
if (fs.existsSync(serverEnvPath)) {
  dotenv.config({ path: serverEnvPath });
}
if (fs.existsSync(rootEnvPath)) {
  dotenv.config({ path: rootEnvPath });
}

const runtimeJwtSecret = crypto.randomBytes(32).toString('hex');

function parseOrigins(...rawValues: Array<string | undefined>): string[] {
  const origins = new Set<string>();
  for (const raw of rawValues) {
    if (!raw) continue;
    for (const part of raw.split(',')) {
      const cleaned = part.trim().replace(/\/+$/, '');
      if (!cleaned) continue;
      try {
        const parsed = new URL(cleaned);
        if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
          origins.add(parsed.origin);
        }
      } catch {
        // Ignore malformed origin entries
      }
    }
  }
  return Array.from(origins);
}

const defaultOrigins = [
  'https://notexa-1.web.app',
  'https://notexa-1.firebaseapp.com',
  'http://localhost:5173',
  'http://localhost:4173',
  'http://localhost:3000',
  'http://localhost:5000',
  'http://127.0.0.1:5173',
  'http://127.0.0.1:4173',
  'http://127.0.0.1:3000',
  'http://127.0.0.1:5000',
];

export const env = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGODB_URI?.trim() || '',
  jwtSecret: process.env.JWT_SECRET?.trim() || runtimeJwtSecret,
  allowedOrigins: Array.from(
    new Set([
      ...defaultOrigins,
      ...parseOrigins(
        process.env.ALLOWED_ORIGINS,
        process.env.FRONTEND_URL,
        process.env.CLIENT_URL
      ),
    ])
  ),
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() || '',
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY?.trim() || '',
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET?.trim() || '',
  cloudinaryUrl: process.env.CLOUDINARY_URL?.trim() || '',
  uploadsDir: path.resolve(process.cwd(), 'uploads'),
  dataDir: path.resolve(process.cwd(), '.data'),
  maxPdfBytes: 25 * 1024 * 1024, // 25 MB
  maxImageBytes: 5 * 1024 * 1024, // 5 MB
};
