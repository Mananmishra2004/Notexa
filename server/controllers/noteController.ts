import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { db, type NotePage, type NoteRecord } from '../config/database.ts';
import {
  deleteFromCloudinary,
  fetchCloudinaryBuffer,
  isCloudinaryConfigured,
  isTrustedCloudinaryUrl,
  uploadBufferToCloudinary,
} from '../config/cloudinary.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { resolveSafeUploadPath, sanitizeHtmlContent, stripHtmlToPlainText } from '../utils/sanitize.ts';

const strokeSchema = z.object({
  id: z.string(),
  tool: z.enum(['pen', 'highlighter']),
  points: z.array(z.number()),
  color: z.string().max(32),
  thickness: z.number().min(1).max(60),
  opacity: z.number().min(0.05).max(1),
});

const shapeSchema = z.object({
  id: z.string(),
  kind: z.enum(['rectangle', 'circle', 'arrow', 'line', 'sticky']),
  x: z.number(),
  y: z.number(),
  width: z.number().optional(),
  height: z.number().optional(),
  endX: z.number().optional(),
  endY: z.number().optional(),
  color: z.string().max(32),
  fillColor: z.string().max(32).optional(),
  thickness: z.number().min(1).max(40),
  opacity: z.number().min(0.05).max(1),
  text: z.string().max(1000).optional(),
});

const imageItemSchema = z.object({
  id: z.string(),
  src: z.string().max(500),
  x: z.number(),
  y: z.number(),
  width: z.number(),
  height: z.number(),
});

const notePageSchema = z.object({
  id: z.string(),
  title: z.string().max(120),
  htmlContent: z.string(),
  strokes: z.array(strokeSchema).default([]),
  shapes: z.array(shapeSchema).optional().default([]),
  images: z.array(imageItemSchema).default([]),
  backgroundColor: z.string().max(32).optional().default('#ffffff'),
  backgroundImage: z.string().max(500).optional().default(''),
  backgroundOpacity: z.number().min(0.05).max(1).optional().default(0.35),
  paperPattern: z.enum(['none', 'grid', 'lined', 'dots']).optional().default('grid'),
});

const createNoteSchema = z.object({
  title: z.string().trim().min(1).max(180).optional(),
  mode: z.enum(['typing', 'handwriting', 'mixed']).optional(),
  coverPattern: z.string().max(40).optional(),
  pages: z.array(notePageSchema).min(1).optional(),
});

const updateNoteSchema = z.object({
  title: z.string().trim().min(1, 'Note title cannot be empty').max(180).optional(),
  mode: z.enum(['typing', 'handwriting', 'mixed']).optional(),
  coverPattern: z.string().max(40).optional(),
  pages: z.array(notePageSchema).min(1).optional(),
  isFavorite: z.boolean().optional(),
  isDeleted: z.boolean().optional(),
});

function sanitizeBackgroundImage(src: string | undefined): string {
  if (!src || typeof src !== 'string') return '';
  if (src.startsWith('/api/notes/images/') || isTrustedCloudinaryUrl(src)) return src;
  return '';
}

function sanitizePages(pages: NotePage[]): NotePage[] {
  return pages.map((page, index) => ({
    id: page.id || crypto.randomBytes(8).toString('hex'),
    title: (page.title || `Page ${index + 1}`).slice(0, 120),
    htmlContent: sanitizeHtmlContent(page.htmlContent || ''),
    strokes: Array.isArray(page.strokes) ? page.strokes : [],
    shapes: Array.isArray(page.shapes) ? page.shapes : [],
    images: Array.isArray(page.images)
      ? page.images.filter(
          (img) =>
            img &&
            typeof img.src === 'string' &&
            (img.src.startsWith('/api/notes/images/') || isTrustedCloudinaryUrl(img.src))
        )
      : [],
    backgroundColor: typeof page.backgroundColor === 'string' && /^#[0-9a-fA-F]{3,8}$/.test(page.backgroundColor)
      ? page.backgroundColor
      : '#ffffff',
    backgroundImage: sanitizeBackgroundImage(page.backgroundImage),
    backgroundOpacity: typeof page.backgroundOpacity === 'number'
      ? Math.max(0.05, Math.min(1, page.backgroundOpacity))
      : 0.35,
    paperPattern: page.paperPattern || 'grid',
  }));
}

function buildPreview(pages: NotePage[]): string {
  const combined = pages
    .map((p) => stripHtmlToPlainText(p.htmlContent))
    .filter(Boolean)
    .join(' ');
  return combined.slice(0, 280);
}

export async function syncNoteSnapshotToCloudinary(note: NoteRecord): Promise<NoteRecord> {
  const snapshotJson = JSON.stringify({
    id: note.id,
    userId: note.userId,
    title: note.title,
    mode: note.mode,
    coverPattern: note.coverPattern,
    pages: note.pages,
    plainText: note.content,
    updatedAt: note.updatedAt,
  });
  const storageSizeBytes = Buffer.byteLength(snapshotJson, 'utf8');

  if (!isCloudinaryConfigured()) {
    const updated = await db.notes.updateForUser(note.id, note.userId, {
      storageProvider: 'local',
      storageSizeBytes,
    });
    return updated || { ...note, storageProvider: 'local', storageSizeBytes };
  }

  try {
    const uploaded = await uploadBufferToCloudinary(Buffer.from(snapshotJson, 'utf8'), {
      folder: `notespace/notes/${note.userId}`,
      resourceType: 'raw',
      publicId: `note_${note.id}.json`,
      overwrite: true,
    });
    const updated = await db.notes.updateForUser(note.id, note.userId, {
      cloudinaryPublicId: uploaded.publicId,
      cloudinaryNoteUrl: uploaded.secureUrl,
      storageProvider: 'cloudinary',
      storageSizeBytes,
    });
    return (
      updated || {
        ...note,
        cloudinaryPublicId: uploaded.publicId,
        cloudinaryNoteUrl: uploaded.secureUrl,
        storageProvider: 'cloudinary',
        storageSizeBytes,
      }
    );
  } catch (err) {
    console.warn('Note Cloudinary sync fallback to DB record:', (err as Error).message);
    return note;
  }
}

async function hydrateNoteFromCloudinary(note: NoteRecord): Promise<NoteRecord> {
  if (
    note.storageProvider !== 'cloudinary' ||
    !note.cloudinaryNoteUrl ||
    !isTrustedCloudinaryUrl(note.cloudinaryNoteUrl) ||
    !isCloudinaryConfigured()
  ) {
    return note;
  }
  try {
    const buf = await fetchCloudinaryBuffer(note.cloudinaryNoteUrl);
    const parsed = JSON.parse(buf.toString('utf8')) as { pages?: NotePage[] };
    if (Array.isArray(parsed.pages) && parsed.pages.length > 0) {
      return { ...note, pages: sanitizePages(parsed.pages) };
    }
  } catch {
    // Fallback cleanly to MongoDB stored pages
  }
  return note;
}

export async function listNotes(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';
    const filter = typeof req.query.filter === 'string' ? req.query.filter : 'active';
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '50'), 10) || 50));

    let items = await db.notes.listByUser(req.user.id);

    if (filter === 'trash') {
      items = items.filter((n) => n.isDeleted);
    } else if (filter === 'favorites') {
      items = items.filter((n) => !n.isDeleted && n.isFavorite);
    } else if (filter === 'recent') {
      items = items
        .filter((n) => !n.isDeleted && n.lastOpenedAt)
        .sort((a, b) => (b.lastOpenedAt || '').localeCompare(a.lastOpenedAt || ''));
    } else {
      items = items.filter((n) => !n.isDeleted);
    }

    if (search) {
      items = items.filter(
        (n) =>
          n.title.toLowerCase().includes(search) ||
          n.content.toLowerCase().includes(search)
      );
    }

    if (filter !== 'recent') {
      if (sort === 'oldest') {
        items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      } else if (sort === 'name') {
        items.sort((a, b) => a.title.localeCompare(b.title));
      } else {
        items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      }
    }

    const total = items.length;
    const start = (page - 1) * limit;
    const paginated = items.slice(start, start + limit);

    return res.json({
      notes: paginated,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    console.error('List notes error:', err);
    return res.status(500).json({ error: 'Failed to load notes.' });
  }
}

export async function createNote(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const parsed = createNoteSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid note payload.' });
    }

    const initialPages: NotePage[] = parsed.data.pages
      ? sanitizePages(parsed.data.pages)
      : [
          {
            id: crypto.randomBytes(8).toString('hex'),
            title: 'Page 1',
            htmlContent: '',
            strokes: [],
            shapes: [],
            images: [],
            backgroundColor: '#ffffff',
            backgroundImage: '',
            backgroundOpacity: 0.35,
            paperPattern: 'grid',
          },
        ];

    const created = await db.notes.create({
      userId: req.user.id,
      title: parsed.data.title || 'Untitled Note',
      content: buildPreview(initialPages),
      mode: parsed.data.mode || 'mixed',
      coverPattern: parsed.data.coverPattern || 'geometric-1',
      pages: initialPages,
      cloudinaryPublicId: '',
      cloudinaryNoteUrl: '',
      storageProvider: isCloudinaryConfigured() ? 'cloudinary' : 'local',
      storageSizeBytes: 0,
      isFavorite: false,
      isDeleted: false,
      lastOpenedAt: new Date().toISOString(),
    });
    const note = await syncNoteSnapshotToCloudinary(created);
    return res.status(201).json({ note });
  } catch (err) {
    console.error('Create note error:', err);
    return res.status(500).json({ error: 'Failed to create note.' });
  }
}

export async function getNote(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const id = String(req.params.id || '');
    const note = await db.notes.findByIdForUser(id, req.user.id);
    if (!note) return res.status(404).json({ error: 'Note not found.' });

    const target =
      req.query.open === '1'
        ? (await db.notes.updateForUser(id, req.user.id, {
            lastOpenedAt: new Date().toISOString(),
          })) || note
        : note;

    const hydrated = await hydrateNoteFromCloudinary(target);
    return res.json({ note: hydrated });
  } catch (err) {
    console.error('Get note error:', err);
    return res.status(500).json({ error: 'Failed to fetch note.' });
  }
}

export async function updateNote(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const id = String(req.params.id || '');
    const parsed = updateNoteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid note update.' });
    }

    const patch: Record<string, unknown> = {};
    if (parsed.data.title !== undefined) patch.title = parsed.data.title;
    if (parsed.data.mode !== undefined) patch.mode = parsed.data.mode;
    if (parsed.data.coverPattern !== undefined) patch.coverPattern = parsed.data.coverPattern;
    if (parsed.data.isFavorite !== undefined) patch.isFavorite = parsed.data.isFavorite;
    if (parsed.data.isDeleted !== undefined) patch.isDeleted = parsed.data.isDeleted;
    if (parsed.data.pages !== undefined) {
      const sanitized = sanitizePages(parsed.data.pages);
      patch.pages = sanitized;
      patch.content = buildPreview(sanitized);
    }

    const updated = await db.notes.updateForUser(id, req.user.id, patch);
    if (!updated) return res.status(404).json({ error: 'Note not found.' });

    const contentChanged =
      parsed.data.title !== undefined ||
      parsed.data.mode !== undefined ||
      parsed.data.coverPattern !== undefined ||
      parsed.data.pages !== undefined;

    const finalNote = contentChanged ? await syncNoteSnapshotToCloudinary(updated) : updated;
    return res.json({ note: finalNote });
  } catch (err) {
    console.error('Update note error:', err);
    return res.status(500).json({ error: 'Failed to save note.' });
  }
}

export async function duplicateNote(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const id = String(req.params.id || '');
    const rawSource = await db.notes.findByIdForUser(id, req.user.id);
    if (!rawSource) return res.status(404).json({ error: 'Note not found.' });
    const source = await hydrateNoteFromCloudinary(rawSource);

    const clonedPages = source.pages.map((p) => ({
      ...p,
      id: crypto.randomBytes(8).toString('hex'),
    }));

    const created = await db.notes.create({
      userId: req.user.id,
      title: `${source.title} (Copy)`,
      content: source.content,
      mode: source.mode,
      coverPattern: source.coverPattern,
      pages: clonedPages,
      cloudinaryPublicId: '',
      cloudinaryNoteUrl: '',
      storageProvider: isCloudinaryConfigured() ? 'cloudinary' : 'local',
      storageSizeBytes: 0,
      isFavorite: false,
      isDeleted: false,
      lastOpenedAt: new Date().toISOString(),
    });
    const copy = await syncNoteSnapshotToCloudinary(created);
    return res.status(201).json({ note: copy });
  } catch (err) {
    console.error('Duplicate note error:', err);
    return res.status(500).json({ error: 'Failed to duplicate note.' });
  }
}

export async function deleteNotePermanently(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const id = String(req.params.id || '');
    const existing = await db.notes.findByIdForUser(id, req.user.id);
    if (!existing) return res.status(404).json({ error: 'Note not found.' });

    const deleted = await db.notes.deleteForUser(id, req.user.id);
    if (!deleted) return res.status(404).json({ error: 'Note not found.' });

    if (existing.cloudinaryPublicId) {
      await deleteFromCloudinary(existing.cloudinaryPublicId, 'raw');
    }
    return res.json({ message: 'Note deleted permanently.' });
  } catch (err) {
    console.error('Delete note error:', err);
    return res.status(500).json({ error: 'Failed to delete note.' });
  }
}

export async function uploadNoteImage(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'Please select an image file.' });
    }

    if (isCloudinaryConfigured()) {
      const uploaded = await uploadBufferToCloudinary(req.file.buffer, {
        folder: `notespace/note-images/${req.user.id}`,
        resourceType: 'image',
      });
      return res.status(201).json({ url: uploaded.secureUrl });
    }

    const ext = path.extname(req.file.originalname).toLowerCase();
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp'].includes(ext) ? ext : '.png';
    const fileName = `note_${crypto.randomBytes(12).toString('hex')}${safeExt}`;
    const safePath = resolveSafeUploadPath('note-images', fileName);
    if (!safePath) return res.status(500).json({ error: 'Invalid upload destination.' });
    fs.writeFileSync(safePath, req.file.buffer);
    return res.status(201).json({
      url: `/api/notes/images/${encodeURIComponent(fileName)}`,
    });
  } catch (err) {
    console.error('Note image upload error:', err);
    return res.status(500).json({ error: 'Failed to upload image.' });
  }
}

export function serveNoteImage(req: Request, res: Response) {
  const fileName = String(req.params.fileName || '');
  const safePath = resolveSafeUploadPath('note-images', fileName);
  if (!safePath || !fs.existsSync(safePath)) {
    return res.status(404).json({ error: 'Image not found.' });
  }
  return res.sendFile(safePath);
}
