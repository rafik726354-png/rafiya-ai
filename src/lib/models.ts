import type { AiProviderId } from '../types/agent.ts';

export interface ModelCatalogItem {
  id: string;
  label: string;
  provider: 'gemini' | 'groq' | 'openrouter';
  tier: 'free' | 'paid';
}

export const AVAILABLE_MODELS: ModelCatalogItem[] = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Free Tier · Balanced)',
    provider: 'gemini',
    tier: 'free',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite (Free Tier · Fast)',
    provider: 'gemini',
    tier: 'free',
  },
  {
    id: 'llama-3.3-70b-versatile',
    label: 'Llama 3.3 70B Versatile (Groq Free Tier)',
    provider: 'groq',
    tier: 'free',
  },
  {
    id: 'llama-3.1-8b-instant',
    label: 'Llama 3.1 8B Instant (Groq Free Tier · Fast)',
    provider: 'groq',
    tier: 'free',
  },
  {
    id: 'meta-llama/llama-3.3-70b-instruct:free',
    label: 'Llama 3.3 70B Instruct (OpenRouter Free)',
    provider: 'openrouter',
    tier: 'free',
  },
  {
    id: 'google/gemma-3-27b-it:free',
    label: 'Gemma 3 27B IT (OpenRouter Free)',
    provider: 'openrouter',
    tier: 'free',
  },
];

export const PAID_ONLY_MODELS = new Set([
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
]);

export function getModelsForProvider(provider: AiProviderId): ModelCatalogItem[] {
  if (provider === 'auto') return AVAILABLE_MODELS;
  return AVAILABLE_MODELS.filter((m) => m.provider === provider);
}
