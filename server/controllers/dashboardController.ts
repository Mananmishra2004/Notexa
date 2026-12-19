import type { Response } from 'express';
import { db } from '../config/database.ts';
import type { AuthenticatedRequest } from '../middleware/auth.ts';

export async function getDashboardSummary(req: AuthenticatedRequest, res: Response) {
  try {
    if (!req.user) return res.status(401).json({ error: 'Authentication required.' });

    const [allPdfs, allNotes] = await Promise.all([
      db.pdfs.listByUser(req.user.id),
      db.notes.listByUser(req.user.id),
    ]);

    const activePdfs = allPdfs.filter((p) => !p.isDeleted);
    const activeNotes = allNotes.filter((n) => !n.isDeleted);

    const favoritePdfs = activePdfs.filter((p) => p.isFavorite);
    const favoriteNotes = activeNotes.filter((n) => n.isFavorite);

    const trashCount =
      allPdfs.filter((p) => p.isDeleted).length + allNotes.filter((n) => n.isDeleted).length;

    const pdfStorageBytes = allPdfs.reduce((sum, p) => sum + (p.fileSize || 0), 0);
    const notesStorageBytes = allNotes.reduce(
      (sum, n) =>
        sum + (n.storageSizeBytes || Buffer.byteLength(JSON.stringify(n.pages || []), 'utf8')),
      0
    );

    const recentlyOpenedPdfs = activePdfs
      .filter((p) => p.lastOpenedAt)
      .sort((a, b) => (b.lastOpenedAt || '').localeCompare(a.lastOpenedAt || ''))
      .slice(0, 6);

    const recentNotes = [...activeNotes]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 6);

    return res.json({
      stats: {
        totalPdfs: activePdfs.length,
        totalNotes: activeNotes.length,
        totalFavorites: favoritePdfs.length + favoriteNotes.length,
        trashCount,
        storageUsedBytes: pdfStorageBytes + notesStorageBytes,
        storageQuotaBytes: 500 * 1024 * 1024, // 500 MB workspace quota
      },
      recentlyOpenedPdfs,
      recentNotes,
      favoritePdfs: favoritePdfs.slice(0, 4),
      favoriteNotes: favoriteNotes.slice(0, 4),
    });
  } catch (err) {
    console.error('Dashboard summary error:', err);
    return res.status(500).json({ error: 'Failed to load dashboard overview.' });
  }
}
