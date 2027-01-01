---
name: delphitools
description: Measure colour contrast and colour blindness with the repository's own script, and choose the safe way for small image jobs such as favicons, crops, conversions and QR codes. Use when a LifeOS screen, token or asset needs a measured colour check or a small image job.
---

# Colour checks and small image jobs

Nothing foreign is installed for this. Do not install the delphitools CLI (`dt`) or similar programs on the host: they would run as the same user as the coding agents, next to their sign-ins.

## Colours

`tools/colour-check.mjs` has no dependencies, uses no network and writes nothing.

```bash
node tools/colour-check.mjs '#171a1b' '#ffffff'      # exit 1 = below 4.5:1
node tools/colour-check.mjs '#5ea9b8' '#ffffff' 3    # another limit
node tools/colour-check.mjs tokens                   # all app colours, every theme and accent
node tools/colour-check.mjs blind '#6c927a'          # as seen with colour blindness
```

- Text needs 4.5:1. Large text, from 24 px or bold from 18.66 px, needs 3:1. So do icons, borders that carry meaning and focus rings.
- The first colour may be see-through (`rgba()`), the second must be solid. For `color-mix()` and gradients read the colour from the running screen.
- `tokens` lists possible pairs. Before a fix, check that the screen really uses the pair and how large the text is.
- Test the real background: accent text often sits on `--accent-soft`, not on `--surface`.
- Colour must not be the only sign. Keep a label or an icon next to `--success` and `--danger`.
- Report the value with both colours, for example "2.67:1, #5ea9b8 on #ffffff".

## Image jobs

Favicons, crops, conversions, QR codes: the owner can do them at https://delphi.tools in the browser. The site says that files stay on the device, we did not verify that.

- Never use it for private photos, screenshots with personal entries, prescriptions, patient data or QR codes with tokens.
- Do not open PDF or SVG files from unknown sources with it.
- Look at every result before it goes into the repository. The repository is public.
