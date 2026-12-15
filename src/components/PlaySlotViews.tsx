import { useState } from 'react';
import { PLAY_SLOT_PRESET_MINUTES, PlaySlot } from '../types';
import { calcPlaySlotStats } from '../lib/calculations';
import { formatTimeJP } from '../lib/date';

interface PlaySlotSetupViewProps {
  initialDeclaredMin: number;
  onStart: (declaredMin: number) => void;
  onCancel: () => void;
}

export function PlaySlotSetupView({
  initialDeclaredMin,
  onStart,
  onCancel,
}: PlaySlotSetupViewProps) {
  const [declaredMin, setDeclaredMin] = useState<number>(initialDeclaredMin);
  const previewEnd = formatTimeJP(Date.now() + declaredMin * 60_000);

  return (
    <div className="focus-view">
      <div>
        <div className="page-header">
          <h1 className="page-title">遊ぶ枠を宣言</h1>
          <button type="button" className="btn-ghost" onClick={onCancel}>
            戻る
          </button>
        </div>

        <div className="card">
          <p className="section-label">遊ぶ時間（分）</p>
          <div className="chip-grid-3">
            {PLAY_SLOT_PRESET_MINUTES.map((min) => (
              <button
                key={min}
                type="button"
                className={`btn-chip tabular ${declaredMin === min ? 'btn-chip--selected' : ''}`}
                onClick={() => setDeclaredMin(min)}
              >
                {min}分
              </button>
            ))}
          </div>

          <p className="focus-note" style={{ marginTop: 14 }}>
            宣言した枠内は正規の休憩です。集中分は増減しません。
          </p>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p className="focus-note tabular" style={{ textAlign: 'center' }}>
          今から始めると {previewEnd} まで
        </p>
        <button
          type="button"
          className="btn-primary"
          onClick={() => onStart(declaredMin)}
        >
          {declaredMin}分の遊ぶ枠を開始
        </button>
      </div>
    </div>
  );
}

interface PlaySlotRunningViewProps {
  slot: PlaySlot;
  nowMs: number;
  onFinish: () => void;
  onBackToToday: () => void;
}

export function PlaySlotRunningView({
  slot,
  nowMs,
  onFinish,
  onBackToToday,
}: PlaySlotRunningViewProps) {
  const stats = calcPlaySlotStats(slot, nowMs);
  const totalMs = Math.max(60_000, slot.declaredMin * 60_000);
  const elapsedMs = Math.max(0, nowMs - slot.startedAt);
  const remainingMin = Math.max(0, Math.ceil((stats.plannedEndAt - nowMs) / 60_000));

  const progress = Math.min(1, Math.max(0, elapsedMs / totalMs));
  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <div className="focus-view">
      <div className="page-header">
        <span className="page-subtitle">遊ぶ枠・宣言 {stats.declaredMin}分</span>
        <button type="button" className="btn-ghost" onClick={onBackToToday}>
          今日へ
        </button>
      </div>

      <div className="focus-center">
        <div className="timer-dial">
          <svg className="timer-dial__svg" viewBox="0 0 240 240" aria-hidden="true">
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke="rgba(255,255,255,0.07)"
              strokeWidth="7"
            />
            <circle
              cx="120"
              cy="120"
              r={radius}
              fill="none"
              stroke={stats.isOverrun ? '#8492a3' : 'rgba(240, 244, 248, 0.55)'}
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>

          <div className="timer-dial__inner">
            <span className="timer-dial__eyebrow" style={{ color: 'var(--text-muted)' }}>
              PLAY SLOT
            </span>
            {stats.isOverrun ? (
              <>
                <div className="timer-dial__time tabular" style={{ fontSize: 30 }}>
                  超過 {stats.overrunMin}分
                </div>
                <div className="timer-dial__sublabel tabular">
                  宣言{stats.declaredMin}分で開始
                </div>
              </>
            ) : (
              <>
                <div className="timer-dial__time tabular">
                  {formatTimeJP(stats.plannedEndAt)}
                </div>
                <div className="timer-dial__sublabel">まで遊ぶ枠</div>
              </>
            )}
          </div>
        </div>

        <p className="focus-caption tabular">
          {stats.isOverrun
            ? `宣言${stats.declaredMin}分で開始。いま超過${stats.overrunMin}分（経過 ${stats.actualMin}分）`
            : `残り 約${remainingMin}分・正規の休憩時間です`}
        </p>
        <p className="focus-note">集中分の増減はありません。</p>
      </div>

      <div>
        <button type="button" className="btn-primary" onClick={onFinish}>
          遊び終わった
        </button>
      </div>
    </div>
  );
}

interface PlaySlotCompleteViewProps {
  slot: PlaySlot;
  onClose: () => void;
}

export function PlaySlotCompleteView({ slot, onClose }: PlaySlotCompleteViewProps) {
  const stats = calcPlaySlotStats(slot);

  return (
    <div className="focus-view">
      <div className="page-header">
        <span className="page-subtitle">遊ぶ枠の記録</span>
      </div>

      <div className="focus-center">
        <div className="deposit-card" style={{ borderColor: 'var(--border-strong)' }}>
          <span
            className="deposit-card__tag"
            style={{ background: 'rgba(255,255,255,0.06)', color: 'var(--text-secondary)' }}
          >
            休憩ログ
          </span>
          <div
            className="tabular"
            style={{ fontSize: 21, fontWeight: 700, color: 'var(--text)', lineHeight: 1.5 }}
          >
            {stats.overrunMin > 0
              ? `宣言${stats.declaredMin}分／実際${stats.actualMin}分／超過${stats.overrunMin}分`
              : `宣言${stats.declaredMin}分／実際${stats.actualMin}分`}
          </div>
          <p className="focus-note">記録しました。もう閉じてOKです。</p>
        </div>
      </div>

      <div>
        <button type="button" className="btn-primary" onClick={onClose}>
          閉じる
        </button>
      </div>
    </div>
  );
}
