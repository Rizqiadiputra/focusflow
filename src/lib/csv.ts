import type { AppData, Priority, Task } from '../types';
import { recordsIn } from './stats';
import { fmtDate, hhmm, dateKey } from './time';

export interface ExportOptions {
  from: string;
  to: string;
  includeTask: boolean;
  unit: 'minutes' | 'hours';
  delimiter: 'tab' | 'comma';
  kind: 'detailed' | 'summary';
  excel: boolean; // UTF-8 BOM so Excel opens accented text correctly
}

function cell(v: string | number, delim: string) {
  const s = String(v ?? '');
  if (s.includes('"') || s.includes(delim) || s.includes('\n') || s.includes(',')) return `"${s.replace(/"/g, '""')}"`;
  // neutralise spreadsheet formula injection
  if (/^[=+\-@]/.test(s)) return `'${s}`;
  return s;
}

export function buildReport(d: AppData, o: ExportOptions): { text: string; rows: number; filename: string; mime: string } {
  const delim = o.delimiter === 'tab' ? '\t' : ',';
  const fmtDur = (min: number) => (o.unit === 'hours' ? (min / 60).toFixed(2) : String(Math.round(min)));
  const unitLabel = o.unit === 'hours' ? 'Focus (hours)' : 'Focus (minutes)';
  const recs = recordsIn(d, o.from, o.to).sort((a, b) => a.start - b.start);
  const lines: string[][] = [];
  if (o.kind === 'detailed') {
    const head = ['Date', 'Project', ...(o.includeTask ? ['Task Name'] : []), 'Start Time', 'End Time', unitLabel, 'Pomodoro Sessions', 'Status', 'Source'];
    lines.push(head);
    for (const r of recs) {
      const s = r.sessionId ? d.sessions.find((x) => x.id === r.sessionId) : null;
      lines.push([fmtDate(r.date), r.projectName || 'No Project', ...(o.includeTask ? [r.taskName] : []), hhmm(r.start), hhmm(r.end), fmtDur(r.minutes), s && s.status === 'completed' ? '1' : '0', r.status, r.source]);
    }
  } else {
    // summary: one row per date × project (× task)
    const map = new Map<string, { date: string; project: string; task: string; min: number; sessions: number; first: number; last: number }>();
    for (const r of recs) {
      const key = [r.date, r.projectName, o.includeTask ? r.taskName : ''].join('|');
      const cur = map.get(key) || { date: r.date, project: r.projectName || 'No Project', task: r.taskName, min: 0, sessions: 0, first: r.start, last: r.end };
      cur.min += r.minutes;
      const s = r.sessionId ? d.sessions.find((x) => x.id === r.sessionId) : null;
      if (s?.status === 'completed') cur.sessions++;
      cur.first = Math.min(cur.first, r.start);
      cur.last = Math.max(cur.last, r.end);
      map.set(key, cur);
    }
    lines.push(['Date', 'Project', ...(o.includeTask ? ['Task Name'] : []), 'First Start', 'Last End', unitLabel, 'Pomodoro Sessions']);
    const rows = [...map.values()].sort((a, b) => (a.date === b.date ? a.project.localeCompare(b.project) : a.date.localeCompare(b.date)));
    for (const r of rows) lines.push([fmtDate(r.date), r.project, ...(o.includeTask ? [r.task] : []), hhmm(r.first), hhmm(r.last), fmtDur(r.min), String(r.sessions)]);
    const total = rows.reduce((s, r) => s + r.min, 0);
    lines.push(['Total', '', ...(o.includeTask ? [''] : []), '', '', fmtDur(total), String(rows.reduce((s, r) => s + r.sessions, 0))]);
  }
  const body = lines.map((l) => l.map((c) => cell(c, delim)).join(delim)).join('\r\n');
  const text = (o.excel ? '\ufeff' : '') + (o.excel && delim === ',' ? 'sep=,\r\n' : '') + body;
  return {
    text,
    rows: Math.max(0, lines.length - 1),
    filename: `focusflow-${o.kind}-${o.from}_to_${o.to}.${o.delimiter === 'tab' ? 'tsv' : 'csv'}`,
    mime: o.delimiter === 'tab' ? 'text/tab-separated-values' : 'text/csv',
  };
}

export function exportTasksCsv(d: AppData): string {
  const head = ['name', 'description', 'notes', 'priority', 'status', 'deadline', 'est_pomodoros', 'act_pomodoros', 'project', 'category', 'planned_date', 'created', 'completed'];
  const rows = d.tasks.map((t) => [
    t.name, t.description, t.notes, t.priority, t.status, t.deadline || '', t.estPomos, t.actPomos,
    d.projects.find((p) => p.id === t.projectId)?.name || '', d.categories.find((c) => c.id === t.categoryId)?.name || '',
    t.plannedDate || '', dateKey(t.createdAt), t.completedAt ? dateKey(t.completedAt) : '',
  ]);
  return '\ufeff' + [head, ...rows].map((r) => r.map((c) => cell(String(c), ',')).join(',')).join('\r\n');
}

/** RFC-4180 style parser supporting comma, semicolon or tab delimiters. */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\ufeff/, '').replace(/^sep=.\r?\n/, '');
  const first = src.split(/\r?\n/)[0] || '';
  const delim = first.includes('\t') ? '\t' : (first.split(';').length > first.split(',').length ? ';' : ',');
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"' && src[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cur); rows.push(row); row = []; cur = '';
    } else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

const PRI: Record<string, Priority> = { critical: 'critical', urgent: 'critical', p1: 'critical', '4': 'critical', high: 'high', p2: 'high', '3': 'high', medium: 'medium', normal: 'medium', p3: 'medium', '2': 'medium', low: 'low', p4: 'low', '1': 'low' };

export interface ImportRow { name: string; description: string; priority: Priority; deadline: string | null; estPomos: number; project: string; category: string; externalId?: string }

export function csvToTasks(text: string): { rows: ImportRow[]; errors: string[] } {
  const grid = parseCsv(text);
  if (grid.length < 2) return { rows: [], errors: ['The file needs a header row and at least one task.'] };
  const head = grid[0].map((h) => h.trim().toLowerCase().replace(/[^a-z]+/g, '_'));
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const iName = col('name', 'task', 'task_name', 'content', 'title');
  if (iName < 0) return { rows: [], errors: ['No "name" (or "task"/"content") column found.'] };
  const iDesc = col('description', 'desc'), iPri = col('priority'), iDue = col('deadline', 'due', 'due_date', 'date');
  const iEst = col('est_pomodoros', 'estimate', 'est', 'pomodoros'), iProj = col('project'), iCat = col('category', 'label', 'labels');
  const rows: ImportRow[] = [];
  const errors: string[] = [];
  grid.slice(1).forEach((r, n) => {
    const name = (r[iName] || '').trim();
    if (!name) { errors.push(`Row ${n + 2}: empty name — skipped`); return; }
    let deadline: string | null = null;
    const due = iDue >= 0 ? (r[iDue] || '').trim() : '';
    if (due) {
      const m = due.match(/^(\d{4})-(\d{2})-(\d{2})/) || due.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
      if (m) deadline = m[1].length === 4 ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      else errors.push(`Row ${n + 2}: date "${due}" not understood — left empty`);
    }
    const est = iEst >= 0 ? parseInt(r[iEst], 10) : 1;
    rows.push({
      name: name.slice(0, 200), description: iDesc >= 0 ? r[iDesc] || '' : '',
      priority: PRI[(iPri >= 0 ? r[iPri] : '').trim().toLowerCase()] || 'medium', deadline,
      estPomos: Number.isFinite(est) && est >= 0 && est < 100 ? est : 1,
      project: iProj >= 0 ? (r[iProj] || '').trim() : '', category: iCat >= 0 ? (r[iCat] || '').trim() : '',
    });
  });
  return { rows, errors };
}

export function importRowsToTasks(d: AppData, rows: ImportRow[], day: string | null, inbox: boolean) {
  const projects = [...d.projects];
  const categories = [...d.categories];
  const tasks: Task[] = [];
  let skipped = 0;
  let order = d.tasks.reduce((m, t) => Math.max(m, t.order), 0);
  const findOrMake = <T extends { id: string; name: string }>(list: T[], name: string, make: (n: string) => T) => {
    if (!name) return null;
    let x = list.find((i) => i.name.toLowerCase() === name.toLowerCase());
    if (!x) { x = make(name); list.push(x); }
    return x.id;
  };
  for (const r of rows) {
    const dup = d.tasks.some((t) => (r.externalId && t.externalId === r.externalId) || (!r.externalId && t.name.toLowerCase() === r.name.toLowerCase() && t.status !== 'completed'));
    if (dup || tasks.some((t) => t.name.toLowerCase() === r.name.toLowerCase())) { skipped++; continue; }
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
    tasks.push({
      id, name: r.name, description: r.description, notes: '', priority: r.priority, status: 'todo', deadline: r.deadline,
      estPomos: r.estPomos, actPomos: 0, estMinutesOverride: null, plannedDate: inbox ? null : day, inInbox: inbox, order: ++order,
      createdAt: Date.now(), completedAt: null, externalId: r.externalId,
      projectId: findOrMake(projects, r.project, (n) => ({ id: 'prj_' + id + projects.length, name: n, description: '', color: '#3d7ea6', startDate: null, deadline: null, status: 'active' as const, createdAt: Date.now() })),
      categoryId: findOrMake(categories, r.category, (n) => ({ id: 'cat_' + id + categories.length, name: n, color: '#8d99ae' })),
    });
  }
  return { data: { ...d, projects, categories, tasks: [...d.tasks, ...tasks] }, added: tasks.length, skipped };
}
