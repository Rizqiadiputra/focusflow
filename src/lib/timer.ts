// ───────────────────────── Timer engine ─────────────────────────
// Timestamp-based: remaining time is always derived from wall-clock timestamps,
// so it stays correct across tab switches, throttled intervals, sleep and refresh.
// State lives in localStorage so every FocusFlow window (incl. the small window) shares it.

import { useSyncExternalStore } from 'react';
import type { FocusRecord, PomodoroSession, TimerMode, TimerState } from '../types';
import { store } from './store';
import { emitEvent, pushNotification, browserNotify, toast } from './services';
import { playAlarm, setFocusSound, unlockAudio } from './sound';
import { dateKey, fmtCountdown, uid } from './time';
import { updateTask } from './actions';

const KEY = 'focusflow:timer:v1';
const MIN_RECORD_MS = 60_000; // interrupted sessions under 1 minute are discarded

export const MODE_LABEL: Record<TimerMode, string> = { pomodoro: 'Pomodoro', short: 'Short Break', long: 'Long Break' };

function durationFor(mode: TimerMode): number {
  const s = store.get().settings;
  const m = mode === 'pomodoro' ? s.pomodoroMin : mode === 'short' ? s.shortMin : s.longMin;
  return Math.max(1, m) * 60_000;
}

function initial(): TimerState {
  return {
    mode: 'pomodoro', status: 'idle', durationMs: durationFor('pomodoro'), startedAt: null, segmentStart: null,
    accumulatedMs: 0, runId: null, sessionId: null, taskId: null, pomoCount: 0, sessionNumber: 1, sessionDay: dateKey(),
    remindersSent: 0, consecutiveOnTask: 0, lastTaskId: null,
  };
}

function load(): TimerState {
  try {
    const s = localStorage.getItem(KEY);
    if (s) return { ...initial(), ...JSON.parse(s) };
  } catch { /* ignore */ }
  return initial();
}

let state: TimerState = load();
const listeners = new Set<() => void>();

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ }
}
function setState(patch: Partial<TimerState>) {
  state = { ...state, ...patch };
  save();
  listeners.forEach((l) => l());
}

window.addEventListener('storage', (e) => {
  if (e.key === KEY && e.newValue) {
    try { state = { ...initial(), ...JSON.parse(e.newValue) }; listeners.forEach((l) => l()); } catch { /* ignore */ }
  }
});

export const elapsedMs = (s: TimerState, now = Date.now()) => s.accumulatedMs + (s.status === 'running' && s.segmentStart ? now - s.segmentStart : 0);
export const remainingMs = (s: TimerState, now = Date.now()) => Math.max(0, s.durationMs - elapsedMs(s, now));
/** Wall-clock moment the current run ends (or ended), for sleep-safe completion. */
const endsAt = (s: TimerState) => (s.segmentStart ?? Date.now()) + (s.durationMs - s.accumulatedMs);

export function useTimer(): TimerState {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => state);
}
export const getTimer = () => state;

// ───── session bookkeeping ─────
function snapshotTask(taskId: string | null) {
  const d = store.get();
  const t = d.tasks.find((x) => x.id === taskId) || null;
  const p = t ? d.projects.find((x) => x.id === t.projectId) || null : null;
  return { t, p };
}

function openSession(): { sessionId: string } {
  const taskId = store.get().meta.currentTaskId;
  const { t, p } = snapshotTask(taskId);
  const now = Date.now();
  const sessionId = uid();
  const recordId = uid();
  const session: PomodoroSession = {
    id: sessionId, mode: 'pomodoro', taskId: t?.id ?? null, taskName: t?.name ?? 'No task', projectId: p?.id ?? null,
    projectName: p?.name ?? '', startedAt: now, endedAt: null, plannedSec: state.durationMs / 1000, actualSec: 0,
    status: 'in_progress', focusRecordId: recordId,
  };
  const record: FocusRecord = {
    id: recordId, date: dateKey(now), start: now, end: now, taskId: session.taskId, taskName: session.taskName,
    projectId: session.projectId, projectName: session.projectName, categoryId: t?.categoryId ?? null, minutes: 0,
    status: 'in_progress', notes: '', source: 'timer', sessionId,
  };
  store.set((d) => ({
    ...d,
    sessions: [session, ...d.sessions],
    records: [record, ...d.records],
    tasks: t && t.status === 'todo' ? d.tasks.map((x) => (x.id === t.id ? { ...x, status: 'in_progress' } : x)) : d.tasks,
  }), { immediate: true });
  emitEvent('session.started', { sessionId, task: session.taskName, project: session.projectName, plannedMinutes: session.plannedSec / 60 });
  return { sessionId };
}

/** Close the open session. Returns true when something was recorded. */
function closeSession(status: 'completed' | 'interrupted' | 'skipped', endTs: number, focusMs: number): boolean {
  const sid = state.sessionId;
  if (!sid) return false;
  const d = store.get();
  const s = d.sessions.find((x) => x.id === sid);
  if (!s || s.status !== 'in_progress') return false; // already closed (other window)
  const keep = status === 'completed' || focusMs >= MIN_RECORD_MS;
  const minutes = Math.max(1, Math.round(focusMs / 60000));
  store.set((dd) => {
    if (!keep) {
      return { ...dd, sessions: dd.sessions.filter((x) => x.id !== sid), records: dd.records.filter((r) => r.sessionId !== sid) };
    }
    return {
      ...dd,
      sessions: dd.sessions.map((x) => (x.id === sid ? { ...x, endedAt: endTs, actualSec: Math.round(focusMs / 1000), status } : x)),
      records: dd.records.map((r) => (r.sessionId === sid ? { ...r, end: endTs, minutes, status: status === 'skipped' ? 'interrupted' : status } : r)),
    };
  }, { immediate: true });
  if (keep) emitEvent('session.ended', { sessionId: sid, status, task: s.taskName, project: s.projectName, focusMinutes: minutes });
  return keep;
}

// ───── controls ─────
export function start() {
  unlockAudio();
  const now = Date.now();
  if (state.status === 'running') return;
  if (state.status === 'paused') {
    setState({ status: 'running', segmentStart: now });
    return;
  }
  const patch: Partial<TimerState> = { status: 'running', startedAt: now, segmentStart: now, accumulatedMs: 0, runId: uid(), remindersSent: 0, durationMs: durationFor(state.mode) };
  if (state.mode === 'pomodoro') {
    state = { ...state, ...patch };
    const { sessionId } = openSession();
    patch.sessionId = sessionId;
    patch.taskId = store.get().meta.currentTaskId;
  }
  setState(patch);
}

export function pause() {
  if (state.status !== 'running') return;
  setState({ status: 'paused', accumulatedMs: elapsedMs(state), segmentStart: null });
}

export function toggle() {
  if (state.status === 'running') pause();
  else start();
}

/** Stop the run without completing it. A focus run ≥ 1 min is kept as "interrupted". */
export function reset() {
  if (state.mode === 'pomodoro' && state.sessionId) closeSession('interrupted', Date.now(), elapsedMs(state));
  setState({ status: 'idle', startedAt: null, segmentStart: null, accumulatedMs: 0, runId: null, sessionId: null, durationMs: durationFor(state.mode), remindersSent: 0 });
}

export function switchMode(mode: TimerMode) {
  if (state.mode === 'pomodoro' && state.sessionId) closeSession('interrupted', Date.now(), elapsedMs(state));
  setState({ mode, status: 'idle', startedAt: null, segmentStart: null, accumulatedMs: 0, runId: null, sessionId: null, durationMs: durationFor(mode), remindersSent: 0 });
}

function nextMode(afterPomodoro: boolean, count: number): TimerMode {
  if (!afterPomodoro) return 'pomodoro';
  const interval = Math.max(1, store.get().settings.longBreakInterval);
  return count % interval === 0 ? 'long' : 'short';
}

export function skip() {
  const wasPomo = state.mode === 'pomodoro';
  if (wasPomo && state.sessionId) closeSession('skipped', Date.now(), elapsedMs(state));
  const mode = nextMode(wasPomo, state.pomoCount + (wasPomo ? 1 : 0));
  // skipping does not count as a completed pomodoro; the cycle position still advances to a break
  setState({ mode, status: 'idle', startedAt: null, segmentStart: null, accumulatedMs: 0, runId: null, sessionId: null, durationMs: durationFor(mode), remindersSent: 0 });
}

function complete(endTs: number) {
  const s = store.get().settings;
  const wasPomo = state.mode === 'pomodoro';
  let count = state.pomoCount;
  let consecutive = state.consecutiveOnTask;
  if (wasPomo) {
    const taskId = state.taskId;
    closeSession('completed', endTs, state.durationMs);
    count += 1;
    const t = store.get().tasks.find((x) => x.id === taskId);
    if (t) {
      const act = t.actPomos + 1;
      updateTask(t.id, { actPomos: act, ...(s.autoCheckTasks && act >= t.estPomos && t.estPomos > 0 ? { status: 'completed' } : {}) });
      consecutive = state.lastTaskId === t.id ? consecutive + 1 : 1;
      if (consecutive > 0 && consecutive % 2 === 0) {
        toast({ title: `${consecutive} sessions on "${t.name}"`, body: 'Good moment to evaluate progress — mark it done, adjust the estimate, or keep going.', tone: 'info' }, 12000);
      } else if (act >= t.estPomos && t.estPomos > 0 && !s.autoCheckTasks) {
        toast({ title: 'Estimate reached', body: `"${t.name}" reached ${act}/${t.estPomos}. Update the estimate or mark it done.`, tone: 'info' }, 9000);
      }
    }
    emitEvent('pomodoro.completed', { task: t?.name ?? null, count, focusMinutes: Math.round(state.durationMs / 60000) });
  }
  const mode = nextMode(wasPomo, count);
  const title = wasPomo ? 'Pomodoro complete' : 'Break is over';
  const body = wasPomo ? `Time for a ${mode === 'long' ? 'long' : 'short'} break.` : 'Ready to focus again?';
  if (s.completionAlerts) {
    pushNotification('session', title, body, { browser: true });
  }
  playAlarm(s);
  const autoRun = wasPomo ? s.autoStartBreaks : s.autoStartPomodoros;
  const now = Date.now();
  setState({
    mode, status: 'idle', startedAt: null, segmentStart: null, accumulatedMs: 0, runId: null, sessionId: null,
    durationMs: durationFor(mode), pomoCount: count, remindersSent: 0, consecutiveOnTask: consecutive,
    lastTaskId: wasPomo ? state.taskId : state.lastTaskId,
  });
  if (autoRun) start();
  void now;
}

// ───── engine loop (one per window; completion is guarded by a lock) ─────
function tickEngine() {
  const s = state;
  const settings = store.get().settings;
  setFocusSound(settings.focusSound, settings.focusVolume, s.status === 'running' && s.mode === 'pomodoro');
  if (s.status !== 'running') return;
  const now = Date.now();
  const rem = remainingMs(s, now);
  // reminders
  if (settings.reminderMin > 0 && rem > 0) {
    const N = settings.reminderMin * 60_000;
    if (settings.reminderType === 'last' && rem <= N && s.remindersSent === 0) {
      setState({ remindersSent: 1 });
      browserNotify(`${settings.reminderMin} min left`, `${MODE_LABEL[s.mode]} ends at ${new Date(now + rem).toTimeString().slice(0, 5)}`);
      toast({ title: `${settings.reminderMin} min left in ${MODE_LABEL[s.mode]}` });
      playAlarm(settings, 1);
    } else if (settings.reminderType === 'every') {
      const due = Math.floor(elapsedMs(s, now) / N);
      if (due > s.remindersSent) {
        setState({ remindersSent: due });
        toast({ title: `${fmtCountdown(rem)} remaining`, body: MODE_LABEL[s.mode] });
        browserNotify(`${fmtCountdown(rem)} remaining`, MODE_LABEL[s.mode]);
      }
    }
  }
  if (rem <= 0) {
    const runId = s.runId;
    const finish = () => {
      // re-read shared state: another window may already have completed this run
      state = load();
      if (state.runId === runId && state.status === 'running' && remainingMs(state) <= 0) {
        store.reloadFromLocal();
        complete(Math.min(endsAt(state), Date.now()));
      }
    };
    const locks = (navigator as any).locks;
    if (locks?.request) locks.request('focusflow-timer', finish).catch(finish);
    else finish();
  }
}

let engineStarted = false;
export function startEngine() {
  if (engineStarted) return;
  engineStarted = true;
  window.setInterval(tickEngine, 500);
  document.addEventListener('visibilitychange', tickEngine);
  window.addEventListener('focus', tickEngine);
  tickEngine();
}

/** Apply new durations from settings to an idle timer. */
export function syncDurations() {
  if (state.status === 'idle') setState({ durationMs: durationFor(state.mode) });
}

/** Session number shown as "#N": completed pomodoros today + 1. */
export function sessionNumberToday(): number {
  const today = dateKey();
  return store.get().sessions.filter((x) => x.mode === 'pomodoro' && x.status === 'completed' && dateKey(x.startedAt) === today).length + 1;
}

/** If the app was closed while a pomodoro was open and the run no longer exists, close orphaned records. */
export function repairOrphans() {
  const d = store.get();
  const open = d.sessions.filter((x) => x.status === 'in_progress' && x.id !== state.sessionId);
  if (!open.length) return;
  store.set((dd) => ({
    ...dd,
    sessions: dd.sessions.flatMap((x) => (open.some((o) => o.id === x.id) ? (x.actualSec >= 60 ? [{ ...x, status: 'interrupted' as const, endedAt: x.endedAt ?? x.startedAt + x.actualSec * 1000 }] : []) : [x])),
    records: dd.records.filter((r) => !(r.status === 'in_progress' && open.some((o) => o.id === r.sessionId))),
  }));
}
