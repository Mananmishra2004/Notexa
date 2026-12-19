import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mongoose from 'mongoose';
import { env } from '../../config/env.ts';
import { isUsingMongo } from '../../config/database.ts';
import {
  AIConversationModel,
  DocumentChunkModel,
  QuizModel,
  StudyPlanModel,
} from '../../models/mongooseModels.ts';

const AI_STORE_FILE = path.join(env.dataDir, 'notespace_ai.json');

let localAiData = {
  conversations: [],
  chunks: [],
  quizzes: [],
  studyPlans: [],
};
let localLoaded = false;

function ensureLocalLoaded() {
  if (localLoaded) return;
  localLoaded = true;
  fs.mkdirSync(env.dataDir, { recursive: true });
  if (fs.existsSync(AI_STORE_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(AI_STORE_FILE, 'utf-8'));
      localAiData = {
        conversations: Array.isArray(parsed.conversations) ? parsed.conversations : [],
        chunks: Array.isArray(parsed.chunks) ? parsed.chunks : [],
        quizzes: Array.isArray(parsed.quizzes) ? parsed.quizzes : [],
        studyPlans: Array.isArray(parsed.studyPlans) ? parsed.studyPlans : [],
      };
    } catch {
      localAiData = { conversations: [], chunks: [], quizzes: [], studyPlans: [] };
    }
  } else {
    persistLocalAiStore();
  }
}

function persistLocalAiStore() {
  fs.mkdirSync(env.dataDir, { recursive: true });
  const tempPath = `${AI_STORE_FILE}.${crypto.randomBytes(4).toString('hex')}.tmp`;
  fs.writeFileSync(tempPath, JSON.stringify(localAiData, null, 2), 'utf-8');
  fs.renameSync(tempPath, AI_STORE_FILE);
}

function newId() {
  return crypto.randomBytes(12).toString('hex');
}

function normalizeDoc(doc) {
  if (!doc) return null;
  const obj = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  const id = String(obj._id || obj.id || '');
  const out = { ...obj, id };
  delete out._id;
  delete out.__v;
  if (out.userId) out.userId = String(out.userId);
  if (out.pdfId) out.pdfId = String(out.pdfId);
  if (out.createdAt instanceof Date) out.createdAt = out.createdAt.toISOString();
  if (out.updatedAt instanceof Date) out.updatedAt = out.updatedAt.toISOString();
  return out;
}

export function cosineSimilarity(vecA, vecB) {
  if (!Array.isArray(vecA) || !Array.isArray(vecB) || vecA.length === 0 || vecA.length !== vecB.length) {
    return 0;
  }
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < vecA.length; i += 1) {
    const a = vecA[i];
    const b = vecB[i];
    dot += a * b;
    magA += a * a;
    magB += b * b;
  }
  const denom = Math.sqrt(magA) * Math.sqrt(magB);
  return denom === 0 ? 0 : dot / denom;
}

export const aiStore = {
  conversations: {
    async listByUser(userId) {
      if (isUsingMongo()) {
        const docs = await AIConversationModel.find({ userId }).sort({ updatedAt: -1 }).limit(50);
        return docs.map(normalizeDoc);
      }
      ensureLocalLoaded();
      return localAiData.conversations
        .filter((c) => c.userId === userId)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
        .slice(0, 50);
    },

    async findByIdForUser(id, userId) {
      if (isUsingMongo()) {
        if (!mongoose.isValidObjectId(id)) return null;
        const doc = await AIConversationModel.findOne({ _id: id, userId });
        return normalizeDoc(doc);
      }
      ensureLocalLoaded();
      return localAiData.conversations.find((c) => c.id === id && c.userId === userId) || null;
    },

    async create({ userId, title = 'New Chat', contextMode = 'all_pdfs', activePdfId = '' }) {
      const now = new Date().toISOString();
      if (isUsingMongo()) {
        const doc = await AIConversationModel.create({
          userId,
          title,
          summary: '',
          contextMode,
          activePdfId,
          messages: [],
        });
        return normalizeDoc(doc);
      }
      ensureLocalLoaded();
      const record = {
        id: newId(),
        userId,
        title,
        summary: '',
        contextMode,
        activePdfId,
        messages: [],
        createdAt: now,
        updatedAt: now,
      };
      localAiData.conversations.push(record);
      persistLocalAiStore();
      return record;
    },

    async updateForUser(id, userId, patch) {
      const updates = { ...patch, updatedAt: new Date().toISOString() };
      if (isUsingMongo()) {
        if (!mongoose.isValidObjectId(id)) return null;
        const doc = await AIConversationModel.findOneAndUpdate({ _id: id, userId }, updates, {  returnDocument: 'after' });
        return normalizeDoc(doc);
      }
      ensureLocalLoaded();
      const idx = localAiData.conversations.findIndex((c) => c.id === id && c.userId === userId);
      if (idx === -1) return null;
      localAiData.conversations[idx] = { ...localAiData.conversations[idx], ...updates };
      persistLocalAiStore();
      return localAiData.conversations[idx];
    },

    async deleteForUser(id, userId) {
      if (isUsingMongo()) {
        if (!mongoose.isValidObjectId(id)) return false;
        const res = await AIConversationModel.findOneAndDelete({ _id: id, userId });
        return Boolean(res);
      }
      ensureLocalLoaded();
      const before = localAiData.conversations.length;
      localAiData.conversations = localAiData.conversations.filter((c) => !(c.id === id && c.userId === userId));
      if (localAiData.conversations.length !== before) {
        persistLocalAiStore();
        return true;
      }
      return false;
    },

    async searchByUser(userId, query, excludeId = '', limit = 3) {
      const terms = String(query || '')
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t.length > 2);
      if (terms.length === 0) return [];
      const convs = await this.listByUser(userId);
      return convs
        .filter((c) => c.id !== excludeId)
        .map((c) => {
          const hay = `${c.title} ${c.summary || ''} ${(c.messages || [])
            .slice(-4)
            .map((m) => m.content)
            .join(' ')}`.toLowerCase();
          const score = terms.reduce((acc, term) => acc + (hay.includes(term) ? 1 : 0), 0);
          return { conv: c, score };
        })
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map((item) => ({
          id: item.conv.id,
          title: item.conv.title,
          summary: item.conv.summary || '',
          snippet: (item.conv.messages || []).slice(-2).map((m) => m.content).join(' ').slice(0, 260),
        }));
    },
  },

  chunks: {
    async replaceForPdf(userId, pdfId, chunks) {
      const now = new Date().toISOString();
      if (isUsingMongo()) {
        await DocumentChunkModel.deleteMany({ userId, pdfId });
        if (chunks.length === 0) return 0;
        await DocumentChunkModel.insertMany(
          chunks.map((chunk) => ({
            userId,
            pdfId,
            pdfTitle: chunk.pdfTitle,
            pageNumber: chunk.pageNumber,
            chunkIndex: chunk.chunkIndex,
            content: chunk.content,
            embedding: chunk.embedding,
          }))
        );
        return chunks.length;
      }
      ensureLocalLoaded();
      localAiData.chunks = localAiData.chunks.filter((c) => !(c.userId === userId && c.pdfId === pdfId));
      for (const chunk of chunks) {
        localAiData.chunks.push({
          id: newId(),
          userId,
          pdfId,
          pdfTitle: chunk.pdfTitle,
          pageNumber: chunk.pageNumber,
          chunkIndex: chunk.chunkIndex,
          content: chunk.content,
          embedding: chunk.embedding,
          createdAt: now,
        });
      }
      persistLocalAiStore();
      return chunks.length;
    },

    async countForPdf(userId, pdfId) {
      if (isUsingMongo()) {
        if (!mongoose.isValidObjectId(pdfId)) return 0;
        return DocumentChunkModel.countDocuments({ userId, pdfId });
      }
      ensureLocalLoaded();
      return localAiData.chunks.filter((c) => c.userId === userId && c.pdfId === pdfId).length;
    },

    async listByPdf(userId, pdfId, pageNumbers = null) {
      if (isUsingMongo()) {
        if (!mongoose.isValidObjectId(pdfId)) return [];
        const query = { userId, pdfId };
        if (Array.isArray(pageNumbers) && pageNumbers.length > 0) {
          query.pageNumber = { $in: pageNumbers };
        }
        const docs = await DocumentChunkModel.find(query).sort({ pageNumber: 1, chunkIndex: 1 }).limit(200);
        return docs.map(normalizeDoc);
      }
      ensureLocalLoaded();
      return localAiData.chunks
        .filter((c) => {
          if (c.userId !== userId || c.pdfId !== pdfId) return false;
          if (Array.isArray(pageNumbers) && pageNumbers.length > 0) {
            return pageNumbers.includes(c.pageNumber);
          }
          return true;
        })
        .sort((a, b) => a.pageNumber - b.pageNumber || a.chunkIndex - b.chunkIndex);
    },

    async vectorSearch({ userId, queryEmbedding, pdfIds = null, pageNumbers = null, limit = 8 }) {
      if (isUsingMongo() && Array.isArray(queryEmbedding) && queryEmbedding.length > 0) {
        const vectorIndexName = process.env.MONGODB_VECTOR_INDEX || 'document_chunks_vector_index';
        const filter = { userId: new mongoose.Types.ObjectId(userId) };
        if (Array.isArray(pdfIds) && pdfIds.length > 0) {
          const validObjectIds = pdfIds
            .filter((id) => mongoose.isValidObjectId(id))
            .map((id) => new mongoose.Types.ObjectId(id));
          if (validObjectIds.length > 0) {
            filter.pdfId = { $in: validObjectIds };
          }
        }
        if (Array.isArray(pageNumbers) && pageNumbers.length > 0) {
          filter.pageNumber = { $in: pageNumbers };
        }

        try {
          const results = await DocumentChunkModel.aggregate([
            {
              $vectorSearch: {
                index: vectorIndexName,
                path: 'embedding',
                queryVector: queryEmbedding,
                numCandidates: Math.max(40, limit * 8),
                limit,
                filter,
              },
            },
            {
              $project: {
                pdfId: 1,
                pdfTitle: 1,
                pageNumber: 1,
                chunkIndex: 1,
                content: 1,
                score: { $meta: 'vectorSearchScore' },
              },
            },
          ]);
          if (Array.isArray(results) && results.length > 0) {
            return results.map((r) => ({
              id: String(r._id),
              pdfId: String(r.pdfId),
              pdfTitle: r.pdfTitle || 'PDF Document',
              pageNumber: r.pageNumber,
              chunkIndex: r.chunkIndex,
              content: r.content,
              score: Number(r.score || 0),
            }));
          }
        } catch {
          // Atlas Vector Search index may not exist; fall back cleanly to Mongo cosine similarity
        }

        const mongoFilter = { userId };
        if (Array.isArray(pdfIds) && pdfIds.length > 0) {
          mongoFilter.pdfId = { $in: pdfIds.filter((id) => mongoose.isValidObjectId(id)) };
        }
        if (Array.isArray(pageNumbers) && pageNumbers.length > 0) {
          mongoFilter.pageNumber = { $in: pageNumbers };
        }
        const candidateDocs = await DocumentChunkModel.find(mongoFilter).limit(1200);
        return candidateDocs
          .map((doc) => {
            const norm = normalizeDoc(doc);
            const score = cosineSimilarity(queryEmbedding, norm.embedding);
            return { ...norm, score };
          })
          .sort((a, b) => b.score - a.score)
          .slice(0, limit);
      }

      ensureLocalLoaded();
      const candidates = localAiData.chunks.filter((c) => {
        if (c.userId !== userId) return false;
        if (Array.isArray(pdfIds) && pdfIds.length > 0 && !pdfIds.includes(c.pdfId)) return false;
        if (Array.isArray(pageNumbers) && pageNumbers.length > 0 && !pageNumbers.includes(c.pageNumber)) {
          return false;
        }
        return true;
      });
      return candidates
        .map((c) => ({
          ...c,
          score: Array.isArray(queryEmbedding) && queryEmbedding.length > 0
            ? cosineSimilarity(queryEmbedding, c.embedding)
            : 0,
        }))
        .sort((a, b) => b.score - a.score)
        .slice(0, limit);
    },
  },

  quizzes: {
    async create(payload) {
      const now = new Date().toISOString();
      if (isUsingMongo()) {
        const doc = await QuizModel.create({
          userId: payload.userId,
          title: payload.title,
          difficulty: payload.difficulty || 'intermediate',
          topic: payload.topic || '',
          sourcePdfIds: payload.sourcePdfIds || [],
          sourceNoteIds: payload.sourceNoteIds || [],
          questions: payload.questions || [],
          score: payload.score || 0,
          totalQuestions: payload.totalQuestions || (payload.questions || []).length,
          weakTopics: payload.weakTopics || [],
        });
        return normalizeDoc(doc);
      }
      ensureLocalLoaded();
      const record = {
        id: newId(),
        userId: payload.userId,
        title: payload.title,
        difficulty: payload.difficulty || 'intermediate',
        topic: payload.topic || '',
        sourcePdfIds: payload.sourcePdfIds || [],
        sourceNoteIds: payload.sourceNoteIds || [],
        questions: payload.questions || [],
        score: payload.score || 0,
        totalQuestions: payload.totalQuestions || (payload.questions || []).length,
        weakTopics: payload.weakTopics || [],
        createdAt: now,
        updatedAt: now,
      };
      localAiData.quizzes.push(record);
      persistLocalAiStore();
      return record;
    },

    async listByUser(userId) {
      if (isUsingMongo()) {
        const docs = await QuizModel.find({ userId }).sort({ createdAt: -1 }).limit(40);
        return docs.map(normalizeDoc);
      }
      ensureLocalLoaded();
      return localAiData.quizzes
        .filter((q) => q.userId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 40);
    },

    async findByIdForUser(id, userId) {
      if (isUsingMongo()) {
        if (!mongoose.isValidObjectId(id)) return null;
        const doc = await QuizModel.findOne({ _id: id, userId });
        return normalizeDoc(doc);
      }
      ensureLocalLoaded();
      return localAiData.quizzes.find((q) => q.id === id && q.userId === userId) || null;
    },

    async updateForUser(id, userId, patch) {
      const updates = { ...patch, updatedAt: new Date().toISOString() };
      if (isUsingMongo()) {
        if (!mongoose.isValidObjectId(id)) return null;
        const doc = await QuizModel.findOneAndUpdate({ _id: id, userId }, updates, {  returnDocument: 'after' });
        return normalizeDoc(doc);
      }
      ensureLocalLoaded();
      const idx = localAiData.quizzes.findIndex((q) => q.id === id && q.userId === userId);
      if (idx === -1) return null;
      localAiData.quizzes[idx] = { ...localAiData.quizzes[idx], ...updates };
      persistLocalAiStore();
      return localAiData.quizzes[idx];
    },
  },

  studyPlans: {
    async create(payload) {
      const now = new Date().toISOString();
      if (isUsingMongo()) {
        const doc = await StudyPlanModel.create({
          userId: payload.userId,
          title: payload.title,
          goal: payload.goal || '',
          durationDays: payload.durationDays || 7,
          topics: payload.topics || [],
          schedule: payload.schedule || [],
          progress: payload.progress || 0,
          sourcePdfIds: payload.sourcePdfIds || [],
          sourceNoteIds: payload.sourceNoteIds || [],
        });
        return normalizeDoc(doc);
      }
      ensureLocalLoaded();
      const record = {
        id: newId(),
        userId: payload.userId,
        title: payload.title,
        goal: payload.goal || '',
        durationDays: payload.durationDays || 7,
        topics: payload.topics || [],
        schedule: payload.schedule || [],
        progress: payload.progress || 0,
        sourcePdfIds: payload.sourcePdfIds || [],
        sourceNoteIds: payload.sourceNoteIds || [],
        createdAt: now,
        updatedAt: now,
      };
      localAiData.studyPlans.push(record);
      persistLocalAiStore();
      return record;
    },

    async listByUser(userId) {
      if (isUsingMongo()) {
        const docs = await StudyPlanModel.find({ userId }).sort({ createdAt: -1 }).limit(30);
        return docs.map(normalizeDoc);
      }
      ensureLocalLoaded();
      return localAiData.studyPlans
        .filter((p) => p.userId === userId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, 30);
    },

    async findByIdForUser(id, userId) {
      if (isUsingMongo()) {
        if (!mongoose.isValidObjectId(id)) return null;
        const doc = await StudyPlanModel.findOne({ _id: id, userId });
        return normalizeDoc(doc);
      }
      ensureLocalLoaded();
      return localAiData.studyPlans.find((p) => p.id === id && p.userId === userId) || null;
    },

    async updateForUser(id, userId, patch) {
      const updates = { ...patch, updatedAt: new Date().toISOString() };
      if (isUsingMongo()) {
        if (!mongoose.isValidObjectId(id)) return null;
        const doc = await StudyPlanModel.findOneAndUpdate({ _id: id, userId }, updates, { returnDocument: 'after' });
        return normalizeDoc(doc);
      }
      ensureLocalLoaded();
      const idx = localAiData.studyPlans.findIndex((p) => p.id === id && p.userId === userId);
      if (idx === -1) return null;
      localAiData.studyPlans[idx] = { ...localAiData.studyPlans[idx], ...updates };
      persistLocalAiStore();
      return localAiData.studyPlans[idx];
    },

    async deleteForUser(id, userId) {
      if (isUsingMongo()) {
        if (!mongoose.isValidObjectId(id)) return false;
        const res = await StudyPlanModel.findOneAndDelete({ _id: id, userId });
        return Boolean(res);
      }
      ensureLocalLoaded();
      const before = localAiData.studyPlans.length;
      localAiData.studyPlans = localAiData.studyPlans.filter((p) => !(p.id === id && p.userId === userId));
      if (localAiData.studyPlans.length !== before) {
        persistLocalAiStore();
        return true;
      }
      return false;
    },
  },

  async deleteAllForUser(userId) {
    if (!userId) return;
    if (isUsingMongo()) {
      await Promise.all([
        AIConversationModel.deleteMany({ userId }),
        DocumentChunkModel.deleteMany({ userId }),
        QuizModel.deleteMany({ userId }),
        StudyPlanModel.deleteMany({ userId }),
      ]);
      return;
    }
    ensureLocalLoaded();
    localAiData.conversations = localAiData.conversations.filter((c) => c.userId !== userId);
    localAiData.chunks = localAiData.chunks.filter((c) => c.userId !== userId);
    localAiData.quizzes = localAiData.quizzes.filter((q) => q.userId !== userId);
    localAiData.studyPlans = localAiData.studyPlans.filter((p) => p.userId !== userId);
    persistLocalAiStore();
  },
};
