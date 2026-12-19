import { Loader2 } from 'lucide-react';

interface AITypingIndicatorProps {
  statusText: string;
}

export function AITypingIndicator({ statusText }: AITypingIndicatorProps) {
  return (
    <div className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300">
      <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 dark:text-indigo-400 shrink-0" />
      <span>{statusText || 'Thinking...'}</span>
    </div>
  );
}
