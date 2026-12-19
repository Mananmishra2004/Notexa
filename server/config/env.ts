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

export const env = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGODB_URI?.trim() || '',
  jwtSecret: process.env.JWT_SECRET?.trim() || runtimeJwtSecret,
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME?.trim() || '',
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY?.trim() || '',
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET?.trim() || '',
  cloudinaryUrl: process.env.CLOUDINARY_URL?.trim() || '',
  uploadsDir: path.resolve(process.cwd(), 'uploads'),
  dataDir: path.resolve(process.cwd(), '.data'),
  maxPdfBytes: 25 * 1024 * 1024, // 25 MB
  maxImageBytes: 5 * 1024 * 1024, // 5 MB
};
