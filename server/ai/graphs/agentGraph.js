import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import { db } from '../../config/database.ts';
import { stripHtmlToPlainText } from '../../utils/sanitize.ts';
import { buildOrchestratorSystemPrompt, wrapUntrustedContext } from '../prompts/systemPrompts.js';
import { retrieveRelevantChunks } from '../retrieval/ragService.js';
import { extractInteractionText, streamInteraction } from '../services/geminiClient.js';
import { createToolsForContext } from '../tools/index.js';
import { computePdfStatsForUser } from '../tools/pdfTools.js';

const AgentGraphState = Annotation.Root({
  userId: Annotation({ reducer: (_a, b) => b, default: () => '' }),
  userMessage: Annotation({ reducer: (_a, b) => b, default: () => '' }),
  contextMode: Annotation({ reducer: (_a, b) => b, default: () => 'all_pdfs' }),
  pdfId: Annotation({ reducer: (_a, b) => b, default: () => '' }),
  noteId: Annotation({ reducer: (_a, b) => b, default: () => '' }),
  selectedPages: Annotation({ reducer: (_a, b) => b, default: () => [] }),
  selectedText: Annotation({ reducer: (_a, b) => b, default: () => '' }),
  recentMessages: Annotation({ reducer: (_a, b) => b, default: () => [] }),
  conversationSummary: Annotation({ reducer: (_a, b) => b, default: () => '' }),
  relevantPast: Annotation({ reducer: (_a, b) => b, default: () => [] }),
  systemInstruction: Annotation({ reducer: (_a, b) => b, default: () => '' }),
  interactionInput: Annotation({ reducer: (_a, b) => b, default: () => [] }),
  lastInteractionId: Annotation({ reducer: (_a, b) => b, default: () => '' }),
  pendingToolResults: Annotation({ reducer: (_a, b) => b, default: () => [] }),
  pendingToolCalls: Annotation({ reducer: (_a, b) => b, default: () => [] }),
  sources: Annotation({
    reducer: (prev, next) => {
      const merged = new Map();
      for (const s of [...(prev || []), ...(next || [])]) {
        if (!s?.pdfId) continue;
        const key = `${s.pdfId}:${s.pageNumber || 0}`;
        if (!merged.has(key)) merged.set(key, s);
      }
      return Array.from(merged.values());
    },
    default: () => [],
  }),
  toolSteps: Annotation({
    reducer: (prev, next) => Array.from(new Set([...(prev || []), ...(next || [])])),
    default: () => [],
  }),
  stepCount: Annotation({ reducer: (_a, b) => b, default: () => 0 }),
  finalAnswer: Annotation({ reducer: (_a, b) => b, default: () => '' }),
});

const TOOL_STATUS_LABELS = {
  searchUserPDFs: 'Searching uploaded PDFs...',
  searchPDFContent: 'Searching inside PDFs...',
  getPDFStats: 'Counting PDF pages and words...',
  summarizePDF: 'Summarizing PDF document...',
  generateQuestions: 'Generating study questions...',
};

// Keep the model's input small — bounded history + bounded tool rounds
const MAX_HISTORY_TURNS = 6;
const MAX_TOOL_STEPS = 4;

// ─────────────────────────────────────────────────────────────────────
// Build initial prompt input
// ─────────────────────────────────────────────────────────────────────
function buildInitialPromptInput(state, ragBlock) {
  const turns = [];

  // Only the last 6 messages — older context is already condensed in
  // conversationSummary. This keeps latency under control.
  const recent = (state.recentMessages || []).slice(-MAX_HISTORY_TURNS);

  for (const msg of recent) {
    if (!msg?.content) continue;
    if (msg.role === 'user') {
      turns.push({
        type: 'user_input',
        content: [{ type: 'text', text: msg.content }],
      });
    } else if (msg.role === 'assistant') {
      turns.push({
        type: 'model_output',
        content: [{ type: 'text', text: msg.content }],
      });
    }
  }

  const contextParts = [];
  if (state.selectedText && state.selectedText.trim()) {
    contextParts.push(
      wrapUntrustedContext(
        state.selectedPages?.length
          ? `Selected Passage (Page ${state.selectedPages.join(', ')})`
          : 'Selected Passage',
        state.selectedText.trim()
      )
    );
  }
  if (ragBlock) contextParts.push(ragBlock);
  contextParts.push(`User request: ${state.userMessage}`);

  turns.push({
    type: 'user_input',
    content: [{ type: 'text', text: contextParts.join('\n\n') }],
  });

  return turns;
}

// ─────────────────────────────────────────────────────────────────────
// Prepare context node
// ─────────────────────────────────────────────────────────────────────
async function prepareContextNode(state, config) {
  const emit = config?.configurable?.onEvent;
  const userId = config?.configurable?.userId;
  if (!userId) {
    throw new Error('Trusted user identity missing in AI context.');
  }

  emit?.({ type: 'status', message: 'Analyzing your request...' });

  let activePdfTitle = '';
  let activePdfStats = null;
  if (state.pdfId) {
    const activePdf = await db.pdfs.findByIdForUser(state.pdfId, userId);
    if (activePdf && !activePdf.isDeleted) {
      activePdfTitle = activePdf.title;
      try {
        activePdfStats = await computePdfStatsForUser(userId, state.pdfId);
      } catch (err) {
        console.warn('[AgentGraph] PDF stats computation failed:', err?.message || err);
        activePdfStats = {
          pdfId: activePdf.id,
          title: activePdf.title,
          totalPages: Number(activePdf.pageCount) || 1,
          pagesWithText: 0,
          totalWords: 0,
          totalCharacters: 0,
          wordsPerPage: [],
        };
      }
    }
  }

  let ragBlock = '';
  let initialSources = [];
  const initialSteps = ['Analyzing your request...'];

  if (state.noteId || state.contextMode === 'saved_notes') {
    emit?.({ type: 'status', message: 'Reading your notes...' });
    initialSteps.push('Reading your notes...');
    try {
      const noteBlocks = [];
      if (state.noteId) {
        const note = await db.notes.findByIdForUser(state.noteId, userId);
        if (note && !note.isDeleted) {
          const text = (note.pages || [])
            .map((p, idx) => {
              const clean = stripHtmlToPlainText(p.htmlContent || '');
              return clean ? `Page ${idx + 1}: ${clean}` : '';
            })
            .filter(Boolean)
            .join('\n');
          if (text) noteBlocks.push(wrapUntrustedContext(`Note: ${note.title}`, text));
        }
      } else {
        const notes = (await db.notes.listByUser(userId)).filter((n) => !n.isDeleted).slice(0, 6);
        for (const n of notes) {
          const text = (n.pages || [])
            .map((p) => stripHtmlToPlainText(p.htmlContent || ''))
            .filter(Boolean)
            .join(' ');
          if (text) noteBlocks.push(wrapUntrustedContext(`Note: ${n.title}`, text.slice(0, 1500)));
        }
      }
      if (noteBlocks.length > 0) {
        ragBlock = noteBlocks.join('\n\n');
      }
    } catch (err) {
      console.warn('[AgentGraph] Note context loading failed:', err?.message || err);
    }
  }

  if (['current_pdf', 'selected_pages', 'all_pdfs'].includes(state.contextMode)) {
    emit?.({ type: 'status', message: 'Searching uploaded PDFs...' });
    initialSteps.push('Searching uploaded PDFs...');
    try {
      const rag = await retrieveRelevantChunks({
        userId,
        query: state.userMessage,
        pdfIds:
          (state.contextMode === 'current_pdf' || state.contextMode === 'selected_pages') &&
            state.pdfId
            ? [state.pdfId]
            : null,
        pageNumbers:
          state.contextMode === 'selected_pages' && state.selectedPages?.length > 0
            ? state.selectedPages
            : null,
        limit: 6,
      });
      if (rag.chunks.length > 0) {
        emit?.({ type: 'status', message: 'Retrieving relevant pages...' });
        initialSteps.push('Retrieving relevant pages...');
        initialSources = rag.sources;
        if (initialSources.length > 0) {
          emit?.({ type: 'sources', sources: initialSources });
        }
        ragBlock = rag.chunks
          .map((c) =>
            wrapUntrustedContext(`${c.pdfTitle} - Page ${c.pageNumber}`, c.content)
          )
          .join('\n\n');
      }
    } catch (err) {
      console.warn('[AgentGraph] RAG retrieval failed:', err?.message || err);
    }
  }

  const systemInstruction = buildOrchestratorSystemPrompt({
    contextMode: state.contextMode,
    activePdfId: state.pdfId,
    activePdfTitle,
    activePdfStats,
    selectedPages: state.selectedPages,
    conversationSummary: state.conversationSummary,
    relevantPastConversations: state.relevantPast,
  });

  return {
    userId,
    systemInstruction,
    interactionInput: buildInitialPromptInput(state, ragBlock),
    sources: initialSources,
    toolSteps: initialSteps,
  };
}

// ─────────────────────────────────────────────────────────────────────
// Agent model node
// ─────────────────────────────────────────────────────────────────────
async function agentModelNode(state, config) {
  const emit = config?.configurable?.onEvent;
  const declarations = config?.configurable?.toolDeclarations || [];

  const isFinalTurn = state.stepCount >= MAX_TOOL_STEPS;

  if (isFinalTurn) {
    emit?.({ type: 'status', message: 'Finalizing response...' });
  }

  // Use stateful server-side Interactions API mode (`store: true` + `previous_interaction_id`)
  // so Gemini automatically preserves encrypted `thought_signature` values across tool calls
  // (stateless replay of function_call steps triggers 400 missing thought_signature).
  const useStatefulContinuation =
    Boolean(state.lastInteractionId) &&
    Array.isArray(state.pendingToolResults) &&
    state.pendingToolResults.length > 0;

  const streamParams = {
    store: true,
    system_instruction: state.systemInstruction,
    input: useStatefulContinuation ? state.pendingToolResults : state.interactionInput,
    tools: isFinalTurn ? undefined : declarations,
  };
  if (useStatefulContinuation) {
    streamParams.previous_interaction_id = state.lastInteractionId;
  }

  const stream = await streamInteraction(streamParams);

  let streamedText = '';
  let completedInteraction = null;
  let capturedInteractionId = '';
  const stepsByIndex = new Map();
  const argBuffersByIndex = new Map();
  const thoughtSignaturesByIndex = new Map();
  const thoughtSummariesByIndex = new Map();
  const fallbackSteps = [];

  // Normalize all @google/genai v2.x Interactions SSE event shapes:
  // - step.start { index, step } (carries thought, function_call, model_output metadata)
  // - step.delta { index, delta } (carries text, thought_signature, thought_summary, or arguments_delta)
  // - step.stop  { index } (marks step complete; rarely carries event.step)
  // - interaction.completed { interaction } (may omit steps/output_text in streaming mode)
  for await (const event of stream) {
    const type = event?.event_type || event?.type;
    const idx = typeof event?.index === 'number' ? event.index : fallbackSteps.length;

    if ((type === 'step.start' || type === 'step.stop' || type === 'step.completed') && event.step) {
      const prev = stepsByIndex.get(idx);
      const copy = prev ? { ...prev, ...event.step } : { ...event.step };
      stepsByIndex.set(idx, copy);
      fallbackSteps.push(copy);

      if (copy.type === 'thought' && typeof copy.signature === 'string' && copy.signature) {
        thoughtSignaturesByIndex.set(idx, copy.signature);
      }

      // Handle non-delta inline text arriving on step.start/stop
      if (copy.type === 'model_output' && Array.isArray(copy.content)) {
        const inlineText = copy.content
          .filter((b) => b?.type === 'text' && typeof b.text === 'string')
          .map((b) => b.text)
          .join('');
        if (inlineText && !streamedText) {
          streamedText += inlineText;
          emit?.({ type: 'delta', text: inlineText });
        }
      }
    }

    if (type === 'step.delta' && event.delta) {
      if (event.delta.type === 'arguments_delta' && typeof event.delta.arguments === 'string') {
        const prevArgs = argBuffersByIndex.get(idx) || '';
        argBuffersByIndex.set(idx, prevArgs + event.delta.arguments);
      } else if (
        event.delta.type === 'thought_signature' &&
        typeof event.delta.signature === 'string' &&
        event.delta.signature
      ) {
        const prevSig = thoughtSignaturesByIndex.get(idx) || '';
        thoughtSignaturesByIndex.set(idx, prevSig + event.delta.signature);
        if (!stepsByIndex.has(idx)) {
          stepsByIndex.set(idx, { type: 'thought', signature: event.delta.signature });
        }
      } else if (event.delta.type === 'thought_summary' && event.delta.content) {
        const list = thoughtSummariesByIndex.get(idx) || [];
        list.push(event.delta.content);
        thoughtSummariesByIndex.set(idx, list);
        if (!stepsByIndex.has(idx)) {
          stepsByIndex.set(idx, { type: 'thought' });
        }
      }
    }

    const textDelta =
      (event?.delta?.type === 'text' ? event.delta.text : '') ||
      (!event?.delta?.type ? event?.delta?.text : '') ||
      event?.text_delta?.text ||
      event?.content_block_delta?.delta?.text ||
      '';
    if (textDelta) {
      streamedText += textDelta;
      emit?.({ type: 'delta', text: textDelta });
    }

    if (event?.interaction?.id && typeof event.interaction.id === 'string') {
      capturedInteractionId = event.interaction.id;
    }

    if (
      (type === 'interaction.completed' ||
        type === 'interaction.complete' ||
        type === 'done') &&
      event.interaction
    ) {
      completedInteraction = event.interaction;
    }
  }

  // Finalize streamed function_call arguments AND thought signatures/summaries
  const collectedSteps = Array.from(stepsByIndex.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([idx, step]) => {
      const next = { ...step };
      const rawArgs = argBuffersByIndex.get(idx);
      if (next.type === 'function_call' && rawArgs) {
        try {
          next.arguments = JSON.parse(rawArgs);
        } catch {
          next.arguments = next.arguments || {};
        }
      }
      if (next.type === 'function_call' && typeof next.arguments === 'string') {
        try {
          next.arguments = JSON.parse(next.arguments);
        } catch {
          next.arguments = {};
        }
      }
      const sig = thoughtSignaturesByIndex.get(idx);
      if (sig && next.type === 'thought' && !next.signature) {
        next.signature = sig;
      } else if (sig && next.type === 'thought' && sig.length > String(next.signature || '').length) {
        next.signature = sig;
      }
      const summaries = thoughtSummariesByIndex.get(idx);
      if (next.type === 'thought' && summaries && (!Array.isArray(next.summary) || next.summary.length === 0)) {
        next.summary = summaries;
      }
      return next;
    });

  // Also capture signatures attached to thought steps inside completedInteraction.steps
  const completedSteps = Array.isArray(completedInteraction?.steps)
    ? completedInteraction.steps
    : [];
  const completedHasThoughtSigs = completedSteps.some(
    (s) => s?.type === 'thought' && Boolean(s.signature)
  );
  const collectedHasThoughtSigs = collectedSteps.some(
    (s) => s?.type === 'thought' && Boolean(s.signature)
  );

  let steps;
  if (completedSteps.some((s) => s?.type === 'function_call')) {
    if (!completedHasThoughtSigs && collectedHasThoughtSigs) {
      // Preserve thought steps with signatures from the stream before completed function calls
      const streamThoughts = collectedSteps.filter((s) => s?.type === 'thought' && s.signature);
      const nonThoughts = completedSteps.filter((s) => s?.type !== 'thought');
      steps = [...streamThoughts, ...nonThoughts];
    } else {
      steps = completedSteps;
    }
  } else if (collectedSteps.length > 0) {
    steps = collectedSteps;
  } else {
    steps = completedSteps;
  }

  // If a thought_signature arrived on a function_call index directly, attach/preserve it
  const normalizedSteps = steps.map((s) => {
    if (s?.type === 'function_call' && typeof s.arguments === 'string') {
      try {
        return { ...s, arguments: JSON.parse(s.arguments) };
      } catch {
        return { ...s, arguments: {} };
      }
    }
    return s;
  });

  const functionCalls = normalizedSteps
    .filter((step) => step?.type === 'function_call')
    .map((step) => ({
      ...step,
      arguments: step.arguments && typeof step.arguments === 'object' ? step.arguments : {},
    }));

  if (functionCalls.length > 0 && !isFinalTurn) {
    // Also ensure any captured thought_signature exists in normalizedSteps
    const hasAnyThoughtWithSig = normalizedSteps.some(
      (s) => s?.type === 'thought' && Boolean(s.signature)
    );
    const extraThoughts =
      !hasAnyThoughtWithSig && thoughtSignaturesByIndex.size > 0
        ? Array.from(thoughtSignaturesByIndex.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([, sig]) => ({ type: 'thought', signature: sig }))
        : [];
    const nextId = completedInteraction?.id || capturedInteractionId || '';
    if (!nextId) {
      console.warn(
        '[AgentGraph] No interaction.id received before tool call; falling back to stateless replay.'
      );
    }
    return {
      interactionInput: [...state.interactionInput, ...extraThoughts, ...normalizedSteps],
      lastInteractionId: nextId,
      pendingToolCalls: functionCalls,
      pendingToolResults: [],
      stepCount: state.stepCount + 1,
    };
  }

  const answerText = (
    extractInteractionText(completedInteraction) ||
    extractInteractionText({ steps }) ||
    streamedText ||
    ''
  ).trim();

  if (!answerText && functionCalls.length > 0 && isFinalTurn) {
    return {
      pendingToolCalls: [],
      pendingToolResults: [],
      finalAnswer:
        'I reached the tool-call limit for this request. Please narrow your question or ask in a follow-up.',
    };
  }

  if (answerText && !streamedText) {
    emit?.({ type: 'delta', text: answerText });
  }

  return {
    pendingToolCalls: [],
    pendingToolResults: [],
    finalAnswer: answerText || 'I could not generate a text response for this request.',
  };
}

// ─────────────────────────────────────────────────────────────────────
// Execute tool calls
// ─────────────────────────────────────────────────────────────────────
async function executeToolsNode(state, config) {
  const emit = config?.configurable?.onEvent;
  const toolsByName = config?.configurable?.toolsByName;
  const calls = state.pendingToolCalls || [];

  const collectedSources = [];
  const collectedSteps = [];

  const collector = config?.configurable?.collector;
  if (collector) {
    collector.onSources = (s) => collectedSources.push(...(s || []));
  }

  const resultSteps = [];

  for (const call of calls) {
    const label = TOOL_STATUS_LABELS[call.name] || `Running ${call.name}...`;
    emit?.({ type: 'status', message: label });
    collectedSteps.push(label);

    const tool = toolsByName?.get(call.name);
    let outputPayload;

    if (!tool) {
      outputPayload = JSON.stringify({
        error: `Tool "${call.name}" is not available in this context.`,
      });
    } else {
      try {
        const parsedArgs =
          typeof call.arguments === 'string'
            ? JSON.parse(call.arguments)
            : call.arguments || {};

        if (parsedArgs && typeof parsedArgs === 'object') {
          delete parsedArgs.userId;
        }

        outputPayload = await tool.invoke(parsedArgs);
      } catch (err) {
        console.error(`[AgentGraph] tool "${call.name}" failed:`, err);
        outputPayload = JSON.stringify({
          error: err?.message || `Failed to execute ${call.name}.`,
        });
      }
    }

    resultSteps.push({
      type: 'function_result',
      call_id: call.id,
      name: call.name,
      result:
        typeof outputPayload === 'string'
          ? outputPayload
          : JSON.stringify(outputPayload),
    });
  }

  if (collectedSources.length > 0) {
    emit?.({ type: 'sources', sources: collectedSources });
  }

  return {
    interactionInput: [...state.interactionInput, ...resultSteps],
    pendingToolResults: resultSteps,
    pendingToolCalls: [],
    sources: collectedSources,
    toolSteps: collectedSteps,
  };
}

// ─────────────────────────────────────────────────────────────────────
// Router
// ─────────────────────────────────────────────────────────────────────
function routeAfterModel(state) {
  const hasPendingTools =
    Array.isArray(state.pendingToolCalls) && state.pendingToolCalls.length > 0;

  if (hasPendingTools && state.stepCount < MAX_TOOL_STEPS + 1) {
    return 'executeTools';
  }
  return END;
}

// ─────────────────────────────────────────────────────────────────────
// Compile graph
// ─────────────────────────────────────────────────────────────────────
const compiledAgentGraph = new StateGraph(AgentGraphState)
  .addNode('prepareContext', prepareContextNode)
  .addNode('agentModel', agentModelNode)
  .addNode('executeTools', executeToolsNode)
  .addEdge(START, 'prepareContext')
  .addEdge('prepareContext', 'agentModel')
  .addConditionalEdges('agentModel', routeAfterModel, {
    executeTools: 'executeTools',
    [END]: END,
  })
  .addEdge('executeTools', 'agentModel')
  .compile();

// ─────────────────────────────────────────────────────────────────────
// Public entry point
// ─────────────────────────────────────────────────────────────────────
export async function runAgentOrchestrator({
  userId,
  userMessage,
  contextMode = 'all_pdfs',
  pdfId = '',
  noteId = '',
  selectedPages = [],
  selectedText = '',
  recentMessages = [],
  conversationSummary = '',
  relevantPast = [],
  onEvent,
}) {
  const collector = {
    onSources: null,
  };

  const trustedCtx = {
    userId,
    contextMode,
    pdfId,
    noteId,
    selectedPages,
    emitStatus: (message) => onEvent?.({ type: 'status', message }),
    recordSources: (s) => collector.onSources?.(s),
  };

  const { byName, declarations } = createToolsForContext(trustedCtx);

  const finalState = await compiledAgentGraph.invoke(
    {
      userId,
      userMessage,
      contextMode,
      pdfId,
      noteId,
      selectedPages,
      selectedText,
      recentMessages,
      conversationSummary,
      relevantPast,
      stepCount: 0,
    },
    {
      configurable: {
        userId,
        toolsByName: byName,
        toolDeclarations: declarations,
        onEvent,
        collector,
      },
    }
  );

  return {
    answer: finalState.finalAnswer || '',
    sources: finalState.sources || [],
    toolSteps: finalState.toolSteps || [],
    pendingActions: [],
  };
}