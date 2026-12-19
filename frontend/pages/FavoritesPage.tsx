import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { FileText, NotebookPen, Star } from 'lucide-react';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { pdfApi, noteApi } from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDate, getErrorMessage } from '../utils/format';
import { EmptyState } from '../components/EmptyState';
import { CardGridSkeleton } from '../components/LoadingSkeleton';
import { NoteCoverBanner, getPresetBorderForHex, isDarkHex } from '../components/NoteCoverBanner';
import type { PdfDocument, NoteDocument } from '../types';

export function FavoritesPage() {
  const { showToast } = useToast();
  const [pdfs, setPdfs] = useState<PdfDocument[]>([]);
  const [notes, setNotes] = useState<NoteDocument[]>([]);
  const [loading, setLoading] = useState(true);

  const loadFavorites = useCallback(async () => {
    setLoading(true);
    try {
      const [pdfRes, noteRes] = await Promise.all([
        pdfApi.list({ filter: 'favorites', limit: 100 }),
        noteApi.list({ filter: 'favorites', limit: 100 }),
      ]);
      setPdfs(pdfRes.pdfs);
      setNotes(noteRes.notes);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load favorites.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadFavorites();
  }, [loadFavorites]);

  const unstarPdf = async (pdf: PdfDocument) => {
    try {
      await pdfApi.update(pdf.id, { isFavorite: false });
      setPdfs((prev) => prev.filter((p) => p.id !== pdf.id));
      showToast('Removed PDF from favorites.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to update PDF.'), 'error');
    }
  };

  const unstarNote = async (note: NoteDocument) => {
    try {
      await noteApi.update(note.id, { isFavorite: false });
      setNotes((prev) => prev.filter((n) => n.id !== note.id));
      showToast('Removed note from favorites.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to update note.'), 'error');
    }
  };

  const isEmpty = pdfs.length === 0 && notes.length === 0;

  return (
    <WorkspaceLayout title="Favorites" subtitle="Starred PDF documents and notes for quick access">
      {loading ? (
        <CardGridSkeleton count={6} />
      ) : isEmpty ? (
        <EmptyState
          icon={<Star className="h-6 w-6" />}
          title="No favorite items yet"
          description="Click the star icon on any PDF or note to pin it here for quick access."
          action={
            <div className="flex items-center gap-3">
              <Link
                to="/pdfs"
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-4 py-2 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Browse PDFs
              </Link>
              <Link
                to="/notes"
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                Browse Notes
              </Link>
            </div>
          }
        />
      ) : (
        <div className="space-y-8">
          {pdfs.length > 0 && (
            <section>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
                Favorite PDFs ({pdfs.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {pdfs.map((pdf) => (
                  <div
                    key={pdf.id}
                    className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-indigo-500/60 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <Link
                        to={`/pdfs/${pdf.id}`}
                        className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400"
                      >
                        <FileText className="h-4 w-4" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => unstarPdf(pdf)}
                        aria-label="Remove from favorites"
                        className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
                      </button>
                    </div>
                    <Link to={`/pdfs/${pdf.id}`} className="block mt-3">
                      <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate hover:text-indigo-600">
                        {pdf.title}
                      </h3>
                    </Link>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      {pdf.pageCount} pages · {formatBytes(pdf.fileSize)} · {formatDate(pdf.createdAt)}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {notes.length > 0 && (
            <section>
              <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 mb-3">
                Favorite Notes ({notes.length})
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {notes.map((note, idx) => {
                  const firstPage = note.pages?.[0];
                  const bgHex = firstPage?.backgroundColor || '#ffffff';
                  const bgImg = firstPage?.backgroundImage || '';
                  const hasCustomBg = bgHex.toLowerCase() !== '#ffffff' || Boolean(bgImg);
                  const darkCard = isDarkHex(bgHex) && !bgImg;
                  const borderFrame = getPresetBorderForHex(bgHex);

                  return (
                    <div
                      key={note.id}
                      style={{
                        ...(hasCustomBg && !bgImg ? { backgroundColor: bgHex } : {}),
                        ...(hasCustomBg && borderFrame ? { borderColor: borderFrame } : {}),
                      }}
                      className={`relative overflow-hidden rounded-2xl border-2 p-5 transition-transform hover:-translate-y-0.5 ${
                        darkCard
                          ? 'border-slate-700 text-slate-100'
                          : hasCustomBg
                            ? 'border-slate-200 text-slate-900'
                            : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {!hasCustomBg && (
                        <Link to={`/notes/${note.id}`} className="block mb-3">
                          <NoteCoverBanner index={idx} />
                        </Link>
                      )}
                      <div className="flex items-start justify-between gap-3">
                        <Link
                          to={`/notes/${note.id}`}
                          className="flex h-8 w-8 items-center justify-center rounded-xl bg-black/5 dark:bg-white/10"
                        >
                          <NotebookPen className="h-4 w-4" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => unstarNote(note)}
                          aria-label="Remove from favorites"
                          className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10"
                        >
                          <Star className="h-4 w-4 text-amber-500 fill-amber-500" />
                        </button>
                      </div>
                      <Link to={`/notes/${note.id}`} className="block mt-3">
                        <h3 className="font-display text-base font-bold truncate hover:text-indigo-600">
                          {note.title}
                        </h3>
                      </Link>
                      <p
                        className={`mt-1 text-sm line-clamp-2 ${
                          darkCard
                            ? 'text-slate-300'
                            : hasCustomBg
                              ? 'text-slate-700'
                              : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {note.content || 'Handwritten / empty page'}
                      </p>
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}
    </WorkspaceLayout>
  );
}
