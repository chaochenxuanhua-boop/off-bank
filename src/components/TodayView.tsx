import { AppData, FOCUS_CATEGORY_LABEL, FocusSession, PlaySlot } from '../types';
import {
  calcDayBonusForKey,
  calcDayFocusMin,
  calcDaySessionMin,
  calcPlaySlotStats,
  calcStreak,
  calcTargetMinForDate,
  calcTotalFocusMin,
} from '../lib/calculations';
import {
  addDaysToDateKey,
  formatHoursDecimal,
  formatMinutesAsHoursAndMin,
  formatShortDate,
  formatTimeJP,
} from '../lib/date';

interface TodayViewProps {
  data: AppData;
  todayKey: string;
  nowMs: number;
  runningSession: FocusSession | null;
  runningPlaySlot: PlaySlot | null;
  onOpenFocusSetup: () => void;
  onOpenRunningSession: () => void;
  onStopRunningSession: () => void;
  onOpenPlaySlotSetup: () => void;
  onOpenRunningPlaySlot: () => void;
  onStopRunningPlaySlot: () => void;
  onOpenDailyScore: (targetDateKey: string) => void;
}

const DIAL_RING_FULL_MIN = 120; // 2時間で1周する静かな目安

export function TodayView({
  data,
  todayKey,
  nowMs,
  runningSession,
  runningPlaySlot,
  onOpenFocusSetup,
  onOpenRunningSession,
  onStopRunningSession,
  onOpenPlaySlotSetup,
  onOpenRunningPlaySlot,
  onStopRunningPlaySlot,
  onOpenDailyScore,
}: TodayViewProps) {
  const yesterdayKey = addDaysToDateKey(todayKey, -1);
  const todayFocusMin = calcDayFocusMin(todayKey, data);
  const todaySessionMin = calcDaySessionMin(todayKey, data.sessions);
  const todayBonusMin = calcDayBonusForKey(todayKey, data);
  const totalFocusMin = calcTotalFocusMin(data);
  const streak = calcStreak(data.sessions, todayKey);
  const thisWeekTargetMin = calcTargetMinForDate(todayKey, data.settings);

  const yesterdayActualMin = data.dailyScores[yesterdayKey];
  const hasTodayScore = typeof data.dailyScores[todayKey] === 'number';
  const hasYesterdayScore = typeof yesterdayActualMin === 'number';

  const activePlayStats = runningPlaySlot ? calcPlaySlotStats(runningPlaySlot, nowMs) : null;

  // 直近7日間の「置けた日（セッション1分以上）」インジケーター
  const recent7Days = Array.from({ length: 7 }, (_, idx) => {
    const key = addDaysToDateKey(todayKey, idx - 6);
    return {
      key,
      active: calcDaySessionMin(key, data.sessions) >= 1,
      isToday: key === todayKey,
    };
  });

  // バンクダイヤルのリング計算
  const radius = 84;
  const circumference = 2 * Math.PI * radius;
  const progress = Math.min(1, Math.max(0, todayFocusMin / DIAL_RING_FULL_MIN));
  const dashOffset = circumference * (1 - progress);

  const lastCatLabel = FOCUS_CATEGORY_LABEL[data.settings.lastSessionCategory];

  return (
    <div className="today-layout">
      <div className="today-top-group">
        <header className="today-header">
          <div className="brand-mark">
            <span className="brand-mark__dot" aria-hidden="true" />
            <span className="brand-mark__name">OFF BANK</span>
          </div>
          <span className="today-date-pill tabular">{formatShortDate(todayKey)}</span>
        </header>

        {/* 実行中のセッション・遊ぶ枠がある場合は最上部に表示 */}
        {runningSession && (
          <div className="active-banner">
            <button
              type="button"
              className="active-banner__info"
              onClick={onOpenRunningSession}
            >
              <div className="active-banner__tag">
                フォーカス中・{FOCUS_CATEGORY_LABEL[runningSession.category]}
              </div>
              <div className="active-banner__text tabular">
                {formatTimeJP(runningSession.startedAt + runningSession.plannedMin * 60_000)} まで置いておく
              </div>
            </button>
            <button type="button" className="btn-ghost" onClick={onStopRunningSession}>
              終了
            </button>
          </div>
        )}

        {runningPlaySlot && activePlayStats && (
          <div className="active-banner">
            <button
              type="button"
              className="active-banner__info"
              onClick={onOpenRunningPlaySlot}
            >
              <div className="active-banner__tag">
                遊ぶ枠・宣言 {activePlayStats.declaredMin}分
              </div>
              <div className="active-banner__text tabular">
                {activePlayStats.isOverrun
                  ? `いま超過 ${activePlayStats.overrunMin}分`
                  : `${formatTimeJP(activePlayStats.plannedEndAt)} まで`}
              </div>
            </button>
            <button type="button" className="btn-ghost" onClick={onStopRunningPlaySlot}>
              終了
            </button>
          </div>
        )}

        {/* 1. 今日の集中分（バンク・ダイヤル） */}
        <section className="vault-dial-card" aria-label="今日の集中分">
          <div className="vault-dial">
            <svg className="vault-dial__svg" viewBox="0 0 200 200" aria-hidden="true">
              {/* 静かな目盛りリング */}
              <circle
                cx="100"
                cy="100"
                r={radius + 9}
                fill="none"
                stroke="rgba(255,255,255,0.06)"
                strokeWidth="1.5"
                strokeDasharray="1.5 9.2"
              />
              {/* ベースリング */}
              <circle
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke="rgba(255,255,255,0.07)"
                strokeWidth="7"
              />
              {/* 蓄積アーク */}
              {todayFocusMin > 0 && (
                <circle
                  cx="100"
                  cy="100"
                  r={radius}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                />
              )}
            </svg>

            <div className="vault-dial__center">
              <span className="vault-dial__label">今日の集中分</span>
              <div className="vault-dial__value tabular">
                {todayFocusMin}
                <span className="vault-dial__unit">分</span>
              </div>
              <span className="vault-dial__sub tabular">
                {todaySessionMin > 0 || todayBonusMin > 0
                  ? `集中 ${todaySessionMin} ＋ ボーナス ${todayBonusMin}`
                  : '置くほど静かに貯まる'}
              </span>
            </div>
          </div>

          {/* 累計残高 ＋ 直近7日間の置けた日ドット */}
          <div className="week-dots">
            <span className="week-dots__meta tabular">
              累計 <strong>{formatMinutesAsHoursAndMin(totalFocusMin)}</strong>
            </span>
            <div className="week-dots__row" aria-label="直近7日間の置けた日">
              {recent7Days.map((d) => (
                <span
                  key={d.key}
                  title={d.key}
                  className={`week-dot ${d.active ? 'week-dot--active' : ''} ${d.isToday ? 'week-dot--today' : ''}`}
                />
              ))}
            </div>
          </div>
        </section>

        {/* 2. ストリーク / 3. 今週の目標と昨日の実績 */}
        <section className="today-metrics">
          <div className="metric-box">
            <div className="metric-box__label">置けた日</div>
            <div className={`metric-box__value tabular ${streak > 0 ? 'metric-box__value--accent' : ''}`}>
              {streak}日連続
            </div>
            <div className="metric-box__sub">1分以上置けたら継続</div>
          </div>

          <div className="metric-box">
            <div className="metric-box__label">今週の目標 ／ 昨日</div>
            <div className="metric-box__value tabular" style={{ fontSize: 19 }}>
              {formatHoursDecimal(thisWeekTargetMin)}
              <span style={{ color: 'var(--text-subtle)', margin: '0 4px', fontWeight: 400 }}>／</span>
              {hasYesterdayScore ? formatHoursDecimal(yesterdayActualMin) : '未入力'}
            </div>
            <div className="metric-box__sub tabular">
              基準 {formatHoursDecimal(data.settings.baselineMin)}
            </div>
          </div>
        </section>
      </div>

      {/* 4. フォーカス開始ボタン（画面内で最大・最優先） / 5. 遊ぶ枠 / 6. 夜の入力導線 */}
      <div className="today-actions">
        <button
          type="button"
          className="btn-primary"
          onClick={runningSession ? onOpenRunningSession : onOpenFocusSetup}
        >
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 7v5l3 2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          <span>{runningSession ? 'フォーカス画面を開く' : 'フォーカスを始める'}</span>
          {!runningSession && (
            <span
              className="tabular"
              style={{
                fontSize: 12,
                fontWeight: 600,
                opacity: 0.72,
                marginLeft: 2,
              }}
            >
              {lastCatLabel} {data.settings.lastSessionPlannedMin}分
            </span>
          )}
        </button>

        <div className="today-secondary-row">
          <button
            type="button"
            className="btn-secondary"
            onClick={runningPlaySlot ? onOpenRunningPlaySlot : onOpenPlaySlotSetup}
          >
            {runningPlaySlot ? '遊ぶ枠の画面を開く' : '遊ぶ枠を宣言する'}
          </button>

          {!hasYesterdayScore && (
            <button
              type="button"
              className="link-row"
              onClick={() => onOpenDailyScore(yesterdayKey)}
            >
              <span>昨日（{formatShortDate(yesterdayKey)}）のスクリーンタイム</span>
              <span className="link-row__badge">入力 ›</span>
            </button>
          )}

          {!hasTodayScore ? (
            <button
              type="button"
              className="link-row"
              onClick={() => onOpenDailyScore(todayKey)}
            >
              <span>今日の夜のスクリーンタイム</span>
              <span className="link-row__badge">入力 ›</span>
            </button>
          ) : (
            <button
              type="button"
              className="link-row"
              onClick={() => onOpenDailyScore(todayKey)}
            >
              <span className="tabular">
                今日の実績 {formatHoursDecimal(data.dailyScores[todayKey])}（修正・過去日）
              </span>
              <span className="link-row__badge">開く ›</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
