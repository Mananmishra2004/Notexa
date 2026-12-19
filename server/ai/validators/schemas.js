import { z } from 'zod';

export const contextModeSchema = z.enum([
  'current_pdf',
  'selected_pages',
  'all_pdfs',
  'saved_notes',
  'general',
]);

export const chatRequestSchema = z.object({
  conversationId: z.string().max(80).optional(),
  message: z.string().trim().min(1, 'Message cannot be empty').max(6000),
  contextMode: contextModeSchema.optional().default('all_pdfs'),
  pdfId: z.string().max(80).optional(),
  selectedPages: z.array(z.number().int().min(1).max(2000)).max(30).optional(),
  selectedText: z.string().max(6000).optional(),
  noteId: z.string().max(80).optional(),
  regenerate: z.boolean().optional(),
});

export const createConversationSchema = z.object({
  title: z.string().trim().min(1).max(160).optional(),
  contextMode: contextModeSchema.optional(),
  activePdfId: z.string().max(80).optional(),
});

export const updateConversationSchema = z.object({
  title: z.string().trim().min(1, 'Conversation title cannot be empty').max(160),
});

export const indexDocumentSchema = z.object({
  pdfId: z.string().min(1).max(80),
  force: z.boolean().optional(),
});

export const pdfSearchSchema = z.object({
  query: z.string().trim().min(1).max(1000),
  pdfId: z.string().max(80).optional(),
  pageNumbers: z.array(z.number().int().min(1).max(2000)).max(30).optional(),
  limit: z.number().int().min(1).max(20).optional(),
});

export const generateQuizSchema = z.object({
  pdfId: z.string().max(80).optional(),
  noteId: z.string().max(80).optional(),
  topic: z.string().trim().max(300).optional(),
  difficulty: z.enum(['beginner', 'intermediate', 'advanced']).optional().default('intermediate'),
  questionType: z.enum(['mcq', 'interview', 'coding', 'mixed']).optional().default('mixed'),
  count: z.number().int().min(1).max(15).optional().default(5),
  pageNumbers: z.array(z.number().int().min(1).max(2000)).max(25).optional(),
  content: z.string().max(15000).optional(),
});

export const evaluateQuizSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        userAnswer: z.string().max(6000),
      })
    )
    .min(1),
});

export const generateNotesSchema = z.object({
  action: z
    .enum([
      'from_pdf',
      'summarize_pdf',
      'improve_writing',
      'summarize_notes',
      'explain_content',
      'generate_examples',
      'interview_prep',
    ])
    .optional()
    .default('summarize_pdf'),
  pdfId: z.string().max(80).optional(),
  noteId: z.string().max(80).optional(),
  pageNumbers: z.array(z.number().int().min(1).max(2000)).max(25).optional(),
  content: z.string().max(15000).optional(),
  topic: z.string().max(300).optional(),
  title: z.string().max(180).optional(),
  imageDataUrl: z.string().max(8_000_000).optional(),
  saveToNotes: z.boolean().optional().default(false),
});

export const generateStudyPlanSchema = z.object({
  goal: z.string().trim().min(1, 'Study goal is required').max(500),
  durationDays: z.number().int().min(1).max(30).optional().default(7),
  pdfIds: z.array(z.string().max(80)).max(20).optional().default([]),
  noteIds: z.array(z.string().max(80)).max(20).optional().default([]),
});

export const toggleTopicSchema = z.object({
  topicId: z.string().min(1, 'Topic ID is required'),
  completed: z.boolean(),
});

export const confirmActionSchema = z.object({
  type: z.enum(['rename_pdf', 'categorize_pdf', 'save_note']),
  pdfId: z.string().max(80).optional(),
  title: z.string().max(180).optional(),
  category: z.string().max(80).optional(),
  tags: z.array(z.string().max(50)).max(15).optional(),
  aiDescription: z.string().max(1000).optional(),
  htmlContent: z.string().max(60000).optional(),
  mode: z.enum(['typing', 'handwriting', 'mixed']).optional().default('mixed'),
});
