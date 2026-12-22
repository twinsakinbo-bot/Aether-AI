# Security policy

## Supported code

Please report reproducible issues in the current default branch. Historical revisions may be considered case by case; no fixed patch support schedule is promised. For non-security bugs or feature requests, use the normal issue tracker.

## Private reporting

1. Visit [GitHub Security advisories](https://github.com/twinsakinbo-bot/Aether-AI/security/advisories/new) to report privately if the repository supports that feature.
2. If private reporting is unavailable, use the project's published support address: `support@aether.app` with a subject of `[Security] Aether AI`. This alternative is listed in the project's existing public materials; private reporting availability and mailbox delivery should be confirmed by the maintainers. If neither route works, ask for a private contact without revealing any details in public.

Do not open a public issue containing vulnerability details, secrets, user information, proof-of-concept payloads, or exploit instructions before coordinated disclosure.

Report gateway authentication bypasses, provider-key exposure, quota/metering bypasses, cross-account data exposure, injection, SSRF and other reproducible issues affecting the repository. Use fabricated accounts, keys, prompts and request IDs.

Include the affected version/commit, a concise description of the impact, minimal reproduction steps against a local isolated instance, and any suggested mitigation. Remove all private identifiers, production URLs, real credentials and sensitive logs. Do not probe the hosted service or third-party systems without explicit authorization. Do not access or retain data belonging to other people.

Maintainers will review reports, confirm impacts using an authorized test environment, prioritize fixes and coordinate disclosure as appropriate. A response or fix within a specific time is not guaranteed; there is no advertised bug bounty. Keep the report private while a fix is assessed.

## Safe development

Keep env files and credentials out of version control. Use a disposable test environment. If a credential is exposed, revoke or rotate it with its issuer, review access logs and coordinate remediation; deleting a current file does not remove it from Git history. Do not try to validate leaked credentials by authenticating with them.
