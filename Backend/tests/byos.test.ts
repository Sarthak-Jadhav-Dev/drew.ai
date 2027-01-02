import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { _clearInMemoryStoreForTests, savePdfAsset } from '../src/db.js';
import { app } from '../src/server.js';
import {
  buildSupabaseObjectPath,
  buildSupabasePublicUrl,
  normalizeFolderPrefix,
  normalizeSupabaseUrl,
} from '../src/services/byos.js';

describe('BYOS (Bring Your Own Storage) helpers & REST API (/api/byos)', () => {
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

  it('normalizes Supabase URLs, prefixes, object paths, and public URLs safely', () => {
    expect(normalizeSupabaseUrl('https://demo.supabase.co///')).toBe('https://demo.supabase.co');
    expect(normalizeFolderPrefix('/lectures/../pdfs/')).toBe('lectures/pdfs');
    expect(buildSupabaseObjectPath('my_note_v1.pdf', 'lectures/')).toBe('lectures/my_note_v1.pdf');
    expect(buildSupabasePublicUrl('https://demo.supabase.co', 'drew-pdfs', 'lectures/my note.pdf')).toBe(
      'https://demo.supabase.co/storage/v1/object/public/drew-pdfs/lectures/my%20note.pdf'
    );
  });

  it('supports local, database (with user isolation), and test-first Supabase BYOS', async () => {
    const alice = await apiJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name: 'Alice', email: 'alice-byos@uni.edu', password: 'password123' }),
    });
    const bob = await apiJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name: 'Bob', email: 'bob-byos@uni.edu', password: 'password123' }),
    });

    const aliceAuth = { Authorization: `Bearer ${alice.body.token}` };
    const bobAuth = { Authorization: `Bearer ${bob.body.token}` };

    // Default storage mode is local
    const initial = await apiJson('/api/byos/settings', { headers: aliceAuth });
    expect(initial.status).toBe(200);
    expect(initial.body.settings.mode).toBe('local');
    expect(initial.body.settings.supabase).toBeNull();

    // Switch to database storage mode
    const dbSave = await apiJson('/api/byos/settings', {
      method: 'PUT',
      headers: aliceAuth,
      body: JSON.stringify({ mode: 'database' }),
    });
    expect(dbSave.status).toBe(200);
    expect(dbSave.body.settings.mode).toBe('database');

    // Store a synthetic PDF asset under Alice and confirm user-isolated download
    const fakePdf = Buffer.from('%PDF-1.4\n%test\n');
    await savePdfAsset({
      file: 'alice_notes_v1.pdf',
      userId: alice.body.user.id,
      lecture_slug: 'alice_notes',
      version: 1,
      template_id: 'cornell',
      source_render_doc_hash: 'sha256:abc',
      content_type: 'application/pdf',
      size_bytes: fakePdf.byteLength,
      data_base64: fakePdf.toString('base64'),
      record: {
        lecture_slug: 'alice_notes',
        version: 1,
        file: 'alice_notes_v1.pdf',
        file_path: 'mongodb://pdfassets/alice_notes_v1.pdf',
        meta_file: 'alice_notes_v1.meta.json',
        template_id: 'cornell',
        heuristic_template_id: 'cornell',
        source_render_doc_hash: 'sha256:abc',
        size_bytes: fakePdf.byteLength,
        page_count_rendered: 1,
        exported_at: new Date().toISOString(),
        cached: false,
        storage_mode: 'database',
        qa_report: { passed: true, page_count_rendered: 1, issues: [], checked_at: new Date().toISOString() },
      },
      created_at: new Date().toISOString(),
    });

    const aliceDl = await fetch(`${baseUrl}/api/exports/alice_notes_v1.pdf?storage=database`, {
      headers: aliceAuth,
    });
    expect(aliceDl.status).toBe(200);
    expect(aliceDl.headers.get('content-type')).toBe('application/pdf');

    const bobDl = await fetch(`${baseUrl}/api/exports/alice_notes_v1.pdf?storage=database`, {
      headers: bobAuth,
    });
    expect(bobDl.status).toBe(404);

    // Mock Supabase Storage API for test-first verification
    const realFetch = globalThis.fetch;
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.includes('supabase.co/storage/v1/object/')) {
        const authHeader = (init?.headers as Record<string, string> | undefined)?.Authorization ?? '';
        if (authHeader.includes('bad-key')) {
          return new Response(JSON.stringify({ message: 'Invalid JWT' }), {
            status: 403,
            headers: { 'Content-Type': 'application/json' },
          });
        }
        return new Response(JSON.stringify({ Key: 'drew-pdfs/probe' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return realFetch(input, init);
    });

    try {
      // Invalid Supabase key rejected before saving
      const badSave = await apiJson('/api/byos/settings', {
        method: 'PUT',
        headers: aliceAuth,
        body: JSON.stringify({
          mode: 'supabase',
          supabase: {
            projectUrl: 'https://demo.supabase.co',
            bucket: 'drew-pdfs',
            apiKey: 'bad-key-123456789',
            folderPrefix: 'lectures',
            isPublic: false,
          },
        }),
      });
      expect(badSave.status).toBe(400);

      // Valid Supabase key passes probe, saves encrypted, and masks key on GET
      const goodSave = await apiJson('/api/byos/settings', {
        method: 'PUT',
        headers: aliceAuth,
        body: JSON.stringify({
          mode: 'supabase',
          supabase: {
            projectUrl: 'https://demo.supabase.co/',
            bucket: 'drew-pdfs',
            apiKey: 'sb_secret_super_valid_key_9999',
            folderPrefix: '/lectures/',
            isPublic: true,
          },
        }),
      });
      expect(goodSave.status).toBe(200);
      expect(goodSave.body.settings.mode).toBe('supabase');
      expect(goodSave.body.settings.supabase.projectUrl).toBe('https://demo.supabase.co');
      expect(goodSave.body.settings.supabase.folderPrefix).toBe('lectures');
      expect(goodSave.body.settings.supabase.isPublic).toBe(true);
      expect(JSON.stringify(goodSave.body)).not.toContain('sb_secret_super_valid_key_9999');

      // Delete resets cleanly back to local
      const cleared = await apiJson('/api/byos/settings', {
        method: 'DELETE',
        headers: aliceAuth,
      });
      expect(cleared.status).toBe(200);
      expect(cleared.body.settings.mode).toBe('local');
      expect(cleared.body.settings.supabase).toBeNull();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
