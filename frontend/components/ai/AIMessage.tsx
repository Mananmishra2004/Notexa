import { useState } from 'react';
import { Bot, ChevronDown, ChevronUp, Wrench } from 'lucide-react';
import { AIResponse } from './AIResponse';
import { SourceReference } from './SourceReference';
import type { AIChatMessage, AISourceReference } from '../../types';

interface AIMessageProps {
  message: AIChatMessage;
  isLastAssistant?: boolean;
  onRegenerate?: () => void;
  onSelectSource?: (source: AISourceReference) => void;
}

export function AIMessage({
  message,
  isLastAssistant,
  onRegenerate,
  onSelectSource,
}: AIMessageProps) {
  const [toolsExpanded, setToolsExpanded] = useState(false);

  if (message.role === 'user') {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-indigo-600 px-4 py-2.5 text-sm text-white shadow-xs whitespace-pre-wrap leading-relaxed">
          {message.content}
        </div>
      </div>
    );
  }

  const toolSteps = message.toolSteps || [];
  const sources = message.sources || [];

  return (
    <div className="flex items-start gap-3">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-200 dark:border-indigo-900/60 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400">
        <Bot className="h-4 w-4" />
      </div>

      <div className="flex-1 min-w-0 rounded-2xl rounded-tl-sm border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-3.5 shadow-xs">
        {toolSteps.length > 0 && (
          <div className="mb-2.5">
            <button
              type="button"
              onClick={() => setToolsExpanded((prev) => !prev)}
              className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            >
              <Wrench className="h-3 w-3" />
              <span>Steps ({toolSteps.length})</span>
              {toolsExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>
            {toolsExpanded && (
              <ul className="mt-1.5 space-y-1 rounded-xl bg-slate-50 dark:bg-slate-950 px-3 py-2 text-[11px] font-mono text-slate-600 dark:text-slate-300">
                {toolSteps.map((step, idx) => (
                  <li key={`${step}-${idx}`}>{step}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <AIResponse
          content={message.content}
          onRegenerate={isLastAssistant ? onRegenerate : undefined}
        />

        <SourceReference sources={sources} onSelectSource={onSelectSource} />
      </div>
    </div>
  );
}
