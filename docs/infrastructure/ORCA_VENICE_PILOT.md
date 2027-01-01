# Orca + Venice: low-token pilot

No default provider changes; no agent launches, inference calls, public ports, or LifeOS redeploy required for this pilot.

## Orca on OVH
The observed OVH host has no native Tailscale CLI/interface; Paperclip owns a separate Docker tailnet sidecar. Do not change that production proxy. The pilot workflow uses loopback-only mode, with no public port or direct iPhone access yet.
Run from a trusted checkout on the OVH host as an administrator:
```bash
sudo bash infrastructure/scripts/install-orca-pilot.sh --install-loopback
```
The installer downloads the official headless Linux artifact from stablyai/orca, verifies the published SHA-256, creates a dedicated unprivileged user without Docker access, and binds port 6768 only to loopback (or, with --install on a host that has native Tailscale, directly to its Tailscale IPv4 address). Optionally set ORCA_RELEASE to an explicitly reviewed release tag. The official checksum is from the same upstream release; for stronger supply-chain assurance pin a separately reviewed checksum before use. No existing service is restarted. An existing installation or conflicting port stops installation.

For desktop access during the loopback pilot, tunnel local port 6768 to OVH port 6768 via your existing authenticated SSH connection. For Orca iOS, provision a separate restricted Tailscale route after reviewing access; the loopback pairing URL does not work directly over the existing Paperclip tailnet. Retrieve the secret pairing URL directly on OVH using `sudo journalctl -u lifeos-orca -n 40 --no-pager`; never copy it to GitHub Actions logs/chat. Review tailnet ACLs and restrict agent permissions; worktrees are not sandboxes. Orca may default to bypass flags: disable them before launching agents. The isolated user intentionally does not inherit production keys, Docker membership or repositories; connect only a dedicated checkout with least-privilege Git credentials. Stop without removing data: `sudo systemctl disable --now lifeos-orca`.

## Venice: optional OpenCode provider
Create a Venice API key in its dashboard; do not commit it. No subscription purchase required for the catalog lookup, but API access requires a valid key and usage is metered.
```bash
python3 infrastructure/scripts/venice-pilot.py
python3 infrastructure/scripts/venice-pilot.py --model EXACT_MODEL_ID --opencode-version 2
```
Select the model ID from the first command and use OpenCode's installed major version. Merge only the printed Venice entry into the existing provider map when it is absent; do not replace the default model or other provider settings. Provide VENICE_API_KEY via the secure runtime environment or OpenCode authentication, not source control. Review model pricing/tool support before enabling. No inference until explicitly selected. Keep private LifeOS/clinical content out of Venice until privacy requirements are validated.

LifeOS Jo currently has a separate owner-approved paid-model cap and a free-only switch; this pilot does not alter either or silently route to Venice. A future UI selection must extend that existing budget and privacy gate, not bypass it.

Sources: https://orca.dev/docs/remote-servers ; https://orca.dev/docs/agents/supported ; https://docs.venice.ai/guides/getting-started/openai-migration ; https://opencode.ai/docs/providers

## Activation status
- OVH isolated loopback Orca service verified in GitHub Actions run 51952306983.
- Venice key validated: 149 text models; synthetic Mistral 5 Nano inference succeeded (1566 input, 28 output tokens). Key provisioned only in the isolated account's mode-0600 file, not in production env or source.
- OpenCode 2.6.7 installed only for `lifeos-orca` (run 51956310089). Explicit entry point: `~/.local/bin/venice-opencode`; no automatic model switch or agent loop. The per-model output setting is not a hard spend cap. Do not run hands-off agents until account credits/provider budget, permission prompts and access scopes are reviewed.
- Existing DeepInfra, Jo's free switch, and production containers are untouched. For LifeOS UI use, extend the shared paid budget and private-data policy before enabling Venice. The iPhone route still requires separate tailnet authorization.
