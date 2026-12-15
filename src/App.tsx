import { useCallback, useEffect, useState } from 'react';
import { BottomNav } from './components/BottomNav';
import { DailyScoreView } from './components/DailyScoreView';
import { FocusCompleteView } from './components/FocusCompleteView';
import { FocusRunningView } from './components/FocusRunningView';
import { FocusSetupView } from './components/FocusSetupView';
import {
  PlaySlotCompleteView,
  PlaySlotRunningView,
  PlaySlotSetupView,
} from './components/PlaySlotViews';
import { RecordsView } from './components/RecordsView';
import { SettingsView } from './components/SettingsView';
import { TodayView } from './components/TodayView';
import { finishSessionAt, reconcileRunningSessions } from './lib/calculations';
import { toLocalDateKey } from './lib/date';
import { generateId, loadAppData, saveAppData } from './lib/storage';
import {
  AppData,
  FocusCategory,
  FocusSession,
  MainTab,
  PlaySlot,
  Settings,
  WeeklyBreakdown,
} from './types';

type ActiveOverlay =
  | { type: 'none' }
  | { type: 'focus-setup' }
  | { type: 'focus-running' }
  | { type: 'focus-complete'; session: FocusSession }
  | { type: 'daily-score'; dateKey: string }
  | { type: 'play-setup' }
  | { type: 'play-running' }
  | { type: 'play-complete'; slot: PlaySlot };

function buildInitialState(): { data: AppData; overlay: ActiveOverlay } {
  const loaded = loadAppData();
  const now = Date.now();
  const { sessions, autoCompleted } = reconcileRunningSessions(loaded.sessions, now);
  if (autoCompleted) {
    const next = { ...loaded, sessions };
    saveAppData(next);
    return { data: next, overlay: { type: 'focus-complete', session: autoCompleted } };
  }
  // 遊ぶ枠が予定超過した状態で戻ってきた場合は、実行中画面をすぐ開いて超過を表示
  const activePlay = loaded.playSlots.find((p) => p.endedAt === null);
  if (activePlay && now >= activePlay.startedAt + activePlay.declaredMin * 60_000) {
    return { data: loaded, overlay: { type: 'play-running' } };
  }
  return { data: loaded, overlay: { type: 'none' } };
}

export default function App() {
  const [initial] = useState(buildInitialState);
  const [data, setData] = useState<AppData>(initial.data);
  const [tab, setTab] = useState<MainTab>('today');
  const [overlay, setOverlay] = useState<ActiveOverlay>(initial.overlay);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const persist = useCallback((updater: (prev: AppData) => AppData) => {
    setData((prev) => {
      const next = updater(prev);
      saveAppData(next);
      return next;
    });
  }, []);

  const syncClock = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    setData((prev) => {
      const { sessions, autoCompleted } = reconcileRunningSessions(prev.sessions, now);
      if (!autoCompleted) return prev;
      const next = { ...prev, sessions };
      saveAppData(next);
      setOverlay({ type: 'focus-complete', session: autoCompleted });
      return next;
    });
  }, []);

  useEffect(() => {
    const timer = window.setInterval(syncClock, 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        syncClock();
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', syncClock);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', syncClock);
    };
  }, [syncClock]);

  const todayKey = toLocalDateKey(nowMs);
  const runningSession = data.sessions.find((s) => s.status === 'running') ?? null;
  const runningPlaySlot = data.playSlots.find((p) => p.endedAt === null) ?? null;

  // --- フォーカスセッション ---
  const handleStartSession = (category: FocusCategory, plannedMin: number) => {
    const now = Date.now();
    const newSession: FocusSession = {
      id: generateId('ses'),
      category,
      plannedMin,
      startedAt: now,
      endedAt: null,
      status: 'running',
    };
    persist((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        lastSessionCategory: category,
        lastSessionPlannedMin: plannedMin,
      },
      sessions: [newSession, ...prev.sessions],
    }));
    setNowMs(now);
    setOverlay({ type: 'focus-running' });
  };

  const handleStopRunningSession = () => {
    if (!runningSession) return;
    const now = Date.now();
    const finished = finishSessionAt(runningSession, now);
    persist((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === runningSession.id ? finished : s)),
    }));
    setNowMs(now);
    setOverlay({ type: 'focus-complete', session: finished });
  };

  // --- 日次スコア ---
  const handleSaveDailyScore = (dateKey: string, actualMin: number) => {
    persist((prev) => ({
      ...prev,
      dailyScores: {
        ...prev.dailyScores,
        [dateKey]: actualMin,
      },
    }));
    setOverlay({ type: 'none' });
  };

  const handleDeleteDailyScore = (dateKey: string) => {
    persist((prev) => {
      const nextScores = { ...prev.dailyScores };
      delete nextScores[dateKey];
      return {
        ...prev,
        dailyScores: nextScores,
      };
    });
    setOverlay({ type: 'none' });
  };

  // --- 遊ぶ枠 ---
  const handleStartPlaySlot = (declaredMin: number) => {
    const now = Date.now();
    const newSlot: PlaySlot = {
      id: generateId('play'),
      declaredMin,
      startedAt: now,
      endedAt: null,
    };
    persist((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        lastPlaySlotDeclaredMin: declaredMin,
      },
      playSlots: [newSlot, ...prev.playSlots],
    }));
    setNowMs(now);
    setOverlay({ type: 'play-running' });
  };

  const handleFinishPlaySlot = () => {
    if (!runningPlaySlot) return;
    const now = Date.now();
    const finished: PlaySlot = {
      ...runningPlaySlot,
      endedAt: Math.max(runningPlaySlot.startedAt, now),
    };
    persist((prev) => ({
      ...prev,
      playSlots: prev.playSlots.map((p) => (p.id === runningPlaySlot.id ? finished : p)),
    }));
    setNowMs(now);
    setOverlay({ type: 'play-complete', slot: finished });
  };

  // --- 記録編集・削除 ---
  const handleSaveWeeklyBreakdown = (weekMondayKey: string, breakdown: WeeklyBreakdown) => {
    persist((prev) => ({
      ...prev,
      weeklyBreakdowns: {
        ...prev.weeklyBreakdowns,
        [weekMondayKey]: breakdown,
      },
    }));
  };

  const handleUpdateSession = (updated: FocusSession) => {
    persist((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === updated.id ? updated : s)),
    }));
  };

  const handleDeleteSession = (sessionId: string) => {
    persist((prev) => ({
      ...prev,
      sessions: prev.sessions.filter((s) => s.id !== sessionId),
    }));
  };

  const handleDeletePlaySlot = (slotId: string) => {
    persist((prev) => ({
      ...prev,
      playSlots: prev.playSlots.filter((p) => p.id !== slotId),
    }));
  };

  // --- 設定・チェックリスト・インポート ---
  const handleUpdateSettings = (nextSettings: Settings) => {
    persist((prev) => ({
      ...prev,
      settings: nextSettings,
    }));
  };

  const handleToggleChecklist = (itemId: string) => {
    persist((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        setupChecklist: {
          ...prev.settings.setupChecklist,
          [itemId]: !prev.settings.setupChecklist[itemId],
        },
      },
    }));
  };

  const handleImportData = (nextData: AppData) => {
    const now = Date.now();
    const { sessions } = reconcileRunningSessions(nextData.sessions, now);
    const reconciled = sessions === nextData.sessions ? nextData : { ...nextData, sessions };
    saveAppData(reconciled);
    setData(reconciled);
  };

  const isScrollableMain =
    overlay.type === 'none' && (tab === 'records' || tab === 'settings');

  return (
    <div className="app-shell">
      <main
        className={`app-main ${isScrollableMain ? 'app-main--scroll' : 'app-main--fixed'}`}
      >
        {overlay.type === 'focus-setup' && (
          <FocusSetupView
            initialCategory={data.settings.lastSessionCategory}
            initialPlannedMin={data.settings.lastSessionPlannedMin}
            onStart={handleStartSession}
            onCancel={() => setOverlay({ type: 'none' })}
          />
        )}

        {overlay.type === 'focus-running' && runningSession && (
          <FocusRunningView
            session={runningSession}
            nowMs={nowMs}
            onStopEarly={handleStopRunningSession}
            onBackToToday={() => setOverlay({ type: 'none' })}
          />
        )}

        {overlay.type === 'focus-complete' && (
          <FocusCompleteView
            session={overlay.session}
            onClose={() => setOverlay({ type: 'none' })}
          />
        )}

        {overlay.type === 'daily-score' && (
          <DailyScoreView
            data={data}
            todayKey={todayKey}
            initialDateKey={overlay.dateKey}
            onSave={handleSaveDailyScore}
            onDelete={handleDeleteDailyScore}
            onCancel={() => setOverlay({ type: 'none' })}
          />
        )}

        {overlay.type === 'play-setup' && (
          <PlaySlotSetupView
            initialDeclaredMin={data.settings.lastPlaySlotDeclaredMin}
            onStart={handleStartPlaySlot}
            onCancel={() => setOverlay({ type: 'none' })}
          />
        )}

        {overlay.type === 'play-running' && runningPlaySlot && (
          <PlaySlotRunningView
            slot={runningPlaySlot}
            nowMs={nowMs}
            onFinish={handleFinishPlaySlot}
            onBackToToday={() => setOverlay({ type: 'none' })}
          />
        )}

        {overlay.type === 'play-complete' && (
          <PlaySlotCompleteView
            slot={overlay.slot}
            onClose={() => setOverlay({ type: 'none' })}
          />
        )}

        {overlay.type === 'none' && tab === 'today' && (
          <TodayView
            data={data}
            todayKey={todayKey}
            nowMs={nowMs}
            runningSession={runningSession}
            runningPlaySlot={runningPlaySlot}
            onOpenFocusSetup={() => setOverlay({ type: 'focus-setup' })}
            onOpenRunningSession={() => setOverlay({ type: 'focus-running' })}
            onStopRunningSession={handleStopRunningSession}
            onOpenPlaySlotSetup={() => setOverlay({ type: 'play-setup' })}
            onOpenRunningPlaySlot={() => setOverlay({ type: 'play-running' })}
            onStopRunningPlaySlot={handleFinishPlaySlot}
            onOpenDailyScore={(dateKey) => setOverlay({ type: 'daily-score', dateKey })}
          />
        )}

        {overlay.type === 'none' && tab === 'records' && (
          <RecordsView
            data={data}
            todayKey={todayKey}
            onSaveWeeklyBreakdown={handleSaveWeeklyBreakdown}
            onUpdateSession={handleUpdateSession}
            onDeleteSession={handleDeleteSession}
            onDeletePlaySlot={handleDeletePlaySlot}
            onOpenDailyScore={(dateKey) => setOverlay({ type: 'daily-score', dateKey })}
          />
        )}

        {overlay.type === 'none' && tab === 'settings' && (
          <SettingsView
            data={data}
            todayKey={todayKey}
            onUpdateSettings={handleUpdateSettings}
            onToggleChecklist={handleToggleChecklist}
            onImportData={handleImportData}
          />
        )}
      </main>

      {overlay.type === 'none' && <BottomNav activeTab={tab} onSelect={setTab} />}
    </div>
  );
}
