import type { AppData, Category, FocusRecord, PomodoroSession, Project, Task, TaskTemplate, UserSettings } from '../types';
import { addDays, combine, dateKey, todayKey, uid } from './time';

export const DATA_VERSION = 1;

export const DEFAULT_QUESTIONS = [
  'What did I accomplish today?',
  'What was my biggest challenge?',
  'What should I improve tomorrow?',
  'What are my top 3 priorities for tomorrow?',
];

export const defaultSettings = (): UserSettings => ({
  id: 'settings',
  pomodoroMin: 25,
  shortMin: 5,
  longMin: 15,
  autoStartBreaks: false,
  autoStartPomodoros: false,
  longBreakInterval: 4,
  dailyTargetPomos: 8,
  autoCheckTasks: false,
  checkToBottom: true,
  alarmSound: 'bell',
  alarmVolume: 0.5,
  alarmRepeat: 3,
  focusSound: 'none',
  focusVolume: 0.5,
  colors: { pomodoro: '#ba4949', short: '#38858a', long: '#397097' },
  hourFormat: '24',
  appearance: 'light',
  darkWhenRunning: false,
  tintWhenRunning: true,
  browserNotifications: false,
  reminderType: 'last',
  reminderMin: 0,
  completionAlerts: true,
  weekStart: 'monday',
  defaultPeriod: 'week',
  reviewQuestions: [...DEFAULT_QUESTIONS],
  todoistToken: '',
});

export function builtInTemplates(): TaskTemplate[] {
  const t = (name: string, description: string, items: [string, number, TaskTemplate['items'][0]['priority']][]): TaskTemplate => ({
    id: 'tpl_' + name.toLowerCase().replace(/[^a-z]+/g, '_'),
    name,
    description,
    builtIn: true,
    createdAt: 0,
    items: items.map(([n, e, p]) => ({ name: n, estPomos: e, priority: p, categoryId: null })),
  });
  return [
    t('Daily Presales Activities', 'Routine presales workload for a normal working day.', [
      ['Review inbox & client requests', 1, 'high'],
      ['Update BoQ / RAB in progress', 2, 'high'],
      ['Prepare solution deck updates', 2, 'medium'],
      ['Follow up partners & vendors', 1, 'medium'],
      ['Update CRM / pipeline notes', 1, 'low'],
    ]),
    t('Technical Proposal Preparation', 'From requirement analysis to a submitted technical proposal.', [
      ['Analyse requirements (KAK / TOR)', 2, 'critical'],
      ['Draft solution architecture', 2, 'high'],
      ['Write technical specification', 3, 'high'],
      ['Build BoQ & pricing', 2, 'high'],
      ['Internal review & final formatting', 1, 'medium'],
    ]),
    t('Customer Meeting Preparation', 'Get ready for a first or follow-up customer meeting.', [
      ['Research customer & current situation', 1, 'high'],
      ['Map problems to product capabilities', 1, 'high'],
      ['Prepare deck & demo scenario', 2, 'high'],
      ['Prepare questions & meeting agenda', 1, 'medium'],
    ]),
    t('POC Execution', 'Proof of Concept from site survey to result report.', [
      ['Confirm PoC scope & success criteria', 1, 'critical'],
      ['Site survey & device checklist', 2, 'high'],
      ['Install & configure environment', 3, 'high'],
      ['Run test scenarios & capture evidence', 3, 'high'],
      ['Write PoC result report', 2, 'medium'],
    ]),
    t('Weekly Planning', 'Weekly review and plan for the next week.', [
      ['Review last week focus report', 1, 'medium'],
      ['Review pipeline & deadlines', 1, 'high'],
      ['Set top priorities for the week', 1, 'high'],
      ['Block focus time in the planner', 1, 'medium'],
    ]),
  ];
}

/** Sample data — every record is flagged isSample so it can be shown as such and removed in one click. */
export function sampleData(): Pick<AppData, 'projects' | 'categories' | 'tasks' | 'sessions' | 'records' | 'events'> {
  const now = Date.now();
  const today = todayKey();
  const P = (name: string, color: string, description: string): Project => ({
    id: 'prj_' + name.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
    name, color, description, startDate: addDays(today, -30), deadline: null, status: 'active', createdAt: now, isSample: true,
  });
  const projects = [
    P('Pemkot Padang', '#e07a5f', 'River monitoring BoQ'),
    P('Smart City', '#3d7ea6', 'Smart City solution and BoQ'),
    P('SPPG', '#81b29a', 'SPPG assessment deck'),
    P('The Palace', '#b5838d', 'Jewelry store PoC'),
    P('Kokas', '#6d597a', 'Mall Kota Kasablanka PoC'),
    P('Kodegiri', '#f2a541', 'Kitchen BoQ'),
    P('Tangerang', '#457b9d', 'BoQ for Tangerang'),
    P('EDN', '#2a9d8f', 'Contact center QA mockup'),
  ];
  const pid = (n: string) => projects.find((p) => p.name === n)!.id;
  const C = (name: string, color: string): Category => ({ id: 'cat_' + name.toLowerCase().replace(/[^a-z]+/g, '_'), name, color, isSample: true });
  const categories = [C('BoQ / RAB', '#e76f51'), C('Deck & Presentation', '#2a9d8f'), C('Dashboard & Mockup', '#457b9d'), C('Planning & Documents', '#8d99ae')];
  const cid = (n: string) => categories.find((c) => c.name === n)!.id;

  const rows: [string, string, string, Task['priority'], number][] = [
    ['BoQ Padang5', 'Pemkot Padang', 'BoQ / RAB', 'high', 1],
    ['BoQ Kodegiri - Dapur', 'Kodegiri', 'BoQ / RAB', 'medium', 1],
    ['BoQ Smart City', 'Smart City', 'BoQ / RAB', 'high', 1],
    ['Deck Assessment SPPG', 'SPPG', 'Deck & Presentation', 'high', 1],
    ['Dashboard The Palace', 'The Palace', 'Dashboard & Mockup', 'critical', 1],
    ['Timeline The Palace', 'The Palace', 'Planning & Documents', 'medium', 1],
    ['Checklist The Palace', 'The Palace', 'Planning & Documents', 'medium', 1],
    ['Dashboard Kokas', 'Kokas', 'Dashboard & Mockup', 'high', 1],
    ['Perlengkapan FR Kokas', 'Kokas', 'Planning & Documents', 'medium', 1],
    ['BoQ Tangerang', 'Tangerang', 'BoQ / RAB', 'high', 1],
    ['Mockup EDN', 'EDN', 'Dashboard & Mockup', 'medium', 1],
  ];
  const deadlines = [2, 5, 3, null, 1, 4, 4, 6, 7, 2, 9];
  const tasks: Task[] = rows.map(([name, proj, cat, priority, est], i) => {
    const done = name === 'Deck Assessment SPPG';
    return {
      id: 'tsk_sample_' + (i + 1),
      name, description: '', notes: '', categoryId: cid(cat), projectId: pid(proj), priority,
      status: done ? 'completed' : 'todo',
      deadline: deadlines[i] == null ? null : addDays(today, deadlines[i]!),
      estPomos: est, actPomos: done ? 1 : 0, estMinutesOverride: null,
      plannedDate: today, inInbox: false, order: i, createdAt: now - (11 - i) * 1000,
      completedAt: done ? combine('2026-12-16', '14:52') : null, isSample: true,
    };
  });

  // Sample focus history (clearly flagged). Includes the two SPPG records from 16-Dec-2026.
  const records: FocusRecord[] = [];
  const sessions: PomodoroSession[] = [];
  const add = (day: string, start: string, minutes: number, taskIdx: number, status: 'completed' | 'interrupted') => {
    const t = tasks[taskIdx];
    const s = combine(day, start);
    const sid = uid();
    const rid = uid();
    const proj = projects.find((p) => p.id === t.projectId)!;
    sessions.push({ id: sid, mode: 'pomodoro', taskId: t.id, taskName: t.name, projectId: proj.id, projectName: proj.name, startedAt: s, endedAt: s + minutes * 60000, plannedSec: 1500, actualSec: minutes * 60, status, focusRecordId: rid, isSample: true });
    records.push({ id: rid, date: day, start: s, end: s + minutes * 60000, taskId: t.id, taskName: t.name, projectId: proj.id, projectName: proj.name, categoryId: t.categoryId, minutes, status, notes: '', source: 'timer', sessionId: sid, isSample: true });
  };
  // deterministic history over the previous two weeks (before today)
  const plan: [number, string, number, number][] = [
    [-14, '09:10', 25, 0], [-14, '09:40', 25, 0], [-13, '10:00', 25, 2], [-13, '13:30', 18, 9],
    [-12, '08:45', 25, 4], [-12, '09:15', 25, 4], [-12, '14:00', 25, 7], [-11, '10:20', 25, 2],
    [-10, '09:00', 25, 9], [-10, '09:30', 25, 9], [-10, '10:00', 12, 1], [-8, '13:00', 25, 10],
    [-7, '09:05', 25, 5], [-7, '09:35', 25, 6], [-7, '15:10', 20, 8], [-6, '10:00', 25, 7],
    [-4, '09:20', 25, 0], [-4, '10:40', 25, 2], [-3, '08:50', 25, 4], [-3, '09:20', 25, 4], [-3, '13:15', 15, 10],
    [-2, '10:05', 25, 9], [-1, '11:00', 25, 1],
  ];
  for (const [off, st, min, idx] of plan) {
    const day = addDays(today, off);
    if (day === '2026-12-16') continue;
    add(day, st, min, idx, min >= 25 ? 'completed' : 'interrupted');
  }
  if ('2026-12-16' < today) {
    add('2026-12-16', '13:19', 18, 3, 'interrupted');
    add('2026-12-16', '14:44', 7, 3, 'interrupted');
  }
  records.sort((a, b) => b.start - a.start);
  return { projects, categories, tasks, sessions, records, events: [
    { id: uid(), date: today, start: '13:00', end: '14:00', title: 'Internal sync (sample)', kind: 'meeting', notes: '' },
  ] };
}

export function freshData(withSample = true): AppData {
  const s = withSample ? sampleData() : { projects: [], categories: [], tasks: [], sessions: [], records: [], events: [] };
  return {
    version: DATA_VERSION,
    ...s,
    templates: builtInTemplates(),
    reviews: [],
    webhooks: [],
    webhookLogs: [],
    notifications: [],
    settings: defaultSettings(),
    meta: { currentTaskId: s.tasks[0]?.id ?? null, accessDays: [dateKey()], seededAt: withSample ? Date.now() : null },
  };
}
