# OpenCode Go in the existing Orca environment

No additional daemon, container or public endpoint. The installer only extends the existing root-managed OpenCode configuration. It does not change the default provider, existing permissions or Venice. It checks the authenticated Go catalog for training=false and zero retention. The model uses the subscription-specific endpoint and a process-scoped session header. For a fresh conversation, start a fresh OpenCode process.

1. In OpenCode Console, disable **Use balance** to stop when the subscription allowance runs out. Create a dedicated workspace API key with model read and inference access. Store it as GitHub Actions secret `OPENCODE_GO_API_KEY`; never paste it into Git or a workflow request.
2. Trigger the existing private deployment bridge by committing `configure <unique timestamp>` to `infrastructure/orca/go-request.txt` on this operations branch. The workflow validates the host configuration and authenticated Go catalog, installs the provider and checks that the actual managed OpenCode binary lists it. It makes no inference requests. Failed local validation does not leave a partial configuration.
3. In a new Orca OpenCode session select `lifeos-go/glm-5.3-flash` via `/models` and run a short, nonprivate test. Verify the Go subscription usage in Console. Switch back to Venice explicitly when needed; no automatic paid fallback.
4. Paperclip is not changed by this installer. Its own isolated execution environment needs its own protected Go connection, a bounded OpenCode agent, and a live smoke test. Keep Hermes and its existing cap unchanged. Never give autonomous agents private LifeOS data or production write rights by default.

If the original Venice installer is rerun, it rewrites the managed OpenCode configuration; rerun the Go configuration workflow to restore the optional provider. Revoking the dedicated Console key disables its access immediately.
