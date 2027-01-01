import crypto from 'node:crypto';
import {
  OpenRouterProvider,
  type LLMProvider,
} from '../modules/note-taker/llmProvider.js';

export type ByokProviderId = 'openrouter' | 'gemini' | 'openai';

export interface ByokModelOption {
  id: string;
  label: string;
  note?: string;
}

export interface ByokProviderPreset {
  id: ByokProviderId;
  name: string;
  baseUrl: string;
  keyPrefixHint: string;
  docsUrl: string;
  models: ByokModelOption[];
}

export const BYOK_PROVIDERS: ByokProviderPreset[] = [
  {
    id: 'openrouter',
    name: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyPrefixHint: 'sk-or-v1-...',
    docsUrl: 'https://openrouter.ai/keys',
    models: [
      { id: 'openrouter/free', label: 'OpenRouter Free Router', note: 'Free tier' },
      { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash (via OpenRouter)' },
      { id: 'openai/gpt-4o-mini', label: 'GPT-4o mini (via OpenRouter)' },
      { id: 'deepseek/deepseek-chat', label: 'DeepSeek Chat' },
    ],
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyPrefixHint: 'AIza...',
    docsUrl: 'https://aistudio.google.com/apikey',
    models: [
      { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash', note: 'Fast & balanced' },
      { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro', note: 'Best quality' },
      { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash' },
    ],
  },
  {
    id: 'openai',
    name: 'ChatGPT (OpenAI)',
    baseUrl: 'https://api.openai.com/v1',
    keyPrefixHint: 'sk-proj-...',
    docsUrl: 'https://platform.openai.com/api-keys',
    models: [
      { id: 'gpt-4o-mini', label: 'GPT-4o mini', note: 'Fast & low cost' },
      { id: 'gpt-4o', label: 'GPT-4o', note: 'Best quality' },
      { id: 'gpt-4.1-mini', label: 'GPT-4.1 mini' },
    ],
  },
];

export function getProviderPreset(providerId: ByokProviderId): ByokProviderPreset {
  const found = BYOK_PROVIDERS.find((p) => p.id === providerId);
  if (!found) {
    throw new Error(`Unsupported provider: ${providerId}`);
  }
  return found;
}

export function isPresetModel(providerId: ByokProviderId, modelId: string): boolean {
  const preset = getProviderPreset(providerId);
  return preset.models.some((m) => m.id === modelId);
}

/* ===================================================
 * AES-256-GCM encryption for server-stored API keys
 * =================================================== */

const DEV_FALLBACK_KEY = crypto.randomBytes(32);

function getEncryptionKey(): Buffer {
  const configured = process.env.BYOK_ENCRYPTION_KEY?.trim() || process.env.JWT_SECRET?.trim();
  if (!configured) return DEV_FALLBACK_KEY;
  return crypto.createHash('sha256').update(configured).digest();
}

export function encryptApiKey(plainKey: string): string {
  const iv = crypto.randomBytes(12);
  const key = getEncryptionKey();
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plainKey, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptApiKey(payload: string): string {
  const [ivB64, tagB64, dataB64] = payload.split(':');
  if (!ivB64 || !tagB64 || !dataB64) {
    throw new Error('Stored API key payload is malformed.');
  }
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataB64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}

export function maskApiKey(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length <= 8) return '••••••••';
  const head = trimmed.slice(0, Math.min(8, trimmed.length - 4));
  const tail = trimmed.slice(-4);
  return `${head}••••${tail}`;
}

/* ===================================================
 * Live model/key verification (test-first scheme)
 * =================================================== */

export interface ByokTestResult {
  ok: boolean;
  provider: ByokProviderId;
  model: string;
  latency_ms: number;
  status_code?: number;
  error?: string;
}

export async function testByokConnection(params: {
  provider: ByokProviderId;
  apiKey: string;
  model: string;
}): Promise<ByokTestResult> {
  const preset = getProviderPreset(params.provider);
  const url = `${preset.baseUrl.replace(/\/$/, '')}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${params.apiKey.trim()}`,
  };
  if (params.provider === 'openrouter') {
    headers['HTTP-Referer'] = process.env.OPENROUTER_SITE_URL?.trim() || 'http://localhost:5173';
    headers['X-Title'] = process.env.OPENROUTER_APP_NAME?.trim() || 'drew.ai';
  }

  const started = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: params.model.trim(),
        temperature: 0,
        max_tokens: 16,
        messages: [
          { role: 'user', content: 'Reply with the single word OK.' },
        ],
      }),
    });
    const latency_ms = Date.now() - started;

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      let hint = bodyText.slice(0, 220);
      try {
        const parsed = JSON.parse(bodyText) as { error?: { message?: string } | string };
        if (typeof parsed.error === 'string') hint = parsed.error;
        else if (parsed.error?.message) hint = parsed.error.message;
      } catch {
        // keep raw snippet
      }
      return {
        ok: false,
        provider: params.provider,
        model: params.model.trim(),
        latency_ms,
        status_code: res.status,
        error:
          res.status === 401 || res.status === 403
            ? `Invalid API key or insufficient permissions (${res.status}): ${hint}`
            : res.status === 404
              ? `Model "${params.model.trim()}" was not found on ${preset.name}: ${hint}`
              : `Provider returned HTTP ${res.status}: ${hint}`,
      };
    }

    return {
      ok: true,
      provider: params.provider,
      model: params.model.trim(),
      latency_ms,
      status_code: res.status,
    };
  } catch (err) {
    return {
      ok: false,
      provider: params.provider,
      model: params.model.trim(),
      latency_ms: Date.now() - started,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Connection timed out after 15 seconds.'
          : err instanceof Error
            ? err.message
            : 'Could not reach provider API.',
    };
  } finally {
    clearTimeout(timer);
  }
}

export function buildProviderFromByok(params: {
  provider: ByokProviderId;
  apiKey: string;
  model: string;
  maxLlmCalls: number;
  strictCheckpoint?: boolean;
}): LLMProvider {
  const preset = getProviderPreset(params.provider);
  return new OpenRouterProvider({
    apiKey: params.apiKey.trim(),
    baseUrl: preset.baseUrl,
    model: params.model.trim(),
    fastModel: params.model.trim(),
    embeddingModel: '', // Always use built-in local deterministic embeddings (0 extra token cost)
    siteUrl: process.env.OPENROUTER_SITE_URL?.trim() || 'http://localhost:5173',
    appName: process.env.OPENROUTER_APP_NAME?.trim() || 'drew.ai',
    enablePromptCaching:
      params.provider === 'openrouter' && process.env.OPENROUTER_ENABLE_PROMPT_CACHING === 'true',
    strictCheckpoint: params.strictCheckpoint ?? false,
    maxLlmCalls: params.maxLlmCalls,
  });
}
