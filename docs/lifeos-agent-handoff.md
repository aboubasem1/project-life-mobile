# Handoff for a new session

**Updated:** 2027-01-02. Read `AGENTS.md` first. Older handoffs are in the git history.

## State

- LifeOS runs on the OVH host and is deployed from `main`. Postgres is the source of truth, files are in R2.
- YO (chat, called `jo` in code) asks the ChatGPT plan first, then the paid model if allowed, free models last.
- Paperclip runs Hermes with a fixed monthly limit. Orca runs Claude Code, Codex and OpenCode with Venice, one at a time because memory is short. All three must ask before commands and changes.
- Orca commands need the user `lifeos-orca` and do not work inside the Codex sandbox, Codex must ask to run them outside. The sandbox itself needs the AppArmor profile from `server.sh fix-codex-sandbox`.
- Hermes falls back to OpenCode Go when OpenRouter fails or its limit is reached (`server.sh hermes-fallback`). A switch forced with a wrong key worked, a limit really reached was not tested.
- Backups: every night on the host and in R2, restore from R2 was tested. A nightly timer also stores Paperclip off the host and removes old versions.
- The files for Orca, Paperclip, Hermes and the nightly timer are only on the branch `claude/sweet-keller-x3nlh9` (`infrastructure/orca`, `paperclip`, `hermes`, `maintenance`). Do not delete that branch. Changing a request file there starts a real action on the host.

- Agents work on the host with `infrastructure/scripts/server.sh`, a fixed list of actions through GitHub. No SSH key, no PC.
- Avenkin voice jobs start `ai-change.yml` on GitHub, not Paperclip: `docs/avenkin.md`. Needs the secret `VOICE_ACTIONS_TOKEN`.

## Hand out a small task

```bash
infrastructure/delegate/delegate.sh start NAME brief.txt          # add "strong" for the better model
infrastructure/delegate/delegate.sh result NAME                   # answer, cost, size of the change
```

The brief is public. Write: which file and function, what to change, what must stay the same. One topic per brief.
OpenCode works on a throwaway GitHub machine without a GitHub token. A second machine runs types, tests and build, a third one pushes the branch `ai/chg-NAME`. Changes outside `projectdashboardv1/` are refused.
Review the diff, take it over with `git cherry-pick -n`, then release. First real task: moving one component cost about 0.006 USD.

Good for it: moving parts out of `App.tsx`, texts, small UI fixes, tests. Not for it: privacy, sign-in, sync, database, deployment.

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
7. `App.tsx` can shrink step by step with small handed-out tasks.
8. Design check of 2026-12-26 (`.agents/skills/design-check/SKILL.md`), not fixed yet:
   - Search: no recent searches. A found task opens the inbox instead of the task (`onOpenHit` in `App.tsx`).
   - Capture: file import sits above the text field, the end only says "Gespeichert".
   - Today: three equally strong cards, navigation text only 10 px.
9. NFC tags (`server/tag-hook.ts`, settings, devices): tested on the server only, not yet with a real tag and iPhone. A single link cannot be revoked. Water and shakes are stored as day totals: a value still unsynced on the phone can be replaced by a scan.
10. Reminders reach the phone only while the app is open. There is no web push and no ntfy.
11. Slimming, January 2027: views load after the start screen (`lib/lazyView.ts`, add new views there). The server merge limits technical history like the app (`lib/lifeos/limits.ts`). `server.sh status` shows sizes, `SYNC_FILL` above 80 % needs work. Unused sync rooms and unfinished uploads: `server.sh cleanup-preview`, `cleanup-remove` was approved once for 32 rooms and refuses other numbers. Uploads stay, some have a file in the storage. The Upstash bridge is off, its store no longer exists. Not decided: how long original videos stay in R2. Nothing deletes them today.
12. Share sheet to the inbox (`server/share-inbox.ts`, action `share` in settings, devices): links, text and photos up to 6 MB. Tested on the server only, not yet with a real iPhone. No video files. Hands-free capture with the glasses stays with Avenkin, its header value expires after seven days.
