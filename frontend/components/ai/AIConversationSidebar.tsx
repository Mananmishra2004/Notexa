import { useState } from 'react';
import { Plus, MessageSquare, Pencil, Trash2, Check, X } from 'lucide-react';
import type { AIConversationSummary } from '../../types';

interface AIConversationSidebarProps {
  conversations: AIConversationSummary[];
  activeId?: string;
  loading?: boolean;
  onSelect: (id: string) => void;
  onNewChat: () => void;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function AIConversationSidebar({
  conversations,
  activeId,
  loading,
  onSelect,
  onNewChat,
  onRename,
  onDelete,
}: AIConversationSidebarProps) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');

  const startEdit = (conv: AIConversationSummary) => {
    setEditingId(conv.id);
    setDraftTitle(conv.title);
  };

  const commitEdit = async (id: string) => {
    const trimmed = draftTitle.trim();
    if (!trimmed) {
      setEditingId(null);
      return;
    }
    await onRename(id, trimmed);
    setEditingId(null);
  };

  return (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800">
      <div className="p-3 border-b border-slate-100 dark:border-slate-800">
        <button
          type="button"
          onClick={onNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>New Chat</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-1">
        {loading ? (
          <div className="space-y-2 p-1">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800 animate-pulse" />
            ))}
          </div>
        ) : conversations.length === 0 ? (
          <div className="px-3 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
            No saved chats yet. Start a conversation below.
          </div>
        ) : (
          conversations.map((conv) => {
            const active = conv.id === activeId;
            const editing = editingId === conv.id;

            return (
              <div
                key={conv.id}
                className={`group rounded-xl border px-2.5 py-2 transition-colors ${
                  active
                    ? 'border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/70 dark:bg-indigo-950/30'
                    : 'border-transparent hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                {editing ? (
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      value={draftTitle}
                      onChange={(e) => setDraftTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') void commitEdit(conv.id);
                        if (e.key === 'Escape') setEditingId(null);
                      }}
                      autoFocus
                      aria-label="Rename conversation"
                      className="flex-1 min-w-0 rounded-lg border border-indigo-400 bg-white dark:bg-slate-950 px-2 py-1 text-xs focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => void commitEdit(conv.id)}
                      aria-label="Save title"
                      className="p-1 text-emerald-600 hover:bg-emerald-50 rounded"
                    >
                      <Check className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      aria-label="Cancel rename"
                      className="p-1 text-slate-400 hover:bg-slate-100 rounded"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelect(conv.id)}
                      className="flex items-start gap-2 flex-1 min-w-0 text-left"
                    >
                      <MessageSquare
                        className={`h-3.5 w-3.5 mt-0.5 shrink-0 ${
                          active ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-400'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {conv.title}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                          {conv.messageCount} msgs · {conv.contextMode.replace('_', ' ')}
                        </p>
                      </div>
                    </button>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                      <button
                        type="button"
                        onClick={() => startEdit(conv)}
                        aria-label="Rename conversation"
                        className="rounded p-1 text-slate-400 hover:bg-white dark:hover:bg-slate-800 hover:text-slate-700"
                      >
                        <Pencil className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDelete(conv.id)}
                        aria-label="Delete conversation"
                        className="rounded p-1 text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
