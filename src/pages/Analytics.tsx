import { useMemo, useState } from 'react';
import { ResponsiveContainer, LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell, Legend } from 'recharts';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import { useData } from '../lib/store';
import { completedPomosIn, groupMinutes, minutesByDay, monthBuckets, plannedMinutes, recordsIn, sumMinutes, tasksCompletedOn } from '../lib/stats';
import { fmtDateShort, fmtDuration, getPeriod, parseKey, toHours, type PeriodKind, dateKey } from '../lib/time';
import { PageHeader, PeriodNav, Segmented } from '../ui/kit';
import { useProjectColor, NO_PROJECT_COLOR } from './Reports';

function Delta({ cur, prev, unit = '' }: { cur: number; prev: number; unit?: string }) {
  if (!prev && !cur) return <span className="text-xs faint">no data in either period</span>;
  if (!prev) return <span className="text-xs text-green-600 flex items-center gap-0.5"><ArrowUpRight size={13} />new vs previous</span>;
  const pct = Math.round(((cur - prev) / prev) * 100);
  const Icon = pct > 0 ? ArrowUpRight : pct < 0 ? ArrowDownRight : Minus;
  return <span className={`text-xs flex items-center gap-0.5 ${pct > 0 ? 'text-green-600' : pct < 0 ? 'text-red-600' : 'faint'}`}><Icon size={13} />{pct > 0 ? '+' : ''}{pct}% vs previous{unit}</span>;
}

export default function AnalyticsPage() {
  const d = useData();
  const [kind, setKind] = useState<PeriodKind>('week');
  const [offset, setOffset] = useState(0);
  const ws = d.settings.weekStart;
  const p = getPeriod(kind, offset, ws);
  const prev = getPeriod(kind, offset - 1, ws);
  const color = useProjectColor();

  const recs = recordsIn(d, p.from, p.to);
  const prevRecs = recordsIn(d, prev.from, prev.to);
  const focus = sumMinutes(recs);
  const prevFocus = sumMinutes(prevRecs);
  const pomos = completedPomosIn(d, p.from, p.to);
  const prevPomos = completedPomosIn(d, prev.from, prev.to);
  const plannedTasks = d.tasks.filter((t) => t.plannedDate && t.plannedDate >= p.from && t.plannedDate <= p.to);
  const doneInPeriod = tasksCompletedOn(d, p.from, p.to).length;
  const rate = plannedTasks.length ? plannedTasks.filter((t) => t.status === 'completed').length / plannedTasks.length : null;
  const planned = plannedMinutes(d, p.from, p.to);
  const activeDays = new Set(recs.map((r) => r.date)).size;

  const trend = useMemo(() => {
    if (kind === 'year') return monthBuckets(d, parseKey(p.from).getFullYear()).map((m, i) => {
      const prevYear = monthBuckets(d, parseKey(p.from).getFullYear() - 1)[i];
      return { label: m.label, current: toHours(m.minutes, 2), previous: toHours(prevYear.minutes, 2) };
    });
    if (kind === 'day') {
      const hours = Array.from({ length: 24 }, (_, h) => ({ label: `${h}:00`, current: 0, previous: 0 }));
      for (const r of recs) hours[new Date(r.start).getHours()].current += Math.round((r.minutes / 60) * 100) / 100;
      for (const r of prevRecs) hours[new Date(r.start).getHours()].previous += Math.round((r.minutes / 60) * 100) / 100;
      return hours.slice(6, 23);
    }
    const cur = [...minutesByDay(d, p.from, p.to).entries()];
    const pr = [...minutesByDay(d, prev.from, prev.to).values()];
    return cur.map(([k, v], i) => ({ label: kind === 'week' ? fmtDateShort(k).split(' ')[0] : String(parseKey(k).getDate()), current: toHours(v, 2), previous: toHours(pr[i] || 0, 2) }));
  }, [d, kind, p.from, p.to, prev.from, prev.to, recs, prevRecs]);

  const byProject = groupMinutes(recs, (r) => r.projectName || 'No Project').map(([name, value]) => ({ name, hours: toHours(value, 2), value }));
  const byCategory = groupMinutes(recs, (r) => d.categories.find((c) => c.id === r.categoryId)?.name || 'Uncategorised').map(([name, value]) => ({ name, value, color: d.categories.find((c) => c.name === name)?.color || NO_PROJECT_COLOR }));

  // planned vs actual per day (week/month) or per month (year)
  const pva = useMemo(() => {
    if (kind === 'year') {
      const y = parseKey(p.from).getFullYear();
      return Array.from({ length: 12 }, (_, m) => {
        const f = dateKey(new Date(y, m, 1)); const t = dateKey(new Date(y, m + 1, 0));
        return { label: new Date(y, m, 1).toLocaleDateString(undefined, { month: 'short' }), Planned: toHours(plannedMinutes(d, f, t), 2), Actual: toHours(sumMinutes(recordsIn(d, f, t)), 2) };
      });
    }
    return p.keys.map((k) => ({ label: kind === 'month' ? String(parseKey(k).getDate()) : fmtDateShort(k).split(' ')[0], Planned: toHours(plannedMinutes(d, k, k), 2), Actual: toHours(sumMinutes(recordsIn(d, k, k)), 2) }));
  }, [d, kind, p.from, p.keys]);

  const kpis: [string, string, React.ReactNode][] = [
    [`${p.kind === 'day' ? 'Daily' : p.kind === 'week' ? 'Weekly' : p.kind === 'month' ? 'Monthly' : 'Yearly'} focus`, focus >= 60 ? `${toHours(focus)}h` : fmtDuration(focus), <Delta cur={focus} prev={prevFocus} />],
    ['Pomodoro sessions', String(pomos), <Delta cur={pomos} prev={prevPomos} />],
    ['Task completion rate', rate === null ? '—' : `${Math.round(rate * 100)}%`, <span className="text-xs faint">{plannedTasks.filter((t) => t.status === 'completed').length}/{plannedTasks.length} planned · {doneInPeriod} completed in period</span>],
    ['Planned vs actual', planned ? `${Math.round((focus / planned) * 100)}%` : '—', <span className="text-xs faint">{fmtDuration(focus)} of {fmtDuration(planned)} planned</span>],
    ['Avg per active day', activeDays ? fmtDuration(focus / activeDays) : '—', <span className="text-xs faint">{activeDays} active day(s)</span>],
  ];

  return (
    <div className="max-w-[1240px] mx-auto">
      <PageHeader title="Analytics" sub={`${p.label} · ${p.from === p.to ? p.from : `${p.from} → ${p.to}`}, compared with the previous ${kind}`} actions={<>
        <Segmented value={kind} onChange={(k) => { setKind(k); setOffset(0); }} options={[{ id: 'day', label: 'Daily' }, { id: 'week', label: 'Weekly' }, { id: 'month', label: 'Monthly' }, { id: 'year', label: 'Yearly' }]} />
        <PeriodNav label={p.label} onPrev={() => setOffset(offset - 1)} onNext={() => setOffset(offset + 1)} disableNext={offset >= 0} />
      </>} />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
        {kpis.map(([k, v, sub]) => <div key={k} className="card p-4"><div className="text-xs muted font-semibold">{k}</div><div className="font-display text-3xl font-extrabold mt-1 leading-none">{v}</div><div className="mt-1.5">{sub}</div></div>)}
      </div>

      <div className="grid lg:grid-cols-[1.6fr_1fr] gap-4">
        <section className="card p-5">
          <h2 className="h-sec mb-3">Productivity trend (hours)</h2>
          <div className="h-[280px]">
            <ResponsiveContainer>
              <LineChart data={trend} margin={{ left: -18, right: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(127,127,127,.2)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => `${v} h`} />
                <Legend />
                <Line type="monotone" dataKey="current" name={p.label} stroke={d.settings.colors.pomodoro} strokeWidth={2.5} dot={false} />
                <Line type="monotone" dataKey="previous" name="Previous period" stroke="#9aa0ad" strokeDasharray="4 4" strokeWidth={1.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
        <section className="card p-5">
          <h2 className="h-sec mb-3">Category distribution</h2>
          {byCategory.length ? (
            <div className="h-[280px]">
              <ResponsiveContainer>
                <PieChart>
                  <Pie data={byCategory} dataKey="value" nameKey="name" innerRadius={60} outerRadius={95} paddingAngle={2}>
                    {byCategory.map((c) => <Cell key={c.name} fill={c.color} />)}
                  </Pie>
                  <Tooltip formatter={(v: number) => fmtDuration(v)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : <div className="h-[280px] flex items-center justify-center text-sm muted">No focus recorded in this period.</div>}
        </section>
        <section className="card p-5">
          <h2 className="h-sec mb-3">Planned vs actual focus (hours)</h2>
          <div className="h-[260px]">
            <ResponsiveContainer>
              <BarChart data={pva} margin={{ left: -18 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(127,127,127,.2)" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip formatter={(v: number) => `${v} h`} />
                <Legend />
                <Bar dataKey="Planned" fill="#c9ccd4" radius={[3, 3, 0, 0]} />
                <Bar dataKey="Actual" fill={d.settings.colors.pomodoro} radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="text-xs faint mt-2">Planned = estimates of tasks planned on each day.</p>
        </section>
        <section className="card p-5">
          <h2 className="h-sec mb-3">Project productivity</h2>
          {byProject.length ? (
            <div style={{ height: Math.max(160, byProject.length * 38) }}>
              <ResponsiveContainer>
                <BarChart data={byProject} layout="vertical" margin={{ left: 10, right: 20 }}>
                  <XAxis type="number" tick={{ fontSize: 11 }} unit="h" />
                  <YAxis type="category" dataKey="name" width={110} tick={{ fontSize: 11 }} />
                  <Tooltip formatter={(v: number) => `${v} h`} />
                  <Bar dataKey="hours" radius={[0, 4, 4, 0]}>{byProject.map((x) => <Cell key={x.name} fill={color(x.name)} />)}</Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : <div className="h-[160px] flex items-center justify-center text-sm muted">No focus recorded in this period.</div>}
        </section>
      </div>
    </div>
  );
}
