import type { Response } from 'express';
import { z } from 'zod';
import { db } from '../config/database.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';

const annotationItemSchema = z.object({
  id: z.string().optional(),
  pageNumber: z.number().int().min(1),
  annotationType: z.enum([
    'pen',
    'highlighter',
    'text',
    'underline',
    'strikethrough',
    'rectangle',
    'circle',
    'arrow',
    'stamp',
  ]),
  coordinates: z.object({
    points: z.array(z.number()).optional(),
    x: z.number().optional(),
    y: z.number().optional(),
    width: z.number().optional(),
    height: z.number().optional(),
    endX: z.number().optional(),
    endY: z.number().optional(),
  }),
  color: z.string().max(32),
  thickness: z.number().min(0.5).max(80),
  opacity: z.number().min(0.05).max(1),
  textContent: z.string().max(4000).optional().default(''),
  fontSize: z.number().min(8).max(96).optional().default(16),
});

const replaceAnnotationsSchema = z.object({
  annotations: z.array(annotationItemSchema).max(5000),
});

const bookmarkSchema = z.object({
  pageNumber: z.number().int().min(1),
  title: z.string().trim().min(1, 'Bookmark title is required').max(120),
});

export async function getPdfAnnotations(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const pdfId = String(req.params.id || '');
    const pdf = await db.pdfs.findByIdForUser(pdfId, req.user.id);
    if (!pdf) return res.status(404).json({ error: 'Document not found.' });

    const annotations = await db.annotations.listByPdfForUser(pdfId, req.user.id);
    return res.json({ annotations });
  } catch (err) {
    console.error('Get annotations error:', err);
    return res.status(500).json({ error: 'Failed to load annotations.' });
  }
}

export async function savePdfAnnotations(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const pdfId = String(req.params.id || '');
    const pdf = await db.pdfs.findByIdForUser(pdfId, req.user.id);
    if (!pdf) return res.status(404).json({ error: 'Document not found.' });

    const parsed = replaceAnnotationsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid annotation payload.' });
    }

    const saved = await db.annotations.replaceForPdf(pdfId, req.user.id, parsed.data.annotations);
    return res.json({ annotations: saved });
  } catch (err) {
    console.error('Save annotations error:', err);
    return res.status(500).json({ error: 'Failed to save annotations.' });
  }
}

export async function getPdfBookmarks(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const pdfId = String(req.params.id || '');
    const pdf = await db.pdfs.findByIdForUser(pdfId, req.user.id);
    if (!pdf) return res.status(404).json({ error: 'Document not found.' });

    const bookmarks = await db.bookmarks.listByPdfForUser(pdfId, req.user.id);
    return res.json({ bookmarks });
  } catch (err) {
    console.error('Get bookmarks error:', err);
    return res.status(500).json({ error: 'Failed to load bookmarks.' });
  }
}

export async function createPdfBookmark(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const pdfId = String(req.params.id || '');
    const pdf = await db.pdfs.findByIdForUser(pdfId, req.user.id);
    if (!pdf) return res.status(404).json({ error: 'Document not found.' });

    const parsed = bookmarkSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bookmark data.' });
    }

    const bookmark = await db.bookmarks.create({
      userId: req.user.id,
      pdfId,
      pageNumber: parsed.data.pageNumber,
      title: parsed.data.title,
    });
    return res.status(201).json({ bookmark });
  } catch (err) {
    console.error('Create bookmark error:', err);
    return res.status(500).json({ error: 'Failed to create bookmark.' });
  }
}

export async function deletePdfBookmark(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const bookmarkId = String(req.params.bookmarkId || '');
    const deleted = await db.bookmarks.deleteForUser(bookmarkId, req.user.id);
    if (!deleted) return res.status(404).json({ error: 'Bookmark not found.' });
    return res.json({ message: 'Bookmark removed.' });
  } catch (err) {
    console.error('Delete bookmark error:', err);
    return res.status(500).json({ error: 'Failed to remove bookmark.' });
  }
}
