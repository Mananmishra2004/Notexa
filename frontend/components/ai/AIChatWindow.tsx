import { useEffect, useRef } from 'react';
import { Bot } from 'lucide-react';
import { AIMessage } from './AIMessage';
import { AIResponse } from './AIResponse';
import { SourceReference } from './SourceReference';
import { AITypingIndicator } from './AITypingIndicator';
import type { AIChatMessage, AISourceReference } from '../../types';

interface AIChatWindowProps {
  messages: AIChatMessage[];
  isStreaming: boolean;
  streamingStatus: string;
  streamingText: string;
  streamingSources: AISourceReference[];
  starterPrompts?: string[];
  onSelectStarterPrompt?: (prompt: string) => void;
  onRegenerateLast?: () => void;
  onSelectSource?: (source: AISourceReference) => void;
}

const DEFAULT_PROMPTS = [
  'Summarize my uploaded PDF with key takeaways and page citations.',
  'Generate 5 practice questions from my active PDF.',
  'Create multiple-choice questions on the main concepts in my PDFs.',
  'Let us chat about the key topics in my documents.',
];

export function AIChatWindow({
  messages,
  isStreaming,
  streamingStatus,
  streamingText,
  streamingSources,
  starterPrompts = DEFAULT_PROMPTS,
  onSelectStarterPrompt,
  onRegenerateLast,
  onSelectSource,
}: AIChatWindowProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, streamingText, isStreaming]);

  const lastAssistantIdx = (() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant') return i;
    }
    return -1;
  })();

  if (messages.length === 0 && !isStreaming) {
    return (
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col items-center justify-center">
        <div className="max-w-lg w-full text-center space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400">
            <Bot className="h-6 w-6" />
          </div>
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Notexa AI Chat
            </h3>
            <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
              Summarize PDFs, generate practice questions, and chat with AI grounded in your documents.
            </p>
          </div>

          {onSelectStarterPrompt && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 text-left">
              {starterPrompts.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSelectStarterPrompt(prompt)}
                  className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-indigo-500 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/20 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
      {messages.map((msg, idx) => (
        <AIMessage
          key={msg.id}
          message={msg}
          isLastAssistant={idx === lastAssistantIdx && !isStreaming}
          onRegenerate={onRegenerateLast}
          onSelectSource={onSelectSource}
        />
      ))}

      {isStreaming && (
        <div className="flex items-start gap-3">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
            <Bot className="h-4 w-4" />
          </div>
          <div className="flex-1 min-w-0 space-y-2.5">
            <AITypingIndicator statusText={streamingStatus} />
            {(streamingText || streamingSources.length > 0) && (
              <div className="rounded-2xl rounded-tl-sm border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3.5 shadow-xs">
                {streamingText && <AIResponse content={streamingText} streaming />}
                <SourceReference sources={streamingSources} onSelectSource={onSelectSource} />
              </div>
            )}
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
