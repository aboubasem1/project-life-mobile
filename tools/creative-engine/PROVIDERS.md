# Provider pilot
Run `node tools/creative-engine/providers.mjs doctor` on the intended worker host. No provider is installed by this command. Configure endpoint and token via the host secret store, never in Git. HTTPS is required outside loopback. 
- ComfyUI: submit an operator-reviewed API-format workflow using comfy-queue; poll with comfy-history. A VACE model, approved graph, inputs, GPU, license review and output retrieval are still required.
- Paperclip: create an explicit issue in an operator-selected company using paperclip-issue COMPANY ISSUE.json. No automatic task creation or spend. Verify endpoint compatibility against the running version.
- HyperFrames: doctor detects an installed CLI; render integration still requires a pinned, verified upstream version.
- GL Transitions: not yet installed; do not execute arbitrary shaders from imported reference media.
Provider tests use mocked responses, not live services.
