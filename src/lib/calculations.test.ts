import { describe, expect, it } from 'vitest';
import {
  calcCategoryTotals,
  calcConversions,
  calcDailyBonusMin,
  calcDayFocusMin,
  calcMilestones,
  calcPlaySlotStats,
  calcSessionEarnedMin,
  calcStreak,
  calcTargetMinForDate,
  calcTotalFocusMin,
  finishSessionAt,
  reconcileRunningSessions,
} from './calculations';
import { createDefaultAppData, createDefaultSettings, validateAppData } from './storage';
import { FocusSession, PlaySlot } from '../types';

function localMs(year: number, month: number, day: number, hour = 10, minute = 0): number {
  return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
}

describe('フォーカスセッションの獲得分計算（頭打ち・部分点・自動完了）', () => {
  it('予定時間ちょうどで完了した場合、予定分数がそのまま獲得分になる', () => {
    const start = localMs(2026, 5, 1, 10, 0);
    const session: FocusSession = {
      id: 's1',
      category: 'research',
      plannedMin: 50,
      startedAt: start,
      endedAt: start + 50 * 60_000,
      status: 'completed',
    };
    expect(calcSessionEarnedMin(session)).toBe(50);
  });

  it('予定超過で戻った場合も、獲得分は予定分数で頭打ちになる', () => {
    const start = localMs(2026, 5, 1, 10, 0);
    const session: FocusSession = {
      id: 's2',
      category: 'research',
      plannedMin: 50,
      startedAt: start,
      endedAt: start + 180 * 60_000,
      status: 'completed',
    };
    expect(calcSessionEarnedMin(session)).toBe(50);
  });

  it('途中終了した場合、実際に置けた分数（切り捨て）が部分点になる', () => {
    const start = localMs(2026, 5, 1, 10, 0);
    const running: FocusSession = {
      id: 's3',
      category: 'dtm',
      plannedMin: 50,
      startedAt: start,
      endedAt: null,
      status: 'running',
    };
    const finished = finishSessionAt(running, start + 23 * 60_000 + 45_000);
    expect(finished.status).toBe('partial');
    expect(calcSessionEarnedMin(finished)).toBe(23);
  });

  it('画面ロックやアプリ終了後に予定時刻を過ぎて戻った場合、timestampベースで自動完了する', () => {
    const start = localMs(2026, 5, 1, 10, 0);
    const running: FocusSession = {
      id: 's4',
      category: 'work',
      plannedMin: 25,
      startedAt: start,
      endedAt: null,
      status: 'running',
    };
    const nowAfter2Hours = start + 120 * 60_000;
    const { sessions, autoCompleted } = reconcileRunningSessions([running], nowAfter2Hours);
    expect(autoCompleted).not.toBeNull();
    expect(sessions[0].status).toBe('completed');
    expect(sessions[0].endedAt).toBe(start + 25 * 60_000);
    expect(calcSessionEarnedMin(sessions[0])).toBe(25);
  });

  it('深夜0時をまたぐセッションは開始日（ローカル時間）に計上される', () => {
    const data = createDefaultAppData(new Date(2026, 4, 1));
    const start = localMs(2026, 5, 1, 23, 40);
    data.sessions.push({
      id: 's-midnight',
      category: 'research',
      plannedMin: 50,
      startedAt: start,
      endedAt: start + 50 * 60_000, // 5/2 00:30
      status: 'completed',
    });
    expect(calcDayFocusMin('2026-05-01', data)).toBe(50);
    expect(calcDayFocusMin('2026-05-02', data)).toBe(0);
  });
});

describe('1日スコアのボーナス計算と二重計上防止', () => {
  it('baseline 7.5h(450分)・実績 6.5h(390分) → +30分', () => {
    expect(calcDailyBonusMin(390, 450)).toBe(30);
  });

  it('実績 8h(480分) のように baseline を上回る日は 0分（マイナスにならない）', () => {
    expect(calcDailyBonusMin(480, 450)).toBe(0);
  });

  it('実績 3h(180分) のように大きく減らせた日も上限 60分 で頭打ち', () => {
    expect(calcDailyBonusMin(180, 450)).toBe(60);
  });

  it('過去日の修正を上書きしても導出計算のため二重計上されない', () => {
    const data = createDefaultAppData(new Date(2026, 4, 4));
    data.dailyScores['2026-05-02'] = 390; // +30分
    expect(calcTotalFocusMin(data)).toBe(30);
    // 同じ過去日を 360分（+45分）へ上書き修正
    data.dailyScores['2026-05-02'] = 360;
    expect(calcTotalFocusMin(data)).toBe(45);
    expect(calcDayFocusMin('2026-05-02', data)).toBe(45);
  });
});

describe('階段方式の目標値計算', () => {
  it('第1週 7.0h → 第2週 6.5h → 第3週 6.0h → 第4週 5.5h → フロア 4.5h で下止まり', () => {
    const settings = createDefaultSettings(new Date(2026, 4, 4)); // 2026-05-04 (Mon)
    expect(settings.ladderStartDate).toBe('2026-05-04');
    expect(calcTargetMinForDate('2026-05-04', settings)).toBe(420); // 7.0h (Week 1)
    expect(calcTargetMinForDate('2026-05-10', settings)).toBe(420); // 7.0h (Week 1 Sun)
    expect(calcTargetMinForDate('2026-05-11', settings)).toBe(390); // 6.5h (Week 2)
    expect(calcTargetMinForDate('2026-05-18', settings)).toBe(360); // 6.0h (Week 3)
    expect(calcTargetMinForDate('2026-05-25', settings)).toBe(330); // 5.5h (Week 4)
    expect(calcTargetMinForDate('2026-06-08', settings)).toBe(270); // 4.5h (Week 6 = floor)
    expect(calcTargetMinForDate('2026-07-06', settings)).toBe(270); // 4.5h (floor以下にならない)
  });
});

describe('ストリーク計算', () => {
  it('今日未実施でも昨日までの連続日数を維持し、スクリーンタイム超過日でも途切れない', () => {
    const sessions: FocusSession[] = [
      {
        id: 'a',
        category: 'research',
        plannedMin: 50,
        startedAt: localMs(2026, 5, 1, 10, 0),
        endedAt: localMs(2026, 5, 1, 10, 50),
        status: 'completed',
      },
      {
        id: 'b',
        category: 'work',
        plannedMin: 50,
        startedAt: localMs(2026, 5, 2, 15, 0),
        endedAt: localMs(2026, 5, 2, 15, 12), // 部分点12分でも置けた日
        status: 'partial',
      },
      {
        id: 'c',
        category: 'dtm',
        plannedMin: 25,
        startedAt: localMs(2026, 5, 3, 20, 0),
        endedAt: localMs(2026, 5, 3, 20, 25),
        status: 'completed',
      },
    ];
    // 5/4 にまだ未実施でも 5/1〜5/3 の 3日連続を維持
    expect(calcStreak(sessions, '2026-05-04')).toBe(3);
    // 5/5 になると昨日(5/4)が空なので 0日
    expect(calcStreak(sessions, '2026-05-05')).toBe(0);
  });

  it('0分の途中終了は置けた日に含めない', () => {
    const sessions: FocusSession[] = [
      {
        id: 'z',
        category: 'other',
        plannedMin: 25,
        startedAt: localMs(2026, 5, 4, 10, 0),
        endedAt: localMs(2026, 5, 4, 10, 0) + 30_000, // 30秒 -> 0分
        status: 'partial',
      },
    ];
    expect(calcStreak(sessions, '2026-05-04')).toBe(0);
  });
});

describe('換算・カテゴリ別累計・マイルストーン・遊ぶ枠', () => {
  it('累計集中分の換算は小数切り捨てで算出される', () => {
    expect(calcConversions(145)).toEqual({
      dtmSessions: 4, // 145 / 30 = 4.83 -> 4
      researchPomodoros: 2, // 145 / 50 = 2.9 -> 2
      deepBlocks: 1, // 145 / 90 = 1.61 -> 1
    });
  });

  it('カテゴリ別累計とマイルストーンが正しく計算される', () => {
    const sessions: FocusSession[] = [
      {
        id: '1',
        category: 'research',
        plannedMin: 90,
        startedAt: localMs(2026, 5, 1, 9, 0),
        endedAt: localMs(2026, 5, 1, 10, 30),
        status: 'completed',
      },
      {
        id: '2',
        category: 'dtm',
        plannedMin: 50,
        startedAt: localMs(2026, 5, 1, 13, 0),
        endedAt: localMs(2026, 5, 1, 13, 30),
        status: 'partial',
      },
    ];
    expect(calcCategoryTotals(sessions)).toEqual({
      research: 90,
      work: 0,
      dtm: 30,
      other: 0,
    });
    const milestones = calcMilestones(320); // 5h 20m
    expect(milestones.find((m) => m.hours === 1)?.reached).toBe(true);
    expect(milestones.find((m) => m.hours === 5)?.reached).toBe(true);
    expect(milestones.find((m) => m.hours === 10)?.reached).toBe(false);
  });

  it('遊ぶ枠は超過を正しく算出し、集中分は増減しない', () => {
    const data = createDefaultAppData(new Date(2026, 4, 4));
    const start = localMs(2026, 5, 4, 21, 0);
    const slot: PlaySlot = {
      id: 'p1',
      declaredMin: 60,
      startedAt: start,
      endedAt: start + 75 * 60_000,
    };
    data.playSlots.push(slot);

    const stats = calcPlaySlotStats(slot);
    expect(stats.declaredMin).toBe(60);
    expect(stats.actualMin).toBe(75);
    expect(stats.overrunMin).toBe(15);
    expect(stats.isOverrun).toBe(true);
    // 集中分には影響しない
    expect(calcTotalFocusMin(data)).toBe(0);
  });

  it('スキーマ検証が正常データを受け入れ、不正データを弾く', () => {
    const valid = createDefaultAppData(new Date(2026, 4, 4));
    expect(validateAppData(valid).ok).toBe(true);
    expect(validateAppData({ schemaVersion: 999 }).ok).toBe(false);
    expect(validateAppData('not-an-object').ok).toBe(false);
  });
});
