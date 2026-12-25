# Private operations bridge — deployment contract

Status: prepared only; no worker installed or authenticated.

## Trust boundaries
- Create a dedicated private operations repository, never register a privileged runner against this public repository.
- Use an isolated non-root account/container, no Docker socket, no host SSH keys, no production secrets in the runner.
- Only a protected default branch and manually authorized operators may submit jobs.
- Do not interpret issue bodies, PR comments or user media as shell commands. Use typed allowlisted operations.
- Store Paperclip credentials in the worker's secret store. Never print tokens or return raw provider responses to public GitHub.
- Use an explicit deployment approval and a separate narrowly scoped deployment identity.

## Initial operations
1. health: check Paperclip connectivity, agent availability, and worker version.
2. creative-ci: run the existing synthetic tests in an isolated checkout of an approved commit.
3. creative-backlog-plan: run the existing Paperclip seed script in dry-run mode only.
4. creative-backlog-apply: explicit approval required; seed known tasks only.

## Acceptance checklist
- Private repository exists, protected branch configured, operator permissions verified.
- OVH host access restored; inventory existing services before changing them.
- Worker is isolated, has bounded CPU/RAM/time and minimal network access.
- Verify Paperclip API contract against installed version.
- Run health, synthetic tests and dry-run; verify logs omit credentials.
- Confirm actual Paperclip task execution and result reporting before enabling automation.
- Revoke registration credentials after use; document revocation and rollback.

No live deployment or additional paid services are implied by this document.
