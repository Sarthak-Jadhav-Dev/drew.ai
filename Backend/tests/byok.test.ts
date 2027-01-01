import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { _clearInMemoryStoreForTests } from '../src/db.js';
import { app } from '../src/server.js';
import { decryptApiKey, encryptApiKey, maskApiKey } from '../src/services/byok.js';

describe('BYOK AI API Key System', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    server.closeAllConnections?.();
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    _clearInMemoryStoreForTests();
  });

  async function apiJson(path: string, init?: RequestInit) {
    const res = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    });
    return { status: res.status, body: await res.json() };
  }

  it('encrypts, decrypts, and masks API keys cleanly', () => {
    const plain = 'sk-or-v1-1234567890abcdef';
    const enc = encryptApiKey(plain);
    expect(enc).not.toContain(plain);
    expect(decryptApiKey(enc)).toBe(plain);
    expect(maskApiKey(plain)).toBe('sk-or-v1••••cdef');
  });

  it('lists OpenRouter, Gemini, and ChatGPT presets', async () => {
    const res = await apiJson('/api/byok/providers');
    expect(res.status).toBe(200);
    const ids = res.body.providers.map((p: { id: string }) => p.id);
    expect(ids).toEqual(['openrouter', 'gemini', 'openai']);
  });

  it('enforces test-first for custom models, masks server key, and deletes cleanly', async () => {
    const alice = await apiJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name: 'Alice', email: 'alice-byok@uni.edu', password: 'password123' }),
    });
    const authHeader = { Authorization: `Bearer ${alice.body.token}` };

    // 1. Custom model FAILS verification -> MUST NOT save
    const realFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (String(url).includes('openrouter.ai')) {
        return new Response(JSON.stringify({ error: { message: 'Model not found' } }), { status: 404 });
      }
      return realFetch(url, init);
    });

    try {
      const badSave = await apiJson('/api/byok/settings', {
        method: 'PUT',
        headers: authHeader,
        body: JSON.stringify({
          provider: 'openrouter',
          model: 'vendor/non-existent-model',
          apiKey: 'sk-or-v1-testkey12345',
        }),
      });
      expect(badSave.status).toBe(400);
      expect(badSave.body.error).toContain('not found');

      const afterBad = await apiJson('/api/byok/settings', { headers: authHeader });
      expect(afterBad.body.has_server_key).toBe(false);

      // 2. Custom model PASSES verification -> saves encrypted & returns masked preview only
      fetchSpy.mockImplementation(async (url, init) => {
        if (String(url).includes('openrouter.ai')) {
          return new Response(
            JSON.stringify({ choices: [{ message: { content: 'OK' } }] }),
            { status: 200, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return realFetch(url, init);
      });

      const goodSave = await apiJson('/api/byok/settings', {
        method: 'PUT',
        headers: authHeader,
        body: JSON.stringify({
          provider: 'openrouter',
          model: 'meta-llama/llama-3.3-70b-instruct:free',
          apiKey: 'sk-or-v1-testkey12345',
        }),
      });
      expect(goodSave.status).toBe(200);
      expect(goodSave.body.settings.isCustomModel).toBe(true);
      expect(goodSave.body.settings.keyPreview).toBe('sk-or-v1••••2345');
      expect(JSON.stringify(goodSave.body)).not.toContain('testkey12345');

      // 3. Delete clears server key
      const del = await apiJson('/api/byok/settings', { method: 'DELETE', headers: authHeader });
      expect(del.status).toBe(200);
      const afterDel = await apiJson('/api/byok/settings', { headers: authHeader });
      expect(afterDel.body.has_server_key).toBe(false);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
