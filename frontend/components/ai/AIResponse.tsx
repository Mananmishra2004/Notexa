import { useState, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import hljs from 'highlight.js';
import { Check, Copy, RefreshCw, NotebookPen } from 'lucide-react';

interface HighlightNode {
  scope?: string;
  children?: Array<string | HighlightNode>;
}

const SCOPE_CLASSES: Record<string, string> = {
  keyword: 'text-indigo-300 font-medium',
  built_in: 'text-sky-300',
  type: 'text-teal-300',
  literal: 'text-amber-300',
  number: 'text-amber-300',
  string: 'text-emerald-300',
  regexp: 'text-rose-300',
  comment: 'text-slate-400 italic',
  title: 'text-sky-200 font-medium',
  'title.function': 'text-sky-200 font-medium',
  'title.class': 'text-amber-200 font-medium',
  params: 'text-slate-200',
  attr: 'text-sky-300',
  variable: 'text-rose-200',
  property: 'text-sky-200',
  operator: 'text-slate-300',
  punctuation: 'text-slate-400',
};

function renderHighlightNodes(nodes: Array<string | HighlightNode>, keyPrefix: string): ReactNode[] {
  return nodes.map((child, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (typeof child === 'string') return child;
    const cls = child.scope ? SCOPE_CLASSES[child.scope] || '' : '';
    const inner = Array.isArray(child.children)
      ? renderHighlightNodes(child.children, key)
      : null;
    return (
      <span key={key} className={cls}>
        {inner}
      </span>
    );
  });
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  let renderedTokens: ReactNode = code;
  try {
    const validLang = language && hljs.getLanguage(language) ? language : '';
    const result = validLang
      ? hljs.highlight(code, { language: validLang, ignoreIllegals: true })
      : hljs.highlightAuto(code);
    const root = (result as unknown as { _emitter?: { rootNode?: HighlightNode } })._emitter?.rootNode;
    if (root?.children) {
      renderedTokens = renderHighlightNodes(root.children, 'hl');
    }
  } catch {
    renderedTokens = code;
  }

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-slate-800 bg-[#211A22] text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-1.5 text-[11px] text-slate-400">
        <span className="font-mono">{language || 'code'}</span>
        <button
          type="button"
          onClick={handleCopyCode}
          className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 text-xs leading-relaxed font-mono">
        <code>{renderedTokens}</code>
      </pre>
    </div>
  );
}

interface AIResponseProps {
  content: string;
  streaming?: boolean;
  onRegenerate?: () => void;
  onSaveAsNote?: (content: string) => void;
}

export function AIResponse({ content, streaming, onRegenerate, onSaveAsNote }: AIResponseProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          h1: ({ children }) => (
            <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white mt-3 mb-2">
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white mt-3 mb-1.5">
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white mt-2.5 mb-1">
              {children}
            </h3>
          ),
          p: ({ children }) => <p className="my-2">{children}</p>,
          ul: ({ children }) => <ul className="list-disc pl-5 my-2 space-y-1">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal pl-5 my-2 space-y-1">{children}</ol>,
          li: ({ children }) => <li className="leading-relaxed">{children}</li>,
          blockquote: ({ children }) => (
            <blockquote className="my-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-3.5 py-2 text-slate-600 dark:text-slate-300">
              {children}
            </blockquote>
          ),
          table: ({ children }) => (
            <div className="my-3 overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-700">
              <table className="w-full text-left text-xs">{children}</table>
            </div>
          ),
          th: ({ children }) => (
            <th className="border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 font-semibold">
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td className="border-b border-slate-100 dark:border-slate-800 px-3 py-2 align-top">
              {children}
            </td>
          ),
          code: ({ className, children, ...props }) => {
            const match = /language-([\w-]+)/.exec(className || '');
            const text = String(children || '').replace(/\n$/, '');
            const isBlock = Boolean(match) || text.includes('\n');
            if (!isBlock) {
              return (
                <code
                  className="rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.5 font-mono text-xs text-indigo-700 dark:text-indigo-300"
                  {...props}
                >
                  {children}
                </code>
              );
            }
            return <CodeBlock language={match?.[1] || ''} code={text} />;
          },
        }}
      >
        {content || ''}
      </ReactMarkdown>

      {!streaming && content && (
        <div className="mt-3 flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>

          {onRegenerate && (
            <button
              type="button"
              onClick={onRegenerate}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Regenerate</span>
            </button>
          )}

          {onSaveAsNote && (
            <button
              type="button"
              onClick={() => onSaveAsNote(content)}
              className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors"
            >
              <NotebookPen className="h-3.5 w-3.5" />
              <span>Save to Notes</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}
