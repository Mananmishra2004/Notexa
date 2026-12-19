import { GoogleGenAI } from '@google/genai';

// ─────────────────────────────────────────────────────────────────────
// MODEL CONSTANTS
// ─────────────────────────────────────────────────────────────────────

export const GEMINI_CHAT_MODEL = 'gemini-flash-lite-latest';
export const GEMINI_CHAT_MODEL_LIGHT = 'gemini-flash-lite-latest';
export const GEMINI_EMBEDDING_MODEL = 'gemini-embedding-001'; // unavailable on this key

// Timeout for the stream-creation call (before any token arrives).
// The stream can't be aborted via the SDK, so we race it against a
// timer and throw if it doesn't start in time.
const REQUEST_START_TIMEOUT_MS = 30_000;

// ─────────────────────────────────────────────────────────────────────
// CLIENT SINGLETON + OPTIONAL MULTI-KEY ROTATION
// ─────────────────────────────────────────────────────────────────────

const envKeys = (process.env.GEMINI_API_KEYS || process.env.GEMINI_API_KEY || '')
  .split(',')
  .map((k) => k.trim())
  .filter(Boolean);

let keyIndex = 0;
let cachedClient = null;
let cachedClientKey = null;

function currentApiKey() {
  if (envKeys.length === 0) return '';
  return envKeys[keyIndex % envKeys.length];
}

function rotateApiKey() {
  if (envKeys.length <= 1) return false;
  keyIndex++;
  cachedClient = null;
  cachedClientKey = null;
  return true;
}

export function getGeminiClient() {
  const apiKey = currentApiKey();
  if (!apiKey) {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it to server/.env or Settings > Secrets.'
    );
  }
  if (!cachedClient || cachedClientKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'notespace' },
        timeout: 180_000,
      },
    });
    cachedClientKey = apiKey;
  }
  return cachedClient;
}

export function isGeminiConfigured() {
  return envKeys.length > 0;
}

// ─────────────────────────────────────────────────────────────────────
// ERROR CLASSIFICATION
// ─────────────────────────────────────────────────────────────────────

function classifyGeminiError(err) {
  const message = String(err?.message || '');
  const status = Number(err?.status || err?.statusCode || 0);
  const code = err?.code;
  const causeName = err?.cause?.name || '';

  if (
    causeName === 'TimeoutError' ||
    causeName === 'AbortError' ||
    message.includes('aborted due to timeout') ||
    message.includes('ETIMEDOUT') ||
    code === 'ETIMEDOUT' ||
    code === 'ABORT_ERR'
  ) {
    return { kind: 'timeout', status, message };
  }
  if (
    message.includes('API_KEY_INVALID') ||
    message.includes('PERMISSION_DENIED') ||
    status === 401 ||
    status === 403
  ) {
    return { kind: 'auth', status, message };
  }
  // 400 = bad request — never retry. The request itself is malformed.
  if (status === 400 || code === 'invalid_request') {
    return { kind: 'bad_request', status, message };
  }
  if (
    message.includes('RESOURCE_EXHAUSTED') ||
    message.includes('quota') ||
    message.includes('rate limit') ||
    status === 429
  ) {
    const isPerDay = /per\s*day|daily/i.test(message);
    const isPerMinute = /per\s*minute|rpm/i.test(message);
    return {
      kind: 'rate_limit',
      status,
      message,
      scope: isPerDay ? 'day' : isPerMinute ? 'minute' : 'unknown',
    };
  }
  if (
    message.includes('UNAVAILABLE') ||
    message.includes('ECONNRESET') ||
    message.includes('ENOTFOUND') ||
    message.includes('fetch failed') ||
    code === 'ECONNRESET' ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504
  ) {
    return { kind: 'transient', status, message };
  }
  if (message.includes('NOT_FOUND') || status === 404) {
    return { kind: 'not_found', status, message };
  }
  return { kind: 'unknown', status, message };
}

export function mapGeminiError(err) {
  const { kind, scope, message } = classifyGeminiError(err);
  if (kind === 'timeout') {
    return new Error(
      'Gemini request timed out. Try a shorter prompt or check your network.'
    );
  }
  if (kind === 'auth') {
    return new Error(
      'Gemini API key is invalid or lacks permission. Verify GEMINI_API_KEY in server/.env.'
    );
  }
  if (kind === 'bad_request') {
    return new Error(
      `Gemini rejected the request: ${message || 'invalid parameters'}.`
    );
  }
  if (kind === 'rate_limit') {
    if (scope === 'day') {
      return new Error(
        'Gemini daily quota exhausted. Resets at midnight Pacific. Enable billing to increase limits.'
      );
    }
    if (scope === 'minute') {
      return new Error(
        'Gemini per-minute rate limit reached. Please wait ~30 seconds and try again.'
      );
    }
    return new Error(
      'Gemini API rate limit or quota exceeded. Please wait a moment and try again.'
    );
  }
  if (kind === 'not_found') {
    return new Error(
      `Gemini model "${GEMINI_CHAT_MODEL}" was not found. This model may be deprecated or unavailable to your API key.`
    );
  }
  return err instanceof Error ? err : new Error(message || 'Gemini AI request failed.');
}

// ─────────────────────────────────────────────────────────────────────
// SERIAL QUEUE + THROTTLE + RETRY
// ─────────────────────────────────────────────────────────────────────

class SerialQueue {
  constructor() {
    this.tail = Promise.resolve();
    this.pending = 0;
  }
  run(task) {
    this.pending++;
    const next = this.tail.then(task, task).finally(() => {
      this.pending--;
    });
    this.tail = next.catch(() => {});
    return next;
  }
}

const chatQueue = new SerialQueue();
const embedQueue = new SerialQueue();

const MIN_INTERVAL_MS = 7_000;
let lastChatCallAt = 0;
let lastEmbedCallAt = 0;

async function throttleChat() {
  const now = Date.now();
  const wait = MIN_INTERVAL_MS - (now - lastChatCallAt);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastChatCallAt = Date.now();
}
async function throttleEmbed() {
  const now = Date.now();
  const wait = MIN_INTERVAL_MS - (now - lastEmbedCallAt);
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastEmbedCallAt = Date.now();
}

const RETRY_CONFIG = {
  maxAttempts: 4,
  waits: [5_000, 15_000, 45_000],
  timeoutWaits: [2_000, 5_000, 10_000],
  jitterFactor: 0.3,
  finalRateLimitWaitMs: 60_000,
};

async function withRetry(fn, { allowKeyRotation = true } = {}) {
  let attempt = 0;
  let lastErr;
  while (attempt < RETRY_CONFIG.maxAttempts) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const info = classifyGeminiError(err);

      // Fatal errors — never retry
      if (
        info.kind === 'auth' ||
        info.kind === 'not_found' ||
        info.kind === 'bad_request'
      ) {
        throw mapGeminiError(err);
      }

      const isLast = attempt === RETRY_CONFIG.maxAttempts - 1;
      if (info.kind === 'rate_limit' && allowKeyRotation) {
        const rotated = rotateApiKey();
        if (rotated) {
          console.warn(
            `[Gemini] rate_limit — rotated to key #${keyIndex + 1}/${envKeys.length}`
          );
        }
      }
      if (isLast) {
        if (info.kind === 'rate_limit') {
          console.warn(
            `[Gemini] rate_limit persisting — final ${RETRY_CONFIG.finalRateLimitWaitMs / 1000}s wait`
          );
          await new Promise((r) =>
            setTimeout(r, RETRY_CONFIG.finalRateLimitWaitMs)
          );
          try {
            return await fn();
          } catch (finalErr) {
            throw mapGeminiError(finalErr);
          }
        }
        throw mapGeminiError(err);
      }
      if (info.kind === 'rate_limit' && info.scope === 'day') {
        console.error('[Gemini] Daily quota (RPD) exhausted.');
        throw mapGeminiError(err);
      }
      const base =
        info.kind === 'timeout'
          ? RETRY_CONFIG.timeoutWaits[attempt]
          : RETRY_CONFIG.waits[attempt];
      const jitter = Math.random() * base * RETRY_CONFIG.jitterFactor;
      const waitMs = Math.round(base + jitter);
      console.warn(
        `[Gemini] ${info.kind}${info.status ? ` (${info.status})` : ''}${
          info.scope ? ` [${info.scope}]` : ''
        } — retry ${attempt + 1}/${RETRY_CONFIG.maxAttempts - 1} in ${(
          waitMs / 1000
        ).toFixed(1)}s`
      );
      await new Promise((r) => setTimeout(r, waitMs));
      attempt++;
    }
  }
  throw mapGeminiError(lastErr);
}

// ─────────────────────────────────────────────────────────────────────
// TIMEOUT HELPER — race a promise against a timer
// ─────────────────────────────────────────────────────────────────────

function withTimeout(promise, ms, label = 'operation') {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        Object.assign(
          new Error(`${label} timed out after ${ms}ms`),
          { name: 'TimeoutError', code: 'ETIMEDOUT', status: 504 }
        )
      );
    }, ms);
    promise.then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

// ─────────────────────────────────────────────────────────────────────
// RESPONSE TEXT EXTRACTION HELPER
// ─────────────────────────────────────────────────────────────────────

export function extractInteractionText(interaction) {
  if (!interaction || typeof interaction !== 'object') return '';
  if (typeof interaction.output_text === 'string' && interaction.output_text.trim()) {
    return interaction.output_text.trim();
  }
  const steps = Array.isArray(interaction.steps) ? interaction.steps : [];
  const parts = [];
  for (let i = steps.length - 1; i >= 0; i -= 1) {
    const step = steps[i];
    if (!step) continue;
    if (step.type === 'user_input') break;
    if (step.type === 'model_output' && Array.isArray(step.content)) {
      for (let j = step.content.length - 1; j >= 0; j -= 1) {
        const block = step.content[j];
        if (block?.type === 'text' && typeof block.text === 'string') {
          parts.push(block.text);
        }
      }
    }
  }
  const joined = parts.reverse().join('').trim();
  if (joined) return joined;

  // Fallback for alternative SDK shapes
  if (Array.isArray(interaction.outputs)) {
    const outText = interaction.outputs
      .map((o) => (typeof o?.text === 'string' ? o.text : ''))
      .filter(Boolean)
      .join('')
      .trim();
    if (outText) return outText;
  }
  return '';
}

// ─────────────────────────────────────────────────────────────────────
// CHAT WRAPPERS
// ─────────────────────────────────────────────────────────────────────

const INTERACTION_TIMEOUT_MS = 60_000;

export async function runInteraction(params = {}) {
  return chatQueue.run(async () => {
    await throttleChat();
    const ai = getGeminiClient();
    const model = params.model || GEMINI_CHAT_MODEL;
    const rest = { ...params };
    delete rest.model;

    return withRetry(() =>
      withTimeout(
        ai.interactions.create({
          model,
          store: false,
          ...rest,
        }),
        INTERACTION_TIMEOUT_MS,
        `Gemini interaction (${model})`
      )
    );
  });
}

export async function runInteractionLight(params = {}) {
  return chatQueue.run(async () => {
    await throttleChat();
    const ai = getGeminiClient();
    const model = params.model || GEMINI_CHAT_MODEL_LIGHT;
    const rest = { ...params };
    delete rest.model;

    return withRetry(() =>
      withTimeout(
        ai.interactions.create({
          model,
          store: false,
          ...rest,
        }),
        INTERACTION_TIMEOUT_MS,
        `Gemini interaction (${model})`
      )
    );
  });
}

/**
 * Streaming chat with a 30-second timeout on the stream-creation call.
 * The SDK doesn't expose AbortSignal on interactions.create, so we use
 * Promise.race to enforce the timeout. If the stream doesn't start in
 * time, we throw a timeout error and the retry loop handles it.
 */
export async function streamInteraction(params = {}) {
  return chatQueue.run(async () => {
    await throttleChat();
    const ai = getGeminiClient();
    const model = params.model || GEMINI_CHAT_MODEL;
    const rest = { ...params };
    delete rest.model;

    return withRetry(async () => {
      const startedAt = Date.now();

      // Race the SDK call against the timeout
      const stream = await withTimeout(
        ai.interactions.create({
          model,
          store: false,
          stream: true,
          ...rest,
        }),
        REQUEST_START_TIMEOUT_MS,
        `Gemini stream start (${model})`
      );

      if (stream && typeof stream[Symbol.asyncIterator] === 'function') {
        return (async function* () {
          let chunkCount = 0;
          for await (const chunk of stream) {
            chunkCount++;
            if (chunkCount === 1) {
              const elapsed = Date.now() - startedAt;
              console.log(
                `[Gemini] stream started (${model}): first token after ${elapsed}ms`
              );
            }
            yield chunk;
          }
          console.log(
            `[Gemini] stream complete (${model}): ${chunkCount} chunks in ${Date.now() - startedAt}ms`
          );
        })();
      }
      return stream;
    });
  });
}

// ─────────────────────────────────────────────────────────────────────
// EMBEDDINGS — DISABLED (no embedding model on this API key)
// ─────────────────────────────────────────────────────────────────────

let warnedNoEmbedding = false;

export async function embedTexts(texts) {
  if (!warnedNoEmbedding) {
    warnedNoEmbedding = true;
    console.warn(
      '[Gemini] No embedding model available on this API key. ' +
        'Semantic search disabled; keyword fallback active.'
    );
  }
  return texts.map(() => []);
}

// ─────────────────────────────────────────────────────────────────────
// DIAGNOSTIC HELPER
// ─────────────────────────────────────────────────────────────────────

export async function diagnoseGemini() {
  const key = currentApiKey();
  if (!key) {
    console.error('No GEMINI_API_KEY configured');
    return;
  }
  console.log(`Using key: ${key.slice(0, 8)}...${key.slice(-4)} (${envKeys.length} total)`);
  console.log(`Configured chat model: ${GEMINI_CHAT_MODEL}`);
  console.log(`Configured light model: ${GEMINI_CHAT_MODEL_LIGHT}`);

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`
    );
    const data = await res.json();
    if (!res.ok) {
      console.error(`HTTP ${res.status}:`, data.error?.message || data);
      return;
    }
    const models = (data.models || []).map((m) => m.name.replace('models/', ''));
    console.log(`${models.length} models available to this key`);

    const hasExact = (m) => models.includes(m);
    console.log(`${hasExact(GEMINI_CHAT_MODEL) ? '✅ VALID' : '❌ NOT FOUND'} ${GEMINI_CHAT_MODEL}`);
    console.log(`${hasExact(GEMINI_CHAT_MODEL_LIGHT) ? '✅ VALID' : '❌ NOT FOUND'} ${GEMINI_CHAT_MODEL_LIGHT}`);
  } catch (err) {
    console.error('Diagnostics failed:', err.message);
  }
}