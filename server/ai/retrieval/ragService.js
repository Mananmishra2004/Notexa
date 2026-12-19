import { db } from '../../config/database.ts';
import { aiStore } from '../services/aiStore.js';
import { embedTexts, isGeminiConfigured } from '../services/geminiClient.js';
import { extractPdfPagesFromBuffer, loadPdfBytesForRecord } from './pdfExtractor.js';

const MAX_CHUNKS_PER_PDF = 240;

export function chunkExtractedPages(pages, pdfTitle, opts = {}) {
  const chunkSize = opts.chunkSize || 1050;
  const overlap = opts.overlap || 160;
  const maxChunks = opts.maxChunks || MAX_CHUNKS_PER_PDF;
  const chunks = [];

  for (const page of pages) {
    const text = String(page.text || '').trim();
    if (!text) continue;

    let start = 0;
    let chunkIndex = 0;
    while (start < text.length && chunks.length < maxChunks) {
      let end = Math.min(start + chunkSize, text.length);
      if (end < text.length) {
        const lastSpace = text.lastIndexOf(' ', end);
        if (lastSpace > start + chunkSize * 0.55) {
          end = lastSpace;
        }
      }
      const slice = text.slice(start, end).trim();
      if (slice.length > 0) {
        chunks.push({
          pdfTitle,
          pageNumber: page.pageNumber,
          chunkIndex,
          content: slice,
        });
        chunkIndex += 1;
      }
      if (end >= text.length) break;
      start = Math.max(end - overlap, start + 1);
    }
    if (chunks.length >= maxChunks) break;
  }

  return chunks;
}

export async function indexPdfForUser(userId, pdfId, options = {}) {
  const pdf = await db.pdfs.findByIdForUser(pdfId, userId);
  if (!pdf || pdf.isDeleted) {
    throw new Error('PDF document not found.');
  }

  const existingCount = await aiStore.chunks.countForPdf(userId, pdfId);
  if (existingCount > 0 && !options.force) {
    return {
      pdfId: pdf.id,
      title: pdf.title,
      chunkCount: existingCount,
      pageCount: pdf.pageCount,
      alreadyIndexed: true,
    };
  }

  const buffer = await loadPdfBytesForRecord(pdf);
  if (!buffer) {
    throw new Error(`PDF file "${pdf.title}" could not be loaded from storage.`);
  }

  const extracted = await extractPdfPagesFromBuffer(buffer);
  if (extracted.pages.length === 0) {
    await db.pdfs.updateForUser(pdf.id, userId, {
      indexedAt: new Date().toISOString(),
      chunkCount: 0,
    });
    return {
      pdfId: pdf.id,
      title: pdf.title,
      chunkCount: 0,
      pageCount: extracted.totalPages,
      warning: 'No extractable text found (the PDF may be image-only or scanned).',
    };
  }

  const rawChunks = chunkExtractedPages(extracted.pages, pdf.title);
  let embeddings = rawChunks.map(() => []);
  if (isGeminiConfigured() && rawChunks.length > 0) {
    try {
      embeddings = await embedTexts(rawChunks.map((c) => `${pdf.title} (Page ${c.pageNumber}): ${c.content}`));
    } catch (err) {
      console.warn('Embedding fallback (lexical search active):', err?.message);
    }
  }

  const payload = rawChunks.map((chunk, idx) => ({
    ...chunk,
    embedding: embeddings[idx] || [],
  }));

  const savedCount = await aiStore.chunks.replaceForPdf(userId, pdf.id, payload);
  await db.pdfs.updateForUser(pdf.id, userId, {
    indexedAt: new Date().toISOString(),
    chunkCount: savedCount,
    pageCount: Math.max(pdf.pageCount || 1, extracted.totalPages),
  });

  return {
    pdfId: pdf.id,
    title: pdf.title,
    chunkCount: savedCount,
    pageCount: extracted.totalPages,
    alreadyIndexed: false,
  };
}

function lexicalScore(query, text) {
  const terms = String(query || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
  if (terms.length === 0) return 0;
  const hay = String(text || '').toLowerCase();
  let hits = 0;
  for (const term of terms) {
    if (hay.includes(term)) hits += 1;
  }
  return hits / terms.length;
}

export async function retrieveRelevantChunks({
  userId,
  query,
  pdfIds = null,
  pageNumbers = null,
  limit = 8,
}) {
  const allPdfs = (await db.pdfs.listByUser(userId)).filter((p) => !p.isDeleted);
  const targetPdfs = Array.isArray(pdfIds) && pdfIds.length > 0
    ? allPdfs.filter((p) => pdfIds.includes(p.id))
    : allPdfs;

  if (targetPdfs.length === 0) {
    return { chunks: [], sources: [] };
  }

  // Ensure up to 3 unindexed target PDFs are indexed on demand
  let indexedOnDemand = 0;
  for (const pdf of targetPdfs) {
    if (indexedOnDemand >= 3) break;
    const count = await aiStore.chunks.countForPdf(userId, pdf.id);
    if (count === 0 && !pdf.indexedAt) {
      try {
        await indexPdfForUser(userId, pdf.id);
        indexedOnDemand += 1;
      } catch {
        // skip unextractable PDFs without failing entire query
      }
    }
  }

  let queryEmbedding = [];
  if (isGeminiConfigured() && query && query.trim()) {
    try {
      const [vec] = await embedTexts([query]);
      queryEmbedding = vec || [];
    } catch {
      queryEmbedding = [];
    }
  }

  const targetIds = targetPdfs.map((p) => p.id);
  const vectorCandidates = await aiStore.chunks.vectorSearch({
    userId,
    queryEmbedding,
    pdfIds: targetIds,
    pageNumbers,
    limit: Math.max(limit * 2, 12),
  });

  // Also ensure exact keyword matches aren't missed if embeddings are absent or partial
  const keywordCandidates = [];
  if (vectorCandidates.length < limit || queryEmbedding.length === 0) {
    for (const pdf of targetPdfs.slice(0, 6)) {
      const pdfChunks = await aiStore.chunks.listByPdf(userId, pdf.id, pageNumbers);
      for (const ch of pdfChunks) {
        const lex = lexicalScore(query, ch.content);
        if (lex > 0 || (pageNumbers && pageNumbers.length > 0)) {
          keywordCandidates.push({ ...ch, score: lex });
        }
      }
    }
  }

  const mergedMap = new Map();
  for (const item of [...vectorCandidates, ...keywordCandidates]) {
    const key = `${item.pdfId}:${item.pageNumber}:${item.chunkIndex}`;
    const lex = lexicalScore(query, item.content);
    const combinedScore = Number((Number(item.score || 0) * 0.78 + lex * 0.22).toFixed(4));
    const prev = mergedMap.get(key);
    if (!prev || combinedScore > prev.score) {
      mergedMap.set(key, {
        pdfId: item.pdfId,
        pdfTitle: item.pdfTitle || targetPdfs.find((p) => p.id === item.pdfId)?.title || 'PDF Document',
        pageNumber: item.pageNumber,
        chunkIndex: item.chunkIndex,
        content: item.content,
        score: combinedScore,
      });
    }
  }

  const chunks = Array.from(mergedMap.values())
    .sort((a, b) => b.score - a.score || a.pageNumber - b.pageNumber)
    .slice(0, limit);

  const sourceMap = new Map();
  for (const ch of chunks) {
    const skey = `${ch.pdfId}:${ch.pageNumber}`;
    if (!sourceMap.has(skey)) {
      sourceMap.set(skey, {
        pdfId: ch.pdfId,
        pdfTitle: ch.pdfTitle,
        pageNumber: ch.pageNumber,
        snippet: ch.content.slice(0, 180),
      });
    }
  }

  return {
    chunks,
    sources: Array.from(sourceMap.values()),
  };
}

export async function getPdfPagesContent(userId, pdfId, pageNumbers = null) {
  const pdf = await db.pdfs.findByIdForUser(pdfId, userId);
  if (!pdf || pdf.isDeleted) {
    throw new Error('PDF document not found.');
  }

  let chunks = await aiStore.chunks.listByPdf(userId, pdfId, pageNumbers);
  if (chunks.length === 0) {
    await indexPdfForUser(userId, pdfId);
    chunks = await aiStore.chunks.listByPdf(userId, pdfId, pageNumbers);
  }

  if (chunks.length > 0) {
    const byPage = new Map();
    for (const ch of chunks) {
      const list = byPage.get(ch.pageNumber) || [];
      list.push(ch.content);
      byPage.set(ch.pageNumber, list);
    }
    return {
      pdf,
      pages: Array.from(byPage.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([pageNumber, parts]) => ({
          pageNumber,
          text: parts.join(' '),
        })),
    };
  }

  const buffer = await loadPdfBytesForRecord(pdf);
  if (!buffer) throw new Error('PDF file not found in storage.');
  const extracted = await extractPdfPagesFromBuffer(buffer, { pageNumbers });
  return {
    pdf,
    pages: extracted.pages,
  };
}
