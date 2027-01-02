# LifeOS UI: one foundation, then three rebuilt screens

**Why:** the start page and the area menu have the new look, the other screens do not. The app should read as one product.

**Approaches:** A, foundation on every screen first. B, rebuild screen by screen. C, new features first. The owner chose A, then B. C would build on uneven ground.

## Part A: foundation (this branch)
- One header with one logo and one spelling, `LifeOS`.
- Three control shapes: 14 px for buttons and fields (10 px for segments inside them), a pill for chips and segments, a circle for round actions. Touch targets of 44 px.
- No text below 12 px. Secondary text has a contrast of at least 4.5:1 in light and dark.
- German labels, one name per thing: Aufgaben, Einkauf, Statistik, Wissen, Entscheidungen. Stored keys and data stay as they are.
- The area menu lists every screen once.
- Repaired: the swipe label over planned tasks, icons that had the colour of their background.

**Not in part A:** the structure of the screens, new features, the names of the owner's own boards and lists.

## Part B: Plan, Rückblick, Lab (approved on 2027-01-02)
- **Plan:** week strip, the day's tasks, one button to add, then the time of the day in one line. Each task has a tick, swiping and one menu for everything else. The motto and the decorative card are gone.
- **Rückblick:** week, month or year with one number, one chart, best day, sleep and weight. All former cards stay, grouped under "Mehr Details". The weekly review opens by itself on review days.
- **Lab:** the phone shows one list of areas with their open numbers. An area has a way back and one add button. The second navigation bar and the area sheet are gone. The desktop keeps its side list, Plan is now in the sidebar.
- No stored key, entry or calculation changes. Scores are only grouped by period (`lib/periodStats.ts`).
