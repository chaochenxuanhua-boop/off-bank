import { useState } from 'react';
import {
  FOCUS_CATEGORIES,
  FocusCategory,
  SESSION_PRESET_MINUTES,
} from '../types';
import { formatTimeJP } from '../lib/date';

interface FocusSetupViewProps {
  initialCategory: FocusCategory;
  initialPlannedMin: number;
  onStart: (category: FocusCategory, plannedMin: number) => void;
  onCancel: () => void;
}

export function FocusSetupView({
  initialCategory,
  initialPlannedMin,
  onStart,
  onCancel,
}: FocusSetupViewProps) {
  const [category, setCategory] = useState<FocusCategory>(initialCategory);
  const isInitialPreset = (SESSION_PRESET_MINUTES as readonly number[]).includes(initialPlannedMin);
  const [plannedMin, setPlannedMin] = useState<number>(initialPlannedMin);
  const [customMode, setCustomMode] = useState<boolean>(!isInitialPreset);
  const [customInput, setCustomInput] = useState<string>(String(initialPlannedMin));

  const effectiveMin = customMode ? Number(customInput) : plannedMin;
  const isValid = Number.isFinite(effectiveMin) && effectiveMin >= 1 && effectiveMin <= 360;
  const previewEndText = isValid ? formatTimeJP(Date.now() + Math.round(effectiveMin) * 60_000) : '';

  const handleStart = () => {
    if (!isValid) return;
    onStart(category, Math.round(effectiveMin));
  };

  return (
    <div className="focus-view">
      <div>
        <div className="page-header">
          <h1 className="page-title">フォーカス設定</h1>
          <button type="button" className="btn-ghost" onClick={onCancel}>
            戻る
          </button>
        </div>

        <div className="card">
          <p className="section-label">取り戻すカテゴリ</p>
          <div className="chip-grid-2">
            {FOCUS_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`btn-chip ${category === c.id ? 'btn-chip--selected' : ''}`}
                onClick={() => setCategory(c.id)}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="card">
          <p className="section-label">置いておく時間</p>
          <div className="chip-grid-3">
            {SESSION_PRESET_MINUTES.map((min) => (
              <button
                key={min}
                type="button"
                className={`btn-chip tabular ${!customMode && plannedMin === min ? 'btn-chip--selected' : ''}`}
                onClick={() => {
                  setCustomMode(false);
                  setPlannedMin(min);
                  setCustomInput(String(min));
                }}
              >
                {min}分
              </button>
            ))}
          </div>

          <div style={{ marginTop: 10 }}>
            <button
              type="button"
              className={`btn-chip ${customMode ? 'btn-chip--selected' : ''}`}
              style={{ width: '100%' }}
              onClick={() => setCustomMode(true)}
            >
              カスタム分数
            </button>

            {customMode && (
              <div className="field" style={{ marginTop: 10 }}>
                <label className="field__label" htmlFor="custom-focus-min">
                  分数（1〜360分）
                </label>
                <input
                  id="custom-focus-min"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={360}
                  className="input tabular"
                  value={customInput}
                  onChange={(e) => setCustomInput(e.target.value)}
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {isValid && (
          <p className="focus-note tabular" style={{ textAlign: 'center' }}>
            今から始めると {previewEndText} まで
          </p>
        )}
        <button
          type="button"
          className="btn-primary"
          disabled={!isValid}
          onClick={handleStart}
        >
          開始する
        </button>
      </div>
    </div>
  );
}
