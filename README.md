# Ruvora

Ruvora is an independent creator economy and gamification platform. Creators publish a Ruvora Link (`/@handle`), audiences participate in eligible campaigns and events, and advertisers fund legitimate engagement. Access from a small audience is a feature threshold, never a promise of income.

Through Pass 22 (21 forward-only PostgreSQL migrations, 67 Prisma models), Ruvora connects trusted first-touch creator attribution, validated advertising, creator & advertiser analytics with weekly `BigInt` cohorts, bank-grade Zero-Trust security hardening (encrypted Personal Anti-Phishing Phrase `AES-256-GCM ap1:` embedded in security emails, 5-Password HMAC-SHA256 reuse history, Session Concurrency Cap `1..10` with FIFO eviction & fail-closed Strict User-Agent binding, Personal Withdrawal Guard with mandatory 24-hour Banking Ratchet Cooldown & overnight UTC window, Saved Payout Destinations allowlist with AES-256-GCM encryption & 24-hour quarantine, Emergency 1-Click Account Panic Lock & controlled Admin MFA unlock, Global Withdrawals Circuit Breaker + 1-click voluntary Admin Sudo MFA lock, Detached Ed25519 signatures with `/.well-known/ruvora-signing-key.json` & RFC 9116 `/.well-known/security.txt`, local compromised password denylist & brute-force burst alerting, anti-IDOR Passkey rename + `signCount` telemetry, zero-PII CSP violation reporting, 60-minute Anti-ATO payout cooldown, zero-downtime AES-256-GCM key rotation, native FIDO2 Passkey login, `COOP`/`CORP`/`no-store` headers & full IPv4/IPv6 Anti-SSRF), RFC-6962 Chained Ledger Merkle Checkpoints & $O(\log N)$ Inclusion Proofs, Watch-Only Cryptographic View Keys (`ruv_vk_...` SHA-256) & stateless Bearer-only `/audit-view` portal, Interactive Transparency & Zero-Trust Guide (`/guide`), Dedicated Universal Receipt Verifier (`/verify-receipt`, Drag & Drop + 1-click `#sha256=...` permalinks across all **10 verifiable schemas** in offline WebCrypto), XSS-safe Vector `.SVG` Chart Export, presentation-only indicative multi-currency (`EUR/USD/GBP/CHF`), WCAG AAA High-Contrast & `+12%` Large Typography toggles, 4-cell Cockpit Health Strip, Live 3-in-1 Creative Visualizer, Top Reading Progress Bar, Archival `@media print` Cartouches, Admin Threat Radar, `/status`, `/privacy` & `/terms`, `⌘K` V7 & `G+` shortcuts, `.ZIP` archives, and GDPR Art. 17/20 controls (29 collections). External live payment/payout/email vendor credentials remain deployment gates; development economic values are visibly simulated. See `PROJECT_MEMORY.md` and `.memory/STATE.md` for executed verification evidence and launch gates.

## Stack and boundaries

Next.js `16.4.6` (App Router, Turbopack, standalone output), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + modular Luxury Warm Futurism stylesheets (`src/app/styles/01..17`), Prisma `7.10.1` (`@prisma/adapter-pg`), PostgreSQL `18` (`embedded-postgres` `18.4` optional local dev helper), Zod `4`, Sharp, Node.js `24` LTS target, and `pnpm 11.19.0`. The lockfile records exact resolved dependencies.

The application is a modular monolith without Redis: request handlers call server application services, which apply pure domain rules (`src/domains/economy`, `src/domains/policy`) and persist through PostgreSQL `SERIALIZABLE` transactions. Money (EUR exact minor cents), Reward Units (non-monetary micros), XP, and Event Points are permanently separate. Read [ARCHITECTURE.md](ARCHITECTURE.md), [ECONOMY.md](ECONOMY.md), [RU_ENGINE.md](RU_ENGINE.md), and [LEDGER.md](LEDGER.md) before changing economic behavior.

## Local startup

Prerequisites: Node.js 24 LTS (compatible with Node 22+ in dev with pnpm engine warning) and `pnpm 11.19.0`. The optional embedded helper packages a real PostgreSQL 18 binary for local development; production uses a standard PostgreSQL service.

1. Install dependencies: `pnpm install --frozen-lockfile`.
2. Run `pnpm dev:configure`. This creates private development settings in ignored `.env`, preserving existing values.
3. Read the generated `DEMO_PASSWORD` in `.env` for local sign-in. The command also creates encryption, callback, and demo-authenticator secrets without printing them.
4. Start PostgreSQL in a separate terminal: `pnpm db:local`.
5. Run `pnpm db:generate`, `pnpm db:migrate`, and `pnpm db:seed`.
6. Start the app: `pnpm dev`.
7. Open [Ruvora locally](http://localhost:3000). Use this exact hostname because mutating requests enforce `APP_URL`.

The local PostgreSQL helper listens on `127.0.0.1:54329`, creates `ruvora` and `ruvora_test`, uses SCRAM authentication, and persists data at `.local/postgres`. Stop it with Ctrl+C or `node scripts/local-postgres.mjs --stop`. Shutdown does not delete data.

### Development accounts

The development seed uses the configured `DEMO_PASSWORD` for these accounts:

| Email                               | Starting roles                   |
| ----------------------------------- | -------------------------------- |
| alex@ruvora.test                    | User                             |
| mira@ruvora.test                    | User, creator                    |
| studio@ruvora.test                  | User, advertiser                 |
| admin@ruvora.test                   | User, administrator              |
| demo-admin-reviewer@ruvora.test     | Independent second administrator |
| leon@ruvora.test / nora@ruvora.test | User, creator                    |

The seed requires `ALLOW_DEV_SEED=true` and refuses production execution (`NODE_ENV=production`). Development funding requires `ALLOW_DEMO_FUNDING=true` and is disabled in production. Never deploy demo accounts or local database credentials to a public production environment.

MFA is enabled on both seeded administrators using distinct secrets derived from `DEMO_TOTP_SECRET`. Ordinary users can enroll TOTP authenticators and WebAuthn passkeys at `/app/security`. Development messages are visible only in the account's own development mailbox (`pnpm mail:inspect`).

## Commands

| Command                              | Purpose                                                                       |
| ------------------------------------ | ----------------------------------------------------------------------------- |
| `pnpm dev:configure`                 | Generate missing private local secrets; preserve existing settings            |
| `pnpm worker:once`                   | Process encrypted mail/outbox, scheduled drops, webhooks, approval expiry     |
| `pnpm ops:preflight`                 | Verify migrations, config safety, and zero-sum ledger balance (`netSum = 0`)  |
| `pnpm mail:inspect`                  | Explicit development-only private mail inspection; see `SECURITY.md`          |
| `pnpm dev`                           | Development application on loopback (`127.0.0.1:3000`)                        |
| `pnpm build`                         | Generate Prisma client and build the production application (DB-less safe)    |
| `pnpm start`                         | Standard Next server; the container uses standalone `server.js`               |
| `pnpm format` / `pnpm format:check`  | Prettier formatting and verification                                          |
| `pnpm lint`                          | ESLint with `--max-warnings 0`                                                |
| `pnpm typecheck`                     | Prisma generation, Next route types, and `tsc --noEmit`                       |
| `pnpm test`                          | Pure domain/unit tests (Vitest, no DB required)                               |
| `pnpm test:integration`              | Database/API integration tests against an isolated `*_test` database          |
| `pnpm test:e2e`                      | Playwright Chromium browser journeys (`1` worker)                             |
| `node scripts/verify-migrations.mjs` | Verify clean + upgrade SQL migrations and exact economic history preservation |
| `pnpm db:migrate`                    | Apply committed forward-only migrations with Prisma                           |
| `pnpm db:seed`                       | Populate development fixtures                                                 |
| `pnpm db:local`                      | Supervise local PostgreSQL 18.4                                               |

## Docker and deployment

For a PostgreSQL-only local dependency, stop `db:local` and run `docker compose up -d db`. To exercise the production container shape, configure a clean database, HTTPS origins, and private encryption keys per [DEPLOYMENT_ABACUS.md](DEPLOYMENT_ABACUS.md), then run `docker compose --profile app up --build -d`. The production container disables demo seed and development funding paths fail-closed.

Abacus AI infrastructure / SuperComputer is an intended deployment target, with no proprietary hosting dependency. Follow [DEPLOYMENT_ABACUS.md](DEPLOYMENT_ABACUS.md). No live remote deployment or external payment/email certification is claimed before launch gates are completed.

## Repository guide

- [.memory/STATE.md](.memory/STATE.md), [.memory/ARCHITECTURE.md](.memory/ARCHITECTURE.md), [.memory/DECISIONS.md](.memory/DECISIONS.md): live central memory, anti-duplicate registry, and architectural invariants.
- [PROJECT_MEMORY.md](PROJECT_MEMORY.md): detailed chronological Pass 01–18 implementation archive and verified metrics.
- [GEMINI.md](GEMINI.md), [AGENTS.md](AGENTS.md): engineering governance, pre-flight/post-flight workflow, and GitHub push rules.
- [ECONOMY.md](ECONOMY.md), [RU_ENGINE.md](RU_ENGINE.md), [LEDGER.md](LEDGER.md): core economic and zero-sum ledger contracts.
- [ATTRIBUTION_ENGINE.md](ATTRIBUTION_ENGINE.md), [REFERRAL_ENGINE.md](REFERRAL_ENGINE.md), [EVENT_SETTLEMENT.md](EVENT_SETTLEMENT.md): attribution, referrals, and deterministic event prize settlement.
- [PROVIDERS.md](PROVIDERS.md), [WEBHOOKS.md](WEBHOOKS.md), [SECURITY.md](SECURITY.md): adapters, signatures, durable inbox/outbox, and launch requirements.
- [PRODUCT.md](PRODUCT.md), [ARCHITECTURE.md](ARCHITECTURE.md), [I18N.md](I18N.md), [ROADMAP.md](ROADMAP.md), [VISUAL_ASSET_MANIFEST.md](VISUAL_ASSET_MANIFEST.md): product boundaries, architecture, EN/FR contract, roadmap, and canonical visual provenance.
