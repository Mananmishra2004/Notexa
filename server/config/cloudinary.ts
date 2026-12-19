import { v2 as cloudinary } from 'cloudinary';
import { env } from './env.ts';

let configured = false;

function ensureCloudinaryConfig(): boolean {
  if (configured) return true;

  if (env.cloudinaryUrl) {
    cloudinary.config({ secure: true });
    configured = true;
    return true;
  }

  if (env.cloudinaryCloudName && env.cloudinaryApiKey && env.cloudinaryApiSecret) {
    cloudinary.config({
      cloud_name: env.cloudinaryCloudName,
      api_key: env.cloudinaryApiKey,
      api_secret: env.cloudinaryApiSecret,
      secure: true,
    });
    configured = true;
    return true;
  }

  return false;
}

export function isCloudinaryConfigured(): boolean {
  return ensureCloudinaryConfig();
}

export function isTrustedCloudinaryUrl(rawUrl: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === 'res.cloudinary.com';
  } catch {
    return false;
  }
}

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
  bytes: number;
}

export function uploadBufferToCloudinary(
  buffer: Buffer,
  options: {
    folder: string;
    resourceType: 'raw' | 'image';
    publicId?: string;
    overwrite?: boolean;
    format?: string;
  }
): Promise<CloudinaryUploadResult> {
  if (!ensureCloudinaryConfig()) {
    return Promise.reject(new Error('Cloudinary is not configured.'));
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: options.folder,
        resource_type: options.resourceType,
        public_id: options.publicId,
        overwrite: options.overwrite ?? false,
        invalidate: options.overwrite ?? false,
        format: options.format,
        use_filename: false,
      },
      (error, result) => {
        if (error || !result?.secure_url || !result?.public_id) {
          return reject(error || new Error('Cloudinary upload failed.'));
        }
        return resolve({
          secureUrl: result.secure_url,
          publicId: result.public_id,
          bytes: result.bytes || buffer.length,
        });
      }
    );

    stream.end(buffer);
  });
}

export async function fetchCloudinaryBuffer(url: string): Promise<Buffer> {
  if (!isTrustedCloudinaryUrl(url)) {
    throw new Error('Untrusted storage URL.');
  }
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Failed to fetch stored asset (${response.status}).`);
  }
  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export function extractCloudinaryPublicIdFromUrl(
  rawUrl: string | undefined
): { publicId: string; resourceType: 'raw' | 'image' } | null {
  if (!rawUrl || !isTrustedCloudinaryUrl(rawUrl)) return null;
  try {
    const parsed = new URL(rawUrl);
    // Pattern: /<cloud_name>/<resource_type>/upload/(<transforms>/)?(v12345/)?<public_id>
    const match = parsed.pathname.match(
      /^\/[^/]+\/(raw|image)\/upload\/(?:(?:[a-z]{1,3}_[^/]+)\/)*(?:v\d+\/)?(.+)$/
    );
    if (!match) return null;
    const resourceType = match[1] as 'raw' | 'image';
    let publicId = decodeURIComponent(match[2]);
    if (resourceType === 'image') {
      publicId = publicId.replace(/\.[^/.]+$/, '');
    }
    return publicId ? { publicId, resourceType } : null;
  } catch {
    return null;
  }
}

export async function deleteFromCloudinary(
  publicId: string | undefined,
  resourceType: 'raw' | 'image'
): Promise<boolean> {
  if (!publicId || !ensureCloudinaryConfig()) return false;
  try {
    const result = await cloudinary.uploader.destroy(publicId, {
      resource_type: resourceType,
      invalidate: true,
    });
    if (result?.result === 'ok') return true;
    if (result?.result === 'not found' && resourceType === 'raw') {
      const noExtId = publicId.replace(/\.[^/.]+$/, '');
      const fallback = await cloudinary.uploader.destroy(noExtId, {
        resource_type: 'image',
        invalidate: true,
      });
      return fallback?.result === 'ok' || fallback?.result === 'not found';
    }
    return result?.result === 'not found';
  } catch (err) {
    console.warn('Cloudinary cleanup warning:', (err as Error).message);
    return false;
  }
}

export function extractCloudinaryUrlsFromText(text: string | undefined): string[] {
  if (!text || typeof text !== 'string') return [];
  const matches = new Set<string>();
  const regex = /https:\/\/res\.cloudinary\.com\/[^\s"'<>()]+/gi;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    const cleaned = match[0].replace(/&amp;/g, '&').replace(/[),.;]+$/, '');
    if (isTrustedCloudinaryUrl(cleaned)) {
      matches.add(cleaned);
    }
  }
  return Array.from(matches);
}

export async function deleteCloudinaryByPrefix(
  rawPrefix: string
): Promise<{ ok: boolean; errors: string[] }> {
  const normalizedPrefix = rawPrefix.trim().replace(/^\/+|\/+$/g, '');
  if (!normalizedPrefix || !ensureCloudinaryConfig()) {
    return { ok: false, errors: normalizedPrefix ? [] : ['Empty Cloudinary prefix.'] };
  }

  // Trailing slash prevents e.g. user "123" from matching user "1234"
  const safePrefix = `${normalizedPrefix}/`;
  const errors: string[] = [];

  for (const resourceType of ['raw', 'image'] as const) {
    try {
      let nextCursor: string | undefined;
      let shouldContinue = false;
      let attempts = 0;
      do {
        const options: Record<string, unknown> = {
          resource_type: resourceType,
          invalidate: true,
        };
        if (nextCursor) {
          options.next_cursor = nextCursor;
        }
        const result = (await cloudinary.api.delete_resources_by_prefix(
          safePrefix,
          options
        )) as { partial?: boolean; next_cursor?: string };
        nextCursor = result?.next_cursor;
        shouldContinue = Boolean(result?.next_cursor || result?.partial);
        attempts += 1;
      } while (shouldContinue && attempts < 20);
    } catch (err) {
      const message =
        (err as { message?: string; error?: { message?: string } })?.error?.message ||
        (err as Error)?.message ||
        'Unknown Cloudinary prefix deletion error';
      console.warn(`Cloudinary prefix cleanup warning (${safePrefix}, ${resourceType}):`, message);
      errors.push(`${resourceType}: ${message}`);
    }
  }

  try {
    await cloudinary.api.delete_folder(normalizedPrefix);
  } catch (err) {
    const httpCode = (err as { http_code?: number; error?: { http_code?: number } })?.http_code ??
      (err as { error?: { http_code?: number } })?.error?.http_code;
    const message =
      (err as { message?: string; error?: { message?: string } })?.error?.message ||
      (err as Error)?.message ||
      '';
    // Ignore missing folder errors (expected when user never uploaded to this folder)
    if (httpCode !== 404 && !/can't find folder|not found/i.test(message)) {
      console.warn(`Cloudinary folder cleanup warning (${normalizedPrefix}):`, message);
    }
  }

  return { ok: errors.length === 0, errors };
}

