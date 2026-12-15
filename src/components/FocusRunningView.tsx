import { FOCUS_CATEGORY_LABEL, FocusSession } from '../types';
import { formatTimeJP } from '../lib/date';

interface FocusRunningViewProps {
  session: FocusSession;
  nowMs: number;
  onStopEarly: () => void;
  onBackToToday: () => void;
}

export function FocusRunningView({
  session,
  nowMs,
  onStopEarly,
  onBackToToday,
}: FocusRunningViewProps) {
  const totalMs = Math.max(60_000, session.plannedMin * 60_000);
  const plannedEndMs = session.startedAt + totalMs;
  const elapsedMs = Math.max(0, nowMs - session.startedAt);
  const remainingMs = Math.max(0, plannedEndMs - nowMs);
  const remainingMin = Math.ceil(remainingMs / 60_000);
  const elapsedMin = Math.floor(elapsedMs / 60_000);

  const progress = Math.min(1, Math.max(0, elapsedMs / totalMs));
  const radius = 104;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  return (
    <div className="focus-view">
      <div className="page-header">
        <span className="page-subtitle">
          {FOCUS_CATEGORY_LABEL[session.category]}・{session.plannedMin}分
        </span>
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
              r={radius + 11}
              fill="none"
              stroke="rgba(255,255,255,0.06)"
              strokeWidth="1.5"
              strokeDasharray="1.5 11.4"
            />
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
              stroke="var(--accent)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>

          <div className="timer-dial__inner">
            <span className="timer-dial__eyebrow">OFF BANK</span>
            <div className="timer-dial__time tabular">{formatTimeJP(plannedEndMs)}</div>
            <div className="timer-dial__sublabel">まで置いておく</div>
          </div>
        </div>

        <p className="focus-caption tabular">
          残り 約{remainingMin}分（経過 {elapsedMin}分）
        </p>
        <p className="focus-note">このまま閉じて、スマホを伏せて大丈夫です。</p>
      </div>

      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <button type="button" className="btn-ghost" onClick={onStopEarly}>
          途中で終了
        </button>
      </div>
    </div>
  );
}
