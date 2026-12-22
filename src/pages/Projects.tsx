import { useState } from 'react';
import { Plus, FolderKanban, Pencil, Trash2, Tag } from 'lucide-react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid } from 'recharts';
import { useData } from '../lib/store';
import { deleteCategory, deleteProject, saveCategory, saveProject } from '../lib/actions';
import { confirmDialog } from '../lib/services';
import { countable, estMinutes, sumMinutes } from '../lib/stats';
import { fmtDate, fmtDuration, toHours } from '../lib/time';
import { ColorPicker, Dot, Empty, Field, Modal, PageHeader, Progress, SampleBadge } from '../ui/kit';
import { TaskCard } from '../ui/TaskParts';
import type { Category, Project } from '../types';

export function projectStats(d: ReturnType<typeof useData>, p: Project) {
  const tasks = d.tasks.filter((t) => t.projectId === p.id);
  const done = tasks.filter((t) => t.status === 'completed').length;
  const recs = d.records.filter((r) => countable(r) && r.projectId === p.id);
  const actual = sumMinutes(recs);
  const est = tasks.reduce((s, t) => s + estMinutes(t, d.settings.pomodoroMin), 0);
  const pomos = d.sessions.filter((s) => s.projectId === p.id && s.mode === 'pomodoro' && s.status === 'completed').length;
  return { tasks, total: tasks.length, done, pending: tasks.length - done, actual, est, pomos, rate: tasks.length ? done / tasks.length : 0 };
}

export default function ProjectsPage() {
  const d = useData();
  const [edit, setEdit] = useState<Partial<Project> | null>(null);
  const [catEdit, setCatEdit] = useState<Partial<Category> | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const chart = d.projects.map((p) => { const s = projectStats(d, p); return { name: p.name, Estimated: toHours(s.est), Actual: toHours(s.actual) }; });

  return (
    <div className="max-w-[1240px] mx-auto">
      <PageHeader title="Projects" sub={`${d.projects.length} projects · ${d.categories.length} categories`} actions={<>
        <button className="btn-outline" onClick={() => { setErr(null); setCatEdit({ name: '', color: '#8d99ae' }); }}><Tag size={16} /> New category</button>
        <button className="btn-primary" onClick={() => { setErr(null); setEdit({ name: '', color: '#3d7ea6', status: 'active', description: '' }); }}><Plus size={16} /> New project</button>
      </>} />

      {d.projects.length ? (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {d.projects.map((p) => {
            const s = projectStats(d, p);
            return (
              <div key={p.id} className="card overflow-hidden flex flex-col">
                <div className="h-2" style={{ background: p.color }} />
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-lg truncate flex items-center gap-2">{p.name}{p.isSample && <SampleBadge />}</div>
                      <div className="text-xs muted capitalize">{p.status.replace('_', ' ')}{p.deadline ? ` · due ${fmtDate(p.deadline)}` : ''}</div>
                    </div>
                    <div className="flex">
                      <button className="btn-icon" aria-label="Edit project" onClick={() => { setErr(null); setEdit(p); }}><Pencil size={16} /></button>
                      <button className="btn-icon" aria-label="Delete project" onClick={async () => { if (await confirmDialog(`Delete project "${p.name}"?`, 'Its tasks are kept without a project. Focus records keep the project name.', { danger: true, confirmLabel: 'Delete' })) deleteProject(p.id); }}><Trash2 size={16} /></button>
                    </div>
                  </div>
                  {p.description && <p className="text-sm muted mt-2 line-clamp-2">{p.description}</p>}
                  <div className="grid grid-cols-3 gap-2 mt-4 text-center">
                    <div><div className="font-display text-2xl font-extrabold">{s.total}</div><div className="text-[11px] muted">Tasks</div></div>
                    <div><div className="font-display text-2xl font-extrabold">{s.done}</div><div className="text-[11px] muted">Completed</div></div>
                    <div><div className="font-display text-2xl font-extrabold">{s.pending}</div><div className="text-[11px] muted">Pending</div></div>
                  </div>
                  <div className="mt-4">
                    <div className="flex justify-between text-xs mb-1"><span className="muted">Completion</span><b>{Math.round(s.rate * 100)}%</b></div>
                    <Progress value={s.rate} color={p.color} />
                  </div>
                  <div className="mt-3">
                    <div className="flex justify-between text-xs mb-1"><span className="muted">Actual vs estimated focus</span><b>{fmtDuration(s.actual)} / {fmtDuration(s.est)}</b></div>
                    <Progress value={s.est ? s.actual / s.est : 0} color={s.actual > s.est && s.est > 0 ? '#d1495b' : '#38858a'} />
                  </div>
                  <div className="text-xs muted mt-3">{s.pomos} pomodoros · {toHours(s.actual)} focus hours</div>
                  <button className="btn-ghost mt-3 self-start -ml-2" onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? 'Hide tasks' : `Show ${s.total} tasks`}</button>
                  {open === p.id && <div className="space-y-2 mt-2">{s.tasks.length ? s.tasks.map((t) => <TaskCard key={t.id} task={t} visibleIds={s.tasks.map((x) => x.id)} onEdit={() => {}} draggable={false} />) : <div className="text-sm muted">No tasks yet.</div>}</div>}
                </div>
              </div>
            );
          })}
        </div>
      ) : <div className="card"><Empty icon={<FolderKanban size={32} />} title="No projects yet" body="Group tasks into projects to track focus hours and progress." action={<button className="btn-primary" onClick={() => setEdit({ name: '', color: '#3d7ea6', status: 'active' })}>Create project</button>} /></div>}

      {d.projects.length > 0 && (
        <div className="card p-5 mt-4">
          <h2 className="h-sec mb-3">Estimated vs actual focus hours by project</h2>
          <div className="h-[280px]">
            <ResponsiveContainer>
              <BarChart data={chart} margin={{ left: -10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(127,127,127,.2)" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} interval={0} angle={-20} textAnchor="end" height={60} />
                <YAxis tick={{ fontSize: 12 }} unit="h" />
                <Tooltip formatter={(v: number) => `${v}h`} />
                <Legend />
                <Bar dataKey="Estimated" fill="#c9ccd4" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Actual" fill={d.settings.colors.pomodoro} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="card p-5 mt-4">
        <h2 className="h-sec mb-3">Categories</h2>
        <div className="flex flex-wrap gap-2">
          {d.categories.map((c) => (
            <span key={c.id} className="inline-flex items-center gap-2 rounded-xl border border-line dark:border-line-dark pl-3 pr-1 h-9 text-sm">
              <Dot color={c.color} />{c.name}
              <span className="text-xs faint">{d.tasks.filter((t) => t.categoryId === c.id).length}</span>
              <button className="btn-icon w-7 h-7" aria-label="Edit category" onClick={() => setCatEdit(c)}><Pencil size={13} /></button>
              <button className="btn-icon w-7 h-7" aria-label="Delete category" onClick={async () => { if (await confirmDialog(`Delete category "${c.name}"?`, 'Tasks keep everything else.', { danger: true })) deleteCategory(c.id); }}><Trash2 size={13} /></button>
            </span>
          ))}
          {!d.categories.length && <span className="text-sm muted">No categories yet.</span>}
        </div>
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? 'Edit project' : 'New project'} footer={<>
        <button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn-primary" onClick={() => { const e = saveProject(edit as Project); if (e) setErr(e); else setEdit(null); }}>Save</button>
      </>}>
        {edit && (
          <div className="space-y-3">
            <Field label="Project name *"><input className="input" value={edit.name || ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} data-autofocus maxLength={120} /></Field>
            <Field label="Description"><textarea className="input min-h-[70px]" value={edit.description || ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <Field label="Color"><ColorPicker value={edit.color || '#3d7ea6'} onChange={(c) => setEdit({ ...edit, color: c })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Start date"><input type="date" className="input" value={edit.startDate || ''} onChange={(e) => setEdit({ ...edit, startDate: e.target.value || null })} /></Field>
              <Field label="Deadline"><input type="date" className="input" value={edit.deadline || ''} onChange={(e) => setEdit({ ...edit, deadline: e.target.value || null })} /></Field>
            </div>
            <Field label="Status"><select className="input" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value as Project['status'] })}><option value="active">Active</option><option value="on_hold">On hold</option><option value="completed">Completed</option><option value="archived">Archived</option></select></Field>
            {err && <div className="text-sm text-red-600">{err}</div>}
          </div>
        )}
      </Modal>

      <Modal open={!!catEdit} onClose={() => setCatEdit(null)} title={catEdit?.id ? 'Edit category' : 'New category'} footer={<>
        <button className="btn-ghost" onClick={() => setCatEdit(null)}>Cancel</button>
        <button className="btn-primary" onClick={() => { const e = saveCategory(catEdit as Category); if (e) setErr(e); else setCatEdit(null); }}>Save</button>
      </>}>
        {catEdit && (
          <div className="space-y-3">
            <Field label="Category name *"><input className="input" value={catEdit.name || ''} onChange={(e) => setCatEdit({ ...catEdit, name: e.target.value })} data-autofocus /></Field>
            <Field label="Color"><ColorPicker value={catEdit.color || '#8d99ae'} onChange={(c) => setCatEdit({ ...catEdit, color: c })} /></Field>
            {err && <div className="text-sm text-red-600">{err}</div>}
          </div>
        )}
      </Modal>
    </div>
  );
}
