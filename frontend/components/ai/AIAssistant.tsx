import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileText,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  X,
} from 'lucide-react';
import { aiApi } from '../../services/aiApi';
import { useToast } from '../../context/ToastContext';
import { getErrorMessage } from '../../utils/format';
import { AIConversationSidebar } from './AIConversationSidebar';
import { AIChatWindow } from './AIChatWindow';
import { AIChatInput } from './AIChatInput';
import { PDFContextSelector, parsePageRangeInput } from './PDFContextSelector';
import type {
  AIChatMessage,
  AIConversationSummary,
  AIContextMode,
  AISourceReference,
  NoteDocument,
  PdfDocument,
} from '../../types';

export interface ExternalAIPrompt {
  id: number;
  text: string;
  contextMode?: AIContextMode;
  selectedPages?: number[];
  selectedText?: string;
}

interface AIAssistantProps {
  embedded?: boolean;
  hideInternalHeader?: boolean;
  hideScopeBar?: boolean;
  hideQuickActions?: boolean;
  hideStarterPrompts?: boolean;
  defaultContextMode?: AIContextMode;
  activePdfId?: string;
  activePdfTitle?: string;
  activeNoteId?: string;
  currentPage?: number;
  selectedText?: string;
  onClearSelectedText?: () => void;
  pdfs?: PdfDocument[];
  externalPrompt?: ExternalAIPrompt | null;
  starterPrompts?: string[];
  onJumpToPage?: (pageNumber: number) => void;
  onPdfMutated?: (pdf: PdfDocument) => void;
  onNoteSaved?: (note: NoteDocument) => void;
}

export function AIAssistant({
  embedded = false,
  hideInternalHeader = false,
  hideScopeBar = false,
  hideQuickActions = false,
  hideStarterPrompts = false,
  defaultContextMode = 'all_pdfs',
  activePdfId: propPdfId,
  activePdfTitle,
  activeNoteId,
  currentPage,
  selectedText,
  onClearSelectedText,
  pdfs = [],
  externalPrompt,
  starterPrompts,
  onJumpToPage,
}: AIAssistantProps) {
  const navigate = useNavigate();
  const { showToast } = useToast();

  const [conversations, setConversations] = useState<AIConversationSummary[]>([]);
  const [loadingConvs, setLoadingConvs] = useState(true);
  const [activeConversationId, setActiveConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<AIChatMessage[]>([]);
  const [historyOpen, setHistoryOpen] = useState(
    () => !embedded && (typeof window === 'undefined' || window.innerWidth >= 768)
  );

  const [contextMode, setContextMode] = useState<AIContextMode>(defaultContextMode);
  const [selectedPdfId, setSelectedPdfId] = useState<string>(propPdfId || '');
  const [selectedPagesInput, setSelectedPagesInput] = useState<string>(
    currentPage ? String(currentPage) : ''
  );

  const [isStreaming, setIsStreaming] = useState(false);
  const [streamingStatus, setStreamingStatus] = useState('');
  const [streamingText, setStreamingText] = useState('');
  const [streamingSources, setStreamingSources] = useState<AISourceReference[]>([]);

  const abortRef = useRef<AbortController | null>(null);
  const lastHandledPromptIdRef = useRef<number>(0);

  const effectivePdfId = selectedPdfId || propPdfId || '';

  useEffect(() => {
    if (propPdfId) {
      setSelectedPdfId(propPdfId);
    }
  }, [propPdfId]);

  useEffect(() => {
    if (currentPage && contextMode === 'selected_pages' && !selectedPagesInput) {
      setSelectedPagesInput(String(currentPage));
    }
  }, [currentPage, contextMode, selectedPagesInput]);

  const loadConversationList = useCallback(async () => {
    setLoadingConvs(true);
    try {
      const list = await aiApi.listConversations();
      setConversations(list);
      if (!embedded && !activeConversationId && list.length > 0 && !propPdfId) {
        const latest = await aiApi.getConversation(list[0].id);
        setActiveConversationId(latest.id);
        setMessages(latest.messages || []);
      }
    } catch {
      // ignore initial list failure
    } finally {
      setLoadingConvs(false);
    }
  }, [embedded, propPdfId]);

  useEffect(() => {
    void loadConversationList();
  }, [loadConversationList]);

  const handleSelectConversation = async (id: string) => {
    try {
      const conv = await aiApi.getConversation(id);
      setActiveConversationId(conv.id);
      setMessages(conv.messages || []);
      if (conv.contextMode) setContextMode(conv.contextMode);
      if (conv.activePdfId && !propPdfId) setSelectedPdfId(conv.activePdfId);
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to load conversation.'), 'error');
    }
  };

  const handleNewChat = () => {
    abortRef.current?.abort();
    setActiveConversationId(undefined);
    setMessages([]);
    setStreamingText('');
    setStreamingSources([]);
    setStreamingStatus('');
    setIsStreaming(false);
  };

  const handleRenameConversation = async (id: string, title: string) => {
    try {
      await aiApi.renameConversation(id, title);
      setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to rename conversation.'), 'error');
    }
  };

  const handleDeleteConversation = async (id: string) => {
    try {
      await aiApi.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        handleNewChat();
      }
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete conversation.'), 'error');
    }
  };

  const sendMessage = useCallback(
    async (
      text: string,
      opts?: {
        regenerate?: boolean;
        overrideMode?: AIContextMode;
        overridePages?: number[];
        overrideSelectedText?: string;
      }
    ) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const modeToUse = opts?.overrideMode || contextMode;
      const pagesToUse =
        opts?.overridePages && opts.overridePages.length > 0
          ? opts.overridePages
          : modeToUse === 'selected_pages'
          ? parsePageRangeInput(selectedPagesInput)
          : undefined;
      const pdfIdToUse = effectivePdfId || undefined;
      const selectedTextToUse =
        opts?.overrideSelectedText !== undefined
          ? opts.overrideSelectedText || undefined
          : selectedText?.trim() || undefined;

      if (!opts?.regenerate) {
        const tempUserMsg: AIChatMessage = {
          id: `temp_user_${Date.now()}`,
          role: 'user',
          content: trimmed,
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, tempUserMsg]);
      } else {
        setMessages((prev) => {
          const copy = [...prev];
          if (copy.length > 0 && copy[copy.length - 1].role === 'assistant') {
            copy.pop();
          }
          return copy;
        });
      }

      setIsStreaming(true);
      setStreamingStatus('Thinking with Notexa AI...');
      setStreamingText('');
      setStreamingSources([]);

      try {
        await aiApi.streamChat({
          conversationId: activeConversationId,
          message: trimmed,
          contextMode: modeToUse,
          pdfId: pdfIdToUse,
          selectedPages: pagesToUse,
          selectedText: selectedTextToUse,
          noteId: activeNoteId || undefined,
          regenerate: opts?.regenerate,
          signal: controller.signal,
          onConversation: (conv) => {
            setActiveConversationId(conv.id);
          },
          onStatus: (status) => {
            setStreamingStatus(status);
          },
          onSources: (sources) => {
            setStreamingSources(sources);
          },
          onDelta: (delta) => {
            setStreamingText((prev) => prev + delta);
          },
          onDone: (payload) => {
            setActiveConversationId(payload.conversation.id);
            setMessages(payload.conversation.messages || []);
            setIsStreaming(false);
            setStreamingText('');
            setStreamingSources([]);
            setStreamingStatus('');
            void aiApi.listConversations().then(setConversations).catch(() => {});
          },
          onError: (errMessage) => {
            setIsStreaming(false);
            setStreamingStatus('');
            showToast(errMessage || 'AI request failed.', 'error');
          },
        });
      } catch (err) {
        if ((err as { name?: string })?.name !== 'AbortError') {
          showToast(getErrorMessage(err, 'AI Assistant connection interrupted.'), 'error');
        }
        setIsStreaming(false);
        setStreamingStatus('');
      }
    },
    [
      activeConversationId,
      activeNoteId,
      contextMode,
      effectivePdfId,
      selectedPagesInput,
      selectedText,
      showToast,
    ]
  );

  useEffect(() => {
    if (!externalPrompt || externalPrompt.id === lastHandledPromptIdRef.current) return;
    lastHandledPromptIdRef.current = externalPrompt.id;
    if (externalPrompt.contextMode) {
      setContextMode(externalPrompt.contextMode);
    }
    if (externalPrompt.selectedPages && externalPrompt.selectedPages.length > 0) {
      setSelectedPagesInput(externalPrompt.selectedPages.join(', '));
    }
    void sendMessage(externalPrompt.text, {
      overrideMode: externalPrompt.contextMode,
      overridePages: externalPrompt.selectedPages,
      overrideSelectedText: externalPrompt.selectedText,
    });
  }, [externalPrompt, sendMessage]);

  const handleStopStreaming = () => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setStreamingStatus('');
  };

  const handleRegenerateLast = () => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'user') {
        void sendMessage(messages[i].content, { regenerate: true });
        return;
      }
    }
  };

  const handleSelectSource = (src: AISourceReference) => {
    if (onJumpToPage && src.pdfId === effectivePdfId) {
      onJumpToPage(src.pageNumber);
    } else if (src.pdfId) {
      navigate(`/pdfs/${src.pdfId}?page=${src.pageNumber}`);
    }
  };

  // Feature 1: PDF Summarizer
  const handleSummarizePdf = () => {
    const mode: AIContextMode = effectivePdfId ? 'current_pdf' : 'all_pdfs';
    setContextMode(mode);
    const prompt = effectivePdfId
      ? 'Summarize this PDF clearly with an overview, key takeaways, important concepts, and page citations.'
      : 'Summarize my uploaded PDFs with key takeaways and page citations.';
    void sendMessage(prompt, { overrideMode: mode });
  };

  return (
    <div className="relative flex h-full min-h-0 overflow-hidden bg-[#F7EEDB] dark:bg-[#1A161C]">
      {historyOpen && !hideScopeBar && (
        <>
          <div
            className="fixed inset-0 z-30 bg-black/40 backdrop-blur-xs md:hidden"
            onClick={() => setHistoryOpen(false)}
          />
          <aside
            className={`fixed inset-y-0 left-0 z-40 w-72 max-w-[82vw] md:static md:z-auto md:max-w-none shrink-0 h-full shadow-xl md:shadow-none ${
              embedded ? 'md:w-56' : 'md:w-64'
            }`}
          >
            <AIConversationSidebar
              conversations={conversations}
              activeId={activeConversationId}
              loading={loadingConvs}
              onSelect={(id) => {
                void handleSelectConversation(id);
                if (window.innerWidth < 768) setHistoryOpen(false);
              }}
              onNewChat={() => {
                handleNewChat();
                if (window.innerWidth < 768) setHistoryOpen(false);
              }}
              onRename={handleRenameConversation}
              onDelete={handleDeleteConversation}
            />
          </aside>
        </>
      )}

      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        {/* Top Context Selector Strip — hidden when hideScopeBar is true */}
        {!hideScopeBar && (
          <div className="border-b border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 flex items-start justify-between gap-2 shrink-0">
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setHistoryOpen((prev) => !prev)}
                title={historyOpen ? 'Hide chat history' : 'Show chat history'}
                aria-label="Toggle conversation history"
                className="mt-0.5 rounded-xl border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
              >
                {historyOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
              </button>

              <div className="min-w-0 flex-1">
                <PDFContextSelector
                  contextMode={contextMode}
                  onContextModeChange={setContextMode}
                  pdfs={pdfs}
                  activePdfId={effectivePdfId}
                  activePdfTitle={activePdfTitle}
                  onActivePdfChange={setSelectedPdfId}
                  selectedPagesInput={selectedPagesInput}
                  onSelectedPagesInputChange={setSelectedPagesInput}
                  currentPage={currentPage}
                  compact={embedded}
                />
              </div>
            </div>

            {!historyOpen && (
              <button
                type="button"
                onClick={handleNewChat}
                title="New Chat"
                className="mt-0.5 inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New</span>
              </button>
            )}
          </div>
        )}

        {/* Quick Action Bar — hidden when hideQuickActions is true */}
        {!hideQuickActions && (
          <div className="border-b border-slate-200/70 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 px-3.5 py-2 flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              disabled={isStreaming}
              onClick={handleSummarizePdf}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <FileText className="h-3.5 w-3.5 text-indigo-500" />
              <span>Summarize PDF</span>
            </button>

            <button
              type="button"
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-600 bg-indigo-50 dark:bg-indigo-950/40 px-2.5 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 whitespace-nowrap"
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Chat with AI</span>
            </button>
          </div>
        )}

        <AIChatWindow
          messages={messages}
          isStreaming={isStreaming}
          streamingStatus={streamingStatus}
          streamingText={streamingText}
          streamingSources={streamingSources}
          starterPrompts={hideStarterPrompts ? [] : starterPrompts}
          onSelectStarterPrompt={(prompt) => void sendMessage(prompt)}
          onRegenerateLast={handleRegenerateLast}
          onSelectSource={onJumpToPage ? handleSelectSource : undefined}
        />

        <div className="border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shrink-0 space-y-2">
          {selectedText && selectedText.trim() && (
            <div className="flex items-start justify-between gap-2 rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50/70 dark:bg-indigo-950/30 px-2.5 py-1.5 text-[11px] text-indigo-800 dark:text-indigo-200">
              <span className="line-clamp-2 min-w-0">
                <strong className="font-semibold">Selected text: </strong>
                {selectedText.trim()}
              </span>
              {onClearSelectedText && (
                <button
                  type="button"
                  onClick={onClearSelectedText}
                  aria-label="Clear selected text"
                  className="rounded p-0.5 text-indigo-500 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 shrink-0"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          )}
          <AIChatInput
            onSend={(msg) => void sendMessage(msg)}
            onStop={handleStopStreaming}
            isStreaming={isStreaming}
          />
        </div>
      </div>
    </div>
  );
}