import { AppData, FocusCategory, FocusSession, PlaySlot, Settings, WeeklyBreakdown } from '../types';
import { getMondayDateKey, isValidDateKey } from './date';

export const STORAGE_KEY = 'off_bank_v1';

const VALID_CATEGORIES = new Set<FocusCategory>(['research', 'work', 'dtm', 'other']);

export function createDefaultSettings(now: Date = new Date()): Settings {
  return {
    baselineMin: 450, // 7.5h
    ladderStartDate: getMondayDateKey(now),
    ladderStartMin: 420, // 7.0h
    ladderStepMin: 30, // 0.5h/week
    floorMin: 270, // 4.5h
    categoryBudgetsMin: {
      game: 180, // 3.0h
      social: 90, // 1.5h
      entertainment: 60, // 1.0h
      other: 90, // 1.5h
    },
    lastSessionCategory: 'research',
    lastSessionPlannedMin: 50,
    lastPlaySlotDeclaredMin: 60,
    setupChecklist: {},
  };
}

export function createDefaultAppData(now: Date = new Date()): AppData {
  return {
    schemaVersion: 1,
    settings: createDefaultSettings(now),
    sessions: [],
    playSlots: [],
    dailyScores: {},
    weeklyBreakdowns: {},
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNonNeg(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

/**
 * JSONインポートおよびストレージ読み込み時の厳密なスキーマ検証
 */
export function validateAppData(raw: unknown): { ok: true; data: AppData } | { ok: false; error: string } {
  if (!isRecord(raw)) {
    return { ok: false, error: 'JSONの形式が正しくありません（オブジェクトではありません）。' };
  }
  if (raw.schemaVersion !== 1) {
    return { ok: false, error: `対応していないスキーマバージョンです（schemaVersion: ${String(raw.schemaVersion)}）。` };
  }

  // settings
  if (!isRecord(raw.settings)) {
    return { ok: false, error: 'settings が見つかりません。' };
  }
  const s = raw.settings;
  if (
    !isFiniteNonNeg(s.baselineMin) ||
    typeof s.ladderStartDate !== 'string' ||
    !isValidDateKey(s.ladderStartDate) ||
    !isFiniteNonNeg(s.ladderStartMin) ||
    !isFiniteNonNeg(s.ladderStepMin) ||
    !isFiniteNonNeg(s.floorMin)
  ) {
    return { ok: false, error: '設定値（baseline / 目標階段 / フロア）の形式が不正です。' };
  }

  if (!isRecord(s.categoryBudgetsMin)) {
    return { ok: false, error: 'カテゴリ予算の形式が不正です。' };
  }
  const cb = s.categoryBudgetsMin;
  if (
    !isFiniteNonNeg(cb.game) ||
    !isFiniteNonNeg(cb.social) ||
    !isFiniteNonNeg(cb.entertainment) ||
    !isFiniteNonNeg(cb.other)
  ) {
    return { ok: false, error: 'カテゴリ予算の数値が不正です。' };
  }

  const lastSessionCategory: FocusCategory =
    typeof s.lastSessionCategory === 'string' && VALID_CATEGORIES.has(s.lastSessionCategory as FocusCategory)
      ? (s.lastSessionCategory as FocusCategory)
      : 'research';

  const lastSessionPlannedMin =
    isFiniteNonNeg(s.lastSessionPlannedMin) && s.lastSessionPlannedMin >= 1
      ? Math.round(s.lastSessionPlannedMin)
      : 50;

  const lastPlaySlotDeclaredMin =
    isFiniteNonNeg(s.lastPlaySlotDeclaredMin) && s.lastPlaySlotDeclaredMin >= 1
      ? Math.round(s.lastPlaySlotDeclaredMin)
      : 60;

  const setupChecklist: Record<string, boolean> = {};
  if (isRecord(s.setupChecklist)) {
    for (const [k, v] of Object.entries(s.setupChecklist)) {
      if (typeof v === 'boolean') setupChecklist[k] = v;
    }
  }

  // sessions
  if (!Array.isArray(raw.sessions)) {
    return { ok: false, error: 'sessions が配列ではありません。' };
  }
  const sessions: FocusSession[] = [];
  for (const item of raw.sessions) {
    if (!isRecord(item)) return { ok: false, error: 'sessions 内に不正な項目があります。' };
    if (
      typeof item.id !== 'string' ||
      typeof item.category !== 'string' ||
      !VALID_CATEGORIES.has(item.category as FocusCategory) ||
      !isFiniteNonNeg(item.plannedMin) ||
      item.plannedMin < 1 ||
      typeof item.startedAt !== 'number' ||
      !Number.isFinite(item.startedAt) ||
      (item.endedAt !== null && (typeof item.endedAt !== 'number' || !Number.isFinite(item.endedAt))) ||
      (item.status !== 'running' && item.status !== 'completed' && item.status !== 'partial')
    ) {
      return { ok: false, error: 'sessions 内に形式不正なレコードがあります。' };
    }
    sessions.push({
      id: item.id,
      category: item.category as FocusCategory,
      plannedMin: Math.round(item.plannedMin),
      startedAt: item.startedAt,
      endedAt: item.endedAt,
      status: item.status,
    });
  }

  // playSlots
  if (!Array.isArray(raw.playSlots)) {
    return { ok: false, error: 'playSlots が配列ではありません。' };
  }
  const playSlots: PlaySlot[] = [];
  for (const item of raw.playSlots) {
    if (!isRecord(item)) return { ok: false, error: 'playSlots 内に不正な項目があります。' };
    if (
      typeof item.id !== 'string' ||
      !isFiniteNonNeg(item.declaredMin) ||
      item.declaredMin < 1 ||
      typeof item.startedAt !== 'number' ||
      !Number.isFinite(item.startedAt) ||
      (item.endedAt !== null && (typeof item.endedAt !== 'number' || !Number.isFinite(item.endedAt)))
    ) {
      return { ok: false, error: 'playSlots 内に形式不正なレコードがあります。' };
    }
    playSlots.push({
      id: item.id,
      declaredMin: Math.round(item.declaredMin),
      startedAt: item.startedAt,
      endedAt: item.endedAt,
    });
  }

  // dailyScores
  if (!isRecord(raw.dailyScores)) {
    return { ok: false, error: 'dailyScores の形式が不正です。' };
  }
  const dailyScores: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw.dailyScores)) {
    if (!isValidDateKey(k) || !isFiniteNonNeg(v)) {
      return { ok: false, error: `dailyScores のデータ（${k}）が不正です。` };
    }
    dailyScores[k] = Math.round(v);
  }

  // weeklyBreakdowns
  if (!isRecord(raw.weeklyBreakdowns)) {
    return { ok: false, error: 'weeklyBreakdowns の形式が不正です。' };
  }
  const weeklyBreakdowns: Record<string, WeeklyBreakdown> = {};
  for (const [k, v] of Object.entries(raw.weeklyBreakdowns)) {
    if (
      !isValidDateKey(k) ||
      !isRecord(v) ||
      !isFiniteNonNeg(v.gameMin) ||
      !isFiniteNonNeg(v.socialMin) ||
      !isFiniteNonNeg(v.entertainmentMin)
    ) {
      return { ok: false, error: `weeklyBreakdowns のデータ（${k}）が不正です。` };
    }
    weeklyBreakdowns[k] = {
      gameMin: Math.round(v.gameMin),
      socialMin: Math.round(v.socialMin),
      entertainmentMin: Math.round(v.entertainmentMin),
    };
  }

  return {
    ok: true,
    data: {
      schemaVersion: 1,
      settings: {
        baselineMin: Math.round(s.baselineMin),
        ladderStartDate: s.ladderStartDate,
        ladderStartMin: Math.round(s.ladderStartMin),
        ladderStepMin: Math.round(s.ladderStepMin),
        floorMin: Math.round(s.floorMin),
        categoryBudgetsMin: {
          game: Math.round(cb.game),
          social: Math.round(cb.social),
          entertainment: Math.round(cb.entertainment),
          other: Math.round(cb.other),
        },
        lastSessionCategory,
        lastSessionPlannedMin,
        lastPlaySlotDeclaredMin,
        setupChecklist,
      },
      sessions,
      playSlots,
      dailyScores,
      weeklyBreakdowns,
    },
  };
}

export function loadAppData(): AppData {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createDefaultAppData();
      saveAppData(initial);
      return initial;
    }
    const parsed: unknown = JSON.parse(raw);
    const validated = validateAppData(parsed);
    if (validated.ok) {
      return validated.data;
    }
  } catch {
    // 破損時は安全に初期化へフォールバック
  }
  const fallback = createDefaultAppData();
  saveAppData(fallback);
  return fallback;
}

export function saveAppData(data: AppData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // 容量超過やプライベートモードでは無視（メモリ状態は維持）
  }
}

export function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * JSONエクスポート（ダウンロード優先、iOS Safari等での失敗時は共有シート→クリップボードへフォールバック）
 */
export async function exportAppDataJson(
  data: AppData,
  dateKey: string,
): Promise<'downloaded' | 'shared' | 'copied' | 'failed'> {
  const filename = `off-bank-backup-${dateKey}.json`;
  const jsonText = JSON.stringify(data, null, 2);

  try {
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'downloaded';
  } catch {
    // fallback
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      const file = new File([jsonText], filename, { type: 'application/json' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return 'shared';
      }
      await navigator.share({ title: filename, text: jsonText });
      return 'shared';
    }
  } catch {
    // fallback to clipboard
  }

  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(jsonText);
      return 'copied';
    }
  } catch {
    // failed
  }

  return 'failed';
}
