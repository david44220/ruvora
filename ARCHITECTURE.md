# Architecture

Ruvora is a modular monolith: one Next.js `16.4.6` (React `19.3.0`, TypeScript `5.9.3`) application and one PostgreSQL `18` database (`Prisma 7.10.1` + `@prisma/adapter-pg`), organized around explicit domain and server application services without Redis. Financial rules are tested independently from the UI, and persistence enforces transactional and database-level integrity.

## Layers

| Layer        | Location                                    | Responsibility                                                                                                                                                                                                                                                                                                 |
| ------------ | ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web          | `src/app`, `src/components`                 | Pages, collapsible desktop sidebar rail (`76px`), URL-synced lazy tabs (`/app`, `/app/wallet`, `/app/promote`, `/app/creator`, `/app/opportunities`, `/app/advertiser`, `/app/event-studio`, `/admin`), 3-step Campaign Stepper, breadcrumbs, table density toggle, print polish, `⌘K` V3 & keyboard shortcuts |
| Proxy        | `src/proxy.ts`                              | Next.js 16 proxy enforcing CSP, security headers, and locale resolution                                                                                                                                                                                                                                        |
| Application  | `src/server`                                | Auth, RBAC, request validation, PostgreSQL `SERIALIZABLE` transactions, SSE, PDFs, Satori cards, RFC 6350 vCards, RFC 5545 unified calendar `.ics`, GDPR                                                                                                                                                       |
| Economy      | `src/domains/economy`                       | Pure deterministic exact-money, RU, XP, Event Point, largest-remainder distribution, and margin calculations                                                                                                                                                                                                   |
| Policy       | `src/domains/policy`                        | Versioned eligibility decisions with explicit reason codes                                                                                                                                                                                                                                                     |
| Persistence  | `prisma/schema.prisma`, `prisma/migrations` | 62 models, 8 enums, 19 forward-only SQL migrations, unique keys, CHECK constraints, and immutability triggers                                                                                                                                                                                                  |
| Localization | `src/i18n`                                  | Synchronized EN/FR dictionaries (`messages.ts` + `pass02..pass16.ts`) and localized error codes (`errors.ts`)                                                                                                                                                                                                  |
| Assets       | `public`, `VISUAL_ASSET_MANIFEST.md`        | Canonical Luxury Warm Futurism artwork + Sharp-optimized user avatars                                                                                                                                                                                                                                          |
| Operations   | `scripts`, Dockerfile, Compose, CI          | Local PostgreSQL 18.4, seed, `worker:once`, `ops:preflight`, `verify-migrations.mjs`, multi-stage container                                                                                                                                                                                                    |

Request handlers remain thin adapters: validate inputs with strict Zod schemas, resolve the actor, enforce permissions, invoke a server service, and return a stable JSON/stream/binary response. Browser-provided amounts, roles, event scores, or validation flags never grant economic authority.

## Identity, security, and authorization

- Accounts can carry multiple roles simultaneously (`USER`, `CREATOR`, `ADVERTISER`, `ADMIN`). Ordinary registration cannot grant `ADMIN`.
- Passwords use salted `scrypt2` hashes; session tokens are opaque random secrets stored only as SHA-256 digests (`Session`). Production cookies use `__Host-` secure attributes.
- Mutations enforce `Origin === APP_URL`, server-side role/workspace authorization, and PostgreSQL-persisted rate limits (`RateLimit`).
- Account security includes email verification, password reset (revoking all sessions), TOTP MFA enrollment & single-use recovery codes, WebAuthn Passkeys (`UserPasskey`), Security Posture Score (`0–100`), personal security activity log, and 1-click revocation of other sessions.
- Critical administrator mutations enforce fresh MFA step-up (password + unreplayed TOTP within 15 minutes) and independent four-eyes approval (`FinancialApproval`) for event settlement and dispute resolution.
- Sensitive PII at rest (TOTP secrets, `MailOutbox` bodies, `AudienceSubscriber` emails, `BrandInquiry` brand contact emails) is authenticated-encrypted with AES-256-GCM (`src/server/security/crypto.ts`). Revocable client campaign reports (`CampaignShareReport`) store only SHA-256 token digests (`tokenHash`) and expose zero PII or internal ledger identifiers (`noindex, nofollow`, disallowed in `robots.txt`). Public vCards (`/api/public/profiles/[handle]/vcard`) and formula-safe CSV exports expose zero private email PII.
- GDPR Art. 20 export (`GET /api/security/gdpr/export`) and Art. 17 anonymization/erasure (`POST /api/security/gdpr/anonymize`) scrub personal data, avatars, saved opportunity filters, shortlists, templates, client share reports, inquiries, and sessions while preserving pseudonymized append-only ledger and audit integrity.

## Economic data flow & four separate systems

1. **Money (EUR exact integer minor cents):** Backed exclusively by the append-only double-entry ledger (`LedgerAccount`, `LedgerTransaction`, `LedgerEntry`) enforcing `SUM(entries) = 0` per currency and transaction. Balances are always derived from postings.
2. **Reward Units (RU, exact integer micros):** Non-monetary participation weight (`USER`, `CREATOR`, `ADVERTISER`, `REFERRAL`) with no fixed cash value.
3. **XP:** Account progression from validated activities (`XpEntry`) and non-activity progression milestones/quests/goals (`QuestClaim`, e.g., monthly creator goals `+60 XP`).
4. **Event Points:** Scoped strictly to individual event leaderboards and deterministic prize ranking (`EventPoint`, `EventSettlement`).

Growth, creator, and agency productivity features — including Unified Editorial Calendar (`.ics`), FR/EU Legal Disclosure Assistant, Ruvora Link Health Score (`0–100`), 3-Scenario What-If Budget Comparator (`BigInt`), Zero-PII public creator vCards (`.vcf`), public `/economy` Trust Center (4-step lifecycle flow & pedagogical simulator), public `/packs` multi-offer directory, multi-creator side-by-side comparator (`?compare=` URL + CSV), CRM V3 indicative `%PDF-1.4` proposals, saved opportunity filters (`SavedOpportunityFilter`) & in-app match alerts, advertiser weekly cohorts, public `/creators` directory, `/media-kit/[handle]` web media kits, revocable `/reports/[token]` client share reports, Live Reach & Budget Estimator, `/@handle` Spotlight banners, indicative Creator Rate Cards, Brand Partnership CRM V3 + Post Planner scheduling, Agency Creator Shortlists Pro, Personal Campaign Templates, Multi-Offer Collections (`/c/[handle]/[slug]`), Audience Capture & Drops, Post-Tags (`subId`), and Event `.ics`/CSV exports — generate **0 EUR and 0 RU**.

## Domains and persistence (62 models, 19 migrations)

All schema changes are delivered exclusively through forward-only SQL migrations in `prisma/migrations/` (`202609130001` through `202612070019`), verified on both clean and upgrade databases by `node scripts/verify-migrations.mjs`. Raw SQL triggers enforce append-only financial origins, finalized state freezes, sponsored-event independent approval, and balanced accounting. Never replace committed migrations with `prisma db push`.

PostgreSQL `SERIALIZABLE` retries inside `atomic()` cover `P2034`, `P2010` (`40001`/`40P01`), and `DriverAdapterError`. Multi-step writes for the same actor (such as bulk shortlist invitations or default share link provisioning) execute sequentially to avoid SIREAD contention.

For the full file-by-file module and API endpoint registry, consult [.memory/ARCHITECTURE.md](.memory/ARCHITECTURE.md) and [.memory/DECISIONS.md](.memory/DECISIONS.md).

## Operational boundaries & known launch gates

- PostgreSQL is the sole stateful runtime dependency (no Redis required). `pnpm worker:once` executes bounded, advisory-locked batches for encrypted mail outbox delivery, scheduled audience drops, webhook retries, approval expiry, and rate-limit pruning.
- Production-safe provider contracts exist for Stripe, Resend, and signed conversion webhooks, and `pnpm ops:preflight` verifies schema state and ledger balance. However, live third-party vendor credentials (Stripe Connect payouts, verified Resend domain, S3 object storage for uploads/avatars, external KYC/KYB, legal/VAT review, target cloud deployment/restore drills, and independent penetration testing) remain explicit launch gates and are not claimed as production-certified.
