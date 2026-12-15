import { useEffect, useState } from 'react';
import {
  AppData,
  FOCUS_CATEGORIES,
  FOCUS_CATEGORY_LABEL,
  FocusCategory,
  FocusSession,
  WeeklyBreakdown,
} from '../types';
import {
  calcCategoryTotals,
  calcConversions,
  calcDailyGraphSeries,
  calcMilestones,
  calcPlaySlotStats,
  calcSessionEarnedMin,
  calcTotalFocusMin,
} from '../lib/calculations';
import {
  formatHoursDecimal,
  formatMinutesAsHourFloat,
  formatMinutesAsHoursAndMin,
  formatShortDate,
  formatTimeShort,
  getMondayDateKey,
  toLocalDateKey,
} from '../lib/date';
import { ScreenTimeChart } from './ScreenTimeChart';

interface RecordsViewProps {
  data: AppData;
  todayKey: string;
  onSaveWeeklyBreakdown: (weekMondayKey: string, breakdown: WeeklyBreakdown) => void;
  onUpdateSession: (session: FocusSession) => void;
  onDeleteSession: (sessionId: string) => void;
  onDeletePlaySlot: (slotId: string) => void;
  onOpenDailyScore: (dateKey: string) => void;
}

export function RecordsView({
  data,
  todayKey,
  onSaveWeeklyBreakdown,
  onUpdateSession,
  onDeleteSession,
  onDeletePlaySlot,
  onOpenDailyScore,
}: RecordsViewProps) {
  const totalFocusMin = calcTotalFocusMin(data);
  const categoryTotals = calcCategoryTotals(data.sessions);
  const conversions = calcConversions(totalFocusMin);
  const milestones = calcMilestones(totalFocusMin);
  const graphPoints = calcDailyGraphSeries(data, todayKey, 14);

  const nextMilestone = milestones.find((m) => !m.reached) ?? null;
  const prevMilestoneMin = (() => {
    let prev = 0;
    for (const m of milestones) {
      if (m.reached) prev = m.minutes;
    }
    return prev;
  })();
  const milestoneRatio = nextMilestone
    ? Math.min(
        100,
        Math.max(
          0,
          ((totalFocusMin - prevMilestoneMin) / Math.max(1, nextMilestone.minutes - prevMilestoneMin)) *
            100,
        ),
      )
    : 100;

  const maxCategoryMin = Math.max(
    1,
    ...FOCUS_CATEGORIES.map((c) => categoryTotals[c.id]),
  );

  const currentMondayKey = getMondayDateKey(todayKey);
  const [selectedWeekKey, setSelectedWeekKey] = useState<string>(currentMondayKey);
  const existingBreakdown = data.weeklyBreakdowns[selectedWeekKey];

  const [gameHours, setGameHours] = useState<string>('');
  const [socialHours, setSocialHours] = useState<string>('');
  const [entHours, setEntHours] = useState<string>('');
  const [breakdownSavedNotice, setBreakdownSavedNotice] = useState<string>('');

  useEffect(() => {
    const b = data.weeklyBreakdowns[selectedWeekKey];
    setGameHours(b ? String(Math.round((b.gameMin / 60) * 10) / 10) : '');
    setSocialHours(b ? String(Math.round((b.socialMin / 60) * 10) / 10) : '');
    setEntHours(b ? String(Math.round((b.entertainmentMin / 60) * 10) / 10) : '');
    setBreakdownSavedNotice('');
  }, [selectedWeekKey, data.weeklyBreakdowns]);

  const [editingSession, setEditingSession] = useState<FocusSession | null>(null);
  const [editCategory, setEditCategory] = useState<FocusCategory>('research');
  const [editPlannedMin, setEditPlannedMin] = useState<string>('50');
  const [editEarnedMin, setEditEarnedMin] = useState<string>('50');

  const openEditSession = (session: FocusSession) => {
    setEditingSession(session);
    setEditCategory(session.category);
    setEditPlannedMin(String(session.plannedMin));
    setEditEarnedMin(String(calcSessionEarnedMin(session)));
  };

  const handleConfirmEditSession = () => {
    if (!editingSession) return;
    const planned = Math.max(
      1,
      Math.min(360, Math.round(Number(editPlannedMin) || editingSession.plannedMin)),
    );
    const earned = Math.max(0, Math.min(planned, Math.round(Number(editEarnedMin) || 0)));
    const updated: FocusSession = {
      ...editingSession,
      category: editCategory,
      plannedMin: planned,
      endedAt: editingSession.startedAt + earned * 60_000,
      status: earned >= planned ? 'completed' : 'partial',
    };
    onUpdateSession(updated);
    setEditingSession(null);
  };

  const handleSaveBreakdown = () => {
    const toMin = (v: string) => {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) return 0;
      return Math.round(n * 60);
    };
    onSaveWeeklyBreakdown(selectedWeekKey, {
      gameMin: toMin(gameHours),
      socialMin: toMin(socialHours),
      entertainmentMin: toMin(entHours),
    });
    setBreakdownSavedNotice('週間内訳を保存しました');
  };

  const finishedSessions = data.sessions
    .filter((s) => s.status !== 'running')
    .sort((a, b) => b.startedAt - a.startedAt);

  const finishedPlaySlots = data.playSlots
    .filter((p) => p.endedAt !== null)
    .sort((a, b) => b.startedAt - a.startedAt);

  const weeklyBudgets = {
    game: data.settings.categoryBudgetsMin.game * 7,
    social: data.settings.categoryBudgetsMin.social * 7,
    entertainment: data.settings.categoryBudgetsMin.entertainment * 7,
  };

  return (
    <div className="records-stack">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <h1 className="page-title">記録</h1>
        <button
          type="button"
          className="btn-ghost"
          onClick={() => onOpenDailyScore(todayKey)}
        >
          日次入力
        </button>
      </div>

      {/* 累計集中分（バンク残高カード）とマイルストーン */}
      <section className="card card--vault">
        <p className="section-label">OFF BANK 累計集中分</p>
        <div className="vault-balance-value tabular">
          {formatMinutesAsHoursAndMin(totalFocusMin)}
          <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--text-muted)', marginLeft: 8 }}>
            （{totalFocusMin}分）
          </span>
        </div>

        <div className="vault-progress">
          <div className="vault-progress__head tabular">
            <span>
              {nextMilestone
                ? `次の節目 ${nextMilestone.hours}h まであと ${formatMinutesAsHoursAndMin(nextMilestone.minutes - totalFocusMin)}`
                : 'すべての節目を通過'}
            </span>
            <span>{Math.round(milestoneRatio)}%</span>
          </div>
          <div className="vault-progress__track">
            <div className="vault-progress__fill" style={{ width: `${milestoneRatio}%` }} />
          </div>
        </div>

        <div className="divider" />

        <div className="milestone-list tabular" aria-label="マイルストーン">
          {milestones.map((m) => (
            <span
              key={m.hours}
              className={`milestone-item ${m.reached ? 'milestone-item--reached' : ''}`}
            >
              {m.reached ? '✓ ' : ''}
              {m.hours}h
            </span>
          ))}
        </div>
      </section>

      {/* 換算タイル */}
      <section className="card">
        <p className="section-label">取り戻した時間の換算</p>
        <div className="conversion-grid tabular">
          <div className="conversion-tile">
            <div className="conversion-tile__num">
              {conversions.dtmSessions}
              <span className="conversion-tile__unit">回</span>
            </div>
            <div className="conversion-tile__label">DTM</div>
            <div className="conversion-tile__sub">30分単位</div>
          </div>
          <div className="conversion-tile">
            <div className="conversion-tile__num">
              {conversions.researchPomodoros}
              <span className="conversion-tile__unit">回</span>
            </div>
            <div className="conversion-tile__label">研究</div>
            <div className="conversion-tile__sub">50分単位</div>
          </div>
          <div className="conversion-tile">
            <div className="conversion-tile__num">
              {conversions.deepBlocks}
              <span className="conversion-tile__unit">回</span>
            </div>
            <div className="conversion-tile__label">深い集中</div>
            <div className="conversion-tile__sub">90分単位</div>
          </div>
        </div>
      </section>

      {/* 週グラフ */}
      <section className="card">
        <p className="section-label">スクリーンタイム推移（直近14日）</p>
        <ScreenTimeChart points={graphPoints} baselineMin={data.settings.baselineMin} />
      </section>

      {/* カテゴリ別累計 */}
      <section className="card">
        <p className="section-label">カテゴリ別に取り戻した時間</p>
        {FOCUS_CATEGORIES.map((c) => {
          const min = categoryTotals[c.id];
          const ratio = min > 0 ? Math.max(6, (min / maxCategoryMin) * 100) : 0;
          return (
            <div key={c.id} className="budget-item">
              <div className="budget-item__head tabular">
                <span style={{ color: 'var(--text-secondary)' }}>{c.label}</span>
                <span style={{ color: min > 0 ? 'var(--text)' : 'var(--text-subtle)', fontWeight: 600 }}>
                  {min > 0 ? `${formatMinutesAsHourFloat(min)}取り戻した` : '0分'}
                </span>
              </div>
              <div className="budget-bar">
                <div className="budget-bar__fill" style={{ width: `${ratio}%` }} />
              </div>
            </div>
          );
        })}
      </section>

      {/* 週1回のカテゴリ内訳入力と予算比較 */}
      <section className="card">
        <p className="section-label">週1回のカテゴリ内訳と予算比較</p>

        <div className="field" style={{ marginBottom: 12 }}>
          <label className="field__label" htmlFor="weekly-breakdown-week">
            対象週（月曜始まり）
          </label>
          <input
            id="weekly-breakdown-week"
            type="date"
            className="input tabular"
            value={selectedWeekKey}
            onChange={(e) => {
              if (e.target.value) setSelectedWeekKey(getMondayDateKey(e.target.value));
            }}
          />
        </div>

        <p className="field__label" style={{ margin: '0 0 8px', color: 'var(--text-secondary)' }}>
          今週の合計を入力（時間）
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
          <div className="field">
            <label className="field__label" htmlFor="wb-game">
              ゲーム (h)
            </label>
            <input
              id="wb-game"
              type="number"
              inputMode="decimal"
              step="0.5"
              min={0}
              placeholder="0"
              className="input tabular"
              value={gameHours}
              onChange={(e) => setGameHours(e.target.value)}
            />
          </div>
          <div className="field" style={{ marginTop: 0 }}>
            <label className="field__label" htmlFor="wb-social">
              ソーシャル (h)
            </label>
            <input
              id="wb-social"
              type="number"
              inputMode="decimal"
              step="0.5"
              min={0}
              placeholder="0"
              className="input tabular"
              value={socialHours}
              onChange={(e) => setSocialHours(e.target.value)}
            />
          </div>
          <div className="field" style={{ marginTop: 0 }}>
            <label className="field__label" htmlFor="wb-ent">
              エンタメ (h)
            </label>
            <input
              id="wb-ent"
              type="number"
              inputMode="decimal"
              step="0.5"
              min={0}
              placeholder="0"
              className="input tabular"
              value={entHours}
              onChange={(e) => setEntHours(e.target.value)}
            />
          </div>
        </div>

        <button
          type="button"
          className="btn-secondary"
          style={{ marginTop: 12 }}
          onClick={handleSaveBreakdown}
        >
          この週の内訳を保存
        </button>

        {breakdownSavedNotice && (
          <p className="focus-note" style={{ marginTop: 8 }}>
            {breakdownSavedNotice}
          </p>
        )}

        {existingBreakdown && (
          <div style={{ marginTop: 14 }}>
            {(
              [
                { label: 'ゲーム', actual: existingBreakdown.gameMin, budget: weeklyBudgets.game },
                { label: 'ソーシャル', actual: existingBreakdown.socialMin, budget: weeklyBudgets.social },
                {
                  label: 'エンタメ',
                  actual: existingBreakdown.entertainmentMin,
                  budget: weeklyBudgets.entertainment,
                },
              ] as const
            ).map((row) => {
              const ratio = row.budget > 0 ? Math.min(100, (row.actual / row.budget) * 100) : 100;
              const isOver = row.actual > row.budget;
              return (
                <div key={row.label} className="budget-item">
                  <div className="budget-item__head tabular">
                    <span>{row.label}</span>
                    <span style={{ color: 'var(--text-muted)' }}>
                      実績 {formatHoursDecimal(row.actual)} ／ 週予算 {formatHoursDecimal(row.budget)}
                    </span>
                  </div>
                  <div className="budget-bar">
                    <div
                      className={`budget-bar__fill ${isOver ? 'budget-bar__fill--over' : ''}`}
                      style={{ width: `${ratio}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 過去セッション一覧 */}
      <section className="card">
        <p className="section-label">フォーカスセッション履歴</p>
        {finishedSessions.length === 0 ? (
          <p className="focus-note">まだ記録がありません。</p>
        ) : (
          finishedSessions.slice(0, 30).map((s) => {
            const earned = calcSessionEarnedMin(s);
            const dateKey = toLocalDateKey(s.startedAt);
            return (
              <div key={s.id} className="list-item">
                <div className="list-item__main">
                  <div className="list-item__title tabular">
                    {FOCUS_CATEGORY_LABEL[s.category]}・+{earned}分
                    {s.status === 'partial' ? `（予定${s.plannedMin}分）` : ''}
                  </div>
                  <div className="list-item__sub tabular">
                    {formatShortDate(dateKey)} {formatTimeShort(s.startedAt)}
                  </div>
                </div>
                <div className="list-item__actions">
                  <button type="button" className="btn-ghost" onClick={() => openEditSession(s)}>
                    修正
                  </button>
                  <button type="button" className="btn-ghost" onClick={() => onDeleteSession(s.id)}>
                    削除
                  </button>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* 遊ぶ枠の履歴 */}
      <section className="card">
        <p className="section-label">遊ぶ枠の履歴</p>
        {finishedPlaySlots.length === 0 ? (
          <p className="focus-note">まだ記録がありません。</p>
        ) : (
          finishedPlaySlots.slice(0, 20).map((slot) => {
            const stats = calcPlaySlotStats(slot);
            const dateKey = toLocalDateKey(slot.startedAt);
            return (
              <div key={slot.id} className="list-item">
                <div className="list-item__main">
                  <div className="list-item__title tabular">
                    {stats.overrunMin > 0
                      ? `宣言${stats.declaredMin}分／実際${stats.actualMin}分／超過${stats.overrunMin}分`
                      : `宣言${stats.declaredMin}分／実際${stats.actualMin}分`}
                  </div>
                  <div className="list-item__sub tabular">
                    {formatShortDate(dateKey)} {formatTimeShort(slot.startedAt)}
                  </div>
                </div>
                <div className="list-item__actions">
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => onDeletePlaySlot(slot.id)}
                  >
                    削除
                  </button>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* セッション修正モーダル */}
      {editingSession && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="セッションを修正">
          <div className="modal-card">
            <h2 className="modal-title">セッションを修正</h2>

            <div className="field">
              <label className="field__label" htmlFor="edit-ses-cat">
                カテゴリ
              </label>
              <select
                id="edit-ses-cat"
                className="input"
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value as FocusCategory)}
              >
                {FOCUS_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="row-2" style={{ marginTop: 12 }}>
              <div className="field">
                <label className="field__label" htmlFor="edit-ses-planned">
                  予定（分）
                </label>
                <input
                  id="edit-ses-planned"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={360}
                  className="input tabular"
                  value={editPlannedMin}
                  onChange={(e) => setEditPlannedMin(e.target.value)}
                />
              </div>
              <div className="field" style={{ marginTop: 0 }}>
                <label className="field__label" htmlFor="edit-ses-earned">
                  置けた分（分）
                </label>
                <input
                  id="edit-ses-earned"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={360}
                  className="input tabular"
                  value={editEarnedMin}
                  onChange={(e) => setEditEarnedMin(e.target.value)}
                />
              </div>
            </div>

            <div className="modal-actions" style={{ marginTop: 18 }}>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setEditingSession(null)}
              >
                キャンセル
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{ width: 'auto', minHeight: 44, padding: '8px 20px' }}
                onClick={handleConfirmEditSession}
              >
                保存
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
