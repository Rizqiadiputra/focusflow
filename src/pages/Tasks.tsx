import { useMemo, useRef, useState } from 'react';
import { Plus, Search, Upload, Download, Inbox as InboxIcon, CalendarPlus } from 'lucide-react';
import { useData, store } from '../lib/store';
import { PRIORITIES, STATUSES, scheduleTask, updateTask, deleteTask } from '../lib/actions';
import { taskActualMinutes, estMinutes } from '../lib/stats';
import { csvToTasks, exportTasksCsv, importRowsToTasks } from '../lib/csv';
import { downloadFile, toast, confirmDialog } from '../lib/services';
import { addDays, fmtDuration, todayKey } from '../lib/time';
import { Empty, Modal, PageHeader, SampleBadge } from '../ui/kit';
import { TaskCard, TaskForm, PriorityChip } from '../ui/TaskParts';
import type { Task } from '../types';

export function ImportCsvButton({ inbox = false }: { inbox?: boolean }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" accept=".csv,.tsv,text/csv,text/plain" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        if (f.size > 5_000_000) { toast({ title: 'File too large', body: 'Max 5 MB', tone: 'error' }); return; }
        const { rows, errors } = csvToTasks(await f.text());
        if (!rows.length) { toast({ title: 'Nothing imported', body: errors[0] || 'No rows found', tone: 'error' }); return; }
        const res = importRowsToTasks(store.get(), rows, inbox ? null : todayKey(), inbox);
        store.replace(res.data);
        toast({ title: `Imported ${res.added} task(s)`, body: `${res.skipped} duplicate(s) skipped${errors.length ? ` · ${errors.length} warning(s)` : ''}`, tone: 'success' }, 7000);
      }} />
      <button className="btn-outline" onClick={() => ref.current?.click()}><Upload size={16} /> Import CSV</button>
    </>
  );
}

export default function TasksPage() {
  const d = useData();
  const [q, setQ] = useState('');
  const [project, setProject] = useState('all');
  const [category, setCategory] = useState('all');
  const [priority, setPriority] = useState('all');
  const [status, setStatus] = useState('open');
  const [when, setWhen] = useState('all');
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [detail, setDetail] = useState<Task | null>(null);
  const today = todayKey();

  const list = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return d.tasks
      .filter((t) => !t.inInbox)
      .filter((t) => !ql || t.name.toLowerCase().includes(ql) || t.notes.toLowerCase().includes(ql) || t.description.toLowerCase().includes(ql))
      .filter((t) => project === 'all' || (project === 'none' ? !t.projectId : t.projectId === project))
      .filter((t) => category === 'all' || (category === 'none' ? !t.categoryId : t.categoryId === category))
      .filter((t) => priority === 'all' || t.priority === priority)
      .filter((t) => status === 'all' || (status === 'open' ? t.status !== 'completed' : t.status === status))
      .filter((t) => when === 'all' || (when === 'today' ? t.plannedDate === today : when === 'overdue' ? !!t.deadline && t.deadline < today && t.status !== 'completed' : when === 'week' ? !!t.deadline && t.deadline >= today && t.deadline <= addDays(today, 7) : when === 'unplanned' ? !t.plannedDate : true))
      .sort((a, b) => a.order - b.order);
  }, [d.tasks, q, project, category, priority, status, when, today]);
  const ids = list.map((t) => t.id);

  return (
    <div className="max-w-[1100px] mx-auto">
      <PageHeader title="My Tasks" sub={`${d.tasks.filter((t) => t.status !== 'completed' && !t.inInbox).length} open · ${d.tasks.filter((t) => t.status === 'completed').length} completed`} actions={<>
        <ImportCsvButton />
        <button className="btn-outline" onClick={() => downloadFile(`focusflow-tasks-${today}.csv`, exportTasksCsv(d), 'text/csv')}><Download size={16} /> Export CSV</button>
        <button className="btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> New task</button>
      </>} />

      <div className="card p-3 mb-4 flex flex-wrap gap-2 items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 faint" />
          <input className="input pl-9" placeholder="Search tasks, notes…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search tasks" />
        </div>
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
          <option value="open">Open</option><option value="all">All statuses</option>{STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <select className="input w-auto" value={priority} onChange={(e) => setPriority(e.target.value)} aria-label="Priority filter">
          <option value="all">All priorities</option>{PRIORITIES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
        <select className="input w-auto" value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project filter">
          <option value="all">All projects</option><option value="none">No project</option>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className="input w-auto" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category filter">
          <option value="all">All categories</option><option value="none">No category</option>{d.categories.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select className="input w-auto" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Date filter">
          <option value="all">Any date</option><option value="today">Planned today</option><option value="week">Due in 7 days</option><option value="overdue">Overdue</option><option value="unplanned">Not planned</option>
        </select>
      </div>

      {adding && <div className="mb-3"><TaskForm onDone={() => setAdding(false)} /></div>}

      <div className="space-y-2">
        {list.map((t) => editing === t.id
          ? <TaskForm key={t.id} task={t} onDone={() => setEditing(null)} />
          : (
            <div key={t.id} onDoubleClick={() => setDetail(t)}>
              <TaskCard task={t} current={d.meta.currentTaskId === t.id} visibleIds={ids} onEdit={() => setEditing(t.id)} />
            </div>
          ))}
      </div>
      {!list.length && !adding && <div className="card"><Empty title={d.tasks.length ? 'No tasks match these filters' : 'No tasks yet'} body={d.tasks.length ? 'Change or clear the filters above.' : 'Create your first task, or import a CSV.'} action={<button className="btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> New task</button>} /></div>}
      <p className="text-xs faint mt-4">Drag cards to reorder. Click a card to make it the current task; double-click for details.</p>

      <Modal open={!!detail} onClose={() => setDetail(null)} title="Task details" wide>
        {detail && <TaskDetail task={d.tasks.find((x) => x.id === detail.id) || detail} />}
      </Modal>
    </div>
  );
}

function TaskDetail({ task }: { task: Task }) {
  const d = useData();
  const act = taskActualMinutes(d, task.id);
  const est = estMinutes(task, d.settings.pomodoroMin);
  const rows: [string, React.ReactNode][] = [
    ['Priority', <PriorityChip p={task.priority} />],
    ['Status', STATUSES.find((s) => s.id === task.status)?.label],
    ['Project', d.projects.find((p) => p.id === task.projectId)?.name || 'No project'],
    ['Category', d.categories.find((c) => c.id === task.categoryId)?.name || '—'],
    ['Deadline', task.deadline || '—'],
    ['Planned for', task.plannedDate || '—'],
    ['Pomodoros (act / est)', `${task.actPomos} / ${task.estPomos}`],
    ['Focus (actual / estimated)', `${fmtDuration(act)} / ${fmtDuration(est)}`],
    ['Created', new Date(task.createdAt).toLocaleString()],
    ['Completed', task.completedAt ? new Date(task.completedAt).toLocaleString() : '—'],
  ];
  return (
    <div>
      <div className="text-xl font-bold mb-1 flex items-center gap-2">{task.name}{task.isSample && <SampleBadge />}</div>
      {task.description && <p className="muted text-sm mb-3 whitespace-pre-wrap">{task.description}</p>}
      <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] gap-y-2 text-sm">
        {rows.map(([k, v]) => <div key={k} className="contents"><dt className="muted">{k}</dt><dd className="font-semibold">{v}</dd></div>)}
      </dl>
      {task.notes && <div className="mt-4 p-3 rounded-xl bg-yellow-50 dark:bg-yellow-500/10 text-sm whitespace-pre-wrap">{task.notes}</div>}
      <div className="mt-4 text-xs faint">Session history: {d.sessions.filter((s) => s.taskId === task.id && s.status === 'completed').length} completed, {d.sessions.filter((s) => s.taskId === task.id && s.status === 'interrupted').length} interrupted.</div>
    </div>
  );
}

// ───────────────────────── Inbox ─────────────────────────
export function InboxPage() {
  const d = useData();
  const inbox = d.tasks.filter((t) => t.inInbox).sort((a, b) => b.createdAt - a.createdAt);
  const today = todayKey();
  return (
    <div className="max-w-[1000px] mx-auto">
      <PageHeader title="Inbox" sub="Quick-captured tasks wait here until you categorise and schedule them. Press Ctrl/⌘ + K anywhere to capture." actions={<ImportCsvButton inbox />} />
      {!inbox.length && <div className="card"><Empty icon={<InboxIcon size={32} />} title="Inbox zero" body="Everything captured has been scheduled." /></div>}
      <div className="space-y-2">
        {inbox.map((t) => (
          <div key={t.id} className="card p-4 flex flex-col md:flex-row md:items-center gap-3">
            <div className="flex-1 min-w-0">
              <div className="font-bold truncate">{t.name}</div>
              {t.description && <div className="text-sm muted truncate">{t.description}</div>}
              <div className="text-xs faint mt-0.5">Captured {new Date(t.createdAt).toLocaleString()}</div>
            </div>
            <div className="flex flex-wrap gap-2 items-center">
              <select className="input w-auto h-9" value={t.priority} onChange={(e) => updateTask(t.id, { priority: e.target.value as Task['priority'] })} aria-label="Priority">{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
              <select className="input w-auto h-9" value={t.projectId || ''} onChange={(e) => updateTask(t.id, { projectId: e.target.value || null })} aria-label="Project"><option value="">No project</option>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              <select className="input w-auto h-9" value={t.categoryId || ''} onChange={(e) => updateTask(t.id, { categoryId: e.target.value || null })} aria-label="Category"><option value="">No category</option>{d.categories.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
              <input type="date" className="input w-auto h-9" value={t.deadline || ''} onChange={(e) => updateTask(t.id, { deadline: e.target.value || null })} aria-label="Deadline" title="Deadline" />
              <button className="btn-primary h-9" onClick={() => { scheduleTask(t.id, today); toast({ title: 'Planned for today', tone: 'success' }); }}><CalendarPlus size={15} /> Today</button>
              <button className="btn-outline h-9" onClick={() => scheduleTask(t.id, addDays(today, 1))}>Tomorrow</button>
              <input type="date" className="input w-auto h-9" aria-label="Schedule on date" title="Schedule on date" onChange={(e) => e.target.value && scheduleTask(t.id, e.target.value)} />
              <button className="btn-ghost h-9 text-red-600" onClick={async () => { if (await confirmDialog('Delete this inbox item?', undefined, { danger: true, confirmLabel: 'Delete' })) deleteTask(t.id); }}>Delete</button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
