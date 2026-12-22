import { useState } from 'react';
import { Plus, Copy, Pencil, Trash2, Play, X } from 'lucide-react';
import { useData } from '../lib/store';
import { applyTemplate, deleteTemplate, duplicateTemplate, saveTemplate, PRIORITIES } from '../lib/actions';
import { confirmDialog, toast } from '../lib/services';
import { todayKey, fmtDuration } from '../lib/time';
import { Field, Modal, PageHeader } from '../ui/kit';
import { PriorityChip } from '../ui/TaskParts';
import type { TaskTemplate, TemplateItem } from '../types';

export default function TemplatesPage() {
  const d = useData();
  const [edit, setEdit] = useState<Partial<TaskTemplate> & { items: TemplateItem[] } | null>(null);
  const [apply, setApply] = useState<TaskTemplate | null>(null);
  const [day, setDay] = useState(todayKey());
  const [proj, setProj] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const pm = d.settings.pomodoroMin;

  const setItem = (i: number, patch: Partial<TemplateItem>) => setEdit((e) => e && { ...e, items: e.items.map((x, k) => (k === i ? { ...x, ...patch } : x)) });

  return (
    <div className="max-w-[1240px] mx-auto">
      <PageHeader title="Templates" sub="Reusable task sets. Apply one to any day of the Daily Planner." actions={<button className="btn-primary" onClick={() => { setErr(null); setEdit({ name: '', description: '', items: [{ name: '', estPomos: 1, priority: 'medium', categoryId: null }] }); }}><Plus size={16} /> New template</button>} />
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {d.templates.map((t) => {
          const pomos = t.items.reduce((s, i) => s + i.estPomos, 0);
          return (
            <div key={t.id} className="card p-5 flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-lg">{t.name}</div>
                  <div className="text-xs muted">{t.builtIn ? 'Built-in' : 'Custom'} · {t.items.length} tasks · {pomos} pomodoros · {fmtDuration(pomos * pm)}</div>
                </div>
                <div className="flex shrink-0">
                  <button className="btn-icon" aria-label="Duplicate" onClick={() => duplicateTemplate(t.id)}><Copy size={16} /></button>
                  <button className="btn-icon" aria-label="Edit" onClick={() => { setErr(null); setEdit({ ...t, items: t.items.map((i) => ({ ...i })) }); }}><Pencil size={16} /></button>
                  <button className="btn-icon" aria-label="Delete" onClick={async () => { if (await confirmDialog(`Delete template "${t.name}"?`, 'Tasks already created from it are kept.', { danger: true, confirmLabel: 'Delete' })) deleteTemplate(t.id); }}><Trash2 size={16} /></button>
                </div>
              </div>
              {t.description && <p className="text-sm muted mt-2">{t.description}</p>}
              <ul className="mt-3 space-y-1.5 flex-1">
                {t.items.map((i, k) => (
                  <li key={k} className="flex items-center gap-2 text-sm"><span className="w-5 h-5 rounded-full border-2 border-gray-300 dark:border-white/30 shrink-0" /><span className="flex-1 truncate">{i.name}</span><PriorityChip p={i.priority} /><span className="text-xs faint tabular-nums w-10 text-right" title="Estimated pomodoros">{i.estPomos} p</span></li>
                ))}
              </ul>
              <button className="btn-outline mt-4" onClick={() => { setApply(t); setDay(todayKey()); }}><Play size={15} /> Apply to planner</button>
            </div>
          );
        })}
      </div>

      <Modal open={!!edit} onClose={() => setEdit(null)} wide title={edit?.id ? 'Edit template' : 'New template'} footer={<>
        <button className="btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
        <button className="btn-primary" onClick={() => { const e = saveTemplate(edit as TaskTemplate); if (e) setErr(e); else setEdit(null); }}>Save template</button>
      </>}>
        {edit && (
          <div className="space-y-3">
            <Field label="Template name *"><input className="input" value={edit.name || ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} data-autofocus /></Field>
            <Field label="Description"><input className="input" value={edit.description || ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <div className="label">Tasks</div>
            <div className="space-y-2">
              {edit.items.map((i, k) => (
                <div key={k} className="flex flex-wrap gap-2 items-center">
                  <input className="input flex-1 min-w-[180px]" placeholder={`Task ${k + 1}`} value={i.name} onChange={(e) => setItem(k, { name: e.target.value })} aria-label={`Task ${k + 1} name`} />
                  <input className="input w-20 text-center" inputMode="numeric" value={i.estPomos} onChange={(e) => setItem(k, { estPomos: Math.min(99, parseInt(e.target.value.replace(/\D/g, '') || '0', 10)) })} aria-label="Pomodoros" title="Estimated pomodoros" />
                  <select className="input w-auto" value={i.priority} onChange={(e) => setItem(k, { priority: e.target.value as TemplateItem['priority'] })} aria-label="Priority">{PRIORITIES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
                  <select className="input w-auto" value={i.categoryId || ''} onChange={(e) => setItem(k, { categoryId: e.target.value || null })} aria-label="Category"><option value="">No category</option>{d.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                  <button className="btn-icon" aria-label="Remove task" onClick={() => setEdit({ ...edit, items: edit.items.filter((_, x) => x !== k) })}><X size={16} /></button>
                </div>
              ))}
            </div>
            <button className="btn-outline" onClick={() => setEdit({ ...edit, items: [...edit.items, { name: '', estPomos: 1, priority: 'medium', categoryId: null }] })}><Plus size={15} /> Add task</button>
            {err && <div className="text-sm text-red-600">{err}</div>}
          </div>
        )}
      </Modal>

      <Modal open={!!apply} onClose={() => setApply(null)} title="Apply template" footer={<>
        <button className="btn-ghost" onClick={() => setApply(null)}>Cancel</button>
        <button className="btn-primary" onClick={() => { const n = applyTemplate(apply!.id, day, proj || null); toast({ title: `Added ${n} tasks to ${day}`, tone: 'success' }); setApply(null); }}>Add {apply?.items.length} tasks</button>
      </>}>
        {apply && (
          <div className="space-y-3">
            <div className="font-semibold">{apply.name}</div>
            <Field label="Plan for date"><input type="date" className="input" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
            <Field label="Assign to project (optional)"><select className="input" value={proj} onChange={(e) => setProj(e.target.value)}><option value="">No project</option>{d.projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
