import { AppData } from '../types';
import {
  calcDayBonusForKey,
  calcDayFocusMin,
  calcPlaySlotStats,
  calcSessionEarnedMin,
  calcStreak,
  calcTargetMinForDate,
} from './calculations';
import { toLocalDateKey } from './date';

// 既存の off_bank_v1 とは完全に分離した専用キー
export const SYNC_CONFIG_KEY = 'off_bank_notion_sync_config_v1';
export const SYNC_QUEUE_KEY = 'off_bank_notion_sync_queue_v1';
export const SYNC_STATUS_KEY = 'off_bank_notion_sync_status_v1';

export const SYNC_TIMEOUT_MS = 10_000;

export interface NotionSyncConfig {
  endpointUrl: string;
  secret: string;
}

export interface NotionSyncPayload {
  date: string;
  screenTimeH: number | null;
  bonusMin: number;
  focusMinTotal: number;
  researchMin: number;
  internMin: number;
  dtmMin: number;
  otherMin: number;
  sessionCount: number;
  streakDays: number;
  gameDeclaredMin: number;
  gameOverMin: number;
  weeklyTargetH: number;
}

export interface NotionSyncStatus {
  lastSyncedAt: number | null;
  ok: boolean | null;
  message: string;
}

export interface SyncStorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultStorage(): SyncStorageAdapter | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  return window.localStorage;
}

function roundHours2(minutes: number): number {
  return Math.round((minutes / 60) * 100) / 100;
}

/**
 * 指定日（YYYY-MM-DD）の記録全体を Notion 同期ペイロードとして組み立てる。
 */
export function buildDailySyncPayload(dateKey: string, data: AppData): NotionSyncPayload {
  const rawScreenMin = data.dailyScores[dateKey];
  const screenTimeH =
    typeof rawScreenMin === 'number' && Number.isFinite(rawScreenMin)
      ? roundHours2(rawScreenMin)
      : null;

  let researchMin = 0;
  let internMin = 0;
  let dtmMin = 0;
  let otherMin = 0;
  let sessionCount = 0;

  for (const s of data.sessions) {
    if (s.status === 'running') continue;
    if (toLocalDateKey(s.startedAt) !== dateKey) continue;
    sessionCount += 1;
    const earned = calcSessionEarnedMin(s);
    if (s.category === 'research') researchMin += earned;
    else if (s.category === 'work') internMin += earned;
    else if (s.category === 'dtm') dtmMin += earned;
    else otherMin += earned;
  }

  let gameDeclaredMin = 0;
  let gameOverMin = 0;
  for (const slot of data.playSlots) {
    if (slot.endedAt === null) continue;
    if (toLocalDateKey(slot.startedAt) !== dateKey) continue;
    const stats = calcPlaySlotStats(slot);
    gameDeclaredMin += stats.declaredMin;
    gameOverMin += stats.overrunMin;
  }

  return {
    date: dateKey,
    screenTimeH,
    bonusMin: calcDayBonusForKey(dateKey, data),
    focusMinTotal: calcDayFocusMin(dateKey, data),
    researchMin,
    internMin,
    dtmMin,
    otherMin,
    sessionCount,
    streakDays: calcStreak(data.sessions, dateKey),
    gameDeclaredMin,
    gameOverMin,
    weeklyTargetH: roundHours2(calcTargetMinForDate(dateKey, data.settings)),
  };
}

export function isValidEndpointUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed.startsWith('https://')) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && parsed.hostname.length > 0;
  } catch {
    return false;
  }
}

export function loadSyncConfig(storage: SyncStorageAdapter | null = getDefaultStorage()): NotionSyncConfig {
  if (!storage) return { endpointUrl: '', secret: '' };
  try {
    const raw = storage.getItem(SYNC_CONFIG_KEY);
    if (!raw) return { endpointUrl: '', secret: '' };
    const parsed = JSON.parse(raw) as Partial<NotionSyncConfig>;
    return {
      endpointUrl: typeof parsed.endpointUrl === 'string' ? parsed.endpointUrl : '',
      secret: typeof parsed.secret === 'string' ? parsed.secret : '',
    };
  } catch {
    return { endpointUrl: '', secret: '' };
  }
}

export function saveSyncConfig(
  config: NotionSyncConfig,
  storage: SyncStorageAdapter | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(
      SYNC_CONFIG_KEY,
      JSON.stringify({
        endpointUrl: config.endpointUrl.trim(),
        secret: config.secret,
      }),
    );
  } catch {
    // ignore storage quota errors
  }
}

export function isSyncConfigured(config: NotionSyncConfig): boolean {
  return isValidEndpointUrl(config.endpointUrl) && config.secret.trim().length > 0;
}

export function loadSyncQueue(
  storage: SyncStorageAdapter | null = getDefaultStorage(),
): Record<string, NotionSyncPayload> {
  if (!storage) return {};
  try {
    const raw = storage.getItem(SYNC_QUEUE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    return parsed as Record<string, NotionSyncPayload>;
  } catch {
    return {};
  }
}

export function saveSyncQueue(
  queue: Record<string, NotionSyncPayload>,
  storage: SyncStorageAdapter | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(SYNC_QUEUE_KEY, JSON.stringify(queue));
  } catch {
    // ignore
  }
}

export function getSyncQueueCount(storage: SyncStorageAdapter | null = getDefaultStorage()): number {
  return Object.keys(loadSyncQueue(storage)).length;
}

export function loadSyncStatus(storage: SyncStorageAdapter | null = getDefaultStorage()): NotionSyncStatus {
  if (!storage) return { lastSyncedAt: null, ok: null, message: '' };
  try {
    const raw = storage.getItem(SYNC_STATUS_KEY);
    if (!raw) return { lastSyncedAt: null, ok: null, message: '' };
    const parsed = JSON.parse(raw) as Partial<NotionSyncStatus>;
    return {
      lastSyncedAt: typeof parsed.lastSyncedAt === 'number' ? parsed.lastSyncedAt : null,
      ok: typeof parsed.ok === 'boolean' ? parsed.ok : null,
      message: typeof parsed.message === 'string' ? parsed.message : '',
    };
  } catch {
    return { lastSyncedAt: null, ok: null, message: '' };
  }
}

export function saveSyncStatus(
  status: NotionSyncStatus,
  storage: SyncStorageAdapter | null = getDefaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(SYNC_STATUS_KEY, JSON.stringify(status));
  } catch {
    // ignore
  }
}

async function postPayloadOnce(
  config: NotionSyncConfig,
  payload: NotionSyncPayload,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(config.endpointUrl.trim(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-OFFBANK-SECRET': config.secret,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (res.status === 401) {
      return { ok: false, reason: '認証エラー（401）' };
    }
    if (res.status === 413) {
      return { ok: false, reason: 'データサイズ超過（413）' };
    }
    if (res.status === 400) {
      return { ok: false, reason: '入力形式エラー（400）' };
    }
    if (!res.ok) {
      return { ok: false, reason: `サーバーエラー（${res.status}）` };
    }

    try {
      const json = (await res.json()) as { ok?: boolean };
      if (json && json.ok === true) {
        return { ok: true };
      }
      return { ok: false, reason: '応答形式エラー' };
    } catch {
      return { ok: false, reason: '応答解析エラー' };
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return { ok: false, reason: 'タイムアウト' };
    }
    return { ok: false, reason: '通信失敗（オフライン等）' };
  } finally {
    clearTimeout(timer);
  }
}

export interface SyncRunResult {
  skipped: boolean;
  ok: boolean;
  queueCount: number;
  status: NotionSyncStatus;
}

/**
 * 指定日（複数可）および既存の未送信キューをすべて同期する。
 * 例外は一切外に投げず、アプリの動作を妨げない。
 */
export async function syncDatesToNotion(
  datesToSync: string[],
  data: AppData,
  options?: {
    storage?: SyncStorageAdapter | null;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
    nowMs?: number;
  },
): Promise<SyncRunResult> {
  const storage = options?.storage !== undefined ? options.storage : getDefaultStorage();
  const fetchImpl = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? SYNC_TIMEOUT_MS;
  const nowMs = options?.nowMs ?? Date.now();

  try {
    const config = loadSyncConfig(storage);
    if (!isSyncConfigured(config)) {
      const currentStatus = loadSyncStatus(storage);
      return {
        skipped: true,
        ok: true,
        queueCount: getSyncQueueCount(storage),
        status: currentStatus,
      };
    }

    // 既存キュー + 今回の対象日を日付キーで統合（同一日付は最新内容で上書き）
    const queue = loadSyncQueue(storage);
    for (const dateKey of datesToSync) {
      queue[dateKey] = buildDailySyncPayload(dateKey, data);
    }

    const pendingDates = Object.keys(queue).sort();
    if (pendingDates.length === 0) {
      const currentStatus = loadSyncStatus(storage);
      return {
        skipped: true,
        ok: true,
        queueCount: 0,
        status: currentStatus,
      };
    }

    // 送信前にまずキューを永続化（途中でアプリが落ちても消えない）
    saveSyncQueue(queue, storage);

    let failedReason = '';
    for (const dateKey of pendingDates) {
      // 現在の AppData から最新状態を取り直して送る
      const latestPayload = buildDailySyncPayload(dateKey, data);
      queue[dateKey] = latestPayload;

      const res = await postPayloadOnce(config, latestPayload, fetchImpl, timeoutMs);
      if (res.ok) {
        delete queue[dateKey];
        saveSyncQueue(queue, storage);
      } else {
        failedReason = res.reason;
        saveSyncQueue(queue, storage);
      }
    }

    const remaining = Object.keys(queue).length;
    const status: NotionSyncStatus =
      remaining === 0
        ? { lastSyncedAt: nowMs, ok: true, message: '同期しました' }
        : {
            lastSyncedAt: nowMs,
            ok: false,
            message: failedReason || '同期できませんでした',
          };

    saveSyncStatus(status, storage);
    return {
      skipped: false,
      ok: remaining === 0,
      queueCount: remaining,
      status,
    };
  } catch {
    const status: NotionSyncStatus = {
      lastSyncedAt: nowMs,
      ok: false,
      message: '同期処理でエラーが発生しました',
    };
    saveSyncStatus(status, storage);
    return {
      skipped: false,
      ok: false,
      queueCount: getSyncQueueCount(storage),
      status,
    };
  }
}
