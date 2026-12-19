import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  NotebookPen,
  Search,
  Star,
  Plus,
  Copy,
  Pencil,
  Trash2,
  LayoutGrid,
  List,
} from 'lucide-react';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { noteApi } from '../services/api';
import { useToast } from '../context/ToastContext';
import { formatDate, getErrorMessage } from '../utils/format';
import { RenameDialog } from '../components/RenameDialog';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { EmptyState } from '../components/EmptyState';
import { CardGridSkeleton, ListRowsSkeleton } from '../components/LoadingSkeleton';
import { NoteCoverBanner, getPresetBorderForHex, isDarkHex } from '../components/NoteCoverBanner';
import type { NoteDocument } from '../types';

type NoteTab = 'all' | 'typing' | 'handwriting' | 'favorites';

export function NotesPage() {
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [notes, setNotes] = useState<NoteDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState(() => searchParams.get('q') || '');
  const [sort, setSort] = useState<'newest' | 'oldest' | 'name'>('newest');
  const [activeTab, setActiveTab] = useState<NoteTab>('all');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [creating, setCreating] = useState(false);

  const [renameTarget, setRenameTarget] = useState<NoteDocument | null>(null);
  const [trashTarget, setTrashTarget] = useState<NoteDocument | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const loadNotes = useCallback(async () => {
    setLoading(true);
    try {
      const res = await noteApi.list({
        search,
        sort,
        filter: activeTab === 'favorites' ? 'favorites' : 'active',
        limit: 50,
      });
      setNotes(res.notes);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load notes.'), 'error');
    } finally {
      setLoading(false);
    }
  }, [search, sort, activeTab, showToast]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadNotes();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadNotes]);

  const displayedNotes = notes.filter((n) => {
    if (activeTab === 'typing') return n.mode === 'typing' || n.mode === 'mixed';
    if (activeTab === 'handwriting') return n.mode === 'handwriting';
    return true;
  });

  const handleCreateNote = async () => {
    setCreating(true);
    try {
      const mode = activeTab === 'handwriting' ? 'handwriting' : activeTab === 'typing' ? 'typing' : 'mixed';
      const created = await noteApi.create({
        title: mode === 'handwriting' ? 'Untitled Sketch Board' : 'Untitled Note',
        mode,
      });
      navigate(`/notes/${created.id}`);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to create note.'), 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleToggleFavorite = async (note: NoteDocument) => {
    try {
      const updated = await noteApi.update(note.id, { isFavorite: !note.isFavorite });
      setNotes((prev) => {
        const next = prev.map((n) => (n.id === note.id ? updated : n));
        return activeTab === 'favorites' ? next.filter((n) => n.isFavorite) : next;
      });
      showToast(updated.isFavorite ? 'Added to favorites.' : 'Removed from favorites.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to update favorite status.'), 'error');
    }
  };

  const handleDuplicate = async (note: NoteDocument) => {
    try {
      const copy = await noteApi.duplicate(note.id);
      setNotes((prev) => [copy, ...prev]);
      showToast('Note duplicated.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Unable to duplicate note.'), 'error');
    }
  };

  const handleRename = async (nextTitle: string) => {
    if (!renameTarget) return;
    setBusyAction(true);
    try {
      const updated = await noteApi.update(renameTarget.id, { title: nextTitle });
      setNotes((prev) => prev.map((n) => (n.id === renameTarget.id ? updated : n)));
      setRenameTarget(null);
      showToast('Note renamed.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to rename note.'), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleMoveToTrash = async () => {
    if (!trashTarget) return;
    setBusyAction(true);
    try {
      await noteApi.update(trashTarget.id, { isDeleted: true });
      setNotes((prev) => prev.filter((n) => n.id !== trashTarget.id));
      setTrashTarget(null);
      showToast('Note moved to Trash.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete note.'), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const tabs: Array<{ id: NoteTab; label: string }> = [
    { id: 'all', label: 'All Notes' },
    { id: 'typing', label: 'Typed & Mixed' },
    { id: 'handwriting', label: 'Whiteboards' },
    { id: 'favorites', label: 'Favorites' },
  ];

  return (
    <WorkspaceLayout
      title="My Notes"
      subtitle="Colorful pastel notebooks, checklists, and whiteboard sketches"
      searchValue={search}
      onSearchChange={setSearch}
      searchPlaceholder="Search notes by title or content..."
    >
      {/* Underline Filter Tabs + Sort & View Bar */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200/80 dark:border-slate-800">
        <div className="flex items-center gap-6 overflow-x-auto no-scrollbar">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`border-b-2 pb-3 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === tab.id
                  ? 'border-indigo-600 dark:border-indigo-400 text-slate-900 dark:text-white font-semibold'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2.5 flex-wrap pb-2.5">
          <div className="md:hidden relative flex-1 min-w-[200px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3.5 py-2 text-sm focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as 'newest' | 'oldest' | 'name')}
            aria-label="Sort notes"
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs sm:text-sm text-slate-700 dark:text-slate-200 focus:border-indigo-600 focus:outline-none"
          >
            <option value="newest">Sort: Last modified</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="name">Sort: Title (A–Z)</option>
          </select>

          <div className="flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('grid')}
              aria-label="Card view"
              className={`rounded-lg p-1.5 ${
                viewMode === 'grid'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'text-slate-500'
              }`}
            >
              <LayoutGrid className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-label="List view"
              className={`rounded-lg p-1.5 ${
                viewMode === 'list'
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                  : 'text-slate-500'
              }`}
            >
              <List className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleCreateNote}
            disabled={creating}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs sm:text-sm font-medium text-white hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            <span>{creating ? 'Creating...' : 'Create Note'}</span>
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="mt-6">
        {loading ? (
          viewMode === 'grid' ? <CardGridSkeleton count={6} /> : <ListRowsSkeleton count={6} />
        ) : displayedNotes.length === 0 ? (
          <EmptyState
            icon={<NotebookPen className="h-6 w-6" />}
            title={search || activeTab !== 'all' ? 'No matching notes' : 'No digital notes yet'}
            description={
              search || activeTab !== 'all'
                ? 'Adjust your search or filter tab to view your notebooks.'
                : 'Start a note to write formatted text, checklists, custom backgrounds, or whiteboard diagrams.'
            }
            action={
              !search && activeTab === 'all' && (
                <button
                  type="button"
                  onClick={handleCreateNote}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
                >
                  <Plus className="h-4 w-4" />
                  <span>Create Note</span>
                </button>
              )
            }
          />
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {displayedNotes.map((note, idx) => {
              const firstPage = note.pages?.[0];
              const bgHex = firstPage?.backgroundColor || '#ffffff';
              const bgImg = firstPage?.backgroundImage || '';
              const hasCustomBg = bgHex.toLowerCase() !== '#ffffff' || Boolean(bgImg);
              const darkCard = isDarkHex(bgHex) && !bgImg;
              const borderFrame = getPresetBorderForHex(bgHex);

              return (
                <div
                  key={note.id}
                  style={{
                    ...(hasCustomBg && !bgImg ? { backgroundColor: bgHex } : {}),
                    ...(hasCustomBg && borderFrame ? { borderColor: borderFrame } : {}),
                  }}
                  className={`relative overflow-hidden flex flex-col justify-between rounded-2xl border-2 transition-transform hover:-translate-y-0.5 ${
                    darkCard
                      ? 'border-slate-700 text-slate-100'
                      : hasCustomBg
                        ? 'border-slate-200 text-slate-900'
                        : 'border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100'
                  }`}
                >
                  {bgImg && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-20"
                      style={{ backgroundImage: `url(${bgImg})` }}
                    />
                  )}

                  <div className="relative z-10 p-4">
                    {!hasCustomBg && (
                      <Link to={`/notes/${note.id}`} className="block mb-3.5">
                        <NoteCoverBanner index={idx} />
                      </Link>
                    )}

                    <div className="flex items-start justify-between gap-2">
                      <Link to={`/notes/${note.id}`} className="flex-1 min-w-0 group">
                        <h3
                          className={`font-display text-base font-bold truncate group-hover:text-indigo-600 ${
                            darkCard ? 'text-white' : hasCustomBg ? 'text-slate-900' : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {note.title}
                        </h3>
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(note)}
                        aria-label={note.isFavorite ? 'Remove favorite' : 'Favorite note'}
                        className="rounded-lg p-1 hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
                      >
                        <Star
                          className={`h-4 w-4 ${
                            note.isFavorite
                              ? 'text-amber-500 fill-amber-500'
                              : 'text-slate-400'
                          }`}
                        />
                      </button>
                    </div>

                    <Link to={`/notes/${note.id}`} className="block mt-2">
                      <p
                        className={`text-sm line-clamp-3 min-h-[3.75rem] leading-relaxed ${
                          darkCard
                            ? 'text-slate-300'
                            : hasCustomBg
                              ? 'text-slate-700'
                              : 'text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {note.content || 'Empty note or handwritten sketch'}
                      </p>
                    </Link>
                  </div>

                  <div
                    className={`relative z-10 px-4 py-3 border-t flex items-center justify-between gap-2 ${
                      darkCard
                        ? 'border-slate-700/70'
                        : hasCustomBg
                          ? 'border-black/10'
                          : 'border-slate-100 dark:border-slate-800'
                    }`}
                  >
                    <div
                      className={`text-xs tabular-nums truncate ${
                        darkCard
                          ? 'text-slate-400'
                          : hasCustomBg
                            ? 'text-slate-600'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {note.pages.length} {note.pages.length === 1 ? 'page' : 'pages'} · {formatDate(note.updatedAt)}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setRenameTarget(note)}
                        title="Rename"
                        aria-label="Rename note"
                        className="rounded-md p-1.5 opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDuplicate(note)}
                        title="Duplicate"
                        aria-label="Duplicate note"
                        className="rounded-md p-1.5 opacity-75 hover:opacity-100 hover:bg-black/5 dark:hover:bg-white/10"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setTrashTarget(note)}
                        title="Move to Trash"
                        aria-label="Delete note"
                        className="rounded-md p-1.5 opacity-75 hover:opacity-100 hover:text-red-600 hover:bg-red-500/10"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Dashed New Document Card */}
            <button
              type="button"
              onClick={handleCreateNote}
              disabled={creating}
              className="flex min-h-[224px] flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-white/55 dark:bg-slate-900/40 p-6 text-slate-500 dark:text-slate-400 hover:border-indigo-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-full bg-slate-100 dark:bg-slate-800">
                <Plus className="h-5 w-5" />
              </div>
              <span className="text-sm font-medium">
                {creating ? 'Creating...' : 'New Note'}
              </span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3">Note</th>
                  <th className="px-4 py-3">Preview</th>
                  <th className="px-4 py-3">Created</th>
                  <th className="px-4 py-3">Modified</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {displayedNotes.map((note) => (
                  <tr key={note.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-4 py-3">
                      <Link
                        to={`/notes/${note.id}`}
                        className="flex items-center gap-2.5 font-medium text-slate-900 dark:text-slate-100 hover:text-indigo-600 dark:hover:text-indigo-400"
                      >
                        <span
                          className="h-3 w-3 rounded-full border border-slate-300 dark:border-slate-600 shrink-0"
                          style={{ backgroundColor: note.pages?.[0]?.backgroundColor || '#ffffff' }}
                        />
                        <span>{note.title}</span>
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 max-w-xs truncate">
                      {note.content || 'Handwritten / empty'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatDate(note.createdAt)}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {formatDate(note.updatedAt)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleToggleFavorite(note)}
                          aria-label="Favorite note"
                          className="rounded-md p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              note.isFavorite ? 'text-amber-500 fill-amber-500' : 'text-slate-400'
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenameTarget(note)}
                          aria-label="Rename note"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDuplicate(note)}
                          aria-label="Duplicate note"
                          className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setTrashTarget(note)}
                          aria-label="Move to Trash"
                          className="rounded-md p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <RenameDialog
        open={Boolean(renameTarget)}
        title="Rename Note"
        label="Note title"
        initialValue={renameTarget?.title || ''}
        loading={busyAction}
        onSubmit={handleRename}
        onClose={() => setRenameTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(trashTarget)}
        title="Move Note to Trash?"
        description={`"${trashTarget?.title}" will be moved to Trash. You can restore it anytime from the Trash view.`}
        confirmLabel="Move to Trash"
        destructive
        loading={busyAction}
        onConfirm={handleMoveToTrash}
        onCancel={() => setTrashTarget(null)}
      />
    </WorkspaceLayout>
  );
}
