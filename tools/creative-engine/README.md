# LifeOS Creative Engine MVP

## Available
- Existing Reel worker can attach candidate cut timestamps and shot intervals to its analysis JSON, returned as creativeCuts in the existing authenticated Reel API.
- Opt in with REEL_CREATIVE_ANALYSIS_ENABLED=1 in the API environment; default off in Compose. The OVH workflow sets it to 1 unless the repository variable REEL_CREATIVE_ANALYSIS_ENABLED overrides it. Runs on the existing extraction path only (new extraction without a stored transcript); no automatic backfill.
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

## Existing reels and knowledge recipes
With the feature flag enabled, open an existing Reel's review details and expand Creative Studio. The manual action analyzes one stored video (100 MB / 180 seconds max) without calling ASR or AI. It is authenticated, cached after success, and guarded against concurrent version updates. Only one manual analysis runs per API process. No batch backfill yet. The local recipe catalog provides editing instructions and downloads a JSON recipe (not an automatically verified reconstruction or a synced knowledge record). The reference ID and candidate cut timestamps are optional evidence; manual technique selection is never automatically confirmed.

## Beat Sync
CPU-only energy-onset and autocorrelation estimates, approximately 70–176 BPM. Candidate beat grid and cut shifts within 120 ms are suggestions, not confirmed musical beats. Existing cached reports from before this feature do not contain audio results. Synthetic pulse tests included.

## Reel comparison
In the Reel review, open Creative Studio after analysis. Create one or all five
MP4 previews sequentially, then save individual results before leaving the view.
The authenticated preview route accepts only a profile ID and resolves the source
from the current room. It shares the manual analysis lock and feature flag.
Previews are up to 12 seconds at 24 fps, bounded by 540×960. Cinematic,
Retention and Premium are silent. Music uses continuous source audio if present,
with approximate beat snapping or even spacing. Educational preserves the opening.
The timeline bars represent edit lengths, not detected scene boundaries.
No media is published or sent to external models.

- [FFmpeg](https://github.com/FFmpeg/FFmpeg) is already in the API image and handles rendering.
- [PySceneDetect](https://github.com/Breakthrough/PySceneDetect) is a candidate for comparing adaptive scene detection on fast camera moves.
- [OpenTimelineIO](https://github.com/AcademySoftwareFoundation/OpenTimelineIO) is a candidate for editable timeline interchange. Neither candidate is installed.
