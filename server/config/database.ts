import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { env } from './env.ts';
import {
  UserModel,
  PdfModel,
  AnnotationModel,
  NoteModel,
  BookmarkModel,
  AIConversationModel,
  DocumentChunkModel,
  StudyPlanModel,
  QuizModel,
} from '../models/mongooseModels.ts';

export interface UserRecord {
  id: string;
  username: string;
  usernameLower: string;
  email: string;
  passwordHash: string;
  avatar: string;
  avatarPublicId?: string;
  theme: 'light' | 'dark';
  createdAt: string;
  updatedAt: string;
}

export interface PdfRecord {
  id: string;
  userId: string;
  title: string;
  originalFileName: string;
  fileUrl: string;
  cloudinaryPublicId?: string;
  storageProvider?: 'cloudinary' | 'local';
  fileSize: number;
  pageCount: number;
  category?: string;
  tags?: string[];
  aiDescription?: string;
  indexedAt?: string | null;
  chunkCount?: number;
  isFavorite: boolean;
  isDeleted: boolean;
  lastOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type AnnotationType =
  | 'pen'
  | 'highlighter'
  | 'text'
  | 'underline'
  | 'strikethrough'
  | 'rectangle'
  | 'circle'
  | 'arrow'
  | 'stamp';

export interface AnnotationCoordinates {
  points?: number[]; // normalized [x1, y1, x2, y2, ...] in 0..1 range
  x?: number; // normalized 0..1
  y?: number; // normalized 0..1
  width?: number; // normalized 0..1
  height?: number; // normalized 0..1
  endX?: number; // normalized 0..1
  endY?: number; // normalized 0..1
}

export interface AnnotationRecord {
  id: string;
  userId: string;
  pdfId: string;
  pageNumber: number;
  annotationType: AnnotationType;
  coordinates: AnnotationCoordinates;
  color: string;
  thickness: number;
  opacity: number;
  textContent: string;
  fontSize: number;
  createdAt: string;
  updatedAt: string;
}

export interface NoteStroke {
  id: string;
  tool: 'pen' | 'highlighter';
  points: number[];
  color: string;
  thickness: number;
  opacity: number;
}

export interface NoteShape {
  id: string;
  kind: 'rectangle' | 'circle' | 'arrow' | 'line' | 'sticky';
  x: number;
  y: number;
  width?: number;
  height?: number;
  endX?: number;
  endY?: number;
  color: string;
  fillColor?: string;
  thickness: number;
  opacity: number;
  text?: string;
}

export interface NoteImageItem {
  id: string;
  src: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface NotePage {
  id: string;
  title: string;
  htmlContent: string;
  strokes: NoteStroke[];
  shapes?: NoteShape[];
  images: NoteImageItem[];
  backgroundColor?: string;
  backgroundImage?: string;
  backgroundOpacity?: number;
  paperPattern?: 'none' | 'grid' | 'lined' | 'dots';
}

export interface NoteRecord {
  id: string;
  userId: string;
  title: string;
  content: string;
  mode: 'typing' | 'handwriting' | 'mixed';
  coverPattern?: string;
  pages: NotePage[];
  cloudinaryPublicId?: string;
  cloudinaryNoteUrl?: string;
  storageProvider?: 'cloudinary' | 'local';
  storageSizeBytes?: number;
  isFavorite: boolean;
  isDeleted: boolean;
  lastOpenedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BookmarkRecord {
  id: string;
  userId: string;
  pdfId: string;
  pageNumber: number;
  title: string;
  createdAt: string;
  updatedAt: string;
}

interface LocalStoreData {
  users: UserRecord[];
  pdfs: PdfRecord[];
  annotations: AnnotationRecord[];
  notes: NoteRecord[];
  bookmarks: BookmarkRecord[];
}

const STORE_FILE = path.join(env.dataDir, 'notespace.json');
let useMongo = false;
let localData: LocalStoreData = {
  users: [],
  pdfs: [],
  annotations: [],
  notes: [],
  bookmarks: [],
};

function ensureDirectories() {
  fs.mkdirSync(env.uploadsDir, { recursive: true });
  fs.mkdirSync(path.join(env.uploadsDir, 'pdfs'), { recursive: true });
  fs.mkdirSync(path.join(env.uploadsDir, 'avatars'), { recursive: true });
  fs.mkdirSync(path.join(env.uploadsDir, 'note-images'), { recursive: true });
  fs.mkdirSync(env.dataDir, { recursive: true });
}

function loadLocalStore() {
  if (fs.existsSync(STORE_FILE)) {
    try {
      const raw = fs.readFileSync(STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as Partial<LocalStoreData>;
      localData = {
        users: Array.isArray(parsed.users) ? parsed.users : [],
        pdfs: Array.isArray(parsed.pdfs) ? parsed.pdfs : [],
        annotations: Array.isArray(parsed.annotations) ? parsed.annotations : [],
        notes: Array.isArray(parsed.notes) ? parsed.notes : [],
        bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
      };
    } catch {
      localData = { users: [], pdfs: [], annotations: [], notes: [], bookmarks: [] };
    }
  } else {
    persistLocalStore();
  }
}

function persistLocalStore() {
  const tempPath = `${STORE_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(localData, null, 2), 'utf-8');
  fs.renameSync(tempPath, STORE_FILE);
}

function newId(): string {
  return crypto.randomBytes(12).toString('hex');
}

function normalizeDoc(doc: unknown): Record<string, unknown> {
  const maybeDoc = doc as { toObject?: () => Record<string, unknown> };
  const obj = typeof maybeDoc?.toObject === 'function'
    ? maybeDoc.toObject()
    : { ...(doc as Record<string, unknown>) };
  const id = String(obj._id || obj.id || '');
  const out: Record<string, unknown> = { ...obj, id };
  delete out._id;
  delete out.__v;
  if (out.userId) out.userId = String(out.userId);
  if (out.pdfId) out.pdfId = String(out.pdfId);
  if (out.createdAt instanceof Date) out.createdAt = out.createdAt.toISOString();
  if (out.updatedAt instanceof Date) out.updatedAt = out.updatedAt.toISOString();
  if (out.lastOpenedAt instanceof Date) out.lastOpenedAt = out.lastOpenedAt.toISOString();
  return out;
}

export async function connectDatabase() {
  ensureDirectories();
  if (env.mongoUri) {
    try {
      await mongoose.connect(env.mongoUri, { serverSelectionTimeoutMS: 5000 });
      useMongo = true;
      console.log('MongoDB connected for NoteSpace record tracking.');
      return;
    } catch (err) {
      console.warn('MongoDB connection failed, using local persistent store:', (err as Error).message);
    }
  } else {
    console.info('MONGODB_URI is not set; using local persistent store until MongoDB is configured.');
  }
  useMongo = false;
  loadLocalStore();
}

export function isUsingMongo(): boolean {
  return useMongo;
}

export const db = {
  users: {
    async findById(id: string): Promise<UserRecord | null> {
      if (useMongo) {
        if (!mongoose.isValidObjectId(id)) return null;
        const doc = await UserModel.findById(id);
        return doc ? (normalizeDoc(doc) as unknown as UserRecord) : null;
      }
      return localData.users.find((u) => u.id === id) || null;
    },
    async findByUsername(username: string): Promise<UserRecord | null> {
      const lower = username.trim().toLowerCase();
      if (useMongo) {
        const doc = await UserModel.findOne({ usernameLower: lower });
        return doc ? (normalizeDoc(doc) as unknown as UserRecord) : null;
      }
      return localData.users.find((u) => u.usernameLower === lower) || null;
    },
    async create(input: { username: string; email: string; passwordHash: string }): Promise<UserRecord> {
      const now = new Date().toISOString();
      if (useMongo) {
        const doc = await UserModel.create({
          username: input.username.trim(),
          usernameLower: input.username.trim().toLowerCase(),
          email: input.email.trim().toLowerCase(),
          passwordHash: input.passwordHash,
          avatar: '',
          theme: 'light',
        });
        return normalizeDoc(doc) as unknown as UserRecord;
      }
      const user: UserRecord = {
        id: newId(),
        username: input.username.trim(),
        usernameLower: input.username.trim().toLowerCase(),
        email: input.email.trim().toLowerCase(),
        passwordHash: input.passwordHash,
        avatar: '',
        theme: 'light',
        createdAt: now,
        updatedAt: now,
      };
      localData.users.push(user);
      persistLocalStore();
      return user;
    },
    async updateById(id: string, patch: Partial<UserRecord>): Promise<UserRecord | null> {
      const updates = { ...patch, updatedAt: new Date().toISOString() };
      if (updates.username) {
        updates.username = updates.username.trim();
        updates.usernameLower = updates.username.toLowerCase();
      }
      if (useMongo) {
        if (!mongoose.isValidObjectId(id)) return null;
        const doc = await UserModel.findByIdAndUpdate(id, updates, { returnDocument: 'after'});
        return doc ? (normalizeDoc(doc) as unknown as UserRecord) : null;
      }
      const idx = localData.users.findIndex((u) => u.id === id);
      if (idx === -1) return null;
      localData.users[idx] = { ...localData.users[idx], ...updates };
      persistLocalStore();
      return localData.users[idx];
    },
    async deleteById(id: string): Promise<void> {
      if (useMongo) {
        if (!mongoose.isValidObjectId(id)) return;
        await Promise.all([
          UserModel.findByIdAndDelete(id),
          PdfModel.deleteMany({ userId: id }),
          AnnotationModel.deleteMany({ userId: id }),
          NoteModel.deleteMany({ userId: id }),
          BookmarkModel.deleteMany({ userId: id }),
          AIConversationModel.deleteMany({ userId: id }),
          DocumentChunkModel.deleteMany({ userId: id }),
          StudyPlanModel.deleteMany({ userId: id }),
          QuizModel.deleteMany({ userId: id }),
        ]);
        return;
      }
      localData.users = localData.users.filter((u) => u.id !== id);
      localData.pdfs = localData.pdfs.filter((p) => p.userId !== id);
      localData.annotations = localData.annotations.filter((a) => a.userId !== id);
      localData.notes = localData.notes.filter((n) => n.userId !== id);
      localData.bookmarks = localData.bookmarks.filter((b) => b.userId !== id);
      persistLocalStore();
    },
  },

  pdfs: {
    async listByUser(userId: string): Promise<PdfRecord[]> {
      if (useMongo) {
        const docs = await PdfModel.find({ userId }).sort({ updatedAt: -1 });
        return docs.map((d) => normalizeDoc(d) as unknown as PdfRecord);
      }
      return localData.pdfs
        .filter((p) => p.userId === userId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async findByIdForUser(id: string, userId: string): Promise<PdfRecord | null> {
      if (useMongo) {
        if (!mongoose.isValidObjectId(id)) return null;
        const doc = await PdfModel.findOne({ _id: id, userId });
        return doc ? (normalizeDoc(doc) as unknown as PdfRecord) : null;
      }
      return localData.pdfs.find((p) => p.id === id && p.userId === userId) || null;
    },
    async create(input: Omit<PdfRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<PdfRecord> {
      const now = new Date().toISOString();
      if (useMongo) {
        const doc = await PdfModel.create(input);
        return normalizeDoc(doc) as unknown as PdfRecord;
      }
      const record: PdfRecord = { ...input, id: newId(), createdAt: now, updatedAt: now };
      localData.pdfs.push(record);
      persistLocalStore();
      return record;
    },
    async updateForUser(id: string, userId: string, patch: Partial<PdfRecord>): Promise<PdfRecord | null> {
      const updates = { ...patch, updatedAt: new Date().toISOString() };
      if (useMongo) {
        if (!mongoose.isValidObjectId(id)) return null;
        const doc = await PdfModel.findOneAndUpdate({ _id: id, userId }, updates, { returnDocument: 'after' });
        return doc ? (normalizeDoc(doc) as unknown as PdfRecord) : null;
      }
      const idx = localData.pdfs.findIndex((p) => p.id === id && p.userId === userId);
      if (idx === -1) return null;
      localData.pdfs[idx] = { ...localData.pdfs[idx], ...updates };
      persistLocalStore();
      return localData.pdfs[idx];
    },
    async deleteForUser(id: string, userId: string): Promise<PdfRecord | null> {
      if (useMongo) {
        if (!mongoose.isValidObjectId(id)) return null;
        const doc = await PdfModel.findOneAndDelete({ _id: id, userId });
        if (doc) {
          await Promise.all([
            AnnotationModel.deleteMany({ pdfId: id, userId }),
            BookmarkModel.deleteMany({ pdfId: id, userId }),
            DocumentChunkModel.deleteMany({ pdfId: id, userId }),
          ]);
        }
        return doc ? (normalizeDoc(doc) as unknown as PdfRecord) : null;
      }
      const idx = localData.pdfs.findIndex((p) => p.id === id && p.userId === userId);
      if (idx === -1) return null;
      const [removed] = localData.pdfs.splice(idx, 1);
      localData.annotations = localData.annotations.filter((a) => !(a.pdfId === id && a.userId === userId));
      localData.bookmarks = localData.bookmarks.filter((b) => !(b.pdfId === id && b.userId === userId));
      persistLocalStore();
      return removed;
    },
  },

  annotations: {
    async listByPdfForUser(pdfId: string, userId: string): Promise<AnnotationRecord[]> {
      if (useMongo) {
        if (!mongoose.isValidObjectId(pdfId)) return [];
        const docs = await AnnotationModel.find({ pdfId, userId }).sort({ createdAt: 1 });
        return docs.map((d) => normalizeDoc(d) as unknown as AnnotationRecord);
      }
      return localData.annotations
        .filter((a) => a.pdfId === pdfId && a.userId === userId)
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    },
    async replaceForPdf(
      pdfId: string,
      userId: string,
      items: Array<Omit<AnnotationRecord, 'id' | 'userId' | 'pdfId' | 'createdAt' | 'updatedAt'> & { id?: string }>
    ): Promise<AnnotationRecord[]> {
      const now = new Date().toISOString();
      if (useMongo) {
        await AnnotationModel.deleteMany({ pdfId, userId });
        if (items.length === 0) return [];
        const docs = await AnnotationModel.insertMany(
          items.map((item) => ({
            userId,
            pdfId,
            pageNumber: item.pageNumber,
            annotationType: item.annotationType,
            coordinates: item.coordinates,
            color: item.color,
            thickness: item.thickness,
            opacity: item.opacity,
            textContent: item.textContent || '',
            fontSize: item.fontSize || 16,
          }))
        );
        return docs.map((d) => normalizeDoc(d) as unknown as AnnotationRecord);
      }
      localData.annotations = localData.annotations.filter((a) => !(a.pdfId === pdfId && a.userId === userId));
      const inserted: AnnotationRecord[] = items.map((item) => ({
        id: item.id && /^[a-f0-9]{24}$/.test(item.id) ? item.id : newId(),
        userId,
        pdfId,
        pageNumber: item.pageNumber,
        annotationType: item.annotationType,
        coordinates: item.coordinates,
        color: item.color,
        thickness: item.thickness,
        opacity: item.opacity,
        textContent: item.textContent || '',
        fontSize: item.fontSize || 16,
        createdAt: now,
        updatedAt: now,
      }));
      localData.annotations.push(...inserted);
      persistLocalStore();
      return inserted;
    },
    async create(input: Omit<AnnotationRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<AnnotationRecord> {
      const now = new Date().toISOString();
      if (useMongo) {
        const doc = await AnnotationModel.create(input);
        return normalizeDoc(doc) as unknown as AnnotationRecord;
      }
      const record: AnnotationRecord = { ...input, id: newId(), createdAt: now, updatedAt: now };
      localData.annotations.push(record);
      persistLocalStore();
      return record;
    },
    async deleteForUser(id: string, userId: string): Promise<boolean> {
      if (useMongo) {
        if (!mongoose.isValidObjectId(id)) return false;
        const res = await AnnotationModel.findOneAndDelete({ _id: id, userId });
        return Boolean(res);
      }
      const before = localData.annotations.length;
      localData.annotations = localData.annotations.filter((a) => !(a.id === id && a.userId === userId));
      if (localData.annotations.length !== before) {
        persistLocalStore();
        return true;
      }
      return false;
    },
  },

  notes: {
    async listByUser(userId: string): Promise<NoteRecord[]> {
      if (useMongo) {
        const docs = await NoteModel.find({ userId }).sort({ updatedAt: -1 });
        return docs.map((d) => normalizeDoc(d) as unknown as NoteRecord);
      }
      return localData.notes
        .filter((n) => n.userId === userId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    },
    async findByIdForUser(id: string, userId: string): Promise<NoteRecord | null> {
      if (useMongo) {
        if (!mongoose.isValidObjectId(id)) return null;
        const doc = await NoteModel.findOne({ _id: id, userId });
        return doc ? (normalizeDoc(doc) as unknown as NoteRecord) : null;
      }
      return localData.notes.find((n) => n.id === id && n.userId === userId) || null;
    },
    async create(input: Omit<NoteRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<NoteRecord> {
      const now = new Date().toISOString();
      if (useMongo) {
        const doc = await NoteModel.create(input);
        return normalizeDoc(doc) as unknown as NoteRecord;
      }
      const record: NoteRecord = { ...input, id: newId(), createdAt: now, updatedAt: now };
      localData.notes.push(record);
      persistLocalStore();
      return record;
    },
    async updateForUser(id: string, userId: string, patch: Partial<NoteRecord>): Promise<NoteRecord | null> {
      const updates = { ...patch, updatedAt: new Date().toISOString() };
      if (useMongo) {
        if (!mongoose.isValidObjectId(id)) return null;
        const doc = await NoteModel.findOneAndUpdate({ _id: id, userId }, updates, { returnDocument: 'after' });
        return doc ? (normalizeDoc(doc) as unknown as NoteRecord) : null;
      }
      const idx = localData.notes.findIndex((n) => n.id === id && n.userId === userId);
      if (idx === -1) return null;
      localData.notes[idx] = { ...localData.notes[idx], ...updates };
      persistLocalStore();
      return localData.notes[idx];
    },
    async deleteForUser(id: string, userId: string): Promise<boolean> {
      if (useMongo) {
        if (!mongoose.isValidObjectId(id)) return false;
        const res = await NoteModel.findOneAndDelete({ _id: id, userId });
        return Boolean(res);
      }
      const before = localData.notes.length;
      localData.notes = localData.notes.filter((n) => !(n.id === id && n.userId === userId));
      if (localData.notes.length !== before) {
        persistLocalStore();
        return true;
      }
      return false;
    },
  },

  bookmarks: {
    async listByPdfForUser(pdfId: string, userId: string): Promise<BookmarkRecord[]> {
      if (useMongo) {
        if (!mongoose.isValidObjectId(pdfId)) return [];
        const docs = await BookmarkModel.find({ pdfId, userId }).sort({ pageNumber: 1 });
        return docs.map((d) => normalizeDoc(d) as unknown as BookmarkRecord);
      }
      return localData.bookmarks
        .filter((b) => b.pdfId === pdfId && b.userId === userId)
        .sort((a, b) => a.pageNumber - b.pageNumber);
    },
    async create(input: Omit<BookmarkRecord, 'id' | 'createdAt' | 'updatedAt'>): Promise<BookmarkRecord> {
      const now = new Date().toISOString();
      if (useMongo) {
        const doc = await BookmarkModel.create(input);
        return normalizeDoc(doc) as unknown as BookmarkRecord;
      }
      const record: BookmarkRecord = { ...input, id: newId(), createdAt: now, updatedAt: now };
      localData.bookmarks.push(record);
      persistLocalStore();
      return record;
    },
    async deleteForUser(id: string, userId: string): Promise<boolean> {
      if (useMongo) {
        if (!mongoose.isValidObjectId(id)) return false;
        const res = await BookmarkModel.findOneAndDelete({ _id: id, userId });
        return Boolean(res);
      }
      const before = localData.bookmarks.length;
      localData.bookmarks = localData.bookmarks.filter((b) => !(b.id === id && b.userId === userId));
      if (localData.bookmarks.length !== before) {
        persistLocalStore();
        return true;
      }
      return false;
    },
  },
};
