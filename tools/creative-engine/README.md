# LifeOS Creative Engine MVP

## Available
- Existing Reel worker can attach candidate cut timestamps and shot intervals to its analysis JSON, returned as creativeCuts in the existing authenticated Reel API.
- Opt in with REEL_CREATIVE_ANALYSIS_ENABLED=1 in the API environment; default off. Runs on the existing extraction path only (new extraction without a stored transcript); no automatic backfill.
- Standalone CPU renderer: 14 built-in FFmpeg xfade recipes. 720x1280, 30 fps, H.264, silent visual previews. Does not overwrite output or require a paid API.
- Agent skill at .agents/skills/creative-engine/SKILL.md.

## Run locally
Requires Node 22 and FFmpeg/ffprobe with xfade and libx264.
    node tools/creative-engine/render.mjs A.mp4 B.mp4 preview.mp4 smoothleft 0.35
    node --test tools/creative-engine/render.test.mjs
    npm --prefix projectdashboardv1 test

## Next integration
Use authenticated stored-object materialization and the existing queue for an explicit re-analysis action, with room scoping, budget and time limits. Add a Creative tab with candidate timestamps and reviewed recipes; keep raw media private. Add beat analysis, optical flow, GL shader previews and timeline export after the pilot. ComfyUI/VACE and HyperFrames are candidates, not installed. Verify upstream licenses, pin revisions, review dependencies and isolate GPU workflows before enabling them.
Do not place user footage, secrets or generated media in this public repository.
