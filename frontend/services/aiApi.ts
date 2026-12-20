import { API_BASE_URL, apiClient, getAuthToken } from './api';
import type {
  AIConversation,
  AIConversationSummary,
  AIContextMode,
  AIPendingAction,
  AISourceReference,
  NoteDocument,
  PdfDocument,
  QuizDocument,
  StudyPlanDocument,
} from '../types';

export interface StreamChatParams {
  conversationId?: string;
  message: string;
  contextMode: AIContextMode;
  pdfId?: string;
  selectedPages?: number[];
  selectedText?: string;
  noteId?: string;
  regenerate?: boolean;
  signal?: AbortSignal;
  onConversation?: (conv: { id: string; title: string; contextMode: AIContextMode }) => void;
  onStatus?: (status: string) => void;
  onSources?: (sources: AISourceReference[]) => void;
  onAction?: (action: AIPendingAction) => void;
  onDelta?: (text: string) => void;
  onDone?: (payload: {
    conversation: AIConversation;
    answer: string;
    sources: AISourceReference[];
    toolSteps: string[];
    pendingActions: AIPendingAction[];
  }) => void;
  onError?: (message: string) => void;
}

export const aiApi = {
  streamChat: async (params: StreamChatParams): Promise<void> => {
    const token = getAuthToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(`${API_BASE_URL}/ai/chat`, {
      method: 'POST',
      credentials: 'include',
      signal: params.signal,
      headers,
      body: JSON.stringify({
        conversationId: params.conversationId || undefined,
        message: params.message,
        contextMode: params.contextMode,
        pdfId: params.pdfId || undefined,
        selectedPages: params.selectedPages && params.selectedPages.length > 0 ? params.selectedPages : undefined,
        selectedText: params.selectedText || undefined,
        noteId: params.noteId || undefined,
        regenerate: params.regenerate || undefined,
      }),
    });

    if (!response.ok || !response.body) {
      let errMsg = 'Failed to reach AI Assistant.';
      try {
        const json = (await response.json()) as { error?: string };
        if (json.error) errMsg = json.error;
      } catch {
        // ignore JSON parse failure
      }
      params.onError?.(errMsg);
      return;
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    const handleBlock = (block: string) => {
      const lines = block.split('\n');
      let eventName = 'message';
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith('event:')) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (dataLines.length === 0) return;
      try {
        const payload = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
        if (eventName === 'conversation') {
          params.onConversation?.(payload as { id: string; title: string; contextMode: AIContextMode });
        } else if (eventName === 'status') {
          params.onStatus?.(String(payload.message || ''));
        } else if (eventName === 'sources') {
          params.onSources?.((payload.sources as AISourceReference[]) || []);
        } else if (eventName === 'action') {
          params.onAction?.(payload.action as AIPendingAction);
        } else if (eventName === 'delta') {
          params.onDelta?.(String(payload.text || ''));
        } else if (eventName === 'done') {
          params.onDone?.(
            payload as {
              conversation: AIConversation;
              answer: string;
              sources: AISourceReference[];
              toolSteps: string[];
              pendingActions: AIPendingAction[];
            }
          );
        } else if (eventName === 'error') {
          params.onError?.(String(payload.error || 'AI Assistant error.'));
        }
      } catch {
        // ignore malformed chunk
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() || '';
      for (const block of blocks) {
        if (block.trim()) handleBlock(block);
      }
    }
    if (buffer.trim()) {
      handleBlock(buffer);
    }
  },

  listConversations: async (): Promise<AIConversationSummary[]> => {
    const { data } = await apiClient.get<{ conversations: AIConversationSummary[] }>('/ai/conversations');
    return data.conversations;
  },

  getConversation: async (id: string): Promise<AIConversation> => {
    const { data } = await apiClient.get<{ conversation: AIConversation }>(`/ai/conversations/${id}`);
    return data.conversation;
  },

  createConversation: async (payload?: {
    title?: string;
    contextMode?: AIContextMode;
    activePdfId?: string;
  }): Promise<AIConversation> => {
    const { data } = await apiClient.post<{ conversation: AIConversation }>('/ai/conversations', payload || {});
    return data.conversation;
  },

  renameConversation: async (id: string, title: string): Promise<AIConversation> => {
    const { data } = await apiClient.patch<{ conversation: AIConversation }>(`/ai/conversations/${id}`, {
      title,
    });
    return data.conversation;
  },

  deleteConversation: async (id: string): Promise<void> => {
    await apiClient.delete(`/ai/conversations/${id}`);
  },

  indexDocument: async (pdfId: string, force = false): Promise<{ chunkCount: number; pageCount: number }> => {
    const { data } = await apiClient.post('/ai/documents/index', { pdfId, force });
    return data;
  },

  searchPdfs: async (payload: {
    query: string;
    pdfId?: string;
    pageNumbers?: number[];
    limit?: number;
  }): Promise<{ chunks: Array<{ pdfId: string; pdfTitle: string; pageNumber: number; content: string; score: number }>; sources: AISourceReference[] }> => {
    const { data } = await apiClient.post('/ai/pdf/search', payload);
    return data;
  },

  generateNotes: async (payload: {
    action:
    | 'from_pdf'
    | 'improve_writing'
    | 'summarize_notes'
    | 'explain_content'
    | 'generate_examples'
    | 'interview_prep';
    pdfId?: string;
    noteId?: string;
    pageNumbers?: number[];
    content?: string;
    topic?: string;
    saveToNotes?: boolean;
    title?: string;
    imageDataUrl?: string;
  }): Promise<{
    title: string;
    markdown: string;
    htmlPreview: string;
    sources: AISourceReference[];
    savedNote: NoteDocument | null;
  }> => {
    const { data } = await apiClient.post('/ai/notes/generate', payload);
    return data;
  },

  generateQuiz: async (payload: {
    pdfId?: string;
    noteId?: string;
    topic?: string;
    difficulty?: 'beginner' | 'intermediate' | 'advanced';
    questionType?: 'mcq' | 'interview' | 'coding' | 'mixed';
    count?: number;
    pageNumbers?: number[];
    content?: string;
  }): Promise<{ quiz: QuizDocument; sources: AISourceReference[] }> => {
    const { data } = await apiClient.post('/ai/quiz/generate', payload);
    return data;
  },

  listQuizzes: async (): Promise<QuizDocument[]> => {
    const { data } = await apiClient.get<{ quizzes: QuizDocument[] }>('/ai/quizzes');
    return data.quizzes;
  },

  evaluateQuiz: async (
    quizId: string,
    answers: Array<{ questionId: string; userAnswer: string }>
  ): Promise<QuizDocument> => {
    const { data } = await apiClient.post<{ quiz: QuizDocument }>(`/ai/quizzes/${quizId}/evaluate`, {
      answers,
    });
    return data.quiz;
  },

  generateStudyPlan: async (payload: {
    goal: string;
    durationDays?: number;
    pdfIds?: string[];
    noteIds?: string[];
  }): Promise<StudyPlanDocument> => {
    const { data } = await apiClient.post<{ studyPlan: StudyPlanDocument }>('/ai/study-plan/generate', payload);
    return data.studyPlan;
  },

  listStudyPlans: async (): Promise<StudyPlanDocument[]> => {
    const { data } = await apiClient.get<{ studyPlans: StudyPlanDocument[] }>('/ai/study-plans');
    return data.studyPlans;
  },

  toggleStudyTopic: async (
    planId: string,
    topicId: string,
    completed: boolean
  ): Promise<StudyPlanDocument> => {
    const { data } = await apiClient.patch<{ studyPlan: StudyPlanDocument }>(`/ai/study-plans/${planId}/topic`, {
      topicId,
      completed,
    });
    return data.studyPlan;
  },

  deleteStudyPlan: async (planId: string): Promise<void> => {
    await apiClient.delete(`/ai/study-plans/${planId}`);
  },

  confirmAction: async (payload: {
    type: 'rename_pdf' | 'categorize_pdf' | 'save_note';
    pdfId?: string;
    title?: string;
    category?: string;
    tags?: string[];
    aiDescription?: string;
    htmlContent?: string;
    mode?: 'typing' | 'handwriting' | 'mixed';
  }): Promise<{ applied: boolean; message: string; pdf?: PdfDocument; note?: NoteDocument }> => {
    const { data } = await apiClient.post('/ai/actions/confirm', payload);
    return data;
  },
};
