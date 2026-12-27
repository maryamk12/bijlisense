import { GoogleGenAI } from '@google/genai';

export const GEMINI_MODEL = 'gemini-helium';

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code = 'BAD_REQUEST') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let cachedClient: GoogleGenAI | null = null;

export function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new ApiError(
      503,
      'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets or your Vercel Environment Variables.',
      'MISSING_API_KEY'
    );
  }

  if (!cachedClient) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }

  return cachedClient;
}

function getHttpStatus(err: unknown): number | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const rec = err as Record<string, unknown>;
  if (typeof rec.status === 'number') return rec.status;
  if (typeof rec.statusCode === 'number') return rec.statusCode;
  return undefined;
}

function getErrorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  return '';
}

const REQUEST_TIMEOUT_MS = 45_000;
const SERVER_RETRY_BUDGET_MS = 50_000;

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new ApiError(
          504,
          'The AI analysis took too long and timed out. Please try again with a clearer, closer photo.',
          'REQUEST_TIMEOUT'
        )
      );
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function callWithRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 2,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<T> {
  const startedAt = Date.now();
  let lastError: unknown;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const elapsed = Date.now() - startedAt;
    const remainingBudget = SERVER_RETRY_BUDGET_MS - elapsed;
    const attemptTimeout = Math.max(1_000, Math.min(timeoutMs, remainingBudget));

    try {
      return await withTimeout(fn(), attemptTimeout);
    } catch (err) {
      lastError = err;
      const isTimeout = err instanceof ApiError && err.code === 'REQUEST_TIMEOUT';
      const status = getHttpStatus(err);
      const isTransient = status === 503 || status === 502 || status === 504 || status === 429;
      const enoughTimeToRetry = SERVER_RETRY_BUDGET_MS - (Date.now() - startedAt) > 10_000;

      if (isTimeout || !isTransient || attempt === maxAttempts || !enoughTimeToRetry) {
        break;
      }

      const delayMs = 600 * attempt;
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }

  throw mapGeminiError(lastError);
}

export function mapGeminiError(err: unknown): ApiError {
  if (err instanceof ApiError) return err;

  const status = getHttpStatus(err);
  const message = getErrorMessage(err);
  const upper = message.toUpperCase();

  if (status === 403 || upper.includes('PERMISSION_DENIED') || upper.includes('API_KEY_INVALID')) {
    return new ApiError(
      403,
      'The configured Gemini API key was rejected. Please check GEMINI_API_KEY in Settings > Secrets or your Vercel environment variables.',
      'API_KEY_ERROR'
    );
  }

  if (status === 429 || upper.includes('RESOURCE_EXHAUSTED') || upper.includes('RATE LIMIT')) {
    return new ApiError(
      429,
      'The AI service is temporarily rate-limited or out of quota. Please wait a moment and try again, or verify your billing tier in Settings > Secrets.',
      'RATE_LIMITED'
    );
  }

  if (status === 404 || upper.includes('NOT_FOUND')) {
    return new ApiError(
      502,
      'The requested AI model could not be reached. Please try again shortly.',
      'MODEL_NOT_FOUND'
    );
  }

  if (status === 400 || upper.includes('INVALID_ARGUMENT')) {
    return new ApiError(
      400,
      'The uploaded image or request could not be processed. Try a clearer JPEG, PNG, or WebP photo.',
      'INVALID_REQUEST'
    );
  }

  return new ApiError(
    502,
    'Could not reach the AI analysis service right now. Please check your connection and try again.',
    'UPSTREAM_ERROR'
  );
}

export function parseJsonResponse<T>(raw: string | undefined, fallbackError: string): T {
  const cleaned = (raw ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  if (!cleaned) {
    throw new ApiError(502, fallbackError, 'EMPTY_MODEL_RESPONSE');
  }

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    throw new ApiError(502, fallbackError, 'INVALID_MODEL_JSON');
  }
}
