import { useEffect, useState } from 'react';
import { AppData } from '../types';
import { calcDailyBonusMin, calcTargetMinForDate } from '../lib/calculations';
import { addDaysToDateKey, formatHoursDecimal, formatShortDate } from '../lib/date';

interface DailyScoreViewProps {
  data: AppData;
  todayKey: string;
  initialDateKey: string;
  onSave: (dateKey: string, actualMin: number) => void;
  onDelete: (dateKey: string) => void;
  onCancel: () => void;
}

const QUICK_HOURS = [4, 5, 6, 7, 8] as const;

export function DailyScoreView({
  data,
  todayKey,
  initialDateKey,
  onSave,
  onDelete,
  onCancel,
}: DailyScoreViewProps) {
  const yesterdayKey = addDaysToDateKey(todayKey, -1);
  const [dateKey, setDateKey] = useState<string>(initialDateKey);

  const getInitialMinutes = (key: string) => {
    const existing = data.dailyScores[key];
    if (typeof existing === 'number') return existing;
    return data.settings.baselineMin;
  };

  const [totalMin, setTotalMin] = useState<number>(() => getInitialMinutes(initialDateKey));

  useEffect(() => {
    setTotalMin(getInitialMinutes(dateKey));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dateKey]);

  const hours = Math.floor(totalMin / 60);
  const mins = totalMin % 60;
  const clampedMin = Math.max(0, Math.min(24 * 60, totalMin));
  const previewBonus = calcDailyBonusMin(clampedMin, data.settings.baselineMin);
  const targetMin = calcTargetMinForDate(dateKey, data.settings);
  const isAlreadySaved = typeof data.dailyScores[dateKey] === 'number';

  const adjustMin = (delta: number) => {
    setTotalMin((prev) => Math.max(0, Math.min(24 * 60, prev + delta)));
  };

  const setHoursAndMins = (nextH: number, nextM: number) => {
    const safeH = Math.max(0, Math.min(24, Math.floor(nextH || 0)));
    const safeM = Math.max(0, Math.min(59, Math.floor(nextM || 0)));
    setTotalMin(Math.min(24 * 60, safeH * 60 + safeM));
  };

  return (
    <div className="focus-view">
      <div>
        <div className="page-header">
          <h1 className="page-title">スクリーンタイム入力</h1>
          <button type="button" className="btn-ghost" onClick={onCancel}>
            戻る
          </button>
        </div>

        {/* 日付選択（今日 / 昨日 / 過去日修正） */}
        <div className="card">
          <p className="section-label">対象の日</p>
          <div className="chip-grid-2" style={{ marginBottom: 10 }}>
            <button
              type="button"
              className={`btn-chip ${dateKey === todayKey ? 'btn-chip--selected' : ''}`}
              onClick={() => setDateKey(todayKey)}
            >
              今日（{formatShortDate(todayKey)}）
            </button>
            <button
              type="button"
              className={`btn-chip ${dateKey === yesterdayKey ? 'btn-chip--selected' : ''}`}
              onClick={() => setDateKey(yesterdayKey)}
            >
              昨日（{formatShortDate(yesterdayKey)}）
            </button>
          </div>
          <div className="field">
            <label className="field__label" htmlFor="daily-score-date">
              別の過去日を選ぶ
            </label>
            <input
              id="daily-score-date"
              type="date"
              max={todayKey}
              className="input tabular"
              value={dateKey}
              onChange={(e) => {
                if (e.target.value) setDateKey(e.target.value);
              }}
            />
          </div>
        </div>

        {/* 10秒で入れられる時間・分ステッパー＋プリセット */}
        <div className="card">
          <p className="section-label">
            合計スクリーンタイム（目標 {formatHoursDecimal(targetMin)}）
          </p>

          <div className="stepper-row" style={{ marginBottom: 12 }}>
            <button
              type="button"
              className="stepper-btn"
              aria-label="15分減らす"
              onClick={() => adjustMin(-15)}
            >
              -15
            </button>
            <div className="stepper-display tabular">
              {hours}時間{String(mins).padStart(2, '0')}分
            </div>
            <button
              type="button"
              className="stepper-btn"
              aria-label="15分増やす"
              onClick={() => adjustMin(15)}
            >
              +15
            </button>
          </div>

          <div className="row-2" style={{ marginBottom: 10 }}>
            <div className="field">
              <label className="field__label" htmlFor="screen-hours">
                時間
              </label>
              <input
                id="screen-hours"
                type="number"
                inputMode="numeric"
                min={0}
                max={24}
                className="input tabular"
                value={hours}
                onChange={(e) => setHoursAndMins(Number(e.target.value), mins)}
              />
            </div>
            <div className="field" style={{ marginTop: 0 }}>
              <label className="field__label" htmlFor="screen-mins">
                分
              </label>
              <input
                id="screen-mins"
                type="number"
                inputMode="numeric"
                min={0}
                max={59}
                className="input tabular"
                value={mins}
                onChange={(e) => setHoursAndMins(hours, Number(e.target.value))}
              />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: 6 }}>
            {QUICK_HOURS.map((h) => (
              <button
                key={h}
                type="button"
                className={`btn-chip tabular ${totalMin === h * 60 ? 'btn-chip--selected' : ''}`}
                style={{ padding: '6px 4px', fontSize: 13 }}
                onClick={() => setTotalMin(h * 60)}
              >
                {h}h
              </button>
            ))}
          </div>

          <div className="status-note tabular" style={{ marginTop: 12 }}>
            基準 {formatHoursDecimal(data.settings.baselineMin)} との差から
            <strong style={{ color: 'var(--accent)', marginLeft: 6 }}>
              ボーナス +{previewBonus}分
            </strong>
            （上限60分）
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button
          type="button"
          className="btn-primary"
          onClick={() => onSave(dateKey, clampedMin)}
        >
          {isAlreadySaved ? '上書き保存する' : '記録する'}
        </button>

        {isAlreadySaved && (
          <button
            type="button"
            className="btn-ghost"
            onClick={() => onDelete(dateKey)}
          >
            この日の記録を取り消す
          </button>
        )}
      </div>
    </div>
  );
}
