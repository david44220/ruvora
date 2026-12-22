# Ruvora

Ruvora is an independent creator economy and gamification platform. Creators publish a Ruvora Link (`/@handle`), audiences participate in eligible campaigns and events, and advertisers fund legitimate engagement. Access from a small audience is a feature threshold, never a promise of income.

Through Pass 19 (20 forward-only PostgreSQL migrations), Ruvora connects trusted first-touch creator attribution, validated advertising, creator & advertiser analytics with weekly `BigInt` cohorts, Privacy Eye balance masking (`Alt+P`), 4-system visual KPI coding & circular SVG XP level rings, visual XP level progress banner + quest filters & unlocked badges gallery, interactive `/` landing & `Social OG Card` previews, configurable `/embed/[handle]` widgets (`?theme=obsidian|champagne|light&limit=0..3&packs=0|1`) & 3-format social card strip, Creator Partnership Availability (`OPEN | LIMITED | BOOKED`) across `/@handle` (with instant link search & quick Collaborate CTA), `/media-kit/[handle]` & `/creators?availability=`, cryptographically verifiable zero-sum ledger `.JSON` receipts (`ruvora.ledger_receipt.v1`), verifiable sponsored event settlement proofs (`ruvora.event_settlement_proof.v1`) & signed GDPR Art. 20 V2 exports (`ruvora.gdpr_export.v2`) verified offline via browser WebCrypto SHA-256 on `/economy`, 1-click Ready-to-Post Campaign Kit & Sponsored Event Press Kit `.ZIP` bundles (SHA-256 manifests), 1-click Monthly Accounting `.ZIP` archives, Offer Eligibility & Pedagogical RU/XP Estimator on `/offers/[id]`, Advertiser Pre-Launch Exact `BigInt` A/B Capacity & Runway Calculator, Bio Link Click Analytics V2 (`7d/30d/All` + CSV), SSR `?compare=` Explore Offer Comparator V2, Creator Promo Codes V2, Four-Eyes Disputes Tracker V2, Agency Workspace Audit V2 with fail-closed `OWNER_ONLY` signed CSV export, 3-step Event Creation Stepper & live `10,000 bps` guard, Admin Moderation Focus Sub-Pills & 1-click audit reason presets, Admin Economic Rules visual diff & UTC distribution presets, `⌘K` V5 (active sponsored events, shortcuts `G+V`/`G+K` & direct actions), role-adaptive mobile PWA navigation, print-clean `/offers/[id]`, `/reports/[token]`, `/events/[slug]` & `/c/[handle]/[slug]`, Zero-OAuth HMAC-SHA256 Bio Challenge tokens, Unified Editorial Calendar V2, CRM V4, Security Center V3, MFA/passkeys, and GDPR Art. 17/20 controls. External live payment/payout/email vendor credentials remain deployment gates; development economic values are visibly simulated. See `PROJECT_MEMORY.md` and `.memory/STATE.md` for executed verification evidence and launch gates.

## Stack and boundaries

Next.js `16.4.6` (App Router, Turbopack, standalone output), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + modular Luxury Warm Futurism stylesheets (`src/app/styles/01..14`), Prisma `7.10.1` (`@prisma/adapter-pg`), PostgreSQL `18` (`embedded-postgres` `18.4` optional local dev helper), Zod `4`, Sharp, Node.js `24` LTS target, and `pnpm 11.19.0`. The lockfile records exact resolved dependencies.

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
