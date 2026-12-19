import { DynamicStructuredTool } from '@langchain/core/tools';
import { z } from 'zod';
import { runQuizGenerationWorkflow } from '../agents/specializedAgents.js';

export function createQuestionTools(trustedCtx) {
  const { userId, emitStatus, recordSources } = trustedCtx;

  const generateQuestions = new DynamicStructuredTool({
    name: 'generateQuestions',
    description: 'Generate practice, MCQ, interview, or coding questions from a PDF document or topic.',
    schema: z.object({
      pdfId: z.string().optional().describe('Optional PDF document ID to generate questions from'),
      topic: z.string().max(250).optional().describe('Topic focus for questions'),
      difficulty: z.enum(['beginner', 'intermediate', 'advanced']).optional().describe('Difficulty level'),
      questionType: z.enum(['mcq', 'interview', 'coding', 'mixed']).optional().describe('Question format'),
      count: z.number().int().min(1).max(15).optional().describe('Number of questions to generate'),
      pageNumbers: z.array(z.number().int().min(1)).max(15).optional().describe('Optional PDF page numbers'),
    }),
    func: async ({ pdfId, topic, difficulty, questionType, count, pageNumbers }) => {
      emitStatus?.('Generating questions...');
      const targetPdfId =
        pdfId ||
        (trustedCtx.contextMode === 'current_pdf' || trustedCtx.contextMode === 'selected_pages'
          ? trustedCtx.pdfId
          : undefined);
      const { quiz, sources } = await runQuizGenerationWorkflow(userId, {
        pdfId: targetPdfId || undefined,
        topic: topic || undefined,
        difficulty: difficulty || 'intermediate',
        questionType: questionType || 'mixed',
        count: count || 5,
        pageNumbers: pageNumbers || (trustedCtx.selectedPages?.length ? trustedCtx.selectedPages : undefined),
      });
      if (sources?.length) {
        recordSources?.(sources);
      }
      return JSON.stringify({
        quizId: quiz.id,
        title: quiz.title,
        difficulty: quiz.difficulty,
        totalQuestions: quiz.totalQuestions,
        questions: quiz.questions.map((q, idx) => ({
          number: idx + 1,
          type: q.type,
          question: q.question,
          options: q.options,
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
          topic: q.topic,
        })),
      });
    },
  });

  return [generateQuestions];
}
