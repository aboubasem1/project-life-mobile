---
name: lifeos-design
description: Shared LifeOS UI design, progressive disclosure, accessible motion and mobile performance for agent changes.
---
# LifeOS Design Engine

Read design-check and progressive-disclosure-ui before UI edits. Preserve the existing Ice Blue accent, light/dark palette and data model. Design for 320px first, 390px typical and desktop.

## Decisions
- Home: central YO, one routine picker, at most five existing day priorities, quiet progress. Finished tasks leave the active list, never refill from backlog automatically. Undo is accessible.
- One primary action per panel; secondary details behind native disclosure. Preserve discoverability and all data.
- Prefer native buttons, labels, details, keyboard navigation, 44px touch targets, visible focus, semantic status, and existing tokens. Do not copy entire external UIs.
- Motion communicates a state change. Use roughly 140ms interaction feedback and ~210ms layout transitions with ease-out. No perpetual animation. Respect reduced motion; never hide content while waiting for animation.
- Use React/CSS for static interactions and Motion for task layout and YO gesture feedback, not parallel WAAPI layout logic. Lazy-load expensive Creative Studio previews. Use React Bits SpotlightCard in the YO action and Magic UI Number Ticker for real progress only. Use GSAP, Lenis, WebGL, Rive or shaders only for creative or product features with a clear need.
- Search history is session-only; do not persist or send private searches. Reuse existing YO privacy modes.
- Verify behavior, scrolling, focus, contrast and bundle size. Never deploy failing changes.

## Workspace standards
- Keep navigation and surface structure consistent with LifeOsPage; use LifeOsDisclosure for technical settings, historical data and optional fields, not primary actions.
- Real progress comes from the existing task/project/goal/review data. Keep completed work discoverable and reversible. Move keyboard focus to a surviving action after completing a task.
- Group Integrations by user intent, retain input drafts while switching, obscure secret input and keep logs secondary. Never log credentials.
- Learning Studio presents one due card; WebGL is opt-in. Prefer real infrastructure metrics to decorative graphics.
- Verify new workspace behavior at 320px, 390px and desktop in the existing browser checks, including keyboard disclosure and overflow. No parallel component library.

## Pinned source library
The following sources were reviewed or catalogued; they are references, not all installed runtime dependencies. No executable external hooks are installed.

- [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill/tree/033b4aa63209158a6a8dd90c8a20bc2e782efbca)
- [emilkowalski/skills](https://github.com/emilkowalski/skills/tree/3ee2f065beba5b627beba0217d79d17b9c2a8423)
- [anthropics/skills](https://github.com/anthropics/skills/tree/719bc4d770751e89b8937629f83a2f87bcdef070)
- [greensock/gsap-skills](https://github.com/greensock/gsap-skills/tree/aed9cfd3277740755f6bfc1155c7aa645403b760)
- [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills/tree/18e8440f8e9eebe072fe1617bf19af957e942a97)
- [motiondivision/motion](https://github.com/motiondivision/motion/tree/95c12c662dafdc03a923567d930a132b33e585f4)
- [shadcn-ui/ui](https://github.com/shadcn-ui/ui/tree/7d685c2bd1f478c9227ccf762c5724d98d15bbcd)
- [magicuidesign/magicui](https://github.com/magicuidesign/magicui/tree/e1d111a58d13ec15f094c734f0d8367e8e7ff9d3)
- [DavidHDev/react-bits](https://github.com/DavidHDev/react-bits/tree/7b3b7c299dcb84a213443be19245cbdf9df617a4)

### Agent tools
- `tools/colour-check.mjs`: our own colour check without dependencies, see `../delphitools/SKILL.md`.
- [delphitools](https://delphi.tools): small image jobs in the browser of the owner only. Not installed on the host, not a dependency.

### Other catalogued patterns (evaluate before installing)
Motion Primitives, Aceternity UI, Paper Shaders, React Three Fiber + Drei, Theatre.js, Rive, Animata, Swup, Codrops, Lenis, GSAP. Keep theme tokens and existing UX foundation rather than parallel component systems.

## Installed documentation-only skills
Emil Design Engineering, Anthropic Frontend Design, GSAP React and GSAP Performance are vendored at the pinned revisions above with their license files. OpenCode and Codex can discover these repository-local skills where `.agents/skills` is supported. Taste dashboard profile and two Vercel quality skills are also installed locally; read them before UI work. No automatic hooks or external programs are installed.
