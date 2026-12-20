import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sun, Moon, Upload, Trash2, Bot, MessageSquare, Loader2 } from 'lucide-react';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { authApi, resolveAssetUrl } from '../services/api';
import { aiApi } from '../services/aiApi';
import { formatRelativeTime, getErrorMessage } from '../utils/format';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { AIConversationSummary } from '../types';

const CONTEXT_MODE_LABELS: Record<string, string> = {
  current_pdf: 'PDF',
  selected_pages: 'Pages',
  all_pdfs: 'All PDFs',
  saved_notes: 'Notes',
  general: 'Chat',
};

export function SettingsPage() {
  const { user, setUser, logout } = useAuth();
  const { theme, setTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [username, setUsername] = useState(user?.username || '');
  const [email, setEmail] = useState(user?.email || '');
  const [savingProfile, setSavingProfile] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAccount, setDeletingAccount] = useState(false);

  const [aiHistory, setAiHistory] = useState<AIConversationSummary[]>([]);
  const [loadingAiHistory, setLoadingAiHistory] = useState(true);
  const [deleteConvTarget, setDeleteConvTarget] = useState<AIConversationSummary | null>(null);
  const [deleteAllHistoryOpen, setDeleteAllHistoryOpen] = useState(false);
  const [deletingHistory, setDeletingHistory] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement>(null);

  const loadAiHistory = useCallback(async () => {
    setLoadingAiHistory(true);
    try {
      const list = await aiApi.listConversations();
      setAiHistory(list || []);
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to load AI Assistant history.'), 'error');
    } finally {
      setLoadingAiHistory(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadAiHistory();
  }, [loadAiHistory]);

  const handleConfirmDeleteConversation = async () => {
    if (!deleteConvTarget) return;
    setDeletingHistory(true);
    try {
      await aiApi.deleteConversation(deleteConvTarget.id);
      setAiHistory((prev) => prev.filter((c) => c.id !== deleteConvTarget.id));
      setDeleteConvTarget(null);
      showToast('Conversation deleted.', 'info');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete conversation.'), 'error');
    } finally {
      setDeletingHistory(false);
    }
  };

  const handleDeleteAllAiHistory = async () => {
    if (aiHistory.length === 0) return;
    setDeletingHistory(true);
    try {
      const results = await Promise.allSettled(
        aiHistory.map((c) => aiApi.deleteConversation(c.id).then(() => c.id))
      );
      const deletedIds = new Set(
        results
          .filter((r): r is PromiseFulfilledResult<string> => r.status === 'fulfilled')
          .map((r) => r.value)
      );
      setAiHistory((prev) => prev.filter((c) => !deletedIds.has(c.id)));
      const failed = results.length - deletedIds.size;
      setDeleteAllHistoryOpen(false);
      if (failed === 0) {
        showToast(
          `Deleted ${deletedIds.size} AI ${deletedIds.size === 1 ? 'conversation' : 'conversations'}.`,
          'info'
        );
      } else {
        showToast(`Deleted ${deletedIds.size} conversations; ${failed} failed.`, 'error');
      }
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to clear AI history.'), 'error');
    } finally {
      setDeletingHistory(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const updated = await authApi.updateProfile({
        username: username.trim(),
        email: email.trim(),
      });
      setUser(updated);
      showToast('Profile settings saved.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to update profile.'), 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmNewPassword) {
      showToast('New passwords do not match.', 'error');
      return;
    }
    setSavingPassword(true);
    try {
      await authApi.changePassword({
        currentPassword,
        newPassword,
        confirmNewPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      showToast('Password updated successfully.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to update password.'), 'error');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const updated = await authApi.uploadAvatar(file);
      setUser(updated);
      showToast('Profile picture updated.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to upload profile picture.'), 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleThemeSwitch = async (nextTheme: 'light' | 'dark') => {
    setTheme(nextTheme);
    try {
      const updated = await authApi.updateProfile({ theme: nextTheme });
      setUser(updated);
    } catch {
      // local preference still saved
    }
  };

  const handleDeleteAccount = async () => {
    if (!deletePassword) {
      showToast('Please enter your password to confirm.', 'error');
      return;
    }
    setDeletingAccount(true);
    try {
      await authApi.deleteAccount(deletePassword);
      await logout();
      showToast('Your account has been permanently deleted.', 'info');
      navigate('/register');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to delete account.'), 'error');
    } finally {
      setDeletingAccount(false);
    }
  };

  return (
    <WorkspaceLayout title="Settings" subtitle="Manage your account, appearance, security, and data">
      <div className="max-w-2xl space-y-6">
        {/* Account Details */}
        <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Account Information
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Update your unique username, email address, and profile avatar.
          </p>

          <div className="mt-5 flex items-center gap-4">
            <div className="h-14 w-14 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center text-sm font-semibold">
              {user?.avatar ? (
                <img
                  src={resolveAssetUrl(user.avatar)}
                  alt={user.username}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              ) : (
                <span>{(user?.username || 'U').slice(0, 2).toUpperCase()}</span>
              )}
            </div>
            <div>
              <button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Upload New Picture</span>
              </button>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={handleAvatarUpload}
              />
            </div>
          </div>

          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Username
              </label>
              <input
                type="text"
                required
                minLength={3}
                maxLength={32}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Email address (optional)
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingProfile}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {savingProfile ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </section>

        {/* Appearance */}
        <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Appearance
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Choose between Light and Dark mode across your workspace.
          </p>

          <div className="mt-4 grid grid-cols-2 gap-3 max-w-sm">
            <button
              type="button"
              onClick={() => handleThemeSwitch('light')}
              className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition-colors ${
                theme === 'light'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Sun className="h-4 w-4" />
              <span>Light Mode</span>
            </button>
            <button
              type="button"
              onClick={() => handleThemeSwitch('dark')}
              className={`flex items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium transition-colors ${
                theme === 'dark'
                  ? 'border-indigo-600 bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Moon className="h-4 w-4" />
              <span>Dark Mode</span>
            </button>
          </div>
        </section>

        {/* Password Security */}
        <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Change Password
          </h2>
          <form onSubmit={handleChangePassword} className="mt-4 space-y-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Current password
              </label>
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  New password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Confirm new password
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm focus:border-blue-600 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingPassword}
                className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {savingPassword ? 'Updating...' : 'Update Password'}
              </button>
            </div>
          </form>
        </section>

        {/* AI Assistant History */}
        <section className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-b border-slate-100 dark:border-slate-800">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 shrink-0">
                <Bot className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  AI Assistant History ({aiHistory.length})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Manage and delete saved conversations from PDF, Notes, and AI Chat.
                </p>
              </div>
            </div>
            {aiHistory.length > 0 && (
              <button
                type="button"
                disabled={deletingHistory}
                onClick={() => setDeleteAllHistoryOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete All</span>
              </button>
            )}
          </div>

          {loadingAiHistory ? (
            <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-600 dark:text-indigo-400" />
              <span>Loading conversation history...</span>
            </div>
          ) : aiHistory.length === 0 ? (
            <div className="px-6 py-8 text-center text-xs text-slate-500 dark:text-slate-400">
              No saved AI Assistant conversations yet.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto">
              {aiHistory.map((conv) => (
                <li
                  key={conv.id}
                  className="flex items-center justify-between gap-3 px-6 py-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <MessageSquare className="h-4 w-4 text-slate-400 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                        {conv.title || 'New Conversation'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                        {CONTEXT_MODE_LABELS[conv.contextMode] || 'Chat'} · {conv.messageCount}{' '}
                        {conv.messageCount === 1 ? 'message' : 'messages'} ·{' '}
                        {formatRelativeTime(conv.updatedAt)}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={deletingHistory}
                    onClick={() => setDeleteConvTarget(conv)}
                    aria-label={`Delete conversation ${conv.title}`}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 disabled:opacity-50 shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Delete</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Danger Zone */}
        <section className="rounded-2xl border border-red-200 dark:border-red-900/50 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-base font-semibold text-red-600 dark:text-red-400">
            Delete Account
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
            Permanently deletes your user account, uploaded PDFs, annotations, bookmarks, and digital notes. This cannot be undone.
          </p>
          <button
            type="button"
            onClick={() => setDeleteDialogOpen(true)}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700"
          >
            <Trash2 className="h-4 w-4" />
            <span>Delete My Account</span>
          </button>
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(deleteConvTarget)}
        title="Delete AI Conversation?"
        description={`"${deleteConvTarget?.title || 'New Conversation'}" will be permanently deleted from your AI Assistant history.`}
        confirmLabel="Delete"
        destructive
        loading={deletingHistory}
        onConfirm={handleConfirmDeleteConversation}
        onCancel={() => setDeleteConvTarget(null)}
      />

      <ConfirmDialog
        open={deleteAllHistoryOpen}
        title="Delete All AI History?"
        description={`All ${aiHistory.length} saved AI ${aiHistory.length === 1 ? 'conversation' : 'conversations'} will be permanently deleted and cannot be recovered.`}
        confirmLabel="Delete All"
        destructive
        loading={deletingHistory}
        onConfirm={handleDeleteAllAiHistory}
        onCancel={() => setDeleteAllHistoryOpen(false)}
      />

      <ConfirmDialog
        open={deleteDialogOpen}
        title="Permanently Delete Account?"
        description="Enter your current password to confirm permanent deletion of your account and all documents."
        confirmLabel="Delete Forever"
        destructive
        loading={deletingAccount}
        onConfirm={handleDeleteAccount}
        onCancel={() => {
          setDeleteDialogOpen(false);
          setDeletePassword('');
        }}
      >
        <input
          type="password"
          value={deletePassword}
          onChange={(e) => setDeletePassword(e.target.value)}
          placeholder="Confirm your password"
          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm focus:border-red-600 focus:outline-none"
        />
      </ConfirmDialog>
    </WorkspaceLayout>
  );
}
