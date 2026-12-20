import { useState, type ReactNode } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  NotebookPen,
  Star,
  Clock,
  Trash2,
  User as UserIcon,
  Settings,
  LogOut,
  Menu,
  X,
  Plus,
  Upload,
  Sun,
  Moon,
  Search,
  Bot,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { authApi, noteApi, resolveAssetUrl } from '../services/api';
import { PdfUploadModal } from '../components/PdfUploadModal';
import { GlobalSearchBar } from '../components/GlobalSearchBar';
import type { PdfDocument } from '../types';

interface WorkspaceLayoutProps {
  title: string;
  subtitle?: string;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  onPdfUploaded?: (pdfs: PdfDocument[]) => void;
  children: ReactNode;
}

const primaryNavItems = [
  { label: 'Dashboard', to: '/dashboard', icon: LayoutDashboard },
  { label: 'My PDFs', to: '/pdfs', icon: FileText },
  { label: 'My Notes', to: '/notes', icon: NotebookPen },
  { label: 'AI Assistant', to: '/ai', icon: Bot },
  { label: 'Favorites', to: '/favorites', icon: Star },
  { label: 'Recently Opened', to: '/recent', icon: Clock },
  { label: 'Trash', to: '/trash', icon: Trash2 },
];

const accountNavItems = [
  { label: 'Profile', to: '/profile', icon: UserIcon },
  { label: 'Settings', to: '/settings', icon: Settings },
];

export function WorkspaceLayout({
  title,
  subtitle,
  searchValue,
  onSearchChange,
  searchPlaceholder = 'Search notes or PDFs...',
  onPdfUploaded,
  children,
}: WorkspaceLayoutProps) {
  const { user, setUser, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [creatingNote, setCreatingNote] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const handleQuickCreateNote = async () => {
    setCreatingNote(true);
    try {
      const note = await noteApi.create({ title: 'Untitled Note', mode: 'mixed' });
      navigate(`/notes/${note.id}`);
    } catch {
      showToast('Unable to create note.', 'error');
    } finally {
      setCreatingNote(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    showToast('Signed out of Notexa.', 'info');
    navigate('/login');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col justify-between overflow-y-auto no-scrollbar bg-[#2A1F2B] text-[#E6DCE7] border-r border-white/[0.08] px-4 py-5">
      <div>
        {/* Brand Header */}
        <div className="flex items-center justify-between px-2 pb-5">
          <NavLink
            to="/dashboard"
            className="flex items-center gap-2.5 min-w-0 group"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white overflow-hidden shadow-sm shrink-0 ring-1 ring-white/15">
              <img
                src="/frontend/assets/images/logo.jpg"
                alt="Notexa logo"
                className="h-full w-full object-cover scale-[1.28]"
              />
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block font-display text-base font-bold tracking-tight text-white truncate">
                Notexa
              </span>
              <span className="block text-[10px] font-medium tracking-wide text-[#B7D0CC]/85 truncate">
                Think. Write. Understand.
              </span>
            </span>
          </NavLink>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* User Profile Compact Card + Primary New Note Button */}
        <div className="mt-1 rounded-2xl bg-white/[0.04] border border-white/[0.06] p-3">
          <NavLink
            to="/profile"
            onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-2.5 group"
          >
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-indigo-500/20 border border-indigo-400/30 text-xs font-semibold text-indigo-200 overflow-hidden shrink-0">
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
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate group-hover:text-indigo-300 transition-colors">
                {user?.username || 'Workspace'}
              </p>
              <p className="text-xs text-slate-400 truncate">
                {user?.email || 'Personal Studio'}
              </p>
            </div>
          </NavLink>

          <button
            type="button"
            onClick={handleQuickCreateNote}
            disabled={creatingNote}
            className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500 transition-colors whitespace-nowrap disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>{creatingNote ? 'Creating...' : 'New Note'}</span>
          </button>
        </div>

        {/* Primary Workspace Links */}
        <nav className="mt-5 space-y-1" aria-label="Workspace navigation">
          {primaryNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-white/10 text-white shadow-xs'
                      : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="my-4 border-t border-white/[0.07]" />

        {/* Account Links */}
        <nav className="space-y-1" aria-label="Account navigation">
          {accountNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-white/10 text-white shadow-xs'
                      : 'text-slate-400 hover:bg-white/[0.05] hover:text-slate-100'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      {/* Bottom Theme + Logout */}
      <div className="pt-4 border-t border-white/[0.07] space-y-1">
        <button
          type="button"
          onClick={() => {
            const nextTheme = theme === 'dark' ? 'light' : 'dark';
            toggleTheme();
            if (user) {
              void authApi
                .updateProfile({ theme: nextTheme })
                .then((updated) => setUser(updated))
                .catch(() => {
                  // Local theme preference remains saved even if offline
                });
            }
          }}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-400 hover:bg-white/[0.05] hover:text-slate-100 transition-colors whitespace-nowrap"
        >
          {theme === 'dark' ? <Sun className="h-4 w-4 shrink-0" /> : <Moon className="h-4 w-4 shrink-0" />}
          <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
        </button>

        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-rose-400 hover:bg-rose-500/10 hover:text-rose-300 transition-colors whitespace-nowrap"
        >
          <LogOut className="h-4 w-4 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );

  const effectiveSearch = onSearchChange ? searchValue ?? '' : globalSearch;

  return (
    <div className="min-h-[100dvh] flex overflow-x-clip bg-[#F7EEDB] dark:bg-[#171418] text-slate-900 dark:text-slate-100">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-[100dvh]">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/55 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-72 max-w-[84vw] h-full z-50 shadow-2xl">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-2 sm:gap-4 border-b border-slate-200/80 dark:border-slate-800/90 bg-[#FDFAF3]/92 dark:bg-slate-900/92 backdrop-blur-md px-3 sm:px-8 py-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden rounded-xl p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 truncate">
                {title}
              </h1>
              {subtitle && (
                <p className="hidden xl:block text-xs text-slate-500 dark:text-slate-400 truncate">
                  {subtitle}
                </p>
              )}
            </div>
          </div>

          {/* Center Live Search Bar (Notes + PDFs with suggestions) */}
          <GlobalSearchBar
            value={effectiveSearch}
            onChange={(val) => {
              if (onSearchChange) {
                onSearchChange(val);
              } else {
                setGlobalSearch(val);
              }
            }}
            placeholder={searchPlaceholder}
            className="hidden md:block flex-1 max-w-md mx-4"
          />

          {/* Right Quick Actions */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((prev) => !prev)}
              aria-label="Search notes and PDFs"
              className="md:hidden inline-flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-[#FDFAF3] dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              {mobileSearchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              aria-label="Upload PDF"
              className="inline-flex items-center gap-2 rounded-xl border border-[#B7D0CC] dark:border-slate-700 bg-[#B7D0CC]/35 dark:bg-slate-900 px-2.5 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-slate-900 dark:text-slate-200 hover:bg-[#B7D0CC]/55 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              <span className="hidden sm:inline">Upload PDF</span>
            </button>
            <button
              type="button"
              onClick={handleQuickCreateNote}
              disabled={creatingNote}
              className="inline-flex items-center gap-1.5 sm:gap-2 rounded-xl bg-indigo-600 px-3 sm:px-3.5 py-2 text-xs sm:text-sm font-medium text-white hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 shadow-xs"
            >
              <Plus className="h-4 w-4" />
              <span className="hidden xs:inline sm:inline">{creatingNote ? 'Creating...' : 'New Note'}</span>
            </button>
            <NavLink
              to="/profile"
              title={user?.username || 'Profile'}
              className="ml-1 flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 dark:border-slate-700 bg-indigo-50 dark:bg-slate-800 text-xs font-semibold text-indigo-700 dark:text-indigo-200 overflow-hidden shrink-0"
            >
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
            </NavLink>
          </div>
        </header>

        {/* Expandable Mobile Search Bar */}
        {mobileSearchOpen && (
          <div className="md:hidden border-b border-slate-200/80 dark:border-slate-800 bg-[#FDFAF3] dark:bg-slate-900 px-3 py-2.5">
            <GlobalSearchBar
              autoFocus
              value={effectiveSearch}
              onChange={(val) => {
                if (onSearchChange) {
                  onSearchChange(val);
                } else {
                  setGlobalSearch(val);
                }
              }}
              placeholder={searchPlaceholder}
              onNavigate={() => setMobileSearchOpen(false)}
            />
          </div>
        )}

        <main className="flex-1 px-3 sm:px-8 py-5 sm:py-6 max-w-[1380px] w-full mx-auto">
          {children}
        </main>
      </div>

      <PdfUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(pdfs) => {
          if (onPdfUploaded) {
            onPdfUploaded(pdfs);
          } else if (pdfs[0]) {
            navigate(`/pdfs/${pdfs[0].id}`);
          }
        }}
      />
    </div>
  );
}
