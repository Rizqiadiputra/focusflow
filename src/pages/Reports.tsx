import { useEffect, useMemo, useState } from 'react';
import { Clock, CalendarDays, Flame, Trophy, LineChart as LineIcon, List, Crown, Download, PlusCircle, Search, Timer, CheckCircle2, Copy } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell } from 'recharts';
import { useData } from '../lib/store';
import { completedPomosIn, groupMinutes, minutesByDay, monthBuckets, recordsIn, sessionsByTask, streaks, sumMinutes, tasksCompletedOn, weekBuckets, countable } from '../lib/stats';
import { deleteRecord, saveRecord } from '../lib/actions';
import { buildReport, type ExportOptions } from '../lib/csv';
import { confirmDialog, copyText, downloadFile } from '../lib/services';
import { addDays, fmtDate, fmtDateShort, fmtDuration, fmtHM, getPeriod, hhmm, parseKey, todayKey, toHours, type PeriodKind } from '../lib/time';
import { Empty, Field, Menu, Modal, PageHeader, PeriodNav, Pager, SampleBadge, Segmented, Stat, cx, Dot } from '../ui/kit';
import type { FocusRecord } from '../types';

export const NO_PROJECT_COLOR = '#c4c7cf';

export function useProjectColor() {
  const d = useData();
  return (name: string, id?: string | null) => d.projects.find((p) => (id ? p.id === id : p.name === name))?.color || NO_PROJECT_COLOR;
}

export default function ReportsPage() {
  const [tab, setTab] = useState<'summary' | 'detail' | 'ranking'>('summary');
  const [dl, setDl] = useState(false);
  return (
    <div className="max-w-[1100px] mx-auto">
      <PageHeader title="Reports" sub="Every number here comes from your recorded focus sessions." actions={<button className="btn-outline" onClick={() => setDl(true)}><Download size={16} /> Download report</button>} />
      <div className="card p-1 grid grid-cols-3 mb-5">
        {([['summary', 'Summary', <LineIcon size={16} />], ['detail', 'Detail', <List size={16} />], ['ranking', 'Ranking', <Crown size={16} />]] as const).map(([id, label, icon]) => (
          <button key={id} onClick={() => setTab(id)} className={cx('h-11 rounded-xl font-semibold flex items-center justify-center gap-2 transition', tab === id ? 'bg-white dark:bg-white/10 shadow-sm text-[var(--mode)]' : 'muted hover:text-ink')}>{icon}{label}</button>
        ))}
      </div>
      {tab === 'summary' && <Summary />}
      {tab === 'detail' && <Detail onDownload={() => setDl(true)} />}
      {tab === 'ranking' && <Ranking />}
      <DownloadModal open={dl} onClose={() => setDl(false)} />
    </div>
  );
}

function Summary() {
  const d = useData();
  const [kind, setKind] = useState<'week' | 'month' | 'year'>(d.settings.defaultPeriod);
  const [offset, setOffset] = useState(0);
  const period = getPeriod(kind, offset, d.settings.weekStart);
  const allMin = sumMinutes(d.records.filter(countable));
  const st = streaks(d);
  const color = useProjectColor();

  const recs = recordsIn(d, period.from, period.to);
  const chart = useMemo(() => {
    if (kind === 'year') return monthBuckets(d, parseKey(period.from).getFullYear()).map((m) => ({ label: m.label, hours: toHours(m.minutes, 2) }));
    const m = minutesByDay(d, period.from, period.to);
    return [...m.entries()].map(([k, v]) => ({ label: kind === 'week' ? fmtDateShort(k) : String(parseKey(k).getDate()), key: k, hours: toHours(v, 2) }));
  }, [d, kind, period.from, period.to]);
  const byProject = groupMinutes(recs, (r) => r.projectName || 'No Project');
  const total = sumMinutes(recs);

  return (
    <div className="space-y-5">
      <section>
        <h2 className="h-sec mb-3">Activity summary</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          <Stat label="Hours focused" value={toHours(allMin)} sub={fmtDuration(allMin)} icon={<Clock size={16} />} accent="var(--mode)" />
          <Stat label="Days accessed" value={d.meta.accessDays.length} icon={<CalendarDays size={16} />} accent="var(--mode)" />
          <Stat label="Day streak" value={st.current} sub={`Longest: ${st.longest} days`} icon={<Flame size={16} />} accent="var(--mode)" />
          <Stat label="Longest streak" value={st.longest} sub="consecutive focus days" icon={<Trophy size={16} />} />
          <Stat label="Pomodoro sessions" value={d.sessions.filter((s) => s.mode === 'pomodoro' && s.status === 'completed').length} sub={`${d.sessions.filter((s) => s.status === 'interrupted').length} interrupted`} icon={<Timer size={16} />} />
          <Stat label="Completed tasks" value={d.tasks.filter((t) => t.status === 'completed').length} icon={<CheckCircle2 size={16} />} />
        </div>
      </section>

      <section className="card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="h-sec">Focus hours</h2>
          <div className="flex flex-wrap items-center gap-2">
            <Segmented value={kind} onChange={(k) => { setKind(k); setOffset(0); }} options={[{ id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }, { id: 'year', label: 'Year' }]} />
            <PeriodNav label={period.label} onPrev={() => setOffset(offset - 1)} onNext={() => setOffset(offset + 1)} disableNext={offset >= 0} />
          </div>
        </div>
        <div className="h-[300px] relative">
          {!recs.length && <div className="absolute inset-0 flex items-center justify-center text-sm muted pointer-events-none">No focus recorded in this period.</div>}
          <ResponsiveContainer>
            <BarChart data={chart} margin={{ left: -18, right: 6 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(127,127,127,.2)" vertical={false} />
              <XAxis dataKey="label" tick={{ fontSize: 11 }} interval={kind === 'month' ? 1 : 0} angle={kind === 'week' ? -20 : 0} textAnchor={kind === 'week' ? 'end' : 'middle'} height={kind === 'week' ? 50 : 30} />
              <YAxis tick={{ fontSize: 11 }} allowDecimals />
              <Tooltip formatter={(v: number) => [`${v} h`, 'Focus']} cursor={{ fill: 'rgba(127,127,127,.08)' }} />
              <Bar dataKey="hours" fill={d.settings.colors.pomodoro} radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <div className="grid md:grid-cols-[1fr_220px] gap-6 mt-4 items-center">
          <table className="w-full tbl text-sm">
            <thead><tr><th>Project</th><th className="text-right">Time (HH:MM)</th><th className="text-right">Share</th></tr></thead>
            <tbody>
              {byProject.map(([name, min]) => (
                <tr key={name}><td><span className="flex items-center gap-2"><Dot color={color(name)} />{name}</span></td><td className="text-right tabular-nums font-semibold">{fmtHM(min)}</td><td className="text-right muted">{total ? Math.round((min / total) * 100) : 0}%</td></tr>
              ))}
              <tr><td className="font-bold">Total</td><td className="text-right tabular-nums font-extrabold text-lg">{fmtHM(total)}</td><td /></tr>
            </tbody>
          </table>
          {byProject.length > 0 && (
            <div className="h-[200px]">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={byProject.map(([name, value]) => ({ name, value }))} dataKey="value" innerRadius={55} outerRadius={85} paddingAngle={2}>
                    {byProject.map(([name]) => <Cell key={name} fill={color(name)} />)}
                  </Pie>
                  <Tooltip formatter={(v: number) => fmtDuration(v)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}

// ───────────────────────── Detail ─────────────────────────
interface RecForm { id?: string; date: string; startHM: string; endHM: string; taskName: string; projectId: string; minutes: string; notes: string }
const emptyForm = (): RecForm => ({ date: todayKey(), startHM: '', endHM: '', taskName: '', projectId: '', minutes: '', notes: '' });

function Detail({ onDownload }: { onDownload: () => void }) {
  const d = useData();
  const [q, setQ] = useState('');
  const [from, setFrom] = useState(addDays(todayKey(), -30));
  const [to, setTo] = useState(todayKey());
  const [project, setProject] = useState('all');
  const [page, setPage] = useState(1);
  const [form, setForm] = useState<RecForm | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const PER = 10;

  const rows = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return d.records
      .filter((r) => r.date >= from && r.date <= to)
      .filter((r) => project === 'all' || (project === 'none' ? !r.projectId && !r.projectName : r.projectId === project))
      .filter((r) => !ql || r.taskName.toLowerCase().includes(ql) || r.projectName.toLowerCase().includes(ql) || r.notes.toLowerCase().includes(ql))
      .sort((a, b) => b.start - a.start);
  }, [d.records, q, from, to, project]);
  const pages = Math.max(1, Math.ceil(rows.length / PER));
  useEffect(() => { if (page > pages) setPage(pages); }, [page, pages]);
  const view = rows.slice((page - 1) * PER, page * PER);

  // auto-calculate minutes from start/end
  const setTimes = (patch: Partial<RecForm>) => {
    setForm((f) => {
      const n = { ...f!, ...patch };
      if (n.startHM && n.endHM && n.endHM > n.startHM && (patch.startHM !== undefined || patch.endHM !== undefined)) {
        const [a, b] = [n.startHM, n.endHM].map((x) => { const [h, m] = x.split(':').map(Number); return h * 60 + m; });
        n.minutes = String(b - a);
      }
      return n;
    });
    setErr(null);
  };
  const submit = () => {
    if (!form) return;
    const e = saveRecord({ id: form.id, date: form.date, startHM: form.startHM, endHM: form.endHM, taskId: null, taskName: form.taskName, projectId: form.projectId || null, minutes: Number(form.minutes), notes: form.notes });
    if (e) setErr(e); else { setForm(null); setErr(null); }
  };
  const edit = (r: FocusRecord) => { setErr(null); setForm({ id: r.id, date: r.date, startHM: hhmm(r.start), endHM: hhmm(r.end), taskName: r.taskName, projectId: r.projectId || '', minutes: String(r.minutes), notes: r.notes }); };

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 className="h-sec">Focus time detail</h2>
        <div className="flex gap-2">
          <button className="btn-outline" onClick={() => { setErr(null); setForm(emptyForm()); }}><PlusCircle size={16} /> Insert</button>
          <button className="btn-outline" onClick={onDownload}><Download size={16} /> Download</button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 mb-4">
        <div className="relative flex-1 min-w-[180px]"><Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 faint" /><input className="input pl-9" placeholder="Search task, project, notes" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} aria-label="Search records" /></div>
        <input type="date" className="input w-auto" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} aria-label="From date" />
        <input type="date" className="input w-auto" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} aria-label="To date" />
        <select className="input w-auto" value={project} onChange={(e) => { setProject(e.target.value); setPage(1); }} aria-label="Project filter"><option value="all">All projects</option><option value="none">No project</option>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
      </div>

      {form && (
        <div className="rounded-2xl border border-line dark:border-line-dark p-4 mb-4 bg-gray-50/60 dark:bg-white/5">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Field label="Date *"><input type="date" className="input" max={todayKey()} value={form.date} onChange={(e) => setTimes({ date: e.target.value })} /></Field>
            <Field label="Start time"><input type="time" className="input" value={form.startHM} onChange={(e) => setTimes({ startHM: e.target.value })} /></Field>
            <Field label="End time"><input type="time" className="input" value={form.endHM} onChange={(e) => setTimes({ endHM: e.target.value })} /></Field>
            <Field label="Minutes *" hint={form.startHM && form.endHM ? 'Calculated from start/end' : undefined}><input className="input" inputMode="numeric" value={form.minutes} onChange={(e) => setTimes({ minutes: e.target.value.replace(/\D/g, '') })} /></Field>
            <Field label="Task name *" className="col-span-2"><input className="input" list="ff-task-names" placeholder="task" value={form.taskName} onChange={(e) => setTimes({ taskName: e.target.value })} data-autofocus /></Field>
            <Field label="Project"><select className="input" value={form.projectId} onChange={(e) => setTimes({ projectId: e.target.value })}><option value="">No project</option>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label="Notes"><input className="input" value={form.notes} onChange={(e) => setTimes({ notes: e.target.value })} /></Field>
          </div>
          <datalist id="ff-task-names">{d.tasks.map((t) => <option key={t.id} value={t.name} />)}</datalist>
          {err && <div className="text-sm text-red-600 mt-2">{err}</div>}
          <div className="flex justify-end gap-2 mt-3"><button className="btn-ghost" onClick={() => setForm(null)}>Cancel</button><button className="btn-primary px-6" onClick={submit}>Save</button></div>
        </div>
      )}

      {view.length ? (
        <table className="w-full tbl text-sm stack-sm">
          <thead><tr><th>Date</th><th>Project / Task</th><th className="text-right">Minutes</th><th className="w-10" /></tr></thead>
          <tbody>
            {view.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap"><div className="font-semibold muted">{fmtDate(r.date)}</div><div className="text-xs faint">{hhmm(r.start)} ~ {r.status === 'in_progress' ? 'now' : hhmm(r.end)}</div></td>
                <td>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="chip bg-gray-100 dark:bg-white/10 text-ink-soft dark:text-gray-300">{r.projectName || 'No Project'}</span>
                    <span className="font-bold">{r.taskName}</span>
                    {r.status === 'interrupted' && <span className="chip bg-orange-100 text-orange-700 dark:bg-orange-500/15 dark:text-orange-300">Interrupted</span>}
                    {r.status === 'in_progress' && <span className="chip bg-green-100 text-green-700">Running</span>}
                    {r.source === 'manual' && <span className="chip bg-gray-100 dark:bg-white/10">Manual</span>}
                    {r.isSample && <SampleBadge />}
                  </div>
                  {r.notes && <div className="text-xs muted mt-0.5">{r.notes}</div>}
                </td>
                <td className="text-right font-bold tabular-nums text-base">{r.minutes}</td>
                <td>{r.status !== 'in_progress' && <Menu items={[{ label: 'Edit', onClick: () => edit(r) }, { label: 'Delete', danger: true, onClick: async () => { if (await confirmDialog('Delete this focus record?', 'Reports and analytics will no longer include it.', { danger: true, confirmLabel: 'Delete' })) deleteRecord(r.id); } }]} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <Empty title="No focus records" body="Records appear automatically when you run Pomodoros, or insert them manually." />}
      <div className="flex items-center justify-between mt-2 text-xs muted"><span>{rows.length} record(s) · {fmtDuration(sumMinutes(rows.filter(countable)))}</span></div>
      <Pager page={page} pages={pages} onChange={setPage} />
    </section>
  );
}

// ───────────────────────── Ranking ─────────────────────────
function RankList({ title, rows, unit = 'min' }: { title: string; rows: { name: string; value: number; color?: string }[]; unit?: 'min' | 'count' }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="card p-5">
      <h3 className="h-sec mb-3 flex items-center gap-2"><Crown size={15} className="text-amber-500" />{title}</h3>
      {rows.length ? (
        <ol className="space-y-2.5">
          {rows.slice(0, 7).map((r, i) => (
            <li key={r.name + i} className="text-sm">
              <div className="flex justify-between gap-2 mb-1"><span className="truncate"><b className="faint mr-2 tabular-nums">{i + 1}</b>{r.name}</span><span className="font-semibold tabular-nums shrink-0">{unit === 'min' ? fmtDuration(r.value) : `${r.value} sessions`}</span></div>
              <div className="h-2 rounded-full bg-gray-100 dark:bg-white/10"><div className="h-full rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: r.color || 'var(--mode)' }} /></div>
            </li>
          ))}
        </ol>
      ) : <div className="text-sm muted">No data yet.</div>}
    </section>
  );
}

function Ranking() {
  const d = useData();
  const [range, setRange] = useState<'all' | 'month' | 'year'>('all');
  const color = useProjectColor();
  const p = range === 'all' ? null : getPeriod(range, 0, d.settings.weekStart);
  const recs = p ? recordsIn(d, p.from, p.to) : d.records.filter(countable);
  const byProject = groupMinutes(recs, (r) => r.projectName || 'No Project').map(([name, value]) => ({ name, value, color: color(name) }));
  const byTask = groupMinutes(recs, (r) => r.taskName).map(([name, value]) => ({ name, value }));
  const byDay = groupMinutes(recs, (r) => r.date).map(([k, value]) => ({ name: fmtDate(k), value }));
  const byWeek = weekBuckets({ ...d, records: recs }, d.settings.weekStart).map(([k, value]) => ({ name: `Week of ${fmtDate(k)}`, value }));
  const byMonth = groupMinutes(recs, (r) => r.date.slice(0, 7)).map(([k, value]) => ({ name: parseKey(k + '-01').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }), value }));
  const sess = sessionsByTask(d, p?.from, p?.to).map((x) => ({ name: x.name, value: x.count }));
  return (
    <div>
      <div className="flex justify-end mb-3"><Segmented value={range} onChange={setRange} options={[{ id: 'all', label: 'All time' }, { id: 'year', label: 'This year' }, { id: 'month', label: 'This month' }]} /></div>
      <div className="grid md:grid-cols-2 gap-4">
        <RankList title="Most productive projects" rows={byProject} />
        <RankList title="Most focused tasks" rows={byTask} />
        <RankList title="Most productive days" rows={byDay} />
        <RankList title="Most productive weeks" rows={byWeek} />
        <RankList title="Highest focus hours (months)" rows={byMonth} />
        <RankList title="Most completed sessions" rows={sess} unit="count" />
      </div>
    </div>
  );
}

// ───────────────────────── Download modal ─────────────────────────
export function DownloadModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const d = useData();
  const wk = getPeriod('week', 0, d.settings.weekStart);
  const [o, setO] = useState<ExportOptions>({ from: wk.from, to: todayKey(), includeTask: true, unit: 'minutes', delimiter: 'comma', kind: 'detailed', excel: true });
  const [err, setErr] = useState<string | null>(null);
  const res = useMemo(() => (o.from && o.to && o.from <= o.to ? buildReport(d, o) : null), [d, o]);
  const pomos = completedPomosIn(d, o.from, o.to);
  const go = async () => {
    if (!o.from || !o.to) return setErr('Choose both dates.');
    if (o.from > o.to) return setErr('"From" must be on or before "To".');
    if (!res) return;
    await downloadFile(res.filename, res.text, res.mime);
  };
  return (
    <Modal open={open} onClose={onClose} title="Download report" footer={<>
      <button className="btn-outline" onClick={() => res && copyText(res.text.replace(/^\ufeff/, ''))}><Copy size={15} /> Copy</button>
      <button className="btn-primary flex-1 sm:flex-none sm:px-8" onClick={go}>Download {o.delimiter === 'tab' ? 'TSV' : 'CSV'}</button>
    </>}>
      <div className="space-y-4">
        <Field label="From / To">
          <div className="flex items-center gap-2"><input type="date" className="input" value={o.from} onChange={(e) => { setO({ ...o, from: e.target.value }); setErr(null); }} /><span>–</span><input type="date" className="input" value={o.to} onChange={(e) => { setO({ ...o, to: e.target.value }); setErr(null); }} /></div>
        </Field>
        <div className="flex flex-wrap gap-2">
          {[['This week', wk.from, wk.to], ['This month', getPeriod('month', 0, d.settings.weekStart).from, todayKey()], ['This year', getPeriod('year', 0, d.settings.weekStart).from, todayKey()], ['Last 30 days', addDays(todayKey(), -29), todayKey()]].map(([l, f, t]) => (
            <button key={l} className="btn-outline h-8 text-xs" onClick={() => setO({ ...o, from: f, to: t })}>{l}</button>
          ))}
        </div>
        <Field label="Report"><Segmented value={o.kind} onChange={(k) => setO({ ...o, kind: k })} options={[{ id: 'detailed', label: 'Detailed (each session)' }, { id: 'summary', label: 'Summary (per day & project)' }]} /></Field>
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="w-5 h-5" checked={o.includeTask} onChange={(e) => setO({ ...o, includeTask: e.target.checked })} /> Include task</label>
        <Field label="Focus time"><Segmented value={o.unit} onChange={(u) => setO({ ...o, unit: u })} options={[{ id: 'minutes', label: 'Minutes' }, { id: 'hours', label: 'Hours' }]} /></Field>
        <Field label="Delimiter"><Segmented value={o.delimiter} onChange={(u) => setO({ ...o, delimiter: u })} options={[{ id: 'comma', label: 'Comma' }, { id: 'tab', label: 'Tab' }]} /></Field>
        <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" className="w-5 h-5" checked={o.excel} onChange={(e) => setO({ ...o, excel: e.target.checked })} /> Excel-compatible (UTF-8 BOM)</label>
        <div className="text-xs muted rounded-xl bg-gray-50 dark:bg-white/5 p-3">{res ? `${res.rows} row(s) · ${pomos} completed Pomodoro(s) in range · file: ${res.filename}` : 'Choose a valid date range.'}</div>
        {err && <div className="text-sm text-red-600">{err}</div>}
      </div>
    </Modal>
  );
}
