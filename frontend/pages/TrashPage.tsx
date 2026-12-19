import { useCallback, useEffect, useState } from 'react';
import { Trash2, RotateCcw, FileText, NotebookPen } from 'lucide-react';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { pdfApi, noteApi } from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatDate, getErrorMessage } from '../utils/format';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { ListRowsSkeleton } from '../components/LoadingSkeleton';
import type { PdfDocument, NoteDocument } from '../types';

type DeleteTarget =
  | { kind: 'pdf'; id: string; title: string }
  | { kind: 'note'; id: string; title: string };

export function TrashPage() {
  const { showToast } = useToast();
  const [pdfs, setPdfs] = useState<PdfDocument[]>([]);
  const [notes, setNotes] = useState<NoteDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);
  const [deleteAllOpen, setDeleteAllOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadTrash = useCallback(async () => {
    setLoading(true);
    try {
      const [pdfRes, noteRes] = await Promise.all([
        pdfApi.list({ filter: 'trash', limit: 100 }),
        noteApi.list({ filter: 'trash', limit: 100 }),
      ]);
      setPdfs(pdfRes.pdfs);
      setNotes(noteRes.notes);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load Trash.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadTrash();
  }, [loadTrash]);

  const handleRestorePdf = async (pdf: PdfDocument) => {
    try {
      await pdfApi.update(pdf.id, { isDeleted: false });
      setPdfs((prev) => prev.filter((p) => p.id !== pdf.id));
      showToast('PDF restored to My PDFs.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to restore PDF.'), 'error');
    }
  };

  const handleRestoreNote = async (note: NoteDocument) => {
    try {
      await noteApi.update(note.id, { isDeleted: false });
      setNotes((prev) => prev.filter((n) => n.id !== note.id));
      showToast('Note restored to My Notes.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to restore note.'), 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      if (deleteTarget.kind === 'pdf') {
        await pdfApi.deletePermanent(deleteTarget.id);
        setPdfs((prev) => prev.filter((p) => p.id !== deleteTarget.id));
      } else {
        await noteApi.deletePermanent(deleteTarget.id);
        setNotes((prev) => prev.filter((n) => n.id !== deleteTarget.id));
      }
      setDeleteTarget(null);
      showToast('Permanently deleted.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to permanently delete item.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAll = async () => {
    setBusy(true);
    try {
      const pdfResults = await Promise.allSettled(
        pdfs.map((p) => pdfApi.deletePermanent(p.id).then(() => p.id))
      );
      const noteResults = await Promise.allSettled(
        notes.map((n) => noteApi.deletePermanent(n.id).then(() => n.id))
      );

      const deletedPdfIds = new Set(
        pdfResults
          .filter((r): r is PromiseFulfilledResult<string> => r.status === 'fulfilled')
          .map((r) => r.value)
      );
      const deletedNoteIds = new Set(
        noteResults
          .filter((r): r is PromiseFulfilledResult<string> => r.status === 'fulfilled')
          .map((r) => r.value)
      );

      setPdfs((prev) => prev.filter((p) => !deletedPdfIds.has(p.id)));
      setNotes((prev) => prev.filter((n) => !deletedNoteIds.has(n.id)));

      const totalDeleted = deletedPdfIds.size + deletedNoteIds.size;
      const totalFailed = pdfResults.length + noteResults.length - totalDeleted;

      setDeleteAllOpen(false);
      if (totalFailed === 0) {
        showToast(`Permanently deleted ${totalDeleted} ${totalDeleted === 1 ? 'item' : 'items'}.`, 'info');
      } else {
        showToast(`Deleted ${totalDeleted} items; ${totalFailed} failed.`, 'error');
      }
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to empty Trash.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const totalCount = pdfs.length + notes.length;
  const isEmpty = totalCount === 0;

  return (
    <WorkspaceLayout title="Trash" subtitle="Restore deleted items or permanently remove them from storage">
      {loading ? (
        <ListRowsSkeleton count={5} />
      ) : isEmpty ? (
        <EmptyState
          icon={<Trash2 className="h-6 w-6" />}
          title="Trash is empty"
          description="Deleted PDFs and notes appear here until you restore them or remove them permanently."
        />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-5 py-3.5">
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 tabular-nums">
              <span className="font-semibold text-slate-900 dark:text-slate-100">{totalCount}</span>{' '}
              {totalCount === 1 ? 'item' : 'items'} in Trash
              {pdfs.length > 0 && notes.length > 0 && (
                <span className="text-slate-500 dark:text-slate-400">
                  {' '}({pdfs.length} {pdfs.length === 1 ? 'PDF' : 'PDFs'}, {notes.length}{' '}
                  {notes.length === 1 ? 'note' : 'notes'})
                </span>
              )}
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => setDeleteAllOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white hover:bg-red-700 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Trash2 className="h-4 w-4" />
              <span>Delete All</span>
            </button>
          </div>

          {pdfs.length > 0 && (
            <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Deleted PDFs ({pdfs.length})
                </h2>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {pdfs.map((pdf) => (
                  <li key={pdf.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <FileText className="h-4 w-4 text-slate-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {pdf.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {pdf.pageCount} pages · {formatBytes(pdf.fileSize)} · Deleted {formatDate(pdf.updatedAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRestorePdf(pdf)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ kind: 'pdf', id: pdf.id, title: pdf.title })}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete Forever</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {notes.length > 0 && (
            <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
              <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800">
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Deleted Notes ({notes.length})
                </h2>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {notes.map((note) => (
                  <li key={note.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5">
                    <div className="flex items-center gap-3 min-w-0">
                      <NotebookPen className="h-4 w-4 text-slate-400 shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {note.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          {note.pages.length} {note.pages.length === 1 ? 'page' : 'pages'} · Deleted {formatDate(note.updatedAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleRestoreNote(note)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Restore</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget({ kind: 'note', id: note.id, title: note.title })}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete Forever</span>
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Permanently Delete Item?"
        description={`"${deleteTarget?.title}" will be permanently removed and cannot be recovered.`}
        confirmLabel="Delete Forever"
        destructive
        loading={busy}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      <ConfirmDialog
        open={deleteAllOpen}
        title="Empty Trash Permanently?"
        description={`All ${totalCount} ${totalCount === 1 ? 'item' : 'items'} (${pdfs.length} ${pdfs.length === 1 ? 'PDF' : 'PDFs'}, ${notes.length} ${notes.length === 1 ? 'note' : 'notes'}) will be permanently deleted and cannot be recovered.`}
        confirmLabel="Delete All Forever"
        destructive
        loading={busy}
        onConfirm={handleDeleteAll}
        onCancel={() => setDeleteAllOpen(false)}
      />
    </WorkspaceLayout>
  );
}
