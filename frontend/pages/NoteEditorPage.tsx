import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type KeyboardEvent,
} from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { usePinchZoom } from '../hooks/usePinchZoom';
import {
  ArrowLeft,
  Save,
  Undo2,
  Redo2,
  Bold,
  Italic,
  Underline,
  Heading1,
  Heading2,
  List,
  ListOrdered,
  CheckSquare,
  ImagePlus,
  Pen,
  Highlighter,
  Eraser,
  Keyboard,
  Layers,
  Plus,
  Trash2,
  Star,
  Copy,
  FileText,
  Palette,
  Square,
  Circle,
  ArrowUpRight,
  Minus,
  StickyNote,
  MousePointer2,
  Wallpaper,
  X,
  Bot,
  CheckCircle2,
  Loader2,
  GraduationCap,
  MessageSquare,
  NotebookPen,
  RefreshCw,
  Wand2,
  ZoomIn,
  ZoomOut,
  Maximize2,
} from 'lucide-react';
import { noteApi } from '../services/api';
import { aiApi } from '../services/aiApi';
import { useToast } from '../context/ToastContext';
import { getErrorMessage } from '../utils/format';
import { NoteHandwritingLayer, type NoteDrawTool } from '../components/NoteHandwritingLayer';
import { NOTE_BACKGROUND_PRESETS, isDarkHex } from '../components/NoteCoverBanner';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { AIAssistant } from '../components/ai/AIAssistant';
import { splitHtmlByHeight } from '../utils/pageBreak';
import type { NoteDocument, NotePage, NoteShape, NoteStroke, QuizDocument } from '../types';

/* ================================================================== */
/* FIXED PAGE GEOMETRY                                                */
/* ================================================================== */

const PAPER_WIDTH = 768;
const PAPER_HEIGHT = 1000;
const PAPER_PADDING_DESKTOP = 96;
const PAPER_PADDING_MOBILE = 64;
const PAGE_INNER_HEIGHT = PAPER_HEIGHT - PAPER_PADDING_DESKTOP;
const PAGE_INNER_HEIGHT_MOBILE = PAPER_HEIGHT - PAPER_PADDING_MOBILE;
const PAGE_GAP = 24;
const LINE_SLACK_PX = 36; // safety margin when deciding "will Enter overflow?"

const ALLOWED_TAGS = new Set([
  'P', 'BR', 'B', 'STRONG', 'I', 'EM', 'U', 'H1', 'H2', 'H3',
  'UL', 'OL', 'LI', 'DIV', 'SPAN', 'IMG', 'INPUT', 'A',
  'BLOCKQUOTE', 'CODE', 'PRE',
]);

function sanitizeRichHtml(raw: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(raw || '', 'text/html');

  const cleanNode = (node: Node): void => {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const el = child as HTMLElement;

      if (el.tagName === 'FONT') {
        const parent = el.parentNode;
        if (parent) {
          while (el.firstChild) parent.insertBefore(el.firstChild, el);
          parent.removeChild(el);
        }
        continue;
      }

      if (!ALLOWED_TAGS.has(el.tagName)) {
        const parent = el.parentNode;
        if (parent) {
          while (el.firstChild) parent.insertBefore(el.firstChild, el);
          parent.removeChild(el);
        }
        continue;
      }

      const attrs = Array.from(el.attributes);
      for (const attr of attrs) {
        const name = attr.name.toLowerCase();

        if (el.tagName === 'IMG' && name === 'src') {
          if (
            !attr.value.startsWith('/api/notes/images/') &&
            !attr.value.startsWith('https://res.cloudinary.com/')
          ) {
            el.removeAttribute('src');
          }
          continue;
        }
        if (el.tagName === 'IMG' && name === 'alt') continue;

        if (el.tagName === 'A' && name === 'href') continue;
        if (el.tagName === 'A' && (name === 'target' || name === 'rel')) {
          el.removeAttribute(attr.name);
          continue;
        }

        if (el.tagName === 'INPUT' && name === 'type') {
          if (attr.value !== 'checkbox') el.setAttribute('type', 'checkbox');
          continue;
        }
        if (el.tagName === 'INPUT' && name === 'checked') continue;

        if (name === 'style') {
          const textColor = el.style.color;
          el.removeAttribute('style');
          if (textColor) el.setAttribute('style', `color: ${textColor}`);
          continue;
        }

        el.removeAttribute(attr.name);
      }

      if (
        (el.tagName === 'SPAN' || el.tagName === 'DIV') &&
        !el.textContent?.trim() &&
        !el.querySelector('img')
      ) {
        el.remove();
        continue;
      }

      if (el.tagName === 'IMG') {
        el.className =
          'max-w-full rounded-lg my-3 border border-slate-200 dark:border-slate-700';
      }
      if (el.tagName === 'INPUT') {
        el.setAttribute('type', 'checkbox');
        el.className = 'mr-2 h-4 w-4 accent-indigo-600 align-middle cursor-pointer';
      }
      if (el.tagName === 'A') {
        el.setAttribute('target', '_blank');
        el.setAttribute('rel', 'noopener noreferrer');
        el.className = 'text-indigo-600 dark:text-indigo-400 underline';
      }

      cleanNode(el);
    }
  };

  cleanNode(doc.body);
  return doc.body.innerHTML;
}

function markdownPreviewToSafeHtml(md: string): string {
  const lines = String(md || '').replace(/\r\n/g, '\n').split('\n');
  const parts: string[] = [];
  let inUl = false;
  let inOl = false;

  const closeLists = () => {
    if (inUl) { parts.push('</ul>'); inUl = false; }
    if (inOl) { parts.push('</ol>'); inOl = false; }
  };

  const inline = (text: string) =>
    text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/`([^`]+)`/g, '<strong>$1</strong>');

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) { closeLists(); continue; }
    if (line.startsWith('### ')) { closeLists(); parts.push(`<h3>${inline(line.slice(4))}</h3>`); }
    else if (line.startsWith('## ')) { closeLists(); parts.push(`<h2>${inline(line.slice(3))}</h2>`); }
    else if (line.startsWith('# ')) { closeLists(); parts.push(`<h1>${inline(line.slice(2))}</h1>`); }
    else if (/^[-*]\s+/.test(line)) {
      if (!inUl) { closeLists(); parts.push('<ul>'); inUl = true; }
      parts.push(`<li>${inline(line.slice(2))}</li>`);
    } else if (/^\d+\.\s+/.test(line)) {
      if (!inOl) { closeLists(); parts.push('<ol>'); inOl = true; }
      parts.push(`<li>${inline(line.replace(/^\d+\.\s+/, ''))}</li>`);
    } else {
      closeLists();
      parts.push(`<p>${inline(line)}</p>`);
    }
  }
  closeLists();
  return sanitizeRichHtml(parts.join(''));
}

function isLightHexColor(hex: string): boolean {
  const clean = (hex || '').replace('#', '');
  if (clean.length !== 6 && clean.length !== 3) return false;
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.72;
}

/**
 * Renders handwritten pen strokes (skipping faint highlighter strokes only if needed)
 * onto a crisp white offscreen canvas cropped to the ink bounds so Gemini Vision
 * can accurately transcribe and improve drawn handwriting.
 */
function renderHandwritingToDataUrl(
  strokes: NoteStroke[],
  shapes: NoteShape[] = []
): string | null {
  const activeStrokes = (strokes || []).filter(
    (s) => Array.isArray(s.points) && s.points.length >= 2
  );
  const stickyShapes = (shapes || []).filter(
    (sh) => sh.kind === 'sticky' && sh.text && sh.text.trim()
  );

  if (activeStrokes.length === 0 && stickyShapes.length === 0) {
    return null;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const s of activeStrokes) {
    const pad = Math.max(8, (s.thickness || 3) * 1.5);
    for (let i = 0; i < s.points.length; i += 2) {
      const x = s.points[i];
      const y = s.points[i + 1];
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      if (x - pad < minX) minX = x - pad;
      if (y - pad < minY) minY = y - pad;
      if (x + pad > maxX) maxX = x + pad;
      if (y + pad > maxY) maxY = y + pad;
    }
  }

  for (const sh of stickyShapes) {
    const w = Math.max(120, Math.min(260, (sh.text || '').length * 8.5 + 24));
    const h = 44;
    if (sh.x < minX) minX = sh.x;
    if (sh.y < minY) minY = sh.y;
    if (sh.x + w > maxX) maxX = sh.x + w;
    if (sh.y + h > maxY) maxY = sh.y + h;
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;

  const padding = 28;
  const contentW = Math.max(120, maxX - minX + padding * 2);
  const contentH = Math.max(80, maxY - minY + padding * 2);
  const maxDim = 1280;
  const scale = Math.min(1.5, maxDim / Math.max(contentW, contentH));

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(contentW * scale));
  canvas.height = Math.max(1, Math.round(contentH * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  ctx.translate(-minX + padding, -minY + padding);

  // Draw highlighters underneath pen ink
  const ordered = [
    ...activeStrokes.filter((s) => s.tool === 'highlighter'),
    ...activeStrokes.filter((s) => s.tool !== 'highlighter'),
  ];

  for (const s of ordered) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(s.points[0], s.points[1]);
    for (let i = 2; i < s.points.length; i += 2) {
      ctx.lineTo(s.points[i], s.points[i + 1]);
    }
    const isHighlighter = s.tool === 'highlighter';
    const rawColor = s.color || '#0f172a';
    ctx.strokeStyle =
      !isHighlighter && isLightHexColor(rawColor) ? '#0f172a' : rawColor;
    ctx.lineWidth = Math.max(isHighlighter ? 10 : 2, s.thickness || 3);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = isHighlighter ? 0.35 : 1;
    ctx.stroke();
    ctx.restore();
  }

  for (const sh of stickyShapes) {
    ctx.save();
    ctx.fillStyle = '#0f172a';
    ctx.font = '600 16px sans-serif';
    ctx.fillText(sh.text || '', sh.x + 8, sh.y + 24);
    ctx.restore();
  }

  return canvas.toDataURL('image/png');
}

const PEN_SWATCHES = ['#221d23', '#774D78', '#AF8EB1', '#4F726C', '#b91c1c', '#b45309'];
const HIGHLIGHT_SWATCHES = ['#fef08a', '#bbf7d0', '#bfdbfe', '#fbcfe8'];
const FILL_SWATCHES = [
  { value: 'transparent', label: 'No Fill' },
  { value: '#e0e7ff', label: 'Indigo Tint' },
  { value: '#dcfce7', label: 'Mint Tint' },
  { value: '#fef9c3', label: 'Lemon Tint' },
  { value: '#fce7f3', label: 'Rose Tint' },
  { value: '#ede9fe', label: 'Lavender Tint' },
];

function createBlankPage(overrides: Partial<NotePage> = {}): NotePage {
  return {
    id: `page_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    title: 'Page',
    htmlContent: '',
    strokes: [],
    shapes: [],
    images: [],
    backgroundColor: '#ffffff',
    backgroundImage: '',
    backgroundOpacity: 0.35,
    paperPattern: 'grid',
    ...overrides,
  };
}

/**
 * Always renumber auto-titled pages to "Page 1", "Page 2", ...
 * Treats "", "Page", "Page 3", "page 10" as auto-generated titles.
 */
function renumberPages(pages: NotePage[]): NotePage[] {
  return pages.map((page, idx) => {
    const expectedTitle = `Page ${idx + 1}`;
    const currentTitle = (page.title || '').trim();
    const isAutoTitle =
      currentTitle.length === 0 || /^page(\s+\d+)?$/i.test(currentTitle);

    if (!isAutoTitle) return page;
    if (page.title !== expectedTitle) return { ...page, title: expectedTitle };
    return page;
  });
}

function pageHasContent(page: NotePage): boolean {
  if ((page.strokes || []).length > 0) return true;
  if ((page.shapes || []).length > 0) return true;
  if ((page.images || []).length > 0) return true;

  const html = page.htmlContent || '';
  if (!html.trim()) return false;

  const div = document.createElement('div');
  div.innerHTML = html;

  const text = (div.textContent || '').replace(/[\u200B\u00A0\uFEFF\s]/g, '');
  if (text.length > 0) return true;
  if (div.querySelector('img, input, ul, ol')) return true;
  return false;
}

/* ------------------------------------------------------------------ */
/* Caret helpers                                                      */
/* ------------------------------------------------------------------ */

function isCaretAtStart(el: HTMLElement): boolean {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;
  const range = sel.getRangeAt(0);
  if (!range.collapsed) return false;
  if (!el.contains(range.startContainer)) return false;

  const test = document.createRange();
  test.selectNodeContents(el);
  try {
    test.setEnd(range.startContainer, range.startOffset);
  } catch {
    return false;
  }

  const before = test.toString();
  if (before.replace(/[\u200B\u00A0\uFEFF\s]/g, '').length > 0) return false;
  const frag = test.cloneContents();
  if (frag.querySelector('img, input')) return false;
  return true;
}

function isCaretAtEnd(el: HTMLElement): boolean {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return false;
  const range = sel.getRangeAt(0);
  if (!range.collapsed) return false;
  if (!el.contains(range.startContainer)) return false;

  const test = document.createRange();
  test.selectNodeContents(el);
  try {
    test.setStart(range.endContainer, range.endOffset);
  } catch {
    return false;
  }

  const after = test.toString();
  if (after.replace(/[\u200B\u00A0\uFEFF\s]/g, '').length > 0) return false;
  const frag = test.cloneContents();
  if (frag.querySelector('img, input')) return false;
  return true;
}

function placeCaretAtCharOffset(el: HTMLElement, targetOffset: number) {
  el.focus();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
  let remaining = Math.max(0, targetOffset);
  let node: Node | null = walker.nextNode();

  while (node) {
    const len = (node.textContent || '').length;
    if (remaining <= len) {
      const range = document.createRange();
      range.setStart(node, remaining);
      range.collapse(true);
      const sel = window.getSelection();
      if (sel) { sel.removeAllRanges(); sel.addRange(range); }
      return;
    }
    remaining -= len;
    node = walker.nextNode();
  }

  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  if (sel) { sel.removeAllRanges(); sel.addRange(range); }
}

function placeCaretAtStart(el: HTMLElement) {
  el.focus();
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(true);
  const sel = window.getSelection();
  if (sel) { sel.removeAllRanges(); sel.addRange(range); }
}

function trimEmptyEdges(html: string): string {
  const div = document.createElement('div');
  div.innerHTML = html;

  const isEmptyBlock = (node: Element) => {
    if (!/^(P|DIV|BLOCKQUOTE)$/.test(node.tagName)) return false;
    const txt = (node.textContent || '').replace(/[\u200B\u00A0\uFEFF\s]/g, '');
    if (txt !== '') return false;
    if (node.querySelector('img, input, ul, ol')) return false;
    return true;
  };

  let guard = 0;
  while (div.firstElementChild && isEmptyBlock(div.firstElementChild) && guard < 50) {
    div.removeChild(div.firstElementChild);
    guard++;
  }
  guard = 0;
  while (div.lastElementChild && isEmptyBlock(div.lastElementChild) && guard < 50) {
    div.removeChild(div.lastElementChild);
    guard++;
  }
  return div.innerHTML;
}

interface SavedSelection {
  startPath: number[];
  startOffset: number;
  endPath: number[];
  endOffset: number;
  collapsed: boolean;
}

function getNodePath(root: HTMLElement, target: Node): number[] | null {
  if (!root.contains(target)) return null;
  const path: number[] = [];
  let node: Node | null = target;

  while (node && node !== root) {
    const parent: Node | null = node.parentNode;
    if (!parent) return null;
    const idx = Array.from(parent.childNodes).indexOf(node as ChildNode);
    if (idx === -1) return null;
    path.unshift(idx);
    node = parent;
  }

  return path;
}

function resolveNodePath(root: HTMLElement, path: number[]): Node | null {
  let node: Node = root;
  for (const idx of path) {
    const child = node.childNodes[idx];
    if (!child) return null;
    node = child;
  }
  return node;
}

function clampOffset(node: Node, offset: number): number {
  if (node.nodeType === Node.TEXT_NODE) {
    return Math.min(Math.max(0, offset), (node.textContent || '').length);
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    return Math.min(Math.max(0, offset), node.childNodes.length);
  }
  return 0;
}

function saveSelection(root: HTMLElement): SavedSelection | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return null;
  const range = sel.getRangeAt(0);
  const startPath = getNodePath(root, range.startContainer);
  const endPath = getNodePath(root, range.endContainer);
  if (!startPath || !endPath) return null;

  return {
    startPath,
    startOffset: range.startOffset,
    endPath,
    endOffset: range.endOffset,
    collapsed: range.collapsed,
  };
}

function restoreSelection(
  root: HTMLElement,
  saved: SavedSelection | null
): boolean {
  if (!saved) return false;

  const startNode = resolveNodePath(root, saved.startPath);
  const endNode = resolveNodePath(root, saved.endPath);
  if (!startNode || !endNode) return false;

  const range = document.createRange();
  try {
    range.setStart(startNode, clampOffset(startNode, saved.startOffset));
    if (saved.collapsed) {
      range.collapse(true);
    } else {
      range.setEnd(endNode, clampOffset(endNode, saved.endOffset));
    }
    const sel = window.getSelection();
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(range);
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

/* ================================================================== */
/* Component                                                          */
/* ================================================================== */

export function NoteEditorPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [note, setNote] = useState<NoteDocument | null>(null);
  const [title, setTitle] = useState('Untitled Note');
  const [mode, setMode] = useState<'typing' | 'handwriting' | 'mixed'>('mixed');
  const [pages, setPages] = useState<NotePage[]>([]);
  const [activePageIndex, setActivePageIndex] = useState(0);
  const [focusedPageIndex, setFocusedPageIndex] = useState(0);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  const [pastPages, setPastPages] = useState<NotePage[][]>([]);
  const [futurePages, setFuturePages] = useState<NotePage[][]>([]);

  const [drawActiveInMixed, setDrawActiveInMixed] = useState(false);
  const [drawTool, setDrawTool] = useState<NoteDrawTool>('pen');
  const [strokeColor, setStrokeColor] = useState('#774D78');
  const [shapeFillColor, setShapeFillColor] = useState('transparent');
  const [strokeSize, setStrokeSize] = useState(3);
  const [textColor, setTextColor] = useState('#0f172a');
  const [highlightColor, setHighlightColor] = useState('#fef08a');

  const [pagesOpen, setPagesOpen] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [bgPanelOpen, setBgPanelOpen] = useState(false);
  const [aiPanelOpen, setAiPanelOpen] = useState(false);
  const [aiDrawerTab, setAiDrawerTab] = useState<'chat' | 'studio'>('chat');
  const [noteAiSelectedText, setNoteAiSelectedText] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState('');
  const [aiModeTitle, setAiModeTitle] = useState('');
  const [aiDraftTitle, setAiDraftTitle] = useState('');
  const [aiDraftMarkdown, setAiDraftMarkdown] = useState('');
  const [aiQuiz, setAiQuiz] = useState<QuizDocument | null>(null);
  const [aiQuizAnswers, setAiQuizAnswers] = useState<Record<string, string>>({});
  const [evaluatingNoteQuiz, setEvaluatingNoteQuiz] = useState(false);
  const [uploadingBgImage, setUploadingBgImage] = useState(false);

  const imageInputRef = useRef<HTMLInputElement>(null);
  const bgImageInputRef = useRef<HTMLInputElement>(null);
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  const pageRefs = useRef<Array<HTMLDivElement | null>>([]);
  const editorRefs = useRef<Array<HTMLDivElement | null>>([]);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const lastAppliedHtmlRef = useRef<Map<string, string>>(new Map());
  const lastNoteSelectionRef = useRef<string>('');
  const forceHydrateRef = useRef(false);

  // Auto-flow guards
  const flowingRef = useRef(false);
  const mergeInProgressRef = useRef(false);
  const pendingFlowRef = useRef(false);
  const lastFlowToastRef = useRef(0);

  // ------------------------------------------------------------------
  // Load note
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!id) return;
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        const fetched = await noteApi.get(id!, true);
        if (cancelled) return;
        setNote(fetched);
        setTitle(fetched.title);
        setMode(fetched.mode || 'mixed');

        const loadedPages =
          fetched.pages.length > 0
            ? fetched.pages
            : [createBlankPage({ id: 'p1', title: 'Page 1' })];

        lastAppliedHtmlRef.current.clear();
        lastNoteSelectionRef.current = '';
        setNoteAiSelectedText('');
        setPages(renumberPages(loadedPages));
        setActivePageIndex(0);
        setFocusedPageIndex(0);
        pendingFlowRef.current = false;
        mergeInProgressRef.current = false;
      } catch (err) {
        if (!cancelled) showToast(getErrorMessage(err, 'Failed to open note.'), 'error');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [id, showToast]);

  // ------------------------------------------------------------------
  // Hydrate editor DOMs — only overwrite when htmlContent actually
  // changed from outside (load, undo/redo, AI apply, auto-flow), never
  // on focus switches so mouse text selection is never destroyed.
  // ------------------------------------------------------------------
  useEffect(() => {
    if (loading) return;
    const livePageIds = new Set(pages.map((p) => p.id));
    for (const key of Array.from(lastAppliedHtmlRef.current.keys())) {
      if (!livePageIds.has(key)) lastAppliedHtmlRef.current.delete(key);
    }

    pages.forEach((page, idx) => {
      const el = editorRefs.current[idx];
      if (!el) return;

      const sanitized = sanitizeRichHtml(page.htmlContent || '');
      const prevApplied = lastAppliedHtmlRef.current.get(page.id);

      if (!forceHydrateRef.current) {
        if (prevApplied === sanitized) return;
        if (idx === focusedPageIndex && document.activeElement === el) {
          lastAppliedHtmlRef.current.set(page.id, sanitized);
          return;
        }
      }

      if (el.innerHTML !== sanitized) {
        el.innerHTML = sanitized;
      }
      lastAppliedHtmlRef.current.set(page.id, sanitized);
    });
    forceHydrateRef.current = false;
  }, [pages, loading, focusedPageIndex]);

  const ZOOM_STEP = 0.056; // 25% softer than 0.075 (~5.6% per step)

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

  const handleFitZoom = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const styles = window.getComputedStyle(container);
    const padX = (parseFloat(styles.paddingLeft) || 0) + (parseFloat(styles.paddingRight) || 0);
    const padY = (parseFloat(styles.paddingTop) || 0) + (parseFloat(styles.paddingBottom) || 0);
    const toolbarOffset = mode !== 'typing' ? 56 : 0;
    const availableW = Math.max(200, container.clientWidth - padX - 16);
    const availableH = Math.max(200, container.clientHeight - padY - toolbarOffset - 16);
    const fitScale = Math.min(availableW / PAPER_WIDTH, availableH / PAPER_HEIGHT);
    updateZoom(fitScale);
    window.requestAnimationFrame(() => {
      pageRefs.current[focusedPageIndex]?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
        inline: 'center',
      });
    });
  }, [focusedPageIndex, mode, updateZoom]);

  // Ctrl + Mouse Wheel & Ctrl + (+/- / 0) zoom inside the Note Editor
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
      updateZoom((prev) => prev + delta);
    };

    const onKeyDown = (e: globalThis.KeyboardEvent) => {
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

  const activePage = pages[focusedPageIndex] || pages[0] || createBlankPage();

  const commitPages = useCallback((nextPages: NotePage[]) => {
    setPages((prev) => {
      setPastPages((past) => [...past.slice(-29), prev]);
      setFuturePages([]);
      return nextPages;
    });
    setDirty(true);
  }, []);

  const updateActivePageMeta = useCallback(
    (patch: Partial<NotePage>) => {
      const next = pages.map((p, idx) =>
        idx === focusedPageIndex ? { ...p, ...patch } : p
      );
      commitPages(next);
    },
    [pages, focusedPageIndex, commitPages]
  );

  const applyBackgroundToAllPages = () => {
    const next = pages.map((p) => ({
      ...p,
      backgroundColor: activePage.backgroundColor || '#ffffff',
      backgroundImage: activePage.backgroundImage || '',
      backgroundOpacity: activePage.backgroundOpacity ?? 0.35,
      paperPattern: activePage.paperPattern || 'grid',
    }));
    commitPages(next);
    showToast('Background applied to all pages in this note.', 'success');
  };

  // ------------------------------------------------------------------
  // Autosave
  // ------------------------------------------------------------------
  useEffect(() => {
    if (!dirty || !id || loading) return;
    const timer = window.setTimeout(async () => {
      setSaving(true);
      try {
        const updated = await noteApi.update(id, {
          title: title.trim() || 'Untitled Note',
          mode,
          pages,
        });
        setNote(updated);
        setDirty(false);
      } catch {
        // silent
      } finally {
        setSaving(false);
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [dirty, id, title, mode, pages, loading]);

  const handleManualSave = async () => {
    if (!id) return;
    setSaving(true);
    try {
      const updated = await noteApi.update(id, {
        title: title.trim() || 'Untitled Note',
        mode,
        pages,
      });
      setNote(updated);
      setDirty(false);
      showToast('Note saved.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save note.'), 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUndo = () => {
    if (pastPages.length === 0) return;
    const prev = pastPages[pastPages.length - 1];
    forceHydrateRef.current = true;
    setPastPages((p) => p.slice(0, -1));
    setFuturePages((f) => [pages, ...f]);
    setPages(prev);
    setDirty(true);
    pendingFlowRef.current = false;
  };

  const handleRedo = () => {
    if (futurePages.length === 0) return;
    const next = futurePages[0];
    forceHydrateRef.current = true;
    setFuturePages((f) => f.slice(1));
    setPastPages((p) => [...p, pages]);
    setPages(next);
    setDirty(true);
    pendingFlowRef.current = false;
  };

  // ------------------------------------------------------------------
  // Rich-text input — preserves caret, skips no-op updates
  // ------------------------------------------------------------------
  const handleRichTextInput = useCallback((pageIdx: number) => {
    const el = editorRefs.current[pageIdx];
    if (!el) return;

    const html = sanitizeRichHtml(el.innerHTML);
    const prevPage = pages[pageIdx];
    if (prevPage && prevPage.htmlContent === html) return;

    if (prevPage) {
      lastAppliedHtmlRef.current.set(prevPage.id, html);
    }

    const savedSel = saveSelection(el);

    setPages((prev) => {
      const nextPages = prev.map((p, idx) =>
        idx === pageIdx ? { ...p, htmlContent: html } : p
      );
      setPastPages((past) => [...past.slice(-29), prev]);
      setFuturePages([]);
      return nextPages;
    });
    setDirty(true);
    setActivePageIndex(pageIdx);
    setFocusedPageIndex(pageIdx);
    if (!mergeInProgressRef.current) {
      pendingFlowRef.current = true;
    }

    window.requestAnimationFrame(() => {
      const target = editorRefs.current[pageIdx];
      if (target && document.activeElement !== target) {
        target.focus();
        restoreSelection(target, savedSel);
      }
    });
  }, [pages]);

  // ------------------------------------------------------------------
  // Paste
  // ------------------------------------------------------------------
  const handleEditorPaste = useCallback(
    (e: ClipboardEvent<HTMLDivElement>, pageIdx: number) => {
      const html = e.clipboardData.getData('text/html');
      const plain = e.clipboardData.getData('text/plain');

      e.preventDefault();

      if (!html) {
        document.execCommand('insertText', false, plain);
        handleRichTextInput(pageIdx);
        return;
      }

      const cleaned = sanitizeRichHtml(html);
      document.execCommand('insertHTML', false, cleaned);
      handleRichTextInput(pageIdx);
    },
    [handleRichTextInput]
  );

  // ------------------------------------------------------------------
  // UNIFIED AUTO-FLOW
  // ------------------------------------------------------------------
  const runAutoFlow = useCallback(() => {
    if (flowingRef.current) return;
    if (mergeInProgressRef.current) return;
    const liveSel = window.getSelection();
    if (liveSel && !liveSel.isCollapsed && liveSel.toString().length > 0) {
      return;
    }

    flowingRef.current = true;

    try {
      const isMobile = window.matchMedia('(max-width: 639px)').matches;
      const usableHeight = isMobile ? PAGE_INNER_HEIGHT_MOBILE : PAGE_INNER_HEIGHT;

      const savedSelByPage = new Map<number, SavedSelection | null>();
      editorRefs.current.forEach((el, i) => {
        if (el) savedSelByPage.set(i, saveSelection(el));
      });

      let working: NotePage[] = pages.map((p) => ({ ...p }));
      let changed = false;

      // PASS 1: overflow → push to next page
      for (let i = 0; i < working.length; i++) {
        const el = editorRefs.current[i];
        const currentHtml = sanitizeRichHtml(working[i].htmlContent || '');

        const computed = el ? window.getComputedStyle(el) : null;
        const padLeft = computed ? parseFloat(computed.paddingLeft) || 0 : 0;
        const padRight = computed ? parseFloat(computed.paddingRight) || 0 : 0;
        const innerWidth = el
          ? Math.max(240, el.clientWidth - padLeft - padRight)
          : 720;

        const { head, tail } = splitHtmlByHeight(
          currentHtml,
          usableHeight,
          innerWidth
        );

        if (tail && tail.trim()) {
          working[i] = { ...working[i], htmlContent: head };
          changed = true;

          if (i + 1 < working.length) {
            const nextHtml = sanitizeRichHtml(working[i + 1].htmlContent || '');
            working[i + 1] = {
              ...working[i + 1],
              htmlContent: sanitizeRichHtml(`${tail}${nextHtml}`),
            };
          } else {
            const newPage = createBlankPage({
              htmlContent: tail,
              backgroundColor: working[i].backgroundColor || '#ffffff',
              backgroundImage: working[i].backgroundImage || '',
              backgroundOpacity: working[i].backgroundOpacity ?? 0.35,
              paperPattern: working[i].paperPattern || 'grid',
            });
            working.push(newPage);
          }
        }
      }

      // PASS 2: remove empty pages after the first
      if (working.length > 1) {
        const before = working.length;
        working = working.filter((p, idx) => idx === 0 || pageHasContent(p));
        if (working.length !== before) changed = true;
      }

      // PASS 3: pull up content from later pages
      if (!changed) {
        for (let i = 0; i < working.length - 1; i++) {
          const el = editorRefs.current[i];
          const nextEl = editorRefs.current[i + 1];
          if (!el || !nextEl) continue;

          const curHeight = el.scrollHeight;
          const room = usableHeight - curHeight;
          if (room < 40) continue;

          const curHtml = sanitizeRichHtml(working[i].htmlContent || '');
          const nextHtml = sanitizeRichHtml(working[i + 1].htmlContent || '');
          if (!nextHtml.trim()) continue;

          const computed = window.getComputedStyle(el);
          const padLeft = parseFloat(computed.paddingLeft) || 0;
          const padRight = parseFloat(computed.paddingRight) || 0;
          const innerWidth = Math.max(240, el.clientWidth - padLeft - padRight);

          const combined = sanitizeRichHtml(`${curHtml}${nextHtml}`);
          const { head, tail } = splitHtmlByHeight(
            combined,
            usableHeight,
            innerWidth
          );

          if (head.length > curHtml.length) {
            working[i] = { ...working[i], htmlContent: head };
            working[i + 1] = { ...working[i + 1], htmlContent: tail };
            changed = true;
            break;
          }
        }
      }

      // PASS 4: remove newly emptied pages
      if (working.length > 1) {
        const before = working.length;
        working = working.filter((p, idx) => idx === 0 || pageHasContent(p));
        if (working.length !== before) changed = true;
      }

      // PASS 5: renumber — always ensures "Page 1", "Page 2", ...
      const renumbered = renumberPages(working);
      if (renumbered.some((p, idx) => p.title !== pages[idx]?.title)) {
        changed = true;
      }
      working = renumbered;

      if (!changed) {
        flowingRef.current = false;
        pendingFlowRef.current = false;
        return;
      }

      const newFocus = Math.min(
        focusedPageIndex,
        Math.max(0, working.length - 1)
      );

      mergeInProgressRef.current = true;
      forceHydrateRef.current = true;
      setFocusedPageIndex(newFocus);
      setActivePageIndex(newFocus);
      commitPages(working);

      pendingFlowRef.current = true;

      const now = Date.now();
      if (working.length > pages.length && now - lastFlowToastRef.current > 2000) {
        showToast('Text flowed to a new page.', 'info');
        lastFlowToastRef.current = now;
      }

      window.setTimeout(() => {
        const target = editorRefs.current[newFocus];
        if (target) {
          target.focus();
          const saved = savedSelByPage.get(newFocus);
          if (saved && restoreSelection(target, saved)) {
            // caret restored
          } else {
            const range = document.createRange();
            range.selectNodeContents(target);
            range.collapse(false);
            const sel = window.getSelection();
            if (sel) { sel.removeAllRanges(); sel.addRange(range); }
          }
        }
        window.setTimeout(() => {
          mergeInProgressRef.current = false;
          flowingRef.current = false;
        }, 80);
      }, 30);
    } catch (err) {
      console.error('Auto-flow failed:', err);
      flowingRef.current = false;
    }
  }, [pages, focusedPageIndex, commitPages, showToast]);

  useEffect(() => {
    if (loading) return;
    if (mode === 'handwriting' || drawActiveInMixed) return;
    if (!pendingFlowRef.current) return;
    if (mergeInProgressRef.current) return;
    if (flowingRef.current) return;

    const timer = window.setTimeout(() => {
      if (!pendingFlowRef.current) return;
      runAutoFlow();
    }, 600);

    return () => window.clearTimeout(timer);
  }, [pages, loading, mode, drawActiveInMixed, runAutoFlow]);

  // ------------------------------------------------------------------
  // MS WORD ENTER AT PAGE BOTTOM → open a new page, keep text intact
  // ------------------------------------------------------------------
  const handleEnterAtPageBottom = useCallback(
    (pageIdx: number): boolean => {
      const el = editorRefs.current[pageIdx];
      if (!el) return false;

      const isMobile = window.matchMedia('(max-width: 639px)').matches;
      const usableHeight = isMobile ? PAGE_INNER_HEIGHT_MOBILE : PAGE_INNER_HEIGHT;

      // Measure whether a new line would overflow the page
      const sel = window.getSelection();
      if (!sel || sel.rangeCount === 0) return false;
      const range = sel.getRangeAt(0);

      // If the caret isn't near the bottom, don't intercept
      const rects = range.getClientRects();
      const caretRect = rects.length > 0 ? rects[0] : range.getBoundingClientRect();
      const elRect = el.getBoundingClientRect();
      const caretBottom = caretRect.bottom - elRect.top;

      const willOverflow = caretBottom + LINE_SLACK_PX >= usableHeight;
      if (!willOverflow) return false;

      // Intercept: keep existing content on this page; start a new page
      // and put the caret there.
      const currentHtml = sanitizeRichHtml(el.innerHTML);

      // If there is content *after* the caret on this page, the Enter
      // should just split — only intercept when caret is at the end.
      if (!isCaretAtEnd(el)) {
        // Not at end — let normal Enter run, and the auto-flow effect
        // will push the overflow onto a new page afterwards.
        return false;
      }

      mergeInProgressRef.current = true;
      pendingFlowRef.current = false;
      forceHydrateRef.current = true;

      const updatedPages = pages.map((p, idx) =>
        idx === pageIdx ? { ...p, htmlContent: currentHtml } : p
      );

      const newPage = createBlankPage({
        htmlContent: '<p><br></p>',
        backgroundColor: pages[pageIdx].backgroundColor || '#ffffff',
        backgroundImage: pages[pageIdx].backgroundImage || '',
        backgroundOpacity: pages[pageIdx].backgroundOpacity ?? 0.35,
        paperPattern: pages[pageIdx].paperPattern || 'grid',
      });

      const withNewPage = renumberPages([
        ...updatedPages.slice(0, pageIdx + 1),
        newPage,
        ...updatedPages.slice(pageIdx + 1),
      ]);

      commitPages(withNewPage);
      setActivePageIndex(pageIdx + 1);
      setFocusedPageIndex(pageIdx + 1);

      window.setTimeout(() => {
        const target = editorRefs.current[pageIdx + 1];
        if (target) {
          target.focus();
          placeCaretAtStart(target);
          pageRefs.current[pageIdx + 1]?.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
          });
        }
        window.setTimeout(() => {
          mergeInProgressRef.current = false;
        }, 60);
      }, 30);

      showToast('New page added.', 'info');
      return true;
    },
    [pages, commitPages, showToast]
  );

  // ------------------------------------------------------------------
  // Manual page break (toolbar button)
  // ------------------------------------------------------------------
  const handleInsertPageBreak = useCallback(() => {
    const el = editorRefs.current[focusedPageIndex];
    if (!el) { handleAddPage(); return; }

    el.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) { handleAddPage(); return; }

    const range = sel.getRangeAt(0);
    const after = range.cloneRange();
    after.selectNodeContents(el);
    after.setStart(range.endContainer, range.endOffset);

    const tempDiv = document.createElement('div');
    tempDiv.appendChild(after.extractContents());
    const tailHtml = sanitizeRichHtml(tempDiv.innerHTML);
    const headHtml = sanitizeRichHtml(el.innerHTML);

    const updatedPages = pages.map((p, idx) =>
      idx === focusedPageIndex ? { ...p, htmlContent: headHtml } : p
    );

    const newPage = createBlankPage({
      htmlContent: tailHtml || '<p><br></p>',
      backgroundColor: pages[focusedPageIndex].backgroundColor || '#ffffff',
      backgroundImage: pages[focusedPageIndex].backgroundImage || '',
      backgroundOpacity: pages[focusedPageIndex].backgroundOpacity ?? 0.35,
      paperPattern: pages[focusedPageIndex].paperPattern || 'grid',
    });

    const withNewPage = renumberPages([
      ...updatedPages.slice(0, focusedPageIndex + 1),
      newPage,
      ...updatedPages.slice(focusedPageIndex + 1),
    ]);

    mergeInProgressRef.current = true;
    pendingFlowRef.current = false;
    forceHydrateRef.current = true;
    commitPages(withNewPage);
    setActivePageIndex(focusedPageIndex + 1);
    setFocusedPageIndex(focusedPageIndex + 1);
    showToast('Page break inserted.', 'info');

    window.setTimeout(() => {
      const target = editorRefs.current[focusedPageIndex + 1];
      if (target) {
        target.focus();
        placeCaretAtStart(target);
      }
      window.setTimeout(() => {
        mergeInProgressRef.current = false;
      }, 60);
    }, 30);
  }, [pages, focusedPageIndex, commitPages, showToast]);

  // ------------------------------------------------------------------
  // MS Word merge handlers (Backspace at start / Delete at end)
  // ------------------------------------------------------------------
  const handleMergeWithPreviousPage = useCallback(
    (pageIdx: number) => {
      if (pageIdx <= 0) return;
      const prevEl = editorRefs.current[pageIdx - 1];
      const curEl = editorRefs.current[pageIdx];
      if (!prevEl || !curEl) return;

      const prevHtml = sanitizeRichHtml(prevEl.innerHTML);
      const curHtml = sanitizeRichHtml(curEl.innerHTML);
      const prevTextLen = (prevEl.textContent || '').length;

      const merged = trimEmptyEdges(sanitizeRichHtml(`${prevHtml}${curHtml}`));

      const nextPages = renumberPages(
        pages
          .map((p, idx) =>
            idx === pageIdx - 1 ? { ...p, htmlContent: merged } : p
          )
          .filter((_, idx) => idx !== pageIdx)
      );

      mergeInProgressRef.current = true;
      pendingFlowRef.current = false;
      forceHydrateRef.current = true;
      setFocusedPageIndex(pageIdx - 1);
      setActivePageIndex(pageIdx - 1);
      commitPages(nextPages);

      window.setTimeout(() => {
        const target = editorRefs.current[pageIdx - 1];
        if (target) {
          placeCaretAtCharOffset(target, prevTextLen);
          pageRefs.current[pageIdx - 1]?.scrollIntoView({
            behavior: 'smooth',
            block: 'nearest',
          });
        }
        window.setTimeout(() => {
          mergeInProgressRef.current = false;
        }, 60);
      }, 30);

      showToast('Page merged with previous page.', 'info');
    },
    [pages, commitPages, showToast]
  );

  const handleMergeWithNextPage = useCallback(
    (pageIdx: number) => {
      if (pageIdx >= pages.length - 1) return;
      const curEl = editorRefs.current[pageIdx];
      const nextEl = editorRefs.current[pageIdx + 1];
      if (!curEl || !nextEl) return;

      const curHtml = sanitizeRichHtml(curEl.innerHTML);
      const nextHtml = sanitizeRichHtml(nextEl.innerHTML);
      const curTextLen = (curEl.textContent || '').length;

      const merged = trimEmptyEdges(sanitizeRichHtml(`${curHtml}${nextHtml}`));

      const nextPages = renumberPages(
        pages
          .map((p, idx) =>
            idx === pageIdx ? { ...p, htmlContent: merged } : p
          )
          .filter((_, idx) => idx !== pageIdx + 1)
      );

      mergeInProgressRef.current = true;
      pendingFlowRef.current = false;
      forceHydrateRef.current = true;
      setFocusedPageIndex(pageIdx);
      setActivePageIndex(pageIdx);
      commitPages(nextPages);

      window.setTimeout(() => {
        const target = editorRefs.current[pageIdx];
        if (target) placeCaretAtCharOffset(target, curTextLen);
        window.setTimeout(() => {
          mergeInProgressRef.current = false;
        }, 60);
      }, 30);

      showToast('Next page merged into current page.', 'info');
    },
    [pages, commitPages, showToast]
  );

  // ------------------------------------------------------------------
  // Key handling
  // ------------------------------------------------------------------
  const handleEditorKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>, pageIdx: number) => {
      const el = editorRefs.current[pageIdx];
      if (!el) return;
      if (e.nativeEvent.isComposing) return;

      // === ENTER at page bottom → open a new page ===
      if (e.key === 'Enter' && !e.shiftKey) {
        const handled = handleEnterAtPageBottom(pageIdx);
        if (handled) {
          e.preventDefault();
          return;
        }
      }

      // === Backspace at start of page → merge into previous page ===
      if (e.key === 'Backspace' && pageIdx > 0) {
        if (isCaretAtStart(el)) {
          e.preventDefault();
          window.requestAnimationFrame(() => {
            handleMergeWithPreviousPage(pageIdx);
          });
          return;
        }
      }

      // === Delete at end of page → merge next page into current ===
      if (e.key === 'Delete' && pageIdx < pages.length - 1) {
        if (isCaretAtEnd(el)) {
          e.preventDefault();
          window.requestAnimationFrame(() => {
            handleMergeWithNextPage(pageIdx);
          });
          return;
        }
      }
    },
    [pages.length, handleEnterAtPageBottom, handleMergeWithPreviousPage, handleMergeWithNextPage]
  );

  // ------------------------------------------------------------------
  // Formatting
  // ------------------------------------------------------------------
  const runFormatCommand = (command: string, value?: string) => {
    const el = editorRefs.current[focusedPageIndex];
    if (!el) return;
    el.focus();
    document.execCommand(command, false, value);
    handleRichTextInput(focusedPageIndex);
  };

  const insertChecklistItem = () => {
    const el = editorRefs.current[focusedPageIndex];
    if (!el) return;
    el.focus();
    document.execCommand(
      'insertHTML',
      false,
      '<div><input type="checkbox" /><span>Task item</span></div>'
    );
    handleRichTextInput(focusedPageIndex);
  };

  const handleInsertImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = await noteApi.uploadImage(file);
      const el = editorRefs.current[focusedPageIndex];
      if (el) {
        el.focus();
        document.execCommand('insertImage', false, url);
        handleRichTextInput(focusedPageIndex);
      }
      showToast('Image inserted.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to upload image.'), 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleUploadBackgroundImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBgImage(true);
    try {
      const url = await noteApi.uploadImage(file);
      updateActivePageMeta({ backgroundImage: url });
      showToast('Page background image applied.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to upload background image.'), 'error');
    } finally {
      setUploadingBgImage(false);
      e.target.value = '';
    }
  };

  const handleAddStroke = useCallback(
    (stroke: NoteStroke) => {
      const nextPages = pages.map((p, idx) =>
        idx === focusedPageIndex ? { ...p, strokes: [...p.strokes, stroke] } : p
      );
      commitPages(nextPages);
    },
    [pages, focusedPageIndex, commitPages]
  );

  const handleDeleteStroke = useCallback(
    (strokeId: string) => {
      const nextPages = pages.map((p, idx) =>
        idx === focusedPageIndex
          ? { ...p, strokes: p.strokes.filter((s) => s.id !== strokeId) }
          : p
      );
      commitPages(nextPages);
    },
    [pages, focusedPageIndex, commitPages]
  );

  const handleAddShape = useCallback(
    (shape: NoteShape) => {
      const nextPages = pages.map((p, idx) =>
        idx === focusedPageIndex ? { ...p, shapes: [...(p.shapes || []), shape] } : p
      );
      commitPages(nextPages);
    },
    [pages, focusedPageIndex, commitPages]
  );

  const handleUpdateShape = useCallback(
    (updatedShape: NoteShape) => {
      const nextPages = pages.map((p, idx) =>
        idx === focusedPageIndex
          ? {
              ...p,
              shapes: (p.shapes || []).map((s) =>
                s.id === updatedShape.id ? updatedShape : s
              ),
            }
          : p
      );
      commitPages(nextPages);
    },
    [pages, focusedPageIndex, commitPages]
  );

  const handleDeleteShape = useCallback(
    (shapeId: string) => {
      const nextPages = pages.map((p, idx) =>
        idx === focusedPageIndex
          ? { ...p, shapes: (p.shapes || []).filter((s) => s.id !== shapeId) }
          : p
      );
      commitPages(nextPages);
    },
    [pages, focusedPageIndex, commitPages]
  );

  // ------------------------------------------------------------------
  // Add / delete page
  // ------------------------------------------------------------------
  const handleAddPage = () => {
    const nextNum = pages.length + 1;
    const newPage = createBlankPage({
      title: `Page ${nextNum}`,
      backgroundColor: activePage.backgroundColor || '#ffffff',
      backgroundImage: activePage.backgroundImage || '',
      backgroundOpacity: activePage.backgroundOpacity ?? 0.35,
      paperPattern: activePage.paperPattern || 'grid',
    });
    mergeInProgressRef.current = true;
    pendingFlowRef.current = false;
    commitPages(renumberPages([...pages, newPage]));
    const newIdx = pages.length;
    setActivePageIndex(newIdx);
    setFocusedPageIndex(newIdx);
    window.setTimeout(() => {
      pageRefs.current[newIdx]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      editorRefs.current[newIdx]?.focus();
      mergeInProgressRef.current = false;
    }, 60);
  };

  const handleDeletePage = (idx: number) => {
    if (pages.length <= 1) {
      showToast('A note must contain at least one page.', 'info');
      return;
    }
    const filtered = pages.filter((_, i) => i !== idx);
    mergeInProgressRef.current = true;
    pendingFlowRef.current = false;
    commitPages(renumberPages(filtered));
    setActivePageIndex((curr) => Math.max(0, curr >= idx ? curr - 1 : curr));
    setFocusedPageIndex((curr) => Math.max(0, curr >= idx ? curr - 1 : curr));
    window.setTimeout(() => {
      mergeInProgressRef.current = false;
    }, 60);
  };

  const scrollToPage = (idx: number) => {
    setActivePageIndex(idx);
    setFocusedPageIndex(idx);
    pageRefs.current[idx]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // ------------------------------------------------------------------
  // Favorite / duplicate / trash
  // ------------------------------------------------------------------
  const handleToggleFavorite = async () => {
    if (!note || !id) return;
    try {
      const updated = await noteApi.update(id, { isFavorite: !note.isFavorite });
      setNote(updated);
      showToast(
        updated.isFavorite ? 'Added to favorites.' : 'Removed from favorites.',
        'info'
      );
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to update favorite status.'), 'error');
    }
  };

  const handleDuplicate = async () => {
    if (!id) return;
    try {
      const copy = await noteApi.duplicate(id);
      showToast('Note duplicated.', 'success');
      navigate(`/notes/${copy.id}`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to duplicate note.'), 'error');
    }
  };

  const handleMoveToTrash = async () => {
    if (!id) return;
    try {
      await noteApi.update(id, { isDeleted: true });
      showToast('Note moved to Trash.', 'info');
      navigate('/notes');
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to delete note.'), 'error');
    }
  };

  // ------------------------------------------------------------------
  // AI
  // ------------------------------------------------------------------
  const getEditorSelectionOrPageText = (): string => {
    const selObj = window.getSelection();
    const liveSel = selObj?.toString().trim() || '';
    const el = editorRefs.current[focusedPageIndex];
    if (liveSel && el && selObj?.anchorNode && el.contains(selObj.anchorNode)) {
      lastNoteSelectionRef.current = liveSel;
      return liveSel;
    }
    if (lastNoteSelectionRef.current) {
      return lastNoteSelectionRef.current;
    }
    const domText = el?.innerText?.trim() || '';
    if (domText) return domText;
    const temp = document.createElement('div');
    temp.innerHTML = activePage.htmlContent || '';
    return (temp.textContent || '').trim();
  };

  const handleRunNoteAiAction = async (
    action: 'improve_writing' | 'summarize_notes' | 'explain_content' | 'generate_examples'
  ) => {
    const selObj = window.getSelection();
    const el = editorRefs.current[focusedPageIndex];
    const liveSel = selObj?.toString().trim() || '';
    const hasActiveEditorSel = Boolean(
      (liveSel && el && selObj?.anchorNode && el.contains(selObj.anchorNode)) ||
        lastNoteSelectionRef.current
    );
    const activeSelectionText =
      liveSel && el && selObj?.anchorNode && el.contains(selObj.anchorNode)
        ? liveSel
        : lastNoteSelectionRef.current;

    const fullTypedText = (() => {
      const domText = el?.innerText?.trim() || '';
      if (domText) return domText;
      const temp = document.createElement('div');
      temp.innerHTML = activePage.htmlContent || '';
      return (temp.textContent || '').trim();
    })();

    const stickyTexts = (activePage.shapes || [])
      .filter((sh) => sh.kind === 'sticky' && sh.text && sh.text.trim())
      .map((sh) => sh.text!.trim());

    const pageStrokes = activePage.strokes || [];
    const hasHandwriting = pageStrokes.length > 0 || stickyTexts.length > 0;

    // For improve_writing, always include full typed + drawn handwriting unless user has no handwriting and highlighted a snippet
    const useHandwriting =
      hasHandwriting && (action === 'improve_writing' || !hasActiveEditorSel);

    const typedParts: string[] = [];
    if (useHandwriting) {
      if (fullTypedText) typedParts.push(fullTypedText);
    } else if (hasActiveEditorSel && activeSelectionText) {
      typedParts.push(activeSelectionText);
    } else if (fullTypedText) {
      typedParts.push(fullTypedText);
    }
    if (stickyTexts.length > 0 && useHandwriting) {
      typedParts.push(stickyTexts.join('\n'));
    }

    const contentText = typedParts.join('\n\n').trim();
    const imageDataUrl = useHandwriting
      ? renderHandwritingToDataUrl(pageStrokes, activePage.shapes || [])
      : null;

    if (!contentText && !imageDataUrl) {
      showToast('Write, draw, or select some text on this page first.', 'info');
      setAiError('Write, draw, or select some text on this page first.');
      return;
    }

    setAiPanelOpen(true);
    setAiDrawerTab('studio');
    setBgPanelOpen(false);
    setAiQuiz(null);
    setAiError('');
    setAiBusy(true);
    const labelMap = {
      improve_writing: 'Improved Draft',
      summarize_notes: 'Note Summary',
      explain_content: 'Concept Explanation',
      generate_examples: 'Practical Examples',
    };
    setAiModeTitle(labelMap[action]);
    try {
      const res = await aiApi.generateNotes({
        action,
        noteId: id,
        content: contentText.slice(0, 8000) || undefined,
        imageDataUrl: imageDataUrl || undefined,
        title,
        saveToNotes: false,
      });
      if (!res.markdown || !res.markdown.trim()) {
        throw new Error('AI returned an empty response. Please try again.');
      }
      const improvedMd = res.markdown.trim();
      setAiDraftTitle(res.title || title);
      setAiDraftMarkdown(improvedMd);

      // Directly apply Improve Writing changes onto the actual note page
      // (both typed text and drawn handwriting, with Undo restoring originals).
      if (action === 'improve_writing') {
        const improvedHtml = markdownPreviewToSafeHtml(improvedMd);

        if (!useHandwriting && hasActiveEditorSel && activeSelectionText && el) {
          // If only a typed snippet was highlighted (no handwriting), replace the page if it matches the whole page,
          // otherwise replace only the selected range directly in the editor.
          const isWholePage = activeSelectionText === fullTypedText;
          if (!isWholePage && selObj && selObj.rangeCount > 0 && el.contains(selObj.getRangeAt(0).commonAncestorContainer)) {
            const range = selObj.getRangeAt(0);
            range.deleteContents();
            const frag = range.createContextualFragment(improvedHtml);
            range.insertNode(frag);
            const clean = sanitizeRichHtml(el.innerHTML);
            el.innerHTML = clean;
            lastAppliedHtmlRef.current.set(activePage.id, clean);
            const nextPages = pages.map((p, idx) =>
              idx === focusedPageIndex ? { ...p, htmlContent: clean } : p
            );
            mergeInProgressRef.current = true;
            pendingFlowRef.current = false;
            forceHydrateRef.current = true;
            commitPages(nextPages);
            lastNoteSelectionRef.current = '';
            window.setTimeout(() => {
              mergeInProgressRef.current = false;
              pendingFlowRef.current = true;
            }, 80);
            showToast('Selected text improved in your note. Press Undo to revert.', 'success');
            return;
          }
        }

        const clean = sanitizeRichHtml(improvedHtml);
        if (el) el.innerHTML = clean;
        lastAppliedHtmlRef.current.set(activePage.id, clean);

        const nextPages = pages.map((p, idx) =>
          idx === focusedPageIndex
            ? {
                ...p,
                htmlContent: clean,
                strokes: useHandwriting ? [] : p.strokes,
                shapes: useHandwriting
                  ? (p.shapes || []).filter((sh) => sh.kind !== 'sticky')
                  : p.shapes,
              }
            : p
        );
        mergeInProgressRef.current = true;
        pendingFlowRef.current = false;
        forceHydrateRef.current = true;
        commitPages(nextPages);
        lastNoteSelectionRef.current = '';
        window.setTimeout(() => {
          mergeInProgressRef.current = false;
          pendingFlowRef.current = true;
        }, 80);
        showToast(
          useHandwriting
            ? 'Improved typed & handwritten content applied to this page. Press Undo to restore original ink.'
            : 'Improved text applied directly to this page. Press Undo to revert.',
          'success'
        );
      }
    } catch (err) {
      const msg = getErrorMessage(err, 'AI Writing Studio request failed.');
      setAiError(msg);
      showToast(msg, 'error');
    } finally {
      setAiBusy(false);
    }
  };

  const handleConvertNotesToQuiz = async () => {
    const contentText = getEditorSelectionOrPageText();
    if (!contentText.trim()) {
      showToast('Add some content to this note before generating a quiz.', 'info');
      return;
    }
    setAiPanelOpen(true);
    setAiDrawerTab('studio');
    setBgPanelOpen(false);
    setAiDraftMarkdown('');
    setAiBusy(true);
    setAiModeTitle('Practice Quiz');
    try {
      const { quiz } = await aiApi.generateQuiz({
        noteId: id,
        topic: title,
        content: contentText.slice(0, 8000),
        questionType: 'mixed',
        count: 4,
      });
      setAiQuiz(quiz);
      setAiQuizAnswers({});
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to generate quiz from notes.'), 'error');
    } finally {
      setAiBusy(false);
    }
  };

  const handleEvaluateNoteQuiz = async () => {
    if (!aiQuiz) return;
    setEvaluatingNoteQuiz(true);
    try {
      const evaluated = await aiApi.evaluateQuiz(
        aiQuiz.id,
        aiQuiz.questions.map((q) => ({
          questionId: q.id,
          userAnswer: aiQuizAnswers[q.id] || '',
        }))
      );
      setAiQuiz(evaluated);
      showToast(
        `Scored ${evaluated.score} / ${evaluated.totalQuestions}`,
        'success'
      );
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to evaluate quiz.'), 'error');
    } finally {
      setEvaluatingNoteQuiz(false);
    }
  };

  const handleApplyAiToPage = (modeType: 'append' | 'replace') => {
    if (!aiDraftMarkdown.trim()) return;
    const htmlChunk = markdownPreviewToSafeHtml(aiDraftMarkdown);
    const el = editorRefs.current[focusedPageIndex];
    const currentHtml = el?.innerHTML || activePage.htmlContent || '';
    const nextHtml =
      modeType === 'replace'
        ? htmlChunk
        : `${currentHtml}${currentHtml ? '<p><br></p>' : ''}${htmlChunk}`;
    const clean = sanitizeRichHtml(nextHtml);
    if (el) el.innerHTML = clean;
    lastAppliedHtmlRef.current.set(activePage.id, clean);

    const nextPages = pages.map((p, idx) =>
      idx === focusedPageIndex ? { ...p, htmlContent: clean } : p
    );
    mergeInProgressRef.current = true;
    pendingFlowRef.current = false;
    commitPages(nextPages);
    window.setTimeout(() => {
      mergeInProgressRef.current = false;
      pendingFlowRef.current = true;
    }, 80);
    showToast(
      modeType === 'replace' ? 'Page content updated.' : 'Inserted into page.',
      'success'
    );
  };

  const handleSaveAiAsNewNote = async () => {
    if (!aiDraftMarkdown.trim()) return;
    try {
      const res = await aiApi.confirmAction({
        type: 'save_note',
        title: aiDraftTitle.trim() || `${title} (AI)`,
        htmlContent: aiDraftMarkdown,
        mode: 'mixed',
      });
      showToast(res.message || 'Saved as a new note.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to save new note.'), 'error');
    }
  };

  const drawingLayerActive =
    mode === 'handwriting' || (mode === 'mixed' && drawActiveInMixed);

  const drawToolItems: Array<{ tool: NoteDrawTool; label: string; icon: typeof Pen }> = [
    { tool: 'select', label: 'Move Shapes', icon: MousePointer2 },
    { tool: 'pen', label: 'Pen', icon: Pen },
    { tool: 'highlighter', label: 'Highlighter', icon: Highlighter },
    { tool: 'rectangle', label: 'Rectangle', icon: Square },
    { tool: 'circle', label: 'Circle', icon: Circle },
    { tool: 'arrow', label: 'Arrow', icon: ArrowUpRight },
    { tool: 'line', label: 'Line', icon: Minus },
    { tool: 'sticky', label: 'Sticky Label', icon: StickyNote },
    { tool: 'eraser', label: 'Eraser', icon: Eraser },
  ];

  return (
    <div className="h-[100dvh] flex flex-col bg-[#F7EEDB] dark:bg-[#171418] text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Header */}
      <header className="flex items-center justify-between gap-2 sm:gap-3 border-b border-slate-200/80 dark:border-slate-800 bg-[#FDFAF3]/95 dark:bg-slate-900/95 backdrop-blur-sm px-2.5 sm:px-6 py-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <button
            type="button"
            onClick={() => navigate('/notes')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Notes</span>
          </button>

          <button
            type="button"
            onClick={() => setPagesOpen((prev) => !prev)}
            title={pagesOpen ? 'Hide pages rail' : 'Show pages rail'}
            aria-label="Toggle pages rail"
            className={`hidden md:inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              pagesOpen
                ? 'border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            <span className="tabular-nums">{pages.length}</span>
          </button>

          <input
            type="text"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setDirty(true);
            }}
            aria-label="Note title"
            placeholder="Untitled Note"
            className="font-display text-base font-semibold bg-transparent border border-transparent hover:border-slate-200 dark:hover:border-slate-700 focus:border-indigo-600 rounded-lg px-2 py-1 min-w-0 flex-1 max-w-md focus:outline-none"
          />

          <span className="hidden md:inline text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
            {saving ? 'Saving...' : dirty ? 'Unsaved changes' : 'Saved'}
          </span>
        </div>

        <div className="flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-950 p-1 shrink-0">
          <button
            type="button"
            onClick={() => { setMode('typing'); setDrawActiveInMixed(false); setDirty(true); }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'typing'
                ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Typing</span>
          </button>
          <button
            type="button"
            onClick={() => { setMode('handwriting'); setDirty(true); }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'handwriting'
                ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Pen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Whiteboard</span>
          </button>
          <button
            type="button"
            onClick={() => { setMode('mixed'); setDirty(true); }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              mode === 'mixed'
                ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-xs'
                : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Mixed</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => { const next = !aiPanelOpen; setAiPanelOpen(next); if (next) setBgPanelOpen(false); }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              aiPanelOpen
                ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">AI Studio</span>
          </button>
          <button
            type="button"
            onClick={() => { const next = !bgPanelOpen; setBgPanelOpen(next); if (next) setAiPanelOpen(false); }}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
              bgPanelOpen
                ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300'
                : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Palette className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Background</span>
          </button>
          <button
            type="button"
            onClick={handleToggleFavorite}
            aria-label="Favorite note"
            className="rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Star className={`h-4 w-4 ${note?.isFavorite ? 'text-amber-500 fill-amber-500' : ''}`} />
          </button>
          <button
            type="button"
            onClick={handleDuplicate}
            title="Duplicate note"
            aria-label="Duplicate note"
            className="hidden sm:inline-flex rounded-xl p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <Copy className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setDeleteConfirm(true)}
            title="Move to Trash"
            aria-label="Delete note"
            className="hidden sm:inline-flex rounded-xl p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleManualSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 whitespace-nowrap shadow-xs"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Save'}</span>
          </button>
        </div>
      </header>

      {/* Formatting Strip */}
      {mode !== 'handwriting' && (
        <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 dark:border-slate-800 bg-[#FDFAF3] dark:bg-slate-900 px-2.5 sm:px-6 py-2 overflow-x-auto no-scrollbar shrink-0">
          <div className="flex items-center gap-1">
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={handleUndo} disabled={pastPages.length === 0} title="Undo" aria-label="Undo" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35">
              <Undo2 className="h-4 w-4" />
            </button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={handleRedo} disabled={futurePages.length === 0} title="Redo" aria-label="Redo" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35">
              <Redo2 className="h-4 w-4" />
            </button>
            <div className="mx-1.5 h-4 w-px bg-slate-200 dark:bg-slate-800" />
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormatCommand('bold')} title="Bold" aria-label="Bold" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"><Bold className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormatCommand('italic')} title="Italic" aria-label="Italic" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"><Italic className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormatCommand('underline')} title="Underline" aria-label="Underline" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"><Underline className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormatCommand('formatBlock', 'H1')} title="Heading 1" aria-label="Heading 1" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"><Heading1 className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormatCommand('formatBlock', 'H2')} title="Heading 2" aria-label="Heading 2" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"><Heading2 className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormatCommand('insertUnorderedList')} title="Bullet list" aria-label="Bullet list" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"><List className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => runFormatCommand('insertOrderedList')} title="Numbered list" aria-label="Numbered list" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"><ListOrdered className="h-4 w-4" /></button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={insertChecklistItem} title="Checklist task" aria-label="Insert checklist item" className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"><CheckSquare className="h-4 w-4" /></button>

            <label className="ml-1.5 flex items-center gap-1 text-xs text-slate-500" title="Text color">
              <span>Text</span>
              <input type="color" value={textColor} onChange={(e) => { setTextColor(e.target.value); runFormatCommand('foreColor', e.target.value); }} className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0" />
            </label>

            <label className="ml-1.5 flex items-center gap-1 text-xs text-slate-500" title="Highlight text">
              <span>Mark</span>
              <input type="color" value={highlightColor} onChange={(e) => { setHighlightColor(e.target.value); runFormatCommand('hiliteColor', e.target.value); }} className="h-5 w-5 cursor-pointer rounded border-0 bg-transparent p-0" />
            </label>

            <button type="button" onClick={() => imageInputRef.current?.click()} title="Insert image" className="ml-1.5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">
              <ImagePlus className="h-3.5 w-3.5" />
              <span>Image</span>
            </button>
            <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleInsertImage} />

            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={handleInsertPageBreak} title="Insert page break at cursor" className="ml-1.5 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap">
              <Plus className="h-3.5 w-3.5" />
              <span>Page Break</span>
            </button>
          </div>

          {mode === 'mixed' && (
            <button
              type="button"
              onClick={() => setDrawActiveInMixed((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-colors shrink-0 ${
                drawActiveInMixed
                  ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Pen className="h-3.5 w-3.5" />
              <span>{drawActiveInMixed ? 'Drawing Active (Switch to Type / Select Text)' : 'Draw / Shapes'}</span>
            </button>
          )}
        </div>
      )}

      {/* Main Area */}
      <div className="relative flex-1 flex min-h-0 overflow-hidden">
        {/* Pages Rail */}
        {pagesOpen && (
          <aside className="hidden md:flex w-56 shrink-0 flex-col border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-slate-100 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400 tabular-nums">
                Pages ({pages.length})
              </span>
              <button type="button" onClick={handleAddPage} className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50">
                <Plus className="h-3.5 w-3.5" />
                <span>Add</span>
              </button>
            </div>
            <ul className="mt-3 flex-1 space-y-1.5 overflow-y-auto">
              {pages.map((p, idx) => (
                <li
                  key={p.id}
                  className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-xs transition-colors ${
                    idx === activePageIndex
                      ? 'border-indigo-600 bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-700 dark:text-indigo-300 font-medium'
                      : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <button type="button" onClick={() => scrollToPage(idx)} className="flex items-center gap-2 flex-1 min-w-0 text-left">
                    <span className="h-3 w-3 rounded-full border border-slate-300 dark:border-slate-600 shrink-0" style={{ backgroundColor: p.backgroundColor || '#ffffff' }} />
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{p.title || `Page ${idx + 1}`}</span>
                  </button>
                  {pages.length > 1 && (
                    <button type="button" onClick={() => handleDeletePage(idx)} aria-label={`Delete ${p.title}`} className="text-slate-400 hover:text-red-600">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </aside>
        )}

        {/* Scrollable Page Stack + Fixed Zoom Pill */}
        <div className="relative flex-1 flex flex-col min-w-0 min-h-0">
        <div ref={scrollContainerRef} style={{ touchAction: 'pan-x pan-y' }} className="relative flex-1 overflow-auto px-4 sm:px-8 py-6">
          {/* Mobile Page Bar */}
          <div className="md:hidden mb-4 flex items-center gap-2 overflow-x-auto no-scrollbar sticky top-0 z-20 pb-2">
            {pages.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => scrollToPage(idx)}
                className={`rounded-xl border px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                  idx === activePageIndex
                    ? 'border-indigo-600 bg-indigo-600 text-white'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                }`}
              >
                {p.title || `Page ${idx + 1}`}
              </button>
            ))}
            <button type="button" onClick={handleAddPage} className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-medium whitespace-nowrap">
              + Page
            </button>
          </div>

          {/* Floating Draw Tool Dock */}
          {mode !== 'typing' && (
            <div className="sticky top-0 z-30 mb-4 flex flex-wrap items-center justify-center gap-1 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md px-2.5 py-1.5 shadow-lg max-w-full mx-auto w-fit">
              <button type="button" onClick={handleUndo} disabled={pastPages.length === 0} title="Undo" aria-label="Undo" className="rounded-xl p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35">
                <Undo2 className="h-4 w-4" />
              </button>
              <button type="button" onClick={handleRedo} disabled={futurePages.length === 0} title="Redo" aria-label="Redo" className="rounded-xl p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-35">
                <Redo2 className="h-4 w-4" />
              </button>
              <div className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-800" />

              {drawToolItems.map(({ tool, label, icon: Icon }) => (
                <button
                  key={tool}
                  type="button"
                  onClick={() => {
                    setDrawTool(tool);
                    if (tool === 'highlighter' && !HIGHLIGHT_SWATCHES.includes(strokeColor)) setStrokeColor('#fef08a');
                    else if (tool === 'pen' && HIGHLIGHT_SWATCHES.includes(strokeColor)) setStrokeColor('#774D78');
                    if (mode === 'mixed') setDrawActiveInMixed(true);
                  }}
                  title={label}
                  aria-label={label}
                  className={`rounded-xl p-2 transition-colors ${
                    drawTool === tool && drawingLayerActive
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                </button>
              ))}

              <div className="flex xl:hidden items-center gap-1.5 pl-1.5 ml-1 border-l border-slate-200 dark:border-slate-800">
                {(drawTool === 'highlighter' ? HIGHLIGHT_SWATCHES : PEN_SWATCHES).map((swatch) => (
                  <button key={swatch} type="button" onClick={() => setStrokeColor(swatch)} aria-label={`Ink color ${swatch}`} className={`h-4 w-4 rounded-full border ${strokeColor === swatch ? 'ring-2 ring-indigo-500 ring-offset-1 ring-white' : 'border-slate-300 dark:border-slate-700'}`} style={{ backgroundColor: swatch }} />
                ))}
                <input type="range" min={1} max={10} value={strokeSize} onChange={(e) => setStrokeSize(Number(e.target.value))} aria-label="Stroke thickness" className="w-14 accent-indigo-600" />
              </div>
            </div>
          )}

          {/* Continuous page stack */}
          {loading ? (
            <div className="mx-auto space-y-6" style={{ width: Math.round(PAPER_WIDTH * zoom) }}>
              <div className="rounded-2xl bg-white dark:bg-slate-900 animate-pulse border border-slate-200 dark:border-slate-800" style={{ height: Math.round(PAPER_HEIGHT * zoom) }} />
            </div>
          ) : (
            <div className="mx-auto flex flex-col items-center min-w-fit pb-16" style={{ gap: Math.round(PAGE_GAP * zoom) }}>
              {pages.map((page, idx) => {
                const pageBgHex = page.backgroundColor || '#ffffff';
                const darkPaper = isDarkHex(pageBgHex);
                const paperPattern = page.paperPattern || 'grid';
                const isFocused = idx === focusedPageIndex;
                const pageDrawActive =
                  (mode === 'handwriting' || (mode === 'mixed' && drawActiveInMixed)) && isFocused;

                return (
                  <div
                    key={page.id}
                    ref={(el) => { pageRefs.current[idx] = el; }}
                    data-page-index={idx}
                    className="relative shrink-0"
                    style={{
                      width: Math.round(PAPER_WIDTH * zoom),
                      height: Math.round(PAPER_HEIGHT * zoom),
                    }}
                  >
                    <div
                      style={{
                        backgroundColor: pageBgHex,
                        width: PAPER_WIDTH,
                        height: PAPER_HEIGHT,
                        overflow: 'hidden',
                        transform: zoom === 1 ? undefined : `scale(${zoom})`,
                        transformOrigin: 'top left',
                      }}
                      className={`relative rounded-2xl border shadow-md transition-colors ${
                        isFocused
                          ? 'border-indigo-300 dark:border-indigo-700 ring-2 ring-indigo-200/50 dark:ring-indigo-900/50'
                          : 'border-slate-200/90 dark:border-slate-800'
                      }`}
                    >
                    <div className="absolute top-2 right-2 z-10 rounded-lg bg-black/5 dark:bg-white/10 backdrop-blur-sm px-2 py-0.5 text-[10px] font-medium text-slate-600 dark:text-slate-300 pointer-events-none select-none">
                      {page.title || `Page ${idx + 1}`}
                    </div>

                    {page.backgroundImage && (
                      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${page.backgroundImage})`, opacity: page.backgroundOpacity ?? 0.35 }} />
                    )}

                    {paperPattern === 'grid' && (
                      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-35" style={{
                        backgroundImage: darkPaper
                          ? 'linear-gradient(to right, rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.12) 1px, transparent 1px)'
                          : 'linear-gradient(to right, rgba(148,163,184,0.28) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.28) 1px, transparent 1px)',
                        backgroundSize: '28px 28px',
                      }} />
                    )}
                    {paperPattern === 'lined' && (
                      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-45" style={{
                        backgroundImage: darkPaper
                          ? 'linear-gradient(to bottom, transparent 31px, rgba(255,255,255,0.15) 32px)'
                          : 'linear-gradient(to bottom, transparent 31px, rgba(148,163,184,0.35) 32px)',
                        backgroundSize: '100% 32px',
                      }} />
                    )}
                    {paperPattern === 'dots' && (
                      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-50" style={{
                        backgroundImage: darkPaper
                          ? 'radial-gradient(rgba(255,255,255,0.22) 1.2px, transparent 1.2px)'
                          : 'radial-gradient(rgba(100,116,139,0.35) 1.2px, transparent 1.2px)',
                        backgroundSize: '22px 22px',
                      }} />
                    )}

                    <div
                      ref={(el) => { editorRefs.current[idx] = el; }}
                      contentEditable={
                        mode !== 'handwriting' &&
                        !(mode === 'mixed' && drawActiveInMixed && isFocused)
                      }
                      suppressContentEditableWarning
                      onFocus={() => { setFocusedPageIndex(idx); setActivePageIndex(idx); }}
                      onMouseUp={() => {
                        const sel = window.getSelection();
                        const text = sel?.toString().trim() || '';
                        const el = editorRefs.current[idx];
                        if (text && el && sel?.anchorNode && el.contains(sel.anchorNode)) {
                          const clipped = text.slice(0, 4000);
                          lastNoteSelectionRef.current = clipped;
                          setNoteAiSelectedText(clipped);
                        } else if (sel?.isCollapsed) {
                          lastNoteSelectionRef.current = '';
                          setNoteAiSelectedText('');
                        }
                      }}
                      onKeyUp={() => {
                        const sel = window.getSelection();
                        const text = sel?.toString().trim() || '';
                        const el = editorRefs.current[idx];
                        if (text && el && sel?.anchorNode && el.contains(sel.anchorNode)) {
                          const clipped = text.slice(0, 4000);
                          lastNoteSelectionRef.current = clipped;
                          setNoteAiSelectedText(clipped);
                        }
                      }}
                      onInput={() => {
                        const capturedIdx = idx;
                        window.requestAnimationFrame(() => handleRichTextInput(capturedIdx));
                      }}
                      onPaste={(e) => handleEditorPaste(e, idx)}
                      onKeyDown={(e) => handleEditorKeyDown(e, idx)}
                      onChange={(e) => {
                        const target = e.target;
                        if (target instanceof HTMLInputElement && target.type === 'checkbox') {
                          if (target.checked) target.setAttribute('checked', 'checked');
                          else target.removeAttribute('checked');
                          handleRichTextInput(idx);
                        }
                      }}
                      aria-label={`Note text editor page ${idx + 1}`}
                      className={`notespace-richtext relative z-0 min-h-full p-8 sm:p-12 text-base leading-relaxed focus:outline-none ${
                        darkPaper ? 'text-slate-100' : 'text-slate-900'
                      } ${
                        mode === 'handwriting' || (mode === 'mixed' && drawActiveInMixed && isFocused)
                          ? 'select-none'
                          : ''
                      }`}
                    />

                    <NoteHandwritingLayer
                      active={pageDrawActive}
                      tool={drawTool}
                      color={strokeColor}
                      fillColor={shapeFillColor}
                      thickness={strokeSize}
                      strokes={page.strokes || []}
                      shapes={page.shapes || []}
                      width={PAPER_WIDTH}
                      height={PAPER_HEIGHT}
                      onAddStroke={handleAddStroke}
                      onDeleteStroke={handleDeleteStroke}
                      onAddShape={handleAddShape}
                      onUpdateShape={handleUpdateShape}
                      onDeleteShape={handleDeleteShape}
                    />
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={handleAddPage}
                style={{ width: Math.round(PAPER_WIDTH * zoom) }}
                className="flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white/50 dark:bg-slate-900/40 py-6 text-sm font-medium text-slate-500 dark:text-slate-400 hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
              >
                <Plus className="h-4 w-4" />
                <span>Add New Page</span>
              </button>
            </div>
          )}
        </div>

          {/* Floating Zoom Control Pill (stays anchored in corner across all modes & scroll positions) */}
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
              aria-label="Note zoom level"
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
              onClick={handleFitZoom}
              title="Fit whole page in view"
              aria-label="Fit whole page in view"
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Maximize2 className="h-3 w-3" />
              <span className="hidden sm:inline">Fit</span>
            </button>
          </div>
        </div>

        {/* Background Drawer (overlay sheet on mobile, side rail on md+) */}
        {bgPanelOpen && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/40 backdrop-blur-xs md:hidden"
              onClick={() => setBgPanelOpen(false)}
            />
            <aside className="fixed inset-y-0 right-0 z-40 w-80 max-w-[90vw] md:static md:z-auto md:w-72 md:max-w-none shrink-0 border-l border-slate-200/80 dark:border-slate-800 bg-[#FDFAF3] dark:bg-slate-900 p-4 overflow-y-auto shadow-2xl md:shadow-none">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="font-display text-sm font-semibold">Page Background</h2>
              <button type="button" onClick={() => setBgPanelOpen(false)} aria-label="Close background panel" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-[11px] text-slate-500 dark:text-slate-400">
              Applies to the focused page: <strong>{activePage.title}</strong>
            </p>
            <div className="mt-4 space-y-5">
              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">Background Color</p>
                <div className="grid grid-cols-5 gap-2">
                  {NOTE_BACKGROUND_PRESETS.map((preset) => (
                    <button key={preset.id} type="button" title={preset.label} onClick={() => updateActivePageMeta({ backgroundColor: preset.color })} className={`h-9 rounded-xl border transition-transform ${(activePage.backgroundColor || '#ffffff').toLowerCase() === preset.color.toLowerCase() ? 'ring-2 ring-indigo-600 ring-offset-1 dark:ring-offset-slate-900 scale-105' : 'hover:scale-105'}`} style={{ backgroundColor: preset.color, borderColor: preset.border }} />
                  ))}
                </div>
                <label className="mt-3 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                  <span>Custom Color</span>
                  <input type="color" value={activePage.backgroundColor || '#ffffff'} onChange={(e) => updateActivePageMeta({ backgroundColor: e.target.value })} className="h-7 w-10 cursor-pointer rounded-lg border border-slate-200 dark:border-slate-700 bg-transparent p-0" />
                </label>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">Paper Style</p>
                <div className="grid grid-cols-2 gap-2">
                  {(['none', 'grid', 'lined', 'dots'] as const).map((pattern) => (
                    <button key={pattern} type="button" onClick={() => updateActivePageMeta({ paperPattern: pattern })} className={`rounded-xl border px-3 py-2 text-xs font-medium capitalize transition-colors ${(activePage.paperPattern || 'grid') === pattern ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300' : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'}`}>
                      {pattern === 'none' ? 'Blank' : pattern}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <p className="text-xs font-medium text-slate-600 dark:text-slate-400 mb-2">Background Image</p>
                <button type="button" disabled={uploadingBgImage} onClick={() => bgImageInputRef.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 px-3 py-2.5 text-xs font-medium hover:border-indigo-500 hover:text-indigo-600">
                  <Wallpaper className="h-4 w-4" />
                  <span>{uploadingBgImage ? 'Uploading...' : 'Upload Background Image'}</span>
                </button>
                <input ref={bgImageInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleUploadBackgroundImage} />
                {activePage.backgroundImage && (
                  <div className="mt-3 space-y-2.5">
                    <div className="relative h-20 w-full overflow-hidden rounded-xl border border-slate-200 dark:border-slate-700">
                      <img src={activePage.backgroundImage} alt="Page background preview" className="h-full w-full object-cover" />
                    </div>
                    <label className="block text-xs text-slate-600 dark:text-slate-400">
                      <div className="flex justify-between mb-1">
                        <span>Image Opacity</span>
                        <span className="font-mono tabular-nums">{Math.round((activePage.backgroundOpacity ?? 0.35) * 100)}%</span>
                      </div>
                      <input type="range" min={0.1} max={1} step={0.05} value={activePage.backgroundOpacity ?? 0.35} onChange={(e) => updateActivePageMeta({ backgroundOpacity: Number(e.target.value) })} className="w-full accent-indigo-600" />
                    </label>
                    <button type="button" onClick={() => updateActivePageMeta({ backgroundImage: '' })} className="w-full rounded-xl border border-red-200 dark:border-red-900/50 px-3 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30">
                      Remove Background Image
                    </button>
                  </div>
                )}
              </div>
              {pages.length > 1 && (
                <button type="button" onClick={applyBackgroundToAllPages} className="w-full rounded-xl bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700">
                  Apply to All Pages ({pages.length})
                </button>
              )}
            </div>
            </aside>
          </>
        )}

        {/* AI Drawer (full-height sheet on mobile, side rail on md+) */}
        {aiPanelOpen && (
          <>
            <div
              className="fixed inset-0 z-30 bg-black/40 backdrop-blur-xs md:hidden"
              onClick={() => setAiPanelOpen(false)}
            />
            <aside className="fixed inset-0 z-40 md:static md:z-auto md:w-[430px] shrink-0 border-l border-slate-200/80 dark:border-slate-800 bg-[#FDFAF3] dark:bg-slate-900 flex flex-col min-h-0 shadow-2xl md:shadow-none">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 dark:border-slate-800 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Bot className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white truncate">
                  Notes AI Assistant
                </h2>
              </div>
              <button type="button" onClick={() => setAiPanelOpen(false)} aria-label="Close AI Studio" className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Chat vs Writing Tools tab bar */}
            <div className="grid grid-cols-2 gap-1 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-1.5 shrink-0">
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setAiDrawerTab('chat')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  aiDrawerTab === 'chat'
                    ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5" />
                <span>Chat with AI</span>
              </button>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setAiDrawerTab('studio')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  aiDrawerTab === 'studio'
                    ? 'bg-white dark:bg-slate-800 text-indigo-600 dark:text-indigo-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                <Wand2 className="h-3.5 w-3.5" />
                <span>Tools &amp; Quiz</span>
              </button>
            </div>

            {aiDrawerTab === 'chat' ? (
              <div className="flex-1 min-h-0">
                <AIAssistant
                  embedded
                  hideInternalHeader
                  hideScopeBar
                  hideQuickActions
                  hideStarterPrompts
                  defaultContextMode="saved_notes"
                  activeNoteId={id}
                  selectedText={noteAiSelectedText}
                  onClearSelectedText={() => {
                    setNoteAiSelectedText('');
                    lastNoteSelectionRef.current = '';
                  }}
                  starterPrompts={[]}
                />
              </div>
            ) : (
              <>
                <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 space-y-2 shrink-0">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">Runs on focused page: <strong>{activePage.title}</strong>. Works with typed text and drawn handwriting.</p>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button type="button" disabled={aiBusy} onMouseDown={(e) => e.preventDefault()} onClick={() => void handleRunNoteAiAction('improve_writing')} className="rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 disabled:opacity-50">Improve Writing</button>
                    <button type="button" disabled={aiBusy} onMouseDown={(e) => e.preventDefault()} onClick={() => void handleRunNoteAiAction('summarize_notes')} className="rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 disabled:opacity-50">Summarize Notes</button>
                    <button type="button" disabled={aiBusy} onMouseDown={(e) => e.preventDefault()} onClick={() => void handleRunNoteAiAction('explain_content')} className="rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 disabled:opacity-50">Explain Selection</button>
                    <button type="button" disabled={aiBusy} onMouseDown={(e) => e.preventDefault()} onClick={() => void handleRunNoteAiAction('generate_examples')} className="rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-left text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/30 disabled:opacity-50">Generate Examples</button>
                  </div>
                  <button type="button" disabled={aiBusy} onMouseDown={(e) => e.preventDefault()} onClick={() => void handleConvertNotesToQuiz()} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/60 dark:bg-indigo-950/30 px-3 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/50 disabled:opacity-50">
                    <GraduationCap className="h-3.5 w-3.5" />
                    <span>Convert Notes into Quiz</span>
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
                  {aiBusy && (
                    <div className="flex items-center justify-center gap-2 py-12 text-xs text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                      <span>Generating {aiModeTitle || 'content'}...</span>
                    </div>
                  )}
                  {!aiBusy && aiError && (
                    <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300">
                      <p className="font-semibold">AI request failed</p>
                      <p className="mt-1 leading-relaxed">{aiError}</p>
                    </div>
                  )}
                  {!aiBusy && aiDraftMarkdown && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">{aiModeTitle} Preview</span>
                        <button type="button" onClick={() => setAiDraftMarkdown('')} className="text-[11px] text-slate-400 hover:text-slate-600">Clear</button>
                      </div>
                      <input type="text" value={aiDraftTitle} onChange={(e) => setAiDraftTitle(e.target.value)} aria-label="Draft title" className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium focus:border-indigo-500 focus:outline-none" />
                      <textarea rows={12} value={aiDraftMarkdown} onChange={(e) => setAiDraftMarkdown(e.target.value)} aria-label="Editable AI draft" className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs font-mono leading-relaxed focus:border-indigo-500 focus:outline-none" />
                      <div className="grid grid-cols-2 gap-1.5">
                        <button type="button" onClick={() => handleApplyAiToPage('append')} className="inline-flex items-center justify-center gap-1 rounded-xl bg-indigo-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700">
                          <Plus className="h-3.5 w-3.5" />
                          <span>Insert</span>
                        </button>
                        <button type="button" onClick={() => handleApplyAiToPage('replace')} className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
                          <RefreshCw className="h-3.5 w-3.5" />
                          <span>Replace Page</span>
                        </button>
                      </div>
                      <button type="button" onClick={() => void handleSaveAiAsNewNote()} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800">
                        <NotebookPen className="h-3.5 w-3.5" />
                        <span>Save as New Note</span>
                      </button>
                    </div>
                  )}
                  {!aiBusy && aiQuiz && (
                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-slate-900 dark:text-white truncate">{aiQuiz.title}</span>
                        <span className="text-xs font-mono tabular-nums text-indigo-600 dark:text-indigo-400">{aiQuiz.score}/{aiQuiz.totalQuestions}</span>
                      </div>
                      {aiQuiz.questions.map((q, idx) => (
                        <div key={q.id} className="rounded-xl border border-slate-200 dark:border-slate-800 p-2.5 space-y-2">
                          <p className="text-xs font-medium text-slate-900 dark:text-slate-100">{idx + 1}. {q.question}</p>
                          {q.type === 'mcq' && q.options.length > 0 ? (
                            <div className="space-y-1">
                              {q.options.map((opt) => (
                                <button key={opt} type="button" onClick={() => setAiQuizAnswers((prev) => ({ ...prev, [q.id]: opt }))} className={`w-full rounded-lg border px-2 py-1.5 text-left text-[11px] ${(aiQuizAnswers[q.id] || '') === opt ? 'border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 font-medium text-indigo-700 dark:text-indigo-200' : 'border-slate-200 dark:border-slate-700'}`}>
                                  {opt}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <textarea rows={2} value={aiQuizAnswers[q.id] || ''} onChange={(e) => setAiQuizAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))} placeholder="Your answer..." className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2 text-[11px]" />
                          )}
                          {q.feedback && (
                            <p className={`text-[11px] rounded-lg px-2 py-1.5 ${q.isCorrect ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300' : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'}`}>{q.feedback}</p>
                          )}
                        </div>
                      ))}
                      <button type="button" disabled={evaluatingNoteQuiz} onClick={handleEvaluateNoteQuiz} className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>{evaluatingNoteQuiz ? 'Checking...' : 'Check Answers'}</span>
                      </button>
                    </div>
                  )}
                  {!aiBusy && !aiError && !aiDraftMarkdown && !aiQuiz && (
                    <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-5 text-center">
                      <Bot className="mx-auto h-6 w-6 text-slate-400" />
                      <p className="mt-2 text-xs font-medium text-slate-600 dark:text-slate-300">Choose an AI action above</p>
                      <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">You can review and edit AI output before inserting it into your note.</p>
                    </div>
                  )}
                </div>
              </>
            )}
            </aside>
          </>
        )}
      </div>

      <ConfirmDialog
        open={deleteConfirm}
        title="Move Note to Trash?"
        description={`"${title}" will be moved to Trash. You can restore it anytime from the Trash view.`}
        confirmLabel="Move to Trash"
        destructive
        onConfirm={handleMoveToTrash}
        onCancel={() => setDeleteConfirm(false)}
      />
    </div>
  );
}