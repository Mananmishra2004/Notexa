import path from 'node:path';
import { env } from '../config/env.ts';

export function resolveSafeUploadPath(subDir: 'pdfs' | 'avatars' | 'note-images', fileName: string): string | null {
  const baseDir = path.resolve(env.uploadsDir, subDir);
  const cleanName = path.basename(fileName);
  const resolved = path.resolve(baseDir, cleanName);
  if (!resolved.startsWith(baseDir + path.sep)) {
    return null;
  }
  return resolved;
}

export function sanitizeHtmlContent(rawHtml: string): string {
  if (typeof rawHtml !== 'string') return '';
  return rawHtml
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<(iframe|object|embed|form|button|meta|link|base)[^>]*>/gi, '')
    .replace(/<\/(iframe|object|embed|form)>/gi, '')
    .replace(/<input\b([^>]*)>/gi, (_match, attrs: string) => {
      if (!/\btype\s*=\s*(['"]?)checkbox\1/i.test(attrs)) {
        return '';
      }
      const isChecked = /\bchecked(?:\s*=|\b)/i.test(attrs);
      return `<input type="checkbox"${isChecked ? ' checked' : ''} class="mr-2 h-4 w-4 accent-blue-600 align-middle cursor-pointer">`;
    })
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(['"])\s*(javascript:|vbscript:|data:text\/html)[\s\S]*?\2/gi, '$1=$2#$2');
}

export function stripHtmlToPlainText(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
