import { useCallback, useEffect, useRef, useState } from 'react';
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
import { addDaysToDateKey, toLocalDateKey } from './lib/date';
import {
  getSyncQueueCount,
  loadSyncStatus,
  NotionSyncStatus,
  syncDatesToNotion,
} from './lib/notionSync';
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

function buildInitialState(): {
  data: AppData;
  overlay: ActiveOverlay;
  autoCompletedDate: string | null;
} {
  const loaded = loadAppData();
  const now = Date.now();
  const { sessions, autoCompleted } = reconcileRunningSessions(loaded.sessions, now);
  if (autoCompleted) {
    const next = { ...loaded, sessions };
    saveAppData(next);
    return {
      data: next,
      overlay: { type: 'focus-complete', session: autoCompleted },
      autoCompletedDate: toLocalDateKey(autoCompleted.startedAt),
    };
  }
  const activePlay = loaded.playSlots.find((p) => p.endedAt === null);
  if (activePlay && now >= activePlay.startedAt + activePlay.declaredMin * 60_000) {
    return { data: loaded, overlay: { type: 'play-running' }, autoCompletedDate: null };
  }
  return { data: loaded, overlay: { type: 'none' }, autoCompletedDate: null };
}

export default function App() {
  const [initial] = useState(buildInitialState);
  const [data, setData] = useState<AppData>(initial.data);
  const [tab, setTab] = useState<MainTab>('today');
  const [overlay, setOverlay] = useState<ActiveOverlay>(initial.overlay);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const [syncStatus, setSyncStatus] = useState<NotionSyncStatus>(() => loadSyncStatus());
  const [syncQueueCount, setSyncQueueCount] = useState<number>(() => getSyncQueueCount());
  const [isSyncing, setIsSyncing] = useState<boolean>(false);

  const mainRef = useRef<HTMLElement | null>(null);
  const dataRef = useRef<AppData>(data);
  dataRef.current = data;

  const scrollToTop = useCallback(() => {
    if (mainRef.current) {
      mainRef.current.scrollTop = 0;
    }
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
    if (typeof document !== 'undefined') {
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    }
  }, []);

  // メインタブ・画面切替時に必ず最上部へ戻す
  useEffect(() => {
    scrollToTop();
  }, [tab, overlay.type, scrollToTop]);

  const triggerSync = useCallback(async (dates: string[], snapshot?: AppData) => {
    setIsSyncing(true);
    try {
      const targetData = snapshot ?? dataRef.current;
      const result = await syncDatesToNotion(dates, targetData);
      setSyncStatus(result.status);
      setSyncQueueCount(result.queueCount);
    } finally {
      setIsSyncing(false);
    }
  }, []);

  const persist = useCallback((updater: (prev: AppData) => AppData): AppData => {
    const next = updater(dataRef.current);
    dataRef.current = next;
    saveAppData(next);
    setData(next);
    return next;
  }, []);

  const syncClock = useCallback(() => {
    const now = Date.now();
    setNowMs(now);
    const current = dataRef.current;
    const { sessions, autoCompleted } = reconcileRunningSessions(current.sessions, now);
    if (!autoCompleted) return;
    const next = { ...current, sessions };
    dataRef.current = next;
    saveAppData(next);
    setData(next);
    setOverlay({ type: 'focus-complete', session: autoCompleted });
    void triggerSync([toLocalDateKey(autoCompleted.startedAt)], next);
  }, [triggerSync]);

  // 初回起動時の自動完了同期・キュー再送、および online 復帰時の再送
  useEffect(() => {
    const initialDates = initial.autoCompletedDate ? [initial.autoCompletedDate] : [];
    void triggerSync(initialDates, dataRef.current);

    const onOnline = () => {
      void triggerSync([], dataRef.current);
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
    };
  }, [initial.autoCompletedDate, triggerSync]);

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
    const next = persist((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === runningSession.id ? finished : s)),
    }));
    setNowMs(now);
    setOverlay({ type: 'focus-complete', session: finished });
    void triggerSync([toLocalDateKey(finished.startedAt)], next);
  };

  // --- 日次スコア ---
  const handleSaveDailyScore = (dateKey: string, actualMin: number) => {
    const next = persist((prev) => ({
      ...prev,
      dailyScores: {
        ...prev.dailyScores,
        [dateKey]: actualMin,
      },
    }));
    setOverlay({ type: 'none' });
    void triggerSync([dateKey], next);
  };

  const handleDeleteDailyScore = (dateKey: string) => {
    const next = persist((prev) => {
      const nextScores = { ...prev.dailyScores };
      delete nextScores[dateKey];
      return {
        ...prev,
        dailyScores: nextScores,
      };
    });
    setOverlay({ type: 'none' });
    void triggerSync([dateKey], next);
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
    const next = persist((prev) => ({
      ...prev,
      playSlots: prev.playSlots.map((p) => (p.id === runningPlaySlot.id ? finished : p)),
    }));
    setNowMs(now);
    setOverlay({ type: 'play-complete', slot: finished });
    void triggerSync([toLocalDateKey(finished.startedAt)], next);
  };

  // --- 手動同期（直近の記録＋キュー残件をすべて送信） ---
  const handleManualSync = useCallback(async () => {
    const current = dataRef.current;
    const today = toLocalDateKey(Date.now());
    const yesterday = addDaysToDateKey(today, -1);
    const dates = [today];
    if (typeof current.dailyScores[yesterday] === 'number') {
      dates.push(yesterday);
    }
    await triggerSync(dates, current);
  }, [triggerSync]);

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
    const next = persist((prev) => ({
      ...prev,
      sessions: prev.sessions.map((s) => (s.id === updated.id ? updated : s)),
    }));
    void triggerSync([toLocalDateKey(updated.startedAt)], next);
  };

  const handleDeleteSession = (sessionId: string) => {
    const target = dataRef.current.sessions.find((s) => s.id === sessionId);
    const next = persist((prev) => ({
      ...prev,
      sessions: prev.sessions.filter((s) => s.id !== sessionId),
    }));
    if (target) {
      void triggerSync([toLocalDateKey(target.startedAt)], next);
    }
  };

  const handleDeletePlaySlot = (slotId: string) => {
    const target = dataRef.current.playSlots.find((p) => p.id === slotId);
    const next = persist((prev) => ({
      ...prev,
      playSlots: prev.playSlots.filter((p) => p.id !== slotId),
    }));
    if (target) {
      void triggerSync([toLocalDateKey(target.startedAt)], next);
    }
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
    dataRef.current = reconciled;
    saveAppData(reconciled);
    setData(reconciled);
  };

  const isScrollableMain =
    overlay.type === 'none' && (tab === 'records' || tab === 'settings');

  return (
    <div className="app-shell">
      <main
        ref={mainRef}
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
            syncStatus={syncStatus}
            syncQueueCount={syncQueueCount}
            isSyncing={isSyncing}
            onManualSync={handleManualSync}
            onSubTabChange={scrollToTop}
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
