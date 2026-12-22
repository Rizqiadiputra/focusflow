// Every metric is computed from stored records — nothing is estimated or invented,
// except values that are explicitly labelled "estimated" (finish time).
import type { AppData, FocusRecord, Task, TimerState } from '../types';
import { addDays, dateKey, parseKey, rangeKeys, todayKey, weekStartOf } from './time';
import { elapsedMs, remainingMs } from './timer';

export const countable = (r: FocusRecord) => r.status !== 'in_progress';

export function recordsIn(d: AppData, from: string, to: string, projectId?: string | null) {
  return d.records.filter((r) => countable(r) && r.date >= from && r.date <= to && (projectId === undefined || projectId === 'all' || r.projectId === projectId));
}

export function minutesByDay(d: AppData, from: string, to: string): Map<string, number> {
  const m = new Map<string, number>();
  for (const k of rangeKeys(from, to)) m.set(k, 0);
  for (const r of recordsIn(d, from, to)) m.set(r.date, (m.get(r.date) || 0) + r.minutes);
  return m;
}

export const sumMinutes = (rs: FocusRecord[]) => rs.reduce((s, r) => s + r.minutes, 0);

export function completedPomosOn(d: AppData, day: string) {
  return d.sessions.filter((s) => s.mode === 'pomodoro' && s.status === 'completed' && dateKey(s.startedAt) === day).length;
}
export function completedPomosIn(d: AppData, from: string, to: string) {
  return d.sessions.filter((s) => s.mode === 'pomodoro' && s.status === 'completed' && dateKey(s.startedAt) >= from && dateKey(s.startedAt) <= to).length;
}

export function tasksCompletedOn(d: AppData, from: string, to = from) {
  return d.tasks.filter((t) => t.completedAt && dateKey(t.completedAt) >= from && dateKey(t.completedAt) <= to);
}

export const estMinutes = (t: Task, pomoMin: number) => t.estMinutesOverride ?? t.estPomos * pomoMin;

export function taskActualMinutes(d: AppData, taskId: string) {
  return sumMinutes(d.records.filter((r) => countable(r) && r.taskId === taskId));
}

export function dayTasks(d: AppData, day: string) {
  return d.tasks.filter((t) => t.plannedDate === day && !t.inInbox);
}

/** Planned focus for a set of days = estimates of tasks planned on those days. */
export function plannedMinutes(d: AppData, from: string, to: string) {
  return d.tasks.filter((t) => t.plannedDate && t.plannedDate >= from && t.plannedDate <= to).reduce((s, t) => s + estMinutes(t, d.settings.pomodoroMin), 0);
}

export interface DayScore { score: number | null; parts: { label: string; value: number; weight: number }[] }

/**
 * Productivity score (0–100) for one day, transparent formula:
 *  50% Pomodoro target achievement (completed ÷ daily target, capped at 100%)
 *  30% Task completion (completed ÷ tasks planned for the day)
 *  20% Focus vs plan (actual focus minutes ÷ planned minutes, capped at 100%)
 * Parts with no data are left out and the rest re-weighted. No data at all → null.
 */
export function dayScore(d: AppData, day: string): DayScore {
  const parts: DayScore['parts'] = [];
  const pomos = completedPomosOn(d, day);
  const target = d.settings.dailyTargetPomos;
  const planned = dayTasks(d, day);
  const focus = sumMinutes(recordsIn(d, day, day));
  const plan = plannedMinutes(d, day, day);
  if (target > 0 && (pomos > 0 || planned.length > 0)) parts.push({ label: 'Pomodoro target', value: Math.min(1, pomos / target), weight: 0.5 });
  if (planned.length) parts.push({ label: 'Tasks completed', value: planned.filter((t) => t.status === 'completed').length / planned.length, weight: 0.3 });
  if (plan > 0) parts.push({ label: 'Focus vs plan', value: Math.min(1, focus / plan), weight: 0.2 });
  if (!parts.length) return { score: null, parts };
  const w = parts.reduce((s, p) => s + p.weight, 0);
  return { score: Math.round((parts.reduce((s, p) => s + p.value * p.weight, 0) / w) * 100), parts };
}

export function focusDays(d: AppData): Set<string> {
  const s = new Set<string>();
  for (const r of d.records) if (countable(r) && r.minutes > 0) s.add(r.date);
  return s;
}

export function streaks(d: AppData) {
  const days = focusDays(d);
  const today = todayKey();
  let cur = 0;
  let k = days.has(today) ? today : addDays(today, -1);
  while (days.has(k)) { cur++; k = addDays(k, -1); }
  const sorted = [...days].sort();
  let longest = 0;
  let run = 0;
  let prev = '';
  for (const day of sorted) {
    run = prev && addDays(prev, 1) === day ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = day;
  }
  return { current: cur, longest };
}

// ───── finish-at estimate (like Pomofocus "Finish At") ─────
export function workload(d: AppData, tasks: Task[], timer: TimerState, now = Date.now()) {
  const s = d.settings;
  const open = tasks.filter((t) => t.status !== 'completed');
  const totalEst = tasks.reduce((a, t) => a + t.estPomos, 0);
  const totalAct = tasks.reduce((a, t) => a + t.actPomos, 0);
  const remainingPomos = open.reduce((a, t) => a + Math.max(0, t.estPomos - t.actPomos), 0);
  const interval = Math.max(1, s.longBreakInterval);
  const brk = (n: number) => (n % interval === 0 ? s.longMin : s.shortMin) * 60_000;
  const active = timer.status !== 'idle' || timer.accumulatedMs > 0;
  let pomosLeft = remainingPomos;
  let ms = 0;
  let count = timer.pomoCount;
  let remFocusMs = 0;
  if (active) {
    ms += remainingMs(timer, now);
    if (timer.mode === 'pomodoro') {
      remFocusMs += remainingMs(timer, now);
      count += 1;
      pomosLeft = Math.max(0, pomosLeft - 1);
      if (pomosLeft > 0) ms += brk(count);
    }
  }
  remFocusMs += pomosLeft * s.pomodoroMin * 60_000;
  while (pomosLeft > 0) {
    ms += s.pomodoroMin * 60_000;
    count += 1;
    pomosLeft -= 1;
    if (pomosLeft > 0) ms += brk(count);
  }
  return {
    totalEst, totalAct, remainingPomos,
    estFocusMin: tasks.reduce((a, t) => a + estMinutes(t, s.pomodoroMin), 0),
    remainingFocusMin: Math.round(remFocusMs / 60000),
    finishAt: ms > 0 ? now + ms : null,
    hoursNeeded: ms / 3_600_000,
    elapsedNow: elapsedMs(timer, now),
  };
}

// ───── grouping helpers for reports / analytics ─────
export function groupMinutes<K extends string>(rs: FocusRecord[], key: (r: FocusRecord) => K) {
  const m = new Map<K, number>();
  for (const r of rs) m.set(key(r), (m.get(key(r)) || 0) + r.minutes);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

export function monthBuckets(d: AppData, year: number) {
  const out: { label: string; minutes: number; key: string }[] = [];
  for (let m = 0; m < 12; m++) {
    const from = dateKey(new Date(year, m, 1));
    const to = dateKey(new Date(year, m + 1, 0));
    out.push({ key: from, label: new Date(year, m, 1).toLocaleDateString(undefined, { month: 'short' }), minutes: sumMinutes(recordsIn(d, from, to)) });
  }
  return out;
}

export function weekBuckets(d: AppData, weekStart: 'monday' | 'sunday') {
  const m = new Map<string, number>();
  for (const r of d.records) if (countable(r)) {
    const w = weekStartOf(r.date, weekStart);
    m.set(w, (m.get(w) || 0) + r.minutes);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

export function sessionsByTask(d: AppData, from?: string, to?: string) {
  const m = new Map<string, { name: string; count: number }>();
  for (const s of d.sessions) {
    if (s.mode !== 'pomodoro' || s.status !== 'completed') continue;
    const k = dateKey(s.startedAt);
    if (from && (k < from || k > to!)) continue;
    const key = s.taskId || s.taskName;
    const cur = m.get(key) || { name: s.taskName, count: 0 };
    cur.count++;
    m.set(key, cur);
  }
  return [...m.values()].sort((a, b) => b.count - a.count);
}

export const isOverdue = (t: Task) => !!t.deadline && t.status !== 'completed' && t.deadline < todayKey();
export const isDueSoon = (t: Task, days = 3) => !!t.deadline && t.status !== 'completed' && t.deadline >= todayKey() && t.deadline <= addDays(todayKey(), days);
export const daysBetween = (a: string, b: string) => Math.round((parseKey(b).getTime() - parseKey(a).getTime()) / 86_400_000);
