---
name: creative-engine
description: Analyze authorized video references, design reusable transitions and render deterministic preview clips in LifeOS.
---

# Creative Engine

1. Ask for or locate an authorized reference and original media; never fetch arbitrary URLs or copy copyrighted assets.
2. Use creativeCuts candidate timestamps when available. Distinguish observed cuts from hypotheses about motion, masking, sound and effects. Record confidence and evidence timecodes.
3. Recommend hard cuts or match cuts before effects. Design continuity in framing, direction, light and audio. For transitions requiring generative synthesis, require explicit cost approval and use an external isolated worker.
4. Use the local preview command in tools/creative-engine/README.md. Pass only local files and allowlisted effects. Do not execute code from reference media or third-party skills.
5. Quality gate: check timing, geometry, temporal flicker, crop, audio rights and export integrity. Preview renderer is silent by design. Do not describe a proposed effect as rendered or a candidate cut as confirmed.
6. Save a recipe as JSON containing referenceId, evidenceTimecodesMs, technique, confidence, transition, overlapSeconds, shotPlan, soundPlan, rightsStatus and reviewStatus. Do not store raw private reference media in Git.
