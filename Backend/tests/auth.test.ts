import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { _clearInMemoryStoreForTests } from '../src/db.js';
import { app } from '../src/server.js';

let server: http.Server;
let baseUrl: string;
let savedOpenRouterKey: string | undefined;

beforeAll(async () => {
  // Keep automated tests deterministic & offline (don't spend live OpenRouter API quota)
  savedOpenRouterKey = process.env.OPENROUTER_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  if (savedOpenRouterKey !== undefined) {
    process.env.OPENROUTER_API_KEY = savedOpenRouterKey;
  }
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
  const body = await res.json();
  return { status: res.status, body };
}

describe('MongoDB-backed JWT Auth & Protected Pipeline API', () => {
  it('allows public health check and blocks unauthenticated pipeline access', async () => {
    const health = await apiJson('/api/health');
    expect(health.status).toBe(200);
    expect(health.body.ok).toBe(true);
    expect(health.body.auth).toBe('jwt_mongodb');

    const lectures = await apiJson('/api/lectures');
    expect(lectures.status).toBe(401);

    const pipeline = await apiJson('/api/pipeline/run', {
      method: 'POST',
      body: JSON.stringify({ useSample: true }),
    });
    expect(pipeline.status).toBe(401);
  });

  it('registers, prevents duplicate email, logs in, and returns /api/auth/me', async () => {
    const reg = await apiJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Alice Student',
        email: 'alice@example.edu',
        password: 'securepassword123',
      }),
    });
    expect(reg.status).toBe(201);
    expect(reg.body.token).toBeTruthy();
    expect(reg.body.user.email).toBe('alice@example.edu');
    expect(reg.body.user.passwordHash).toBeUndefined();

    // Duplicate email rejected
    const dup = await apiJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Alice Clone',
        email: 'alice@example.edu',
        password: 'anotherpassword123',
      }),
    });
    expect(dup.status).toBe(409);

    // Bad password rejected
    const badLogin = await apiJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'alice@example.edu', password: 'wrong' }),
    });
    expect(badLogin.status).toBe(401);

    // Valid login succeeds
    const login = await apiJson('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: 'alice@example.edu', password: 'securepassword123' }),
    });
    expect(login.status).toBe(200);
    expect(login.body.token).toBeTruthy();

    // /api/auth/me with Bearer token
    const me = await apiJson('/api/auth/me', {
      headers: { Authorization: `Bearer ${login.body.token}` },
    });
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('alice@example.edu');
  });

  it('scopes lectures per authenticated user and runs unified POST /api/pipeline/run', async () => {
    const alice = await apiJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name: 'Alice', email: 'alice@uni.edu', password: 'password123' }),
    });
    const bob = await apiJson('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name: 'Bob', email: 'bob@uni.edu', password: 'password123' }),
    });

    const aliceRun = await apiJson('/api/pipeline/run', {
      method: 'POST',
      headers: { Authorization: `Bearer ${alice.body.token}` },
      body: JSON.stringify({ useSample: true, exportPdf: false }),
    });
    expect(aliceRun.status).toBe(201);
    const lectureId = aliceRun.body.lecture.id;
    expect(aliceRun.body.lecture.page_notes.length).toBeGreaterThanOrEqual(1);
    expect(aliceRun.body.preview.selection.template_id).toBeTruthy();

    // Alice sees her lecture
    const aliceList = await apiJson('/api/lectures', {
      headers: { Authorization: `Bearer ${alice.body.token}` },
    });
    expect(aliceList.body.lectures).toHaveLength(1);

    // Bob does NOT see Alice's lecture and gets 404 when requesting it by ID
    const bobList = await apiJson('/api/lectures', {
      headers: { Authorization: `Bearer ${bob.body.token}` },
    });
    expect(bobList.body.lectures).toHaveLength(0);

    const bobRead = await apiJson(`/api/lectures/${lectureId}`, {
      headers: { Authorization: `Bearer ${bob.body.token}` },
    });
    expect(bobRead.status).toBe(404);
  });
});
