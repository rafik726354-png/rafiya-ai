import type { AiProviderId, ProviderStatusInfo } from '../src/types/agent.ts';
import { isGeminiConfigured } from './geminiClient.ts';

export const GROQ_FREE_MODELS = [
  { id: 'llama-3.3-70b-versatile', label: 'Llama 3.3 70B Versatile (Groq Free)', tier: 'free' as const },
  { id: 'llama-3.1-8b-instant', label: 'Llama 3.1 8B Instant (Groq Free)', tier: 'free' as const },
];

export const OPENROUTER_FREE_MODELS = [
  { id: 'meta-llama/llama-3.3-70b-instruct:free', label: 'Llama 3.3 70B Instruct (OpenRouter Free)', tier: 'free' as const },
  { id: 'google/gemma-3-27b-it:free', label: 'Gemma 3 27B IT (OpenRouter Free)', tier: 'free' as const },
];

export function isGroqConfigured(): boolean {
  const key = (process.env.GROQ_API_KEY || '').trim();
  return Boolean(key && key.length > 10 && !key.startsWith('MY_'));
}

export function isOpenRouterConfigured(): boolean {
  const key = (process.env.OPENROUTER_API_KEY || '').trim();
  return Boolean(key && key.length > 10 && !key.startsWith('MY_'));
}

export function getProviderStatusList(): ProviderStatusInfo[] {
  return [
    {
      id: 'gemini',
      label: 'Google Gemini (@google/genai)',
      configured: isGeminiConfigured(),
      freeTierAvailable: true,
      envVarName: 'GEMINI_API_KEY',
      models: [
        { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen (Free Tier · Balanced)', tier: 'free' },
        { id: 'gemini-3.1-flash-lite', label: 'Gemini 3.1 Flash Lite (Free Tier · Fast)', tier: 'free' },
      ],
    },
    {
      id: 'groq',
      label: 'Groq Cloud (Free Tier LPU)',
      configured: isGroqConfigured(),
      freeTierAvailable: true,
      envVarName: 'GROQ_API_KEY',
      models: GROQ_FREE_MODELS,
    },
    {
      id: 'openrouter',
      label: 'OpenRouter (:free Catalog)',
      configured: isOpenRouterConfigured(),
      freeTierAvailable: true,
      envVarName: 'OPENROUTER_API_KEY',
      models: OPENROUTER_FREE_MODELS,
    },
  ];
}

export function inferModelProvider(modelId: string): 'gemini' | 'groq' | 'openrouter' {
  const lower = modelId.toLowerCase();
  if (lower.includes(':free') || lower.includes('/')) {
    return 'openrouter';
  }
  if (lower.startsWith('llama-') || lower.startsWith('mixtral-') || lower.startsWith('qwen')) {
    return 'groq';
  }
  return 'gemini';
}

export function getFallbackProviderChain(
  preferredProvider: AiProviderId,
  autoFallback: boolean,
  requestedModel?: string
): Array<{ provider: 'gemini' | 'groq' | 'openrouter'; modelOverride?: string }> {
  const available: Array<{ provider: 'gemini' | 'groq' | 'openrouter'; configured: boolean; defaultModel: string }> = [
    { provider: 'gemini', configured: isGeminiConfigured(), defaultModel: 'gemini-4-hydrogen' },
    { provider: 'groq', configured: isGroqConfigured(), defaultModel: 'llama-3.3-70b-versatile' },
    { provider: 'openrouter', configured: isOpenRouterConfigured(), defaultModel: 'meta-llama/llama-3.3-70b-instruct:free' },
  ];

  const primary: 'gemini' | 'groq' | 'openrouter' =
    preferredProvider === 'auto'
      ? isGeminiConfigured()
        ? 'gemini'
        : isGroqConfigured()
        ? 'groq'
        : isOpenRouterConfigured()
        ? 'openrouter'
        : 'gemini'
      : preferredProvider;

  const chain: Array<{ provider: 'gemini' | 'groq' | 'openrouter'; modelOverride?: string }> = [
    { provider: primary },
  ];

  if (autoFallback || preferredProvider === 'auto') {
    if (primary === 'gemini' && isGeminiConfigured() && requestedModel !== 'gemini-3.1-flash-lite') {
      chain.push({ provider: 'gemini', modelOverride: 'gemini-3.1-flash-lite' });
    }
    for (const item of available) {
      if (item.provider !== primary && item.configured) {
        chain.push({ provider: item.provider, modelOverride: item.defaultModel });
        if (item.provider === 'gemini') {
          chain.push({ provider: 'gemini', modelOverride: 'gemini-3.1-flash-lite' });
        }
      }
    }
  }

  return chain;
}

export interface OpenAiCompatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export async function streamOpenAiCompatibleChat(params: {
  provider: 'groq' | 'openrouter';
  model: string;
  messages: OpenAiCompatMessage[];
  signal: AbortSignal;
  onChunk: (delta: string) => void;
}): Promise<string> {
  const isGroq = params.provider === 'groq';
  const apiKey = isGroq
    ? (process.env.GROQ_API_KEY || '').trim()
    : (process.env.OPENROUTER_API_KEY || '').trim();

  if (!apiKey) {
    const envVar = isGroq ? 'GROQ_API_KEY' : 'OPENROUTER_API_KEY';
    throw new Error(`${envVar}_MISSING: ${envVar} is not configured on the server.`);
  }

  const endpoint = isGroq
    ? 'https://api.groq.com/openai/v1/chat/completions'
    : 'https://openrouter.ai/api/v1/chat/completions';

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };
  if (!isGroq) {
    headers['HTTP-Referer'] = process.env.APP_URL || 'https://rafiya.local';
    headers['X-Title'] = 'RAFIYA AI';
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    signal: params.signal,
    body: JSON.stringify({
      model: params.model,
      messages: params.messages,
      stream: true,
    }),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => `HTTP ${res.status}`);
    throw new Error(`${params.provider.toUpperCase()}_${res.status}: ${errText.slice(0, 260)}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let fullText = '';

  while (true) {
    if (params.signal.aborted) {
      throw new Error('CANCELLED_BY_USER');
    }
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith('data:')) continue;
      const dataStr = line.slice(5).trim();
      if (!dataStr || dataStr === '[DONE]') continue;
      try {
        const parsed = JSON.parse(dataStr) as {
          choices?: Array<{ delta?: { content?: string } }>;
        };
        const delta = parsed.choices?.[0]?.delta?.content || '';
        if (delta) {
          fullText += delta;
          params.onChunk(delta);
        }
      } catch {
        // Ignore malformed SSE comment/partial line
      }
    }
  }

  return fullText;
}
