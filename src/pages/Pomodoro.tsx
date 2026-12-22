import { useMemo, useState } from 'react';
import { PlusCircle, MoreVertical } from 'lucide-react';
import { useData } from '../lib/store';
import { useTimer } from '../lib/timer';
import { clearActPomos, clearFinished, pullPending, resetChecklist, applyTemplate } from '../lib/actions';
import { confirmDialog, toast } from '../lib/services';
import { workload } from '../lib/stats';
import { fmtClock, fmtDuration, todayKey } from '../lib/time';
import { TimerPanel, useNow } from '../ui/TimerPanel';
import { TaskCard, TaskForm } from '../ui/TaskParts';
import { Menu, Modal } from '../ui/kit';
import type { Task } from '../types';

export function sortForChecklist(tasks: Task[], checkToBottom: boolean) {
  return [...tasks].sort((a, b) => {
    if (checkToBottom) {
      const ca = a.status === 'completed' ? 1 : 0;
      const cb = b.status === 'completed' ? 1 : 0;
      if (ca !== cb) return ca - cb;
    }
    return a.order - b.order;
  });
}

export function DailyTracker({ addSignal }: { addSignal: number }) {
  const d = useData();
  const t = useTimer();
  const now = useNow(1000);
  const today = todayKey();
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [tplOpen, setTplOpen] = useState(false);
  const [lastSignal, setLastSignal] = useState(addSignal);
  if (addSignal !== lastSignal) { setLastSignal(addSignal); if (!adding) setAdding(true); }

  const tasks = useMemo(() => sortForChecklist(d.tasks.filter((x) => x.plannedDate === today && !x.inInbox), d.settings.checkToBottom), [d.tasks, d.settings.checkToBottom, today]);
  const pending = d.tasks.filter((x) => x.plannedDate && x.plannedDate < today && x.status !== 'completed' && !x.inInbox).length;
  const ids = tasks.map((x) => x.id);
  const w = workload(d, tasks, t, now);

  return (
    <div className="w-full">
      <div className="flex items-center justify-between pb-3 border-b-2 border-white/60 mb-4">
        <h2 className="text-lg font-bold">Tasks <span className="text-sm font-semibold opacity-70">· today</span></h2>
        <Menu label="Task list actions" icon={<MoreVertical size={16} />} items={[
          { label: 'Clear finished tasks', onClick: () => clearFinished(today) },
          { label: 'Use template', onClick: () => setTplOpen(true) },
          pending ? { label: `Bring ${pending} pending task(s) from earlier days`, onClick: () => pullPending(today) } : null,
          { label: 'Clear act pomodoros', onClick: async () => { if (await confirmDialog('Clear actual pomodoro counts?', 'Counters on today\'s tasks go back to 0. Session history is kept.')) clearActPomos(today); } },
          { label: 'Reset checklist', danger: true, onClick: async () => { if (await confirmDialog('Reset today\'s checklist?', 'All of today\'s tasks are unchecked and their counters cleared. Your focus records and session history are NOT deleted.', { confirmLabel: 'Reset', danger: true })) { resetChecklist(today); toast({ title: 'Checklist reset', body: 'History kept.' }); } } },
        ]} />
      </div>

      {pending > 0 && (
        <button className="w-full mb-3 text-left text-sm rounded-xl bg-white/15 hover:bg-white/25 px-4 py-2.5 font-semibold" onClick={() => pullPending(today)}>
          {pending} unfinished task{pending > 1 ? 's' : ''} from earlier days — bring to today
        </button>
      )}

      <div className="space-y-2.5">
        {tasks.map((task) => editing === task.id
          ? <TaskForm key={task.id} task={task} onDone={() => setEditing(null)} compact />
          : <TaskCard key={task.id} task={task} current={d.meta.currentTaskId === task.id} visibleIds={ids} onEdit={() => setEditing(task.id)} />)}
      </div>

      {tasks.length === 0 && !adding && (
        <div className="text-center py-6 opacity-80 text-sm">No tasks planned for today. Add one, use a template, or bring tasks from the Inbox.</div>
      )}

      <div className="mt-3">
        {adding
          ? <TaskForm defaults={{ plannedDate: today }} onDone={() => setAdding(false)} compact />
          : (
            <button className="w-full h-16 rounded-xl border-2 border-dashed border-white/50 bg-black/10 hover:bg-black/15 font-bold flex items-center justify-center gap-2 opacity-90 hover:opacity-100 transition" onClick={() => setAdding(true)}>
              <PlusCircle size={20} /> Add Task
            </button>
          )}
      </div>

      {tasks.length > 0 && (
        <div className="mt-6 border-t border-white/60 bg-white/10 rounded-b-xl px-4 py-4">
          <div className="flex flex-wrap items-baseline justify-center gap-x-6 gap-y-1 text-center">
            <span className="opacity-80">Pomos: <b className="text-2xl opacity-100">{w.totalAct}</b> / <b className="text-2xl">{w.totalEst}</b></span>
            <span className="opacity-80">Finish At: <b className="text-2xl">{w.finishAt ? fmtClock(w.finishAt, d.settings.hourFormat) : '—'}</b> {w.finishAt && <span>({Math.round(w.hoursNeeded * 10) / 10}h)</span>}</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3 text-xs text-center">
            <div className="rounded-lg bg-black/10 py-2"><div className="opacity-70">Remaining pomos</div><div className="font-bold text-sm">{w.remainingPomos}</div></div>
            <div className="rounded-lg bg-black/10 py-2"><div className="opacity-70">Est. focus</div><div className="font-bold text-sm">{fmtDuration(w.estFocusMin)}</div></div>
            <div className="rounded-lg bg-black/10 py-2"><div className="opacity-70">Remaining focus</div><div className="font-bold text-sm">{fmtDuration(w.remainingFocusMin)}</div></div>
            <div className="rounded-lg bg-black/10 py-2"><div className="opacity-70">Completed pomos</div><div className="font-bold text-sm">{w.totalAct}</div></div>
          </div>
          <p className="text-[11px] opacity-70 text-center mt-2">Finish time is an estimate from remaining Pomodoros, configured breaks and the current time — not a scheduled commitment.</p>
        </div>
      )}

      <Modal open={tplOpen} onClose={() => setTplOpen(false)} title="Use template">
        <div className="space-y-2">
          {d.templates.map((tp) => (
            <button key={tp.id} className="w-full text-left card p-3 hover:bg-gray-50 dark:hover:bg-white/5" onClick={() => { const n = applyTemplate(tp.id, today, null); setTplOpen(false); toast({ title: `Added ${n} tasks from "${tp.name}"`, tone: 'success' }); }}>
              <div className="font-semibold">{tp.name}</div>
              <div className="text-xs muted">{tp.items.length} tasks · {tp.items.reduce((s, i) => s + i.estPomos, 0)} pomodoros</div>
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}

export default function PomodoroPage({ addSignal }: { addSignal: number }) {
  const d = useData();
  const t = useTimer();
  return (
    <div className="min-h-full -m-4 md:-m-8 px-4 md:px-8 py-6 md:py-8 text-white transition-colors duration-700" style={{ background: d.settings.colors[t.mode] }}>
      <div className="max-w-[620px] mx-auto">
        <TimerPanel variant="full" />
        <div className="mt-8">
          <DailyTracker addSignal={addSignal} />
        </div>
      </div>
    </div>
  );
}
