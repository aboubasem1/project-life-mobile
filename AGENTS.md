# LifeOS: short guide for agents

Mobile-first, local-first PWA for one owner. UI texts are German, code and commits English.
The repository and its Actions logs are **public**: no keys, private content or server details in files, commits or logs.

Save tokens: search with `grep -n`, then read only those lines. Never read a lock file or a file from `scripts/size-budget.json` as a whole. All documents are listed in `docs/README.md`.

## Where things are

| Path | Content |
|---|---|
| `projectdashboardv1/src/App.tsx` | only the outer layout |
| `projectdashboardv1/src/app/` | the app itself. `useApp.ts` calls the hooks in a fixed order: `useAppState`, `useAppDerived`, `useAppEffects` (saving, hydration), `useEntryActions`, `useAppNavigation`, `useCaptureActions`, `useActionBridge`. `AppMain` picks the screen, `AppDialogs` and `MorningGateLayer` show what lies on top |
| `projectdashboardv1/src/launch.css` | only the list of the files in `src/styles/`. Order matters, later files override earlier ones. Find a class with `grep -rn "^\.name" projectdashboardv1/src/styles` |
| `projectdashboardv1/src/views/lifeos/` | newer screens: capture (`CaptureSheet`), chat (`JoChat`), knowledge, reels, integrations |
| `projectdashboardv1/src/components/` | reusable parts. New components go here or into `views/`, not into `src/app/` |
| `projectdashboardv1/src/lib/` | logic without UI, tests next to the file. `deviceSync.ts` sync, `storage.ts` local data, `routing.ts` routes |
| `projectdashboardv1/src/lib/lifeos/`, `reels/` | knowledge and reel logic, types in `lifeos/types.ts` |
| `projectdashboardv1/src/lib/decision-engine/`, `adaptive-core/` | turns captured text into entries and changes |
| `projectdashboardv1/src/hooks/` | `useEntries.ts` daily entries, `useLifeOs.ts` knowledge, tasks, goals |
| `server/http.ts` | API start and routes. `sync-router.ts` serves most of `/api/*` |
| `server/jo-*.ts` | chat "YO" (called `jo` in code), privacy rules in `jo-policy.ts`, see `docs/jo-orchestrator.md` |
| `server/chatgpt-*.ts` | separate container for the ChatGPT plan |
| `server/reel-*.ts`, `memory-mcp.ts`, `agent-*.ts` | reel processing, knowledge access for agents |
| `infrastructure/scripts/`, `docker-compose.yml` | deployment and backups, see `docs/infrastructure/OPERATIONS.md` |

Screens: `views/TodayView`, `PlanView`, `CheckinView`, `ProgressView`, `DashboardPlusView` (Lab data). Dialogs: `components/SettingsModal`, `TaskEditor`, `QuickAddModal`, `FocusModal`. Small shared parts: `components/ui.tsx`.
Shared logic: `lib/lab/` (Lab data types and state), `lib/appSettings.ts`, `lib/appDates.ts`, `lib/habitDefs.ts`, `lib/quickAdd.ts`.

## Commands (from the repository root)

```bash
npm ci && npm --prefix projectdashboardv1 ci
npm --prefix projectdashboardv1 run typecheck
npm --prefix projectdashboardv1 test                  # one file: npm --prefix projectdashboardv1 test -- jo-chat
npm --prefix projectdashboardv1 run build
npm --prefix projectdashboardv1 run build:server
npm --prefix projectdashboardv1 run knip              # unused files and packages
node scripts/check-repo.mjs                           # file sizes, paths in docs, skill links
```

Database tests are skipped unless `JO_TEST_DATABASE_URL` points to an empty local Postgres.

## Rules

- Smallest complete change on the existing code. No second implementation, no new dependency without need.
- Never break stored data: local storage keys, synced fields and database columns keep their names.
- Privacy: health, relationships, finances and entries without an area are private. They never go to a model or agent without the owner's consent. Changes to `jo-policy.ts`, sign-in, sync, database or deployment need a careful review.
- Paid model calls only within the existing budgets (`server/ai-budget.ts`).
- One step, one decision in forms and flows: `.cursor/rules/progressive-disclosure-ui.mdc`. Layouts must work from 320 px, check them at 390 px width.
- When building or reviewing a screen, use `.agents/skills/lifeos-design/SKILL.md` and the checklist in `.agents/skills/design-check/SKILL.md`. The pinned external design sources are catalogued there; do not install unreviewed hooks or duplicate animation runtimes.
- Code files stay under 1,000 lines. Larger ones are listed in `scripts/size-budget.json` and may only shrink, lower the limit with `node scripts/check-repo.mjs --update`.
- New skills go to `.agents/skills/` and get a link in `.claude/skills/`. New documents get a line in `docs/README.md`.
- A push to `main` goes live. Only tested changes, through `infrastructure/scripts/release.sh`.
- Call something done only after it was checked, and say what was not checked.

## Who does what

- Planning, review, database, privacy, sign-in, deployment: the main session (Claude Code).
- Small, clearly described changes inside `projectdashboardv1/`: hand them out with `infrastructure/delegate/delegate.sh`, then review only the diff. See `docs/lifeos-agent-handoff.md`.
- Research, reels, lists and repeating jobs: Hermes in Paperclip.
