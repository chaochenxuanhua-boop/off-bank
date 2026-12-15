import { describe, expect, it, vi } from 'vitest';
import { handleRequest } from './index.js';

const ALLOWED_ORIGIN = 'https://chaochenxuanhua-boop.github.io';
const MOCK_ENV = {
  NOTION_TOKEN: 'mock-token-placeholder',
  OFFBANK_SECRET: 'mock-secret-placeholder',
  NOTION_DB_ID: '11111111-2222-3333-4444-555555555555',
};

function makeValidPayload(overrides: Record<string, unknown> = {}) {
  return {
    date: '2026-12-15',
    screenTimeH: 6.5,
    bonusMin: 30,
    focusMinTotal: 80,
    researchMin: 50,
    internMin: 0,
    dtmMin: 30,
    otherMin: 0,
    sessionCount: 2,
    streakDays: 3,
    gameDeclaredMin: 60,
    gameOverMin: 0,
    weeklyTargetH: 7.0,
    ...overrides,
  };
}

function makePostRequest(
  body: unknown,
  opts: { origin?: string; secret?: string; rawBody?: string } = {},
) {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (opts.origin !== undefined) headers.set('Origin', opts.origin);
  if (opts.secret !== undefined) headers.set('X-OFFBANK-SECRET', opts.secret);
  const payload = opts.rawBody ?? JSON.stringify(body);
  return new Request('https://example-worker.workers.dev/', {
    method: 'POST',
    headers,
    body: payload,
  });
}

describe('OFF BANK Notion Sync Worker', () => {
  it('許可OriginのOPTIONSプリフライトにCORS許可ヘッダーを返す', async () => {
    const req = new Request('https://example-worker.workers.dev/', {
      method: 'OPTIONS',
      headers: { Origin: ALLOWED_ORIGIN },
    });
    const res = await handleRequest(req, MOCK_ENV, vi.fn());
    expect(res.status).toBe(204);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED_ORIGIN);
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('X-OFFBANK-SECRET');
    expect(res.headers.get('Access-Control-Allow-Headers')).toContain('Content-Type');
  });

  it('許可Origin以外にはCORS許可ヘッダーを返さない', async () => {
    const req = new Request('https://example-worker.workers.dev/', {
      method: 'OPTIONS',
      headers: { Origin: 'https://evil.example.com' },
    });
    const res = await handleRequest(req, MOCK_ENV, vi.fn());
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('合言葉が不一致なら401を返し、Notionへ一切アクセスしない', async () => {
    const mockFetch = vi.fn();
    const req = makePostRequest(makeValidPayload(), {
      origin: ALLOWED_ORIGIN,
      secret: 'wrong-secret',
    });
    const res = await handleRequest(req, MOCK_ENV, mockFetch);
    expect(res.status).toBe(401);
    expect(mockFetch).not.toHaveBeenCalled();
    const json = await res.json();
    expect(json).toEqual({ ok: false, error: 'Unauthorized' });
  });

  it('ボディが4KBを超えたら413を返す', async () => {
    const mockFetch = vi.fn();
    const huge = JSON.stringify({ ...makeValidPayload(), pad: 'a'.repeat(4200) });
    const req = makePostRequest(null, {
      origin: ALLOWED_ORIGIN,
      secret: MOCK_ENV.OFFBANK_SECRET,
      rawBody: huge,
    });
    const res = await handleRequest(req, MOCK_ENV, mockFetch);
    expect(res.status).toBe(413);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('日付形式・存在しない日付・負数で400を返す', async () => {
    const mockFetch = vi.fn();
    const badCases = [
      makeValidPayload({ date: '2026/12/15' }),
      makeValidPayload({ date: '2026-02-30' }),
      makeValidPayload({ bonusMin: -1 }),
      makeValidPayload({ screenTimeH: '6.5' }),
    ];

    for (const payload of badCases) {
      const req = makePostRequest(payload, {
        origin: ALLOWED_ORIGIN,
        secret: MOCK_ENV.OFFBANK_SECRET,
      });
      const res = await handleRequest(req, MOCK_ENV, mockFetch);
      expect(res.status).toBe(400);
    }
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('新規日付ならPOSTで作成し action: created を返す（未知キーは無視・screenTimeH null許容）', async () => {
    const calls: { url: string; method: string; body?: unknown; headers: Record<string, string> }[] =
      [];
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const parsedBody = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({
        url,
        method,
        body: parsedBody,
        headers: (init?.headers ?? {}) as Record<string, string>,
      });

      if (url.includes('/v1/databases/')) {
        return new Response(
          JSON.stringify({ data_sources: [{ id: 'ds-9999' }] }),
          { status: 200 },
        );
      }
      if (url.includes('/v1/data_sources/ds-9999/query')) {
        return new Response(JSON.stringify({ results: [] }), { status: 200 });
      }
      if (url.endsWith('/v1/pages') && method === 'POST') {
        return new Response(JSON.stringify({ id: 'page-new' }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });

    const req = makePostRequest(
      makeValidPayload({ screenTimeH: null, unknownExtraField: 'ignored' }),
      { origin: ALLOWED_ORIGIN, secret: MOCK_ENV.OFFBANK_SECRET },
    );
    const res = await handleRequest(req, MOCK_ENV, mockFetch);
    expect(res.status).toBe(200);
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe(ALLOWED_ORIGIN);
    expect(await res.json()).toEqual({ ok: true, action: 'created' });

    const createCall = calls.find((c) => c.url.endsWith('/v1/pages') && c.method === 'POST');
    expect(createCall).toBeDefined();
    expect(createCall?.headers['Notion-Version']).toBe('2026-03-11');
    const body = createCall?.body as {
      parent: { data_source_id: string };
      properties: Record<string, unknown>;
    };
    expect(body.parent.data_source_id).toBe('ds-9999');
    expect(body.properties['スクリーンタイムh']).toEqual({ number: null });
    expect(body.properties['unknownExtraField']).toBeUndefined();
  });

  it('同じ日付が既存ならPATCHで更新し action: updated を返す（重複作成しない）', async () => {
    const methods: string[] = [];
    const mockFetch = vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      methods.push(`${method} ${url}`);
      if (url.includes('/v1/databases/')) {
        return new Response(
          JSON.stringify({ data_sources: [{ id: 'ds-9999' }] }),
          { status: 200 },
        );
      }
      if (url.includes('/v1/data_sources/ds-9999/query')) {
        return new Response(
          JSON.stringify({ results: [{ id: 'existing-page-id' }] }),
          { status: 200 },
        );
      }
      if (url.endsWith('/v1/pages/existing-page-id') && method === 'PATCH') {
        return new Response(JSON.stringify({ id: 'existing-page-id' }), { status: 200 });
      }
      return new Response('unexpected', { status: 500 });
    });

    const req = makePostRequest(makeValidPayload({ screenTimeH: 5.5 }), {
      origin: ALLOWED_ORIGIN,
      secret: MOCK_ENV.OFFBANK_SECRET,
    });
    const res = await handleRequest(req, MOCK_ENV, mockFetch);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, action: 'updated' });
    expect(methods.some((m) => m.startsWith('PATCH '))).toBe(true);
    expect(methods.some((m) => m.endsWith('/v1/pages'))).toBe(false);
  });

  it('Notion APIが失敗しても生のエラー本文やシークレットを返さない', async () => {
    const mockFetch = vi.fn(async () => {
      return new Response('SENSITIVE_NOTION_RAW_ERROR_BODY', { status: 500 });
    });
    const req = makePostRequest(makeValidPayload(), {
      origin: ALLOWED_ORIGIN,
      secret: MOCK_ENV.OFFBANK_SECRET,
    });
    const res = await handleRequest(req, MOCK_ENV, mockFetch);
    expect(res.status).toBe(502);
    const text = await res.text();
    expect(text).not.toContain('SENSITIVE_NOTION_RAW_ERROR_BODY');
    expect(text).not.toContain(MOCK_ENV.NOTION_TOKEN);
    expect(text).not.toContain(MOCK_ENV.OFFBANK_SECRET);
  });
});
