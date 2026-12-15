import { describe, expect, it, vi } from 'vitest';
import {
  buildDailySyncPayload,
  getSyncQueueCount,
  isValidEndpointUrl,
  loadSyncConfig,
  loadSyncQueue,
  saveSyncConfig,
  SYNC_CONFIG_KEY,
  syncDatesToNotion,
  SyncStorageAdapter,
} from './notionSync';
import { createDefaultAppData, STORAGE_KEY } from './storage';

function createMemoryStorage(): SyncStorageAdapter & { dump: () => Record<string, string> } {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    dump: () => Object.fromEntries(map.entries()),
  };
}

function localMs(year: number, month: number, day: number, hour: number, minute: number): number {
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
}

describe('Notion 同期クライアント（ペイロード・キュー・再送・データ分離）', () => {
  it('指定日の全項目を正しくペイロードに組み立てる', () => {
    const data = createDefaultAppData(new Date(2026, 11, 14)); // 2026-12-14 (Mon)
    data.dailyScores['2026-12-15'] = 390; // 6.5h -> bonus +30
    data.sessions.push(
      {
        id: 's1',
        category: 'research',
        plannedMin: 50,
        startedAt: localMs(2026, 12, 15, 10, 0),
        endedAt: localMs(2026, 12, 15, 10, 50),
        status: 'completed',
      },
      {
        id: 's2',
        category: 'dtm',
        plannedMin: 50,
        startedAt: localMs(2026, 12, 15, 14, 0),
        endedAt: localMs(2026, 12, 15, 14, 30),
        status: 'partial',
      },
    );
    data.playSlots.push({
      id: 'p1',
      declaredMin: 60,
      startedAt: localMs(2026, 12, 15, 21, 0),
      endedAt: localMs(2026, 12, 15, 22, 15),
    });

    const payload = buildDailySyncPayload('2026-12-15', data);
    expect(payload).toEqual({
      date: '2026-12-15',
      screenTimeH: 6.5,
      bonusMin: 30,
      focusMinTotal: 110, // セッション80 + ボーナス30
      researchMin: 50,
      internMin: 0,
      dtmMin: 30,
      otherMin: 0,
      sessionCount: 2,
      streakDays: 1,
      gameDeclaredMin: 60,
      gameOverMin: 15,
      weeklyTargetH: 7.0,
    });
  });

  it('未設定の場合は黙ってスキップし fetch もキュー操作も行わない', async () => {
    const storage = createMemoryStorage();
    const mockFetch = vi.fn();
    const data = createDefaultAppData(new Date(2026, 11, 15));

    const res = await syncDatesToNotion(['2026-12-15'], data, {
      storage,
      fetchImpl: mockFetch as unknown as typeof fetch,
    });
    expect(res.skipped).toBe(true);
    expect(mockFetch).not.toHaveBeenCalled();
    expect(getSyncQueueCount(storage)).toBe(0);
  });

  it('オフライン等で失敗するとキューに日付1件で上書き保存され、復帰後の再送で消える', async () => {
    const storage = createMemoryStorage();
    saveSyncConfig(
      { endpointUrl: 'https://example-worker.workers.dev', secret: 'test-passphrase' },
      storage,
    );
    const data = createDefaultAppData(new Date(2026, 11, 15));
    data.dailyScores['2026-12-15'] = 390;

    // 1回目：オフライン失敗
    const offlineFetch = vi.fn(async () => {
      throw new Error('offline');
    });
    const r1 = await syncDatesToNotion(['2026-12-15'], data, {
      storage,
      fetchImpl: offlineFetch as unknown as typeof fetch,
      nowMs: 1_700_000_000_000,
    });
    expect(r1.ok).toBe(false);
    expect(r1.queueCount).toBe(1);

    // 同じ日を修正して再失敗しても、キューは1件に保たれ最新値で上書きされる
    data.dailyScores['2026-12-15'] = 360; // 6.0h
    const r2 = await syncDatesToNotion(['2026-12-15'], data, {
      storage,
      fetchImpl: offlineFetch as unknown as typeof fetch,
      nowMs: 1_700_000_060_000,
    });
    expect(r2.queueCount).toBe(1);
    expect(loadSyncQueue(storage)['2026-12-15'].screenTimeH).toBe(6);

    // オンライン復帰後の再送で成功しキューが空になる
    const okFetch = vi.fn(async () => {
      return new Response(JSON.stringify({ ok: true, action: 'updated' }), { status: 200 });
    });
    const r3 = await syncDatesToNotion([], data, {
      storage,
      fetchImpl: okFetch as unknown as typeof fetch,
      nowMs: 1_700_000_120_000,
    });
    expect(r3.ok).toBe(true);
    expect(r3.queueCount).toBe(0);
    expect(okFetch).toHaveBeenCalledTimes(1);
  });

  it('同期設定は専用キーに保存され、既存のAppData JSONには含まれない', () => {
    const storage = createMemoryStorage();
    saveSyncConfig(
      { endpointUrl: 'https://example-worker.workers.dev', secret: 'secret-value' },
      storage,
    );
    const data = createDefaultAppData(new Date(2026, 11, 15));
    const exportedJson = JSON.stringify(data);

    expect(exportedJson).not.toContain('example-worker.workers.dev');
    expect(exportedJson).not.toContain('secret-value');
    expect(SYNC_CONFIG_KEY).not.toBe(STORAGE_KEY);
    expect(loadSyncConfig(storage).endpointUrl).toBe('https://example-worker.workers.dev');
    expect(isValidEndpointUrl('http://insecure.example.com')).toBe(false);
    expect(isValidEndpointUrl('https://valid.workers.dev')).toBe(true);
  });
});
