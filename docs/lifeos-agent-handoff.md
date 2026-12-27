# Handoff for a new session

**Updated:** 2026-12-27. Read `AGENTS.md` first. Older handoffs are in the git history.

## State

- LifeOS runs on the OVH host and is deployed from `main`. Postgres is the source of truth, files are in R2.
- YO (chat, called `jo` in code) asks the ChatGPT plan first, then the paid model if allowed, free models last.
- Paperclip runs Hermes with a fixed monthly limit. Orca runs Claude Code, Codex and OpenCode with Venice, one at a time because memory is short. All three must ask before commands and changes.
- Backups: every night on the host and in R2, restore from R2 was tested. A nightly timer also stores Paperclip off the host and removes old versions.
- The files for Orca, Paperclip, Hermes and the nightly timer are only on the branch `claude/sweet-keller-x3nlh9` (folders `orca`, `paperclip`, `hermes`, `maintenance` under `infrastructure/`). Do not delete that branch. Changing a request file there starts a real action on the host.

## Hand out a small task

```bash
infrastructure/delegate/delegate.sh start NAME brief.txt          # add "strong" for the better model
infrastructure/delegate/delegate.sh result NAME                   # answer, cost, size of the change
```

The brief is public. Write: which file and function, what to change, what must stay the same. One topic per brief.
OpenCode works on a throwaway GitHub machine without a GitHub token. A second machine runs types, tests and build, a third one pushes the branch `ai/chg-NAME`. Changes outside `projectdashboardv1/` are refused.
Review the diff, take it over with `git cherry-pick -n`, then release. First real task: moving one component cost about 0.006 USD.

Good for it: moving parts out of large files, texts, small UI fixes, tests. Not for it: privacy, sign-in, sync, database, deployment.

## Release

```bash
DRY=1 infrastructure/scripts/release.sh    # shows what would go live
infrastructure/scripts/release.sh          # last commit goes live, with backup and live check
```

## Open

1. Reel to Hermes: reels are not handed over automatically, the whole path is untested.
2. Price radar was never tested with real prices, Avenkin is untested.
3. Eight planned tasks are not in Paperclip yet.
4. Pull request 71 (YO incognito) is a draft.
5. Free models rarely answer. They are only the last resort.
6. Optional: Codex access to LifeOS knowledge, Claude as second service in YO (needs an API key with a limit).
7. Files over 1,000 lines are listed in `scripts/size-budget.json`. Split the next one when a task touches it anyway.
8. Design check of 2026-12-26 (`.agents/skills/design-check/SKILL.md`), not fixed yet:
   - Search: no recent searches. A found task opens the inbox instead of the task (`onOpenHit` in `src/app/AppDialogs.tsx`).
   - Capture: file import sits above the text field, the end only says "Gespeichert".
   - Today: three equally strong cards, navigation text only 10 px.
9. Capture reads only heute, morgen and übermorgen as dates, no weekdays or calendar dates.
10. The Upstash bridge is still on (`SYNC_UPSTASH_BRIDGE` is not set, so the deployment writes `true`). Every sync also goes to Upstash, and a newer room there wins over Postgres. To end it: set the repository variable to `false`, deploy, check the sync, then retire the old Vercel app. Needs the owner's decision.
