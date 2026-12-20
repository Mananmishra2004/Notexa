import { useRef, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Calendar, Mail, User as UserIcon, Settings } from 'lucide-react';
import { WorkspaceLayout } from '../layouts/WorkspaceLayout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { authApi, resolveAssetUrl } from '../services/api';
import { formatDate, getErrorMessage } from '../utils/format';

export function ProfilePage() {
  const { user, setUser } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const handleAvatarChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const updated = await authApi.uploadAvatar(file);
      setUser(updated);
      showToast('Profile picture updated.', 'success');
    } catch (err) {
      showToast(getErrorMessage(err, 'Failed to upload profile picture.'), 'error');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <WorkspaceLayout title="Profile" subtitle="Your personal workspace identity and account details">
      <div className="max-w-2xl rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
        <div className="flex flex-col sm:flex-row sm:items-center gap-6">
          <div className="relative h-24 w-24 shrink-0">
            <div className="h-24 w-24 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 overflow-hidden flex items-center justify-center text-xl font-bold text-slate-700 dark:text-slate-200">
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
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Update profile picture"
              className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Camera className="h-4 w-4" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              className="hidden"
              onChange={handleAvatarChange}
            />
          </div>

          <div className="flex-1 min-w-0">
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100 truncate">
              {user?.username}
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {user?.email || 'No email address added'}
            </p>
            <div className="mt-4">
              <Link
                to="/settings"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Settings className="h-3.5 w-3.5" />
                <span>Manage Account Settings</span>
              </Link>
            </div>
          </div>
        </div>

        <dl className="mt-8 divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 text-sm">
          <div className="flex items-center justify-between py-3.5">
            <dt className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
              <UserIcon className="h-4 w-4" />
              <span>Unique Username</span>
            </dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100">{user?.username}</dd>
          </div>
          <div className="flex items-center justify-between py-3.5">
            <dt className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
              <Mail className="h-4 w-4" />
              <span>Email Address</span>
            </dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100">
              {user?.email || 'Not provided'}
            </dd>
          </div>
          <div className="flex items-center justify-between py-3.5">
            <dt className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
              <Calendar className="h-4 w-4" />
              <span>Account Created</span>
            </dt>
            <dd className="font-medium text-slate-900 dark:text-slate-100 tabular-nums">
              {formatDate(user?.createdAt)}
            </dd>
          </div>
        </dl>
      </div>
    </WorkspaceLayout>
  );
}
