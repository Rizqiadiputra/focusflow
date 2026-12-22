import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Target, Timer, Gauge, Plus, X } from 'lucide-react';
import { useData } from '../lib/store';
import { completedPomosOn, dayScore, dayTasks, isOverdue, recordsIn, sumMinutes, tasksCompletedOn } from '../lib/stats';
import { saveReview, scheduleTask, updateSettings } from '../lib/actions';
import { toast } from '../lib/services';
import { addDays, fmtDate, fmtDateLong, fmtDuration, todayKey } from '../lib/time';
import { Empty, Modal, PageHeader, Stat } from '../ui/kit';
import { PriorityChip } from '../ui/TaskParts';
import type { DailyReview } from '../types';

export default function ReviewPage() {
  const d = useData();
  const [day, setDay] = useState(todayKey());
  const existing = d.reviews.find((r) => r.id === day);
  const questions = existing?.questions?.length ? existing.questions : d.settings.reviewQuestions;
  const [answers, setAnswers] = useState<Record<string, string>>(existing?.answers || {});
  const [carry, setCarry] = useState<Set<string>>(new Set());
  const [editQ, setEditQ] = useState<string[] | null>(null);
  const [openPast, setOpenPast] = useState<DailyReview | null>(null);

  useEffect(() => { setAnswers(d.reviews.find((r) => r.id === day)?.answers || {}); setCarry(new Set()); }, [day]); // eslint-disable-line

  const tasks = dayTasks(d, day);
  const completed = tasksCompletedOn(d, day);
  const pomos = completedPomosOn(d, day);
  const focus = sumMinutes(recordsIn(d, day, day));
  const target = d.settings.dailyTargetPomos;
  const score = dayScore(d, day);
  const pending = tasks.filter((t) => t.status !== 'completed');
  const overdue = d.tasks.filter((t) => isOverdue(t) && !pending.includes(t));
  const tomorrow = addDays(day, 1);

  const build = (): DailyReview => ({
    id: day, date: day, answers, questions, savedAt: Date.now(), completed: existing?.completed || false,
    metrics: { completedTasks: completed.length, completedPomos: pomos, focusMinutes: focus, targetPomos: target, score: score.score },
  });

  return (
    <div className="max-w-[1100px] mx-auto">
      <PageHeader title="Daily Review" sub={fmtDateLong(day)} actions={<>
        <input type="date" className="input w-auto" max={todayKey()} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Review date" />
        {existing?.completed && <span className="chip bg-green-100 text-green-700 dark:bg-green-500/15 dark:text-green-300 h-8 px-3">Review completed</span>}
      </>} />

      <h2 className="h-sec mb-3">Daily achievement</h2>
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-6">
        <Stat label="Completed tasks" value={completed.length} icon={<CheckCircle2 size={16} />} />
        <Stat label="Completed pomodoros" value={pomos} icon={<Timer size={16} />} />
        <Stat label="Total focus time" value={fmtDuration(focus)} icon={<Clock size={16} />} />
        <Stat label="Target achievement" value={target ? `${Math.round((pomos / target) * 100)}%` : '—'} sub={`${pomos} of ${target} pomodoros`} icon={<Target size={16} />} />
        <Stat label="Productivity score" value={score.score ?? '—'} sub={score.parts.map((p) => `${p.label} ${Math.round(p.value * 100)}%`).join(' · ') || 'No data for this day'} icon={<Gauge size={16} />} />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <section className="card p-5">
          <h2 className="h-sec mb-1">Unfinished tasks</h2>
          <p className="text-xs muted mb-3">Select tasks to carry forward to {fmtDate(tomorrow)}.</p>
          {[...pending.map((t) => ({ t, tag: 'Pending' })), ...overdue.map((t) => ({ t, tag: 'Overdue' }))].map(({ t, tag }) => (
            <label key={t.id} className="flex items-center gap-3 py-2 border-b border-line dark:border-line-dark last:border-0 cursor-pointer">
              <input type="checkbox" className="w-5 h-5" checked={carry.has(t.id)} onChange={(e) => { const n = new Set(carry); e.target.checked ? n.add(t.id) : n.delete(t.id); setCarry(n); }} />
              <span className="flex-1 min-w-0"><span className="font-semibold text-sm block truncate">{t.name}</span><span className="flex gap-1 mt-0.5"><PriorityChip p={t.priority} /><span className={`chip ${tag === 'Overdue' ? 'bg-red-100 text-red-700' : 'bg-gray-100 dark:bg-white/10'}`}>{tag}{t.deadline ? ` · ${fmtDate(t.deadline)}` : ''}</span></span></span>
              <span className="text-xs faint tabular-nums">{t.actPomos}/{t.estPomos}</span>
            </label>
          ))}
          {!pending.length && !overdue.length && <Empty title="Nothing left unfinished" body="Every task planned for this day is done." />}
          {(pending.length > 0 || overdue.length > 0) && (
            <div className="flex gap-2 mt-3">
              <button className="btn-outline h-9" onClick={() => setCarry(new Set([...pending, ...overdue].map((t) => t.id)))}>Select all</button>
              <button className="btn-primary h-9" disabled={!carry.size} onClick={() => { carry.forEach((id) => scheduleTask(id, tomorrow)); toast({ title: `${carry.size} task(s) carried forward`, body: `Planned for ${fmtDate(tomorrow)}`, tone: 'success' }); setCarry(new Set()); }}>Carry forward ({carry.size})</button>
            </div>
          )}
        </section>

        <section className="card p-5">
          <div className="flex items-center justify-between mb-3"><h2 className="h-sec">Daily reflection</h2><button className="text-xs font-semibold muted hover:underline" onClick={() => setEditQ([...questions])}>Edit questions</button></div>
          <div className="space-y-3">
            {questions.map((q, i) => (
              <label key={i} className="block">
                <span className="label text-sm">{i + 1}. {q}</span>
                <textarea id={`ff-review-${i}`} className="input min-h-[70px]" value={answers[q] || ''} onChange={(e) => setAnswers({ ...answers, [q]: e.target.value })} />
              </label>
            ))}
          </div>
          <div className="flex justify-end gap-2 mt-4">
            <button className="btn-outline" onClick={() => { saveReview(build(), false); toast({ title: 'Review draft saved', tone: 'success' }); }}>Save draft</button>
            <button className="btn-primary" onClick={() => { saveReview(build(), true); toast({ title: 'Daily review completed', tone: 'success' }); }}>Complete review</button>
          </div>
        </section>
      </div>

      <section className="card p-5 mt-4">
        <h2 className="h-sec mb-3">Review history</h2>
        {d.reviews.length ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
            {[...d.reviews].sort((a, b) => b.date.localeCompare(a.date)).map((r) => (
              <button key={r.id} className="text-left rounded-xl border border-line dark:border-line-dark p-3 hover:bg-gray-50 dark:hover:bg-white/5" onClick={() => setOpenPast(r)}>
                <div className="font-semibold text-sm">{fmtDate(r.date)}</div>
                <div className="text-xs muted">{r.metrics.completedPomos} pomos · {fmtDuration(r.metrics.focusMinutes)} · score {r.metrics.score ?? '—'}</div>
                <div className="text-xs mt-1">{r.completed ? 'Completed' : 'Draft'}</div>
              </button>
            ))}
          </div>
        ) : <div className="text-sm muted">No reviews saved yet.</div>}
      </section>

      <Modal open={!!openPast} onClose={() => setOpenPast(null)} title={openPast ? `Review · ${fmtDate(openPast.date)}` : ''} wide footer={<button className="btn-outline" onClick={() => { setDay(openPast!.date); setOpenPast(null); }}>Open & edit</button>}>
        {openPast && <div className="space-y-3 text-sm">{openPast.questions.map((q) => <div key={q}><div className="font-semibold">{q}</div><div className="muted whitespace-pre-wrap">{openPast.answers[q] || '—'}</div></div>)}</div>}
      </Modal>

      <Modal open={!!editQ} onClose={() => setEditQ(null)} title="Reflection questions" footer={<>
        <button className="btn-ghost" onClick={() => setEditQ(null)}>Cancel</button>
        <button className="btn-primary" onClick={() => { const q = editQ!.map((x) => x.trim()).filter(Boolean); if (q.length) updateSettings({ reviewQuestions: q }); setEditQ(null); }}>Save</button>
      </>}>
        {editQ && (
          <div className="space-y-2">
            {editQ.map((q, i) => <div key={i} className="flex gap-2"><input className="input" value={q} onChange={(e) => setEditQ(editQ.map((x, k) => (k === i ? e.target.value : x)))} aria-label={`Question ${i + 1}`} /><button className="btn-icon" aria-label="Remove" onClick={() => setEditQ(editQ.filter((_, k) => k !== i))}><X size={16} /></button></div>)}
            <button className="btn-outline" onClick={() => setEditQ([...editQ, ''])}><Plus size={15} /> Add question</button>
            <p className="text-xs muted">Saved reviews keep the questions they were answered with.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
