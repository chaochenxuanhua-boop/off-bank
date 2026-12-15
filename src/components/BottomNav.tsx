import { MainTab } from '../types';

interface BottomNavProps {
  activeTab: MainTab;
  onSelect: (tab: MainTab) => void;
}

export function BottomNav({ activeTab, onSelect }: BottomNavProps) {
  return (
    <nav className="bottom-nav" aria-label="メインナビゲーション">
      <button
        type="button"
        className={`bottom-nav__item ${activeTab === 'today' ? 'bottom-nav__item--active' : ''}`}
        onClick={() => onSelect('today')}
        aria-current={activeTab === 'today' ? 'page' : undefined}
      >
        <svg className="bottom-nav__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4l2.5 2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span>今日</span>
      </button>

      <button
        type="button"
        className={`bottom-nav__item ${activeTab === 'records' ? 'bottom-nav__item--active' : ''}`}
        onClick={() => onSelect('records')}
        aria-current={activeTab === 'records' ? 'page' : undefined}
      >
        <svg className="bottom-nav__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M4 18h16" strokeLinecap="round" />
          <rect x="6" y="11" width="3" height="7" rx="1" />
          <rect x="11" y="7" width="3" height="11" rx="1" />
          <rect x="16" y="9" width="3" height="9" rx="1" />
        </svg>
        <span>記録</span>
      </button>

      <button
        type="button"
        className={`bottom-nav__item ${activeTab === 'settings' ? 'bottom-nav__item--active' : ''}`}
        onClick={() => onSelect('settings')}
        aria-current={activeTab === 'settings' ? 'page' : undefined}
      >
        <svg className="bottom-nav__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <path d="M4 7h16M4 12h16M4 17h10" strokeLinecap="round" />
        </svg>
        <span>設定・手順</span>
      </button>
    </nav>
  );
}
