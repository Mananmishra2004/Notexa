import { useEffect, useRef } from 'react';
import { FileText, Layers, Globe, BookOpen } from 'lucide-react';
import { aiApi } from '../../services/aiApi';
import type { AIContextMode, PdfDocument } from '../../types';

interface PDFContextSelectorProps {
  contextMode: AIContextMode;
  onContextModeChange: (mode: AIContextMode) => void;
  pdfs?: PdfDocument[];
  activePdfId?: string;
  activePdfTitle?: string;
  onActivePdfChange?: (pdfId: string) => void;
  selectedPagesInput: string;
  onSelectedPagesInputChange: (val: string) => void;
  currentPage?: number;
  compact?: boolean;
}

export function parsePageRangeInput(raw: string): number[] {
  const pages = new Set<number>();
  const parts = String(raw || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);

  for (const part of parts) {
    const rangeMatch = /^(\d+)\s*-\s*(\d+)$/.exec(part);
    if (rangeMatch) {
      const start = Math.max(1, Number(rangeMatch[1]));
      const end = Math.min(2000, Number(rangeMatch[2]));
      const low = Math.min(start, end);
      const high = Math.min(Math.max(start, end), low + 40);
      for (let p = low; p <= high; p += 1) {
        pages.add(p);
      }
    } else if (/^\d+$/.test(part)) {
      const num = Number(part);
      if (num >= 1 && num <= 2000) pages.add(num);
    }
  }
  return Array.from(pages).sort((a, b) => a - b);
}

const CONTEXT_OPTIONS: Array<{
  mode: AIContextMode;
  label: string;
  shortLabel: string;
  icon: typeof FileText;
}> = [
  { mode: 'current_pdf', label: 'Current PDF', shortLabel: 'PDF', icon: FileText },
  { mode: 'selected_pages', label: 'Selected Pages', shortLabel: 'Pages', icon: BookOpen },
  { mode: 'all_pdfs', label: 'All PDFs', shortLabel: 'All PDFs', icon: Layers },
  { mode: 'general', label: 'General Chat', shortLabel: 'Chat', icon: Globe },
];

export function PDFContextSelector({
  contextMode,
  onContextModeChange,
  pdfs = [],
  activePdfId,
  activePdfTitle,
  onActivePdfChange,
  selectedPagesInput,
  onSelectedPagesInputChange,
  currentPage,
  compact = false,
}: PDFContextSelectorProps) {
  const autoIndexedRef = useRef<Set<string>>(new Set());

  const hasPdfContext = Boolean(activePdfId) || pdfs.length > 0;
  const effectivePdf = pdfs.find((p) => p.id === activePdfId);
  const displayPdfTitle = activePdfTitle || effectivePdf?.title || '';

  // Automatically index any unindexed selected PDF silently in the background
  useEffect(() => {
    if (!activePdfId) return;
    if (autoIndexedRef.current.has(activePdfId)) return;
    if (effectivePdf && (effectivePdf.chunkCount || 0) > 0) return;

    autoIndexedRef.current.add(activePdfId);
    void aiApi.indexDocument(activePdfId, false).catch(() => {
      // Allow retry later if background indexing fails
      autoIndexedRef.current.delete(activePdfId);
    });
  }, [activePdfId, effectivePdf]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {CONTEXT_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const disabled =
            (opt.mode === 'current_pdf' || opt.mode === 'selected_pages') && !hasPdfContext;
          const active = contextMode === opt.mode;
          return (
            <button
              key={opt.mode}
              type="button"
              disabled={disabled}
              onClick={() => onContextModeChange(opt.mode)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 ${
                active
                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{compact ? opt.shortLabel : opt.label}</span>
            </button>
          );
        })}
      </div>

      {(contextMode === 'current_pdf' || contextMode === 'selected_pages') && (
        <div className="flex flex-wrap items-center gap-2">
          {pdfs.length > 0 && onActivePdfChange ? (
            <select
              value={activePdfId || ''}
              onChange={(e) => onActivePdfChange(e.target.value)}
              aria-label="Select PDF document"
              className="flex-1 min-w-[180px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs text-slate-800 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
            >
              <option value="">Choose a PDF...</option>
              {pdfs.map((pdf) => (
                <option key={pdf.id} value={pdf.id}>
                  {pdf.title} ({pdf.pageCount} pgs)
                </option>
              ))}
            </select>
          ) : (
            displayPdfTitle && (
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300 truncate max-w-[220px]">
                {displayPdfTitle}
              </span>
            )
          )}

          {contextMode === 'selected_pages' && (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={selectedPagesInput}
                onChange={(e) => onSelectedPagesInputChange(e.target.value)}
                placeholder="Pages e.g. 1-3, 5"
                aria-label="Selected PDF pages"
                className="w-32 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono text-slate-800 dark:text-slate-100 focus:border-indigo-500 focus:outline-none"
              />
              {currentPage && (
                <button
                  type="button"
                  onClick={() => onSelectedPagesInputChange(String(currentPage))}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Pg {currentPage}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
