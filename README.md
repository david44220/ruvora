# Ruvora

Ruvora is an independent creator economy and gamification platform. Creators publish a Ruvora Link (`/@handle`), audiences participate in eligible campaigns and events, and advertisers fund legitimate engagement. Access from a small audience is a feature threshold, never a promise of income.

Through Pass 27 (26 forward-only PostgreSQL migrations, 76 Prisma models), Ruvora pairs a Persistent Canonical Ambient Stage & Obsidian Smoked Glass gallery aesthetic (`gallery`/`balanced`/`minimal`, Gallery Focus `Alt+B`, WCAG AAA strict opaque fallback, decluttered single-row topbar + `Display & Ambience ▾`, symmetrical 2-column `/app` cockpit, Campaigns-first `/app/advertiser` + collapsible glass drawers, and 1-row SVG Security Health Ring) with trusted first-touch creator attribution, validated advertising, Custom Threshold Alert Rules (`UserAlertRule`, worker-evaluated with 24h anti-spam cooldown), Agency Campaign Team Notes (`CampaignTeamNote`, fail-closed workspace RBAC `VIEW`/`MANAGE_CAMPAIGNS` & single-pinned-note invariant), Signed 1-Page Weekly Executive Briefs (`ruvora.weekly_brief.v1` `.json`/`.pdf`, Ed25519 + watermark, zero email PII), Public Campaign Budget & Multi-Creator Split Simulator (`/economy#budget-split-simulator`, exact `BigInt`, 0 DB writes), Safe Screen Share Mode (`Privacy Eye V2`, `Alt+P`), weekly `BigInt` cohorts, `7d|30d|90d` burn-rate/escrow runway horizons, Agency Workspace Multi-Campaign Executive Digests (`.pdf` & `.csv`, fail-closed `MANAGE_CAMPAIGNS`, zero creator PII), 30d `N` vs `N-1` `BigInt` Wallet period deltas, and A/B Statistical Significance Z-Tests (`95% / 99%`), bank-grade Zero-Trust security hardening (Concurrent IP-Jump Anomaly Detector `< 15m` with HMAC `/24` or `/48` and zero plaintext IP, Export Burst Anomaly Shield `10/10m` `429 EXPORT_BURST_BLOCKED`, Ed25519 SHA-256 Key Pinning + RFC 9530 `Content-Digest` & strong 64-hex `ETag` `304`, Signed Audit Chain Proof `ruvora.audit_chain_proof.v1`, Read-Only Admin Security Policy Dry-Run Simulator `0` DB writes, Travel/Vacation Read-Only Vault Lock `24–336h` with `12h` ratchet or strong immediate lift `403 ACCOUNT_TRAVEL_LOCKED`, Personal Member IP/CIDR Allowlist with anti-self-lockout `422` & auto-clear on password reset, Withdrawal Structuring Shield `3/60m` `429` + Per-Transaction Cap `maxSingleMinor` under 24h ratchet + First-Pay Lookalike Shield `422 PAYOUT_LOOKALIKE_CONFIRM_REQUIRED`, Anti-IDOR Selective Session Revocation & High-Risk audit filter, Global Blocked Domains & Mixed-Script IDN Homoglyph RFC 3492 shield, Passkey-Only Sign-In Lock `400`/`409`/`401`, Custom Sliding Session Idle Timeout `15m|1h|24h|7d` unconditionally capped at `120m` for `ADMIN`, Pull-Based Admin SIEM Exporters `.jsonl` & `.cef`, Non-Destructive 2FA Readiness Drill, Live Active Staff Sessions Monitor & 4-Eyes Individual Revocation, Stateless Zero-SSRF URL Pre-Flight Diagnostic, Autonomous Operator CLIs `security:audit-report` / `security:self-test` / `ledger:verify-chain` / `ledger:verify-receipt --pin`, indistinguishable Canary Honeytokens, Forensic Export Watermarks `FWM-...`, Admin IP/CIDR Allowlist `422`/`403`, New-Device Step-Up `/device-challenge`, Safe-GET "Not Me" Emergency Lock `/security-alert/[token]`, Personal Anti-Phishing Phrase `AES-256-GCM ap1:`, 5-Password HMAC-SHA256 history, Session Concurrency Cap `1..10` FIFO & Strict User-Agent binding, Personal Withdrawal Guard 24h Banking Ratchet + Read-Only Dry-Run Simulator, Saved Payout Destinations 24h quarantine, 1-Click Panic Lock, Global Withdrawals Circuit Breaker + Admin Sudo MFA lock, Detached Ed25519 signatures `/.well-known/ruvora-signing-key.json` & RFC 9116 `/.well-known/security.txt`, local compromised password denylist, brute-force burst alerting, Passkey LOGIN/STEP_UP + anti-IDOR rename, zero-PII CSP reporting, 60-min Anti-ATO cooldown, zero-downtime AES-256-GCM key rotation, and full IPv4/IPv6 Anti-SSRF), Zero-Upload Cryptographic Document Anchors (`DocumentAnchor`, `ruvora.document_anchor.v1`, 100% browser WebCrypto SHA-256, 0 bytes uploaded), Archival Dispute Transcript PDFs (`X-Ruvora-Internal-Redacted: true` for members), Saved Offer Private Notes & OWASP CSV, Sponsored Event Pre-Flight Readiness (`0–100`, `0` DB writes), Read-Only Account Closure Pre-Flight, Zero-Secret Offline Cold Recovery Kit (`%PDF-1.4`), Signed Backup & Schema Attestation, Zero-Secret Staff User 360° Dossier, Member Consolidated Period Audit Packs, Unified Public Transparency Bundles, Privacy-Preserving Proof of Liabilities Merkle-Sum Trees, RFC 5545 Security Unlock Calendar, Signed Creator Performance Attestations, RFC-6962 Chained Ledger Merkle Checkpoints & $O(\log N)$ Inclusion Proofs, Watch-Only View Keys `/audit-view`, `/guide`, Universal Verifier `/verify-receipt` (Drag & Drop + Paste Raw JSON + Ed25519 Key Pinning + Local File SHA-256 Match + Offline Batch `2–20` JSON + Checkpoint Anti-Rollback Comparator `A → B` + `#ruv-seal-cli-cmd`) across all **19 verifiable schemas** in offline WebCrypto, Progressive Compact Security Accordions, Calm Single-Row `"Exports & Tools ▾"` Popover Menus, Contextual Operational Safety Banner, Double-Encoded WCAG AAA Signal Glyphs (`.sig-glyph`), Personal Muted Offers, Sticky Opaque Table Headers + Compact/Full Column Toggle, Contextual `Reset (N)` Chips, Discreet `Unsaved changes` Guard, Admin Queue SLA Aging Badges (`<6h`/`6-24h`/`>24h`) & Safe `J/K` Nav, Accessible `?` Glossary Tooltips (`HelpTip`), Zen Reading Mode & `#ruv-back-top`, Zero-Reload Quick-Filter Pills, Public Event Prize & Tier Simulator (`10,000 bps` `BigInt`), Advertiser Campaign Pre-Flight Readiness Score (`0–100`), Customizable `/app` Cockpit (`Essentiel`/`Complet`), Sequential `.seq-nav`, Live Footer Merkle Pill, WCAG AAA & `+12%` A11y toggles, **12-Tile (4×3) Admin Threat Radar**, `/status`, `/privacy`, `/terms`, `⌘K` V12 & `Alt+B`/`G+M` shortcuts, Mobile Safe-Area Sticky Save Bars (`<= 640px`), `.ZIP` archives, and GDPR Art. 17/20 controls (**35 collections**). External live payment/payout/email vendor credentials remain deployment gates; development economic values are visibly simulated. See `PROJECT_MEMORY.md` and `.memory/STATE.md` for executed verification evidence and launch gates.

## Stack and boundaries

Next.js `16.4.6` (App Router, Turbopack, standalone output), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + modular Luxury Warm Futurism stylesheets (`src/app/styles/01..22`), Prisma `7.10.1` (`@prisma/adapter-pg`), PostgreSQL `18` (`embedded-postgres` `18.4` optional local dev helper), Zod `4`, Sharp, Node.js `24` LTS target, and `pnpm 11.19.0`. The lockfile records exact resolved dependencies.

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

| Command                                     | Purpose                                                                       |
| ------------------------------------------- | ----------------------------------------------------------------------------- |
| `pnpm dev:configure`                        | Generate missing private local secrets; preserve existing settings            |
| `pnpm worker:once`                          | Process encrypted mail/outbox, scheduled drops, webhooks, approval expiry     |
| `pnpm ops:preflight`                        | Verify migrations, config safety, and zero-sum ledger balance (`netSum = 0`)  |
| `pnpm security:audit-report`                | Emit zero-PII JSON operator security posture & Zero-Trust telemetry report    |
| `pnpm security:self-test`                   | Run 6-point cryptographic & Zero-Trust invariant self-test                    |
| `pnpm ledger:verify-chain`                  | Verify zero-sum ledger balance & chained Ed25519 RFC-6962 Merkle checkpoints  |
| `pnpm ledger:verify-receipt <file> [--pin]` | Offline CLI verifier for any signed Ruvora JSON artifact with Key Pinning     |
| `pnpm mail:inspect`                         | Explicit development-only private mail inspection; see `SECURITY.md`          |
| `pnpm dev`                                  | Development application on loopback (`127.0.0.1:3000`)                        |
| `pnpm build`                                | Generate Prisma client and build the production application (DB-less safe)    |
| `pnpm start`                                | Standard Next server; the container uses standalone `server.js`               |
| `pnpm format` / `pnpm format:check`         | Prettier formatting and verification                                          |
| `pnpm lint`                                 | ESLint with `--max-warnings 0`                                                |
| `pnpm typecheck`                            | Prisma generation, Next route types, and `tsc --noEmit`                       |
| `pnpm test`                                 | Pure domain/unit tests (Vitest, no DB required)                               |
| `pnpm test:integration`                     | Database/API integration tests against an isolated `*_test` database          |
| `pnpm test:e2e`                             | Playwright Chromium browser journeys (`1` worker)                             |
| `node scripts/verify-migrations.mjs`        | Verify clean + upgrade SQL migrations and exact economic history preservation |
| `pnpm db:migrate`                           | Apply committed forward-only migrations with Prisma                           |
| `pnpm db:seed`                              | Populate development fixtures                                                 |
| `pnpm db:local`                             | Supervise local PostgreSQL 18.4                                               |

## Docker and deployment

For a PostgreSQL-only local dependency, stop `db:local` and run `docker compose up -d db`. To exercise the production container shape, configure a clean database, HTTPS origins, and private encryption keys per [DEPLOYMENT_ABACUS.md](DEPLOYMENT_ABACUS.md), then run `docker compose --profile app up --build -d`. The production container disables demo seed and development funding paths fail-closed.

Abacus AI infrastructure / SuperComputer is an intended deployment target, with no proprietary hosting dependency. Follow [DEPLOYMENT_ABACUS.md](DEPLOYMENT_ABACUS.md). No live remote deployment or external payment/email certification is claimed before launch gates are completed.

## Repository guide

- [.memory/STATE.md](.memory/STATE.md), [.memory/ARCHITECTURE.md](.memory/ARCHITECTURE.md), [.memory/DECISIONS.md](.memory/DECISIONS.md): live central memory, anti-duplicate registry, and architectural invariants.
- [PROJECT_MEMORY.md](PROJECT_MEMORY.md): detailed chronological Pass 01–27 implementation archive and verified metrics.
- [GEMINI.md](GEMINI.md), [AGENTS.md](AGENTS.md): engineering governance, pre-flight/post-flight workflow, and GitHub push rules.
- [ECONOMY.md](ECONOMY.md), [RU_ENGINE.md](RU_ENGINE.md), [LEDGER.md](LEDGER.md): core economic and zero-sum ledger contracts.
- [ATTRIBUTION_ENGINE.md](ATTRIBUTION_ENGINE.md), [REFERRAL_ENGINE.md](REFERRAL_ENGINE.md), [EVENT_SETTLEMENT.md](EVENT_SETTLEMENT.md): attribution, referrals, and deterministic event prize settlement.
- [PROVIDERS.md](PROVIDERS.md), [WEBHOOKS.md](WEBHOOKS.md), [SECURITY.md](SECURITY.md): adapters, signatures, durable inbox/outbox, and launch requirements.
- [PRODUCT.md](PRODUCT.md), [ARCHITECTURE.md](ARCHITECTURE.md), [I18N.md](I18N.md), [ROADMAP.md](ROADMAP.md), [VISUAL_ASSET_MANIFEST.md](VISUAL_ASSET_MANIFEST.md): product boundaries, architecture, EN/FR contract, roadmap, and canonical visual provenance.
