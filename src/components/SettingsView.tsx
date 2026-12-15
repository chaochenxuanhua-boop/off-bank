import { ChangeEvent, useRef, useState } from 'react';
import { AppData, SETUP_CHECKLIST_GROUPS, Settings } from '../types';
import { formatDateTimeLocal, getMondayDateKey } from '../lib/date';
import {
  isValidEndpointUrl,
  loadSyncConfig,
  NotionSyncStatus,
  saveSyncConfig,
} from '../lib/notionSync';
import { exportAppDataJson, validateAppData } from '../lib/storage';

interface SettingsViewProps {
  data: AppData;
  todayKey: string;
  syncStatus: NotionSyncStatus;
  syncQueueCount: number;
  isSyncing: boolean;
  onManualSync: () => Promise<void>;
  onSubTabChange: () => void;
  onUpdateSettings: (nextSettings: Settings) => void;
  onToggleChecklist: (itemId: string) => void;
  onImportData: (nextData: AppData) => void;
}

function minToHourStr(min: number): string {
  return String(Math.round((min / 60) * 100) / 100);
}

function hourStrToMin(value: string, fallbackMin: number): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return fallbackMin;
  return Math.round(n * 60);
}

export function SettingsView({
  data,
  todayKey,
  syncStatus,
  syncQueueCount,
  isSyncing,
  onManualSync,
  onSubTabChange,
  onUpdateSettings,
  onToggleChecklist,
  onImportData,
}: SettingsViewProps) {
  const [section, setSection] = useState<'setup' | 'settings'>('setup');
  const s = data.settings;

  const [baselineH, setBaselineH] = useState(() => minToHourStr(s.baselineMin));
  const [ladderStartDate, setLadderStartDate] = useState(s.ladderStartDate);
  const [ladderStartH, setLadderStartH] = useState(() => minToHourStr(s.ladderStartMin));
  const [ladderStepMin, setLadderStepMin] = useState(() => String(s.ladderStepMin));
  const [floorH, setFloorH] = useState(() => minToHourStr(s.floorMin));

  const [gameH, setGameH] = useState(() => minToHourStr(s.categoryBudgetsMin.game));
  const [socialH, setSocialH] = useState(() => minToHourStr(s.categoryBudgetsMin.social));
  const [entH, setEntH] = useState(() => minToHourStr(s.categoryBudgetsMin.entertainment));
  const [otherH, setOtherH] = useState(() => minToHourStr(s.categoryBudgetsMin.other));

  const [saveMessage, setSaveMessage] = useState('');
  const [ioMessage, setIoMessage] = useState('');
  const [pasteMode, setPasteMode] = useState(false);
  const [pasteJson, setPasteJson] = useState('');
  const [pendingImport, setPendingImport] = useState<AppData | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Notion 同期設定（localStorage 専用キーのみ）
  const [initialSyncCfg] = useState(() => loadSyncConfig());
  const [syncEndpointUrl, setSyncEndpointUrl] = useState(initialSyncCfg.endpointUrl);
  const [syncSecret, setSyncSecret] = useState(initialSyncCfg.secret);
  const [syncConfigMessage, setSyncConfigMessage] = useState('');
  const [syncConfigError, setSyncConfigError] = useState('');

  const switchSection = (next: 'setup' | 'settings') => {
    setSection(next);
    onSubTabChange();
  };

  const handleSaveSyncConfig = () => {
    const trimmedUrl = syncEndpointUrl.trim();
    if (trimmedUrl.length > 0 && !isValidEndpointUrl(trimmedUrl)) {
      setSyncConfigError('エンドポイントURLは https:// で始まる正しいURLを入力してください。');
      setSyncConfigMessage('');
      return;
    }
    saveSyncConfig({ endpointUrl: trimmedUrl, secret: syncSecret });
    setSyncEndpointUrl(trimmedUrl);
    setSyncConfigError('');
    setSyncConfigMessage(
      trimmedUrl.length === 0 ? '同期設定をクリアしました。' : '同期設定をこの端末に保存しました。',
    );
  };

  const handleSaveSettings = () => {
    const stepNum = Number(ladderStepMin);
    const nextSettings: Settings = {
      ...s,
      baselineMin: hourStrToMin(baselineH, s.baselineMin),
      ladderStartDate: getMondayDateKey(ladderStartDate || todayKey),
      ladderStartMin: hourStrToMin(ladderStartH, s.ladderStartMin),
      ladderStepMin: Number.isFinite(stepNum) && stepNum >= 0 ? Math.round(stepNum) : s.ladderStepMin,
      floorMin: hourStrToMin(floorH, s.floorMin),
      categoryBudgetsMin: {
        game: hourStrToMin(gameH, s.categoryBudgetsMin.game),
        social: hourStrToMin(socialH, s.categoryBudgetsMin.social),
        entertainment: hourStrToMin(entH, s.categoryBudgetsMin.entertainment),
        other: hourStrToMin(otherH, s.categoryBudgetsMin.other),
      },
    };
    onUpdateSettings(nextSettings);
    setLadderStartDate(nextSettings.ladderStartDate);
    setSaveMessage('設定を保存しました');
  };

  const handleExport = async () => {
    const result = await exportAppDataJson(data, todayKey);
    if (result === 'downloaded') {
      setIoMessage('JSONファイルをダウンロードしました。');
    } else if (result === 'shared') {
      setIoMessage('共有シートから書き出しました。');
    } else if (result === 'copied') {
      setIoMessage('クリップボードにJSONをコピーしました。');
    } else {
      setIoMessage('書き出しできませんでした。ブラウザの権限をご確認ください。');
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(data, null, 2));
      setIoMessage('JSONをクリップボードにコピーしました。');
    } catch {
      setIoMessage('コピーできませんでした。');
    }
  };

  const parseAndStageImport = (text: string) => {
    try {
      const parsed: unknown = JSON.parse(text);
      const result = validateAppData(parsed);
      if (!result.ok) {
        setIoMessage(`読み込みエラー: ${result.error}`);
        return;
      }
      setIoMessage('');
      setPendingImport(result.data);
    } catch {
      setIoMessage('読み込みエラー: 正しいJSON形式ではありません。');
    }
  };

  const handleFileSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      parseAndStageImport(text);
    } catch {
      setIoMessage('ファイルを読み込めませんでした。');
    }
  };

  const confirmImport = () => {
    if (!pendingImport) return;
    onImportData(pendingImport);
    const ns = pendingImport.settings;
    setBaselineH(minToHourStr(ns.baselineMin));
    setLadderStartDate(ns.ladderStartDate);
    setLadderStartH(minToHourStr(ns.ladderStartMin));
    setLadderStepMin(String(ns.ladderStepMin));
    setFloorH(minToHourStr(ns.floorMin));
    setGameH(minToHourStr(ns.categoryBudgetsMin.game));
    setSocialH(minToHourStr(ns.categoryBudgetsMin.social));
    setEntH(minToHourStr(ns.categoryBudgetsMin.entertainment));
    setOtherH(minToHourStr(ns.categoryBudgetsMin.other));
    setPendingImport(null);
    setPasteMode(false);
    setPasteJson('');
    setIoMessage('データを復元しました。');
  };

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">設定・手順</h1>
      </div>

      <div className="segment" role="tablist" aria-label="表示切替">
        <button
          type="button"
          role="tab"
          aria-selected={section === 'setup'}
          className={`segment__btn ${section === 'setup' ? 'segment__btn--active' : ''}`}
          onClick={() => switchSection('setup')}
        >
          セットアップ手順
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'settings'}
          className={`segment__btn ${section === 'settings' ? 'segment__btn--active' : ''}`}
          onClick={() => switchSection('settings')}
        >
          目標・データ設定
        </button>
      </div>

      {section === 'setup' && (() => {
        const allItems = SETUP_CHECKLIST_GROUPS.flatMap((g) => g.items);
        const doneCount = allItems.filter((item) => Boolean(s.setupChecklist[item.id])).length;
        const pct = Math.round((doneCount / Math.max(1, allItems.length)) * 100);
        return (
          <div>
            <div className="card">
              <div className="checklist-progress tabular">
                <span>iOS 摩擦レイヤーの設定進捗</span>
                <span>
                  {doneCount} / {allItems.length}
                </span>
              </div>
              <div className="vault-progress__track" style={{ marginBottom: 14 }}>
                <div className="vault-progress__fill" style={{ width: `${pct}%` }} />
              </div>

              <p className="focus-note" style={{ marginBottom: 14 }}>
                PWA単体では他アプリのブロックができないため、iOS標準機能で摩擦をつくります。完了した項目にチェックを入れておけます。
              </p>

              {SETUP_CHECKLIST_GROUPS.map((group) => (
                <div key={group.id} className="checklist-group">
                  <h2 className="checklist-group__title">{group.title}</h2>
                  {group.items.map((item) => {
                    const checked = Boolean(s.setupChecklist[item.id]);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className="checklist-item"
                        role="checkbox"
                        aria-checked={checked}
                        onClick={() => onToggleChecklist(item.id)}
                      >
                        <span className={`checklist-box ${checked ? 'checklist-box--checked' : ''}`}>
                          {checked ? '✓' : ''}
                        </span>
                        <span className={`checklist-text ${checked ? 'checklist-text--checked' : ''}`}>
                          {item.text}
                          {item.detail && <span className="checklist-detail">{item.detail}</span>}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))}

              <div className="divider" />
              <p style={{ margin: 0, fontSize: 13, color: 'var(--text)' }}>
                OFF BANKの使い方：始めたら閉じてスマホを伏せる。
              </p>
            </div>
          </div>
        );
      })()}

      {section === 'settings' && (
        <div>
          {/* Notion 自動同期セクション */}
          <section className="card">
            <p className="section-label">Notion同期</p>
            <p className="focus-note" style={{ marginBottom: 12 }}>
              Cloudflare Worker 経由で「OFF BANK記録」へ1日1行で自動同期します。入力値はこの端末にのみ保存され、JSON書き出しには含まれません。
            </p>

            <div className="field">
              <label className="field__label" htmlFor="notion-sync-url">
                エンドポイントURL（https://〜）
              </label>
              <input
                id="notion-sync-url"
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://example.workers.dev"
                className="input"
                value={syncEndpointUrl}
                onChange={(e) => {
                  setSyncEndpointUrl(e.target.value);
                  setSyncConfigError('');
                }}
              />
            </div>

            <div className="field">
              <label className="field__label" htmlFor="notion-sync-secret">
                合言葉
              </label>
              <input
                id="notion-sync-secret"
                type="password"
                autoComplete="off"
                placeholder="合言葉を入力"
                className="input"
                value={syncSecret}
                onChange={(e) => setSyncSecret(e.target.value)}
              />
            </div>

            {syncConfigError && (
              <div
                className="status-note"
                role="alert"
                style={{
                  marginTop: 10,
                  borderColor: 'rgba(235, 130, 120, 0.4)',
                  background: 'rgba(235, 130, 120, 0.08)',
                }}
              >
                {syncConfigError}
              </div>
            )}

            {syncConfigMessage && (
              <p className="focus-note" style={{ marginTop: 8 }}>
                {syncConfigMessage}
              </p>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 12 }}>
              <button type="button" className="btn-secondary" onClick={handleSaveSyncConfig}>
                同期設定を保存
              </button>
              <button
                type="button"
                className="btn-secondary"
                disabled={isSyncing}
                onClick={() => void onManualSync()}
              >
                {isSyncing ? '同期中...' : '今すぐ手動同期'}
              </button>
            </div>

            <div className="status-note tabular" style={{ marginTop: 12 }}>
              <div>
                最終同期：
                {syncStatus.lastSyncedAt !== null
                  ? formatDateTimeLocal(syncStatus.lastSyncedAt)
                  : '未実行'}
              </div>
              <div style={{ marginTop: 3 }}>
                状態：
                {syncStatus.ok === null
                  ? '—'
                  : syncStatus.ok
                    ? `成功（${syncStatus.message || '完了'}）`
                    : `未送信（${syncStatus.message || '通信エラー'}）`}
              </div>
              <div style={{ marginTop: 3 }}>送信待ちキュー：{syncQueueCount}件</div>
            </div>
          </section>

          <section className="card">
            <p className="section-label">基準値と階段目標</p>

            <div className="row-2">
              <div className="field">
                <label className="field__label" htmlFor="set-baseline">
                  基準 baseline（時間/日）
                </label>
                <input
                  id="set-baseline"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min={0}
                  max={24}
                  className="input tabular"
                  value={baselineH}
                  onChange={(e) => setBaselineH(e.target.value)}
                />
              </div>

              <div className="field" style={{ marginTop: 0 }}>
                <label className="field__label" htmlFor="set-floor">
                  下限フロア（時間/日）
                </label>
                <input
                  id="set-floor"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min={0}
                  max={24}
                  className="input tabular"
                  value={floorH}
                  onChange={(e) => setFloorH(e.target.value)}
                />
              </div>
            </div>

            <div className="row-2" style={{ marginTop: 12 }}>
              <div className="field">
                <label className="field__label" htmlFor="set-ladder-start">
                  階段の開始値（時間/日）
                </label>
                <input
                  id="set-ladder-start"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min={0}
                  max={24}
                  className="input tabular"
                  value={ladderStartH}
                  onChange={(e) => setLadderStartH(e.target.value)}
                />
              </div>

              <div className="field" style={{ marginTop: 0 }}>
                <label className="field__label" htmlFor="set-ladder-step">
                  週ごとの刻み（分）
                </label>
                <input
                  id="set-ladder-step"
                  type="number"
                  inputMode="numeric"
                  step="5"
                  min={0}
                  max={180}
                  className="input tabular"
                  value={ladderStepMin}
                  onChange={(e) => setLadderStepMin(e.target.value)}
                />
              </div>
            </div>

            <div className="field" style={{ marginTop: 12 }}>
              <label className="field__label" htmlFor="set-ladder-date">
                階段の開始週（自動で月曜日に揃います）
              </label>
              <input
                id="set-ladder-date"
                type="date"
                className="input tabular"
                value={ladderStartDate}
                onChange={(e) => setLadderStartDate(e.target.value)}
              />
            </div>

            <div className="divider" />
            <p className="section-label">カテゴリ予算（1日上限・時間）</p>
            <p className="focus-note" style={{ marginBottom: 10 }}>
              次の階段ではゲームとソーシャルから削るのがおすすめです。
            </p>

            <div className="row-2">
              <div className="field">
                <label className="field__label" htmlFor="bud-game">
                  ゲーム（時間/日）
                </label>
                <input
                  id="bud-game"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min={0}
                  max={24}
                  className="input tabular"
                  value={gameH}
                  onChange={(e) => setGameH(e.target.value)}
                />
              </div>
              <div className="field" style={{ marginTop: 0 }}>
                <label className="field__label" htmlFor="bud-social">
                  ソーシャル（時間/日）
                </label>
                <input
                  id="bud-social"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min={0}
                  max={24}
                  className="input tabular"
                  value={socialH}
                  onChange={(e) => setSocialH(e.target.value)}
                />
              </div>
            </div>

            <div className="row-2" style={{ marginTop: 12 }}>
              <div className="field">
                <label className="field__label" htmlFor="bud-ent">
                  エンタメ（時間/日）
                </label>
                <input
                  id="bud-ent"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min={0}
                  max={24}
                  className="input tabular"
                  value={entH}
                  onChange={(e) => setEntH(e.target.value)}
                />
              </div>
              <div className="field" style={{ marginTop: 0 }}>
                <label className="field__label" htmlFor="bud-other">
                  その他（時間/日）
                </label>
                <input
                  id="bud-other"
                  type="number"
                  inputMode="decimal"
                  step="0.5"
                  min={0}
                  max={24}
                  className="input tabular"
                  value={otherH}
                  onChange={(e) => setOtherH(e.target.value)}
                />
              </div>
            </div>

            <button
              type="button"
              className="btn-primary"
              style={{ marginTop: 16 }}
              onClick={handleSaveSettings}
            >
              設定を保存
            </button>

            {saveMessage && (
              <p className="focus-note" style={{ marginTop: 8 }}>
                {saveMessage}
              </p>
            )}
          </section>

          <section className="card">
            <p className="section-label">データのバックアップ（JSON）</p>
            <p className="focus-note" style={{ marginBottom: 12 }}>
              データは端末内のみに保存されています。定期的にJSONで書き出しておくと安心です。
            </p>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button type="button" className="btn-secondary" onClick={handleExport}>
                JSONをエクスポート
              </button>
              <button type="button" className="btn-secondary" onClick={handleCopyJson}>
                JSONをクリップボードにコピー
              </button>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => fileInputRef.current?.click()}
              >
                JSONファイルからインポート
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                style={{ display: 'none' }}
                onChange={handleFileSelected}
              />
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setPasteMode((prev) => !prev)}
              >
                {pasteMode ? '貼り付け入力を閉じる' : 'JSONテキストを貼り付けてインポート'}
              </button>
            </div>

            {pasteMode && (
              <div className="field" style={{ marginTop: 10 }}>
                <label className="field__label" htmlFor="json-paste-area">
                  JSONを貼り付け
                </label>
                <textarea
                  id="json-paste-area"
                  rows={5}
                  className="input"
                  value={pasteJson}
                  onChange={(e) => setPasteJson(e.target.value)}
                  placeholder='{"schemaVersion": 1, ...}'
                />
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ marginTop: 8 }}
                  onClick={() => parseAndStageImport(pasteJson)}
                >
                  内容を検証してインポート
                </button>
              </div>
            )}

            {ioMessage && (
              <div className="status-note" style={{ marginTop: 12 }}>
                {ioMessage}
              </div>
            )}
          </section>
        </div>
      )}

      {/* インポート上書き確認ダイアログ */}
      {pendingImport && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="インポート確認"
        >
          <div className="modal-card">
            <h2 className="modal-title">データを上書きしますか？</h2>
            <p className="modal-body tabular">
              検証が完了しました。現在の端末内データを以下の内容で上書きします。
              <br />
              ・フォーカスセッション: {pendingImport.sessions.length}件
              <br />
              ・日次スコア: {Object.keys(pendingImport.dailyScores).length}日分
              <br />
              ・遊ぶ枠: {pendingImport.playSlots.length}件
            </p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setPendingImport(null)}
              >
                キャンセル
              </button>
              <button
                type="button"
                className="btn-primary"
                style={{ width: 'auto', minHeight: 44, padding: '8px 20px' }}
                onClick={confirmImport}
              >
                上書きする
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
