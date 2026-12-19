import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Response } from 'express';
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import { z } from 'zod';
import { db, type PdfRecord } from '../config/database.ts';
import {
  deleteFromCloudinary,
  extractCloudinaryPublicIdFromUrl,
  fetchCloudinaryBuffer,
  isCloudinaryConfigured,
  isTrustedCloudinaryUrl,
  uploadBufferToCloudinary,
} from '../config/cloudinary.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';
import { resolveSafeUploadPath } from '../utils/sanitize.ts';
import { indexPdfForUser } from '../ai/retrieval/ragService.js';

const updatePdfSchema = z.object({
  title: z.string().trim().min(1, 'Title cannot be empty').max(160).optional(),
  isFavorite: z.boolean().optional(),
  isDeleted: z.boolean().optional(),
});

function hexToRgb(hex: string) {
  const clean = hex.replace('#', '');
  const normalized =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = Number.parseInt(normalized, 16);
  if (Number.isNaN(num)) return rgb(0.15, 0.39, 0.92);
  return rgb(((num >> 16) & 255) / 255, ((num >> 8) & 255) / 255, (num & 255) / 255);
}

async function loadPdfBytes(pdf: PdfRecord): Promise<Buffer | null> {
  if (pdf.storageProvider === 'cloudinary' || isTrustedCloudinaryUrl(pdf.fileUrl)) {
    return fetchCloudinaryBuffer(pdf.fileUrl);
  }
  const safePath = resolveSafeUploadPath('pdfs', pdf.fileUrl);
  if (!safePath || !fs.existsSync(safePath)) {
    return null;
  }
  return fs.readFileSync(safePath);
}

export async function uploadPdfs(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const files = (req.files as Express.Multer.File[]) || [];
    if (files.length === 0) {
      return res.status(400).json({ error: 'Please select at least one PDF file to upload.' });
    }

    const useCloudinary = isCloudinaryConfigured();
    const created = [];

    for (const file of files) {
      const bytes = file.buffer;
      if (!bytes || bytes.length === 0) continue;

      const header = bytes.subarray(0, 5).toString('ascii');
      if (header !== '%PDF-') {
        return res.status(400).json({ error: `File "${file.originalname}" is not a valid PDF document.` });
      }

      let pageCount = 1;
      try {
        const pdfDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
        pageCount = Math.max(1, pdfDoc.getPageCount());
      } catch {
        pageCount = 1;
      }

      let fileUrl = '';
      let cloudinaryPublicId = '';
      let storageProvider: 'cloudinary' | 'local' = 'local';

      if (useCloudinary) {
        const uploaded = await uploadBufferToCloudinary(bytes, {
          folder: `notespace/pdfs/${req.user.id}`,
          resourceType: 'raw',
          publicId: `pdf_${crypto.randomBytes(12).toString('hex')}.pdf`,
        });
        fileUrl = uploaded.secureUrl;
        cloudinaryPublicId = uploaded.publicId;
        storageProvider = 'cloudinary';
      } else {
        const localFileName = `pdf_${crypto.randomBytes(16).toString('hex')}.pdf`;
        const safePath = resolveSafeUploadPath('pdfs', localFileName);
        if (!safePath) {
          return res.status(500).json({ error: 'Invalid upload destination.' });
        }
        fs.writeFileSync(safePath, bytes);
        fileUrl = localFileName;
      }

      const title = file.originalname.replace(/\.pdf$/i, '').trim() || 'Untitled Document';
      const record = await db.pdfs.create({
        userId: req.user.id,
        title,
        originalFileName: file.originalname,
        fileUrl,
        cloudinaryPublicId,
        storageProvider,
        fileSize: file.size,
        pageCount,
        isFavorite: false,
        isDeleted: false,
        lastOpenedAt: null,
      });
      created.push(record);
      void indexPdfForUser(req.user.id, record.id).catch((err: unknown) => {
        console.warn('Background PDF indexing warning:', (err as Error)?.message || err);
      });
    }

    return res.status(201).json({ pdfs: created });
  } catch (err) {
    console.error('Upload PDF error:', err);
    return res.status(500).json({ error: 'Failed to upload PDF documents.' });
  }
}

export async function listPdfs(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'newest';
    const filter = typeof req.query.filter === 'string' ? req.query.filter : 'active';
    const page = Math.max(1, Number.parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit || '50'), 10) || 50));

    let items = await db.pdfs.listByUser(req.user.id);

    if (filter === 'trash') {
      items = items.filter((p) => p.isDeleted);
    } else if (filter === 'favorites') {
      items = items.filter((p) => !p.isDeleted && p.isFavorite);
    } else if (filter === 'recent') {
      items = items
        .filter((p) => !p.isDeleted && p.lastOpenedAt)
        .sort((a, b) => (b.lastOpenedAt || '').localeCompare(a.lastOpenedAt || ''));
    } else {
      items = items.filter((p) => !p.isDeleted);
    }

    if (search) {
      items = items.filter(
        (p) =>
          p.title.toLowerCase().includes(search) ||
          p.originalFileName.toLowerCase().includes(search)
      );
    }

    if (filter !== 'recent') {
      if (sort === 'oldest') {
        items.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      } else if (sort === 'name') {
        items.sort((a, b) => a.title.localeCompare(b.title));
      } else {
        items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      }
    }

    const total = items.length;
    const start = (page - 1) * limit;
    const paginated = items.slice(start, start + limit);

    return res.json({
      pdfs: paginated,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    console.error('List PDFs error:', err);
    return res.status(500).json({ error: 'Failed to load PDF documents.' });
  }
}

export async function getPdfMeta(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const id = String(req.params.id || '');
    const pdf = await db.pdfs.findByIdForUser(id, req.user.id);
    if (!pdf) return res.status(404).json({ error: 'Document not found.' });

    if (req.query.open === '1') {
      const updated = await db.pdfs.updateForUser(id, req.user.id, {
        lastOpenedAt: new Date().toISOString(),
      });
      return res.json({ pdf: updated || pdf });
    }
    return res.json({ pdf });
  } catch (err) {
    console.error('Get PDF meta error:', err);
    return res.status(500).json({ error: 'Failed to fetch PDF metadata.' });
  }
}

export async function streamPdfFile(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const id = String(req.params.id || '');
    const pdf = await db.pdfs.findByIdForUser(id, req.user.id);
    if (!pdf) return res.status(404).json({ error: 'Document not found.' });

    const bytes = await loadPdfBytes(pdf);
    if (!bytes) {
      return res.status(404).json({ error: 'PDF file missing from storage.' });
    }

    const safeDownloadName = pdf.title.replace(/[^a-zA-Z0-9._ -]/g, '_') + '.pdf';
    if (req.query.download === '1') {
      res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
    } else {
      res.setHeader('Content-Disposition', `inline; filename="${safeDownloadName}"`);
    }
    res.setHeader('Content-Type', 'application/pdf');
    return res.send(bytes);
  } catch (err) {
    console.error('Stream PDF error:', err);
    return res.status(500).json({ error: 'Failed to stream PDF document.' });
  }
}

export async function updatePdf(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const id = String(req.params.id || '');
    const parsed = updatePdfSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload.' });
    }

    const updated = await db.pdfs.updateForUser(id, req.user.id, parsed.data);
    if (!updated) return res.status(404).json({ error: 'Document not found.' });
    return res.json({ pdf: updated });
  } catch (err) {
    console.error('Update PDF error:', err);
    return res.status(500).json({ error: 'Failed to update PDF document.' });
  }
}

export async function deletePdfPermanently(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const id = String(req.params.id || '');
    const existing = await db.pdfs.findByIdForUser(id, req.user.id);
    if (!existing) return res.status(404).json({ error: 'Document not found.' });

    const extracted = extractCloudinaryPublicIdFromUrl(existing.fileUrl);
    const cloudinaryId = existing.cloudinaryPublicId || extracted?.publicId || '';
    const resourceType = extracted?.resourceType || 'raw';

    if (existing.storageProvider === 'cloudinary' || cloudinaryId) {
      if (isCloudinaryConfigured() && cloudinaryId) {
        const cleaned = await deleteFromCloudinary(cloudinaryId, resourceType);
        if (!cleaned) {
          return res.status(502).json({ error: 'Failed to delete PDF file from Cloudinary.' });
        }
      }
    } else {
      const safePath = resolveSafeUploadPath('pdfs', existing.fileUrl);
      if (safePath && fs.existsSync(safePath)) {
        fs.unlinkSync(safePath);
      }
    }

    const removed = await db.pdfs.deleteForUser(id, req.user.id);
    if (!removed) return res.status(404).json({ error: 'Document not found.' });

    return res.json({ message: 'Document permanently deleted.' });
  } catch (err) {
    console.error('Delete PDF error:', err);
    return res.status(500).json({ error: 'Failed to permanently delete PDF.' });
  }
}

export async function exportAnnotatedPdf(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });
    const id = String(req.params.id || '');
    const pdf = await db.pdfs.findByIdForUser(id, req.user.id);
    if (!pdf) return res.status(404).json({ error: 'Document not found.' });

    const originalBytes = await loadPdfBytes(pdf);
    if (!originalBytes) {
      return res.status(404).json({ error: 'Original PDF file not found.' });
    }

    const pdfDoc = await PDFDocument.load(originalBytes, { ignoreEncryption: true });
    const helvetica = await pdfDoc.embedFont(StandardFonts.Helvetica);
    const pages = pdfDoc.getPages();
    const annotations = await db.annotations.listByPdfForUser(id, req.user.id);

    for (const ann of annotations) {
      const pageIndex = ann.pageNumber - 1;
      if (pageIndex < 0 || pageIndex >= pages.length) continue;
      const page = pages[pageIndex];
      const { width, height } = page.getSize();
      const color = hexToRgb(ann.color || '#2563eb');
      const opacity = typeof ann.opacity === 'number' ? Math.max(0.05, Math.min(1, ann.opacity)) : 1;
      const strokeWidth = Math.max(1, ann.thickness || 2);

      if (
        (ann.annotationType === 'pen' || ann.annotationType === 'highlighter') &&
        Array.isArray(ann.coordinates.points) &&
        ann.coordinates.points.length >= 4
      ) {
        const pts = ann.coordinates.points;
        for (let i = 0; i < pts.length - 2; i += 2) {
          const x1 = pts[i] * width;
          const y1 = height - pts[i + 1] * height;
          const x2 = pts[i + 2] * width;
          const y2 = height - pts[i + 3] * height;
          page.drawLine({
            start: { x: x1, y: y1 },
            end: { x: x2, y: y2 },
            thickness: strokeWidth,
            color,
            opacity: ann.annotationType === 'highlighter' ? Math.min(opacity, 0.45) : opacity,
          });
        }
      } else if (ann.annotationType === 'rectangle') {
        const x = (ann.coordinates.x ?? 0) * width;
        const rectW = (ann.coordinates.width ?? 0) * width;
        const rectH = (ann.coordinates.height ?? 0) * height;
        const yTop = (ann.coordinates.y ?? 0) * height;
        const y = height - yTop - rectH;
        page.drawRectangle({
          x,
          y,
          width: rectW,
          height: rectH,
          borderColor: color,
          borderWidth: strokeWidth,
          borderOpacity: opacity,
        });
      } else if (ann.annotationType === 'circle') {
        const x = (ann.coordinates.x ?? 0) * width;
        const yTop = (ann.coordinates.y ?? 0) * height;
        const w = (ann.coordinates.width ?? 0) * width;
        const h = (ann.coordinates.height ?? 0) * height;
        page.drawEllipse({
          x: x + w / 2,
          y: height - yTop - h / 2,
          xScale: Math.abs(w / 2),
          yScale: Math.abs(h / 2),
          borderColor: color,
          borderWidth: strokeWidth,
          borderOpacity: opacity,
        });
      } else if (
        ann.annotationType === 'underline' ||
        ann.annotationType === 'strikethrough' ||
        ann.annotationType === 'arrow'
      ) {
        const x1 = (ann.coordinates.x ?? 0) * width;
        const y1 = height - (ann.coordinates.y ?? 0) * height;
        const x2 = (ann.coordinates.endX ?? ann.coordinates.x ?? 0) * width;
        const y2 = height - (ann.coordinates.endY ?? ann.coordinates.y ?? 0) * height;
        page.drawLine({
          start: { x: x1, y: y1 },
          end: { x: x2, y: y2 },
          thickness: strokeWidth,
          color,
          opacity,
        });
        if (ann.annotationType === 'arrow') {
          const angle = Math.atan2(y2 - y1, x2 - x1);
          const headLen = Math.max(8, strokeWidth * 3.5);
          page.drawLine({
            start: { x: x2, y: y2 },
            end: { x: x2 - headLen * Math.cos(angle - Math.PI / 6), y: y2 - headLen * Math.sin(angle - Math.PI / 6) },
            thickness: strokeWidth,
            color,
            opacity,
          });
          page.drawLine({
            start: { x: x2, y: y2 },
            end: { x: x2 - headLen * Math.cos(angle + Math.PI / 6), y: y2 - headLen * Math.sin(angle + Math.PI / 6) },
            thickness: strokeWidth,
            color,
            opacity,
          });
        }
      } else if (ann.annotationType === 'text' && ann.textContent) {
        const x = (ann.coordinates.x ?? 0) * width;
        const fontSize = Math.max(8, Math.min(72, ann.fontSize || 16));
        const y = height - (ann.coordinates.y ?? 0) * height - fontSize;
        page.drawText(ann.textContent, {
          x,
          y,
          size: fontSize,
          font: helvetica,
          color,
          opacity,
        });
      } else if (ann.annotationType === 'stamp' && ann.textContent) {
        const x = (ann.coordinates.x ?? 0) * width;
        const fontSize = Math.max(10, Math.min(36, ann.fontSize || 16));
        const text = ann.textContent.toUpperCase();
        const boxW = Math.max(80, text.length * fontSize * 0.68 + 20);
        const boxH = fontSize + 14;
        const yTop = (ann.coordinates.y ?? 0) * height;
        const y = height - yTop - boxH;
        page.drawRectangle({
          x,
          y,
          width: boxW,
          height: boxH,
          borderColor: color,
          borderWidth: 2,
          borderOpacity: opacity,
        });
        page.drawText(text, {
          x: x + 10,
          y: y + 8,
          size: fontSize,
          font: helvetica,
          color,
          opacity,
        });
      }
    }

    const exportedBytes = await pdfDoc.save();
    const safeDownloadName = pdf.title.replace(/[^a-zA-Z0-9._ -]/g, '_') + '_annotated.pdf';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${safeDownloadName}"`);
    return res.send(Buffer.from(exportedBytes));
  } catch (err) {
    console.error('Export annotated PDF error:', err);
    return res.status(500).json({ error: 'Failed to export annotated PDF.' });
  }
}
