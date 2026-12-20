import axios from 'axios';
import type {
  User,
  PdfDocument,
  AnnotationItem,
  NoteDocument,
  NotePage,
  BookmarkItem,
  DashboardSummary,
} from '../types';

const AUTH_TOKEN_KEY = 'notexa_auth_token';

export const API_ORIGIN = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
export const API_BASE_URL = API_ORIGIN ? `${API_ORIGIN}/api` : '/api';

export function getAuthToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setAuthToken(token: string | undefined | null): void {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore storage failures
  }
}

export function clearAuthToken(): void {
  setAuthToken(null);
}

export function resolveAssetUrl(url: string | undefined): string {
  if (!url) return '';
  if (url.startsWith('/api/') && API_ORIGIN) {
    return `${API_ORIGIN}${url}`;
  }
  return url;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'X-Requested-With': 'XMLHttpRequest',
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      clearAuthToken();
    }
    return Promise.reject(error);
  }
);

async function triggerAuthenticatedDownload(endpoint: string, fallbackFileName: string): Promise<void> {
  const response = await apiClient.get<Blob>(endpoint, { responseType: 'blob' });
  const disposition = String(response.headers?.['content-disposition'] || '');
  const match = disposition.match(/filename\*=UTF-8''([^;]+)|filename="?([^";]+)"?/i);
  let fileName = fallbackFileName;
  if (match?.[1]) {
    try {
      fileName = decodeURIComponent(match[1]);
    } catch {
      fileName = match[1];
    }
  } else if (match?.[2]) {
    fileName = match[2];
  }
  const objectUrl = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export const authApi = {
  register: async (payload: {
    username: string;
    email?: string;
    password: string;
    confirmPassword: string;
  }): Promise<User> => {
    const { data } = await apiClient.post<{ user: User; token?: string }>('/auth/register', payload);
    if (data.token) setAuthToken(data.token);
    return data.user;
  },
  login: async (payload: { username: string; password: string }): Promise<User> => {
    const { data } = await apiClient.post<{ user: User; token?: string }>('/auth/login', payload);
    if (data.token) setAuthToken(data.token);
    return data.user;
  },
  logout: async (): Promise<void> => {
    try {
      await apiClient.post('/auth/logout');
    } finally {
      clearAuthToken();
    }
  },
  me: async (): Promise<User> => {
    const { data } = await apiClient.get<{ user: User }>('/auth/me');
    return data.user;
  },
  updateProfile: async (payload: {
    username?: string;
    email?: string;
    theme?: 'light' | 'dark';
  }): Promise<User> => {
    const { data } = await apiClient.patch<{ user: User }>('/auth/profile', payload);
    return data.user;
  },
  changePassword: async (payload: {
    currentPassword: string;
    newPassword: string;
    confirmNewPassword: string;
  }): Promise<void> => {
    await apiClient.put('/auth/password', payload);
  },
  uploadAvatar: async (file: File): Promise<User> => {
    const formData = new FormData();
    formData.append('avatar', file);
    const { data } = await apiClient.post<{ user: User }>('/auth/avatar', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.user;
  },
  deleteAccount: async (password: string): Promise<void> => {
    await apiClient.delete('/auth/account', { data: { password } });
    clearAuthToken();
  },
};

export const dashboardApi = {
  getSummary: async (): Promise<DashboardSummary> => {
    const { data } = await apiClient.get<DashboardSummary>('/dashboard/summary');
    return data;
  },
};

export const pdfApi = {
  list: async (params?: {
    search?: string;
    sort?: 'newest' | 'oldest' | 'name';
    filter?: 'active' | 'favorites' | 'trash' | 'recent';
    page?: number;
    limit?: number;
  }): Promise<{ pdfs: PdfDocument[]; pagination: { page: number; total: number; totalPages: number } }> => {
    const { data } = await apiClient.get('/pdfs', { params });
    return data;
  },
  upload: async (files: File[]): Promise<PdfDocument[]> => {
    const formData = new FormData();
    files.forEach((f) => formData.append('pdfs', f));
    const { data } = await apiClient.post<{ pdfs: PdfDocument[] }>('/pdfs/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.pdfs;
  },
  getMeta: async (id: string, open = false): Promise<PdfDocument> => {
    const { data } = await apiClient.get<{ pdf: PdfDocument }>(`/pdfs/${id}`, {
      params: open ? { open: '1' } : undefined,
    });
    return data.pdf;
  },
  fetchFileBuffer: async (id: string): Promise<ArrayBuffer> => {
    const { data } = await apiClient.get<ArrayBuffer>(`/pdfs/${id}/file`, {
      responseType: 'arraybuffer',
    });
    return data;
  },
  downloadOriginalUrl: (id: string) => `${API_BASE_URL}/pdfs/${id}/file?download=1`,
  downloadAnnotatedUrl: (id: string) => `${API_BASE_URL}/pdfs/${id}/export`,
  downloadFile: async (
    id: string,
    kind: 'original' | 'annotated',
    fallbackFileName = 'document.pdf'
  ): Promise<void> => {
    const endpoint =
      kind === 'annotated' ? `/pdfs/${id}/export` : `/pdfs/${id}/file?download=1`;
    await triggerAuthenticatedDownload(endpoint, fallbackFileName);
  },
  update: async (
    id: string,
    patch: { title?: string; isFavorite?: boolean; isDeleted?: boolean }
  ): Promise<PdfDocument> => {
    const { data } = await apiClient.patch<{ pdf: PdfDocument }>(`/pdfs/${id}`, patch);
    return data.pdf;
  },
  deletePermanent: async (id: string): Promise<void> => {
    await apiClient.delete(`/pdfs/${id}`);
  },
  getAnnotations: async (id: string): Promise<AnnotationItem[]> => {
    const { data } = await apiClient.get<{ annotations: AnnotationItem[] }>(`/pdfs/${id}/annotations`);
    return data.annotations;
  },
  saveAnnotations: async (id: string, annotations: AnnotationItem[]): Promise<AnnotationItem[]> => {
    const { data } = await apiClient.put<{ annotations: AnnotationItem[] }>(`/pdfs/${id}/annotations`, {
      annotations,
    });
    return data.annotations;
  },
  getBookmarks: async (id: string): Promise<BookmarkItem[]> => {
    const { data } = await apiClient.get<{ bookmarks: BookmarkItem[] }>(`/pdfs/${id}/bookmarks`);
    return data.bookmarks;
  },
  createBookmark: async (id: string, pageNumber: number, title: string): Promise<BookmarkItem> => {
    const { data } = await apiClient.post<{ bookmark: BookmarkItem }>(`/pdfs/${id}/bookmarks`, {
      pageNumber,
      title,
    });
    return data.bookmark;
  },
  deleteBookmark: async (bookmarkId: string): Promise<void> => {
    await apiClient.delete(`/pdfs/bookmarks/${bookmarkId}`);
  },
};

export const noteApi = {
  list: async (params?: {
    search?: string;
    sort?: 'newest' | 'oldest' | 'name';
    filter?: 'active' | 'favorites' | 'trash' | 'recent';
    page?: number;
    limit?: number;
  }): Promise<{ notes: NoteDocument[]; pagination: { page: number; total: number; totalPages: number } }> => {
    const { data } = await apiClient.get('/notes', { params });
    return data;
  },
  create: async (payload?: {
    title?: string;
    mode?: 'typing' | 'handwriting' | 'mixed';
    coverPattern?: string;
  }): Promise<NoteDocument> => {
    const { data } = await apiClient.post<{ note: NoteDocument }>('/notes', payload || {});
    return data.note;
  },
  get: async (id: string, open = false): Promise<NoteDocument> => {
    const { data } = await apiClient.get<{ note: NoteDocument }>(`/notes/${id}`, {
      params: open ? { open: '1' } : undefined,
    });
    return data.note;
  },
  update: async (
    id: string,
    patch: {
      title?: string;
      mode?: 'typing' | 'handwriting' | 'mixed';
      coverPattern?: string;
      pages?: NotePage[];
      isFavorite?: boolean;
      isDeleted?: boolean;
    }
  ): Promise<NoteDocument> => {
    const { data } = await apiClient.patch<{ note: NoteDocument }>(`/notes/${id}`, patch);
    return data.note;
  },
  duplicate: async (id: string): Promise<NoteDocument> => {
    const { data } = await apiClient.post<{ note: NoteDocument }>(`/notes/${id}/duplicate`);
    return data.note;
  },
  deletePermanent: async (id: string): Promise<void> => {
    await apiClient.delete(`/notes/${id}`);
  },
  uploadImage: async (file: File): Promise<string> => {
    const formData = new FormData();
    formData.append('image', file);
    const { data } = await apiClient.post<{ url: string }>('/notes/images', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return data.url;
  },
};
