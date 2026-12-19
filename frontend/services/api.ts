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

export const apiClient = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: {
    'X-Requested-With': 'XMLHttpRequest',
  },
});

export const authApi = {
  register: async (payload: {
    username: string;
    email?: string;
    password: string;
    confirmPassword: string;
  }): Promise<User> => {
    const { data } = await apiClient.post<{ user: User }>('/auth/register', payload);
    return data.user;
  },
  login: async (payload: { username: string; password: string }): Promise<User> => {
    const { data } = await apiClient.post<{ user: User }>('/auth/login', payload);
    return data.user;
  },
  logout: async (): Promise<void> => {
    await apiClient.post('/auth/logout');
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
  downloadOriginalUrl: (id: string) => `/api/pdfs/${id}/file?download=1`,
  downloadAnnotatedUrl: (id: string) => `/api/pdfs/${id}/export`,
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
