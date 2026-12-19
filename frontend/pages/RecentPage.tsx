import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, FileText, NotebookPen } from 'lucide-react';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { pdfApi, noteApi } from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatBytes, formatRelativeTime, getErrorMessage } from '../utils/format';
import { EmptyState } from '../components/EmptyState';
import { ListRowsSkeleton } from '../components/LoadingSkeleton';
import type { PdfDocument, NoteDocument } from '../types';

export function RecentPage() {
  const { showToast } = useToast();
  const [pdfs, setPdfs] = useState<PdfDocument[]>([]);
  const [notes, setNotes] = useState<NoteDocument[]>([]);
  const [loading, setLoading] = useState(true);

  const loadRecent = useCallback(async () => {
    setLoading(true);
    try {
      const [pdfRes, noteRes] = await Promise.all([
        pdfApi.list({ filter: 'recent', limit: 30 }),
        noteApi.list({ filter: 'recent', limit: 30 }),
      ]);
      setPdfs(pdfRes.pdfs);
      setNotes(noteRes.notes);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load recent items.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadRecent();
  }, [loadRecent]);

  const combined = [
    ...pdfs.map((p) => ({ kind: 'pdf' as const, item: p, time: p.lastOpenedAt || p.updatedAt })),
    ...notes.map((n) => ({ kind: 'note' as const, item: n, time: n.lastOpenedAt || n.updatedAt })),
  ].sort((a, b) => b.time.localeCompare(a.time));

  return (
    <WorkspaceLayout title="Recently Opened" subtitle="Chronological history of documents and notes you worked on">
      {loading ? (
        <ListRowsSkeleton count={6} />
      ) : combined.length === 0 ? (
        <EmptyState
          icon={<Clock className="h-6 w-6" />}
          title="No recent activity"
          description="Open any PDF document or note to build your recent workspace history."
        />
      ) : (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-100 dark:divide-slate-800">
          {combined.map((entry) => {
            if (entry.kind === 'pdf') {
              const pdf = entry.item;
              return (
                <Link
                  key={`pdf_${pdf.id}`}
                  to={`/pdfs/${pdf.id}`}
                  className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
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
                        PDF Document · {pdf.pageCount} pages · {formatBytes(pdf.fileSize)}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                    Opened {formatRelativeTime(entry.time)}
                  </span>
                </Link>
              );
            }
            const note = entry.item;
            return (
              <Link
                key={`note_${note.id}`}
                to={`/notes/${note.id}`}
                className="flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 shrink-0"
                    style={
                      note.pages[0]?.backgroundColor &&
                      note.pages[0].backgroundColor.toLowerCase() !== '#ffffff'
                        ? { backgroundColor: note.pages[0].backgroundColor }
                        : undefined
                    }
                  >
                    <NotebookPen className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {note.title}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                      Digital Note · {note.pages.length} {note.pages.length === 1 ? 'page' : 'pages'}
                    </p>
                  </div>
                </div>
                <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums shrink-0">
                  Opened {formatRelativeTime(entry.time)}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </WorkspaceLayout>
  );
}
