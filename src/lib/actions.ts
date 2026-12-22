// All data mutations. UI components call these; they never edit state directly.
import type { AppData, Category, DailyReview, FocusRecord, PlannerEvent, Priority, Project, Task, TaskTemplate, UserSettings, WebhookConfig } from '../types';
import { store } from './store';
import { emitEvent, pushNotification } from './services';
import { dateKey, todayKey, uid } from './time';
import { freshData, sampleData } from './seed';

const set = store.set;

// ───── tasks ─────
export function newTask(partial: Partial<Task> = {}): Task {
  const d = store.get();
  const maxOrder = d.tasks.reduce((m, t) => Math.max(m, t.order), 0);
  return {
    id: uid(), name: '', description: '', notes: '', categoryId: null, projectId: null,
    priority: 'medium', status: 'todo', deadline: null, estPomos: 1, actPomos: 0,
    estMinutesOverride: null, plannedDate: todayKey(), inInbox: false, order: maxOrder + 1,
    createdAt: Date.now(), completedAt: null, ...partial,
  };
}

export function validateTask(t: Partial<Task>): string | null {
  if (!t.name || !t.name.trim()) return 'Task name is required.';
  if (t.name.trim().length > 200) return 'Task name must be under 200 characters.';
  if (t.estPomos != null && (t.estPomos < 0 || t.estPomos > 99 || !Number.isFinite(t.estPomos))) return 'Estimate must be between 0 and 99.';
  if (t.deadline && !/^\d{4}-\d{2}-\d{2}$/.test(t.deadline)) return 'Deadline must be a valid date.';
  return null;
}

export function addTask(partial: Partial<Task>): Task | null {
  const t = newTask({ ...partial, name: (partial.name || '').trim() });
  const err = validateTask(t);
  if (err) { pushNotification('system', 'Task not saved', err, { browser: false }); return null; }
  set((d) => ({ ...d, tasks: [...d.tasks, t], meta: { ...d.meta, currentTaskId: d.meta.currentTaskId ?? (t.inInbox ? null : t.id) } }));
  emitEvent('task.created', taskPayload(t));
  return t;
}

export function updateTask(id: string, patch: Partial<Task>) {
  let completedNow: Task | null = null;
  set((d) => ({
    ...d,
    tasks: d.tasks.map((t) => {
      if (t.id !== id) return t;
      const next = { ...t, ...patch };
      if (patch.name !== undefined) next.name = patch.name.trim() || t.name;
      if (patch.status && patch.status !== t.status) {
        if (patch.status === 'completed') { next.completedAt = Date.now(); completedNow = next; }
        else next.completedAt = null;
      }
      return next;
    }),
  }));
  if (completedNow) emitEvent('task.completed', taskPayload(completedNow));
}

export function toggleComplete(id: string) {
  const t = store.get().tasks.find((x) => x.id === id);
  if (!t) return;
  updateTask(id, { status: t.status === 'completed' ? 'todo' : 'completed' });
}

export function deleteTask(id: string) {
  // Historical sessions and focus records keep their snapshot names; only the link is cleared.
  set((d) => ({
    ...d,
    tasks: d.tasks.filter((t) => t.id !== id),
    meta: { ...d.meta, currentTaskId: d.meta.currentTaskId === id ? null : d.meta.currentTaskId },
  }));
}

export function duplicateTask(id: string) {
  const t = store.get().tasks.find((x) => x.id === id);
  if (!t) return;
  const copy = newTask({ ...t, id: uid(), name: t.name + ' (copy)', actPomos: 0, status: 'todo', completedAt: null, createdAt: Date.now(), externalId: undefined, isSample: false });
  set((d) => {
    const tasks = [...d.tasks];
    const idx = tasks.findIndex((x) => x.id === id);
    copy.order = t.order + 0.5;
    tasks.splice(idx + 1, 0, copy);
    return { ...d, tasks: renumber(tasks) };
  });
}

function renumber(tasks: Task[]): Task[] {
  const sorted = [...tasks].sort((a, b) => a.order - b.order);
  const map = new Map(sorted.map((t, i) => [t.id, i]));
  return tasks.map((t) => (t.order === map.get(t.id) ? t : { ...t, order: map.get(t.id)! }));
}

/** Move task `id` to sit before `beforeId` (or to the end when null), within the given visible list. */
export function reorderTask(id: string, beforeId: string | null, visibleIds: string[]) {
  const ids = visibleIds.filter((x) => x !== id);
  const at = beforeId ? ids.indexOf(beforeId) : ids.length;
  ids.splice(at < 0 ? ids.length : at, 0, id);
  set((d) => {
    const orders = ids.map((x) => d.tasks.find((t) => t.id === x)!.order).sort((a, b) => a - b);
    const newOrder = new Map(ids.map((x, i) => [x, orders[i]]));
    return { ...d, tasks: d.tasks.map((t) => (newOrder.has(t.id) && newOrder.get(t.id) !== t.order ? { ...t, order: newOrder.get(t.id)! } : t)) };
  });
}

export function moveTask(id: string, dir: -1 | 1, visibleIds: string[]) {
  const i = visibleIds.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= visibleIds.length) return;
  const before = dir === -1 ? visibleIds[j] : visibleIds[j + 1] ?? null;
  reorderTask(id, before, visibleIds);
}

export function setCurrentTask(id: string | null) {
  set((d) => ({ ...d, meta: { ...d.meta, currentTaskId: id } }));
}

export function changeEstimate(id: string, delta: number) {
  const t = store.get().tasks.find((x) => x.id === id);
  if (!t) return;
  updateTask(id, { estPomos: Math.max(0, Math.min(99, t.estPomos + delta)) });
}

/** Reset Checklist: unchecks today's tasks and clears actual counters. Session history is untouched. */
export function resetChecklist(day: string) {
  set((d) => ({
    ...d,
    tasks: d.tasks.map((t) => (t.plannedDate === day ? { ...t, actPomos: 0, status: t.status === 'completed' ? 'todo' : t.status, completedAt: null } : t)),
  }));
}
export function clearFinished(day: string) {
  set((d) => ({ ...d, tasks: d.tasks.map((t) => (t.plannedDate === day && t.status === 'completed' ? { ...t, plannedDate: null } : t)) }));
}
export function clearActPomos(day: string) {
  set((d) => ({ ...d, tasks: d.tasks.map((t) => (t.plannedDate === day ? { ...t, actPomos: 0 } : t)) }));
}
export function scheduleTask(id: string, day: string | null) {
  updateTask(id, { plannedDate: day, inInbox: false });
}
export function pullPending(day: string) {
  set((d) => ({ ...d, tasks: d.tasks.map((t) => (t.plannedDate && t.plannedDate < day && t.status !== 'completed' ? { ...t, plannedDate: day } : t)) }));
}

export function taskPayload(t: Task) {
  const d = store.get();
  return {
    id: t.id, name: t.name, status: t.status, priority: t.priority, deadline: t.deadline,
    estPomos: t.estPomos, actPomos: t.actPomos,
    project: d.projects.find((p) => p.id === t.projectId)?.name ?? null,
    category: d.categories.find((c) => c.id === t.categoryId)?.name ?? null,
  };
}

// ───── projects & categories ─────
export function saveProject(p: Partial<Project> & { name: string }): string | null {
  if (!p.name.trim()) return 'Project name is required.';
  if (p.deadline && p.startDate && p.deadline < p.startDate) return 'Deadline cannot be before the start date.';
  set((d) => {
    if (p.id && d.projects.some((x) => x.id === p.id)) return { ...d, projects: d.projects.map((x) => (x.id === p.id ? { ...x, ...p, name: p.name.trim() } : x)) };
    const np: Project = { id: uid(), description: '', color: '#3d7ea6', startDate: dateKey(), deadline: null, status: 'active', createdAt: Date.now(), ...p, name: p.name.trim() };
    return { ...d, projects: [...d.projects, np] };
  });
  return null;
}
export function deleteProject(id: string) {
  set((d) => ({ ...d, projects: d.projects.filter((p) => p.id !== id), tasks: d.tasks.map((t) => (t.projectId === id ? { ...t, projectId: null } : t)) }));
}
export function saveCategory(c: Partial<Category> & { name: string }): string | null {
  if (!c.name.trim()) return 'Category name is required.';
  set((d) => {
    if (c.id && d.categories.some((x) => x.id === c.id)) return { ...d, categories: d.categories.map((x) => (x.id === c.id ? { ...x, ...c } : x)) };
    return { ...d, categories: [...d.categories, { id: uid(), color: '#8d99ae', ...c, name: c.name.trim() }] };
  });
  return null;
}
export function deleteCategory(id: string) {
  set((d) => ({ ...d, categories: d.categories.filter((c) => c.id !== id), tasks: d.tasks.map((t) => (t.categoryId === id ? { ...t, categoryId: null } : t)) }));
}

// ───── focus records ─────
export interface RecordInput { id?: string; date: string; startHM: string; endHM: string; taskId: string | null; taskName: string; projectId: string | null; minutes: number; notes?: string }

export function validateRecord(r: RecordInput): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) return 'Date is required.';
  if (r.date > todayKey()) return 'Focus time cannot be recorded in the future.';
  if (!r.taskName.trim()) return 'Task name is required.';
  if (!Number.isFinite(r.minutes) || r.minutes <= 0) return 'Minutes must be greater than 0.';
  if (r.minutes > 24 * 60) return 'Minutes cannot exceed 24 hours.';
  if (r.startHM && r.endHM) {
    if (r.endHM <= r.startHM) return 'End time must be after start time.';
  }
  return null;
}

export function saveRecord(r: RecordInput): string | null {
  const err = validateRecord(r);
  if (err) return err;
  const d = store.get();
  const [sh, sm] = (r.startHM || '00:00').split(':').map(Number);
  const [y, mo, da] = r.date.split('-').map(Number);
  const start = new Date(y, mo - 1, da, sh || 0, sm || 0).getTime();
  const end = r.endHM ? new Date(y, mo - 1, da, ...(r.endHM.split(':').map(Number) as [number, number])).getTime() : start + r.minutes * 60000;
  const proj = d.projects.find((p) => p.id === r.projectId);
  const task = r.taskId ? d.tasks.find((t) => t.id === r.taskId) : d.tasks.find((t) => t.name.toLowerCase() === r.taskName.trim().toLowerCase());
  // overlap check with other records on the same day
  const overlap = d.records.find((x) => x.id !== r.id && x.status !== 'in_progress' && x.start < end && start < x.end && r.startHM);
  if (overlap) return `This time overlaps with "${overlap.taskName}" (${new Date(overlap.start).toTimeString().slice(0, 5)}–${new Date(overlap.end).toTimeString().slice(0, 5)}).`;
  const rec: FocusRecord = {
    id: r.id || uid(), date: r.date, start, end,
    taskId: task?.id ?? null, taskName: r.taskName.trim(), projectId: proj?.id ?? null, projectName: proj?.name ?? '',
    categoryId: task?.categoryId ?? null, minutes: Math.round(r.minutes), status: 'completed', notes: r.notes || '',
    source: 'manual', sessionId: null,
  };
  set((dd) => {
    const exists = dd.records.find((x) => x.id === rec.id);
    if (exists) return { ...dd, records: dd.records.map((x) => (x.id === rec.id ? { ...x, ...rec, source: x.source, sessionId: x.sessionId, status: x.status === 'in_progress' ? 'completed' : x.status, isSample: x.isSample } : x)) };
    return { ...dd, records: [rec, ...dd.records] };
  });
  return null;
}
export function deleteRecord(id: string) {
  set((d) => ({ ...d, records: d.records.filter((r) => r.id !== id) }));
}

// ───── planner events ─────
export function saveEvent(e: Partial<PlannerEvent> & { title: string; date: string; start: string; end: string }): string | null {
  if (!e.title.trim()) return 'Title is required.';
  if (!e.start || !e.end || e.end <= e.start) return 'End time must be after start time.';
  set((d) => {
    if (e.id && d.events.some((x) => x.id === e.id)) return { ...d, events: d.events.map((x) => (x.id === e.id ? { ...x, ...e } : x)) };
    return { ...d, events: [...d.events, { id: uid(), kind: 'meeting', notes: '', ...e, title: e.title.trim() }] };
  });
  return null;
}
export function deleteEvent(id: string) {
  set((d) => ({ ...d, events: d.events.filter((x) => x.id !== id) }));
}

// ───── templates ─────
export function saveTemplate(t: Partial<TaskTemplate> & { name: string; items: TaskTemplate['items'] }): string | null {
  if (!t.name.trim()) return 'Template name is required.';
  const items = t.items.filter((i) => i.name.trim());
  if (!items.length) return 'Add at least one task to the template.';
  set((d) => {
    if (t.id && d.templates.some((x) => x.id === t.id)) return { ...d, templates: d.templates.map((x) => (x.id === t.id ? { ...x, ...t, items } : x)) };
    return { ...d, templates: [...d.templates, { id: uid(), description: '', builtIn: false, createdAt: Date.now(), ...t, items, name: t.name.trim() }] };
  });
  return null;
}
export function duplicateTemplate(id: string) {
  const t = store.get().templates.find((x) => x.id === id);
  if (!t) return;
  set((d) => ({ ...d, templates: [...d.templates, { ...t, id: uid(), name: t.name + ' (copy)', builtIn: false, createdAt: Date.now(), items: t.items.map((i) => ({ ...i })) }] }));
}
export function deleteTemplate(id: string) {
  set((d) => ({ ...d, templates: d.templates.filter((x) => x.id !== id) }));
}
export function applyTemplate(id: string, day: string, projectId: string | null) {
  const t = store.get().templates.find((x) => x.id === id);
  if (!t) return 0;
  const base = store.get().tasks.reduce((m, x) => Math.max(m, x.order), 0);
  const created = t.items.map((i, k) => newTask({ name: i.name, estPomos: i.estPomos, priority: i.priority, categoryId: i.categoryId, projectId, plannedDate: day, order: base + k + 1 }));
  set((d) => ({ ...d, tasks: [...d.tasks, ...created] }));
  created.forEach((c) => emitEvent('task.created', taskPayload(c)));
  return created.length;
}

// ───── daily review ─────
export function saveReview(r: DailyReview, completed: boolean) {
  set((d) => {
    const rest = d.reviews.filter((x) => x.id !== r.id);
    return { ...d, reviews: [...rest, { ...r, completed: completed || r.completed, savedAt: Date.now() }] };
  });
  if (completed) emitEvent('review.completed', { date: r.date, answers: r.answers, metrics: r.metrics });
}

// ───── settings ─────
export function updateSettings(patch: Partial<UserSettings>) {
  set((d) => ({ ...d, settings: { ...d.settings, ...patch } }));
}

// ───── webhooks ─────
export function saveWebhook(h: Partial<WebhookConfig> & { url: string }): string | null {
  try {
    const u = new URL(h.url);
    if (u.protocol !== 'https:') return 'Webhook URL must start with https://';
  } catch {
    return 'Enter a valid URL.';
  }
  if (!h.events || !h.events.length) return 'Select at least one event.';
  set((d) => {
    if (h.id && d.webhooks.some((x) => x.id === h.id)) return { ...d, webhooks: d.webhooks.map((x) => (x.id === h.id ? { ...x, ...h } as WebhookConfig : x)) };
    return { ...d, webhooks: [...d.webhooks, { id: uid(), name: h.name || 'Webhook', enabled: true, createdAt: Date.now(), events: [], ...h } as WebhookConfig] };
  });
  return null;
}
export function deleteWebhook(id: string) {
  set((d) => ({ ...d, webhooks: d.webhooks.filter((x) => x.id !== id), webhookLogs: d.webhookLogs.filter((l) => l.webhookId !== id) }));
}

// ───── notifications ─────
export function markAllRead() {
  set((d) => ({ ...d, notifications: d.notifications.map((n) => (n.read ? n : { ...n, read: true })) }));
}
export function clearNotifications() {
  set((d) => ({ ...d, notifications: [] }));
}

// ───── sample data / reset ─────
export function clearSampleData() {
  set((d) => ({
    ...d,
    tasks: d.tasks.filter((t) => !t.isSample),
    projects: d.projects.filter((p) => !p.isSample),
    categories: d.categories.filter((c) => !c.isSample),
    sessions: d.sessions.filter((s) => !s.isSample),
    records: d.records.filter((r) => !r.isSample),
    events: d.events.filter((e) => !e.title.includes('(sample)')),
    meta: { ...d.meta, currentTaskId: d.tasks.find((t) => t.id === d.meta.currentTaskId)?.isSample ? null : d.meta.currentTaskId },
  }), { immediate: true });
}
export function loadSampleData() {
  const s = sampleData();
  set((d) => {
    const has = (arr: { id: string }[], id: string) => arr.some((x) => x.id === id);
    return {
      ...d,
      projects: [...d.projects, ...s.projects.filter((p) => !has(d.projects, p.id))],
      categories: [...d.categories, ...s.categories.filter((c) => !has(d.categories, c.id))],
      tasks: [...d.tasks, ...s.tasks.filter((t) => !has(d.tasks, t.id))],
      sessions: [...d.sessions, ...s.sessions],
      records: [...s.records, ...d.records],
      events: [...d.events, ...s.events],
    };
  });
}
export function resetAllData() {
  store.replace(freshData(false));
}
export function restoreData(next: AppData) {
  const token = store.get().settings.todoistToken;
  store.replace({ ...next, settings: { ...next.settings, todoistToken: token } });
}

export const PRIORITIES: { id: Priority; label: string; color: string }[] = [
  { id: 'critical', label: 'Critical', color: '#d1495b' },
  { id: 'high', label: 'High', color: '#ed8b00' },
  { id: 'medium', label: 'Medium', color: '#3d7ea6' },
  { id: 'low', label: 'Low', color: '#8d99ae' },
];
export const STATUSES: { id: Task['status']; label: string }[] = [
  { id: 'todo', label: 'To Do' },
  { id: 'in_progress', label: 'In Progress' },
  { id: 'completed', label: 'Completed' },
  { id: 'on_hold', label: 'On Hold' },
];
