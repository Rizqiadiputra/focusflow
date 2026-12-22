// ───────────────────────── Domain entities ─────────────────────────
// All timestamps are epoch milliseconds; all "date keys" are local YYYY-MM-DD.

export type Priority = 'critical' | 'high' | 'medium' | 'low';
export type TaskStatus = 'todo' | 'in_progress' | 'completed' | 'on_hold';
export type TimerMode = 'pomodoro' | 'short' | 'long';
export type SessionStatus = 'in_progress' | 'completed' | 'interrupted' | 'skipped';

export interface Project {
  id: string;
  name: string;
  description: string;
  color: string;
  startDate: string | null;
  deadline: string | null;
  status: 'active' | 'on_hold' | 'completed' | 'archived';
  createdAt: number;
  isSample?: boolean;
}

export interface Category {
  id: string;
  name: string;
  color: string;
  isSample?: boolean;
}

export interface Task {
  id: string;
  name: string;
  description: string;
  notes: string;
  categoryId: string | null;
  projectId: string | null;
  priority: Priority;
  status: TaskStatus;
  deadline: string | null; // date key
  estPomos: number;
  actPomos: number; // counter for the checklist (reset-able); history lives in sessions
  estMinutesOverride: number | null; // null → estPomos × pomodoro length
  plannedDate: string | null; // which day's checklist it is on
  inInbox: boolean;
  order: number;
  createdAt: number;
  completedAt: number | null;
  externalId?: string; // e.g. todoist:123
  isSample?: boolean;
}

export interface PomodoroSession {
  id: string;
  mode: TimerMode;
  taskId: string | null;
  taskName: string; // snapshot, survives task rename/delete
  projectId: string | null;
  projectName: string; // snapshot
  startedAt: number;
  endedAt: number | null;
  plannedSec: number;
  actualSec: number; // excludes paused time
  status: SessionStatus;
  focusRecordId: string | null;
  isSample?: boolean;
}

export interface FocusRecord {
  id: string;
  date: string; // date key
  start: number; // epoch ms
  end: number; // epoch ms
  taskId: string | null;
  taskName: string;
  projectId: string | null;
  projectName: string;
  categoryId: string | null;
  minutes: number;
  status: SessionStatus;
  notes: string;
  source: 'timer' | 'manual' | 'import';
  sessionId: string | null;
  isSample?: boolean;
}

export interface PlannerEvent {
  id: string;
  date: string;
  start: string; // HH:MM
  end: string; // HH:MM
  title: string;
  kind: 'meeting' | 'block';
  notes: string;
}

export interface TemplateItem {
  name: string;
  estPomos: number;
  priority: Priority;
  categoryId: string | null;
}

export interface TaskTemplate {
  id: string;
  name: string;
  description: string;
  items: TemplateItem[];
  builtIn: boolean;
  createdAt: number;
}

export interface DailyReview {
  id: string; // = date key
  date: string;
  answers: Record<string, string>;
  questions: string[];
  metrics: {
    completedTasks: number;
    completedPomos: number;
    focusMinutes: number;
    targetPomos: number;
    score: number | null;
  };
  savedAt: number;
  completed: boolean;
}

export type WebhookEvent =
  | 'task.created'
  | 'task.completed'
  | 'pomodoro.completed'
  | 'session.started'
  | 'session.ended'
  | 'review.completed';

export interface WebhookConfig {
  id: string;
  name: string;
  url: string;
  events: WebhookEvent[];
  enabled: boolean;
  createdAt: number;
}

export interface WebhookLog {
  id: string;
  webhookId: string;
  event: WebhookEvent | 'test';
  at: number;
  ok: boolean;
  status: number | null;
  error: string | null;
}

export interface AppNotification {
  id: string;
  at: number;
  kind: 'session' | 'task' | 'deadline' | 'system' | 'webhook';
  title: string;
  body: string;
  read: boolean;
}

export interface UserSettings {
  id: 'settings';
  // timer
  pomodoroMin: number;
  shortMin: number;
  longMin: number;
  autoStartBreaks: boolean;
  autoStartPomodoros: boolean;
  longBreakInterval: number;
  dailyTargetPomos: number;
  // task
  autoCheckTasks: boolean;
  checkToBottom: boolean;
  // sound
  alarmSound: 'bell' | 'digital' | 'kitchen' | 'bird' | 'wood' | 'none';
  alarmVolume: number;
  alarmRepeat: number;
  focusSound: 'none' | 'ticking_fast' | 'ticking_slow' | 'white_noise' | 'brown_noise';
  focusVolume: number;
  // theme
  colors: Record<TimerMode, string>;
  hourFormat: '12' | '24';
  appearance: 'light' | 'dark' | 'system';
  darkWhenRunning: boolean;
  tintWhenRunning: boolean;
  // notification
  browserNotifications: boolean;
  reminderType: 'last' | 'every';
  reminderMin: number;
  completionAlerts: boolean;
  // report
  weekStart: 'monday' | 'sunday';
  defaultPeriod: 'week' | 'month' | 'year';
  // review
  reviewQuestions: string[];
  // integration
  todoistToken: string; // stored only on this device / user's private store, never in code
}

export interface AppData {
  version: number;
  projects: Project[];
  categories: Category[];
  tasks: Task[];
  sessions: PomodoroSession[];
  records: FocusRecord[];
  events: PlannerEvent[];
  templates: TaskTemplate[];
  reviews: DailyReview[];
  webhooks: WebhookConfig[];
  webhookLogs: WebhookLog[];
  notifications: AppNotification[];
  settings: UserSettings;
  meta: { currentTaskId: string | null; accessDays: string[]; seededAt: number | null };
}

export type CollectionKey = Exclude<keyof AppData, 'version' | 'settings' | 'meta'>;
export const COLLECTIONS: CollectionKey[] = [
  'projects', 'categories', 'tasks', 'sessions', 'records', 'events',
  'templates', 'reviews', 'webhooks', 'webhookLogs', 'notifications',
];

// Timer state is device-local (kept in localStorage, shared across windows)
export interface TimerState {
  mode: TimerMode;
  status: 'idle' | 'running' | 'paused';
  durationMs: number; // planned length for this run
  startedAt: number | null; // wall clock of first start of this run
  segmentStart: number | null; // wall clock when current running segment began
  accumulatedMs: number; // elapsed before current segment
  runId: string | null;
  sessionId: string | null;
  taskId: string | null;
  pomoCount: number; // completed pomodoros in the current cycle (for long-break interval)
  sessionNumber: number; // #N shown under the timer (today)
  sessionDay: string; // date key for sessionNumber
  remindersSent: number;
  consecutiveOnTask: number;
  lastTaskId: string | null;
}
