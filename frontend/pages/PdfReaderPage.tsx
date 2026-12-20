import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { usePinchZoom } from '../hooks/usePinchZoom';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  ArrowLeft,
  Save,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Download,
  FileDown,
  ChevronLeft,
  ChevronRight,
  Search,
  Bookmark,
  Layers,
  MousePointer2,
  Move,
  Pen,
  Highlighter,
  Eraser,
  Type,
  Underline,
  Strikethrough,
  Square,
  Circle,
  ArrowUpRight,
  Trash2,
  Plus,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Stamp,
  Bot,
  FileText,
  HelpCircle,
  NotebookPen,
  Loader2,
  X,
} from 'lucide-react';
import { pdfApi } from '../services/api';
import { aiApi } from '../services/aiApi';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../utils/format';
import { PdfAnnotationLayer, type PdfTool } from '../components/PdfAnnotationLayer';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { AIAssistant, type ExternalAIPrompt } from '../components/ai/AIAssistant';
import type { AnnotationItem, BookmarkItem, PdfDocument } from '../types';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl;

interface SearchMatch {
  pageNumber: number;
  snippet: string;
}

interface PageSize {
  width: number;
  height: number;
}

const PEN_COLORS = ['#774D78', '#AF8EB1', '#4F726C', '#221d23', '#b91c1c', '#b45309'];
const HIGHLIGHT_COLORS = ['#facc15', '#4ade80', '#60a5fa', '#f472b6', '#fb923c'];

export function PdfReaderPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [pdfMeta, setPdfMeta] = useState<PdfDocument | null>(null);
  const [pdfDoc, setPdfDoc] = useState<pdfjsLib.PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoom, setZoom] = useState(1.15);
  const [loading, setLoading] = useState(true);

  const [sidebarOpen, setSidebarOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [sidebarTab, setSidebarTab] = useState<'thumbnails' | 'search' | 'bookmarks'>('thumbnails');
  const [inspectorOpen, setInspectorOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1100 : true
  );
  const [inspectorScope, setInspectorScope] = useState<'page' | 'all'>('all');
  const [thumbnails, setThumbnails] = useState<Record<number, string>>({});

  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [aiSelectedText, setAiSelectedText] = useState('');
  const [externalPrompt, setExternalPrompt] = useState<ExternalAIPrompt | null>(null);
  const [notePreviewOpen, setNotePreviewOpen] = useState(false);
  const [generatingNotePreview, setGeneratingNotePreview] = useState(false);
  const [savingGeneratedNote, setSavingGeneratedNote] = useState(false);
  const [generatedNoteTitle, setGeneratedNoteTitle] = useState('');
  const [generatedNoteMarkdown, setGeneratedNoteMarkdown] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<SearchMatch[]>([]);
  const [searching, setSearching] = useState(false);
  const [bookmarks, setBookmarks] = useState<BookmarkItem[]>([]);
  const [bookmarkTitle, setBookmarkTitle] = useState('');

  const [annotations, setAnnotations] = useState<AnnotationItem[]>([]);
  const [historyPast, setHistoryPast] = useState<AnnotationItem[][]>([]);
  const [historyFuture, setHistoryFuture] = useState<AnnotationItem[][]>([]);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [clearPageConfirm, setClearPageConfirm] = useState(false);

  const [activeTool, setActiveTool] = useState<PdfTool>('select');
  const [color, setColor] = useState('#774D78');
  const [thickness, setThickness] = useState(3);
  const [opacity, setOpacity] = useState(1);
  const [fontSize, setFontSize] = useState(16);

  // Refs
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const canvasRefs = useRef<Array<HTMLCanvasElement | null>>([]);
  const textLayerRefs = useRef<Array<HTMLDivElement | null>>([]);
  const pageWrapRefs = useRef<Array<HTMLDivElement | null>>([]);
  const renderTasksRef = useRef<Array<pdfjsLib.RenderTask | null>>([]);
  const textLayerTasksRef = useRef<Array<pdfjsLib.TextLayer | null>>([]);
  const renderKeyRef = useRef<Record<number, number>>({});
  const renderingRef = useRef<Record<number, boolean>>({});

  const [basePageSize, setBasePageSize] = useState<PageSize>({ width: 794, height: 1123 });
  const BASE_RENDER_KEY = 1;

  // Load PDF
  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    async function init() {
      setLoading(true);
      try {
        const [meta, buffer, savedAnnotations, savedBookmarks] = await Promise.all([
          pdfApi.getMeta(id!, true),
          pdfApi.fetchFileBuffer(id!),
          pdfApi.getAnnotations(id!),
          pdfApi.getBookmarks(id!),
        ]);
        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
        const loadedPdf = await loadingTask.promise;
        if (cancelled) return;

        const requestedPage = Number(searchParams.get('page') || 1);
        const safeInitialPage =
          Number.isFinite(requestedPage) &&
          requestedPage >= 1 &&
          requestedPage <= loadedPdf.numPages
            ? requestedPage
            : 1;

        renderKeyRef.current = {};
        renderingRef.current = {};

        setPdfMeta(meta);
        setPdfDoc(loadedPdf);
        setNumPages(loadedPdf.numPages);
        setAnnotations(savedAnnotations);
        setBookmarks(savedBookmarks);
        setCurrentPage(safeInitialPage);
      } catch (err) {
        if (!cancelled) {
          showToast(getErrorMessage(err, 'Failed to open PDF document.'), 'error');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, [id, showToast]);

  // Base page size from page 1
  useEffect(() => {
    if (!pdfDoc) return;
    let cancelled = false;
    (async () => {
      try {
        const first = await pdfDoc.getPage(1);
        const vp = first.getViewport({ scale: 1 });
        if (!cancelled) {
          setBasePageSize({
            width: Math.round(vp.width),
            height: Math.round(vp.height),
          });
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc]);

  // Render a single page ONCE at sharp high-DPI backing resolution;
  // zooming uses GPU-accelerated CSS transform: scale(zoom) so there is
  // zero canvas wiping, flicker, debounce lag, or annotation/textLayer jump.
  const renderPageNow = useCallback(
    async (pageNum: number) => {
      if (!pdfDoc) return;
      const canvas = canvasRefs.current[pageNum - 1];
      if (!canvas) return;

      if (renderKeyRef.current[pageNum] === BASE_RENDER_KEY) return;
      if (renderingRef.current[pageNum]) return;

      renderingRef.current[pageNum] = true;
      try {
        const prevTask = renderTasksRef.current[pageNum - 1];
        if (prevTask) {
          try {
            prevTask.cancel();
          } catch {
            /* ignore */
          }
        }

        const page = await pdfDoc.getPage(pageNum);
        const renderRatio = Math.min(2.5, Math.max(2, window.devicePixelRatio || 1));
        const cssViewport = page.getViewport({ scale: 1 });

        const liveCanvas = canvasRefs.current[pageNum - 1];
        if (!liveCanvas) return;

        liveCanvas.width = Math.floor(cssViewport.width * renderRatio);
        liveCanvas.height = Math.floor(cssViewport.height * renderRatio);
        liveCanvas.style.width = `${Math.floor(cssViewport.width)}px`;
        liveCanvas.style.height = `${Math.floor(cssViewport.height)}px`;

        const ctx = liveCanvas.getContext('2d');
        if (!ctx) return;
        ctx.setTransform(renderRatio, 0, 0, renderRatio, 0, 0);

        const task = page.render({
          canvasContext: ctx,
          viewport: cssViewport,
          canvas: liveCanvas,
        });
        renderTasksRef.current[pageNum - 1] = task;

        await task.promise;

        const textLayerEl = textLayerRefs.current[pageNum - 1];
        if (textLayerEl && canvasRefs.current[pageNum - 1] === liveCanvas) {
          const prevTextTask = textLayerTasksRef.current[pageNum - 1];
          if (prevTextTask) {
            try {
              prevTextTask.cancel();
            } catch {
              /* ignore */
            }
          }
          textLayerEl.innerHTML = '';
          textLayerEl.style.setProperty('--total-scale-factor', '1');
          try {
            const textContent = await page.getTextContent();
            const textLayer = new pdfjsLib.TextLayer({
              textContentSource: textContent,
              container: textLayerEl,
              viewport: cssViewport,
            });
            textLayerTasksRef.current[pageNum - 1] = textLayer;
            await textLayer.render();
          } catch (textErr) {
            if ((textErr as { name?: string })?.name !== 'AbortException') {
              console.warn(`PDF page ${pageNum} text layer error:`, textErr);
            }
          }
        }

        if (canvasRefs.current[pageNum - 1] === liveCanvas) {
          renderKeyRef.current[pageNum] = BASE_RENDER_KEY;
        }
      } catch (err) {
        if ((err as { name?: string })?.name !== 'RenderingCancelledException') {
          console.error(`PDF page ${pageNum} render error:`, err);
        }
      } finally {
        renderingRef.current[pageNum] = false;
      }
    },
    [pdfDoc]
  );

  // Continuous scroll observer (independent of zoom!)
  useEffect(() => {
    if (!pdfDoc) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    for (let p = 1; p <= numPages; p++) {
      if (renderKeyRef.current[p] !== BASE_RENDER_KEY) {
        const el = pageWrapRefs.current[p - 1];
        if (el) {
          const rect = el.getBoundingClientRect();
          const cRect = container.getBoundingClientRect();
          const visible =
            rect.bottom >= cRect.top - 500 && rect.top <= cRect.bottom + 500;
          if (visible) void renderPageNow(p);
        }
      }
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const pageNum = Number((entry.target as HTMLElement).dataset.pageNum);
          if (!Number.isFinite(pageNum)) continue;
          if (renderKeyRef.current[pageNum] === BASE_RENDER_KEY) continue;
          void renderPageNow(pageNum);
        }
      },
      {
        root: container,
        rootMargin: '500px 0px',
        threshold: 0,
      }
    );

    for (let p = 1; p <= numPages; p++) {
      const el = pageWrapRefs.current[p - 1];
      if (el) {
        el.dataset.pageNum = String(p);
        observer.observe(el);
      }
    }

    return () => observer.disconnect();
  }, [pdfDoc, numPages, renderPageNow]);

  // Scroll spy
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    let ticking = false;

    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const centerY =
          container.getBoundingClientRect().top + container.clientHeight / 2;
        let bestPage = 1;
        let bestDist = Infinity;
        for (let i = 0; i < pageWrapRefs.current.length; i++) {
          const el = pageWrapRefs.current[i];
          if (!el) continue;
          const r = el.getBoundingClientRect();
          const dist = Math.abs(r.top + r.height / 2 - centerY);
          if (dist < bestDist) {
            bestDist = dist;
            bestPage = i + 1;
          }
        }
        setCurrentPage((prev) => (prev === bestPage ? prev : bestPage));
        ticking = false;
      });
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    return () => container.removeEventListener('scroll', onScroll);
  }, [numPages]);

  const scrollToPage = useCallback(
    (pageNum: number) => {
      const clamped = Math.max(1, Math.min(numPages, pageNum));
      const el = pageWrapRefs.current[clamped - 1];
      const container = scrollContainerRef.current;
      if (!el || !container) return;
      const top = el.offsetTop - container.offsetTop - 16;
      container.scrollTo({ top, behavior: 'smooth' });
      setCurrentPage(clamped);
    },
    [numPages]
  );

  useEffect(() => {
    const requestedPage = Number(searchParams.get('page'));
    if (
      pdfDoc &&
      Number.isFinite(requestedPage) &&
      requestedPage >= 1 &&
      requestedPage <= numPages
    ) {
      window.setTimeout(() => scrollToPage(requestedPage), 100);
    }
  }, [searchParams, pdfDoc, numPages, scrollToPage]);

  // Thumbnails
  useEffect(() => {
    if (!pdfDoc || !sidebarOpen || sidebarTab !== 'thumbnails') return;
    let cancelled = false;
    async function generate() {
      if (!pdfDoc) return;
      const limit = Math.min(numPages, 60);
      for (let p = 1; p <= limit; p++) {
        if (cancelled || thumbnails[p]) continue;
        try {
          const page = await pdfDoc.getPage(p);
          const vp = page.getViewport({ scale: 0.22 });
          const offscreen = document.createElement('canvas');
          offscreen.width = Math.floor(vp.width);
          offscreen.height = Math.floor(vp.height);
          const ctx = offscreen.getContext('2d');
          if (ctx) {
            await page.render({
              canvasContext: ctx,
              viewport: vp,
              canvas: offscreen,
            }).promise;
            const url = offscreen.toDataURL('image/jpeg', 0.72);
            if (!cancelled) {
              setThumbnails((prev) => ({ ...prev, [p]: url }));
            }
          }
        } catch {
          /* skip */
        }
      }
    }
    void generate();
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, numPages, sidebarOpen, sidebarTab, thumbnails]);

  // Autosave
  useEffect(() => {
    if (!dirty || !id) return;
    const timer = window.setTimeout(async () => {
      setSaving(true);
      try {
        await pdfApi.saveAnnotations(id, annotations);
        setDirty(false);
      } catch {
        /* silent */
      } finally {
        setSaving(false);
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [dirty, annotations, id]);

  const handleManualSave = async () => {
    if (!id) return;
    setSaving(true);
    try {
      const saved = await pdfApi.saveAnnotations(id, annotations);
      setAnnotations(saved);
      setDirty(false);
      showToast('Annotations saved.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save annotations.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const commitAnnotationChange = useCallback((next: AnnotationItem[]) => {
    setAnnotations((prev) => {
      setHistoryPast((past) => [...past.slice(-29), prev]);
      setHistoryFuture([]);
      return next;
    });
    setDirty(true);
  }, []);

  const handleAddAnnotation = useCallback(
    (ann: AnnotationItem) => {
      commitAnnotationChange([...annotations, ann]);
    },
    [annotations, commitAnnotationChange]
  );

  const handleUpdateAnnotation = useCallback(
    (updated: AnnotationItem) => {
      commitAnnotationChange(annotations.map((a) => (a.id === updated.id ? updated : a)));
    },
    [annotations, commitAnnotationChange]
  );

  const handleDeleteAnnotation = useCallback(
    (annId: string) => {
      commitAnnotationChange(annotations.filter((a) => a.id !== annId));
    },
    [annotations, commitAnnotationChange]
  );

  const handleUndo = () => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    setHistoryPast((past) => past.slice(0, -1));
    setHistoryFuture((future) => [annotations, ...future]);
    setAnnotations(previous);
    setDirty(true);
  };

  const handleRedo = () => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    setHistoryFuture((future) => future.slice(1));
    setHistoryPast((past) => [...past, annotations]);
    setAnnotations(next);
    setDirty(true);
  };

  const handleClearCurrentPage = () => {
    commitAnnotationChange(annotations.filter((a) => a.pageNumber !== currentPage));
    setClearPageConfirm(false);
    showToast(`Cleared annotations on page ${currentPage}.`, 'info');
  };

  const ZOOM_STEP = 0.056; // Matches Note Editor zoom sensitivity

  const updateZoom = useCallback((next: number | ((prev: number) => number)) => {
    setZoom((prev) => {
      const value = typeof next === 'function' ? next(prev) : next;
      return Math.max(0.5, Math.min(2, Number(value.toFixed(3))));
    });
  }, []);

  usePinchZoom({
    containerRef: scrollContainerRef,
    zoom,
    onZoomChange: updateZoom,
    min: 0.5,
    max: 2,
  });

  const handleFitToPage = useCallback(async () => {
    const container = scrollContainerRef.current;
    if (!pdfDoc || !container) return;
    const page = await pdfDoc.getPage(currentPage || 1);
    const unscaled = page.getViewport({ scale: 1 });
    const styles = window.getComputedStyle(container);
    const padX = (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0);
    const padY = (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
    const availableW = Math.max(200, container.clientWidth - padX - 16);
    const availableH = Math.max(200, container.clientHeight - padY - 16);
    const fitScale = Math.min(availableW / unscaled.width, availableH / unscaled.height);
    updateZoom(fitScale);
    window.requestAnimationFrame(() => {
      pageWrapRefs.current[(currentPage || 1) - 1]?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
        inline: 'center',
      });
    });
  }, [currentPage, pdfDoc, updateZoom]);

  // Ctrl + Mouse Wheel & Ctrl + (+/- / 0) zoom inside the PDF Reader
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
      updateZoom((prev) => prev + delta);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (e.key === '=' || e.key === '+') {
        e.preventDefault();
        updateZoom((prev) => prev + ZOOM_STEP);
      } else if (e.key === '-') {
        e.preventDefault();
        updateZoom((prev) => prev - ZOOM_STEP);
      } else if (e.key === '0') {
        e.preventDefault();
        updateZoom(1);
      }
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      el.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [updateZoom]);

  const handleSearchPdf = async () => {
    if (!pdfDoc || !searchQuery.trim()) {
      setSearchMatches([]);
      return;
    }
    setSearching(true);
    const q = searchQuery.trim().toLowerCase();
    const matches: SearchMatch[] = [];
    try {
      for (let p = 1; p <= numPages; p++) {
        const page = await pdfDoc.getPage(p);
        const content = await page.getTextContent();
        const text = content.items
          .map((item) => ('str' in item ? item.str : ''))
          .join(' ');
        const idx = text.toLowerCase().indexOf(q);
        if (idx !== -1) {
          const start = Math.max(0, idx - 30);
          const snippet = text.slice(start, start + 90).trim();
          matches.push({ pageNumber: p, snippet });
        }
      }
      setSearchMatches(matches);
    } finally {
      setSearching(false);
    }
  };

  const handleAddBookmark = async () => {
    if (!id) return;
    const title = bookmarkTitle.trim() || `Page ${currentPage}`;
    try {
      const created = await pdfApi.createBookmark(id, currentPage, title);
      setBookmarks((prev) =>
        [...prev, created].sort((a, b) => a.pageNumber - b.pageNumber)
      );
      setBookmarkTitle('');
      showToast(`Bookmarked page ${currentPage}.`, 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to add bookmark.'), 'error');
    }
  };

  const handleDeleteBookmark = async (bookmarkId: string) => {
    try {
      await pdfApi.deleteBookmark(bookmarkId);
      setBookmarks((prev) => prev.filter((b) => b.id !== bookmarkId));
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to remove bookmark.'), 'error');
    }
  };

  const handleSelectTool = (tool: PdfTool) => {
    setActiveTool(tool);
    if (tool === 'highlighter') {
      if (!HIGHLIGHT_COLORS.includes(color)) setColor('#facc15');
      setOpacity(0.4);
    } else if (tool === 'stamp') {
      if (HIGHLIGHT_COLORS.includes(color)) setColor('#dc2626');
      setOpacity(0.95);
    } else if (tool === 'pen') {
      if (HIGHLIGHT_COLORS.includes(color)) setColor('#774D78');
      setOpacity(1);
    } else if (opacity < 0.5) {
      setOpacity(1);
    }
  };

  const handleExportAnnotated = async () => {
    if (!id) return;
    if (dirty) await handleManualSave();
    try {
      await pdfApi.downloadFile(
        id,
        'annotated',
        `${pdfMeta?.title || 'document'}_annotated.pdf`
      );
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to export annotated PDF.'), 'error');
    }
  };

  const handleDownloadOriginal = async () => {
    if (!id) return;
    try {
      await pdfApi.downloadFile(
        id,
        'original',
        pdfMeta?.originalFileName || `${pdfMeta?.title || 'document'}.pdf`
      );
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to download PDF.'), 'error');
    }
  };

  const extractCurrentPageText = async (pageNum: number): Promise<string> => {
    if (!pdfDoc) return '';
    try {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
      return content.items
        .map((item) => ('str' in item ? item.str : ''))
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
    } catch {
      return '';
    }
  };

  const openAiDrawer = () => {
    setAiDrawerOpen(true);
    setInspectorOpen(false);
  };

  const triggerAiPrompt = async (mode: 'ask' | 'explain' | 'summarize' | 'questions') => {
    openAiDrawer();
    const browserSelection = window.getSelection()?.toString().trim() || '';
    const pageText = await extractCurrentPageText(currentPage);
    if (mode === 'ask') return;
    if (mode === 'explain') {
      const snippet = browserSelection || aiSelectedText.trim() || pageText.slice(0, 1200);
      if (!snippet) {
        showToast('No readable text found on this page to explain.', 'info');
        return;
      }
      setAiSelectedText(snippet);
      setExternalPrompt({
        id: Date.now(),
        text: `Explain this selected passage from Page ${currentPage} clearly with simple examples.`,
        contextMode: 'selected_pages',
        selectedPages: [currentPage],
        selectedText: snippet,
      });
      return;
    }
    if (mode === 'summarize') {
      setExternalPrompt({
        id: Date.now(),
        text: `Summarize Page ${currentPage} of "${pdfMeta?.title || 'this PDF'}" with key concepts and bullet takeaways.`,
        contextMode: 'selected_pages',
        selectedPages: [currentPage],
        selectedText: pageText.slice(0, 4000) || undefined,
      });
      return;
    }
    if (mode === 'questions') {
      setExternalPrompt({
        id: Date.now(),
        text: `Generate 5 practice and interview questions (with concise answer keys) from Page ${currentPage} of this PDF.`,
        contextMode: 'selected_pages',
        selectedPages: [currentPage],
        selectedText: pageText.slice(0, 4000) || undefined,
      });
    }
  };

  const handleOpenGenerateNotesPreview = async () => {
    if (!id) return;
    openAiDrawer();
    setNotePreviewOpen(true);
    setGeneratingNotePreview(true);
    try {
      const pageText = await extractCurrentPageText(currentPage);
      const res = await aiApi.generateNotes({
        action: 'from_pdf',
        pdfId: id,
        pageNumbers: [currentPage],
        content: pageText.slice(0, 6000) || undefined,
        saveToNotes: false,
      });
      setGeneratedNoteTitle(res.title);
      setGeneratedNoteMarkdown(res.markdown);
    } catch (err) {
      setNotePreviewOpen(false);
      showToast(getErrorMessage(err, 'Failed to generate notes from this page.'), 'error');
    } finally {
      setGeneratingNotePreview(false);
    }
  };

  const handleSaveGeneratedNote = async () => {
    if (!generatedNoteMarkdown.trim()) return;
    setSavingGeneratedNote(true);
    try {
      const res = await aiApi.confirmAction({
        type: 'save_note',
        title: generatedNoteTitle.trim() || `Notes: ${pdfMeta?.title || 'PDF'}`,
        htmlContent: generatedNoteMarkdown,
        mode: 'mixed',
      });
      setNotePreviewOpen(false);
      showToast(res.message || 'Saved generated notes.', 'success');
      if (res.note) navigate(`/notes/${res.note.id}`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save generated note.'), 'error');
    } finally {
      setSavingGeneratedNote(false);
    }
  };

  const toolButtons: Array<{ tool: PdfTool; label: string; icon: typeof Pen }> = [
    { tool: 'select', label: 'Select', icon: MousePointer2 },
    { tool: 'move', label: 'Move', icon: Move },
    { tool: 'pen', label: 'Pen', icon: Pen },
    { tool: 'highlighter', label: 'Highlight', icon: Highlighter },
    { tool: 'eraser', label: 'Eraser', icon: Eraser },
    { tool: 'text', label: 'Text', icon: Type },
    { tool: 'stamp', label: 'Stamp', icon: Stamp },
    { tool: 'underline', label: 'Underline', icon: Underline },
    { tool: 'strikethrough', label: 'Strike', icon: Strikethrough },
    { tool: 'rectangle', label: 'Rect', icon: Square },
    { tool: 'circle', label: 'Circle', icon: Circle },
    { tool: 'arrow', label: 'Arrow', icon: ArrowUpRight },
  ];

  const inspectorAnnotations = (
    inspectorScope === 'page'
      ? annotations.filter((a) => a.pageNumber === currentPage)
      : annotations
  )
    .slice()
    .sort((a, b) => a.pageNumber - b.pageNumber);

  const annotationTypeLabel = (type: AnnotationItem['annotationType']) => {
    switch (type) {
      case 'pen': return 'Ink Drawing';
      case 'highlighter': return 'Highlight';
      case 'text': return 'Text Note';
      case 'stamp': return 'Stamp';
      case 'underline': return 'Underline';
      case 'strikethrough': return 'Strikethrough';
      case 'rectangle': return 'Rectangle';
      case 'circle': return 'Circle';
      case 'arrow': return 'Arrow';
      default: return type;
    }
  };

  const switchLeftTab = (tab: 'thumbnails' | 'search' | 'bookmarks') => {
    if (sidebarOpen && sidebarTab === tab) setSidebarOpen(false);
    else {
      setSidebarTab(tab);
      setSidebarOpen(true);
    }
  };

  const placeholderSize = useMemo<PageSize>(
    () => ({
      width: Math.round(basePageSize.width * zoom),
      height: Math.round(basePageSize.height * zoom),
    }),
    [basePageSize, zoom]
  );

  const allPages = useMemo(
    () => Array.from({ length: numPages }, (_, i) => i + 1),
    [numPages]
  );

  return (
    <div className="h-[100dvh] flex flex-col bg-[#F7EEDB] dark:bg-[#171418] text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 sm:gap-3 border-b border-slate-200/80 dark:border-slate-800 bg-[#FDFAF3]/95 dark:bg-slate-900/95 backdrop-blur-sm px-2.5 sm:px-5 py-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button type="button" onClick={() => navigate('/pdfs')} title="Close document" className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0">
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Close</span>
          </button>
          <button type="button" onClick={() => setSidebarOpen((p) => !p)} title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'} className="rounded-xl p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800">
            {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>
          <div className="min-w-0">
            <h1 className="font-display text-sm sm:text-base font-semibold truncate">
              {pdfMeta?.title || 'Loading document...'}
            </h1>
          </div>
          <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
            · {numPages} {numPages === 1 ? 'pg' : 'pgs'} · Pg {currentPage} ·{' '}
            {saving ? 'Saving...' : dirty ? 'Unsaved' : 'Saved'}
          </span>
        </div>

        <div className="hidden lg:flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-950 px-2 py-1">
          <button type="button" onClick={handleUndo} disabled={historyPast.length === 0} title="Undo" aria-label="Undo" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-35"><Undo2 className="h-4 w-4" /></button>
          <button type="button" onClick={handleRedo} disabled={historyFuture.length === 0} title="Redo" aria-label="Redo" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-35"><Redo2 className="h-4 w-4" /></button>
          <div className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-800" />
          <button type="button" onClick={() => updateZoom((z) => z - ZOOM_STEP)} disabled={zoom <= 0.5} title="Zoom out (Ctrl + -)" aria-label="Zoom out" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-35"><ZoomOut className="h-4 w-4" /></button>
          <button type="button" onClick={() => updateZoom(1)} title="Reset zoom to 100% (Ctrl + 0)" className="min-w-[46px] rounded-lg px-1.5 py-1 text-center text-xs font-mono tabular-nums text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800">{Math.round(zoom * 100)}%</button>
          <button type="button" onClick={() => updateZoom((z) => z + ZOOM_STEP)} disabled={zoom >= 2} title="Zoom in (Ctrl + +)" aria-label="Zoom in" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-35"><ZoomIn className="h-4 w-4" /></button>
          <button type="button" onClick={() => void handleFitToPage()} title="Fit whole page in view" className="rounded-lg px-2 py-1 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 inline-flex items-center gap-1"><Maximize2 className="h-3.5 w-3.5" /><span>Fit</span></button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button type="button" onClick={handleManualSave} disabled={saving} className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50 whitespace-nowrap shadow-xs">
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Save'}</span>
          </button>
          {id && (
            <>
              <button type="button" onClick={() => void handleDownloadOriginal()} title="Download original PDF" className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">
                <Download className="h-3.5 w-3.5" />
                <span>Original</span>
              </button>
              <button type="button" onClick={handleExportAnnotated} title="Export annotated PDF" className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-600/30 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950/70 whitespace-nowrap">
                <FileDown className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Export Annotated</span>
              </button>
            </>
          )}
          <button type="button" onClick={() => { const n = !aiDrawerOpen; setAiDrawerOpen(n); if (n) setInspectorOpen(false); }} className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${aiDrawerOpen ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs' : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
            <Bot className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">AI Assistant</span>
          </button>
          <button type="button" onClick={() => { const n = !inspectorOpen; setInspectorOpen(n); if (n) setAiDrawerOpen(false); }} title={inspectorOpen ? 'Hide annotations panel' : 'Show annotations panel'} aria-label="Toggle annotations inspector" className={`rounded-xl p-1.5 transition-colors ${inspectorOpen ? 'bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400' : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}`}>
            {inspectorOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
          </button>
        </div>
      </header>

      {/* Toolbar — smooth horizontal scroll on mobile, wrapped on desktop */}
      <div className="border-b border-slate-200/80 dark:border-slate-800 bg-[#FDFAF3] dark:bg-slate-900 px-2 sm:px-4 py-2 shrink-0 overflow-x-auto no-scrollbar">
        <div className="flex flex-nowrap sm:flex-wrap items-center gap-x-1 gap-y-1.5 w-max sm:w-auto">
          {toolButtons.map(({ tool, label, icon: Icon }) => (
            <button
              key={tool}
              type="button"
              onClick={() => handleSelectTool(tool)}
              title={label}
              aria-label={label}
              className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                activeTool === tool
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">{label}</span>
            </button>
          ))}

          <div className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-800" />

          <div className="flex items-center gap-1">
            {(activeTool === 'highlighter' ? HIGHLIGHT_COLORS : PEN_COLORS).map((swatch) => (
              <button
                key={swatch}
                type="button"
                onClick={() => setColor(swatch)}
                aria-label={`Color ${swatch}`}
                className={`h-4 w-4 rounded-full border transition-transform ${
                  color === swatch
                    ? 'scale-110 ring-2 ring-indigo-500 ring-offset-1 dark:ring-offset-slate-900 border-white'
                    : 'border-slate-300 dark:border-slate-700'
                }`}
                style={{ backgroundColor: swatch }}
              />
            ))}
            <input
              type="color"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              aria-label="Custom color"
              className="ml-0.5 h-5 w-5 cursor-pointer rounded border border-slate-200 dark:border-slate-700 bg-transparent p-0"
            />
          </div>

          <div className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-800" />

          <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
            <span className="hidden sm:inline">Size</span>
            <input
              type="range"
              min={1}
              max={12}
              value={thickness}
              onChange={(e) => setThickness(Number(e.target.value))}
              className="w-12 sm:w-16 accent-indigo-600"
            />
            <span className="w-4 font-mono tabular-nums">{thickness}</span>
          </label>

          {activeTool !== 'select' && activeTool !== 'move' && activeTool !== 'eraser' && (
            <label className="flex items-center gap-1 text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
              <span className="hidden sm:inline">Opacity</span>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={opacity}
                onChange={(e) => setOpacity(Number(e.target.value))}
                className="w-12 sm:w-16 accent-indigo-600"
              />
              <span className="w-7 font-mono tabular-nums">{Math.round(opacity * 100)}%</span>
            </label>
          )}

          {activeTool === 'text' && (
            <select
              value={fontSize}
              onChange={(e) => setFontSize(Number(e.target.value))}
              aria-label="Default text size"
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-1.5 py-1 text-xs"
            >
              <option value={12}>12px</option>
              <option value={16}>16px</option>
              <option value={20}>20px</option>
              <option value={24}>24px</option>
            </select>
          )}

          <button
            type="button"
            onClick={() => setClearPageConfirm(true)}
            title="Clear annotations on current page"
            className="ml-auto inline-flex items-center gap-1 rounded-lg border border-red-200 dark:border-red-900/50 px-2 py-1 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Clear Page</span>
          </button>
        </div>
      </div>

      {/* Main */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {/* Left rail */}
        <nav aria-label="Reader quick rail" className="hidden sm:flex w-14 shrink-0 flex-col items-center justify-between bg-[#2A1F2B] dark:bg-[#141015] text-[#E6DCE7] border-r border-white/[0.08] py-3">
          <div className="flex flex-col items-center gap-2">
            <button type="button" onClick={() => switchLeftTab('thumbnails')} title="Pages" aria-label="Pages tab" className={`flex flex-col items-center gap-0.5 rounded-xl px-2 py-2 text-[10px] font-medium transition-colors ${sidebarOpen && sidebarTab === 'thumbnails' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-400 hover:bg-white/10 hover:text-white'}`}><Layers className="h-4 w-4" /><span>Pages</span></button>
            <button type="button" onClick={() => switchLeftTab('search')} title="Find in PDF" aria-label="Find tab" className={`flex flex-col items-center gap-0.5 rounded-xl px-2.5 py-2 text-[10px] font-medium transition-colors ${sidebarOpen && sidebarTab === 'search' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-400 hover:bg-white/10 hover:text-white'}`}><Search className="h-4 w-4" /><span>Find</span></button>
            <button type="button" onClick={() => switchLeftTab('bookmarks')} title="Bookmarks" aria-label="Bookmarks tab" className={`flex flex-col items-center gap-0.5 rounded-xl px-2 py-2 text-[10px] font-medium transition-colors ${sidebarOpen && sidebarTab === 'bookmarks' ? 'bg-indigo-600 text-white shadow-xs' : 'text-slate-400 hover:bg-white/10 hover:text-white'}`}><Bookmark className="h-4 w-4" /><span>Marks</span></button>
            <div className="my-1 h-px w-7 bg-white/10" />
            {[
              { tool: 'select', label: 'Select', icon: MousePointer2 },
              { tool: 'move', label: 'Move', icon: Move },
              { tool: 'pen', label: 'Draw', icon: Pen },
              { tool: 'highlighter', label: 'Mark', icon: Highlighter },
              { tool: 'stamp', label: 'Stamp', icon: Stamp },
              { tool: 'text', label: 'Text', icon: Type },
            ].map(({ tool, label, icon: Icon }) => (
              <button key={tool} type="button" onClick={() => handleSelectTool(tool as PdfTool)} title={label} aria-label={`Quick tool ${label}`} className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${activeTool === tool ? 'bg-white/15 text-white ring-1 ring-indigo-400/60' : 'text-slate-400 hover:bg-white/10 hover:text-white'}`}><Icon className="h-4 w-4" /></button>
            ))}
          </div>
          <button type="button" onClick={() => setInspectorOpen((p) => !p)} title={inspectorOpen ? 'Hide Inspector' : 'Show Inspector'} aria-label="Toggle annotations panel from rail" className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${inspectorOpen ? 'bg-white/15 text-indigo-300' : 'text-slate-400 hover:bg-white/10 hover:text-white'}`}>
            {inspectorOpen ? <PanelRightClose className="h-4 w-4" /> : <PanelRightOpen className="h-4 w-4" />}
          </button>
        </nav>

        {/* Left sidebar (overlay drawer on mobile, side rail on lg+) */}
        {sidebarOpen && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/40 backdrop-blur-xs lg:hidden"
              onClick={() => setSidebarOpen(false)}
            />
            <aside className="fixed inset-y-0 left-0 z-40 w-72 max-w-[84vw] lg:static lg:z-auto lg:w-64 lg:max-w-none shrink-0 border-r border-slate-200/80 dark:border-slate-800 bg-[#FDFAF3] dark:bg-slate-900 flex flex-col min-h-0 shadow-2xl lg:shadow-none">
            <div className="grid grid-cols-3 border-b border-slate-200 dark:border-slate-800 text-xs font-medium">
              <button type="button" onClick={() => setSidebarTab('thumbnails')} className={`flex items-center justify-center gap-1 py-2.5 border-b-2 transition-colors ${sidebarTab === 'thumbnails' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}><Layers className="h-3.5 w-3.5" /><span>Pages</span></button>
              <button type="button" onClick={() => setSidebarTab('search')} className={`flex items-center justify-center gap-1 py-2.5 border-b-2 transition-colors ${sidebarTab === 'search' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}><Search className="h-3.5 w-3.5" /><span>Find</span></button>
              <button type="button" onClick={() => setSidebarTab('bookmarks')} className={`flex items-center justify-center gap-1 py-2.5 border-b-2 transition-colors ${sidebarTab === 'bookmarks' ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400' : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}><Bookmark className="h-3.5 w-3.5" /><span>Marks</span></button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {sidebarTab === 'thumbnails' && (
                <div className="space-y-3">
                  {allPages.map((pageNum) => {
                    const count = annotations.filter((a) => a.pageNumber === pageNum).length;
                    return (
                      <button key={pageNum} type="button" onClick={() => scrollToPage(pageNum)} className={`w-full rounded-xl border p-2 text-left transition-colors ${currentPage === pageNum ? 'border-indigo-600 bg-indigo-50/50 dark:bg-indigo-950/30' : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'}`}>
                        <div className="aspect-[3/4] w-full overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
                          {thumbnails[pageNum] ? (
                            <img src={thumbnails[pageNum]} alt={`Page ${pageNum}`} className="h-full w-full object-contain" />
                          ) : (
                            <span className="text-xs font-mono text-slate-400">{pageNum}</span>
                          )}
                        </div>
                        <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                          <span>Page {pageNum}</span>
                          {count > 0 && <span>{count} notes</span>}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              {sidebarTab === 'search' && (
                <div className="space-y-3">
                  <div className="flex gap-1.5">
                    <input type="search" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void handleSearchPdf()} placeholder="Search in PDF..." className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs focus:border-indigo-600 focus:outline-none" />
                    <button type="button" onClick={() => void handleSearchPdf()} disabled={searching} className="rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700">Go</button>
                  </div>
                  {searching ? (
                    <p className="text-xs text-slate-500">Searching pages...</p>
                  ) : searchMatches.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">{searchQuery ? 'No matches found.' : 'Enter text to search across all PDF pages.'}</p>
                  ) : (
                    <ul className="space-y-2">
                      {searchMatches.map((m) => (
                        <li key={m.pageNumber}>
                          <button type="button" onClick={() => scrollToPage(m.pageNumber)} className="w-full rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 text-left hover:border-indigo-500">
                            <p className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 tabular-nums">Page {m.pageNumber}</p>
                            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 line-clamp-3">...{m.snippet}...</p>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {sidebarTab === 'bookmarks' && (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <input type="text" value={bookmarkTitle} onChange={(e) => setBookmarkTitle(e.target.value)} placeholder={`Bookmark page ${currentPage}...`} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs focus:border-indigo-600 focus:outline-none" />
                    <button type="button" onClick={handleAddBookmark} className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700"><Plus className="h-3.5 w-3.5" /><span>Add Bookmark (Page {currentPage})</span></button>
                  </div>
                  {bookmarks.length === 0 ? (
                    <p className="text-xs text-slate-500 dark:text-slate-400">No bookmarks saved for this document yet.</p>
                  ) : (
                    <ul className="space-y-1.5">
                      {bookmarks.map((bm) => (
                        <li key={bm.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-2.5 py-2">
                          <button type="button" onClick={() => scrollToPage(bm.pageNumber)} className="flex-1 text-left min-w-0">
                            <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">{bm.title}</p>
                            <p className="text-[11px] text-slate-500 tabular-nums">Page {bm.pageNumber}</p>
                          </button>
                          <button type="button" onClick={() => handleDeleteBookmark(bm.id)} aria-label="Delete bookmark" className="text-slate-400 hover:text-red-600 p-1"><Trash2 className="h-3.5 w-3.5" /></button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
            <div className="border-t border-slate-200 dark:border-slate-800 p-2.5 flex items-center justify-between gap-2">
              <button type="button" disabled={currentPage <= 1} onClick={() => scrollToPage(currentPage - 1)} aria-label="Previous page" className="rounded-xl border border-slate-200 dark:border-slate-700 p-1.5 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
              <div className="flex items-center gap-1 text-xs tabular-nums">
                <input type="number" min={1} max={numPages} value={currentPage} onChange={(e) => { const v = Number(e.target.value); if (v >= 1 && v <= numPages) scrollToPage(v); }} aria-label="Current page number" className="w-12 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-1.5 py-1 text-center font-mono text-xs" />
                <span className="text-slate-500">/ {numPages}</span>
              </div>
              <button type="button" disabled={currentPage >= numPages} onClick={() => scrollToPage(currentPage + 1)} aria-label="Next page" className="rounded-xl border border-slate-200 dark:border-slate-700 p-1.5 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
            </div>
            </aside>
          </>
        )}

        {/* Continuous scroll viewport + Floating Zoom Pill */}
        <div className="relative flex-1 flex flex-col min-w-0 min-h-0">
        <div
          ref={scrollContainerRef}
          onMouseUp={() => {
            const selected = window.getSelection()?.toString().trim();
            if (selected) {
              setAiSelectedText(selected.slice(0, 4000));
            }
          }}
          style={{ touchAction: 'pan-x pan-y' }}
          className="flex-1 overflow-auto bg-[#EDE1C7] dark:bg-[#171418] px-3 sm:px-8 py-5 sm:py-6"
        >
          {loading ? (
            <div className="flex justify-center">
              <div
                className="rounded-2xl bg-white dark:bg-slate-900 animate-pulse border border-slate-200 dark:border-slate-800"
                style={{ width: placeholderSize.width, height: placeholderSize.height }}
              />
            </div>
          ) : (
            <div className="mx-auto flex flex-col items-center min-w-fit pb-16" style={{ gap: Math.round(24 * zoom) }}>
              {allPages.map((pageNum) => {
                const isCurrent = pageNum === currentPage;
                return (
                  <div
                    key={pageNum}
                    ref={(el) => {
                      pageWrapRefs.current[pageNum - 1] = el;
                    }}
                    className="relative shrink-0"
                    style={{
                      width: placeholderSize.width,
                      height: placeholderSize.height,
                    }}
                  >
                    <div
                      className={`relative bg-white shadow-xl rounded-md border overflow-hidden ${
                        isCurrent
                          ? 'border-indigo-400 dark:border-indigo-700 ring-2 ring-indigo-200/40 dark:ring-indigo-900/40'
                          : 'border-slate-300/90 dark:border-slate-800'
                      }`}
                      style={{
                        width: basePageSize.width,
                        height: basePageSize.height,
                        transform: zoom === 1 ? undefined : `scale(${zoom})`,
                        transformOrigin: 'top left',
                        willChange: 'transform',
                      }}
                    >
                      <div className="absolute top-2 right-2 z-10 rounded-md bg-slate-900/70 text-white text-[10px] font-mono px-1.5 py-0.5 pointer-events-none select-none">
                        {pageNum} / {numPages}
                      </div>
                      <canvas
                        ref={(el) => {
                          canvasRefs.current[pageNum - 1] = el;
                        }}
                        className="block rounded-md"
                      />
                      <div
                        ref={(el) => {
                          textLayerRefs.current[pageNum - 1] = el;
                        }}
                        className="textLayer rounded-md"
                        style={{
                          pointerEvents: activeTool === 'select' ? 'auto' : 'none',
                        }}
                      />
                      <div
                        className="absolute inset-0 z-10"
                        style={{
                          pointerEvents: isCurrent && activeTool !== 'select' ? 'auto' : 'none',
                        }}
                      >
                        <PdfAnnotationLayer
                          pageNumber={pageNum}
                          width={basePageSize.width}
                          height={basePageSize.height}
                          activeTool={isCurrent ? activeTool : 'select'}
                          color={color}
                          thickness={thickness}
                          opacity={opacity}
                          fontSize={fontSize}
                          annotations={annotations}
                          onAddAnnotation={handleAddAnnotation}
                          onUpdateAnnotation={handleUpdateAnnotation}
                          onDeleteAnnotation={handleDeleteAnnotation}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

          {/* Floating Zoom Control Pill (matches Note Editor) */}
          <div className="absolute bottom-3 right-3 sm:bottom-4 sm:right-5 z-30 flex items-center gap-0.5 sm:gap-1 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-[#FDFAF3]/95 dark:bg-slate-900/95 backdrop-blur-md px-1.5 sm:px-2 py-1 sm:py-1.5 shadow-lg">
            <button
              type="button"
              onClick={() => updateZoom((prev) => prev - ZOOM_STEP)}
              disabled={zoom <= 0.5}
              title="Zoom out (Ctrl + -)"
              aria-label="Zoom out"
              className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.02}
              value={zoom}
              onChange={(e) => updateZoom(Number(e.target.value))}
              aria-label="PDF zoom level"
              className="hidden sm:block w-20 accent-indigo-600 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => updateZoom(1)}
              title="Reset zoom to 100% (Ctrl + 0)"
              className="min-w-[46px] rounded-lg px-1.5 py-1 text-center text-xs font-mono tabular-nums font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => updateZoom((prev) => prev + ZOOM_STEP)}
              disabled={zoom >= 2}
              title="Zoom in (Ctrl + +)"
              aria-label="Zoom in"
              className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <div className="mx-0.5 h-4 w-px bg-slate-200 dark:bg-slate-800" />
            <button
              type="button"
              onClick={() => void handleFitToPage()}
              title="Fit whole page in view"
              aria-label="Fit whole page in view"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Maximize2 className="h-3 w-3" />
              <span className="hidden sm:inline">Fit</span>
            </button>
          </div>
        </div>

        {/* Inspector (overlay sheet on mobile, side rail on lg+) */}
        {inspectorOpen && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/40 backdrop-blur-xs lg:hidden"
              onClick={() => setInspectorOpen(false)}
            />
            <aside className="fixed inset-y-0 right-0 z-40 w-80 max-w-[88vw] lg:static lg:z-auto lg:w-72 lg:max-w-none shrink-0 border-l border-slate-200/80 dark:border-slate-800 bg-[#FDFAF3] dark:bg-slate-900 flex flex-col min-h-0 shadow-2xl lg:shadow-none">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-3.5 py-2.5">
              <span className="font-display text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300 tabular-nums">Annotations ({inspectorAnnotations.length})</span>
              <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5 text-[11px]">
                <button type="button" onClick={() => setInspectorScope('page')} className={`rounded-md px-2 py-0.5 font-medium transition-colors ${inspectorScope === 'page' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-xs' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}>Pg {currentPage}</button>
                <button type="button" onClick={() => setInspectorScope('all')} className={`rounded-md px-2 py-0.5 font-medium transition-colors ${inspectorScope === 'all' ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-xs' : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'}`}>All</button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {inspectorAnnotations.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-4 text-center">
                  <p className="text-xs font-medium text-slate-600 dark:text-slate-300">No annotations yet</p>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">Select Pen, Highlighter, Stamp, or Shapes to mark up this PDF.</p>
                </div>
              ) : (
                <ul className="space-y-2">
                  {inspectorAnnotations.map((ann) => (
                    <li key={ann.id} className={`group flex items-start justify-between gap-2 rounded-xl border px-3 py-2.5 transition-colors ${ann.pageNumber === currentPage ? 'border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/40 dark:bg-indigo-950/20' : 'border-slate-200/80 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/30'}`}>
                      <button type="button" onClick={() => scrollToPage(ann.pageNumber)} className="flex-1 min-w-0 text-left">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                            <span className="h-2.5 w-2.5 rounded-full shrink-0 border border-black/10" style={{ backgroundColor: ann.color }} />
                            <span className="truncate">{annotationTypeLabel(ann.annotationType)}</span>
                          </span>
                          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">Pg {ann.pageNumber}</span>
                        </div>
                        {ann.textContent && (
                          <p className="mt-1.5 text-[11px] text-slate-600 dark:text-slate-300 truncate pl-4">{ann.textContent}</p>
                        )}
                      </button>
                      <button type="button" onClick={() => handleDeleteAnnotation(ann.id)} aria-label="Delete annotation" className="rounded-lg p-1 text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 opacity-80 group-hover:opacity-100 shrink-0"><Trash2 className="h-3.5 w-3.5" /></button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            </aside>
          </>
        )}

        {/* AI Drawer — full-height sheet on mobile, side rail on md+ */}
        {aiDrawerOpen && id && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/40 backdrop-blur-xs md:hidden"
              onClick={() => setAiDrawerOpen(false)}
            />
            <aside className="fixed inset-0 z-40 md:static md:z-auto md:w-[430px] shrink-0 border-l border-slate-200/80 dark:border-slate-800 bg-[#FDFAF3] dark:bg-slate-900 flex flex-col min-h-0 shadow-2xl md:shadow-none">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800 px-3.5 py-2.5 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Bot className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="font-display text-xs font-semibold text-slate-900 dark:text-white truncate">
                  PDF AI Assistant · Pg {currentPage}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setAiDrawerOpen(false)}
                aria-label="Close AI Assistant"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Single top action bar — no duplicate buttons */}
            <div className="flex flex-wrap gap-1.5 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2 shrink-0">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void triggerAiPrompt('ask')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 whitespace-nowrap"
              >
                <Bot className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                <span>Ask AI</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void triggerAiPrompt('explain')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 whitespace-nowrap"
              >
                <FileText className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                <span>Explain Selected Text</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void triggerAiPrompt('summarize')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 whitespace-nowrap"
              >
                <FileText className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                <span>Summarize Page</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void handleOpenGenerateNotesPreview()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 whitespace-nowrap"
              >
                <NotebookPen className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                <span>Generate Notes</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => void triggerAiPrompt('questions')}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 whitespace-nowrap"
              >
                <HelpCircle className="h-3 w-3 text-indigo-600 dark:text-indigo-400" />
                <span>Generate Questions</span>
              </button>
            </div>

            {/* Center chat + bottom input rendered by AIAssistant with duplicate UI hidden */}
            <div className="flex-1 min-h-0">
              <AIAssistant
                embedded
                hideInternalHeader
                hideScopeBar
                hideQuickActions
                hideStarterPrompts
                defaultContextMode="current_pdf"
                activePdfId={id}
                activePdfTitle={pdfMeta?.title}
                currentPage={currentPage}
                selectedText={aiSelectedText}
                onClearSelectedText={() => setAiSelectedText('')}
                externalPrompt={externalPrompt}
                starterPrompts={[]}
                onJumpToPage={(pageNum) => {
                  if (pageNum >= 1 && pageNum <= numPages) scrollToPage(pageNum);
                }}
                onPdfMutated={(updated) => setPdfMeta(updated)}
              />
            </div>
            </aside>
          </>
        )}
      </div>

      {notePreviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 px-5 py-3.5">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Preview &amp; Edit Generated Study Notes
              </h2>
              <button
                type="button"
                onClick={() => setNotePreviewOpen(false)}
                aria-label="Close preview"
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              {generatingNotePreview ? (
                <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                  <span>Generating structured notes from Page {currentPage}...</span>
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Note Title
                    </label>
                    <input
                      type="text"
                      value={generatedNoteTitle}
                      onChange={(e) => setGeneratedNoteTitle(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-medium focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                      Markdown Content (editable before saving)
                    </label>
                    <textarea
                      rows={12}
                      value={generatedNoteMarkdown}
                      onChange={(e) => setGeneratedNoteMarkdown(e.target.value)}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs font-mono leading-relaxed focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                </>
              )}
            </div>
            <div className="flex items-center justify-end gap-2 border-t border-slate-200 dark:border-slate-800 px-5 py-3">
              <button
                type="button"
                onClick={() => setNotePreviewOpen(false)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  generatingNotePreview ||
                  savingGeneratedNote ||
                  !generatedNoteMarkdown.trim()
                }
                onClick={handleSaveGeneratedNote}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                <NotebookPen className="h-3.5 w-3.5" />
                <span>{savingGeneratedNote ? 'Saving...' : 'Save to My Notes'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={clearPageConfirm}
        title={`Clear annotations on Page ${currentPage}?`}
        description="This removes all pen strokes, highlights, shapes, and text annotations from the current page. You can still Undo immediately after."
        confirmLabel="Clear Page"
        destructive
        onConfirm={handleClearCurrentPage}
        onCancel={() => setClearPageConfirm(false)}
      />
    </div>
  );
}