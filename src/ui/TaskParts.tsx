import { useEffect, useRef, useState } from 'react';
import { ChevronUp, ChevronDown, Check, Trash2, CalendarClock, AlertTriangle, StickyNote } from 'lucide-react';
import type { Task } from '../types';
import { useData } from '../lib/store';
import { addTask, changeEstimate, deleteTask, duplicateTask, moveTask, PRIORITIES, setCurrentTask, STATUSES, toggleComplete, updateTask, validateTask, scheduleTask, reorderTask } from '../lib/actions';
import { confirmDialog, toast } from '../lib/services';
import { addDays, fmtDate, todayKey } from '../lib/time';
import { isOverdue } from '../lib/stats';
import { cx, Dot, Menu, SampleBadge } from './kit';

export function PriorityChip({ p }: { p: Task['priority'] }) {
  const meta = PRIORITIES.find((x) => x.id === p)!;
  return <span className="chip" style={{ background: meta.color + '1f', color: meta.color }}>{meta.label}</span>;
}

export function ProjectChip({ projectId }: { projectId: string | null }) {
  const d = useData();
  const p = d.projects.find((x) => x.id === projectId);
  if (!p) return null;
  return <span className="chip bg-gray-100 dark:bg-white/10 text-ink-soft dark:text-gray-300"><Dot color={p.color} size={6} />{p.name}</span>;
}

// ───────────────────────── Task form ─────────────────────────
export function TaskForm({ task, defaults, onDone, compact }: { task?: Task; defaults?: Partial<Task>; onDone: () => void; compact?: boolean }) {
  const d = useData();
  const [f, setF] = useState<Partial<Task>>(() => task ? { ...task } : { name: '', estPomos: 1, notes: '', projectId: null, priority: 'medium', status: 'todo', categoryId: null, deadline: null, description: '', plannedDate: todayKey(), ...defaults });
  const [showNote, setShowNote] = useState(!!task?.notes);
  const [showProject, setShowProject] = useState(!!task?.projectId || !!defaults?.projectId);
  const [more, setMore] = useState(!compact && !!task);
  const [err, setErr] = useState<string | null>(null);
  const root = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const projRef = useRef<HTMLSelectElement>(null);
  const up = (p: Partial<Task>) => setF((x) => ({ ...x, ...p }));

  useEffect(() => { nameRef.current?.focus(); }, []);

  // task-form shortcuts (only while focus is inside the form)
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const k = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const key = e.key.toLowerCase();
      if (key === 't') { e.preventDefault(); nameRef.current?.focus(); }
      else if (key === 'i') { e.preventDefault(); setF((x) => ({ ...x, estPomos: Math.min(99, (x.estPomos ?? 0) + 1) })); }
      else if (key === 'd') { e.preventDefault(); setF((x) => ({ ...x, estPomos: Math.max(0, (x.estPomos ?? 0) - 1) })); }
      else if (key === 'n') { e.preventDefault(); setShowNote(true); window.setTimeout(() => noteRef.current?.focus(), 0); }
      else if (key === 'p') { e.preventDefault(); setShowProject(true); window.setTimeout(() => projRef.current?.focus(), 0); }
      else if (key === 'enter') { e.preventDefault(); el.requestSubmit(); }
    };
    el.addEventListener('keydown', k);
    return () => el.removeEventListener('keydown', k);
  }, []);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const v = validateTask(f);
    if (v) { setErr(v); return; }
    if (task) updateTask(task.id, f);
    else addTask(f);
    onDone();
  };

  return (
    <form ref={root} onSubmit={submit} className="card overflow-hidden text-ink dark:text-gray-100" onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onDone(); } }}>
      <div className="p-5 pb-4 space-y-4">
        <input
          ref={nameRef}
          className="w-full bg-transparent outline-none text-xl font-bold placeholder:italic placeholder:font-semibold placeholder:text-gray-300 dark:placeholder:text-gray-600"
          placeholder="What are you working on?"
          value={f.name || ''}
          onChange={(e) => { up({ name: e.target.value }); setErr(null); }}
          aria-label="Task name"
          maxLength={200}
        />
        <div>
          <div className="text-sm font-bold mb-2">{task ? 'Act / Est Pomodoros' : 'Est Pomodoros'}</div>
          <div className="flex items-center gap-2">
            {task && <><input className="input w-20 text-center font-semibold opacity-60" value={task.actPomos} readOnly aria-label="Actual pomodoros" /><span className="faint">/</span></>}
            <input
              className="input w-20 text-center font-semibold" inputMode="numeric" aria-label="Estimated pomodoros"
              value={f.estPomos ?? 0}
              onChange={(e) => { const n = parseInt(e.target.value.replace(/\D/g, '') || '0', 10); up({ estPomos: Math.min(99, n) }); }}
            />
            <button type="button" className="btn-outline w-10 px-0" aria-label="Increase estimate" onClick={() => up({ estPomos: Math.min(99, (f.estPomos ?? 0) + 1) })}><ChevronUp size={16} /></button>
            <button type="button" className="btn-outline w-10 px-0" aria-label="Decrease estimate" onClick={() => up({ estPomos: Math.max(0, (f.estPomos ?? 0) - 1) })}><ChevronDown size={16} /></button>
            <span className="text-xs faint ml-1">≈ {Math.round(((f.estPomos ?? 0) * d.settings.pomodoroMin) / 6) / 10}h focus</span>
          </div>
        </div>
        {showNote && (
          <textarea ref={noteRef} className="input min-h-[72px]" placeholder="Some notes…" value={f.notes || ''} onChange={(e) => up({ notes: e.target.value })} aria-label="Notes" />
        )}
        {showProject && (
          <select ref={projRef} className="input" value={f.projectId || ''} onChange={(e) => up({ projectId: e.target.value || null })} aria-label="Project">
            <option value="">No project</option>
            {d.projects.filter((p) => p.status !== 'archived').map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
        <div className="flex flex-wrap gap-4 text-sm font-semibold faint">
          {!showNote && <button type="button" className="underline underline-offset-4 hover:text-ink dark:hover:text-white" onClick={() => setShowNote(true)}>+ Add Note</button>}
          {!showProject && <button type="button" className="underline underline-offset-4 hover:text-ink dark:hover:text-white" onClick={() => setShowProject(true)}>+ Add Project</button>}
          <button type="button" className="underline underline-offset-4 hover:text-ink dark:hover:text-white" onClick={() => setMore((v) => !v)}>{more ? '− Fewer details' : '+ More details'}</button>
        </div>
        {more && (
          <div className="grid grid-cols-2 gap-3">
            <label className="col-span-2"><span className="label">Description</span><textarea className="input min-h-[56px]" value={f.description || ''} onChange={(e) => up({ description: e.target.value })} /></label>
            <label><span className="label">Priority</span><select className="input" value={f.priority} onChange={(e) => up({ priority: e.target.value as Task['priority'] })}>{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
            <label><span className="label">Status</span><select className="input" value={f.status} onChange={(e) => up({ status: e.target.value as Task['status'] })}>{STATUSES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></label>
            <label><span className="label">Category</span><select className="input" value={f.categoryId || ''} onChange={(e) => up({ categoryId: e.target.value || null })}><option value="">None</option>{d.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
            <label><span className="label">Deadline</span><input type="date" className="input" value={f.deadline || ''} onChange={(e) => up({ deadline: e.target.value || null })} /></label>
            <label><span className="label">Planned for</span><input type="date" className="input" value={f.plannedDate || ''} onChange={(e) => up({ plannedDate: e.target.value || null, inInbox: e.target.value ? false : f.inInbox })} /></label>
            <label><span className="label">Est. focus (min)</span><input className="input" inputMode="numeric" placeholder={String((f.estPomos ?? 0) * d.settings.pomodoroMin)} value={f.estMinutesOverride ?? ''} onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); up({ estMinutesOverride: v ? Math.min(6000, parseInt(v, 10)) : null }); }} /></label>
          </div>
        )}
        {err && <div className="text-sm text-red-600">{err}</div>}
      </div>
      <div className="flex items-center justify-between bg-gray-50 dark:bg-white/5 px-5 py-3 border-t border-line dark:border-line-dark">
        <div>
          {task && (
            <button type="button" className="btn-icon" aria-label="Delete task" onClick={async () => {
              if (await confirmDialog('Delete this task?', 'Focus records and sessions for it stay in your history.', { confirmLabel: 'Delete', danger: true })) { deleteTask(task.id); onDone(); }
            }}><Trash2 size={18} /></button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn-ghost" onClick={onDone}>Cancel</button>
          <button type="submit" className="btn-primary px-6">Save</button>
        </div>
      </div>
    </form>
  );
}

// ───────────────────────── Task card (Pomofocus style) ─────────────────────────
export function TaskCard({ task, current, visibleIds, onEdit, showMeta = true, draggable = true }: { task: Task; current?: boolean; visibleIds: string[]; onEdit: () => void; showMeta?: boolean; draggable?: boolean }) {
  const [over, setOver] = useState(false);
  const done = task.status === 'completed';
  const overdue = isOverdue(task);
  return (
    <div
      draggable={draggable}
      onDragStart={(e) => { e.dataTransfer.setData('text/task', task.id); e.dataTransfer.effectAllowed = 'move'; }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('text/task')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const id = e.dataTransfer.getData('text/task'); if (id && id !== task.id) reorderTask(id, task.id, visibleIds); }}
      onClick={() => setCurrentTask(task.id)}
      className={cx('group relative card flex items-center gap-3 pl-4 pr-3 py-3.5 cursor-pointer transition hover:-translate-y-px', current && 'ring-0', over && 'drag-over')}
    >
      {current && <span className="absolute left-0 top-0 bottom-0 w-1.5 rounded-l-2xl bg-ink dark:bg-white" aria-hidden />}
      <button
        type="button"
        onClick={(e) => { e.stopPropagation(); toggleComplete(task.id); }}
        aria-label={done ? 'Mark as not done' : 'Mark as done'}
        className={cx('shrink-0 w-7 h-7 rounded-full flex items-center justify-center transition', done ? 'text-white' : 'bg-gray-200 dark:bg-white/15 text-white hover:bg-gray-300')}
        style={done ? { background: 'var(--mode)' } : undefined}
      >
        <Check size={16} strokeWidth={3} />
      </button>
      <div className="flex-1 min-w-0">
        <div className={cx('font-bold truncate', done && 'line-through opacity-50')}>{task.name}</div>
        {showMeta && (
          <div className="flex flex-wrap items-center gap-1.5 mt-1">
            <PriorityChip p={task.priority} />
            {(task.status === 'in_progress' || task.status === 'on_hold') && <span className={cx('chip', task.status === 'in_progress' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-gray-100 text-ink-soft dark:bg-white/10')}>{task.status === 'in_progress' ? 'In progress' : 'On hold'}</span>}
            <ProjectChip projectId={task.projectId} />
            {task.deadline && <span className={cx('chip', overdue ? 'bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300' : 'bg-gray-100 dark:bg-white/10 text-ink-soft dark:text-gray-300')}>{overdue ? <AlertTriangle size={11} /> : <CalendarClock size={11} />}{fmtDate(task.deadline)}</span>}
            {task.notes && <span className="chip bg-yellow-50 text-yellow-800 dark:bg-yellow-500/10 dark:text-yellow-300" title={task.notes}><StickyNote size={11} />Note</span>}
            {task.isSample && <SampleBadge />}
          </div>
        )}
      </div>
      <div className="shrink-0 text-right tabular-nums">
        <span className="text-lg font-bold faint">{task.actPomos}</span><span className="text-sm faint"> / {task.estPomos}</span>
      </div>
      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
        <div className="hidden sm:flex flex-col opacity-0 group-hover:opacity-100 transition">
          <button className="text-ink-faint hover:text-ink h-4" aria-label="Increase estimate" onClick={() => changeEstimate(task.id, 1)}><ChevronUp size={14} /></button>
          <button className="text-ink-faint hover:text-ink h-4" aria-label="Decrease estimate" onClick={() => changeEstimate(task.id, -1)}><ChevronDown size={14} /></button>
        </div>
        <Menu items={[
          { label: 'Edit task', onClick: onEdit },
          { label: 'Add note', onClick: onEdit },
          { label: 'Set as current task', onClick: () => setCurrentTask(task.id) },
          { label: 'Increase estimate', onClick: () => changeEstimate(task.id, 1) },
          { label: 'Decrease estimate', onClick: () => changeEstimate(task.id, -1) },
          { label: 'Duplicate', onClick: () => duplicateTask(task.id) },
          { label: 'Move up', onClick: () => moveTask(task.id, -1, visibleIds) },
          { label: 'Move down', onClick: () => moveTask(task.id, 1, visibleIds) },
          task.plannedDate === todayKey() ? { label: 'Move to tomorrow', onClick: () => { scheduleTask(task.id, addDays(todayKey(), 1)); toast({ title: 'Moved to tomorrow' }); } } : { label: 'Plan for today', onClick: () => scheduleTask(task.id, todayKey()) },
          { label: 'Delete', danger: true, onClick: async () => { if (await confirmDialog('Delete this task?', 'Focus records for it stay in your history.', { confirmLabel: 'Delete', danger: true })) deleteTask(task.id); } },
        ]} />
      </div>
    </div>
  );
}
