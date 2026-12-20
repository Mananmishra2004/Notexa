import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  Search,
  Star,
  Download,
  Pencil,
  Trash2,
  Upload,
  LayoutGrid,
  List,
  ExternalLink,
} from 'lucide-react';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { pdfApi } from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDate, getErrorMessage } from '../utils/format';
import { PdfUploadModal } from '../components/PdfUploadModal';
import { RenameDialog } from '../components/RenameDialog';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { CardGridSkeleton, ListRowsSkeleton } from '../components/LoadingSkeleton';
import type { PdfDocument } from '../types';

export function PdfsPage() {
  const { showToast } = useToast();
  const [pdfs, setPdfs] = useState<PdfDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'name'>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  const [uploadOpen, setUploadOpen] = useState(false);
  const [renameTarget, setRenameTarget] = useState<PdfDocument | null>(null);
  const [trashTarget, setTrashTarget] = useState<PdfDocument | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const loadPdfs = useCallback(async () => {
    setLoading(true);
    try {
      const res = await pdfApi.list({ search, sort, filter: 'active', page, limit: 18 });
      setPdfs(res.pdfs);
      setTotalPages(res.pagination.totalPages);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load PDF documents.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [search, sort, page, showToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadPdfs();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadPdfs]);

  const handleToggleFavorite = async (pdf: PdfDocument) => {
    try {
      const updated = await pdfApi.update(pdf.id, { isFavorite: !pdf.isFavorite });
      setPdfs((prev) => prev.map((p) => (p.id === pdf.id ? updated : p)));
      showToast(updated.isFavorite ? 'Added to favorites.' : 'Removed from favorites.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to update favorite status.'), 'error');
    }
  };

  const handleRename = async (nextTitle: string) => {
    if (!renameTarget) return;
    setBusyAction(true);
    try {
      const updated = await pdfApi.update(renameTarget.id, { title: nextTitle });
      setPdfs((prev) => prev.map((p) => (p.id === renameTarget.id ? updated : p)));
      setRenameTarget(null);
      showToast('PDF renamed successfully.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to rename PDF.'), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleMoveToTrash = async () => {
    if (!trashTarget) return;
    setBusyAction(true);
    try {
      await pdfApi.update(trashTarget.id, { isDeleted: true });
      setPdfs((prev) => prev.filter((p) => p.id !== trashTarget.id));
      setTrashTarget(null);
      showToast('Moved PDF to Trash.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to move PDF to Trash.'), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeletePermanent = async () => {
    if (!trashTarget) return;
    setBusyAction(true);
    try {
      await pdfApi.deletePermanent(trashTarget.id);
      setPdfs((prev) => prev.filter((p) => p.id !== trashTarget.id));
      setTrashTarget(null);
      showToast('PDF permanently deleted from database and storage.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to permanently delete PDF.'), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  return (
    <WorkspaceLayout
      title="My PDFs"
      subtitle="Upload, organize, read, and annotate your PDF documents"
      searchValue={search}
      onSearchChange={(val) => {
        setSearch(val);
        setPage(1);
      }}
      searchPlaceholder="Search PDFs by name..."
      onPdfUploaded={() => {
        setPage(1);
        void loadPdfs();
      }}
    >
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="md:hidden relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search PDFs by name..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3.5 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-indigo-600 focus:outline-none"
          />
        </div>
        <p className="hidden md:block text-sm text-slate-500 dark:text-slate-400 tabular-nums">
          {pdfs.length} {pdfs.length === 1 ? 'document' : 'documents'}
        </p>

        <div className="flex items-center gap-2.5 flex-wrap">
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as 'newest' | 'oldest' | 'name')}
            aria-label="Sort PDFs"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-700 dark:text-slate-200 focus:border-indigo-600 focus:outline-none"
          >
            <option value="newest">Sort: Newest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="name">Sort: Name (A–Z)</option>
          </select>

          <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Grid view"
              className={`rounded-md p-1.5 transition-colors ${
                viewMode === 'grid'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`rounded-md p-1.5 transition-colors ${
                viewMode === 'list'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="h-4 w-4" />
            <span>Upload PDF</span>
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="mt-6">
        {loading ? (
          viewMode === 'grid' ? <CardGridSkeleton count={6} /> : <ListRowsSkeleton count={6} />
        ) : pdfs.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-6 w-6" />}
            title={search ? 'No matching PDFs found' : 'Your PDF library is empty'}
            description={
              search
                ? 'Try a different search term or clear the search filter.'
                : 'Upload PDF documents from your device to read, highlight, and annotate them.'
            }
            action={
              !search && (
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  <Upload className="h-4 w-4" />
                  <span>Upload PDFs</span>
                </button>
              )
            }
          />
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {pdfs.map((pdf) => (
              <div
                key={pdf.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 hover:border-indigo-500/60 transition-colors"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <Link
                      to={`/pdfs/${pdf.id}`}
                      className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0"
                    >
                      <FileText className="h-5 w-5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleToggleFavorite(pdf)}
                      aria-label={pdf.isFavorite ? 'Remove from favorites' : 'Mark as favorite'}
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                    >
                      <Star
                        className={`h-4 w-4 ${
                          pdf.isFavorite ? 'text-amber-500 fill-amber-500' : 'text-slate-400'
                        }`}
                      />
                    </button>
                  </div>

                  <Link to={`/pdfs/${pdf.id}`} className="block mt-4 group">
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100 truncate group-hover:text-indigo-600 dark:group-hover:text-indigo-400">
                      {pdf.title}
                    </h3>
                  </Link>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                    {pdf.pageCount} {pdf.pageCount === 1 ? 'page' : 'pages'} · {formatBytes(pdf.fileSize)} · {formatDate(pdf.createdAt)}
                  </p>
                </div>

                <div className="mt-5 pt-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                  <Link
                    to={`/pdfs/${pdf.id}`}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Open Reader</span>
                  </Link>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setRenameTarget(pdf)}
                      title="Rename PDF"
                      aria-label="Rename PDF"
                      className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void pdfApi
                          .downloadFile(pdf.id, 'original', pdf.originalFileName || `${pdf.title}.pdf`)
                          .catch((err) => showToast(getErrorMessage(err, 'Failed to download PDF.'), 'error'));
                      }}
                      title="Download PDF"
                      aria-label="Download PDF"
                      className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-800 dark:hover:text-slate-200"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrashTarget(pdf)}
                      title="Move to Trash"
                      aria-label="Move to Trash"
                      className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600 dark:hover:text-red-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Document</th>
                  <th className="px-4 py-3 text-right">Pages</th>
                  <th className="px-4 py-3 text-right">Size</th>
                  <th className="px-4 py-3">Uploaded</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pdfs.map((pdf) => (
                  <tr key={pdf.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      <Link
                        to={`/pdfs/${pdf.id}`}
                        className="flex items-center gap-3 font-medium text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400"
                      >
                        <FileText className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                        <span className="truncate max-w-xs">{pdf.title}</span>
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {pdf.pageCount}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-600 dark:text-slate-400">
                      {formatBytes(pdf.fileSize)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-600 dark:text-slate-400">
                      {formatDate(pdf.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleFavorite(pdf)}
                          aria-label="Toggle favorite"
                          className="rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              pdf.isFavorite ? 'text-amber-500 fill-amber-500' : 'text-slate-400'
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenameTarget(pdf)}
                          aria-label="Rename PDF"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void pdfApi
                              .downloadFile(pdf.id, 'original', pdf.originalFileName || `${pdf.title}.pdf`)
                              .catch((err) => showToast(getErrorMessage(err, 'Failed to download PDF.'), 'error'));
                          }}
                          aria-label="Download PDF"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Download className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setTrashTarget(pdf)}
                          aria-label="Move to Trash"
                          className="rounded-md p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="mt-6 flex items-center justify-between text-sm">
            <span className="text-slate-500 tabular-nums">
              Page {page} of {totalPages}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-medium disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-1.5 text-xs font-medium disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      <PdfUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => {
          setPage(1);
          void loadPdfs();
        }}
      />

      <RenameDialog
        open={Boolean(renameTarget)}
        title="Rename PDF Document"
        label="Document title"
        initialValue={renameTarget?.title || ''}
        loading={busyAction}
        onSubmit={handleRename}
        onClose={() => setRenameTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(trashTarget)}
        title="Delete PDF?"
        description={`Move "${trashTarget?.title}" to Trash to restore it later, or Delete Forever to permanently remove it from the database and Cloudinary.`}
        secondaryLabel="Move to Trash"
        confirmLabel="Delete Forever"
        destructive
        loading={busyAction}
        onSecondary={handleMoveToTrash}
        onConfirm={handleDeletePermanent}
        onCancel={() => setTrashTarget(null)}
      />
    </WorkspaceLayout>
  );
}
