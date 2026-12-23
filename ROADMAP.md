# Roadmap

This document tracks remaining production launch gates and future scale work. Completed Pass 01–20 capabilities and executed verification results are recorded in [PROJECT_MEMORY.md](PROJECT_MEMORY.md) and [.memory/STATE.md](.memory/STATE.md).

## Completed foundation (Passes 01–20)

- **Core economy, attribution & security (Passes 01–02):** 4 separate value systems, zero-sum append-only ledger, Margin Governor, opaque 1st-touch attribution, direct referrals, funded sponsored events with deterministic settlement, TOTP MFA + recovery codes, encrypted mail outbox, HMAC webhooks.
- **Universal platform & agency operations (Passes 04–05):** XP quests, personal creator promo codes & rules, real-time SSE notifications, WebAuthn Passkeys, KYC/payout requests & 4-eyes disputes, creator directory, campaign invitations, UGC deliverables & threads, agency workspaces, binary `%PDF-1.4` statements/invoices/briefs/reports, GDPR Art. 17/20 export & erasure, `/embed/[handle]`.
- **Social growth, visibility, decluttered UX, cryptographic proofs, kits & analytics studios (Passes 06–19):** Privacy Eye balance masking (`Alt+P`), 4-system KPI visual coding & SVG XP rings, role-adaptive mobile PWA nav + collapsible `76px` desktop rail, URL-synced lazy tabs & focus sub-pills across `/app`, `/app/wallet`, `/app/promote`, `/app/creator`, `/app/opportunities`, `/app/advertiser`, `/app/event-studio`, `/app/activity`, and `/admin`; verifiable zero-sum ledger `.JSON` receipts, event settlement proofs & signed GDPR V2 exports verified offline in WebCrypto SHA-256 on `/economy`; 1-click Campaign Kit, Event Kit & Monthly Accounting `.ZIP` archives; Offer Eligibility & Pedagogical RU/XP Estimator; Pre-Launch `BigInt` A/B Capacity Calculator; Editorial Calendar V2; CRM V4; Zero-OAuth Bio Challenge tokens; SSR `?compare=` Explore/Creators directories; `/media-kit/[handle]`, `/reports/[token]`, `⌘K` V5 & SEO.
- **Bank-grade Zero-Trust security, operational transparency & UX polish (Pass 20):** 60-minute Anti-ATO post-credential-change payout cooldown (`403 PAYOUT_SECURITY_COOLDOWN` + audit + wallet banner), zero-downtime AES-256-GCM key rotation (`SECURITY_PREVIOUS_ENCRYPTION_KEYS` + `ops:preflight` validation), replay-guarded MFA recovery code regeneration (10 fresh codes + `.txt`/copy), Public Verifiable Ledger Solvency Proof (`ruvora.ledger_solvency_proof.v1`, 4th WebCrypto verifier artifact), Zero-Trust HTTP headers (`COOP`, `CORP`, expanded `Permissions-Policy`, `Cache-Control: no-store, private`, `X-Content-Type-Options: nosniff`) & full IPv4/IPv6/hex-mapped Anti-SSRF, native FIDO2 Passkey login on `/login` (`LOGIN`/`STEP_UP` ceremony isolation + `signCount` clone detection) & live Admin 15-min MFA countdown pill, public zero-PII `/status` page (`ruvora.system_status.v1`), portable Ruvora Link JSON backup & diff restore (`ruvora.profile_backup.v1`), `/events?compare=` SSR comparator + OWASP CSV, offline browser WebCrypto HMAC-SHA256 webhook sandbox & cURL generator, exact `BigInt` campaign burn-rate guardrails (`80% / 95% / Depleted`), URL-synced `/app/security` focus tabs, `SecurePasswordInput` (eye toggle, `CapsLock`, 4-tier strength meter), Admin Ops/Audit focus sub-pills & filters, 4-system chromatic filters + print polish on `/app/activity` & `/app/referrals`, PWA offline banner & uniform Champagne Gold `:focus-visible` focus rings.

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
