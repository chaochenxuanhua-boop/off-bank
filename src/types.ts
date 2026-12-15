export type FocusCategory = 'research' | 'work' | 'dtm' | 'other';

export const FOCUS_CATEGORIES: readonly { id: FocusCategory; label: string }[] = [
  { id: 'research', label: '研究' },
  { id: 'work', label: 'インターン・仕事' },
  { id: 'dtm', label: 'DTM' },
  { id: 'other', label: 'その他' },
] as const;

export const FOCUS_CATEGORY_LABEL: Record<FocusCategory, string> = {
  research: '研究',
  work: 'インターン・仕事',
  dtm: 'DTM',
  other: 'その他',
};

export const SESSION_PRESET_MINUTES = [25, 50, 90] as const;
export const PLAY_SLOT_PRESET_MINUTES = [30, 60, 90] as const;

export interface CategoryBudgetsMin {
  game: number;
  social: number;
  entertainment: number;
  other: number;
}

export interface Settings {
  baselineMin: number;
  ladderStartDate: string; // YYYY-MM-DD (typically Monday)
  ladderStartMin: number;
  ladderStepMin: number;
  floorMin: number;
  categoryBudgetsMin: CategoryBudgetsMin;
  lastSessionCategory: FocusCategory;
  lastSessionPlannedMin: number;
  lastPlaySlotDeclaredMin: number;
  setupChecklist: Record<string, boolean>;
}

export type SessionStatus = 'running' | 'completed' | 'partial';

export interface FocusSession {
  id: string;
  category: FocusCategory;
  plannedMin: number;
  startedAt: number; // epoch ms
  endedAt: number | null; // epoch ms
  status: SessionStatus;
}

export interface PlaySlot {
  id: string;
  declaredMin: number;
  startedAt: number; // epoch ms
  endedAt: number | null; // epoch ms
}

export interface WeeklyBreakdown {
  gameMin: number;
  socialMin: number;
  entertainmentMin: number;
}

export interface AppData {
  schemaVersion: 1;
  settings: Settings;
  sessions: FocusSession[];
  playSlots: PlaySlot[];
  dailyScores: Record<string, number>; // YYYY-MM-DD -> actual screen time in minutes
  weeklyBreakdowns: Record<string, WeeklyBreakdown>; // Monday YYYY-MM-DD -> weekly totals in minutes
}

export type MainTab = 'today' | 'records' | 'settings';

export interface SetupChecklistGroup {
  id: string;
  title: string;
  items: readonly { id: string; text: string; detail?: string }[];
}

export const SETUP_CHECKLIST_GROUPS: readonly SetupChecklistGroup[] = [
  {
    id: 'game',
    title: 'ゲーム',
    items: [
      {
        id: 'game-remove-home',
        text: 'ホーム画面から消して、Appライブラリ経由でしか開けないようにする',
      },
      {
        id: 'game-screen-time',
        text: 'スクリーンタイムでゲームカテゴリのAppの使用時間上限を設定する',
      },
      {
        id: 'game-focus-mode',
        text: '研究中と帰宅後は集中モードを有効にする',
      },
    ],
  },
  {
    id: 'social',
    title: 'ソーシャル',
    items: [
      {
        id: 'social-notifications',
        text: '通知とバッジをOFFにする',
      },
      {
        id: 'social-shortcut',
        text: '対象アプリを開いたら、ショートカットのオートメーションで割り込み画面を出し、10秒止める',
        detail:
          '手順: ショートカットApp → オートメーション →「App」→ 対象アプリ選択（「開かれている」・すぐに実行）→ アクションに「待機（10秒）」→「通知を表示」または「結果を表示」で短い確認文を出す',
      },
      {
        id: 'social-remove-home',
        text: 'ホーム画面から消す',
      },
    ],
  },
  {
    id: 'entertainment',
    title: 'エンタメ',
    items: [
      {
        id: 'ent-autoplay',
        text: '自動再生をOFFにする',
      },
      {
        id: 'ent-pc',
        text: '見るならPCで見る',
      },
      {
        id: 'ent-screen-time',
        text: 'スクリーンタイムで上限を設定する',
      },
    ],
  },
] as const;

export const MILESTONE_HOURS = [1, 5, 10, 25, 50, 100] as const;
