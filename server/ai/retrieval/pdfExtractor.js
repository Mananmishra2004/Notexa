import fs from 'node:fs';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { fetchCloudinaryBuffer, isTrustedCloudinaryUrl } from '../../config/cloudinary.ts';
import { resolveSafeUploadPath } from '../../utils/sanitize.ts';

const MAX_EXTRACTION_PAGES = 120;
const EXTRACTION_TIMEOUT_MS = 25_000;

export async function loadPdfBytesForRecord(pdf) {
  if (!pdf) return null;
  if (pdf.storageProvider === 'cloudinary' || isTrustedCloudinaryUrl(pdf.fileUrl)) {
    return fetchCloudinaryBuffer(pdf.fileUrl);
  }
  const safePath = resolveSafeUploadPath('pdfs', pdf.fileUrl);
  if (!safePath || !fs.existsSync(safePath)) {
    return null;
  }
  return fs.readFileSync(safePath);
}

/**
 * Extracts per-page text from a PDF buffer using pdfjs-dist in Node.js,
 * enforcing page count and execution time limits.
 */
export async function extractPdfPagesFromBuffer(buffer, options = {}) {
  if (!buffer || buffer.length === 0) {
    throw new Error('PDF file is empty.');
  }
  const header = buffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    throw new Error('Invalid PDF file format.');
  }

  const maxPages = Math.min(MAX_EXTRACTION_PAGES, options.maxPages || MAX_EXTRACTION_PAGES);
  const startedAt = Date.now();

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    verbosity: 0,
    isEvalSupported: false,
    useSystemFonts: true,
  });

  let pdfDoc = null;

  try {
    pdfDoc = await loadingTask.promise;
    const totalPages = pdfDoc.numPages || 1;
    const targetLimit = Math.min(totalPages, maxPages);
    const pages = [];

    for (let pageNumber = 1; pageNumber <= targetLimit; pageNumber += 1) {
      if (Date.now() - startedAt > EXTRACTION_TIMEOUT_MS) {
        break;
      }
      if (Array.isArray(options.pageNumbers) && options.pageNumbers.length > 0) {
        if (!options.pageNumbers.includes(pageNumber)) continue;
      }

      const page = await pdfDoc.getPage(pageNumber);
      const textContent = await page.getTextContent();
      const rawText = (textContent.items || [])
        .map((item) => (typeof item.str === 'string' ? item.str : ''))
        .join(' ');
      const cleaned = rawText.replace(/\s+/g, ' ').trim();
      if (cleaned) {
        pages.push({ pageNumber, text: cleaned });
      }

      // Free per-page resources to keep memory bounded on large PDFs
      try {
        if (typeof page.cleanup === 'function') page.cleanup();
      } catch {
        /* best-effort */
      }
    }

    return {
      totalPages,
      extractedPages: pages.length,
      pages,
      totalCharacters: pages.reduce((sum, p) => sum + p.text.length, 0),
    };
  } finally {
    // Correct cleanup for pdfjs-dist v3 / v4:
    //  - pdfDoc.cleanup() frees document state
    //  - loadingTask.destroy() tears down the worker/transport
    try {
      if (pdfDoc && typeof pdfDoc.cleanup === 'function') {
        pdfDoc.cleanup();
      }
    } catch {
      /* ignore */
    }

    try {
      if (loadingTask && typeof loadingTask.destroy === 'function') {
        await loadingTask.destroy();
      }
    } catch {
      /* ignore */
    }
  }
}