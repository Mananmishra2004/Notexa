import { db } from '../config/database.ts';
import { runAgentOrchestrator } from '../ai/graphs/agentGraph.js';
import {
  loadConversationContext,
  saveConversationTurn,
} from '../ai/memory/conversationMemory.js';
import { indexPdfForUser, retrieveRelevantChunks } from '../ai/retrieval/ragService.js';
import { aiStore } from '../ai/services/aiStore.js';
import {
  evaluateQuizWorkflow,
  runNoteGenerationWorkflow,
  runQuizGenerationWorkflow,
  runStudyPlanWorkflow,
  saveGeneratedNoteForUser,
} from '../ai/agents/specializedAgents.js';
import {
  chatRequestSchema,
  confirmActionSchema,
  createConversationSchema,
  evaluateQuizSchema,
  generateNotesSchema,
  generateQuizSchema,
  generateStudyPlanSchema,
  indexDocumentSchema,
  pdfSearchSchema,
  toggleTopicSchema,
  updateConversationSchema,
} from '../ai/validators/schemas.js';

function sendSse(res, eventName, data) {
  if (res.writableEnded) return;
  res.write(`event: ${eventName}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

export async function chatWithAgent(req, res) {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'Authentication required.' });

  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat request.' });
  }

  const {
    conversationId,
    message,
    contextMode,
    pdfId,
    selectedPages,
    selectedText,
    noteId,
    regenerate,
  } = parsed.data;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let clientClosed = false;
  req.on('close', () => {
    clientClosed = true;
  });

  try {
    const memory = await loadConversationContext(userId, conversationId, message, {
      contextMode,
      pdfId,
      regenerate,
    });

    sendSse(res, 'conversation', {
      id: memory.conversation.id,
      title: memory.conversation.title,
      contextMode: memory.conversation.contextMode,
    });

    const result = await runAgentOrchestrator({
      userId,
      userMessage: message,
      contextMode,
      pdfId: pdfId || memory.conversation.activePdfId || '',
      selectedPages: selectedPages || [],
      selectedText: selectedText || '',
      noteId: noteId || '',
      recentMessages: memory.recentMessages,
      conversationSummary: memory.summary,
      relevantPast: memory.relevantPast,
      onEvent: (evt) => {
        if (clientClosed) return;
        sendSse(res, evt.type, evt);
      },
    });

    const updatedConv = await saveConversationTurn(
      userId,
      memory.conversation,
      memory.priorMessages,
      {
        userMessage: message,
        assistantMessage: result.answer,
        sources: result.sources,
        toolSteps: result.toolSteps,
        pendingActions: result.pendingActions,
        contextMode,
        pdfId: pdfId || memory.conversation.activePdfId || '',
      }
    );

    if (!clientClosed) {
      sendSse(res, 'done', {
        conversation: updatedConv,
        answer: result.answer,
        sources: result.sources,
        toolSteps: result.toolSteps,
        pendingActions: result.pendingActions,
      });
    }
  } catch (err) {
    console.error('AI chat error:', err);
    if (!clientClosed) {
      sendSse(res, 'error', {
        error: err?.message || 'AI Assistant encountered an unexpected error.',
      });
    }
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
}

export async function listConversations(req, res) {
  try {
    const conversations = await aiStore.conversations.listByUser(req.user.id);
    return res.json({
      conversations: conversations.map((c) => ({
        id: c.id,
        title: c.title,
        contextMode: c.contextMode,
        activePdfId: c.activePdfId,
        messageCount: (c.messages || []).length,
        updatedAt: c.updatedAt,
        createdAt: c.createdAt,
      })),
    });
  } catch (err) {
    console.error('List conversations error:', err);
    return res.status(500).json({ error: 'Failed to load AI conversations.' });
  }
}

export async function getConversation(req, res) {
  try {
    const conversation = await aiStore.conversations.findByIdForUser(req.params.id, req.user.id);
    if (!conversation) return res.status(404).json({ error: 'Conversation not found.' });
    return res.json({ conversation });
  } catch (err) {
    console.error('Get conversation error:', err);
    return res.status(500).json({ error: 'Failed to fetch conversation.' });
  }
}

export async function createConversation(req, res) {
  try {
    const parsed = createConversationSchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid conversation payload.' });
    }
    const conversation = await aiStore.conversations.create({
      userId: req.user.id,
      title: parsed.data.title || 'New Conversation',
      contextMode: parsed.data.contextMode || 'all_pdfs',
      activePdfId: parsed.data.activePdfId || '',
    });
    return res.status(201).json({ conversation });
  } catch (err) {
    console.error('Create conversation error:', err);
    return res.status(500).json({ error: 'Failed to create conversation.' });
  }
}

export async function updateConversation(req, res) {
  try {
    const parsed = updateConversationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid title.' });
    }
    const conversation = await aiStore.conversations.updateForUser(req.params.id, req.user.id, {
      title: parsed.data.title,
    });
    if (!conversation) return res.status(404).json({ error: 'Conversation not found.' });
    return res.json({ conversation });
  } catch (err) {
    console.error('Rename conversation error:', err);
    return res.status(500).json({ error: 'Failed to rename conversation.' });
  }
}

export async function deleteConversation(req, res) {
  try {
    const removed = await aiStore.conversations.deleteForUser(req.params.id, req.user.id);
    if (!removed) return res.status(404).json({ error: 'Conversation not found.' });
    return res.json({ message: 'Conversation deleted.' });
  } catch (err) {
    console.error('Delete conversation error:', err);
    return res.status(500).json({ error: 'Failed to delete conversation.' });
  }
}

export async function indexDocument(req, res) {
  try {
    const parsed = indexDocumentSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid document ID.' });
    }
    const result = await indexPdfForUser(req.user.id, parsed.data.pdfId, {
      force: Boolean(parsed.data.force),
    });
    return res.json(result);
  } catch (err) {
    console.error('Index PDF error:', err);
    const status = err?.message?.includes('not found') ? 404 : 500;
    return res.status(status).json({ error: err?.message || 'Failed to index PDF document.' });
  }
}

export async function searchPdfSemantic(req, res) {
  try {
    const parsed = pdfSearchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid search query.' });
    }
    const rag = await retrieveRelevantChunks({
      userId: req.user.id,
      query: parsed.data.query,
      pdfIds: parsed.data.pdfId ? [parsed.data.pdfId] : null,
      pageNumbers: parsed.data.pageNumbers || null,
      limit: parsed.data.limit || 8,
    });
    return res.json(rag);
  } catch (err) {
    console.error('Semantic search error:', err);
    return res.status(500).json({ error: err?.message || 'Semantic search failed.' });
  }
}

export async function generateNotes(req, res) {
  try {
    const parsed = generateNotesSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid note generation payload.' });
    }
    const result = await runNoteGenerationWorkflow(req.user.id, parsed.data);
    return res.json(result);
  } catch (err) {
    console.error('Generate notes error:', err);
    return res.status(500).json({ error: err?.message || 'Failed to generate notes.' });
  }
}

export async function generateQuiz(req, res) {
  try {
    const parsed = generateQuizSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid quiz request.' });
    }
    const result = await runQuizGenerationWorkflow(req.user.id, parsed.data);
    return res.status(201).json(result);
  } catch (err) {
    console.error('Generate quiz error:', err);
    return res.status(500).json({ error: err?.message || 'Failed to generate quiz.' });
  }
}

export async function listQuizzes(req, res) {
  try {
    const quizzes = await aiStore.quizzes.listByUser(req.user.id);
    return res.json({ quizzes });
  } catch (err) {
    console.error('List quizzes error:', err);
    return res.status(500).json({ error: 'Failed to load quizzes.' });
  }
}

export async function evaluateQuiz(req, res) {
  try {
    const parsed = evaluateQuizSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid quiz answers.' });
    }
    const quiz = await evaluateQuizWorkflow(req.user.id, req.params.id, parsed.data.answers);
    return res.json({ quiz });
  } catch (err) {
    console.error('Evaluate quiz error:', err);
    const status = err?.message?.includes('not found') ? 404 : 500;
    return res.status(status).json({ error: err?.message || 'Failed to evaluate quiz.' });
  }
}

export async function generateStudyPlan(req, res) {
  try {
    const parsed = generateStudyPlanSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid study plan request.' });
    }
    const studyPlan = await runStudyPlanWorkflow(req.user.id, parsed.data);
    return res.status(201).json({ studyPlan });
  } catch (err) {
    console.error('Generate study plan error:', err);
    return res.status(500).json({ error: err?.message || 'Failed to generate study plan.' });
  }
}

export async function listStudyPlans(req, res) {
  try {
    const studyPlans = await aiStore.studyPlans.listByUser(req.user.id);
    return res.json({ studyPlans });
  } catch (err) {
    console.error('List study plans error:', err);
    return res.status(500).json({ error: 'Failed to load study plans.' });
  }
}

export async function toggleStudyPlanTopic(req, res) {
  try {
    const parsed = toggleTopicSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid topic update.' });
    }
    const plan = await aiStore.studyPlans.findByIdForUser(req.params.id, req.user.id);
    if (!plan) return res.status(404).json({ error: 'Study plan not found.' });

    const topics = (plan.topics || []).map((t) =>
      t.id === parsed.data.topicId
        ? {
          ...t,
          completed: parsed.data.completed,
          completedAt: parsed.data.completed ? new Date().toISOString() : null,
        }
        : t
    );
    const completedCount = topics.filter((t) => t.completed).length;
    const progress = topics.length > 0 ? Math.round((completedCount / topics.length) * 100) : 0;

    const updated = await aiStore.studyPlans.updateForUser(plan.id, req.user.id, { topics, progress });
    return res.json({ studyPlan: updated });
  } catch (err) {
    console.error('Toggle study topic error:', err);
    return res.status(500).json({ error: 'Failed to update study topic.' });
  }
}

export async function deleteStudyPlan(req, res) {
  try {
    const removed = await aiStore.studyPlans.deleteForUser(req.params.id, req.user.id);
    if (!removed) return res.status(404).json({ error: 'Study plan not found.' });
    return res.json({ message: 'Study plan deleted.' });
  } catch (err) {
    console.error('Delete study plan error:', err);
    return res.status(500).json({ error: 'Failed to delete study plan.' });
  }
}

export async function confirmAgentAction(req, res) {
  try {
    const parsed = confirmActionSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid action payload.' });
    }

    const { type, pdfId, title, category, tags, aiDescription, htmlContent, mode } = parsed.data;
    if (type === 'rename_pdf') {
      if (!pdfId || !title) {
        return res.status(400).json({ error: 'PDF ID and new title are required.' });
      }
      const updated = await db.pdfs.updateForUser(pdfId, req.user.id, { title });
      if (!updated) return res.status(404).json({ error: 'PDF document not found.' });
      return res.json({ applied: true, pdf: updated, message: `Renamed PDF to "${updated.title}".` });
    }

    if (type === 'categorize_pdf') {
      if (!pdfId) return res.status(400).json({ error: 'PDF ID is required.' });
      const updated = await db.pdfs.updateForUser(pdfId, req.user.id, {
        category: category || '',
        tags: tags || [],
        aiDescription: aiDescription || '',
      });
      if (!updated) return res.status(404).json({ error: 'PDF document not found.' });
      return res.json({ applied: true, pdf: updated, message: `Updated organization metadata for "${updated.title}".` });
    }

    if (type === 'save_note') {
      const note = await saveGeneratedNoteForUser(req.user.id, {
        title: title || 'AI Study Notes',
        markdownContent: htmlContent || '',
        mode: mode || 'mixed',
      });
      return res.status(201).json({ applied: true, note, message: `Saved note "${note.title}".` });
    }

    return res.status(400).json({ error: 'Unsupported action type.' });
  } catch (err) {
    console.error('Confirm action error:', err);
    return res.status(500).json({ error: err?.message || 'Failed to execute confirmed action.' });
  }
}
