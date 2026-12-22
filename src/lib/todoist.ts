// Todoist import. Uses the person's own personal API token, entered at runtime and kept
// only on this device — no secret is shipped in the code. Full OAuth needs a backend
// (client secret), see README.
import type { Priority } from '../types';
import type { ImportRow } from './csv';

const PRI: Record<number, Priority> = { 4: 'critical', 3: 'high', 2: 'medium', 1: 'low' };

async function getJson(url: string, token: string) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (res.status === 401 || res.status === 403) throw new Error('Todoist rejected the token (401/403).');
  if (!res.ok) throw new Error(`Todoist answered HTTP ${res.status}.`);
  return res.json();
}

async function listAll(path: string, token: string): Promise<any[]> {
  // Todoist unified API v1 (cursor pages); falls back to REST v2 (plain array)
  try {
    const out: any[] = [];
    let cursor: string | null = null;
    for (let i = 0; i < 20; i++) {
      const j: any = await getJson(`https://api.todoist.com/api/v1/${path}${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''}`, token);
      if (Array.isArray(j)) return j;
      out.push(...(j.results || []));
      cursor = j.next_cursor || null;
      if (!cursor) break;
    }
    return out;
  } catch (e: any) {
    if (String(e.message).includes('rejected')) throw e;
    return getJson(`https://api.todoist.com/rest/v2/${path}`, token);
  }
}

export async function fetchTodoistTasks(token: string): Promise<ImportRow[]> {
  if (!token.trim()) throw new Error('Enter your Todoist API token first.');
  let tasks: any[];
  let projects: any[];
  try {
    [tasks, projects] = await Promise.all([listAll('tasks', token), listAll('projects', token).catch(() => [])]);
  } catch (e: any) {
    if (e?.name === 'TypeError') throw new Error('Could not reach Todoist from this page (network blocked or offline). Use CSV import instead: in Todoist, export the project as CSV.');
    throw e;
  }
  const pname = new Map(projects.map((p: any) => [String(p.id), p.name as string]));
  return tasks.map((t: any) => ({
    name: String(t.content || '').slice(0, 200),
    description: t.description || '',
    priority: PRI[t.priority as number] || 'medium',
    deadline: t.due?.date ? String(t.due.date).slice(0, 10) : null,
    estPomos: 1,
    project: pname.get(String(t.project_id)) || '',
    category: Array.isArray(t.labels) && t.labels.length ? String(t.labels[0]) : '',
    externalId: 'todoist:' + t.id,
  })).filter((r) => r.name);
}
