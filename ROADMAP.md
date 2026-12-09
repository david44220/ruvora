# Roadmap

This document tracks remaining production launch gates and future scale work. Completed Pass 01–16 capabilities and executed verification results are recorded in [PROJECT_MEMORY.md](PROJECT_MEMORY.md) and [.memory/STATE.md](.memory/STATE.md).

## Completed foundation (Passes 01–16)

- **Core economy, attribution & security (Passes 01–02):** 4 separate value systems, zero-sum append-only ledger, Margin Governor, opaque 1st-touch attribution, direct referrals, funded sponsored events with deterministic settlement, TOTP MFA + recovery codes, encrypted mail outbox, HMAC webhooks.
- **Universal platform & agency operations (Passes 04–05):** XP quests, personal creator promo codes & rules, real-time SSE notifications, WebAuthn Passkeys, KYC/payout requests & 4-eyes disputes, creator directory, campaign invitations, UGC deliverables & threads, agency workspaces, binary `%PDF-1.4` statements/invoices/briefs/reports, GDPR Art. 17/20 export & erasure, `/embed/[handle]`.
- **Social growth, visibility, decluttered UX & live studios (Passes 06–16):** Collapsible `76px` desktop sidebar rail, accessible `Discover ▾` public nav dropdown, URL-synced lazy tabs across `/app` (3 tabs), `/app/wallet` (3 tabs + Ledger V3 filter/sort/pagination), `/app/promote` (4 tabs + studio focus sub-pills + Unified Editorial Calendar `.ics` + FR/EU Legal Disclosure Assistant), `/app/creator` (4 tabs + compact collapsible CRM V3 cards), `/app/opportunities` (3 tabs + saved filter watchlists & auto-match alerts), `/app/advertiser` (4 tabs + 3-step Campaign Stepper + 3-Scenario What-If `BigInt` comparator + weekly `BigInt` cohorts), `/app/event-studio` (3 tabs + standalone prize simulator + leaderboard CSV), and `/admin` (5 tabs + audit date-range CSV + Outbox/Webhook queue observability); segmented live split-screen `/app/settings` editor with Ruvora Link Health Score (`0–100`), live `@handle` check & Up/Down reordering; Notifications V3 chronological grouping + `Mark tab read` + live SSE topbar dot; `⌘K` V3 recents & contextual actions; breadcrumbs + Comfort/Compact table density + `@media print`; public SEO `/economy` Trust Center (4-step lifecycle flow, `FAQPage` JSON-LD, live zero-sum badge, Margin Governor sandbox), `/packs` (`CollectionPage` JSON-LD), `/creators` (`ItemList` JSON-LD) + shareable `?compare=` URL & CSV comparator, printable `/media-kit/[handle]` + zero-PII RFC 6350 `.vcf` vCard, revocable `/reports/[token]`, Live Reach & Budget Estimator, Spotlight banners, Rate Cards, Referrals/Activity V3, Security Center V2, Live Events V3, global `?` & `g+*` shortcuts, `/explore`, `/deals`, `/offers/[id]`, `/c/[handle]/[slug]`, and SEO (`robots.txt`, `sitemap.xml`, JSON-LD).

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
