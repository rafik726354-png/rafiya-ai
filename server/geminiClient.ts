import { GoogleGenAI, ThinkingLevel } from '@google/genai';

let cachedAi: GoogleGenAI | null = null;
let cachedTtsAi: GoogleGenAI | null = null;

export const DEFAULT_FREE_MODEL = 'gemini-4-hydrogen';

export const AVAILABLE_MODELS = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Free Tier · Balanced)',
    tier: 'free' as const,
    supportsSearch: true,
    supportsThinking: true,
    supportsXHigh: true,
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite (Free Tier · Fast)',
    tier: 'free' as const,
    supportsSearch: true,
    supportsThinking: true,
    supportsXHigh: false,
  },
];

export const PAID_ONLY_MODELS = new Set([
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
  'gemini-3-pro-image',
  'gemini-nano-banana-2.1',
  'gemini-3.1-flash-lite-image',
  'gemini-omni-1.2-flash',
]);

export function getGeminiApiKey(): string {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key || key === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY_MISSING: Gemini API key is not configured on the server. Set GEMINI_API_KEY in Settings > Secrets.'
    );
  }
  return key;
}

export function isGeminiConfigured(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export function getAiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

export function getTtsAiClient(): GoogleGenAI {
  const apiKey = getGeminiApiKey();
  if (!cachedTtsAi) {
    cachedTtsAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedTtsAi;
}

export function mapThinkingLevel(model: string, level: string | undefined): ThinkingLevel | undefined {
  if (!level) return undefined;
  const upper = level.toUpperCase();
  if (upper === 'XHIGH') {
    if (model === 'gemini-4-hydrogen' || model === 'gemini-4-neon') {
      return ThinkingLevel.XHIGH;
    }
    return ThinkingLevel.HIGH;
  }
  if (upper === 'HIGH') return ThinkingLevel.HIGH;
  if (upper === 'MEDIUM') return ThinkingLevel.MEDIUM;
  if (upper === 'LOW') return ThinkingLevel.LOW;
  return undefined;
}

export interface ClassifiedApiError {
  status: number;
  code: string;
  messageBn: string;
  messageEn: string;
  retryable: boolean;
}

export function isTransientGeminiError(err: unknown): boolean {
  const raw = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    raw.includes('503') ||
    raw.includes('unavailable') ||
    raw.includes('high demand') ||
    raw.includes('overloaded') ||
    raw.includes('econnreset') ||
    raw.includes('etimedout')
  );
}

export async function withGeminiRetry<T>(
  fn: () => Promise<T>,
  signal?: AbortSignal,
  maxAttempts = 3
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (signal?.aborted) {
      throw new Error('CANCELLED_BY_USER');
    }
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt === maxAttempts || !isTransientGeminiError(err) || signal?.aborted) {
        throw err;
      }
      const delayMs = 700 * Math.pow(2, attempt - 1);
      await new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          signal?.removeEventListener('abort', onAbort);
          resolve();
        }, delayMs);
        const onAbort = () => {
          clearTimeout(timer);
          reject(new Error('CANCELLED_BY_USER'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
      });
    }
  }
  throw lastErr;
}

export function classifyGeminiError(err: unknown): ClassifiedApiError {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();

  if (raw.includes('GEMINI_API_KEY_MISSING')) {
    return {
      status: 503,
      code: 'API_KEY_MISSING',
      messageBn:
        'সার্ভারে Gemini API Key কনফিগার করা নেই। অনুগ্রহ করে AI Studio-র Settings > Secrets প্যানেলে GEMINI_API_KEY যোগ করুন।',
      messageEn:
        'Gemini API key is not configured on the server. Please add GEMINI_API_KEY in Settings > Secrets.',
      retryable: false,
    };
  }

  if (raw.includes('GROQ_API_KEY_MISSING') || raw.includes('OPENROUTER_API_KEY_MISSING')) {
    const which = raw.includes('GROQ_API_KEY_MISSING') ? 'GROQ_API_KEY' : 'OPENROUTER_API_KEY';
    return {
      status: 503,
      code: 'PROVIDER_KEY_MISSING',
      messageBn: `সার্ভারে ঐচ্ছিক ${which} সেট করা নেই। Settings থেকে ফ্রি Gemini অথবা অন্য কনফিগার করা প্রোভাইডার নির্বাচন করুন।`,
      messageEn: `Optional ${which} is not configured on the server. Switch to Gemini (Free Tier) or set ${which} in server Secrets.`,
      retryable: false,
    };
  }

  if (lower.includes('abort') || lower.includes('cancelled')) {
    return {
      status: 499,
      code: 'CANCELLED',
      messageBn: 'ব্যবহারকারীর অনুরোধে কাজটি বাতিল করা হয়েছে।',
      messageEn: 'Operation was cancelled by the user.',
      retryable: true,
    };
  }

  if (lower.includes('503') || lower.includes('unavailable') || lower.includes('high demand')) {
    return {
      status: 503,
      code: 'MODEL_BUSY',
      messageBn:
        'নির্বাচিত Gemini মডেলে বর্তমানে অতিরিক্ত চাপ রয়েছে (503)। অনুগ্রহ করে কয়েক সেকেন্ড পর আবার চেষ্টা করুন অথবা Settings থেকে gemini-3.1-flash-lite নির্বাচন করুন।',
      messageEn:
        'The Gemini model is experiencing temporary high demand (503). Retry in a few seconds or switch to gemini-3.1-flash-lite in Settings.',
      retryable: true,
    };
  }

  if (lower.includes('resource_exhausted') || lower.includes('429') || lower.includes('quota')) {
    return {
      status: 429,
      code: 'QUOTA_EXHAUSTED',
      messageBn:
        'ফ্রি-টিয়ার API কোটা সীমা অতিক্রম করেছে অথবা নির্বাচিত মডেলটি পেইড টিয়ারের জন্য। কিছুক্ষণ পর আবার চেষ্টা করুন অথবা ফ্রি মডেল (gemini-4-hydrogen) ব্যবহার করুন।',
      messageEn:
        'API quota exceeded (429 RESOURCE_EXHAUSTED). Wait briefly and retry, switch to a free-tier model (gemini-4-hydrogen), or attach a billing-enabled key in Settings > Secrets.',
      retryable: true,
    };
  }

  if (
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    lower.includes('403') ||
    lower.includes('api key not valid')
  ) {
    return {
      status: 403,
      code: 'API_KEY_INVALID',
      messageBn:
        'Gemini API কী সঠিক নয় বা অনুমতি নেই। Settings > Secrets প্যানেলে আপনার API কী যাচাই করুন।',
      messageEn:
        'Gemini API key is invalid or lacks permission (403/400). Verify GEMINI_API_KEY in Settings > Secrets.',
      retryable: false,
    };
  }

  if (lower.includes('not_found') || lower.includes('404')) {
    return {
      status: 404,
      code: 'MODEL_NOT_FOUND',
      messageBn:
        'নির্বাচিত মডেলটি পাওয়া যায়নি বা বর্তমানে সমর্থিত নয়। অনুগ্রহ করে Settings থেকে gemini-4-hydrogen নির্বাচন করুন।',
      messageEn:
        'The requested Gemini model was not found (404). Please select gemini-4-hydrogen in Settings.',
      retryable: false,
    };
  }

  return {
    status: 500,
    code: 'UPSTREAM_ERROR',
    messageBn: `AI সার্ভারে সমস্যা হয়েছে: ${raw.slice(0, 180)}`,
    messageEn: `Gemini service error: ${raw.slice(0, 180)}`,
    retryable: true,
  };
}
