# FocusFlow

**Plan. Focus. Execute. Improve.**

Personal productivity app: Pomodoro timer, tasks, projects, daily planner, inbox/quick capture,
focus-time records, reports, analytics, templates, daily review, settings, webhooks and Todoist import.

## Run locally

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # type-checks, then builds to dist/
```

## Stack

React 18 · TypeScript · Tailwind CSS 3 · Recharts · Lucide icons · Vite.

## Architecture

```
src/
  types.ts            entities (Project, Task, Category, PomodoroSession, FocusRecord, PlannerEvent,
                      TaskTemplate, DailyReview, WebhookConfig, WebhookLog, AppNotification, UserSettings)
  lib/storage.ts      data-access layer: LocalAdapter (localStorage) + CloudAdapter (per-user doc store),
                      validation/migration (normalize), backup export/parse
  lib/store.ts        single app store (useSyncExternalStore), persistence, cross-window sync
  lib/actions.ts      every mutation (CRUD, validation, reorder, templates, reviews, webhooks…)
  lib/timer.ts        timestamp-based timer engine (sleep/tab-safe, refresh-safe, multi-window lock)
  lib/stats.ts        all metrics: streaks, score, finish-at estimate, grouping for reports
  lib/csv.ts          report export (detailed/summary, minutes/hours, comma/tab, Excel BOM), CSV import
  lib/todoist.ts      Todoist import with the user's personal token
  lib/services.ts     notifications, webhooks, downloads, toasts, confirm dialogs
  lib/sound.ts        synthesized alarm + focus sounds (WebAudio, no audio files)
  pages/*             Dashboard, Pomodoro, Tasks/Inbox, Projects, Planner, Reports, Analytics,
                      Templates, Review, Settings
  ui/*                shared components (kit, task card/form, timer panel)
```

UI never touches storage directly. To move to PostgreSQL/Supabase, replace `CloudAdapter`
(one row per entity item — the shape is already relational: ids + foreign keys).

### Data rules

- Focus records and sessions store a **snapshot** of task and project names, so renaming or deleting
  a task never erases history.
- A Pomodoro counts only when it runs to the end. Reset/skip/switch keeps the actual focus time as an
  **interrupted** record when it is ≥ 1 minute; shorter runs are discarded.
- "Reset checklist" clears today's checkmarks and act-counters only; session history is untouched.
- Productivity score = 50% Pomodoro target + 30% task completion + 20% focus vs plan (parts with no
  data are left out). Shown with its breakdown.
- Dates use the local timezone everywhere (`YYYY-MM-DD` keys, never `toISOString`).
- Sample data is flagged `isSample`, badged "Sample", and removable in Settings › Data.

## Integrations

- **Webhooks**: HTTPS POST with `{event, sentAt, source, data}` JSON; test button, delivery status
  and error log per webhook. Events: task.created, task.completed, pomodoro.completed,
  session.started, session.ended, review.completed.
- **Todoist**: personal API token (kept on the device only, never synced or exported). Imports into
  Inbox, maps priority (p1→Critical … p4→Low) and due dates, skips duplicates by `todoist:<id>`.
  Full OAuth needs a small backend holding the client secret — not included by design.
- **CSV import** fallback: columns `name, description, priority, deadline, est_pomodoros, project, category`.

## Hosting notes

When hosted as a Claude artifact, the page runs in a sandbox: outgoing requests to other hosts
(webhooks, Todoist) are blocked by its network policy and will show as failed in the delivery log;
they work when the app is self-hosted. Browser notifications and separate pop-up windows may also be
refused there — the app falls back to in-app alerts and a floating mini timer.
