import { useCallback, useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import {
  FileText,
  NotebookPen,
  Star,
  HardDrive,
  Upload,
  Plus,
  ArrowRight,
  Clock,
} from 'lucide-react';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { dashboardApi, noteApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDate, formatRelativeTime, getErrorMessage } from '../utils/format';
import { PdfUploadModal } from '../components/PdfUploadModal';
import { CardGridSkeleton } from '../components/LoadingSkeleton';
import { EmptyState } from '../components/EmptyState';
import { NoteCoverBanner, getPresetBorderForHex, isDarkHex } from '../components/NoteCoverBanner';
import type { DashboardSummary } from '../types';

export function DashboardPage() {
  const { user } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [creatingNote, setCreatingNote] = useState(false);

  const loadSummary = useCallback(async () => {
    try {
      const data = await dashboardApi.getSummary();
      setSummary(data);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load dashboard.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadSummary();
  }, [loadSummary]);

  const handleQuickCreateNote = async (mode: 'mixed' | 'handwriting' = 'mixed') => {
    setCreatingNote(true);
    try {
      const note = await noteApi.create({
        title: mode === 'handwriting' ? 'Untitled Sketch Board' : 'Untitled Note',
        mode,
      });
      navigate(`/notes/${note.id}`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to create note.'), 'error');
    } finally {
      setCreatingNote(false);
    }
  };

  const storagePercent = summary
    ? Math.min(100, Math.round((summary.stats.storageUsedBytes / summary.stats.storageQuotaBytes) * 100))
    : 0;

  return (
    <WorkspaceLayout
      title="Dashboard"
      subtitle="Overview of your documents, notebooks, and recent activity"
      onPdfUploaded={() => {
        void loadSummary();
      }}
    >
      {/* Welcome Banner */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 sm:px-7 py-5 sm:py-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">Welcome back,</p>
          <h2 className="mt-0.5 font-display text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
            {user?.username || 'Creator'}
          </h2>
          <p className="mt-1.5 text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-xl leading-relaxed">
            Manage your annotated PDFs, structured notes, and sketch boards in one calm workspace.
          </p>
        </div>
        <div className="flex items-center gap-2.5 flex-wrap shrink-0">
          <button
            type="button"
            onClick={() => handleQuickCreateNote('mixed')}
            disabled={creatingNote}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-indigo-700 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>{creatingNote ? 'Creating...' : 'Quick Note'}</span>
          </button>
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
          >
            <Upload className="h-4 w-4" />
            <span>Upload PDF</span>
          </button>
        </div>
      </div>

      {/* Metrics Row */}
      {loading ? (
        <div className="mt-6">
          <CardGridSkeleton count={4} />
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            to="/pdfs"
            className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-indigo-500/60 transition-colors"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span className="text-sm font-medium">Total PDFs</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400">
                <FileText className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 font-display text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {summary?.stats.totalPdfs ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Uploaded documents</p>
          </Link>

          <Link
            to="/notes"
            className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-indigo-500/60 transition-colors"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span className="text-sm font-medium">Total Notes</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400">
                <NotebookPen className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 font-display text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {summary?.stats.totalNotes ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Typed & sketch notebooks</p>
          </Link>

          <Link
            to="/favorites"
            className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-indigo-500/60 transition-colors"
          >
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span className="text-sm font-medium">Favorites</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-500">
                <Star className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 font-display text-3xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {summary?.stats.totalFavorites ?? 0}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Starred PDFs and notes</p>
          </Link>

          <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
            <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
              <span className="text-sm font-medium">Storage Usage</span>
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                <HardDrive className="h-4 w-4" />
              </span>
            </div>
            <p className="mt-3 font-display text-2xl font-bold text-slate-900 dark:text-slate-100 tabular-nums">
              {formatBytes(summary?.stats.storageUsedBytes ?? 0)}
            </p>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all"
                style={{ width: `${Math.max(storagePercent, summary?.stats.storageUsedBytes ? 3 : 0)}%` }}
              />
            </div>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {storagePercent}% of {formatBytes(summary?.stats.storageQuotaBytes ?? 524288000)} used
            </p>
          </div>
        </div>
      )}

      {/* Colorful Notes Showcase Strip */}
      <section className="mt-8">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
            Recent Notes
          </h3>
          <Link
            to="/notes"
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
          >
            <span>All notes</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {(summary?.recentNotes || []).slice(0, 3).map((note, idx) => {
            const firstPage = note.pages?.[0];
            const bgHex = firstPage?.backgroundColor || '#ffffff';
            const bgImg = firstPage?.backgroundImage || '';
            const hasCustomBg = bgHex.toLowerCase() !== '#ffffff' || Boolean(bgImg);
            const darkCard = isDarkHex(bgHex) && !bgImg;
            const borderFrame = getPresetBorderForHex(bgHex);

            return (
              <Link
                key={note.id}
                to={`/notes/${note.id}`}
                style={{
                  ...(hasCustomBg && !bgImg ? { backgroundColor: bgHex } : {}),
                  ...(hasCustomBg && borderFrame ? { borderColor: borderFrame } : {}),
                }}
                className={`relative overflow-hidden rounded-2xl border-2 p-4 flex flex-col justify-between min-h-[196px] transition-transform hover:-translate-y-0.5 ${
                  darkCard
                    ? 'border-slate-700 text-slate-100'
                    : hasCustomBg
                      ? 'border-slate-200 text-slate-900'
                      : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                }`}
              >
                {bgImg && (
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-20"
                    style={{ backgroundImage: `url(${bgImg})` }}
                  />
                )}
                <div className="relative z-10">
                  {!hasCustomBg && (
                    <div className="mb-3">
                      <NoteCoverBanner index={idx} />
                    </div>
                  )}
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="font-display text-sm font-bold truncate">
                      {note.title}
                    </h4>
                    {note.isFavorite && (
                      <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500 shrink-0" />
                    )}
                  </div>
                  <p
                    className={`mt-1.5 text-xs line-clamp-3 leading-relaxed ${
                      darkCard
                        ? 'text-slate-300'
                        : hasCustomBg
                          ? 'text-slate-700'
                          : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {note.content || 'Empty note or handwritten sketch'}
                  </p>
                </div>
                <p
                  className={`relative z-10 mt-3 pt-2.5 border-t text-[11px] tabular-nums ${
                    darkCard
                      ? 'border-slate-700/70 text-slate-400'
                      : hasCustomBg
                        ? 'border-black/10 text-slate-600'
                        : 'border-slate-100 dark:border-slate-800 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {note.pages.length} {note.pages.length === 1 ? 'page' : 'pages'} · {formatDate(note.updatedAt)}
                </p>
              </Link>
            );
          })}

          {/* Dashed + New Note Card */}
          <button
            type="button"
            onClick={() => handleQuickCreateNote('mixed')}
            disabled={creatingNote}
            className="flex min-h-[196px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white/60 dark:bg-slate-900/40 p-6 text-slate-500 dark:text-slate-400 hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
          >
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
              <Plus className="h-5 w-5" />
            </span>
            <span className="text-sm font-medium">
              {creatingNote ? 'Creating...' : 'New Note'}
            </span>
          </button>
        </div>
      </section>

      {/* Two-Column Recent PDFs & Pinned Favorites */}
      <div className="mt-8 grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recently Opened PDFs */}
        <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-400" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Recently Opened PDFs
              </h3>
            </div>
            <Link
              to="/recent"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <span>View all</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4">
            {!summary || summary.recentlyOpenedPdfs.length === 0 ? (
              <EmptyState
                icon={<FileText className="h-5 w-5" />}
                title="No recently opened PDFs"
                description="Upload a PDF document and open it in the annotation reader to see it here."
                action={
                  <button
                    type="button"
                    onClick={() => setUploadOpen(true)}
                    className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-indigo-700"
                  >
                    Upload First PDF
                  </button>
                }
              />
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {summary.recentlyOpenedPdfs.map((pdf) => (
                  <li key={pdf.id}>
                    <Link
                      to={`/pdfs/${pdf.id}`}
                      className="flex items-center justify-between gap-4 py-3 px-2 -mx-2 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0">
                          <FileText className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                            {pdf.title}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {pdf.pageCount} {pdf.pageCount === 1 ? 'page' : 'pages'} · {formatBytes(pdf.fileSize)} · Opened {formatRelativeTime(pdf.lastOpenedAt)}
                          </p>
                        </div>
                      </div>
                      {pdf.isFavorite && <Star className="h-4 w-4 text-amber-500 fill-amber-500 shrink-0" />}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Pinned Favorites */}
        <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <Star className="h-4 w-4 text-amber-500" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Pinned Favorites
              </h3>
            </div>
            <Link
              to="/favorites"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
            >
              <span>Manage</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          <div className="mt-4">
            {!summary || (summary.favoritePdfs.length === 0 && summary.favoriteNotes.length === 0) ? (
              <EmptyState
                icon={<Star className="h-5 w-5" />}
                title="No pinned favorites"
                description="Star important PDFs or notes to keep them pinned right here."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {summary.favoritePdfs.map((pdf) => (
                  <Link
                    key={pdf.id}
                    to={`/pdfs/${pdf.id}`}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 hover:border-indigo-500/60 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <FileText className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500 shrink-0" />
                    </div>
                    <p className="mt-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {pdf.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      PDF · {pdf.pageCount} pages
                    </p>
                  </Link>
                ))}
                {summary.favoriteNotes.map((note) => (
                  <Link
                    key={note.id}
                    to={`/notes/${note.id}`}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 hover:border-indigo-500/60 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="flex h-6 w-6 items-center justify-center rounded-md border border-slate-200 dark:border-slate-700"
                        style={
                          note.pages[0]?.backgroundColor &&
                          note.pages[0].backgroundColor.toLowerCase() !== '#ffffff'
                            ? { backgroundColor: note.pages[0].backgroundColor }
                            : undefined
                        }
                      >
                        <NotebookPen className="h-3.5 w-3.5 text-slate-700 dark:text-slate-300" />
                      </span>
                      <Star className="h-3.5 w-3.5 text-amber-500 fill-amber-500 shrink-0" />
                    </div>
                    <p className="mt-2.5 text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {note.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                      Note · {note.pages.length} {note.pages.length === 1 ? 'page' : 'pages'}
                    </p>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>

      <PdfUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => {
          void loadSummary();
        }}
      />
    </WorkspaceLayout>
  );
}
