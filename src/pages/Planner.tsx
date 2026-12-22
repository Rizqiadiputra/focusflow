import { useMemo, useState } from 'react';
import { Plus, Trash2, Users, CalendarDays, List, Clock3 } from 'lucide-react';
import { useData } from '../lib/store';
import { deleteEvent, saveEvent, scheduleTask, PRIORITIES } from '../lib/actions';
import { dayTasks, estMinutes, recordsIn, sumMinutes, isOverdue } from '../lib/stats';
import { addDays, combine, dateKey, fmtClock, fmtDateLong, fmtDuration, hhmm, parseKey, todayKey, monthName, pad } from '../lib/time';
import { Empty, Field, Modal, PageHeader, Segmented, cx } from '../ui/kit';
import { TaskCard, TaskForm, PriorityChip } from '../ui/TaskParts';
import { sortForChecklist } from './Pomodoro';
import type { PlannerEvent } from '../types';

const HOUR_START = 6;
const HOUR_END = 22;
const PX_PER_MIN = 1.1;

export default function PlannerPage() {
  const d = useData();
  const [day, setDay] = useState(todayKey());
  const [view, setView] = useState<'list' | 'timeline' | 'calendar'>('list');
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [ev, setEv] = useState<Partial<PlannerEvent> | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const s = d.settings;

  const tasks = sortForChecklist(dayTasks(d, day), s.checkToBottom);
  const ids = tasks.map((t) => t.id);
  const events = d.events.filter((e) => e.date === day).sort((a, b) => a.start.localeCompare(b.start));
  const records = recordsIn(d, day, day).sort((a, b) => a.start - b.start);
  const plannedMin = tasks.reduce((a, t) => a + estMinutes(t, s.pomodoroMin), 0);
  const actualMin = sumMinutes(records);
  const remainingMin = tasks.filter((t) => t.status !== 'completed').reduce((a, t) => a + Math.max(0, t.estPomos - t.actPomos) * s.pomodoroMin, 0);
  const meetingMin = events.reduce((a, e) => a + (combine(day, e.end) - combine(day, e.start)) / 60000, 0);
  const candidates = d.tasks.filter((t) => t.status !== 'completed' && !t.inInbox && t.plannedDate !== day && (!t.plannedDate || t.plannedDate < day || isOverdue(t))).slice(0, 12);

  return (
    <div className="max-w-[1240px] mx-auto">
      <PageHeader title="Daily Planner" sub={fmtDateLong(day)} actions={<>
        <div className="inline-flex items-center rounded-xl border border-line dark:border-line-dark bg-white dark:bg-transparent">
          <button className="btn-icon" onClick={() => setDay(addDays(day, view === 'calendar' ? -30 : -1))} aria-label="Previous">‹</button>
          <button className="px-2 text-sm font-semibold" onClick={() => setDay(todayKey())}>Today</button>
          <button className="btn-icon" onClick={() => setDay(addDays(day, view === 'calendar' ? 30 : 1))} aria-label="Next">›</button>
        </div>
        <input type="date" className="input w-auto" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Pick date" />
        <Segmented value={view} onChange={setView} options={[{ id: 'list', label: <span className="flex items-center gap-1"><List size={14} />List</span> }, { id: 'timeline', label: <span className="flex items-center gap-1"><Clock3 size={14} />Timeline</span> }, { id: 'calendar', label: <span className="flex items-center gap-1"><CalendarDays size={14} />Calendar</span> }]} />
      </>} />

      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
        {[
          ['Planned focus', fmtDuration(plannedMin)],
          ['Actual focus', fmtDuration(actualMin)],
          ['Remaining workload', fmtDuration(remainingMin)],
          ['Meetings', `${events.filter((e) => e.kind === 'meeting').length} · ${fmtDuration(meetingMin)}`],
          ['Tasks', `${tasks.filter((t) => t.status === 'completed').length}/${tasks.length} done`],
        ].map(([k, v]) => <div key={k} className="card p-4"><div className="text-xs muted font-semibold">{k}</div><div className="font-display text-2xl font-extrabold mt-1">{v}</div></div>)}
      </div>

      {view === 'calendar' && <MonthCalendar selected={day} onPick={(k) => { setDay(k); setView('list'); }} />}

      {view !== 'calendar' && (
        <div className="grid lg:grid-cols-[1.5fr_1fr] gap-4">
          <div>
            {view === 'list' ? (
              <section>
                <div className="flex items-center justify-between mb-2"><h2 className="h-sec">Planned tasks & daily priorities</h2><button className="btn-primary h-9" onClick={() => setAdding(true)}><Plus size={15} /> Add task</button></div>
                {adding && <div className="mb-2"><TaskForm defaults={{ plannedDate: day }} onDone={() => setAdding(false)} /></div>}
                <div className="space-y-2">
                  {tasks.map((t) => editing === t.id ? <TaskForm key={t.id} task={t} onDone={() => setEditing(null)} /> : <TaskCard key={t.id} task={t} visibleIds={ids} current={d.meta.currentTaskId === t.id} onEdit={() => setEditing(t.id)} />)}
                </div>
                {!tasks.length && !adding && <div className="card"><Empty title="Nothing planned for this day" body="Add tasks, apply a template, or pull in pending work from the right." /></div>}
              </section>
            ) : (
              <Timeline day={day} />
            )}
          </div>
          <div className="space-y-4">
            <section className="card p-5">
              <div className="flex items-center justify-between mb-2"><h2 className="h-sec flex items-center gap-2"><Users size={16} />Meetings & blocks</h2><button className="btn-outline h-9" onClick={() => { setErr(null); setEv({ date: day, start: '10:00', end: '11:00', title: '', kind: 'meeting', notes: '' }); }}><Plus size={15} /> Add</button></div>
              {events.length ? events.map((e) => (
                <div key={e.id} className="flex items-center gap-3 py-2 border-b border-line dark:border-line-dark last:border-0">
                  <div className="text-sm font-bold tabular-nums w-[92px]">{e.start}–{e.end}</div>
                  <button className="flex-1 min-w-0 text-left" onClick={() => setEv(e)}><div className="font-semibold text-sm truncate">{e.title}</div><div className="text-xs muted capitalize">{e.kind === 'meeting' ? 'Meeting' : 'Time block'}</div></button>
                  <button className="btn-icon" aria-label="Delete" onClick={() => deleteEvent(e.id)}><Trash2 size={15} /></button>
                </div>
              )) : <div className="text-sm muted py-3">No meetings scheduled.</div>}
            </section>
            <section className="card p-5">
              <h2 className="h-sec mb-2">Review pending work</h2>
              <p className="text-xs muted mb-2">Open tasks that are unplanned, from earlier days, or overdue.</p>
              {candidates.length ? candidates.map((t) => (
                <div key={t.id} className="flex items-center gap-2 py-2 border-b border-line dark:border-line-dark last:border-0">
                  <div className="flex-1 min-w-0"><div className="text-sm font-semibold truncate">{t.name}</div><div className="flex gap-1 mt-0.5"><PriorityChip p={t.priority} />{t.plannedDate && <span className="chip bg-gray-100 dark:bg-white/10">planned {t.plannedDate}</span>}</div></div>
                  <button className="btn-outline h-8 text-xs" onClick={() => scheduleTask(t.id, day)}>Add to day</button>
                </div>
              )) : <div className="text-sm muted">Nothing pending.</div>}
            </section>
          </div>
        </div>
      )}

      <Modal open={!!ev} onClose={() => setEv(null)} title={ev?.id ? 'Edit entry' : 'Schedule meeting or block'} footer={<>
        <button className="btn-ghost" onClick={() => setEv(null)}>Cancel</button>
        <button className="btn-primary" onClick={() => { const e = saveEvent(ev as PlannerEvent); if (e) setErr(e); else setEv(null); }}>Save</button>
      </>}>
        {ev && (
          <div className="space-y-3">
            <Field label="Title *"><input className="input" value={ev.title || ''} onChange={(e) => setEv({ ...ev, title: e.target.value })} data-autofocus /></Field>
            <div className="grid grid-cols-3 gap-3">
              <Field label="Date"><input type="date" className="input" value={ev.date} onChange={(e) => setEv({ ...ev, date: e.target.value })} /></Field>
              <Field label="Start"><input type="time" className="input" value={ev.start} onChange={(e) => setEv({ ...ev, start: e.target.value })} /></Field>
              <Field label="End"><input type="time" className="input" value={ev.end} onChange={(e) => setEv({ ...ev, end: e.target.value })} /></Field>
            </div>
            <Field label="Type"><Segmented value={ev.kind as 'meeting' | 'block'} onChange={(k) => setEv({ ...ev, kind: k })} options={[{ id: 'meeting', label: 'Meeting' }, { id: 'block', label: 'Time block' }]} /></Field>
            <Field label="Notes"><textarea className="input" value={ev.notes || ''} onChange={(e) => setEv({ ...ev, notes: e.target.value })} /></Field>
            {err && <div className="text-sm text-red-600">{err}</div>}
          </div>
        )}
      </Modal>
    </div>
  );
}

function Timeline({ day }: { day: string }) {
  const d = useData();
  const s = d.settings;
  const events = d.events.filter((e) => e.date === day);
  const records = recordsIn(d, day, day);
  const isTodayFlag = day === todayKey();
  const earliest = Math.min(
    HOUR_START,
    ...records.map((r) => new Date(r.start).getHours()),
    ...events.map((e) => parseInt(e.start, 10)),
    ...(isTodayFlag ? [new Date().getHours()] : []),
  );
  const startHour = Math.max(0, earliest);
  const dayStart = combine(day, `${pad(startHour)}:00`);
  const y = (ts: number) => ((ts - dayStart) / 60000) * PX_PER_MIN;
  const isToday = day === todayKey();

  // estimated focus blocks: lay remaining pomodoros after "now" (or 08:00), skipping meetings
  const blocks = useMemo(() => {
    const open = sortForChecklist(dayTasks(d, day), true).filter((t) => t.status !== 'completed');
    const busy = events.map((e) => [combine(day, e.start), combine(day, e.end)] as const).sort((a, b) => a[0] - b[0]);
    let cur = Math.max(isToday ? Date.now() : 0, combine(day, '08:00'));
    const out: { name: string; start: number; end: number; color: string }[] = [];
    let n = 0;
    for (const t of open) {
      for (let i = 0; i < Math.max(0, t.estPomos - t.actPomos); i++) {
        let st = cur;
        let en = st + s.pomodoroMin * 60000;
        for (const [a, b] of busy) if (st < b && a < en) { st = b; en = st + s.pomodoroMin * 60000; }
        if (en > combine(day, '23:59')) return out;
        out.push({ name: t.name, start: st, end: en, color: d.projects.find((p) => p.id === t.projectId)?.color || '#8d99ae' });
        n++;
        cur = en + (n % s.longBreakInterval === 0 ? s.longMin : s.shortMin) * 60000;
      }
    }
    return out;
  }, [d, day, events, isToday, s]);

  const endHour = Math.max(HOUR_END, ...records.map((r) => new Date(r.end).getHours() + 1), ...events.map((e) => parseInt(e.end, 10) + 1));
  const height = (Math.min(24, endHour) - startHour) * 60 * PX_PER_MIN;
  return (
    <section className="card p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="h-sec">Daily timeline</h2>
        <div className="flex gap-3 text-xs muted">
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded bg-sky-200 dark:bg-sky-500/40" />Meeting</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded" style={{ background: 'var(--mode)' }} />Recorded focus</span>
          <span className="flex items-center gap-1"><span className="w-3 h-3 rounded border-2 border-dashed border-gray-400" />Estimated plan</span>
        </div>
      </div>
      <div className="relative" style={{ height }}>
        {Array.from({ length: Math.min(24, endHour) - startHour + 1 }).map((_, i) => (
          <div key={i} className="absolute left-0 right-0 border-t border-line dark:border-line-dark text-[11px] faint" style={{ top: i * 60 * PX_PER_MIN }}>
            {startHour + i < 24 && <span className="absolute -top-2 bg-surface dark:bg-surface-dark pr-1">{fmtClock(combine(day, `${pad(startHour + i)}:00`), s.hourFormat)}</span>}
          </div>
        ))}
        <div className="absolute left-16 right-2 top-0 bottom-0">
          {events.map((e) => { const a = combine(day, e.start); const b = combine(day, e.end); return (
            <div key={e.id} className="absolute left-0 w-[48%] rounded-lg bg-sky-100 dark:bg-sky-500/25 text-sky-900 dark:text-sky-100 px-2 py-1 text-xs overflow-hidden" style={{ top: y(a), height: Math.max(18, y(b) - y(a)) }}>
              <b>{e.title}</b> · {e.start}–{e.end}
            </div>); })}
          {records.map((r) => (
            <div key={r.id} className="absolute right-0 w-[48%] rounded-lg text-white px-2 py-0.5 text-[11px] overflow-hidden" style={{ top: y(r.start), height: Math.max(14, y(r.end) - y(r.start)), background: 'var(--mode)' }} title={`${r.taskName} · ${r.minutes} min`}>
              {r.taskName} · {hhmm(r.start)}
            </div>
          ))}
          {blocks.map((b, i) => (
            <div key={i} className="absolute left-[50%] w-[48%] rounded-lg border-2 border-dashed px-2 py-0.5 text-[11px] overflow-hidden bg-white/60 dark:bg-white/5" style={{ top: y(b.start), height: y(b.end) - y(b.start), borderColor: b.color }}>
              {b.name} <span className="faint">(est.)</span>
            </div>
          ))}
          {isToday && <div className="absolute left-0 right-0 border-t-2 border-red-500" style={{ top: y(Date.now()) }}><span className="absolute -left-2 -top-1.5 w-3 h-3 rounded-full bg-red-500" /></div>}
        </div>
      </div>
      <p className="text-xs faint mt-3">Dashed blocks are an automatic estimate of when remaining Pomodoros could fit around meetings — not scheduled commitments.</p>
    </section>
  );
}

function MonthCalendar({ selected, onPick }: { selected: string; onPick: (k: string) => void }) {
  const d = useData();
  const base = parseKey(selected);
  const first = new Date(base.getFullYear(), base.getMonth(), 1);
  const offset = d.settings.weekStart === 'monday' ? (first.getDay() + 6) % 7 : first.getDay();
  const daysIn = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(offset).fill(null), ...Array.from({ length: daysIn }, (_, i) => dateKey(new Date(base.getFullYear(), base.getMonth(), i + 1)))];
  const heads = d.settings.weekStart === 'monday' ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const today = todayKey();
  return (
    <section className="card p-4">
      <h2 className="h-sec mb-3">{monthName(base.getMonth())} {base.getFullYear()}</h2>
      <div className="grid grid-cols-7 gap-1 text-[11px] font-bold faint mb-1">{heads.map((h) => <div key={h} className="text-center">{h}</div>)}</div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((k, i) => {
          if (!k) return <div key={i} />;
          const ts = d.tasks.filter((t) => t.plannedDate === k);
          const mins = sumMinutes(recordsIn(d, k, k));
          const evs = d.events.filter((e) => e.date === k).length;
          return (
            <button key={k} onClick={() => onPick(k)} className={cx('min-h-[78px] rounded-xl border p-1.5 text-left text-xs transition hover:border-gray-400', k === selected ? 'border-ink dark:border-white' : 'border-line dark:border-line-dark', k === today && 'bg-[var(--mode)]/10')}>
              <div className={cx('font-bold', k === today && 'text-[var(--mode)]')}>{parseKey(k).getDate()}</div>
              {ts.length > 0 && <div className="muted truncate">{ts.filter((t) => t.status === 'completed').length}/{ts.length} tasks</div>}
              {mins > 0 && <div className="font-semibold" style={{ color: 'var(--mode)' }}>{fmtDuration(mins)}</div>}
              {evs > 0 && <div className="text-sky-700 dark:text-sky-300">{evs} mtg</div>}
            </button>
          );
        })}
      </div>
      <div className="flex gap-3 mt-3 text-xs muted">Click a day to plan it.</div>
    </section>
  );
}
