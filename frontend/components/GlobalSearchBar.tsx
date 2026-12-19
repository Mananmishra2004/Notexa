import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  Loader2,
  NotebookPen,
  Search,
  X,
} from 'lucide-react';
import { noteApi, pdfApi } from '../services/api';
import type { NoteDocument, PdfDocument } from '../types';

interface SearchSuggestion {
  key: string;
  kind: 'note' | 'pdf';
  id: string;
  title: string;
  subtitle: string;
}

interface GlobalSearchBarProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  onNavigate?: () => void;
  className?: string;
}

function HighlightedMatch({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const lowerText = text.toLowerCase();
  const lowerQ = q.toLowerCase();
  const idx = lowerText.indexOf(lowerQ);
  if (idx === -1) return <>{text}</>;

  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-[#F1E3C4] dark:bg-[#774D78]/45 text-slate-900 dark:text-white rounded-xs px-0.5 font-semibold">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

export function GlobalSearchBar({
  value,
  onChange,
  placeholder = 'Search notes or PDFs...',
  autoFocus = false,
  onNavigate,
  className = '',
}: GlobalSearchBarProps) {
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [notes, setNotes] = useState<NoteDocument[]>([]);
  const [pdfs, setPdfs] = useState<PdfDocument[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);

  const fetchSuggestions = useCallback(async (queryText: string) => {
    setLoading(true);
    const trimmed = queryText.trim();
    try {
      const [noteRes, pdfRes] = await Promise.all([
        noteApi.list({
          search: trimmed || undefined,
          filter: trimmed ? 'active' : 'recent',
          sort: 'newest',
          limit: 5,
        }),
        pdfApi.list({
          search: trimmed || undefined,
          filter: trimmed ? 'active' : 'recent',
          sort: 'newest',
          limit: 5,
        }),
      ]);
      setNotes(noteRes.notes || []);
      setPdfs(pdfRes.pdfs || []);
    } catch {
      setNotes([]);
      setPdfs([]);
    } finally {
      setLoading(false);
    }
  }, []);

  // Debounced live fetch while dropdown is open
  useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => {
      void fetchSuggestions(value);
    }, value.trim() ? 150 : 0);
    return () => window.clearTimeout(timer);
  }, [value, open, fetchSuggestions]);

  // Close on outside click
  useEffect(() => {
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  const suggestions = useMemo<SearchSuggestion[]>(() => {
    const q = value.trim().toLowerCase();
    const noteItems: SearchSuggestion[] = notes.map((n) => ({
      key: `note-${n.id}`,
      kind: 'note',
      id: n.id,
      title: n.title || 'Untitled Note',
      subtitle: n.content?.trim()
        ? n.content.trim().slice(0, 72)
        : 'Note',
    }));
    const pdfItems: SearchSuggestion[] = pdfs.map((p) => ({
      key: `pdf-${p.id}`,
      kind: 'pdf',
      id: p.id,
      title: p.title || p.originalFileName || 'PDF Document',
      subtitle: `PDF · ${p.pageCount || 1} ${p.pageCount === 1 ? 'page' : 'pages'}`,
    }));

    const combined = [...noteItems, ...pdfItems];
    if (!q) return combined.slice(0, 6);

    // Sort exact/prefix title matches first
    return combined
      .sort((a, b) => {
        const aStarts = a.title.toLowerCase().startsWith(q) ? 0 : 1;
        const bStarts = b.title.toLowerCase().startsWith(q) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        const aHas = a.title.toLowerCase().includes(q) ? 0 : 1;
        const bHas = b.title.toLowerCase().includes(q) ? 0 : 1;
        return aHas - bHas;
      })
      .slice(0, 8);
  }, [notes, pdfs, value]);

  // Reset highlighted index when result list changes
  useEffect(() => {
    setActiveIndex(-1);
  }, [value, open]);

  const openSuggestion = (item: SearchSuggestion) => {
    setOpen(false);
    if (item.kind === 'note') {
      navigate(`/notes/${item.id}`);
    } else {
      navigate(`/pdfs/${item.id}`);
    }
    onNavigate?.();
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (activeIndex >= 0 && suggestions[activeIndex]) {
      openSuggestion(suggestions[activeIndex]);
      return;
    }
    const q = value.trim();
    if (!q) return;
    setOpen(false);
    // If there is a single obvious top hit and the user hits enter, jump straight or filter notes
    if (suggestions.length > 0 && suggestions[0].title.toLowerCase() === q.toLowerCase()) {
      openSuggestion(suggestions[0]);
      return;
    }
    const hasPdfs = pdfs.length > 0;
    const hasNotes = notes.length > 0;
    if (hasPdfs && !hasNotes) {
      navigate(`/pdfs/${pdfs[0].id}`);
    } else {
      navigate(`/notes?q=${encodeURIComponent(q)}`);
    }
    onNavigate?.();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) setOpen(true);
      if (suggestions.length > 0) {
        setActiveIndex((prev) => (prev + 1) % suggestions.length);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
      }
    } else if (e.key === 'Escape') {
      setOpen(false);
      inputRef.current?.blur();
    }
  };

  const trimmed = value.trim();

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <form onSubmit={handleSubmit}>
        <div className="relative">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500 dark:text-slate-400" />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-autocomplete="list"
            aria-controls="global-search-suggestions"
            aria-label={placeholder}
            autoFocus={autoFocus}
            value={value}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              onChange(e.target.value);
              if (!open) setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className={`w-full border border-[#B7D0CC]/85 dark:border-slate-700/90 bg-[#F1F6F5] dark:bg-slate-950 pl-10 pr-9 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 focus:border-[#774D78] focus:bg-[#FDFAF3] dark:focus:bg-slate-900 focus:outline-none transition-all ${
              open ? 'rounded-2xl shadow-sm' : 'rounded-full'
            }`}
          />
          {value && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onChange('');
                setActiveIndex(-1);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-full p-1 text-slate-400 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </form>

      {/* Google-style live suggestions dropdown */}
      {open && (
        <div
          id="global-search-suggestions"
          role="listbox"
          className="absolute left-0 right-0 top-full mt-2 z-50 overflow-hidden rounded-2xl border border-slate-200/90 dark:border-slate-700/80 bg-[#FDFAF3] dark:bg-[#221D23] shadow-xl"
        >
          {/* Active query row */}
          {trimmed && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setOpen(false);
                navigate(`/notes?q=${encodeURIComponent(trimmed)}`);
                onNavigate?.();
              }}
              className={`flex w-full items-center gap-3 border-b border-slate-200/70 dark:border-slate-800 px-3.5 py-2.5 text-left transition-colors ${
                activeIndex === -1
                  ? 'bg-[#ECE2EC]/70 dark:bg-[#774D78]/20'
                  : 'hover:bg-[#ECE2EC]/50 dark:hover:bg-[#774D78]/15'
              }`}
            >
              <Search className="h-4 w-4 shrink-0 text-[#774D78] dark:text-[#AF8EB1]" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                  {trimmed}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Search across Notes &amp; PDFs
                </p>
              </div>
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400 shrink-0" />}
            </button>
          )}

          {/* Section caption when empty */}
          {!trimmed && suggestions.length > 0 && (
            <div className="px-3.5 pt-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Recent Notes &amp; PDFs
            </div>
          )}

          <div className="max-h-72 overflow-y-auto py-1">
            {loading && suggestions.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-6 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#774D78] dark:text-[#AF8EB1]" />
                <span>Searching Notes &amp; PDFs...</span>
              </div>
            ) : suggestions.length === 0 ? (
              <div className="px-4 py-5 text-center text-xs text-slate-500 dark:text-slate-400">
                {trimmed
                  ? `No matching notes or PDFs found for "${trimmed}".`
                  : 'Start typing to search your notes and PDFs.'}
              </div>
            ) : (
              suggestions.map((item, idx) => {
                const isActive = idx === activeIndex;
                const isPdf = item.kind === 'pdf';
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => openSuggestion(item)}
                    className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors ${
                      isActive
                        ? 'bg-[#ECE2EC] dark:bg-[#774D78]/25'
                        : 'hover:bg-[#F1E3C4]/45 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
                        isPdf
                          ? 'bg-[#B7D0CC]/45 dark:bg-[#4F726C]/35 text-[#3F5B56] dark:text-[#B7D0CC]'
                          : 'bg-[#ECE2EC] dark:bg-[#774D78]/30 text-[#774D78] dark:text-[#AF8EB1]'
                      }`}
                    >
                      {isPdf ? (
                        <FileText className="h-4 w-4" />
                      ) : (
                        <NotebookPen className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        <HighlightedMatch text={item.title} query={trimmed} />
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {item.subtitle}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide shrink-0 ${
                        isPdf
                          ? 'bg-[#B7D0CC]/45 dark:bg-[#4F726C]/30 text-[#324844] dark:text-[#B7D0CC]'
                          : 'bg-[#ECE2EC] dark:bg-[#774D78]/25 text-[#613D62] dark:text-[#AF8EB1]'
                      }`}
                    >
                      {isPdf ? 'PDF' : 'Note'}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
