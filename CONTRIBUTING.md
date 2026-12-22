# Contributing to Aether AI

Thank you for helping maintain Aether AI. The maintainers welcome useful, reproducible bug reports, documentation corrections and focused pull requests.

## Before making a change

1. Search [existing issues](https://github.com/twinsakinbo-bot/Aether-AI/issues) and [pull requests](https://github.com/twinsakinbo-bot/Aether-AI/pulls) for related work. For a substantial feature, discuss the scope in an issue first.
2. Fork the repository and create a branch from `main`; use a focused change and descriptive commits.
3. Read the [README](README.md), [security policy](SECURITY.md), [community standards](CODE_OF_CONDUCT.md), and [license scope](LICENSE-SCOPE.md).

Useful starting areas:

- Provider adapters, model-catalogue normalization and routing/failover behavior.
- Regression tests covering usage metering, request validation, authentication and authorization.
- Self-hosting and configuration documentation, error handling and developer experience.
- Accessibility and dashboard usability improvements.

## Local development and verification

Use Node.js 20 (the version in CI) and npm. Follow the local setup in [README.md](README.md) and [CONFIGURATION.md](CONFIGURATION.md). Use a disposable PostgreSQL/Supabase development database and test provider credentials you own. Do not point `DATABASE_URL`, authentication, provider keys, or billing configuration at production. `npm ci` installs the lockfile dependencies; `npx prisma generate` generates the client. Schema and seed commands write to the database; run them only against your disposable database.

Run applicable checks before submitting:

```sh
npm ci
npx prisma generate
npx prisma validate
npx tsc --noEmit
npm test
npm run build
```
The existing CI also runs `npm run test:smoke` with a Chromium-compatible browser. Use dummy credentials and mock providers when possible; do not send live billable model requests just to verify a change.

If a check cannot be run, say which check and why, and provide relevant alternative evidence. Do not claim a test passed unless it actually ran successfully.

For gateway changes, document the request/response contract and add cases for timeouts, rate limits, provider errors and quota handling as applicable. Use synthetic prompts and mocked provider responses. Do not include API keys, real prompts, request logs, customer identifiers or billing records.

## Pull request checklist

- Describe the problem, change, and how to reproduce or verify it.
- Include tests when behavior changes. Update relevant docs and configuration examples.
- Keep change sets focused; do not commit generated build output, secrets, user data, or unrelated changes.
- Confirm you have the right to submit your contribution under the project's [Apache 2.0 code license](LICENSE), or clearly identify any separately licensed material and its provenance. Do not add content whose distribution rights you cannot establish.
- Review dependency additions for license compatibility, maintenance, and security. Avoid copying answer material, assets, or code from sources without the necessary permissions.
- Disclose AI-assisted changes when useful for review; contributors remain accountable for correctness, security and provenance. Automated or repetitive activity without substantive value is not welcome.

## Maintainer and review process

The primary maintainer is [@twinsakinbo-bot](https://github.com/twinsakinbo-bot). Maintainers review and triage issues, assess correctness/security/provenance, request changes, and decide what to merge. Passing CI is helpful but does not replace review. Release and production deployment decisions are separate from contribution review. No response time or merge is guaranteed.

Contributions and changes in behavior should reflect actual needs; repository popularity and engagement metrics must not be artificially inflated.
