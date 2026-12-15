import {
  AppData,
  FocusCategory,
  FocusSession,
  MILESTONE_HOURS,
  PlaySlot,
  Settings,
} from '../types';
import { addDaysToDateKey, diffDaysBetweenKeys, getMondayDateKey, toLocalDateKey } from './date';

const MS_PER_MINUTE = 60_000;

/**
 * フォーカスセッション1件の獲得集中分（分）
 * 計算式: min(planned, floor((endedAt - startedAt) / 60000))
 * running 中のセッションはまだ確定していないため 0 を返す。
 */
export function calcSessionEarnedMin(session: FocusSession): number {
  if (session.status === 'running' || session.endedAt === null) {
    return 0;
  }
  const elapsedMin = Math.floor((session.endedAt - session.startedAt) / MS_PER_MINUTE);
  return Math.min(Math.max(0, session.plannedMin), Math.max(0, elapsedMin));
}

/**
 * 実行中セッションの自動完了判定（timestampベース）
 * 予定終了時刻を過ぎている running セッションを completed に確定し、
 * 完了したセッションを返す。
 */
export function reconcileRunningSessions(
  sessions: FocusSession[],
  nowMs: number,
): { sessions: FocusSession[]; autoCompleted: FocusSession | null } {
  let autoCompleted: FocusSession | null = null;
  let changed = false;

  const nextSessions = sessions.map((session) => {
    if (session.status !== 'running') return session;
    const plannedEndMs = session.startedAt + session.plannedMin * MS_PER_MINUTE;
    if (nowMs >= plannedEndMs) {
      changed = true;
      const completed: FocusSession = {
        ...session,
        endedAt: plannedEndMs,
        status: 'completed',
      };
      autoCompleted = completed;
      return completed;
    }
    return session;
  });

  return {
    sessions: changed ? nextSessions : sessions,
    autoCompleted,
  };
}

/**
 * 実行中セッションを現在時刻で終了したときの更新後オブジェクトを返す。
 * 予定時刻以上なら completed（頭打ち）、未満なら partial（部分点）。
 */
export function finishSessionAt(session: FocusSession, nowMs: number): FocusSession {
  const plannedEndMs = session.startedAt + session.plannedMin * MS_PER_MINUTE;
  const safeEnd = Math.max(session.startedAt, nowMs);
  if (safeEnd >= plannedEndMs) {
    return {
      ...session,
      endedAt: plannedEndMs,
      status: 'completed',
    };
  }
  return {
    ...session,
    endedAt: safeEnd,
    status: 'partial',
  };
}

/**
 * 1日スコアのボーナス集中分（分）
 * bonus = min(60, max(0, (baseline - actualHours) * 60 * 0.5))
 * 分数表記では min(60, max(0, floor((baselineMin - actualMin) * 0.5)))
 */
export function calcDailyBonusMin(actualMin: number, baselineMin: number): number {
  const diffMin = baselineMin - actualMin;
  if (diffMin <= 0) return 0;
  return Math.min(60, Math.floor(diffMin * 0.5));
}

/**
 * 階段方式による対象日の目標スクリーンタイム（分）
 * 第n週の目標 = max(floor, start - step * (n - 1))
 */
export function calcTargetMinForDate(dateKey: string, settings: Settings): number {
  const startMonday = getMondayDateKey(settings.ladderStartDate);
  const targetMonday = getMondayDateKey(dateKey);
  const diffDays = diffDaysBetweenKeys(startMonday, targetMonday);
  const weekIndex = Math.floor(diffDays / 7); // 0 = 1st week, 1 = 2nd week, ...
  if (weekIndex <= 0) {
    return Math.max(settings.floorMin, settings.ladderStartMin);
  }
  const stepped = settings.ladderStartMin - settings.ladderStepMin * weekIndex;
  return Math.max(settings.floorMin, stepped);
}

/**
 * 指定日（YYYY-MM-DD）のセッション獲得分の合計
 * 深夜0時をまたぐセッションは開始日（ローカル時間）に計上する。
 */
export function calcDaySessionMin(dateKey: string, sessions: FocusSession[]): number {
  let sum = 0;
  for (const s of sessions) {
    if (s.status === 'running') continue;
    if (toLocalDateKey(s.startedAt) === dateKey) {
      sum += calcSessionEarnedMin(s);
    }
  }
  return sum;
}

/**
 * 指定日のボーナス集中分（未入力なら 0）
 */
export function calcDayBonusForKey(dateKey: string, data: AppData): number {
  const actual = data.dailyScores[dateKey];
  if (typeof actual !== 'number' || Number.isNaN(actual)) return 0;
  return calcDailyBonusMin(actual, data.settings.baselineMin);
}

/**
 * 指定日の集中分合計 = セッション獲得分合計 + その日のボーナス
 */
export function calcDayFocusMin(dateKey: string, data: AppData): number {
  return calcDaySessionMin(dateKey, data.sessions) + calcDayBonusForKey(dateKey, data);
}

/**
 * 全期間の累計集中分 = 全確定セッション獲得分 + 全日次スコアのボーナス
 */
export function calcTotalFocusMin(data: AppData): number {
  let total = 0;
  for (const s of data.sessions) {
    total += calcSessionEarnedMin(s);
  }
  for (const actualMin of Object.values(data.dailyScores)) {
    if (typeof actualMin === 'number' && !Number.isNaN(actualMin)) {
      total += calcDailyBonusMin(actualMin, data.settings.baselineMin);
    }
  }
  return total;
}

/**
 * カテゴリ別の累計集中分（フォーカスセッション由来）
 */
export function calcCategoryTotals(sessions: FocusSession[]): Record<FocusCategory, number> {
  const totals: Record<FocusCategory, number> = {
    research: 0,
    work: 0,
    dtm: 0,
    other: 0,
  };
  for (const s of sessions) {
    totals[s.category] += calcSessionEarnedMin(s);
  }
  return totals;
}

/**
 * ストリーク（置けた日の連続日数）
 * - フォーカスセッションを1回以上（獲得1分以上）行った日を「置けた日」とする。
 * - スクリーンタイムが目標を超えた日でも途切れない。
 * - 今日まだ未実施でも、昨日までの連続を維持して返す。
 */
export function calcStreak(sessions: FocusSession[], todayKey: string): number {
  const activeDates = new Set<string>();
  for (const s of sessions) {
    if (s.status === 'running') continue;
    if (calcSessionEarnedMin(s) >= 1) {
      activeDates.add(toLocalDateKey(s.startedAt));
    }
  }

  let cursor = activeDates.has(todayKey) ? todayKey : addDaysToDateKey(todayKey, -1);
  let count = 0;
  while (activeDates.has(cursor)) {
    count += 1;
    cursor = addDaysToDateKey(cursor, -1);
  }
  return count;
}

/**
 * 累計集中分の換算表示（小数切り捨て）
 */
export interface FocusConversions {
  dtmSessions: number; // 30分単位
  researchPomodoros: number; // 50分単位
  deepBlocks: number; // 90分単位
}

export function calcConversions(totalFocusMin: number): FocusConversions {
  const safe = Math.max(0, Math.floor(totalFocusMin));
  return {
    dtmSessions: Math.floor(safe / 30),
    researchPomodoros: Math.floor(safe / 50),
    deepBlocks: Math.floor(safe / 90),
  };
}

/**
 * 遊ぶ枠の実時間・超過時間の導出（集中分は一切増減しない）
 */
export interface PlaySlotStats {
  declaredMin: number;
  actualMin: number;
  overrunMin: number;
  isRunning: boolean;
  isOverrun: boolean;
  plannedEndAt: number;
}

export function calcPlaySlotStats(slot: PlaySlot, nowMs: number = Date.now()): PlaySlotStats {
  const isRunning = slot.endedAt === null;
  const endMs = isRunning ? nowMs : slot.endedAt!;
  const elapsedMs = Math.max(0, endMs - slot.startedAt);
  const actualMin = Math.floor(elapsedMs / MS_PER_MINUTE);
  const plannedEndAt = slot.startedAt + slot.declaredMin * MS_PER_MINUTE;
  const overrunMs = Math.max(0, endMs - plannedEndAt);
  const overrunMin = Math.floor(overrunMs / MS_PER_MINUTE);

  return {
    declaredMin: slot.declaredMin,
    actualMin,
    overrunMin,
    isRunning,
    isOverrun: endMs > plannedEndAt,
    plannedEndAt,
  };
}

/**
 * マイルストーン一覧
 */
export interface MilestoneStatus {
  hours: number;
  minutes: number;
  reached: boolean;
}

export function calcMilestones(totalFocusMin: number): MilestoneStatus[] {
  return MILESTONE_HOURS.map((hours) => ({
    hours,
    minutes: hours * 60,
    reached: totalFocusMin >= hours * 60,
  }));
}

/**
 * 直近N日間のスクリーンタイム実績 vs 目標の日次シリーズ（グラフ用）
 */
export interface DailyGraphPoint {
  dateKey: string;
  actualMin: number | null;
  targetMin: number;
}

export function calcDailyGraphSeries(
  data: AppData,
  todayKey: string,
  days: number = 14,
): DailyGraphPoint[] {
  const result: DailyGraphPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const dateKey = addDaysToDateKey(todayKey, -i);
    const raw = data.dailyScores[dateKey];
    result.push({
      dateKey,
      actualMin: typeof raw === 'number' && !Number.isNaN(raw) ? raw : null,
      targetMin: calcTargetMinForDate(dateKey, data.settings),
    });
  }
  return result;
}
