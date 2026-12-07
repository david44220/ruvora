# Roadmap

This document tracks remaining production launch gates and future scale work. Completed Pass 01–15 capabilities and executed verification results are recorded in [PROJECT_MEMORY.md](PROJECT_MEMORY.md) and [.memory/STATE.md](.memory/STATE.md).

## Completed foundation (Passes 01–15)

- **Core economy, attribution & security (Passes 01–02):** 4 separate value systems, zero-sum append-only ledger, Margin Governor, opaque 1st-touch attribution, direct referrals, funded sponsored events with deterministic settlement, TOTP MFA + recovery codes, encrypted mail outbox, HMAC webhooks.
- **Universal platform & agency operations (Passes 04–05):** XP quests, personal creator promo codes & rules, real-time SSE notifications, WebAuthn Passkeys, KYC/payout requests & 4-eyes disputes, creator directory, campaign invitations, UGC deliverables & threads, agency workspaces, binary `%PDF-1.4` statements/invoices/briefs/reports, GDPR Art. 17/20 export & erasure, `/embed/[handle]`.
- **Social growth, visibility & live studios (Passes 06–15):** URL-synced lazy tabs across `/app/promote` (4 tabs), `/app/creator` (4 tabs), `/app/opportunities` (3 tabs + saved filter watchlists & auto-match alerts), `/app/advertiser` (4 tabs + weekly `BigInt` cohorts & creator quality), `/app/event-studio` (3 tabs + standalone prize simulator + leaderboard CSV), and `/admin` (5 tabs + audit date-range CSV + Outbox/Webhook queue observability); segmented live split-screen `/app/settings` editor with live `@handle` check & Up/Down reordering; role-aware cockpit onboarding checklist; live SSE topbar indicator & `@media print` polish; breadcrumbs + Comfort/Compact table density toggle; public SEO `/economy` Trust Center (`FAQPage` JSON-LD, live zero-sum badge, Margin Governor sandbox), `/packs` multi-offer directory (`CollectionPage` JSON-LD), `/creators` directory (`ItemList` JSON-LD) + side-by-side multi-creator comparator, printable interactive Web Media Kit `/media-kit/[handle]`, revocable zero-PII Agency Client Share Reports `/reports/[token]`, Live Reach & Budget Estimator (`BigInt`); temporary pinned Spotlight banners, indicative Creator Rate Cards, Creator Partnerships CRM V3 (6 stages + 1-click Post Planner + indicative `%PDF-1.4` proposal), Agency Shortlists Pro & Personal Templates, Budget Pacing, Wallet/Activity V3 & Referrals V3 visual funnel + period CSV exports, Notifications V2, Security Center V2, Live Events V3, global `?` & `g+*` shortcuts, `/explore`, `/deals`, `/offers/[id]`, `/c/[handle]/[slug]`, native share on `/@handle`, and SEO (`robots.txt`, `sitemap.xml`, JSON-LD).

## P0 production launch gates (required before real money / public launch)

1. **External live provider activation & reconciliation:** Connect and verify live `STRIPE_SECRET_KEY` / Stripe Connect payouts / chargeback webhooks, live `RESEND_API_KEY` + verified sender domain (`EMAIL_FROM`), and S3-compatible object storage for avatars and encrypted evidence attachments.
2. **Real KYC/KYB, legal & tax compliance:** Complete external KYC/KYB vendor onboarding, jurisdictional VAT/invoicing legal review, age/geo enforcement, and privacy/retention policies.
3. **Target cloud / Abacus deployment & operational drills:** Run production migration and standalone container deployment (`DEPLOYMENT_ABACUS.md`), verify HTTPS proxy/cookie/origin boundaries, schedule and monitor `pnpm worker:once` & `pnpm ops:preflight`, and execute PostgreSQL backup + point-in-time restore drills.
4. **Independent security & load assurance:** Run sustained PostgreSQL concurrency/load testing and an independent third-party penetration test; verify real operator admin bootstrap (`scripts/bootstrap-admin.ts`) and TOTP/passkey recovery procedures.

## P1 post-launch product extensions

- Provider-neutral verified social API connectors (OAuth read-only audience sync) with explicit verification provenance.
- Scheduled automated PDF/CSV executive digests for agency workspaces.
- Delegated event co-hosting workflows with reviewed compensation policies.
- Multi-currency display localization while retaining exact minor-unit ledger accounting per currency.

## P2 scale when justified

Operate the PostgreSQL durable inbox/outbox worker (`pnpm worker:once`) before introducing ad hoc background services. Add Redis or external queues only for demonstrated operational load. Preserve exact deterministic domain math, four separated value systems, and forward-only SQL migrations on every change.
