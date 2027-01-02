# LifeOS: short guide for agents

Mobile-first, local-first PWA for one owner. UI texts are German, code and commits English.
The repository and its Actions logs are **public**: no keys, private content or server details in files, commits or logs.

Save tokens: search with `grep -n`, then read only those lines. Never read `App.tsx`, `launch.css` or a lock file as a whole. Files under `docs/` other than those named here are old reports.

## Where things are

| Path | Content |
|---|---|
| `projectdashboardv1/src/App.tsx` | about 9,600 lines: state and main screens, see below |
| `projectdashboardv1/src/launch.css` | about 10,000 lines, all styles. Find a class with `grep -n "^\.name"` |
| `projectdashboardv1/src/views/lifeos/` | newer screens: capture (`CaptureSheet`), chat (`JoChat`), knowledge, reels, integrations |
| `projectdashboardv1/src/components/` | reusable parts. New components go here or into `views/`, not into `App.tsx` |
| `projectdashboardv1/src/components/IosControls.tsx` | iOS-like `Segmented` (2 to 5 short options), `SwitchRow` (on/off), `CheckRow` (longer lists). Use them instead of a raw checkbox or `select` on new screens |
| `projectdashboardv1/src/lib/` | logic without UI, tests next to the file. `deviceSync.ts` sync, `storage.ts` local data, `routing.ts` routes |
| `projectdashboardv1/src/lib/lifeos/`, `reels/` | knowledge and reel logic, types in `lifeos/types.ts` |
| `projectdashboardv1/src/lib/decision-engine/`, `adaptive-core/` | turns captured text into entries and changes |
| `projectdashboardv1/src/hooks/` | `useEntries.ts` daily entries, `useLifeOs.ts` knowledge, tasks, goals |
| `server/http.ts` | API start and routes. `sync-router.ts` serves most of `/api/*` |
| `server/jo-*.ts` | chat "YO" (called `jo` in code), privacy rules in `jo-policy.ts`, see `docs/jo-orchestrator.md` |
| `server/chatgpt-*.ts` | separate container for the ChatGPT plan |
| `server/reel-*.ts`, `memory-mcp.ts`, `agent-*.ts` | reel processing, knowledge access for agents, shared work log (`agent-swarm.ts`) |
| `server/jo-code.ts`, `infrastructure/gate/` | coding jobs from YO: LifeOS side, and the gate to the agents on the host |
| `infrastructure/scripts/server.sh` | work on the host through GitHub, see below |
| `infrastructure/scripts/`, `docker-compose.yml` | deployment and backups, see `docs/infrastructure/OPERATIONS.md` |

In `App.tsx`, find a part with `grep -n "^function Name"`: `App` (state, handlers, layout), `TodayView`, `PlanView`, `CheckinView`, `ProgressView`, `DashboardPlusView`, `TaskEditor`, `QuickAddModal`, `FocusModal`, `SettingsModal`.

## Commands (from the repository root)

```bash
npm ci && npm --prefix projectdashboardv1 ci
npm --prefix projectdashboardv1 run typecheck
npm --prefix projectdashboardv1 test                  # one file: npm --prefix projectdashboardv1 test -- jo-chat
npm --prefix projectdashboardv1 run build
npm --prefix projectdashboardv1 run build:server
```

Database tests are skipped unless `JO_TEST_DATABASE_URL` points to an empty local Postgres.

## Rules

- Smallest complete change on the existing code. No second implementation, no new dependency without need.
- Never break stored data: local storage keys, synced fields and database columns keep their names.
- Privacy: health, relationships, finances and entries without an area are private. They never go to a model or agent without the owner's consent. Changes to `jo-policy.ts`, sign-in, sync, database or deployment need a careful review.
- Paid model calls only within the existing budgets (`server/ai-budget.ts`).
- One step, one decision in forms and flows: `.cursor/rules/progressive-disclosure-ui.mdc`. Check layouts at 390 px width.
- When building or reviewing a screen, use `.agents/skills/lifeos-design/SKILL.md` and the checklist in `.agents/skills/design-check/SKILL.md`. The pinned external design sources are catalogued there; do not install unreviewed hooks or duplicate animation runtimes.
- A push to `main` goes live. Only tested changes, through `infrastructure/scripts/release.sh`.
- Other agents work here too. If you have the LifeOS tools `swarm_read` and `swarm_note`: read the notes for project `LifeOS` before you start, leave one when you start (with the branch) and one when you are done or blocked.
- Call something done only after it was checked, and say what was not checked.

## Work on the host

The owner works mostly from a phone. Do not ask for SSH, a console or a PC. Agents get no SSH key either.

```bash
infrastructure/scripts/server.sh status             # containers, agents, voice link, memory, disk. Changes nothing
infrastructure/scripts/server.sh cleanup-preview    # counts unused sync rooms and unfinished uploads. Changes nothing. cleanup-remove deletes the rooms after a backup, only in the number the owner approved in cleanup-remove.sql
infrastructure/scripts/server.sh old-store-check    # compares the old Upstash store with the database: is anything only there? Changes nothing
infrastructure/scripts/server.sh agents-check       # Orca command, sign-ins, which bot uses what. Changes nothing
infrastructure/scripts/server.sh bots-check         # which agent each Orca bot uses, can it be switched. Changes nothing
infrastructure/scripts/server.sh yo-claude          # Orca bot YO answers with Claude, for example when the ChatGPT limit is reached. Back: yo-codex
infrastructure/scripts/server.sh yo-auto-check      # usage limits Orca knows and what the automatic switch would do. Changes nothing. On and off: yo-auto-on, yo-auto-off
infrastructure/scripts/server.sh autonomy-check     # rules of Claude in Orca and the permission mode of each bot. Changes nothing. autonomy-on: works in its project without asking, in a sandbox. Back: autonomy-off
infrastructure/scripts/server.sh gate-check         # coding jobs from YO in LifeOS. Changes nothing. On and off: gate-on, gate-off
infrastructure/scripts/server.sh fix-codex-sandbox  # AppArmor profile for the Codex sandbox in Orca, takes itself back on failure
infrastructure/scripts/server.sh connect-swarm      # Codex, Claude Code and OpenCode in Orca get LifeOS access and the shared work log. Keeps what works
infrastructure/scripts/server.sh hermes-fallback    # OpenCode Go as spare provider of Hermes, with trial and backup
infrastructure/scripts/server.sh restart-lifeos     # or restart-paperclip
infrastructure/scripts/server.sh connect-voice      # prints a link for the owner to approve in Paperclip
infrastructure/scripts/server.sh connect-analysis   # agent "Hermes · Analyse", same approval, see infrastructure/paperclip/README.md
```

This starts the workflow "Server action" on `main`. Is an action missing? Add it to `server-action.yml`, `server-ssh.sh` and `server-action.sh`, never as a free command, and print states only: the log is public.

## Who does what

- Planning, review, database, privacy, sign-in, deployment: the main session (Claude Code).
- Small, clearly described changes inside `projectdashboardv1/`: hand them out with `infrastructure/delegate/delegate.sh`, then review only the diff. See `docs/lifeos-agent-handoff.md`.
- Reels and knowledge cards: `Hermes · LifeOS Reels` in Paperclip, it cannot read anything.
- Questions about this code or about entries that are not private: `Hermes · Analyse` in Paperclip, reads only. Exists after `connect-analysis` ran.
