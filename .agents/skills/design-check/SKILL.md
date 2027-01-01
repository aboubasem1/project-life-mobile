---
name: design-check
description: Check a LifeOS screen against 20 UX rules. Use when building, changing or reviewing any screen, form or flow.
---

# Design check

Look at the running screen at 390 px width, not only at the code. Repository rules (`AGENTS.md`, `.cursor/rules/progressive-disclosure-ui.mdc`) win over this list.

## Attention
1. Aesthetic-usability: type, spacing and the main button look finished.
2. Von Restorff: exactly one primary action stands out.
3. Serial position: the most important entries are first or last in a list.
4. Peak-end: the last step says clearly what was achieved and what comes next.

## Grouping
5. Proximity: related things are close, unrelated things have a wider gap.
6. Common region: a shared surface only for things that belong together.
7. Similarity: same behaviour, same look.
8. Connectedness: steps of one process are visibly joined.
9. Prägnanz: the simplest shape that shows the data.

## Effort
10. Tesler: the app fills in what it can work out.
11. Progressive disclosure: essentials first, the rest on request.
12. Recognition over recall: offer recent items and choices.
13. Pareto: the most used function gets the most room.
14. Occam: remove parts that do no work.
15. Cognitive load: label things where they are, one language per screen.

## Finishing
16. Zeigarnik: show what is done and what is open.
17. Goal gradient: show how little is left.
18. Parkinson: shorten slow steps with presets and autofill.
19. Active user: explain in place, no forced tours.
20. Default: preselect the safe and honest choice.

These are heuristics, not proof. Some (Pareto, Occam, Parkinson) are only rules of thumb.

## Report
- Only rules the screen breaks, at most five per screen, most important first.
- For each: rule, what is visible, file and line, smallest fix.
- Also check: readable text size, touch targets of about 44 px, contrast, reduced motion.
- Measure contrast instead of judging it by eye: `node tools/colour-check.mjs`, see `../delphitools/SKILL.md`.
- Never add fake progress, invented urgency or a preselected choice that costs money or shares private data.
- Name what was not checked. Do not change code unless asked.

Source of the selection: a public reel by Charles Liu (`charles.unemployed`), read through a written summary. Wording and grouping are our own.
