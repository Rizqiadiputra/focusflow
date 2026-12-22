import { Clock, Flame, CheckCircle2, ListTodo, Target, Timer as TimerIcon, AlertTriangle, CalendarClock, Info } from 'lucide-react';
import { useData } from '../lib/store';
import { useTimer, remainingMs, elapsedMs, MODE_LABEL, start, pause, sessionNumberToday } from '../lib/timer';
import { tasksCompletedOn, completedPomosOn, dayScore, dayTasks, estMinutes, isDueSoon, isOverdue, plannedMinutes, recordsIn, streaks, sumMinutes } from '../lib/stats';
import { fmtCountdown, fmtDate, fmtDateLong, fmtDuration, toHours, todayKey } from '../lib/time';
import { PRIORITIES, setCurrentTask, toggleComplete } from '../lib/actions';
import { useNow } from '../ui/TimerPanel';
import { Dot, Empty, Progress, Stat, cx } from '../ui/kit';
import { PriorityChip, ProjectChip } from '../ui/TaskParts';
import type { Task } from '../types';

const PRI_RANK = { critical: 0, high: 1, medium: 2, low: 3 } as const;

function MiniTaskRow({ t, right }: { t: Task; right?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 py-2.5 border-b border-line dark:border-line-dark last:border-0">
      <button aria-label="Toggle done" onClick={() => toggleComplete(t.id)} className={cx('w-5 h-5 rounded-full border-2 shrink-0', t.status === 'completed' ? 'bg-[var(--mode)] border-[var(--mode)]' : 'border-gray-300 dark:border-white/30')} />
      <button className="flex-1 min-w-0 text-left" onClick={() => setCurrentTask(t.id)}>
        <div className="font-semibold truncate text-sm">{t.name}</div>
        <div className="flex gap-1.5 mt-0.5"><PriorityChip p={t.priority} /><ProjectChip projectId={t.projectId} /></div>
      </button>
      {right}
    </div>
  );
}

export default function Dashboard({ go }: { go: (r: string) => void }) {
  const d = useData();
  const t = useTimer();
  const now = useNow(1000);
  const today = todayKey();
  const s = d.settings;

  const focusMin = sumMinutes(recordsIn(d, today, today));
  const pomos = completedPomosOn(d, today);
  const todays = dayTasks(d, today);
  const doneToday = todays.filter((x) => x.status === 'completed').length;
  const completedToday = tasksCompletedOn(d, today).length;
  const openTasks = d.tasks.filter((x) => x.status !== 'completed' && !x.inInbox);
  const { current: streak } = streaks(d);
  const score = dayScore(d, today);
  const planned = plannedMinutes(d, today, today);
  const target = s.dailyTargetPomos;

  const priorities = openTasks.filter((x) => x.plannedDate === today).sort((a, b) => PRI_RANK[a.priority] - PRI_RANK[b.priority] || a.order - b.order).slice(0, 5);
  const active = openTasks.filter((x) => x.status === 'in_progress').slice(0, 5);
  const overdue = openTasks.filter(isOverdue).sort((a, b) => (a.deadline! < b.deadline! ? -1 : 1));
  const upcoming = openTasks.filter((x) => isDueSoon(x, 7)).sort((a, b) => (a.deadline! < b.deadline! ? -1 : 1)).slice(0, 6);

  const cur = d.tasks.find((x) => x.id === d.meta.currentTaskId);
  const curProj = d.projects.find((p) => p.id === cur?.projectId);
  const rem = remainingMs(t, now);
  const prog = t.durationMs ? elapsedMs(t, now) / t.durationMs : 0;

  return (
    <div className="max-w-[1240px] mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <div>
          <div className="text-sm muted">{fmtDateLong(today)}</div>
          <h1 className="h-page mt-1">Today’s command center</h1>
        </div>
        <button className="btn-mode h-11 px-5" onClick={() => go('pomodoro')}><TimerIcon size={18} /> Open Pomodoro</button>
      </div>

      {/* current focus — the hero */}
      <div className="grid lg:grid-cols-[1.25fr_1fr] gap-4 mb-4">
        <div className="rounded-2xl text-white p-6 flex flex-col justify-between min-h-[240px]" style={{ background: s.colors[t.mode] }}>
          <div className="flex items-center justify-between text-sm font-semibold opacity-90">
            <span>Current focus · {MODE_LABEL[t.mode]}</span><span>Session #{sessionNumberToday()}</span>
          </div>
          <div className="flex flex-wrap items-end justify-between gap-4 mt-4">
            <div className="min-w-0">
              <div className="timer-digits text-[88px] leading-none">{fmtCountdown(rem)}</div>
              <div className="text-xl font-bold mt-2 truncate max-w-[420px]">{cur?.name || 'No task selected'}</div>
              <div className="text-sm opacity-85">{curProj ? curProj.name : 'No project'}{cur ? ` · ${cur.actPomos}/${cur.estPomos} pomodoros` : ''}</div>
            </div>
            <div className="flex gap-2">
              <button className="h-12 px-7 rounded-lg bg-white font-extrabold text-lg" style={{ color: s.colors[t.mode] }} onClick={t.status === 'running' ? pause : start}>
                {t.status === 'running' ? 'PAUSE' : t.status === 'paused' ? 'RESUME' : 'START'}
              </button>
            </div>
          </div>
          <div className="h-1.5 rounded-full bg-black/20 overflow-hidden mt-5"><div className="h-full bg-white" style={{ width: `${Math.min(100, prog * 100)}%` }} /></div>
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between">
            <h2 className="h-sec">Daily target</h2>
            <span className="text-xs muted">{pomos} of {target} pomodoros</span>
          </div>
          <div className="flex items-end gap-2 mt-3">
            <div className="font-display text-6xl font-extrabold leading-none" style={{ color: 'var(--mode)' }}>{target ? Math.round((pomos / target) * 100) : 0}%</div>
            <div className="text-sm muted mb-1">target achieved</div>
          </div>
          <div className="flex gap-1 mt-4" aria-label={`${pomos} of ${target} pomodoros`}>
            {Array.from({ length: Math.max(target, pomos) }).map((_, i) => (
              <div key={i} className="h-3 flex-1 rounded" style={{ background: i < pomos ? 'var(--mode)' : 'rgba(127,127,127,.18)' }} />
            ))}
          </div>
          <div className="mt-5 space-y-3 text-sm">
            <div>
              <div className="flex justify-between mb-1"><span className="muted">Task completion</span><b>{doneToday}/{todays.length}</b></div>
              <Progress value={todays.length ? doneToday / todays.length : 0} />
            </div>
            <div>
              <div className="flex justify-between mb-1"><span className="muted">Actual vs planned focus</span><b>{fmtDuration(focusMin)} / {fmtDuration(planned)}</b></div>
              <Progress value={planned ? focusMin / planned : 0} color="#38858a" />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Stat label="Focus today" value={fmtDuration(focusMin)} sub={`${toHours(focusMin, 2)} hours · ${fmtDuration(planned)} planned`} icon={<Clock size={16} />} />
        <Stat label="Pomodoros" value={pomos} sub={`${Math.max(0, target - pomos)} remaining to target`} icon={<TimerIcon size={16} />} />
        <Stat label="Completed today" value={completedToday} sub={`${openTasks.length} pending overall`} icon={<CheckCircle2 size={16} />} />
        <div className="card p-4 flex flex-col gap-1">
          <div className="flex items-center justify-between text-xs font-semibold muted">
            <span>Productivity score</span>
            <span title={'Score = 50% Pomodoro target + 30% task completion + 20% focus vs plan (parts with no data are left out). ' + score.parts.map((p) => `${p.label}: ${Math.round(p.value * 100)}%`).join(', ')}><Info size={14} /></span>
          </div>
          <div className="font-display text-3xl font-extrabold leading-none mt-1">{score.score ?? '—'}</div>
          <div className="text-xs faint flex items-center gap-1"><Flame size={12} className="text-orange-500" />{streak} day streak</div>
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-4">
        <section className="card p-5">
          <div className="flex items-center justify-between mb-2"><h2 className="h-sec flex items-center gap-2"><Target size={16} />Top priorities today</h2><button className="text-xs font-semibold muted hover:underline" onClick={() => go('planner')}>Plan</button></div>
          {priorities.length ? priorities.map((x) => <MiniTaskRow key={x.id} t={x} right={<span className="text-xs faint tabular-nums">{x.actPomos}/{x.estPomos}</span>} />)
            : <Empty title="Nothing planned for today" body="Plan tasks in the Daily Planner or add them from the Pomodoro page." />}
        </section>
        <section className="card p-5">
          <div className="flex items-center justify-between mb-2"><h2 className="h-sec flex items-center gap-2"><CalendarClock size={16} />Upcoming deadlines</h2><span className="text-xs faint">next 7 days</span></div>
          {upcoming.length ? upcoming.map((x) => <MiniTaskRow key={x.id} t={x} right={<span className="text-xs font-semibold">{fmtDate(x.deadline!)}</span>} />)
            : <Empty title="No deadlines this week" />}
        </section>
        <section className="card p-5">
          <div className="flex items-center justify-between mb-2"><h2 className="h-sec flex items-center gap-2"><AlertTriangle size={16} className="text-red-500" />Overdue</h2><span className="text-xs faint">{overdue.length}</span></div>
          {overdue.length ? overdue.slice(0, 6).map((x) => <MiniTaskRow key={x.id} t={x} right={<span className="text-xs font-semibold text-red-600">{fmtDate(x.deadline!)}</span>} />)
            : <Empty title="Nothing overdue" body="Every open task is within its deadline." />}
        </section>
        <section className="card p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-2"><h2 className="h-sec flex items-center gap-2"><ListTodo size={16} />Pending tasks</h2><button className="text-xs font-semibold muted hover:underline" onClick={() => go('tasks')}>All tasks</button></div>
          {openTasks.length ? (
            <div className="grid sm:grid-cols-2 gap-x-6">
              {openTasks.sort((a, b) => PRI_RANK[a.priority] - PRI_RANK[b.priority]).slice(0, 10).map((x) => <MiniTaskRow key={x.id} t={x} right={<span className="text-xs faint">{fmtDuration(estMinutes(x, s.pomodoroMin))}</span>} />)}
            </div>
          ) : <Empty title="No pending tasks" />}
        </section>
        <section className="card p-5">
          <h2 className="h-sec mb-2">Active (in progress)</h2>
          {active.length ? active.map((x) => <MiniTaskRow key={x.id} t={x} />) : <Empty title="No task in progress" body="Starting a Pomodoro on a task marks it In Progress." />}
          <div className="mt-4 pt-3 border-t border-line dark:border-line-dark">
            <div className="text-xs font-semibold muted mb-2">Priority mix of open tasks</div>
            <div className="flex h-2.5 rounded-full overflow-hidden">
              {PRIORITIES.map((p) => { const n = openTasks.filter((x) => x.priority === p.id).length; return n ? <div key={p.id} title={`${p.label}: ${n}`} style={{ flex: n, background: p.color }} /> : null; })}
            </div>
            <div className="flex flex-wrap gap-3 mt-2 text-xs muted">{PRIORITIES.map((p) => <span key={p.id} className="flex items-center gap-1"><Dot color={p.color} />{p.label} {openTasks.filter((x) => x.priority === p.id).length}</span>)}</div>
          </div>
        </section>
      </div>
    </div>
  );
}
