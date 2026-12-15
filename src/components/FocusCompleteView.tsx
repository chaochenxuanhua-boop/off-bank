import { FOCUS_CATEGORY_LABEL, FocusSession } from '../types';
import { calcSessionEarnedMin } from '../lib/calculations';

interface FocusCompleteViewProps {
  session: FocusSession;
  onClose: () => void;
}

export function FocusCompleteView({ session, onClose }: FocusCompleteViewProps) {
  const earned = calcSessionEarnedMin(session);
  const isPartial = session.status === 'partial';

  return (
    <div className="focus-view">
      <div className="page-header">
        <span className="page-subtitle">{FOCUS_CATEGORY_LABEL[session.category]}</span>
      </div>

      <div className="focus-center">
        <div className="deposit-card">
          <span className="deposit-card__tag">
            {isPartial ? '途中記録' : '預け入れ完了'}
          </span>

          <div className="focus-big-number tabular">
            +{earned}
            <span style={{ fontSize: 22, fontWeight: 500, color: 'var(--text-muted)', marginLeft: 4 }}>
              分
            </span>
          </div>

          {isPartial ? (
            <p className="focus-caption" style={{ color: 'var(--text)', fontSize: 17, fontWeight: 600 }}>
              {earned}分置けた
            </p>
          ) : (
            <p className="focus-caption" style={{ color: 'var(--text)', fontSize: 17, fontWeight: 600 }}>
              {earned}分貯まった。もう閉じてOK
            </p>
          )}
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
