const ALLOWED_ORIGIN = 'https://chaochenxuanhua-boop.github.io';
const MAX_BODY_BYTES = 4096;
const NOTION_API_BASE = 'https://api.notion.com/v1';
const NOTION_VERSION = '2026-03-11';

const REQUIRED_NUMBER_FIELDS = [
  'bonusMin',
  'focusMinTotal',
  'researchMin',
  'internMin',
  'dtmMin',
  'otherMin',
  'sessionCount',
  'streakDays',
  'gameDeclaredMin',
  'gameOverMin',
  'weeklyTargetH',
];

const encoder = new TextEncoder();

/**
 * 文字列の定数時間比較（SHA-256ダイジェスト後に全バイトXOR）
 * 長さの違いによるタイミング差も漏らさない。
 */
async function timingSafeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(a)),
    crypto.subtle.digest('SHA-256', encoder.encode(b)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

function isRealDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }
  const [y, m, d] = value.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isNonNegativeFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * ペイロード検証。未知のキーは無視し、正規化済みオブジェクトのみ返す。
 */
export function validateSyncPayload(raw) {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    return { ok: false, error: 'Invalid payload object' };
  }
  if (!isRealDateKey(raw.date)) {
    return { ok: false, error: 'Invalid date format' };
  }
  if (raw.screenTimeH !== null && !isNonNegativeFiniteNumber(raw.screenTimeH)) {
    return { ok: false, error: 'Invalid screenTimeH' };
  }

  const normalized = {
    date: raw.date,
    screenTimeH: raw.screenTimeH,
  };

  for (const field of REQUIRED_NUMBER_FIELDS) {
    if (!isNonNegativeFiniteNumber(raw[field])) {
      return { ok: false, error: `Invalid ${field}` };
    }
    normalized[field] = raw[field];
  }

  return { ok: true, data: normalized };
}

function buildCorsHeaders(request, isPreflight) {
  const headers = new Headers();
  const origin = request.headers.get('Origin');
  if (origin === ALLOWED_ORIGIN) {
    headers.set('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
    headers.set('Vary', 'Origin');
    if (isPreflight) {
      headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'Content-Type, X-OFFBANK-SECRET');
      headers.set('Access-Control-Max-Age', '86400');
    }
  }
  return headers;
}

function jsonResponse(request, status, body) {
  const headers = buildCorsHeaders(request, false);
  headers.set('Content-Type', 'application/json; charset=utf-8');
  return new Response(JSON.stringify(body), { status, headers });
}

function buildNotionHeaders(token) {
  return {
    Authorization: `Bearer ${token}`,
    'Notion-Version': NOTION_VERSION,
    'Content-Type': 'application/json',
  };
}

function buildNotionProperties(data) {
  return {
    日付: {
      title: [{ text: { content: data.date } }],
    },
    スクリーンタイムh: {
      number: data.screenTimeH,
    },
    ボーナス分: { number: data.bonusMin },
    集中分合計: { number: data.focusMinTotal },
    研究分: { number: data.researchMin },
    インターン分: { number: data.internMin },
    DTM分: { number: data.dtmMin },
    その他分: { number: data.otherMin },
    セッション回数: { number: data.sessionCount },
    ストリーク日数: { number: data.streakDays },
    ゲーム枠宣言分: { number: data.gameDeclaredMin },
    ゲーム枠超過分: { number: data.gameOverMin },
    週目標h: { number: data.weeklyTargetH },
  };
}

/**
 * Notion API 2026-03-11: Database ID から Data Source ID を解決する。
 * NOTION_DB_ID に直接 Data Source ID が設定されている場合にも対応。
 */
async function resolveDataSourceId(dbId, headers, fetchImpl) {
  const res = await fetchImpl(`${NOTION_API_BASE}/databases/${encodeURIComponent(dbId)}`, {
    method: 'GET',
    headers,
  });

  if (res.ok) {
    const json = await res.json();
    const first = Array.isArray(json?.data_sources) ? json.data_sources[0] : null;
    if (first && typeof first.id === 'string' && first.id.length > 0) {
      return first.id;
    }
    return dbId;
  }

  // 直接 data_source_id が指定されていた場合は 404 になるためそのまま利用
  if (res.status === 404) {
    return dbId;
  }

  throw new Error('Notion database lookup failed');
}

async function upsertNotionRecord(data, env, fetchImpl) {
  const headers = buildNotionHeaders(env.NOTION_TOKEN);
  const dataSourceId = await resolveDataSourceId(env.NOTION_DB_ID, headers, fetchImpl);

  const queryRes = await fetchImpl(
    `${NOTION_API_BASE}/data_sources/${encodeURIComponent(dataSourceId)}/query`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({
        filter: {
          property: '日付',
          title: { equals: data.date },
        },
        page_size: 1,
      }),
    },
  );

  if (!queryRes.ok) {
    throw new Error('Notion query failed');
  }

  const queryJson = await queryRes.json();
  const existingPage = Array.isArray(queryJson?.results) ? queryJson.results[0] : null;
  const properties = buildNotionProperties(data);

  if (existingPage && typeof existingPage.id === 'string') {
    const patchRes = await fetchImpl(
      `${NOTION_API_BASE}/pages/${encodeURIComponent(existingPage.id)}`,
      {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ properties }),
      },
    );
    if (!patchRes.ok) {
      throw new Error('Notion update failed');
    }
    return 'updated';
  }

  const createRes = await fetchImpl(`${NOTION_API_BASE}/pages`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      parent: { data_source_id: dataSourceId },
      properties,
    }),
  });
  if (!createRes.ok) {
    throw new Error('Notion create failed');
  }
  return 'created';
}

export async function handleRequest(request, env, fetchImpl = fetch) {
  if (request.method === 'OPTIONS') {
    const headers = buildCorsHeaders(request, true);
    return new Response(null, { status: 204, headers });
  }

  if (request.method !== 'POST') {
    return jsonResponse(request, 405, { ok: false, error: 'Method not allowed' });
  }

  if (!env?.OFFBANK_SECRET || !env?.NOTION_TOKEN || !env?.NOTION_DB_ID) {
    return jsonResponse(request, 500, { ok: false, error: 'Server misconfigured' });
  }

  const providedSecret = request.headers.get('X-OFFBANK-SECRET') ?? '';
  const authorized = await timingSafeEqualStrings(providedSecret, env.OFFBANK_SECRET);
  if (!authorized) {
    return jsonResponse(request, 401, { ok: false, error: 'Unauthorized' });
  }

  const contentLengthHeader = request.headers.get('Content-Length');
  if (contentLengthHeader !== null) {
    const parsedLen = Number(contentLengthHeader);
    if (Number.isFinite(parsedLen) && parsedLen > MAX_BODY_BYTES) {
      return jsonResponse(request, 413, { ok: false, error: 'Payload too large' });
    }
  }

  let bodyBytes;
  try {
    bodyBytes = await request.arrayBuffer();
  } catch {
    return jsonResponse(request, 400, { ok: false, error: 'Failed to read body' });
  }

  if (bodyBytes.byteLength > MAX_BODY_BYTES) {
    return jsonResponse(request, 413, { ok: false, error: 'Payload too large' });
  }

  let rawJson;
  try {
    const bodyText = new TextDecoder().decode(bodyBytes);
    rawJson = JSON.parse(bodyText);
  } catch {
    return jsonResponse(request, 400, { ok: false, error: 'Invalid JSON' });
  }

  const validated = validateSyncPayload(rawJson);
  if (!validated.ok) {
    return jsonResponse(request, 400, { ok: false, error: validated.error });
  }

  try {
    const action = await upsertNotionRecord(validated.data, env, fetchImpl);
    return jsonResponse(request, 200, { ok: true, action });
  } catch {
    return jsonResponse(request, 502, { ok: false, error: 'Notion sync failed' });
  }
}

export default {
  async fetch(request, env) {
    return handleRequest(request, env, fetch);
  },
};
