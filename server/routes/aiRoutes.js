import { Router } from 'express';
import { requireAuth } from '../middleware/auth.ts';
import { aiChatRateLimit, aiIndexRateLimit } from '../ai/validators/rateLimiter.js';
import {
  chatWithAgent,
  confirmAgentAction,
  createConversation,
  deleteConversation,
  deleteStudyPlan,
  evaluateQuiz,
  generateNotes,
  generateQuiz,
  generateStudyPlan,
  getConversation,
  indexDocument,
  listConversations,
  listQuizzes,
  listStudyPlans,
  searchPdfSemantic,
  toggleStudyPlanTopic,
  updateConversation,
} from '../controllers/aiController.js';

const router = Router();
router.use(requireAuth);

router.post('/chat', aiChatRateLimit, chatWithAgent);

router.get('/conversations', listConversations);
router.post('/conversations', createConversation);
router.get('/conversations/:id', getConversation);
router.patch('/conversations/:id', updateConversation);
router.delete('/conversations/:id', deleteConversation);

router.post('/documents/index', aiIndexRateLimit, indexDocument);
router.post('/pdf/search', aiChatRateLimit, searchPdfSemantic);
router.post('/notes/generate', aiChatRateLimit, generateNotes);

router.post('/quiz/generate', aiChatRateLimit, generateQuiz);
router.get('/quizzes', listQuizzes);
router.post('/quizzes/:id/evaluate', aiChatRateLimit, evaluateQuiz);

router.post('/study-plan/generate', aiChatRateLimit, generateStudyPlan);
router.get('/study-plans', listStudyPlans);
router.patch('/study-plans/:id/topic', toggleStudyPlanTopic);
router.delete('/study-plans/:id', deleteStudyPlan);

router.post('/actions/confirm', confirmAgentAction);

export default router;
