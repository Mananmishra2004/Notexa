import { FileText, ArrowUpRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { AISourceReference } from '../../types';

interface SourceReferenceProps {
  sources: AISourceReference[];
  onSelectSource?: (source: AISourceReference) => void;
}

export function SourceReference({ sources, onSelectSource }: SourceReferenceProps) {
  const navigate = useNavigate();
  if (!sources || sources.length === 0) return null;

  return (
    <div className="mt-3 pt-2.5 border-t border-slate-200/70 dark:border-slate-800">
      <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1.5">
        Sources
      </p>
      <div className="flex flex-wrap gap-1.5">
        {sources.map((src, idx) => (
          <button
            key={`${src.pdfId}-${src.pageNumber}-${idx}`}
            type="button"
            title={src.snippet || `${src.pdfTitle} — Page ${src.pageNumber}`}
            onClick={() => {
              if (onSelectSource) {
                onSelectSource(src);
              } else {
                navigate(`/pdfs/${src.pdfId}?page=${src.pageNumber}`);
              }
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-300 transition-colors max-w-xs"
          >
            <FileText className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span className="truncate">{src.pdfTitle}</span>
            <span aria-hidden="true" className="text-slate-400">·</span>
            <span className="font-mono tabular-nums text-[11px] shrink-0">Pg {src.pageNumber}</span>
            <ArrowUpRight className="h-3 w-3 text-slate-400 shrink-0" />
          </button>
        ))}
      </div>
    </div>
  );
}
