import crypto from 'node:crypto';
import { aiStore } from '../services/aiStore.js';
import { isGeminiConfigured, runInteraction } from '../services/geminiClient.js';

export async function loadConversationContext(userId, conversationId, userQuery, opts = {}) {
  let conversation = null;
  if (conversationId) {
    conversation = await aiStore.conversations.findByIdForUser(conversationId, userId);
  }
  if (!conversation) {
    conversation = await aiStore.conversations.create({
      userId,
      title: makeConversationTitle(userQuery),
      contextMode: opts.contextMode || 'all_pdfs',
      activePdfId: opts.pdfId || '',
    });
  }

  let messages = Array.isArray(conversation.messages) ? [...conversation.messages] : [];
  if (opts.regenerate && messages.length > 0) {
    // Drop trailing assistant message(s) so the last user prompt can be regenerated
    while (messages.length > 0 && messages[messages.length - 1].role === 'assistant') {
      messages.pop();
    }
    if (messages.length > 0 && messages[messages.length - 1].role === 'user') {
      // Remove duplicate trailing user message if caller re-sends it
      messages.pop();
    }
  }

  const recentMessages = messages.slice(-10);
  const relevantPast = await aiStore.conversations.searchByUser(userId, userQuery, conversation.id, 3);

  return {
    conversation,
    priorMessages: messages,
    recentMessages,
    summary: conversation.summary || '',
    relevantPast,
  };
}

export function makeConversationTitle(text) {
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return 'New Conversation';
  return clean.length > 52 ? `${clean.slice(0, 49)}...` : clean;
}

export async function saveConversationTurn(
  userId,
  conversation,
  priorMessages,
  { userMessage, assistantMessage, sources, toolSteps, pendingActions, contextMode, pdfId }
) {
  const now = new Date().toISOString();
  const nextMessages = [
    ...priorMessages,
    {
      id: `msg_${crypto.randomBytes(6).toString('hex')}`,
      role: 'user',
      content: userMessage,
      sources: [],
      toolSteps: [],
      pendingActions: [],
      createdAt: now,
    },
    {
      id: `msg_${crypto.randomBytes(6).toString('hex')}`,
      role: 'assistant',
      content: assistantMessage,
      sources: sources || [],
      toolSteps: toolSteps || [],
      pendingActions: pendingActions || [],
      createdAt: new Date().toISOString(),
    },
  ];

  let nextSummary = conversation.summary || '';
  if (nextMessages.length >= 12 && nextMessages.length % 4 === 0 && isGeminiConfigured()) {
    try {
      const digest = nextMessages
        .slice(0, -4)
        .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 400)}`)
        .join('\n');
      const res = await runInteraction({
        system_instruction: 'Summarize this conversation concisely in 4-6 bullet points preserving user goals, documents discussed, and decisions.',
        input: digest,
      });
      if (res.output_text) {
        nextSummary = res.output_text.slice(0, 1500);
      }
    } catch {
      // preserve existing summary if summarization fails
    }
  }

  const shouldRetitle =
    !conversation.title ||
    conversation.title === 'New Conversation' ||
    priorMessages.length === 0;

  return aiStore.conversations.updateForUser(conversation.id, userId, {
    title: shouldRetitle ? makeConversationTitle(userMessage) : conversation.title,
    summary: nextSummary,
    contextMode: contextMode || conversation.contextMode || 'all_pdfs',
    activePdfId: pdfId !== undefined ? pdfId : conversation.activePdfId || '',
    messages: nextMessages,
  });
}
