# Ruvora — Project Memory

> **Source of operational truth for engineering sessions.** Read this file together with [AGENTS.md](AGENTS.md) before major changes. Consult domain references before editing regulated/economic surfaces: [ECONOMY.md](ECONOMY.md), [RU_ENGINE.md](RU_ENGINE.md), [LEDGER.md](LEDGER.md), [MARGIN_GOVERNOR.md](MARGIN_GOVERNOR.md), [ATTRIBUTION_ENGINE.md](ATTRIBUTION_ENGINE.md), [EVENT_SETTLEMENT.md](EVENT_SETTLEMENT.md), [SECURITY.md](SECURITY.md), [I18N.md](I18N.md), and [VISUAL_ASSET_MANIFEST.md](VISUAL_ASSET_MANIFEST.md). Original brief: [docs/MASTER_BUILD_BRIEF.md](docs/MASTER_BUILD_BRIEF.md).

---

## 1. Product Purpose & Core Identity

Ruvora is an independent creator economy platform unifying **public Ruvora Links** (`/@handle`), **reviewed advertising opportunities**, **community & sponsored events**, **long-term progression**, and **sustainable revenue sharing**.

- Initial creator monetization threshold is configurable (default development setting: 10 self-declared followers).
- Participation **never guarantees income**; earnings depend exclusively on eligible, independently validated, billable activity and Margin Governor affordability.
- Visual identity: **Luxury Warm Futurism** — obsidian (`#0b0a09`), warm ivory (`#f4f0e8`), champagne/amber (`#edbd89`), subtle borders (`rgba(240,220,193,.13)`). Three canonical raster masters live in `assets/masters/` (`ruvora-flagship.png`, `ruvora-orb.png`, `ruvora-event.png`) with WebP/PNG delivery derivatives under `public/assets/`. Never substitute generic stock/procedural spheres or claim an unverified image-model version (see [VISUAL_ASSET_MANIFEST.md](VISUAL_ASSET_MANIFEST.md)).

---

## 2. Non-Negotiable Architectural & Economic Invariants

1. **Modular monolith, server-authoritative:** Roles (`USER`, `CREATOR`, `ADVERTISER`, `ADMIN`), ownership, eligibility, and policy checks live strictly on the server (`src/server/*`, `src/domains/*`). Public signup can never grant `ADMIN` or accept forged creator attribution.
2. **Four permanently separate value systems:**
   - **Money:** Exact `bigint` EUR minor units (100 = €1.00), derived strictly from the append-only balanced ledger (`LedgerTransaction` / `LedgerEntry`). Never mutate balances directly.
   - **Reward Units (RU):** Exact `bigint` micro-units (`1 RU = 1,000,000 micros`) partitioned by category (`USER`, `CREATOR`, `ADVERTISER`, `REFERRAL`). Not currency, crypto, or an investment; no fixed cash conversion rate.
   - **XP:** Nonnegative integer long-term progression (`XpEntry` + idempotent `QuestClaim`). Never converts to money or RU.
   - **Event Points:** Event-scoped integer leaderboard scores (`EventPoint`). Never converts to money.
3. **Zero RU on deposit / funding:** Deposits, campaign funding, and event prize reservations never mint final RU. Advertiser RU follows independently validated, billable campaign delivery only.
4. **Immutable finalized history:** Finalized distributions, settled events, ledger journals, rejected activities (`ruvora_guard_activity`), and reviewed approval states are protected by PostgreSQL triggers (19 forward migrations under `prisma/migrations/`, verified via `node scripts/verify-migrations.mjs`). Corrections require explicit audited compensating entries (e.g., `PAYOUT_REFUND`, linked compensating `Activity` on overturned appeals), never silent edits or deletes.
5. **Margin Governor & Event Prize isolation:** Campaign escrow, advertiser available funds, `EVENT_PRIZE` reserves, `PAYOUT_PENDING` / `PAYOUT_SETTLED`, `GLOBAL_DISTRIBUTION_POOL`, and `platform:revenue` are distinct ledger buckets. Only uncovered event prize shortfalls reduce Global Distribution Pool capacity.
6. **Trusted attribution & direct bounded referrals:** Server-owned opaque `ShareLink` slugs (plus optional owner-customizable kebab-case vanity slugs, Post-Tag `subId` links, mobile offer bridge `/go-card/[slug]`, and channel-tagged direct referrals `/r/[handle]?channel=...`) and `HttpOnly` `AttributionContext` / visitor cookies (`FIRST_ELIGIBLE_CREATOR`) with deterministic weighted A/B destination split-testing (`abVariantId`) and optional OS/locale Smart Routing (`Campaign.smartRouting`). Single-level direct referrals only, capped per activity and per referrer period; registration alone creates zero RU or money.
7. **Bilingual EN/FR UI contract:** Every UI string lives in `src/i18n/messages.ts`, `src/i18n/pass02.ts`, `src/i18n/pass04..pass15.ts`, and `src/i18n/errors.ts` with strict key parity enforced by `tests/unit/i18n.test.ts` and `tests/unit/pass05..15.test.ts`. User-authored names, bios, URLs, creative briefs, collection notes, audience prompts, UGC pitches/messages, and campaign/event texts are never auto-translated.
8. **Git & Branching discipline (Golden Rule — Automatic GitHub Push):** Canonical repository is `david44220/ruvora`. Work on dedicated `feature/*` / `chore/*` branches targeting `develop`. **Pushing verified changes to GitHub (branch push, PR targeting `develop`, green GitHub Actions CI verification, and merge into `develop`) is automatic by default unless the user explicitly instructs not to push.** Never promote to `main` without explicit user instruction.

---

## 3. Verified Technical Stack & Runtime Constraints

| Layer           | Version / Configuration                                                                          |
| --------------- | ------------------------------------------------------------------------------------------------ |
| Framework       | Next.js `16.4.6` (App Router, Turbopack, `src/proxy.ts` per-request nonce CSP, standalone)       |
| Database & ORM  | PostgreSQL `18.4` (`127.0.0.1:54329` locally), Prisma `7.10.1` + `@prisma/adapter-pg` (tuned)    |
| Validation      | Zod `4.6.7` (strict request schemas, SSRF-hardened `safeUrl`, magic-byte image verification)     |
| Styling & Icons | Tailwind CSS `4.3.3`, modular CSS (`src/app/globals.css` → `src/app/styles/01..10*.css`), Lucide |
| Media & PDF     | Sharp `0.35.5` (canonical WebP/PNG delivery derivatives), zero-dependency PDF 1.4 (`pdf.ts`)     |
| Testing         | Vitest `5.1.1` (unit & PostgreSQL integration), Playwright `1.63.0` (Chromium/Chrome)            |
| Package Manager | `pnpm@11.19.0`, target Node.js `24 LTS` (dev VM verified on Node `22.23.5` with warning)         |

**Supply-chain overrides (`pnpm-workspace.yaml`):**

- `source-map-js: ">=1.2.4"`, `fast-uri: ">=3.1.9"`, `effect: ">=3.22.1 <4"` (**keep `<4` constraint** so `@prisma/config@7.10.1` stays on `effect` v3 instead of breaking v4).
- Production dependency security audit (`pnpm audit --prod`): **0 vulnerabilities** (`0 critical, 0 high, 0 moderate, 0 low, 0 info`). Enforced in CI via `pnpm audit --prod --audit-level=high`.

**Known runtime note:**

- `pg` + `@prisma/adapter-pg` currently emits a Node `DeprecationWarning` regarding concurrent `client.query()` calls; monitor when upgrading toward `pg@9.0`.
- Before launching `pnpm dev` right after `pnpm build`, clear `.next` (`rm -rf .next && pnpm dev`) so Turbopack HMR does not loop against production artifacts.

---

## 4. Architecture Map

- **`src/proxy.ts`:** Next.js 16 request proxy applying per-request 128-bit cryptographic CSP nonces (`script-src 'self' 'nonce-...' 'strict-dynamic'`, removing `'unsafe-inline'` from `script-src`) and isolating `/embed/*` (`frame-ancestors *` without `X-Frame-Options: DENY`).
- **`src/app/manifest.ts`:** Next.js 16 Web App Manifest referencing canonical Sharp-derived PWA icons under `public/assets/pwa/`.
- **`src/domains/economy/`:** Pure deterministic financial core (`activity.ts`, `attribution.ts`, `distribution.ts`, `event-settlement.ts`, `events.ts`, `ledger.ts`, `margin.ts`, `referrals.ts`, `reward-units.ts`, `shared.ts`) + `src/domains/policy/index.ts`. Zero DB or network side effects.
- **`src/server/`:** Transactional orchestration (`api.ts`, `auth.ts`, `db.ts`, `logger.ts`, `workspaces.ts`, `profiles.ts`, `campaigns.ts`, `campaign-eligibility.ts`, `activities.ts`, `events.ts`, `event-settlement.ts`, `distributions.ts`, `attribution.ts`, `referrals.ts`, `analytics.ts`, `views.ts`, `ledger.ts`, `rules.ts`, `webhooks.ts`, `validation.ts`, `environment.ts`, `share-card.tsx`, Pass 04: `risk.ts`, `quests.ts`, `notifications.ts`, `audience-verify.ts`, `promo-codes.ts`, `integrations.ts`, `export.ts`, Pass 05: `payouts.ts`, `disputes.ts`, `evidence.ts`, `directory-ugc.ts`, `pdf.ts`, `gdpr.ts`, Pass 06: `social-promote.ts`, Pass 07: `explore.ts`, Pass 08: `offers.ts`, `retention.ts`, Pass 09: `collections.ts`, `audience-capture.ts`, `saved-campaigns.ts`, and Pass 10 extensions across `campaigns.ts`, `activities.ts`, `directory-ugc.ts`, `promo-codes.ts`, `workspaces.ts`, `pdf.ts`, `share-card.tsx`, `gdpr.ts`).
- **`src/server/security/`:** `password.ts` (`scrypt2`), `totp.ts` (RFC 6238), `mfa.ts` (enrollment, step-up, recovery, `requireFreshMfa`, `requireAdminMfaSession`), `passkeys.ts` (WebAuthn ES256/RS256 SPKI + RP/origin + monotonic `signCount`), `crypto.ts` (AES-256-GCM record-bound secret boxes), `email.ts` (verification/reset tokens + encrypted `MailOutbox`), `approvals.ts` (dual-control `FinancialApproval`), `webhook-signature.ts`.
- **`src/server/providers/`:** Explicit development-simulated payment, email, and conversion ports (`payments.ts`, `email.ts`, `conversions.ts`) plus zero-dependency production-structured Stripe Checkout / HMAC and Resend adapters (`adapters.ts`).
- **`src/components/`:** Modular React client surfaces (`landing.tsx`, `public-pages.tsx`, `auth.tsx`, `dashboard.tsx`, `campaigns.tsx`, `event-studio.tsx`, `growth.tsx`, `profile-editor.tsx`, `profile-modules.tsx`, `security.tsx`, `admin.tsx`, `admin-pass02.tsx`, `ui.tsx`, `workspace-ui.tsx`, Pass 04: `notifications-bell.tsx`, `pass04-creator.tsx`, `pass04-advertiser.tsx`, Pass 05: `pass05-creator.tsx`, `pass05-advertiser.tsx`, `pass05-security-admin.tsx`, Pass 06: `pass06-promote.tsx`, Pass 07: `pwa-mobile.tsx`, `pass07-explore.tsx`, Pass 08: `pass08-viral.tsx`, `pass08-retention.tsx`, Pass 09: `pass09-collections.tsx`, `pass09-studio.tsx`, and Pass 10: `pass10-command-palette.tsx`, `pass10-advertiser-pro.tsx`).
- **`src/lib/`:** Client API & lossless formatters (`api.ts`), deduplicated hooks (`hooks.ts`), safe navigation (`navigation.ts`), share recovery & vanity slug validation (`share-recovery.ts`), local zero-dependency ISO/IEC 18004 QR Code SVG encoder (`qr.ts`), shared social channel registry & EN/FR template builder (`social-channels.ts`), OS/locale Smart Routing (`smart-routing.ts`), 5 turnkey 30s campaign blueprints (`campaign-templates.ts`), RFC 5545 `.ics` builder (`ics.ts`), XP streak & badge engine (`retention.ts`), granular notification preferences (`notification-prefs.ts`), collection slug validator (`collections.ts`), deterministic video script & 3-slide carousel generator (`video-scripts.ts`), exact bigint budget threshold alerts & promo rules (`budget-alerts.ts`), Command Palette ranker (`command-palette.ts`), types (`types.ts`).
- **`scripts/`:** `configure-development.mjs`, `local-postgres.mjs`, `seed.ts`, `bootstrap-admin.ts`, `provision-admin.ts`, `process-outboxes.ts` (advisory-locked), `inspect-dev-mail.ts`, `optimize-assets.mjs`, `verify-migrations.mjs`.

---

## 5. Implementation Status (Pass 01 → Pass 10)

- **Pass 01 (Foundation, `cbd762a`):** Core modular monolith, identity/onboarding, public Ruvora Links, campaigns, validated activities, immutable balanced ledger, Margin Governor, versioned economic rules, canonical artwork, EN/FR i18n.
- **Pass 02 (Attribution & Sponsored Events, merged to `develop` at `d93608b` via PR #2):** Server-issued opaque attribution, direct bounded referrals, creator/advertiser/admin growth analytics, customizable public profile modules, sponsored events with segregated `EVENT_PRIZE` reserves, deterministic frozen settlement with two-person MFA approval, TOTP MFA + recovery codes, encrypted `MailOutbox`, signed durable webhook inbox, and 4 forward migrations.
- **Pass 03 & Pass 04 (Merged to `develop` at `e73bc2d` via PR #3):**
  - **Pass 03:** 0 prod dependency vulnerabilities, production HSTS, `__Host-ruvora_session`, `scrypt2`, SSRF-hardened `safeUrl`, IP-bucket rate limiting, fresh MFA on all admin reviews, transactional dual-approval (`consumeApproval`), `pnpm admin:provision`, batched `groupBy` N+1 fixes, campaign `PAUSE`/`RESUME`, local SVG TOTP QR code, FR/EN & mobile polish.
  - **Pass 04 (`202611220008_pass04_universal_platform`):** Bio-code audience verification, Auto-Monetize toggle, 4 Luxury Warm Futurism profile themes, personal promo codes + QR, Reliability Score & Trust Tiers, XP-only progression quests, CSV ledger exports, universal multi-criteria targeting, Live Addressable Audience Estimator, Pro ROI Analytics, Conversion Webhook Hub, Agency `WorkspaceMember`, server Activity Risk Engine, relevance-ranked Opportunities, and persistent Notifications.
- **Pass 05 (Merged to `develop` at `0a38fdf` via PR #4, forward migration `202611220009_pass05_platform_completeness`):**
  - **Technical & Security Hardening:** Next.js 16 strict per-request nonce CSP (`src/proxy.ts`), tuned PostgreSQL pool + jittered exponential retry backoff + worker advisory lock (`src/server/db.ts`, `scripts/process-outboxes.ts`), structured JSON logging with secret redaction (`src/server/logger.ts`), live readiness probe (`GET /api/ready`), cursor pagination & batched streaming CSV (`streamWalletCsv`), 5-module CSS split (`src/app/styles/`), deduplicated `useResource`, real-time SSE notifications (`GET /api/notifications/stream`), WebAuthn Passkeys (`src/server/security/passkeys.ts`), GDPR Article 20 JSON export & Article 17 ledger-preserving PII anonymization (`src/server/gdpr.ts`), and zero-dependency Stripe/Resend production adapters (`src/server/providers/adapters.ts`, `src/server/providers/email.ts`).
  - **End-to-End Wiring & High-Value Capabilities:** Multi-workspace Agency RBAC (`src/server/workspaces.ts` + `WorkspaceSwitcherBar`), per-advertiser dedicated HMAC webhook key resolution with 24h rotation grace window (`integrations.ts`, `webhooks.ts`), deterministic weighted A/B split-testing on `/go/[slug]` attribution (`attribution.ts`, `activities.ts`), 2-phase immutable ledger Creator Payouts (`payouts.ts`), Four-Eyes Activity Appeals + magic-byte Visual Evidence (`disputes.ts`, `evidence.ts`), Opt-In Creator Directory + Direct Invitations + UGC Deliverables (`directory-ugc.ts`), per-creator campaign caps & 1-click duplication, zero-dependency PDF 1.4 Invoices & Statements (`pdf.ts`), and Embeddable Widget (`/embed/[handle]`).
- **Pass 06 (Merged to `develop` at `c1480e3` via PR #5, forward migration `202611220010_pass06_social_promotion`):**
  - 60-Second Express Promoter Wizard (`POST /api/promote/quickstart`), Social Promotion Studio (`/app/promote`) across 10 social networks with EN/FR disclosures & telemetry-only share tracking, multi-format downloadable PNG+QR social cards (`9:16` Story, `1:1` Square, `16:9` Banner), curated public Showcase collections (`CreatorShowcaseItem`) + viral referral CTAs & transparent direct referral funnel (`/app/referrals`), per-channel social analytics (`byChannel` / `bySocialChannel`), advertiser brief disclosure/hooks, and 3 XP-only social quests.
- **Pass 07 (Merged to `develop` at `4c8d49f` via PR #6, forward migration `202611230011_pass07_mobile_explore_conversion`):**
  - **Installable PWA & Mobile Sticky Bottom Tab Bar:** Next.js 16 `src/app/manifest.ts` + Sharp-derived canonical orb icons (`public/assets/pwa/icon-192.png`, `icon-512.png`, `apple-touch-icon.png`), `PwaInstallBanner`, and thumb-friendly 5-tab fixed bottom bar on mobile (`<= 900px`) with `safe-area-inset-bottom` support.
  - **Public Discovery Marketplace (`/explore` & `GET /api/explore`):** Open-access SSR catalog of approved active campaigns and verified opt-in creators with search/objective/network/country filtering, `?campaign=<id>` deep-link pre-selection into `/app/promote`, and a transparent pedagogical RU & XP simulator powered by the active `EconomicRule` weights (zero guaranteed income).
  - **Smart Routing (`/go/[slug]` & `listCampaigns`) + 30-Second Templates & Auto-Matching:** SSRF-hardened OS (`iOS` / `Android`) and `Accept-Language` destination routing preserving `AttributionContext` intact; 5 turnkey bilingual campaign blueprints (`src/lib/campaign-templates.ts`); automatic `CAMPAIGN_MATCH` notifications to matching opt-in creators upon campaign activation.
  - **Creator Media Kit PDF 1.4 & Scheduled/Pinned Bio-Links with Click Telemetry:** Public `GET /api/media-kit/[handle]` printable press kit PDF (`src/server/pdf.ts`); backward-compatible pinned & scheduled (`startsAt` / `endsAt`) personal bio-links with strictly telemetry-only `ProfileLinkClick` recording (`POST /api/profiles/[handle]/link-click`, `GET /api/profiles/link-clicks`, zero Money/RU, covered by GDPR export & anonymization).
  - **Live Workspace Webhook Inspector & Signed HMAC Self-Test:** Workspace-isolated `WebhookEvent.advertiserId` delivery log (`GET /api/advertiser/integrations/events`, last 20 events), real round-trip HMAC-SHA256 self-test against the workspace's AES-256-GCM sealed key (`POST /api/advertiser/integrations/ping`, zero economic effect), and WooCommerce + Generic cURL HMAC snippets.
- **Pass 08 (Merged to `develop` at `41718db` via PR #7, forward migration `202611230012_pass08_viral_retention_conversion`):**
  - **Public Campaign Offer Sheets (`/offers/[id]` & `GET /api/offers/[id]`) + Dynamic Open Graph Cards (`/share-card/campaign/[id]`):** Open-access SSR campaign detail pages with transparent active `EconomicRule` RU/XP schedule, structured Creative Pack, mandatory commercial disclosure, 1-click Brief PDF 1.4 download (`GET /api/campaigns/[id]/brief-pdf`), Markdown brief copy, and dynamic OG/Twitter PNG metadata using canonical `ruvora-orb-card.png` + QR.
  - **Vanity Short Slugs (`/go/<vanity>`) & Mobile Smart Offer Bridge Card (`/go-card/[slug]`):** Owner-customizable kebab-case vanity slugs (`POST /api/share-links/customize`, strict `isVanityShareSlug` validation) and optional campaign `bridgeEnabled` mode routing cleanly after `startAttribution()` sets `HttpOnly` cookies to a mobile 1-tap promo code copy & Smart Routed outbound card (server-resolved destination only, zero open redirect).
  - **Social Content Planner & RFC 5545 `.ics` Calendar Export (`CreatorPostPlan`):** Creator-scoped post scheduler (`GET/POST /api/promote/plans`, update/delete, `GET /api/promote/plans/[id]/ics`) with 3-item partner checklist (`linkReady`, `codeCopied`, `disclosureIncluded`), strictly **0 EUR / 0 RU**, fully covered by GDPR Article 20 export and Article 17 anonymization.
  - **Weekly Streaks, Public Profile Milestone Badges, Milestone PNG Cards & Opt-In XP Community Leaderboard:** Pure XP-only streak & badge engine (`src/lib/retention.ts`, `src/server/retention.ts`), 2 XP-only planning quests (`FIRST_POST_PLAN`, `CONSISTENT_PROMOTER`), `/@handle` badge strip, `/share-card/milestone/[handle]` `9:16`/`1:1` downloads, and privacy-first opt-in XP leaderboard (`User.leaderboardOptIn`, default `false`, zero monetary/RU leak) on `/explore`.
  - **Structured Advertiser Creative Pack & Granular Notification Preferences + Encrypted Weekly Digest:** Extended `creativeBriefSchema` (`dos`, `donts`, `brandTone`, `colorPalette`, `assetUrls`) + pre-filled 30s templates; `User.notificationPrefs` gating in-app alerts (`CAMPAIGN_MATCH`, `PAYOUT_*`, `UGC_*`, `CAMPAIGN_INVITATION`); encrypted `WEEKLY_DIGEST` emails queued into `MailOutbox` (`POST /api/notifications/digest` + advisory-locked `queueDueWeeklyDigests` worker step in `scripts/process-outboxes.ts`, formatted in EN/FR in `ResendEmailProvider`).
- **Pass 09 (Merged to `develop` at `d2c9e9f` via PR #8, forward migration `202611230013_pass09_collections_audience_saved`):**
  - **Shareable Multi-Offer Collections (`/c/[handle]/[slug]` & `GET /api/collections/[handle]/[slug]`) + Dynamic OG Cards (`/share-card/collection/[handle]?collection=[slug]`):** Creator-curated themed packs grouping 1–6 active campaigns with personal promo codes, per-offer notes, server-signed `/go/[slug]` attribution links, native Web Share API fallback, and `1200×630` OG / `9:16` Story PNG downloads (zero advertiser budget minor units exposed).
  - **Double Opt-In Creator Audience Capture / Newsletter (`AudienceSubscriber`):** Optional email opt-in widget rendered on `/@handle` and `/c/[handle]/[slug]`, AES-256-GCM encrypted subscriber emails at rest, encrypted `AUDIENCE_CONFIRM` `MailOutbox` double-opt-in & 1-click unsubscribe tokens (URL fragments), creator confirmed-only dashboard & formula-safe CSV export (`GET /api/promote/audience/export`), strictly **0 EUR / 0 RU**, fully covered by GDPR Art. 17/20.
  - **Deterministic Short-Form Video Script Studio (TikTok 15s / Reels 30s / Shorts 30s) & 3-Slide Carousel PNG Kit:** Pure deterministic EN/FR storyboard generator (`src/lib/video-scripts.ts`) driven by the advertiser's Creative Pack + downloadable 3-slide `4:5` (`1080×1350`) / `9:16` (`1080×1920`) PNG slides (`/share-card/carousel/[handle]?campaign=[id]&slide=1|2|3&format=portrait|story`) with canonical `ruvora-orb-card.png`, promo code & QR.
  - **Saved Campaigns (`SavedCampaign`), Side-by-Side 3-Offer Comparator & Low-Capacity / Resume Alerts:** Open-access 3-offer side-by-side comparator on `/explore`, authenticated bookmarking on `/explore` and `/offers/[id]`, and preference-gated `SAVED_CAMPAIGN_ALERT` alerts when a saved offer drops below 20% funded capacity or resumes from pause.
  - **Channel-Tracked Direct Referrals (`/r/[handle]?channel=...`) & 2 XP-Only Quests:** Normalized social channel tagging on `/r/[handle]` flowing into `getReferralFunnel().byChannel` inside `/app/referrals`, plus 2 XP-only quests (`FIRST_COLLECTION` +50 XP, `AUDIENCE_BUILDER` +75 XP).
- **Pass 10 (Studio UX/Perf + Advertiser & Agency Pro, branch `feature/pass-10-studio-ux-advertiser-pro`, forward migration `202611280014_pass10_studio_ugc_topup_promorules`):**
  - **4-Tab Lazy `/app/promote` Studio & `⌘K` Command Palette:** Refactored `/app/promote` into 4 URL-synced tabs (`?tab=studio|packs|audience|stats`) with lazy panel mounting (eliminating inactive PNG loads on initial paint) + Tracked Promotion Links overview; added global keyboard/mobile Command Palette (`⌘K` / `Ctrl+K`, `src/components/pass10-command-palette.tsx`) in `AppShell` for instant navigation across workspace routes, Studio tabs, and active campaigns.
  - **Share Card HTTP `ETag` (`304 Not Modified`) & CSS Modular Split:** Deterministic SHA-256 weak `ETag` short-circuiting Satori/Resvg rendering on `If-None-Match` hits (`src/server/share-card.tsx`), and split Pass 08–10 styles into `src/app/styles/06-viral-studio-pro.css`.
  - **1-Click Active Campaign Escrow Top-Up & Automated `50% / 80% / 95%` Budget Alerts:** Transactional append-only `CAMPAIGN_TOP_UP` ledger transfer (`POST /api/campaigns/[id]/top-up`, `BILLING` RBAC, idempotent, additive `budgetMinor`, strictly **0 RU minted**) plus automated `BUDGET_THRESHOLD` alerts sent once per crossed threshold to the advertiser + workspace `CAMPAIGN_MANAGER`/`BILLING` members (re-armed automatically if topped up).
  - **Client-Ready Executive Campaign Report PDF 1.4 (`GET /api/campaigns/[id]/report-pdf`):** Workspace-scoped zero-dependency printable PDF 1.4 aggregating exact EUR spend/escrow, CPA/eCPC, top creators, A/B variants, social channels, and promo code redemptions.
  - **Structured UGC Discussion Threads (`UgcMessage`), Advanced Promo Code Rules (`maxUses` / `expiresAt`) & Agency Workspace Audit Log (`GET /api/advertiser/team/audit`):** Creator ↔ Advertiser/Agency messaging on every `UgcDeliverable` (`UGC_MESSAGE` notifications gated by `ugcUpdates`, strictly **0 EUR / 0 RU**, GDPR Art. 17/20 covered), server-enforced promo code caps & expiration dates (`PROMO_CODE_LIMIT_REACHED`, `PROMO_CODE_EXPIRED`), and filterable workspace-isolated Agency Audit Log panel.
- **Pass 11 (`feature/pass-11-growth-intelligence-ops-pro` — Social Growth, Creator Intelligence, Grouped UX & Ops Hardening, Migration #15):**
  - **Option 1 — Social Promotion & Organic Acquisition:**
    - **Audience Drops / Confirmed-Subscriber Broadcasts (`AudienceBroadcast`):** Dry-run preview (`dryRun: true`) + live enqueue into encrypted `MailOutbox` (`AUDIENCE_BROADCAST` EN/FR template) strictly for `CONFIRMED` double opt-in subscribers, with HMAC-signed 1-click unsubscribe links (`/api/public/audience/unsubscribe?token=...`), 24h anti-spam cooldown per creator, mandatory partner disclosure, strictly **0 EUR / 0 RU**, and GDPR Art. 17/20 coverage.
    - **Organic SEO & Rich Snippets:** Dynamic `src/app/robots.ts`, `src/app/sitemap.ts` (public profiles, active offers, collections, events), and Schema.org JSON-LD (`ProfilePage`, `Offer`, `CollectionPage`, `Event`) on `/[handle]`, `/offers/[id]`, `/c/[handle]/[slug]`, and `/events/[slug]`.
    - **Embeddable Pack & Offer Widgets:** Public responsive `/embed/c/[handle]/[slug]` and `/embed/offer/[handle]/[campaignId]` routes isolated under `/embed/*` CSP `frame-ancestors *` (without `X-Frame-Options: DENY`), plus 1-click copyable `<iframe>` snippets in Studio & Packs.
    - **Sponsored Event Social Promotion Kit:** Dedicated Event Kit inside `/app/promote?tab=studio` with live event selector, EN/FR post scripts, signed event attribution links, and QR-enabled `/share-card/event/[slug]?creator=<handle>&format=story|square|banner` (ETag `v: 11`, conditional `304 Not Modified`).
  - **Option 2 — Conversion Intelligence & Creator Productivity:**
    - **Post-Tag (`subId`) Tracked Attribution Links & Performance:** Forward migration #15 adds `ShareLink.subId` (SQL CHECK constraint `^[a-z0-9][a-z0-9_-]{1,39}$`), `POST /api/shares` `subId` creation, `getSubIdAnalytics` post-by-post click/validation/conversion/RU breakdown, and interactive Post-Tag Builder in `/app/promote?tab=stats`.
    - **Smart Match Affinity Score (`0–100%`) + Transparent Reasons:** Deterministic `evaluateCampaignMatch` in `src/server/campaign-eligibility.ts` exposing up to 4 localized reasons (`VERIFIED_AUDIENCE`, `MATCHING_PLATFORM`, `HEALTHY_BUDGET`, `STRONG_CHANNEL_HISTORY`, etc.) on `OpportunitiesScreen` and `PromoteStudioTab`.
    - **1-Click Full Creator Media Kit `.zip` (`GET /api/promote/media-kit-zip`):** Zero-dependency PKZIP STORE builder (`src/lib/zip.ts` with IEEE 802.3 CRC-32) bundling Story `9:16` PNG + 3 Carousel `4:5` PNGs + EN/FR Scripts `.txt` + Campaign Brief `.pdf` (strictly 0 EUR / 0 RU, `outputFileTracingIncludes` wired for standalone Docker builds).
  - **Option 3 — Grouped Navigation, Bundle Code-Splitting & Admin Ops Center:**
    - **4-Group Structured Sidebar + Live Counter Badges:** `AppShell` organizes routes into `Core`, `Promote & Earn`, `Advertiser & Agency`, and `Account & Security` with live `navBadges` from `getDashboard` (`pendingInvitations`, `pendingDeliverables`, `pendingAdminReviews`) and full Luxury Warm Futurism active/hover styling.
    - **Modular Split & `next/dynamic` Code-Splitting:** Split the 1,539-line `src/components/pass06-promote.tsx` monolith into lazy-loaded `src/components/promote/{types.ts,PromoteStudioTab.tsx,PromotePacksTab.tsx,PromoteAudienceTab.tsx,PromoteStatsTab.tsx}` plus `next/dynamic` workspace screen splitting in `src/components/dashboard.tsx`.
    - **Admin Operational Health Center (`AdminOpsHealthPanel`):** `src/server/ops-health.ts` + `GET /api/admin/ops-health` + `POST /api/admin/mail-outbox/[id]/retry` (gated by `requireFreshMfa`), live PostgreSQL zero-sum ledger check (`SUM(amountMinor) == 0`), `MailOutbox` & `WebhookEvent` queue monitors (`PENDING`/`RETRY`/`DEAD_LETTER`), and approvals expiring `< 24h` (never exposing ciphertexts or secrets).
  - **Option 4 — Pre-Production Hardening:**
    - **Pre-Flight CLI (`pnpm ops:preflight`):** Validates production env invariants (`SECURITY_ENCRYPTION_KEY`, `APP_URL`, `DATABASE_URL`, provider keys, demo flags off), live PostgreSQL migration count, and zero-sum ledger integrity (`src/lib/preflight.ts`, `scripts/ops-preflight.ts`).
    - **Provider Contract Tests (`tests/unit/provider-contracts.test.ts`):** Deterministic unit/contract verification for Stripe Checkout/HMAC signatures, Resend EN/FR email templates (including `AUDIENCE_BROADCAST` + unsubscribe links), and pre-flight validation gates.
    - **Multi-Stage Docker Build & Container Smoke Verification:** Verified `docker build --target migration` and `docker build --target runner` (`node:24-bookworm-slim`) + live container boot (`/api/health` 200 OK, `/robots.txt` 200 OK).

---

## 6. Operational Commands & Latest Verified Results

### Local development startup

```sh
pnpm dev:configure        # Generates private local .env secrets without printing them
pnpm db:local             # Starts loopback PostgreSQL 18.4 on 127.0.0.1:54329
pnpm db:generate
pnpm db:migrate
pnpm db:seed              # Seeds demo accounts (admin@ruvora.test, demo-admin-reviewer@ruvora.test, mira@ruvora.test, studio@ruvora.test, etc.)
pnpm dev                  # Starts Next.js dev server on http://localhost:3000
pnpm worker:once          # Processes mail/webhook outboxes & due weekly digests under advisory lock, expires approvals, prunes rate limits
pnpm ops:preflight        # Runs pre-flight env/DB/zero-sum ledger verification (add --strict in production)
```

### Production admin provisioning (never run with demo flags)

```sh
ALLOW_ADMIN_BOOTSTRAP=true BOOTSTRAP_ADMIN_EMAIL=... BOOTSTRAP_ADMIN_PASSWORD=... pnpm admin:bootstrap
ALLOW_ADMIN_PROVISION=true PROVISION_ADMIN_EMAIL=... PROVISION_ADMIN_PASSWORD=... pnpm admin:provision
```

### Verified checks on `feature/pass-11-growth-intelligence-ops-pro` (2026-11-29)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 15`, `upgradeMigrations: 15`, `exactEconomicHistoryPreserved: true`, digest `4b7fa3d7583e686e7e4edb4e545dd5bd571594fece0d0bd498a2a2385477acd5`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **22/22 files, 340/340 tests PASS**
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **14/14 files, 109/109 tests PASS**
- `pnpm ops:preflight` — **PASS** (`database_connectivity`: 15 applied migrations, `ledger_zero_sum`: `netSum=0`, `unbalanced=0`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` (Next.js 16.4.6 Turbopack standalone + `/robots.txt`, `/sitemap.xml`, `/api/promote/media-kit-zip`, `/embed/c/*`, `/embed/offer/*`) — **PASS**
- Multi-stage Docker build & container smoke (`docker build --target migration` + `docker build --target runner` + live container boot `/api/health` 200 OK & `/robots.txt` 200 OK) — **PASS**
- `pnpm worker:once` (advisory-locked outbox + weekly digest processing) — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass11-growth-intelligence-ops.spec.ts`) — **26/26 tests PASS** (0 retries, 0 browser console errors, strict `0px` horizontal overflow across `360px–1920px` including French `/app/promote?tab=stats` at `390×844`)
- Live French browser verification & visual QA (9 screenshots inspected via `view_file`) — 4-group sidebar with live counter badges, Smart Match `0–100%` reasons, 1-click Media Kit `.zip` + Event Social Promotion Kit (with QR `9:16` Story card), Audience Drop dry-run preview, Post-Tag (`subId`) builder & performance table, Embed Offer Widget (`frame-ancestors *`), Admin Ops Health Center (live zero-sum ledger balance + `MailOutbox` & `WebhookEvent` queues), and `390×844` mobile layout (`0px` overflow).

---

## 6j. Pass 12 — Visibility, Deals Directory, Actionable Cockpit, Advertiser 4-Tab Split, Brand Inquiries, Monthly Goals & Drops V2 (2026-12-03)

Delivered all 14 Pass 12 upgrades across Packs A–D without mutating finalized economic history or relaxing server-side authorization/zero-sum guarantees:

- **Schema & Migration #16 (`202612030016_pass12_visibility_cockpit_inquiries_goals`):**
  - Added `User.avatarStorageKey` (CHECK `^[a-zA-Z0-9-]+\.webp$`) and `User.brandInquiriesEnabled` (`DEFAULT true`) directly on `User`.
  - Added `BrandInquiry` table (`NEW | REPLIED | ARCHIVED`, AES-256-GCM encrypted `contactEmailCiphertext`, `budgetRange` CHECK constraint, `BRAND_INQUIRY` notification type, 0 EUR / 0 RU).
  - Added `CreatorGoal` table (`@@unique([userId, periodMonth])`, clicks/posts/subscribers targets + XP-only milestone via canonical idempotent `QuestClaim` `MONTHLY_GOAL_YYYY-MM` = `+60 XP`, 0 EUR / 0 RU).
  - Extended `AudienceBroadcast` (`status`: `SCHEDULED | SENT | CANCELLED`, `sourceFilter`: `ALL | PROFILE | COLLECTION`, `scheduledFor`, `sentAt` processed via `processScheduledBroadcasts()` inside `scripts/process-outboxes.ts`); reused `CreatorCollection.viewsCount` and `ShareLink.active` (`false` on archive).
  - Updated `src/server/gdpr.ts` (Art. 17 erasure deletes `BrandInquiry`, `CreatorGoal`, and avatar file on disk; Art. 20 export includes creator goals and received brand inquiries).
- **Pack A — Public Showcase & Visibility:**
  - Live SSR landing showcase on `/` (`GET /api/landing/showcase`) with real public counts, dual Creator/Advertiser entry paths, and clickable creators/offers/events.
  - Custom Profile Avatar uploader (`POST/DELETE /api/profile/avatar`, `POST /api/profile/avatar/delete`, `GET /api/avatars/[handle]`, Sharp 256×256 WebP optimization, magic-byte validation, embedded into dynamic Satori `/share-card/profile/[handle]` PNGs).
  - Public `/@handle` filter tabs (`All | Offers & Codes | Packs | Links`) + 1-tap Share & QR modal (`ShareQrModal`) on `/@handle`, `/c/[handle]/[slug]`, and `/offers/[id]`.
  - Public `/deals` Promo Codes directory (`GET /api/deals`) with JSON-LD `ItemList`, search/category/channel filters, 1-click copy + toast, and `robots.ts` / `sitemap.ts` integration.
  - Live Open Graph Social Preview card (`X / WhatsApp / LinkedIn / Instagram Story`) inside `/app/promote?tab=studio` & `/app/settings`.
- **Pack B — UI Cockpit & Advertiser Refactor:**
  - Refactored `/app/advertiser` into 4 URL-synced lazy (`next/dynamic`) tabs (`campaigns`, `creators`, `analytics`, `ops`) with reduced-motion-safe `<SkeletonPanel />` fallbacks.
  - Added Actionable Overview Cockpit (`OverviewCockpit` on `/app`): 5-step Creator activation checklist, 14-day zero-dependency SVG sparklines (`Clicks`, `Sessions`, `Validated`), priority action queue (unread brand inquiries, pending invitations, ready XP quests), and Monthly Goals progress bar.
  - Added global accessible `ToastProvider` (`aria-live="polite"`, `role="region"`) and reduced-motion-safe `Skeleton` helpers (`src/components/toast.tsx`, `src/app/styles/07-pass12-cockpit-visibility.css`).
- **Pack C — Creator Monetization & Productivity:**
  - Inbound Brand Partnership Inquiries (`POST /api/profiles/[handle]/inquiries`, `GET /api/creator/inquiries`, `POST /api/creator/inquiries/[id]/status`, opt-in toggle in Settings, creator inbox on `/app/creator`).
  - 3 Editorial Script Angles (`STORYTELLING | PROOF | QUICK_DEAL`) in `PromoteStudioTab`.
  - Post-Tag (`subId`) V2: Batch generator (`POST /api/shares/batch`, up to 10 tags/call), filter & sort toolbar, formula-safe CSV export (`GET /api/promote/subid-export`), and 1-click ShareLink Archive (`POST /api/shares/[id]/archive`).
  - Monthly Creator Goals (`GET/POST /api/creator/goals`, idempotent XP-only claim `POST /api/creator/goals/claim` -> `+60 XP`, 0 EUR / 0 RU).
- **Pack D — Audience Drops V2, Embeds V2 & `⌘K` v2:**
  - Audience Drops V2: `sourceFilter`, `sendTestToSelf` without touching 24h cooldown, scheduled dispatch (`scheduledFor`) + `POST /api/promote/audience/broadcasts/[id]/cancel` + advisory-locked worker dispatch.
  - Embed Widgets V2: `?theme=obsidian|champagne|compact` + live `<iframe>` preview on Packs & Offers, plus pack `viewsCount` / `attributedClicks` stats.
  - Command Palette `⌘K` v2: Packs, 1-click Promo Code copy, `subId` tags, `/deals`, and Quick Actions (FR/EN toggle, subId builder, Media Kit PDF).
- **Dependency Security:** Added `cross-spawn: ">=7.1.0"` override in `pnpm-workspace.yaml` (patching GHSA-ghv9-86vm-4v8m) and promoted `sharp` to runtime `dependencies` in `package.json`.

### Verified checks on `feature/pass-12-visibility-cockpit-pro` (2026-12-03)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 16`, `upgradeMigrations: 16`, `exactEconomicHistoryPreserved: true`, digest `4c3f09042103d6f0e29163be1e212c5c9ced2a309c5c441f07f1eb940463210d`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **23/23 files, 347/347 tests PASS** (including `tests/unit/pass12.test.ts` 7/7)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **15/15 files, 115/115 tests PASS** (including `tests/integration/pass12-visibility-cockpit-pro.test.ts` 6/6)
- `pnpm worker:once` — **PASS** (advisory-locked scheduled broadcast + mail outbox + rate-limit pruning)
- `pnpm ops:preflight` — **PASS** (`16 migrations applied`, `Ledger balanced (netSum=0, transactions=187, unbalanced=0)`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass12-visibility-cockpit-pro.spec.ts`) — **27/27 tests PASS** (0 retries, strict `0px` horizontal overflow on desktop & `390×844` mobile)
- Live French browser verification & visual QA (15 screenshots inspected via `view_file`, 3 subtle layout polishes caught & re-verified: localized landing offer objective pill, single-line promo code card on `/deals`, unclipped full-width narrow-column brand inquiry form on `/@handle`, and clean offscreen skip-link).

---

### 6k. Pass 13 — Live Editor, Agency Shortlists, Admin 5-Tab Split, Wallet/Notifications V2 & Live Events (`feature/pass-13-live-editor-shortlists-admin-tabs`, 2026-12-04)

Delivered all 13 Pass 13 upgrades across Packs A–D without mutating finalized economic history or relaxing server-side authorization/zero-sum guarantees:

- **Schema & Migration #17 (`202612040017_pass13_ratecard_spotlight_shortlists_templates`):**
  - Added nullable declarative `User.spotlightBanner` (`Json?`) and `User.serviceOffers` (`Json?`, max 6 items, strictly 0 EUR / 0 RU) directly on `User`.
  - Added `CreatorShortlist`, `CreatorShortlistItem` (`@@unique([shortlistId, creatorId])`), and `AdvertiserCampaignTemplate` (60 Prisma models, 8 enums total), all workspace-scoped with cascade FKs and positive-amount CHECK constraints.
  - Updated `src/server/gdpr.ts` (Art. 20 export & Art. 17 anonymization scrub `spotlightBanner`, `serviceOffers`, `CreatorShortlist`, `CreatorShortlistItem`, and `AdvertiserCampaignTemplate`).
- **Pack A — Creator Live Split Editor, Spotlight Banner, Indicative Rate Card & Brand Inquiry Inbox V2:**
  - Sticky side-by-side Live Ruvora Link Mobile/Desktop preview (`LiveProfilePreview`) beside `ProfileForm` on `/app/settings`.
  - Temporary Pinned Spotlight Banner (`PublicSpotlightBanner`, optional CTA & auto-expiry) on `/@handle`.
  - Indicative Creator Rate Card (`PublicRateCardSection`, up to 6 declarative formats, 0 EUR / 0 RU) on `/@handle` and inside `/api/media-kit/[handle]` PDF, with 1-click "Request this format" pre-filling `PublicBrandInquiryBox`.
  - Brand Inquiry Inbox V2 (`BrandInquiriesInboxPanel`): status filter tabs (`ALL | NEW | REPLIED | ARCHIVED`), inline editable private `creatorNote`, 3 EN/FR quick reply templates (`ACCEPT_MEDIA_KIT`, `ASK_BRIEF`, `POLITE_DECLINE`) with copy + `mailto:`, and formula-safe CSV export (`GET /api/creator/inquiries/export`).
- **Pack B — Advertiser & Agency Shortlists, Budget Pacing & Personal Templates:**
  - Workspace-scoped Creator Shortlists (`GET/POST /api/advertiser/shortlists`, items add/remove, sequential idempotent 1-click bulk campaign invite `POST /api/advertiser/shortlists/[id]/invite`) integrated with `+ Shortlist` buttons on Creator Directory cards.
  - Campaign Budget Pacing & Burn Forecast (`computeBudgetPacing` exact `BigInt` math in `getAdvertiserAnalytics` + `BudgetPacingPanel` in Advertiser Analytics tab with 1-click jump to Campaigns/Top-Up).
  - Personal Reusable Campaign Templates (`GET/POST /api/advertiser/templates`, snapshot from existing campaign via `fromCampaignId`, 1-click load into `CampaignForm`, delete).
- **Pack C — Major UI Refactors (Admin 5 Tabs, Wallet/Activity V2 & Notifications V2):**
  - Refactored `/admin` into 5 URL-synced (`?tab=moderation|economy|events|ops|audit`) lazy `next/dynamic` tabs (`src/components/admin/*`) with `<Skeleton />` fallbacks and live audit log search.
  - Wallet & Activity V2 (`/app/wallet` & `/app/activity`): zero-dependency SVG breakdown charts keeping EUR Ledger entries strictly separate from non-monetary Reward Units (`WalletBreakdownCharts`), 4-step `PayoutProgressStepper` on payout rows, and instant search/status filter toolbars on Ledger, RU, and Activity tables.
  - Notifications Center V2 (`NotificationsBell`): category filter tabs (`All | Unread | Partnerships | Economy`), single-item mark-read (`POST /api/notifications/read` `{ ids: [id] }`), and direct deep-link navigation (`notificationTargetHref`).
- **Pack D — Live Events V2, Keyboard Shortcuts & Anti-Drift Documentation:**
  - Live Events V2: reduced-motion-safe `EventCountdownBar`, RFC 5545 public `.ics` export (`GET /api/events/[slug]/ics`), Gold/Silver/Bronze `EventTop3Podium` on `/events/[slug]`, and deterministic `EventPrizeSimulatorCard` (backed by `allocateLargestRemainder`) inside `/app/event-studio`.
  - Global `KeyboardShortcutsController` wired in `AppShell`: `?` Help Modal + `g o/p/w/c/a/s/e` chord navigation (strictly inert inside inputs/textareas/selects/contentEditable).
  - Anti-Drift Documentation Alignment: updated `README.md`, root `ARCHITECTURE.md`, `ROADMAP.md`, `PROJECT_MEMORY.md`, and `.memory/*` to actual Pass 13 state.

### Verified checks on `feature/pass-13-live-editor-shortlists-admin-tabs` (2026-12-04)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 17`, `upgradeMigrations: 17`, `exactEconomicHistoryPreserved: true`, digest `38e58db0c98a3e0b205c35bc4896f902b5e51e7bb4485543c535bf568a2dceb4`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **24/24 files, 356/356 tests PASS** (including `tests/unit/pass13.test.ts` 9/9)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **16/16 files, 120/120 tests PASS** (including `tests/integration/pass13-live-editor-shortlists-admin.test.ts` 5/5)
- `pnpm worker:once` — **PASS**
- `pnpm ops:preflight` — **PASS** (`17 migrations applied`, `Ledger balanced (netSum=0, transactions=201, unbalanced=0)`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass13-live-editor-shortlists-admin.spec.ts`) — **28/28 tests PASS** (0 retries, 0 console errors, strict `0px` horizontal overflow on desktop & `390×844` mobile)
- Live French visual QA: 15 screenshots captured and visually inspected via `view_file`; 4 subtle visual polishes caught, fixed, and re-verified (`PublicSpotlightBanner` repositioned cleanly below hero avatar, `.live-preview-notch` pill bar, dark glass input/select chrome on inquiry/shortlist/template rows, and vertical `.pacing-metrics` label/value stacking).

### 6l. Pass 14 — Creators Directory, Interactive Web Media Kit, Agency Client Share Reports, Reach Estimator, Studio/Settings/Opportunities UI Refactors, CRM V3, Security Center V2, Events V3 & Shortlists/Templates Pro (2026-12-05)

- **Schema & Migration #18 (`202612050018_pass14_reports_crm_pro`):**
  - Expanded `BrandInquiry` with `agreedEstimateLabel`, `followUpAt`, and `linkedPostPlanId`, replacing `brand_inquiry_status_valid` CHECK constraint for all 6 CRM stages (`NEW | REPLIED | NEGOTIATING | ACCEPTED | COMPLETED | ARCHIVED`).
  - Added `CampaignShareReport` model (61 Prisma models, 8 enums total) storing only SHA-256 `tokenHash`, `tokenPrefix`, `label`, `includeBudget`, `expiresAt`, `revokedAt`, and non-negative `viewCount` CHECK with cascade FKs to `Campaign` and `User`.
  - Updated `src/server/gdpr.ts` (Art. 20 export & Art. 17 anonymization include/delete `CampaignShareReport` and `BrandInquiry` CRM fields).
- **Pack A — Major UI/UX Refactors (Zero Regression):**
  - Refactored `/app/creator` into 4 URL-synced (`?tab=inquiries|audience|monetization|analytics`) lazy `next/dynamic` tabs (`src/components/creator/*`) while keeping attributed campaign summary cards accessible on the default view.
  - Added segmented focus pills (`All | Identity & Theme | Socials & Links | Spotlight & Rate Card | Visibility & Billing`) to `ProfileForm` beside sticky `LiveProfilePreview` (CSS-toggled so `FormData` submits all fields intact) plus Up/Down reordering on Custom Links and Rate Card formats.
  - Refactored `/app/opportunities` into 3 URL-synced tabs (`?tab=offers|invitations|ugc`) with badge counts, live search, filters (objective, delivery mode, category, saved-only), sort (`Smart Match | Unit payout | Recent`), and visual remaining-budget bars.
  - Added topbar breadcrumbs and a persisted Comfort/Compact table density toggle (`useSyncExternalStore` + `localStorage` `ruvora_density`, `data-density="comfort|compact"`) in `AppShell`.
- **Pack B — Four High-Value Non-Redundant Features (Strictly 0 EUR / 0 RU):**
  - Public SEO Creators Directory `/creators` (`GET /api/creators`, Schema.org `ItemList` JSON-LD, `robots.txt` + `sitemap.xml`, filters for search/niche/country/platform/verified/open-to-brands/has-rate-card/sort; upgraded `PublicNav` `Créateurs` link to `/creators` + Footer & `⌘K`).
  - Public Interactive Web Media Kit `/media-kit/[handle]` (printable `@media print`, responsive, verified stats, Spotlight, Rate Card with 1-click Inquiry prefill, pinned packs/showcase, SVG QR code, official PDF download, copy link; linked from `/@handle`, `/creators`, `/app/creator`, `⌘K`, `sitemap.xml`).
  - Revocable Agency Client Campaign Share Reports `/reports/[token]` (`src/server/campaign-reports.ts`, `GET/POST /api/advertiser/reports`, `POST /api/advertiser/reports/[id]/revoke`, `GET /api/public/reports/[token]`, zero PII / zero internal ledger IDs, `noindex, nofollow`, disallowed in `robots.txt`).
  - Interactive Live Reach & Budget Estimator (`GET /api/public/reach-estimator`, exact `BigInt` action capacity against live opt-in creator supply) mounted on `/explore` and `/app/advertiser?tab=campaigns`.
- **Pack C — Upgrades to Existing Platform Modules:**
  - Creator Partnerships CRM V3: 6 pipeline stages, `agreedEstimateLabel`, `followUpAt` due badge, 1-click idempotent `POST /api/creator/inquiries/[id]/schedule-post` into `CreatorPostPlan`, updated formula-safe CSV export.
  - Security Center V2 (`/app/security`): 0–100 `SecurityPostureCard` checklist, scoped Personal Security Activity Log (`GET /api/security/activity`), and 1-click `POST /api/security/sessions/revoke-others`.
  - Live Events V3 (`/events`, `/app/events`, `/events/[slug]`): lifecycle filter tabs (`ALL | ACTIVE | UPCOMING | ENDED`) + search, and personal visual `EventMilestoneProgressCard` (strictly Event Points).
  - Shortlists & Templates Pro: inline shortlist editing (`POST /api/advertiser/shortlists/[id]/update`), formula-safe CSV export (`GET /api/advertiser/shortlists/[id]/export`), and 1-click personal template duplication (`POST /api/advertiser/templates/[id]/duplicate`).
  - Public UX hygiene fix: SSR `getCurrentUser()` guard on `/explore` and `/offers/[id]` prevents anonymous visitors from triggering spurious 401 console errors on `/api/saved-campaigns` while keeping the endpoint fail-closed.

### Verified checks on `feature/pass-14-creators-mediakit-reports-crm` (2026-12-05)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 18`, `upgradeMigrations: 18`, `exactEconomicHistoryPreserved: true`, digest `525afbc795dab13cbf1db03f87ea8010d455a98e1cdd9e6c14938455d8c56a6b`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **25/25 files, 364/364 tests PASS** (including `tests/unit/pass14.test.ts` 8/8)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **17/17 files, 126/126 tests PASS** (including `tests/integration/pass14-creators-mediakit-reports-crm.test.ts` 6/6)
- `pnpm worker:once` — **PASS**
- `pnpm ops:preflight` — **PASS** (`18 migrations applied`, `Ledger balanced (netSum=0, transactions=215, unbalanced=0)`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass14-creators-mediakit-reports-crm.spec.ts`) — **13/13 specs, 29/29 tests PASS** (0 retries, 0 console errors, strict `0px` horizontal overflow on desktop & `390×844` mobile)
- Live French visual QA: 17 screenshots captured and visually inspected via `view_file`; 5 visual polishes caught, fixed, and re-verified (`0px` mobile overflow fix on `/media-kit/mira`, inline `.pill-btn` icon alignment, flush-left Media Kit hero bio & stacked desktop header rows, `.events-search-box` glass pill border, scrollable `.security-sessions-scroll` cap, and fallback Event Points visual milestones on joined events).

### 6m. Pass 15 — Public Economy Trust Center, Packs Directory, Multi-Creator Comparator, CRM Proposal PDF, Event Studio 3-Tab, Referrals/Activity V3, Onboarding V2, Advertiser Cohorts, Saved Filters & Admin Queue/Audit V3 (2026-12-07)

- **Schema & Migration #19 (`202612070019_pass15_saved_opportunity_filters`):**
  - Added `SavedOpportunityFilter` model (62 Prisma models, 8 enums total; max 5 per user enforced server-side) with `name`, `query`, `objective`, `deliveryMode`, `category`, `notifyInApp`, cascade FK to `User`, CHECK constraints (`name` length 1–60, valid `objective`, valid `deliveryMode`), and indexes.
  - Updated `src/server/gdpr.ts` (Art. 20 export & Art. 17 anonymization include/delete `SavedOpportunityFilter`).
- **Pack A — Public & Business Features (Strictly 0 EUR / 0 RU):**
  - Public SEO Trust Center `/economy` (`src/app/economy/page.tsx`, `GET /api/public/trust-metrics`, Schema.org `FAQPage` JSON-LD, live zero-sum ledger badge & 6 zero-PII counters, 4 separate value-system cards, interactive pedagogical Margin Governor & `allocateLargestRemainder` sandbox, transparent FAQ; upgraded `PublicNav` `/#economy` -> `/economy`).
  - Public SEO Multi-Offer Creator Packs Directory `/packs` (`src/app/packs/page.tsx`, `GET /api/public/packs`, Schema.org `CollectionPage` JSON-LD, filters for search/category/creator/verified/sort; added to `PublicNav`, `Footer`, `robots.ts`, `sitemap.ts`, `⌘K` `pack` section).
  - Multi-Creator Side-by-Side Comparator (up to 3 creators, `CreatorCompareBarAndModal`) mounted on both public `/creators` and agency `/app/advertiser?tab=creators` (`+ Shortlist` action).
  - Creator CRM V3 Indicative Commercial Proposal PDF (`%PDF-1.4`): `generateInquiryProposalPdf` in `src/server/pdf.ts`, dedicated binary endpoint `GET /api/creator/inquiries/[id]/proposal-pdf`, strict owner-only 404 isolation, clear non-binding `0 EUR / 0 RU` disclaimer.
- **Pack B — UI/UX Refactors & Transverse Comfort:**
  - Refactored `/app/event-studio` into 3 URL-synced tabs (`?tab=events|create|simulator`) + standalone Prize Simulator (`EventStandalonePrizeSimulator`) + formula-safe Event Leaderboard CSV export (`GET /api/events/[slug]/leaderboard/export`, RBAC owner/sponsor/host/ADMIN), preserving `DevelopmentDeposit` and `p2CreateEvent` CTA backward compatibility.
  - Upgraded `/app/referrals` & `/app/activity` V3: visual conversion funnel (`ReferralsFunnelVisual`), period selectors (`7d|30d|90d|all`), status overview strip (`ActivityOverviewControls`), and formula-safe CSV exports (`GET /api/referrals/export`, `GET /api/activity/export`).
  - Onboarding V2: live debounced `@handle` availability check (`GET /api/public/handle-available`, rate-limited, reserved slugs protected) + public link preview chip in `ProfileForm`, and role-aware collapsible `OnboardingChecklistCard` on Cockpit `/app`.
  - Transverse comfort: live SSE topbar indicator dot (`sse-topbar-dot` green/amber on `NotificationsBell`), clean `@media print` workspace styling + Print/PDF buttons on `/app/wallet` and `/app/advertiser?tab=analytics`, and enriched `⌘K`.
- **Pack C — Upgrades to Existing Platform Modules:**
  - Advertiser Analytics V3 — Weekly Performance Cohorts & Creator Quality (`GET /api/advertiser/analytics/cohorts`, `AdvertiserCohortsPanel` SVG bar chart + weekly `BigInt` effective unit cost table + top contributing creators cards).
  - Saved Opportunity Filters & In-App Alerts (`GET/POST /api/opportunities/filters`, `POST /api/opportunities/filters/[id]/delete`, `SavedOpportunityFiltersBar` in `campaigns.tsx`, automatic non-monetary `CAMPAIGN_MATCH` notifications on `reviewCampaign` `APPROVE`).
  - Public Profile `/@handle` V3: `PublicNativeShareButton` (Web Share API + clipboard fallback) + direct `/packs?creator=<handle>` gateway.
  - Admin V3: Audit tab date range (`from`/`to`) + action filter + formula-safe CSV export (`GET /api/admin/audit/export`, strict `ADMIN` RBAC) and Ops tab queue observability (`oldestPendingAt` queue age + breakdown for `MailOutbox` & `WebhookEvent` in `ops-health.ts` + `AdminOpsQueueObservability`).
  - Quality & hygiene fixes: nullable `path: string | null` support in `useResource` gating `/payments/account` in `EventStudio` to `ADVERTISER` (eliminating 403 console noise for non-advertiser roles), and deduplicating `nav-event-studio` key + moving `/packs` into `pack` section in `⌘K`.

### Verified checks on `feature/pass-15-economy-packs-cohorts-filters` (2026-12-07)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 19`, `upgradeMigrations: 19`, `exactEconomicHistoryPreserved: true`, digest `eb1201209684235b1976cbe098e7223c5597bda0ddbca3004c6b7390c76f2ef6`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **26/26 files, 372/372 tests PASS** (including `tests/unit/pass15.test.ts` 8/8)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **18/18 files, 132/132 tests PASS** (including `tests/integration/pass15-economy-packs-cohorts-filters.test.ts` 6/6)
- `pnpm worker:once` — **PASS**
- `pnpm ops:preflight` — **PASS** (`19 migrations applied`, `Ledger balanced (netSum=0, unbalanced=0)`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass15-economy-packs-cohorts-filters.spec.ts`) — **14/14 specs, 30/30 tests PASS** (0 retries, 0 console errors, strict `0px` horizontal overflow on desktop & `390×844` mobile)
- Live French visual QA: 19 screenshots captured and visually inspected via `view_file`; 4 visual polishes caught, fixed, and re-verified (`.profile-mediakit-bar` flex wrapping on `/@mira`, inline Lucide icon alignment on Pass 15 headings/metrics, `· @handle` separator in top-creator cohort cards, and responsive mobile `/economy` panel heading scale).

### 6n. Pass 16 — Clarity & Decluttered UI, Unified Editorial Calendar, Legal Disclosure Assistant, Link Health Score, What-If Scenarios, Zero-PII vCard & Technical Debt (2026-12-09)

- **Zero New Schema Migrations:** Reused existing 62 Prisma models and 19 committed forward-only migrations (`202609130001..202612070019`), introducing zero monetary/RU side effects (`0 EUR / 0 RU`) and zero private email PII exposure.
- **5 UI Clarity & Decluttering Refactors:**
  - Collapsible desktop sidebar rail (`76px`) in `AppShell` (`src/components/dashboard.tsx`) persisted to `localStorage` via `useSyncExternalStore` without layout flicker.
  - Streamlined public navigation bar (`PublicNav` in `src/components/ui.tsx`) grouping `/explore`, `/deals`, `/creators`, and `/packs` into an accessible keyboard/click `Discover ▾` dropdown on desktop while keeping flat navigation links inside the mobile drawer.
  - Focused 3-tab URL-synced layouts on `/app` (`OverviewScreen`: `?tab=today|growth|activity`, deduplicating the onboarding checklist) and `/app/wallet` (`WalletScreen`: `?tab=overview|ledger|payouts`).
  - 3-step progressive `CampaignForm` stepper (`1. Basics & Budget`, `2. Targeting & Reach`, `3. Brief, A/B & Routing` + `Show all fields` toggle) in `src/components/campaigns.tsx` preserving DOM availability for all fields.
  - Studio focus sub-pills (`All / Links & QR / Scripts & Visuals / Share`) in `PromoteStudioTab` and compact collapsible CRM V3 inquiry cards (`Expand all / Compact list`, 1st card auto-expanded) in `pass12-cockpit.tsx`.
- **5 Non-Redundant New Features (0 EUR / 0 RU):**
  - Unified Editorial Monthly Calendar (42-cell 7-column grid, `UnifiedEditorialCalendar`, `GET /api/creator/calendar`, `GET /api/creator/calendar/ics`) merging `CreatorPostPlan`, non-archived `BrandInquiry.followUpAt`, and active/scheduled public `Event` deadlines.
  - FR/EU Commercial Legal Disclosure Assistant (`LegalDisclosureAssistant`, NFD diacritic-normalized detection of `#ad`/`Publicité`/`Partenariat rémunéré`, 1-click insertion in `PromoteStudioTab` and `/offers/[id]`).
  - Ruvora Link Health Score `0–100` (`ProfileLinkHealthCard` in `/app/settings`) scoring 6 actionable profile completeness dimensions with 1-click section jump.
  - 3-Scenario What-If Budget Comparator (`WhatIfBudgetScenariosCard`, exact `BigInt` math for Test / Growth / Scale tiers) on `/explore` and `/app/advertiser` with 1-click preset apply into `CampaignForm`.
  - Zero-PII RFC 6350 Public Creator vCard `.vcf` (`GET /api/public/profiles/[handle]/vcard`, rate-limited, 404 for invalid/suspended/anonymized accounts, zero private email PII) linked on `/@handle` and `/media-kit/[handle]`.
- **5 Targeted Upgrades to Existing Features:**
  - Notifications V3 (`NotificationsBell`): chronological grouping (`Today / This week / Earlier`) + `Mark tab read` action.
  - Creator Comparator V2: shareable `?compare=mira,nora` URL sync (SSR-hydrated cleanly via `searchParams` in `src/app/creators/page.tsx`) + formula-safe CSV export (`buildCreatorCompareCsv`).
  - Ledger & Activity V3: transaction kind filter, date/amount sort, and 12-row pagination across `/app/wallet` and `/app/activity`.
  - Command Palette `⌘K` V3: `Recent` actions ring buffer (`localStorage`) + `For this page` contextual actions.
  - Public `/economy` V2: interactive 4-step visual campaign lifecycle flow (`EconomyLifecycleFlowCard`).
- **Technical Debt Cleanup:**
  - Resolved Next.js LCP warning on `/assets/events/ruvora-event.webp` by adding `priority?: boolean` to `EventCard` (`src/components/workspace-ui.tsx`) and setting `priority={idx === 0}` on `/events` and `/app/events`.
  - Deduplicated helpers: exported canonical `appOrigin()` (`src/server/environment.ts`) reused by `src/server/pass16.ts` and `src/server/audience-capture.ts`; exported `formatUtcIcsDate` (`src/lib/ics.ts`) reused by `src/lib/pass16.ts`; delegated `escapeCsvCell` in `src/server/audience-capture.ts` to canonical `csvCell` (`src/server/export.ts`).
  - Audited 0 `TODO/FIXME/@ts-ignore/: any`, 0 dead/unreferenced source modules, 0 ESLint warnings, and 0 production dependency vulnerabilities.

### Verified checks on `feature/pass-16-clarity-ux-calendar-compliance-debt` (2026-12-09)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 19`, `upgradeMigrations: 19`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **27/27 files, 381/381 tests PASS** (including `tests/unit/pass16.test.ts` 9/9)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **19/19 files, 134/134 tests PASS** (including `tests/integration/pass16-clarity-vcard-calendar-compare.test.ts` 2/2)
- `pnpm worker:once` — **PASS**
- `pnpm ops:preflight` — **PASS** (`19 migrations applied`, `Ledger balanced (netSum=0, unbalanced=0)`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass16-clarity-ux-calendar-compliance.spec.ts`) — **15/15 specs, 31/31 tests PASS** (0 failures, 0 retries, 0 console errors, strict `0px` horizontal overflow on desktop & `390×844` mobile)
- Live French visual QA: 19 screenshots captured and visually inspected via `view_file`; 3 visual polishes caught, fixed, and re-verified (SSR `searchParams.compare` hydration parity on `/creators?compare=mira,nora`, `.creator-compare-modal-card` heading/cell fit at `1440×900`, and single-line notification drawer action bar).

### 6o. Pass 17 — Privacy Eye, 4-System Visual Coding & XP Level Ring, Interactive Previews & Branded QR SVG/PNG, Role-Adaptive Mobile Nav, Monthly Accounting `.ZIP` Archive, Link Lifecycle, Zero-OAuth HMAC Bio Challenge, Editorial Calendar V2, CRM V4, SSR URL-Synced Directories & Security V3 (2026-12-10)

- **Zero New Schema Migrations & Strict Economic Isolation:** Reused existing 62 Prisma models and 19 committed forward-only migrations (`202609130001..202612070019`). All Pass 17 features operate at strictly `0 EUR / 0 RU` with zero private email PII exposure.
- **4 Visual & Luxury Warm Futurism Enhancements:**
  - **Privacy Eye Mode (`Alt+P` + topbar toggle):** Instant client-side masking of EUR and RU amounts (`•••,•• €` / `••• RU`) across KPI cards and Wallet ledger/RU tables, persisted in `localStorage` via `useSyncExternalStore` without SSR hydration drift.
  - **4-System Visual Coding & Circular SVG XP Level Ring:** Distinct hairline/pill accents (`system-money`, `system-ru`, `system-xp`, `system-event`) visually reinforcing the permanent separation of Money, RU, XP, and Event Points, plus `XpLevelAvatarRing` (`computeXpLevelProgress` aligned with `xpLevel`) on workspace sidebar, `/@handle`, and `/media-kit/[handle]`.
  - **Interactive `/` Landing Preview & `Social OG Card` Editor Frame:** 4 interactive canonical theme dots (`obsidian`, `champagne`, `emerald-dusk`, `amber-glow`) and `Links / Packs / Events` tabs on `/` `ProfilePreview`, plus a 3rd `"og"` (`Social OG Card`) preview mode in `LiveProfilePreview` (`/app/settings`).
  - **Branded QR Cards (`.SVG` Vector & `.PNG` HD):** `buildBrandedQrCardSvg` + client canvas rasterizer in `ShareQrModalButton` (`src/components/pass12-visibility.tsx`).
- **4 UI Clarity, Mobile PWA & Workspace Ergonomics Upgrades:**
  - **Role-Adaptive Mobile PWA Bottom Navigation + `More` (`Plus`) Bottom Sheet:** `buildRoleAdaptiveMobileNav` dynamically adapts the 4 primary `.mobile-tab` links to Creator vs Advertiser roles + 1 `More` `.mobile-tab` button opening a deduplicated workspace bottom sheet (preserving 5 `.mobile-tab` items and `0px` overflow at `390px`).
  - **Decluttered `PromoteStatsTab` & `AdvertiserOpsTab`:** Focus mode pills (`All / Single / Batch` + 10-row `subId` pagination) in `PromoteStatsTab`, and `All / Reports & Archives / Webhooks & Integrations / Team & Audit` sub-views in `AdvertiserOpsTab` (`grid-template-columns: minmax(0, 1fr)` + `min-width: 0`).
  - **`[` Keyboard Shortcut & Contextual `?tab=` Breadcrumbs:** `[` toggles the `76px` desktop sidebar rail; `<Suspense>`-wrapped `BreadcrumbTabTrail` displays the active `?tab=` label in the topbar.
  - **Sticky Unsaved Profile Changes Bar (`/app/settings`):** Real-time `isDirty` baseline diffing with 1-click `Discard` / `Save changes` sticky bar (`unsaved-profile-changes-bar`).
- **4 Non-Redundant New Features (`0 EUR / 0 RU`):**
  - **1-Click Monthly Accounting & Audit `.ZIP` Archive (`GET /api/accounting/monthly-zip`):** Bundles official `%PDF-1.4` statement/invoice + formula-safe `02-ledger-YYYY-MM.csv` + `03-activities-YYYY-MM.csv` + `04-manifest-sha256.txt` (`X-Manifest-SHA256`, workspace `BILLING` RBAC for advertisers) mounted in `/app/wallet?tab=payouts` and `/app/advertiser?tab=ops`.
  - **Interactive UGC Deliverable Pre-Flight Checklist (`UgcPreflightChecklistCard`):** Live advisory validation of HTTPS URL, FR/EU commercial disclosure (`#ad` / `Publicité`), active tracked Ruvora link, and 15+ char creator pitch.
  - **Custom Link Lifecycle Manager (`/app/settings`):** Real-time status classification (`Active`, `Pinned · Active`, `Scheduled`, `Expired`, `Requires HTTPS`), `+30d` 1-click extension, and 1-click expired link pruning.
  - **Zero-OAuth Deterministic HMAC-SHA256 Bio Challenge Token & Admin Audit:** Domain-separated HMAC-SHA256 bio challenge (`computeDeterministicBioChallenge` matching `/^ruvora-verify-[A-F0-9]{8}$/`), ready-to-paste social bio line (`Ruvora @handle · code`), live platform domain hint, and `GET /api/admin/audience-verifications` + `AdminBioVerificationAuditPanel` in `/admin?tab=moderation` (zero email PII).
- **4 Targeted Upgrades to Existing Features:**
  - **Unified Editorial Calendar V2:** `Monthly grid` / `14-day agenda` toggle (`groupEditorialAgendaDays`) + `+` quick-schedule inline form on any day cell (`POST /api/promote/plans`).
  - **CRM Partnerships V4:** Cockpit `overdueBrandFollowUps` priority counter, `Overdue (N)` filter pill, instant search across brand/network/message/note, `Most recent / Nearest follow-up` sort, and `+3d / +7d` 1-click follow-up snooze.
  - **Public Directories SSR-Safe URL-Synced Filters:** Shareable URL query sync (`serializeDirectoryQuery` + `Copy search link`) across `/explore`, `/deals`, `/creators`, and `/packs` hydrated cleanly from Next.js Server Component `searchParams`.
  - **Security Center V3:** `This device · Active` green badge, remaining session expiry countdown (`computeSessionRemaining`), and scoped personal security activity log export (`GET /api/security/activity/export?format=csv|json` with `X-Content-SHA256`).

### Verified checks on `feature/pass-17-visual-ux-archive-crm-security` (2026-12-10)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 19`, `upgradeMigrations: 19`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **28/28 files, 393/393 tests PASS** (including `tests/unit/pass17.test.ts` 12/12)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **20/20 files, 138/138 tests PASS** (including `tests/integration/pass17-archive-bio-security.test.ts` 4/4)
- `pnpm worker:once` — **PASS**
- `pnpm ops:preflight` — **PASS** (`19 migrations applied`, `Ledger balanced (netSum=0, unbalanced=0)`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass17-visual-ux-archive-crm-security.spec.ts`) — **16/16 specs, 32/32 tests PASS** (0 failures, 0 console errors, strict `0px` horizontal overflow on desktop & `390×844` mobile)
- Live French visual QA: 18 screenshots captured and visually inspected via `view_file`; 3 CSS polishes caught, fixed, and re-verified (`grid-template-columns: minmax(0, 1fr)` on `.advertiser-tab-panel`/`.adv-ops-focus-group` for `0px` `390px` overflow, `flex: 0 0 auto` on `.xp-avatar-ring-wrap` inside `.web-mediakit-identity`, and inline icon alignment + compact mobile 4-system KPI pills).

### 6p. Pass 18 — Multi-Panel Tab Focus Decluttering, Partnership Availability (`User.partnershipAvailability`), Interactive `/embed/[handle]` Configurator & 3-Format Strip, XP Level Progress Banner & Badges, Verifiable Zero-Sum Ledger Receipts (`ruvora.ledger_receipt.v1`) & Browser WebCrypto SHA-256 Verifier, 1-Click Campaign Kit `.ZIP`, Admin Economic Rules Diff & Safety Guard, Pack Duplication/Reorder, 4-System Explorer, UGC/Directory/Distribution V2 & `⌘K` V4 (2026-12-12)

- **Forward-Only Migration #20 & Strict Economic Isolation:** Added `202612110020_pass18_partnership_availability` (`ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "partnershipAvailability" JSONB;`). All 15 Pass 18 improvements preserve the 4 permanently separate value systems (`Money EUR`, `RU`, `XP`, `Event Points`) and operate at strictly `0 EUR / 0 RU` with zero private email PII exposure.
- **4 UI Clarity, Decluttering & Print Polish Upgrades:**
  - **Focus Sub-Pills Across the Last 3 Dense Multi-Panel Tabs:** Non-destructive focus isolation (`"all"` default preserving 100% E2E & user familiarity) across `AdvertiserCreatorsTab` (`All panels / Shortlists / Directory & Invites / UGC Inbox`), `AdvertiserCampaignsTab` (`All / Campaigns only / Templates & Simulators` + instant campaign search & status filter pills), and `PromotePacksTab` (`All / Multi-offer Packs / Public Picks / Vanity Link`).
  - **Interactive Visual `/embed/[handle]` Configurator & 3-Format Mini-Strip:** `/embed/[handle]` accepts `?theme=obsidian|champagne|light&limit=0..3&packs=0|1` with WCAG-high-contrast warm editorial light theme; `InteractiveProfileEmbedConfigurator` provides live iframe preview + adaptive height snippet in `/app/creator` and `/app/promote?tab=studio`, paired with a simultaneous 3-format thumbnail strip (`9:16 Story`, `1:1 Square`, `16:9 Banner`).
  - **Visual XP Level Progress Banner, Quest Filters & Badges Gallery (`/app?tab=growth`):** Horizontal XP progress bar to next level, `All / To unlock / Completed` quest filter pills, and unlocked milestone badges gallery (`src/components/pass04-creator.tsx`).
  - **Clean `@media print` & 1-Click Print / PDF Buttons:** Print-clean layout and `Print / Save PDF` buttons on Public Offer Sheets (`/offers/[id]`) and Revocable Client Share Reports (`/reports/[token]`).
- **5 Non-Redundant New Features (`0 EUR / 0 RU`):**
  - **Creator Partnership Availability (`OPEN | LIMITED | BOOKED`):** `partnershipAvailabilitySchema` (rejecting accidental email PII in editorial notes), `/app/settings` editor integrated with sticky unsaved diffing, `PartnershipAvailabilityPill` on `/@handle` and `/media-kit/[handle]`, SSR & API `?availability=` filter on `/creators` and Advertiser Directory V2, and full GDPR Art. 20 export & Art. 17 anonymization parity (`src/server/gdpr.ts`).
  - **Cryptographically Verifiable Zero-Sum Ledger Receipts (`.JSON`) & Browser WebCrypto SHA-256 Verifier:** `GET /api/wallet/ledger/[entryId]/receipt` (`exportVerifiableLedgerReceipt` in `src/server/pass18.ts`) enforces fail-closed `404` anti-IDOR (account owner, workspace `BILLING` member via `resolveAdvertiserWorkspace`, or `ADMIN`), verifies exact `BigInt` zero-sum (`SUM(legs) === 0n`), redacts counterparty IDs, labels `DEVELOPMENT_SIMULATED` in dev/demo, and emits deterministic `canonicalizeJson` SHA-256 (`X-Canonical-Payload-SHA256`). Paired with `OfflineSha256VerifierCard` (`window.crypto.subtle.digest("SHA-256", ...)`, zero server upload) on `/economy`.
  - **1-Click Ready-to-Post Campaign Kit (`.ZIP`) (`GET /api/campaigns/[id]/campaign-kit-zip`):** Bundles `01-brief.pdf` (`%PDF-1.4`), `02-scripts-angles.txt` (3 short-form angles), `03-disclosure.txt` (FR ARPP Loi 2023-451 / EU / FTC), `04-qr-offer.svg` (`buildBrandedQrCardSvg`), and `05-manifest.json` (`ruvora.campaign_kit_manifest.v1` + `X-Manifest-SHA256`) on `/app/opportunities` and `/offers/[id]`.
  - **Admin Economic Rules Visual Diff & Pre-Publish Safety Check (`/admin?tab=economy`):** `computeEconomicRulesDiff` + `EconomicRulesDiffInspector` comparing active vs draft JSON key-by-key, blocking invalid JSON or `categoryWeightsBps !== 10000`, warning on Margin Governor clamping, and offering 1-click draft reset.
  - **Public 4-System Separation Pedagogical Explorer (`/economy`):** Interactive non-contractual slider (`simulateFourSystemsSeparation` + `FourSystemsSeparationExplorerCard`) demonstrating parallel EUR escrow, cycle RU weights, permanent account XP, and Event Points with `crossConversionAllowed: false`.
- **6 Targeted Upgrades to Existing Features:**
  - **Multi-Offer Pack 1-Click Duplication & `↑ / ↓` Offer Reordering:** Collision-free draft cloning (`buildDuplicatedPackDraft` `-copie`/`-copy`) and `movePickedCampaignOrder` in `/app/promote?tab=packs`.
  - **Advertiser UGC Deliverables Inbox V2:** State/campaign filters, instant search, live HTTPS & commercial disclosure badges (`evaluateUgcDeliverableCompliance`), and OWASP formula-safe CSV export (`buildAdvertiserUgcCsv`).
  - **Advertiser Creator Directory V2:** Country, Partnership Availability, and Sort (`followers | verified | handle`) filters + `Already invited` badge per selected campaign (`searchCreatorDirectory`).
  - **Admin Revenue Distribution Preview V2:** 1-click UTC closed period presets (`PREVIOUS_MONTH_UTC`, `LAST_7_DAYS_UTC`, `MONTH_TO_DATE_CLOSED_UTC`), `@handle` participant column (`participantHandles` returned outside immutable `preview` so `distribution.fingerprint` remains intact), and OWASP formula-safe allocations CSV export (`buildDistributionPreviewCsv`).
  - **Command Palette `⌘K` V4 Direct Keyboard Actions:** Instant non-navigating workspace actions (`TOGGLE_PRIVACY_EYE`, `TOGGLE_DENSITY`, `TOGGLE_SIDEBAR`, `DOWNLOAD_MONTHLY_ZIP`).
  - **Wallet Ledger V3 Direction Filter & Entry ID Search:** `All flows / Credits (+) / Debits (−)` filter (`LedgerDirectionFilter`), exact entry ID search, and `SUM = 0` + `Receipt .JSON` actions on every ledger row.

### Verified checks on `feature/pass-18-clarity-crypto-receipts-kits-governance` (2026-12-12)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 20`, `upgradeMigrations: 20`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **29/29 files, 400/400 tests PASS** (including `tests/unit/pass18.test.ts` 7/7)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **21/21 files, 141/141 tests PASS** (including `tests/integration/pass18-receipts-kits-availability.test.ts` 3/3)
- `pnpm worker:once` — **PASS**
- `pnpm ops:preflight` — **PASS** (`20 migrations applied`, `Ledger balanced (netSum=0, unbalanced=0)`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass18-clarity-crypto-receipts-kits-governance.spec.ts`) — **17/17 specs, 33/33 tests PASS** (0 failures, 0 console errors, strict `0px` horizontal overflow on desktop & `390×844` mobile)
- Live French visual QA: 19 screenshots captured and visually inspected via `view_file`; 3 visual/mobile polishes caught, fixed, and re-verified (`white-space: normal` + `minmax(0, 1fr)` on `.rules-diff-inspector` eliminating a `17px` mobile overflow on `/admin?tab=economy` at `390px`, WCAG high-contrast editorial light styling on `/embed/[handle]?theme=light`, and distinct uppercase gold `DISPONIBILITÉ PARTENARIATS` fieldset legend in `/app/settings`).

### 6q. Pass 19 — Admin Moderation Focus & Presets, 3-Step Event Creation Stepper & 10,000 bps Guard, Rich Profile Search & Collaborate CTA, Event & Pack Print Polish, Verifiable Event Settlement Proof (`ruvora.event_settlement_proof.v1`), Signed GDPR V2 Export (`ruvora.gdpr_export.v2`), 1-Click Event Kit `.ZIP`, Offer Eligibility & RU/XP Estimator, Advertiser A/B Capacity `BigInt` Calculator, Bio Clicks V2, Explore `?compare=`, Promo Codes V2, Disputes V2, Agency Audit CSV (`OWNER_ONLY`) & `⌘K` V5 (2026-12-22)

- **Zero New DB Migrations & Strict Economic Isolation:** Preserves all 20 forward-only SQL migrations and 62 Prisma models (`0` schema change). All 15 Pass 19 improvements respect the 4 permanently separate value systems (`Money EUR`, `RU`, `XP`, `Event Points`), operate at strictly `0 EUR / 0 RU`, expose zero private email PII, neutralize OWASP CSV formula prefixes (`= + - @ \t \r`), and include the `mysql2 >=3.24.7` security override in `pnpm-workspace.yaml` (remediating transitive advisory `GHSA-f763-mv98-7rv9`).
- **4 UI Clarity, Decluttering & Print Polish Upgrades:**
  - **Admin Moderation Focus Sub-Pills & 1-Click Audit Reason Presets (`src/components/admin/AdminModerationTab.tsx`, `src/lib/pass19.ts`):** Non-destructive focus isolation (`All queues / Campaigns / Activities & Reversals / Payouts & 4-Eyes Disputes / Bio Verification Audit`) and 1-click audit reason presets (`ADMIN_MODERATION_REASON_PRESETS`) filling review notes consistently.
  - **Event Creation 3-Step Guided Stepper & Live `10,000 bps` Guard (`src/components/event-studio.tsx`):** Non-destructive `"all" | 1 | 2 | 3` guided workflow (`Identity & Rules EN/FR`, `Dates, Countries & Caps`, `Prize Pool & 10,000 bps Tiers`) with live `parseEventPrizeTierBps` balance badge blocking unbalanced submissions.
  - **Rich Public Profile Instant Search (`>= 4` links) & Quick `Collaborate` CTA (`src/components/public-pages.tsx`):** Instant link filter bar on dense `/@handle` profiles and 1-click `Collaborate` anchor smoothly scrolling to the brand inquiry form.
  - **Clean `@media print` & 1-Click Print / PDF Buttons (`src/app/styles/14-pass19-moderation-proofs-analytics.css`):** Print-clean layout and `Print / PDF` buttons on Public Event pages (`/events/[slug]`) and Multi-Offer Pack pages (`/c/[handle]/[slug]`).
- **5 Non-Redundant New Features (`0 EUR / 0 RU`):**
  - **Verifiable Event Settlement Proof (`.JSON`) & Extended WebCrypto SHA-256 Verifier (`GET /api/events/[slug]/settlement-proof`, `src/server/pass19.ts`, `src/lib/pass18.ts`, `src/components/pass18-clarity-crypto.tsx`):** Deterministic canonical JSON (`ruvora.event_settlement_proof.v1`), exact `BigInt` reserve conservation (`prizePoolMinor === awardedMinor + returnedMinor`), pseudonymized winner hashes (zero PII/internal IDs), `DEVELOPMENT_SIMULATED` labeling, and `X-Canonical-Payload-SHA256` verified offline in browser WebCrypto on `/economy#sha256-verifier`.
  - **Signed GDPR Art. 20 V2 Export (`src/server/gdpr.ts`):** Preserves `schemaVersion: "ruvora-gdpr-v1"` backwards compatibility while adding `integrity: { schema: "ruvora.gdpr_export.v2", algorithm: "SHA-256", canonicalPayloadSha256, recordCounts (27), verificationTarget }` and `X-Canonical-Payload-SHA256`, verifiable offline on `/economy#sha256-verifier` with direct shortcut from `/app/security`.
  - **1-Click Sponsored Event Press & Promoter Kit (`.ZIP`) (`GET /api/events/[slug]/event-kit-zip`, `src/app/api/events/[slug]/event-kit-zip/route.ts`):** Bundles `01-event-brief.txt`, `02-rules-and-tiers.txt`, `03-social-copy.txt`, `04-qr-event.svg`, and `05-manifest.json` (`ruvora.event_kit_manifest.v1` + `X-Manifest-SHA256`, `0 EUR / 0 RU`).
  - **Interactive Offer Eligibility Checker & Pedagogical RU/XP Estimator (`OfferEligibilityAndEstimatorCard` on `/offers/[id]`):** Evaluates followers, ISO-2 country, platform, and Bio verification against campaign targeting and estimates indicative Creator RU & permanent XP without any EUR conversion (`evaluateOfferEligibilityAndEstimate`).
  - **Advertiser Pre-Launch Exact `BigInt` A/B Capacity & Runway Calculator (`CampaignAbCapacityCalculatorCard` in `CampaignForm`):** Computes max billable activities, daily capacity, runway days, and exact A/B variant capacity split with a `< 20` activities per variant statistical-power warning (`calculateCampaignAbCapacity`).
- **6 Targeted Upgrades to Existing Features:**
  - **Bio Link Click Analytics V2 (`src/server/profiles.ts`, `src/components/pwa-mobile.tsx`):** `7d / 30d / All` window switcher, ranked click share bars, and OWASP formula-safe CSV export on `/app/creator?tab=monetization`.
  - **Public Explore Offer Comparator V2 (`src/app/explore/page.tsx`, `src/components/pass07-explore.tsx`):** SSR `?compare=` hydration, live URL sync, 1-click copy comparator link, and OWASP CSV export.
  - **Creator Promo Codes Manager V2 (`src/components/pass04-creator.tsx`):** Instant search, `All / Active / Inactive` filter pills, status badges, copy code + tracked link, and OWASP CSV export.
  - **Disputes & Contestations Tracker V2 (`DisputeFourEyesTimeline`, `src/components/pass05-creator.tsx`, `src/components/pass05-security-admin.tsx`):** State filters, search, and visual 3-step Four-Eyes timeline on `/app/activity` and `/admin?tab=moderation`.
  - **Agency Workspace Audit V2 + Fail-Closed `OWNER_ONLY` Signed CSV Export (`GET /api/workspaces/[id]/audit/export`, `GET /api/advertiser/team/audit/export`, `src/components/pass10-advertiser-pro.tsx`):** Category pills, member & action filters, and fail-closed `OWNER_ONLY` (`403` for `MEMBER`/`BILLING`/outsiders) signed CSV export (`X-Content-SHA256`).
  - **Command Palette `⌘K` V5 & Shortcuts Help (`src/components/pass10-command-palette.tsx`, `src/components/pass13-shortcuts.tsx`, `src/server/views.ts`):** Indexes active sponsored events (`section: "event"`), Event Studio & Admin deep-links, offline SHA-256 Verifier, and adds `G+V` / `G+K` keyboard shortcuts.

### Verified checks on `feature/pass-19-moderation-proofs-eventkits-analytics` (2026-12-22)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 20`, `upgradeMigrations: 20`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 production vulnerabilities, with `mysql2 >=3.24.7` override)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **30/30 files, 410/410 tests PASS** (including `tests/unit/pass19.test.ts` 10/10)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **22/22 files, 146/146 tests PASS** (including `tests/integration/pass19-proofs-kits-audit.test.ts` 5/5)
- `pnpm worker:once` — **PASS**
- `pnpm ops:preflight` — **PASS** (`20 migrations applied`, `Ledger balanced (netSum=0, unbalanced=0)`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass19-moderation-proofs-eventkits-analytics.spec.ts`) — **18/18 specs, 34/34 tests PASS** (0 failures, 0 console errors, strict `0px` horizontal overflow on desktop & `390×844` mobile)
- Live French visual QA: 18 screenshots captured and visually inspected via `view_file`; 3 CSS polishes caught, fixed, and re-verified (exact Champagne Gold `#edbd89` tokens for active focus pills, range sliders & A/B split bar; crisp dark framed search inputs in `.p19-filter-toolbar`; clean vertical stacking for `.p19-offer-sim-card .panel-header` on `390px` mobile).

### 6r. Pass 20: Bank-Grade Zero-Trust Security Hardening, `/status` Page, Portable Link Backup, Offline WebCrypto HMAC Sandbox, Burn-Rate Guardrail & UX/A11y Polish (`0` new SQL migrations, `0 EUR / 0 RU`)

- **5 Bank-Grade Zero-Trust Security Hardening Deliverables:**
  - **Anti-ATO 60-Min Post-Credential-Change Payout Cooldown (`src/server/payouts.ts`, `src/lib/pass20.ts`, `PayoutCooldownAlertBanner`):** Fail-closed `403 PAYOUT_SECURITY_COOLDOWN` inside the `requestPayout` `SERIALIZABLE` transaction after `PASSWORD_CHANGED`, `PASSWORD_CHANGED_OTHER_SESSIONS_REVOKED`, `PASSWORD_RESET`, or `MFA_RECOVERED_SESSIONS_REVOKED`, recording `PAYOUT_COOLDOWN_BLOCKED` in the append-only audit log and displaying a live unlock countdown banner in `/app/wallet?tab=payouts`.
  - **Zero-Downtime AES-256-GCM Key Rotation (`SECURITY_PREVIOUS_ENCRYPTION_KEYS`) & Replay-Guarded MFA Recovery Codes Regeneration (`src/server/security/crypto.ts`, `src/server/security/mfa.ts`, `src/lib/preflight.ts`, `POST /api/security/mfa/recovery-codes/regenerate`, `MfaRecoveryRegenPanel`):** Validates up to 5 previous 32-byte base64 keys fail-closed for `openSecret()` while `sealSecret()` always encrypts under the active primary key, checked by `pnpm ops:preflight`; regenerates 10 single-use recovery codes only after verifying password + unreplayed 6-digit TOTP (advancing `lastAcceptedCounter`), revoking prior unused codes, with `.txt` download and 1-click copy.
  - **Public Verifiable Ledger Solvency Proof (`GET /api/public/economy/solvency-proof`, `src/server/pass20.ts`, `src/lib/pass18.ts`):** Zero-PII aggregated proof (`ruvora.ledger_solvency_proof.v1`) grouped by `LedgerAccount.kind` asserting `netSumMinor === "0"`, `unbalancedTransactions === 0`, and `X-Canonical-Payload-SHA256`, verified offline as a 4th artifact type in browser WebCrypto on `/economy#sha256-verifier`.
  - **Zero-Trust HTTP Headers & Full Anti-SSRF IPv4/IPv6 (`src/proxy.ts`, `src/server/api.ts`, `src/server/validation.ts`):** Enforces `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy` (`cross-origin` only on `/embed/*` & `/share-card/*`, `same-origin` elsewhere), expanded `Permissions-Policy` (`payment=(), usb=(), interest-cohort=()`), `Cache-Control: no-store, private`, `Pragma: no-cache`, `X-Content-Type-Options: nosniff`, and blocks all RFC1918/loopback/CGNAT/metadata/TEST-NET/multicast IPv4, IPv6, dotted and hex IPv4-mapped IPv6 (`::ffff:7f00:1`, `::ffff:a9fe:a9fe`), `.home.arpa`, `.lan`, and `metadata.google.internal`.
  - **Native FIDO2 WebAuthn Passkey Login & Live Admin 15-Min MFA Countdown (`POST /api/auth/passkey/begin`, `POST /api/auth/passkey/verify`, `src/server/security/passkeys.ts`, `PasskeyLoginButton`, `AdminMfaCountdownBanner`):** Strict ceremony purpose isolation (`expectedPurpose: "LOGIN"` vs `"STEP_UP"`), IP rate-limiting, `signCount` clone detection, SHA-256 `Session` creation + `PASSKEY_LOGIN_SUCCEEDED` audit, and live ticking `MM:SS` MFA window pill in `/admin`.
- **5 Non-Redundant New Features (`0 EUR / 0 RU`):**
  - **Public Zero-PII Operational Status Page (`/status` + `GET /api/public/status`, `src/app/status/page.tsx`, `src/app/sitemap.ts`):** Live PostgreSQL connectivity, forward-only migrations count, zero-sum ledger invariant, aggregate MailOutbox/WebhookEvent queue counters (zero PII), `ruvora.system_status.v1` JSON snapshot download, linked in `PublicNav` `Discover ▾`, `Footer`, and `/economy`.
  - **Portable Ruvora Link Backup & Diff Restore (`ruvora.profile_backup.v1`, `ProfileBackupRestorePanel` in `/app/settings`):** Exports & imports `.json` configuration with strict HTTPS validation, zero secrets/PII, field-by-field `Δ` preview, and draft apply triggering the sticky unsaved bar.
  - **Public `/events` Sponsored Events Comparator (`src/app/events/page.tsx`, `src/components/public-pages.tsx`):** Side-by-side comparison up to 3 events, `?compare=` SSR hydration & URL sync, Copy Link, and OWASP formula-safe CSV export.
  - **Offline Browser WebCrypto HMAC-SHA256 Webhook Sandbox & cURL Generator (`OfflineWebhookHmacSandboxCard` in `/app/advertiser?tab=ops`):** Client-only `window.crypto.subtle` signer/verifier matching `src/server/security/webhook-signature.ts` (`${provider}.${timestamp}.${rawBody}`) byte-for-byte + `±300s` anti-replay diagnostic & cURL copy.
  - **Advertiser Campaign Burn-Rate Guardrail (`CampaignBurnGuardrailBadge` in `CampaignCard`):** Exact `BigInt` utilization % (`HEALTHY / WARNING_80 / CRITICAL_95 / DEPLETED`), 7-day burn rate, estimated runway days & depletion date.
- **5 UI Clarity, Decluttering & Accessibility Deliverables:**
  - **Non-Destructive URL-Synced `/app/security` Focus Tabs (`?tab=all|auth|sessions|passkeys|audit`):** `"all"` default preserves 100% E2E backwards compatibility while isolating focused sections and updating breadcrumbs.
  - **`SecurePasswordInput` Component:** Eye toggle (`aria-pressed`), live `CapsLock` indicator, and 4-tier strength bar + 5-rule checklist on `/login`, `/register`, `/reset-password`, and `/app/security`.
  - **`/admin?tab=ops` & `/admin?tab=audit` Focus Sub-Pills & Filters:** Ops focus pills (`All / Health & Queues / Mail Outbox / Webhooks`), webhook failure filter (`All / Retrying <5 / Dead-letter 5+`), green/amber/red queue indicators, Audit focus pills (`All / Audit Log / Account Holds`) + category pills (`All / Security / Finance / Moderation`).
  - **4-System Chromatic Activity Filters & Print Polish (`src/components/dashboard.tsx`, `src/components/growth.tsx`):** Chromatic filter pills (`All / Money EUR / RU / XP / Events`) + `Print / PDF` buttons and clean `@media print` on `/app/activity` and `/app/referrals`.
  - **PWA Offline Banner (`navigator.onLine`) & Uniform Champagne Gold `#edbd89` `:focus-visible` Ring:** Mounted in `AppShell` and `PublicNav` (`src/components/ui.tsx`, `src/app/styles/15-pass20-zero-trust-ux.css`).

### Verified checks on `feature/pass-20-zero-trust-security-status-ux` (2026-12-23)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 20`, `upgradeMigrations: 20`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 high/critical production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **31/31 files, 417/417 tests PASS** (including `tests/unit/pass20.test.ts` 7/7)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **23/23 files, 150/150 tests PASS** (including `tests/integration/pass20-zero-trust-security-status.test.ts` 4/4)
- `pnpm worker:once` — **PASS**
- `pnpm ops:preflight` — **PASS** (`20 migrations applied`, `Ledger balanced (netSum=0, unbalanced=0)`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass20-zero-trust-security-status-ux.spec.ts`) — **19/19 specs, 35/35 tests PASS** (0 failures, 0 console errors, strict `0px` horizontal overflow on desktop & `390×844` mobile)
- Live French visual QA: 16 screenshots captured (`screenshots_v20/`) and visually inspected via `view_file`; 3 CSS/layout polishes caught, fixed, and re-verified (`/status` queues heading hierarchy & compact `development` pill, `/login` Passkey button bottom spacing, and full-width single-column focused Admin Ops queue grid).

### 6s. Pass 21: Emergency Panic Lock, Global Withdrawals Circuit Breaker, Detached Ed25519 Signatures, Admin Threat Radar, Legal Center & UX Upgrades (`0` new SQL migrations, `0 EUR / 0 RU`)

- **5 Bank-Grade Zero-Trust Security Hardening Deliverables:**
  - **Emergency 1-Click Account Panic Lock & Controlled Admin MFA Unlock (`POST /api/security/panic-lock`, `POST /api/admin/users/[id]/clear-panic-lock`, `src/server/pass21.ts`, `EmergencyPanicLockPanel`):** Requires current password + `"LOCK"` confirmation; inside a PostgreSQL `SERIALIZABLE` transaction sets `suspended=true` and `economicHold=true`, revokes 100% of active sessions, clears the session cookie, queues an AES-256-GCM encrypted `ACCOUNT_PANIC_LOCKED` alert email (`src/server/providers/email.ts`), and records an append-only `ACCOUNT_PANIC_LOCKED` audit entry. Unlocking is strictly restricted to an independent `ADMIN` with fresh MFA (`requireFreshMfa` + anti-self-moderation) writing `ACCOUNT_PANIC_UNLOCKED` and notifying the user.
  - **Global Withdrawals Circuit Breaker & Voluntary 1-Click Admin Sudo MFA Lock (`POST /api/admin/circuit-breaker/withdrawals`, `POST /api/security/mfa/lock`, `src/server/payouts.ts`, `src/server/security/mfa.ts`, `WalletCircuitBreakerBanner`, `AdminMfaCountdownBanner`):** Append-only `AuditLog` (`PAYOUT_CIRCUIT_BREAKER_TRIPPED`/`RESET`, requiring `ADMIN` + fresh MFA) enforced fail-closed both before and inside the `requestPayout()` `SERIALIZABLE` transaction (`503 PAYOUT_CIRCUIT_BREAKER_ACTIVE` + `PAYOUT_CIRCUIT_BREAKER_BLOCKED` audit), surfaced publicly on `/status` (`withdrawalsPaused` + `DEGRADED`) and privately in `/app/wallet?tab=payouts`. Voluntary 1-click Admin Sudo MFA lock clears `Session.mfaVerifiedAt = null` (+ `MFA_SUDO_LOCKED` audit) from `/admin` and `⌘K` V6.
  - **Detached Ed25519 Cryptographic Signatures + `/.well-known/ruvora-signing-key.json` + `/.well-known/security.txt` (RFC 9116) (`src/server/security/ed25519.ts`, `src/app/.well-known/*`, `src/lib/preflight.ts`, `src/lib/pass21.ts`, `OfflineSha256VerifierCard`):** Supports dedicated `SECURITY_ED25519_PRIVATE_KEY` PEM (validated fail-closed in `ops:preflight`) or deterministic domain-separated HMAC-derived RFC 8410 Ed25519 key; attaches Ed25519 signatures and `X-Ruvora-Signature-Ed25519` headers across Solvency Proof, Ledger Receipt, Event Settlement Proof, Personal Balance Attestation, Receipts Bundle, Governance Changelog, and `/status`, verified **100% offline via browser WebCrypto (SHA-256 + Ed25519)** across all **7 verifiable schemas** on `/economy#sha256-verifier`.
  - **Local Zero-External-Call Compromised Password Denylist & 5-Attempt 15-Min Brute-Force Burst Alerting (`checkPasswordDenylist`, `assertPasswordNotCompromised`, `src/server/auth.ts`, `src/server/security/email.ts`, `SecurePasswordInput`):** Rejects leaked/common weak passwords, keyboard walks, repeated characters, brand-only weak variants, and email reuse fail-closed (`400 WEAK_OR_COMPROMISED_PASSWORD`) on registration, password change, and password reset (plus live UI warning and `PASSWORD_RESET_SESSIONS_REVOKED` included in the 60-minute Anti-ATO payout cooldown). In `login()`, `>= 5` `LOGIN_REJECTED` attempts within 15 minutes emit `RiskEvent("LOGIN_BRUTE_FORCE_BURST")`, `AuditLog`, and `Notification` while maintaining uniform `401 INVALID_CREDENTIALS`.
  - **Passkey Inline Rename (Anti-IDOR) + `signCount`/Algorithm Telemetry & Zero-PII CSP Violation Reporting (`PATCH /api/security/passkeys/[id]` + `POST .../rename`, `src/app/api/security/csp-report/route.ts`, `src/proxy.ts`):** `renameUserPasskey` enforces fail-closed `404` anti-IDOR, exposes `signCount` in `listUserPasskeys`, and renders inline rename controls + algorithm/signCount badges in `/app/security`. `POST /api/security/csp-report` caps payloads at `<= 8192` bytes (`413` oversize), rate-limits by IP, strips URL query/fragment PII via `sanitizeCspViolationReport`, and writes `CSP_VIOLATION_REPORTED` audits wired to `Reporting-Endpoints` & `report-to csp-endpoint`.
- **5 Non-Redundant New Features (`0 EUR / 0 RU`):**
  - **Admin Zero-Trust Threat Radar (24h / 7d) (`GET /api/admin/threat-radar`, `AdminZeroTrustThreatRadarCard` in `AdminRiskAuditTab`):** 6 clickable threat counters (Brute-Force Bursts, Anti-ATO Blocks, SSRF Blocks, CSP Violations, Panic Locks, Circuit Breaker Blocks) filtering the audit log + Withdrawals Circuit Breaker control + Panic-Locked Unlock Queue.
  - **Personal Balance Attestation (`GET /api/wallet/balance-attestation`, `ruvora.balance_attestation.v1`):** Zero-PII signed SHA-256 + Ed25519 snapshot of the authenticated member's ledger-derived balance in `WalletCryptoProofsPanel` (`/app/wallet`).
  - **Batch Ledger Receipts Bundle (`GET /api/wallet/receipts-bundle?from=&to=`, `ruvora.receipts_bundle.v1`):** Exports up to 100 zero-sum-verified ledger entries with per-transaction balance verification and Ed25519 + SHA-256 signature.
  - **Public Versioned Economic Governance Changelog (`GET /api/public/economy/governance-changelog`, `ruvora.governance_changelog.v1`):** Zero-PII signed history of published economic rule versions on `/economy#governance-changelog` with `/.well-known` verification links.
  - **Enriched Institutional Legal & Trust Center (`/privacy` & `/terms`, `EnrichedLegalDocumentPage`):** Sticky TOC, 4 structured EN/FR institutional sections, GDPR data-retention matrix, live verification/rights shortcuts, and `Print / PDF`.
- **5 UI Clarity, Decluttering & Accessibility Upgrades:**
  - **Sticky Scroll Context Mini-Bar (`StickyContextMiniBar`):** Appears smoothly past `260px` scroll on `/app/wallet`, `/app/advertiser`, `/app/promote`, `/app/security`, and `/admin` with `Top ↑` button respecting `prefers-reduced-motion`.
  - **Clickable Cryptographic Seal Pill (`✓ SHA-256 + Ed25519`) & Inspection Modal (`CryptoSealModalTrigger` / `CryptoSealInspectorModal`):** Interactive digest/keyId/timestamp modal with 1-click proof summary copy on `/status`, `/economy`, and `/app/wallet`.
  - **Smart Table Toolbar (`SmartTableToolbar` + `filterTableRows`):** Instant client-side search, counter badge, and clear control on Active Sessions (`/app/security`) and Payout History (`/app/wallet?tab=payouts`).
  - **Conflict-Free `G+` Shortcuts & `⌘K` V6:** Added `G+T` (`/status`), `G+L` (`/app/security`), `G+Y` (`/economy`), `G+R` (`/app/referrals`); added `/status`, `/privacy`, `/terms`, `/.well-known/security.txt`, and Admin **Lock Sudo MFA** to `⌘K` V6 + `security.txt` link in `Footer`.
  - **Mobile Stacked Table Cards (`<= 640px`, `.p21-stacked-table` with `data-label` + vertical `.panel-header`) & Harmonized Empty States (`src/app/styles/16-pass21-trust-security-ux.css`):** Transforms wide tables (Admin Audit, Wallet RU, Privacy GDPR Matrix) into zero-overflow stacked cards on `390×844` mobile.

### Verified checks on `feature/pass-21-panic-ed25519-radar-ux` (2026-12-24)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 20`, `upgradeMigrations: 20`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 high/critical production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **32/32 files, 423/423 tests PASS** (including `tests/unit/pass21.test.ts` 6/6 and `tests/unit/i18n.test.ts` 6/6)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **24/24 files, 155/155 tests PASS** (including `tests/integration/pass21-panic-ed25519-radar.test.ts` 5/5)
- `pnpm worker:once` — **PASS**
- `pnpm ops:preflight` — **PASS** (`20 migrations applied`, `Ledger balanced (netSum=0, unbalanced=0)`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass21-panic-ed25519-radar-ux.spec.ts`) — **20/20 specs, 37/37 tests PASS** (0 failures, 0 console errors, strict `0px` horizontal overflow on desktop & `390×844` mobile)
- Live French visual QA: 16 screenshots captured (`screenshots_v21/`) and visually inspected via `view_file`; 3 CSS polishes caught, fixed, and re-verified (`.p21-stacked-table td` `white-space: normal` eliminating 11px mobile overflow on `/privacy`, `.inline-flex-gap` alignment for icons & title pills, and column stacking on `.panel-header` at `<= 640px`).

### 6t. Pass 22: Zero-Trust Anti-Phishing, 5-Password HMAC History, Session FIFO/UA Binding, Withdrawal Guard 24h Ratchet, Saved Destinations 24h Quarantine, RFC-6962 Chained Merkle Proofs, Watch-Only View Keys `/audit-view`, `/guide`, `/verify-receipt`, SVG Export, Multi-Currency & WCAG AAA / +12% Accessibility (`1` forward-only SQL migration #21, `62 -> 67` models, `0 EUR / 0 RU`)

- **5 Bank-Grade Zero-Trust Security Hardening Deliverables:**
  - **Personal Encrypted Anti-Phishing Phrase (`AES-256-GCM ap1:`) (`User.antiPhishingCiphertext`, `src/server/pass22.ts`, `src/server/security/pass22-primitives.ts`, `src/server/providers/email.ts`, `GET/POST/DELETE /api/security/anti-phishing`):** Requires current password confirmation (step-up), encrypts under AES-256-GCM with `ap1:` prefix, exposes only a masked preview (`Et••••26`), injects automatically into all security emails (email verification, password reset, Panic Lock, withdrawal guard notices), audits changes, and erases cleanly on GDPR Art. 17.
  - **Personal Withdrawal Guard & 24h Banking Ratchet Cooldown (`WithdrawalGuard`, `GET/POST /api/wallet/withdrawal-guard`, `POST .../cancel-relaxation`, `src/server/payouts.ts`, `WithdrawalGuardAndDestinationsPanel`):** Supports voluntary withdrawal pause, exact `BigInt` daily cap, blocked UTC window (including overnight wrap e.g. `22:00–06:00`), and allowlist-only mode. Tightening applies immediately; any relaxation enters a mandatory **24-hour banking ratchet cooldown** (`pendingRelaxation`, 1-click cancelable banner) enforced fail-closed (`403 WITHDRAWAL_GUARD_BLOCKED`) inside `requestPayout()` `SERIALIZABLE`.
  - **Session Concurrency Cap (`1..10`, FIFO Eviction) & Fail-Closed Strict User-Agent Binding (`User.maxConcurrentSessions`, `User.strictUserAgentBinding`, `Session.userAgentHash`, `POST /api/security/session-policy`, `src/server/auth.ts`, `src/server/security/passkeys.ts`):** Evicts oldest sessions deterministically in FIFO order on login (password or Passkey) and revokes any session presenting a mismatched `User-Agent` SHA-256 digest (`SESSION_UA_MISMATCH_REVOKED`).
  - **5-Password Cryptographic Reuse History (`PasswordHistory`, `computePasswordHistoryDigest`, `assertPasswordNotRecentlyUsed`, `recordPasswordHistory`):** Blocks reuse of any of the last 5 passwords (`400 PASSWORD_RECENTLY_USED`) on password change and reset using domain-separated HMAC-SHA256 keyed by `userId` (zero plaintext passwords stored), scrubbed on GDPR Art. 17.
  - **Saved Payout Destinations Allowlist & 24h Security Quarantine (`SavedPayoutDestination`, `GET/POST /api/wallet/payout-destinations`, `DELETE .../[id]`, `src/server/payouts.ts`):** Stores IBAN/payout accounts encrypted with AES-256-GCM (`accountCiphertext` + Unicode `accountMask`), requires password step-up, quarantines every newly registered destination for **24 hours** (`availableAt`), blocks premature use fail-closed (`403 PAYOUT_DESTINATION_QUARANTINED` / `PAYOUT_DESTINATION_NOT_ALLOWLISTED`), and enforces anti-IDOR `404` on revocation.
- **5 Non-Redundant New Features (`0 EUR / 0 RU`):**
  - **RFC-6962 Chained Ledger Merkle Checkpoints & $O(\log N)$ Inclusion Proofs (`LedgerMerkleCheckpoint`, `GET /api/public/economy/merkle-checkpoint`, `GET /api/wallet/ledger/[entryId]/merkle-proof`):** Domain-separated SHA-256 Merkle tree (`0x00 || leaf`, `0x01 || left || right`) chained via `previousRootHash`, signed with Ed25519 + SHA-256, anti-IDOR `404` on personal proofs, and mathematically verified offline in browser WebCrypto (`verifyMerkleInclusionProofWebCrypto`).
  - **Watch-Only Cryptographic View Keys (`ruv_vk_...` SHA-256) & Public Zero-PII `/audit-view` Portal (`WatchOnlyViewKey`, `GET/POST/DELETE /api/security/view-keys`, `GET /api/v1/view-key/portfolio`, `src/app/audit-view/page.tsx`):** One-time secret token stored strictly as SHA-256 digest, stateless `Authorization: Bearer` API rejecting query-string tokens fail-closed with HTTP `400`, rate-limited, zero email/IBAN PII, signed with Ed25519 + SHA-256, verifiable offline in browser WebCrypto.
  - **Interactive Transparency & Zero-Trust Architecture Guide (`/guide`, `src/app/guide/page.tsx`, `PublicZeroTrustGuidePage`):** Visual bilingual blueprint of Ruvora's 4 value systems, `SERIALIZABLE -> RFC-6962 -> Ed25519 -> WebCrypto` pipeline, Anti-ATO defenses, and escrow/4-eyes governance with native monochrome SVG diagrams.
  - **Dedicated Universal Receipt Verifier (`/verify-receipt`, `src/app/verify-receipt/page.tsx`, `OfflineSha256VerifierCard`):** Drag & Drop `.json` dropzone, 1-click fragment permalinks (`#sha256=...&keyId=...`), full offline verification across all **10 Ruvora schemas** including live RFC-6962 $O(\log N)$ Merkle Proof verification.
  - **XSS-Safe Vector `.SVG` Chart Export & Presentation-Only Indicative Multi-Currency Selector (`EUR/USD/GBP/CHF`):** Client-side escaped `.SVG` chart export (`VectorChartSvgExportButton` on Wallet & Analytics) and `BigInt` presentation-only currency conversion (`IndicativeCurrencySelector` on `/economy` & `/explore`, canonical EUR minor-cent ledger strictly unchanged).
- **5 UI Clarity, Decluttering & Accessibility Upgrades:**
  - **Zero-CLS Top Reading Progress Bar (`#ruv-scroll-progress`):** Fixed `2px` Champagne Gold scroll bar on `/guide`, `/economy`, `/status`, `/privacy`, and `/terms` respecting `prefers-reduced-motion`.
  - **Persistent WCAG AAA High-Contrast (`html[data-contrast="high"]`) & `+12%` Large Typography (`html[data-font-scale="large"]`) Controls (`AccessibilityToggles`):** Mounted in `/app` topbar, desktop `PublicNav`, mobile nav drawer (`<= 1100px`), and `⌘K` V7.
  - **4-Cell Account Health Strip on `/app` Cockpit (`CockpitAccountHealthStrip`):** Compact real-time strip surfacing Security Posture (`0–100`), Ruvora Link Health (`0–100`), Withdrawal Guard status, and Ledger Integrity (`SUM = 0`).
  - **Live 3-in-1 Creative Visualizer (`/app/promote`):** Synchronized real-time `Story 9:16`, `Square Post 1:1`, and `Social OG 16:9` previews adapting to the active offer, editorial angle, and tracking link.
  - **Archival `@media print` Verification Cartouche (`ArchivalPrintCartouche`) + `⌘K` V7 & Conflict-Free Shortcuts (`G+G` `/guide`, `G+U` `/audit-view`):** Clean client-hydrated print headers with UTC timestamp & verification URL + 0 React hydration warnings and 0 duplicate key warnings.

### Verified checks on `feature/pass-22-zero-trust-merkle-viewkeys-ux` (2026-12-25)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 21`, `upgradeMigrations: 21`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 high/critical production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **33/33 files, 428/428 tests PASS** (including `tests/unit/pass22.test.ts` 5/5 and `tests/unit/i18n.test.ts` 6/6)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **25/25 files, 161/161 tests PASS** (including `tests/integration/pass22-zero-trust-merkle-viewkeys.test.ts` 6/6)
- `pnpm worker:once` — **PASS**
- `pnpm ops:preflight` — **PASS** (`21 migrations applied`, `Ledger balanced (netSum=0, unbalanced=0)`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass22-zero-trust-merkle-viewkeys-ux.spec.ts`) — **21/21 specs, 39/39 tests PASS** (0 failures, 0 console errors, strict `0px` horizontal overflow across `360px`–`1920px` desktop, tablet `768px`, and `390×844` mobile)
- Live French visual QA: 16 screenshots captured (`screenshots_v22/`) and visually inspected via `view_file`; 5 real defects caught, fixed, and re-verified (`<= 1100px` mobile drawer placement for `PublicNav` A11y pills + `.footer-links { flex-wrap: wrap }` eliminating `26px` mobile & `768px` tablet overflow, panel `h2` `clamp()` eliminating `51px` `/audit-view` mobile overflow, `ArchivalPrintCartouche` client-only `useEffect` timestamp eliminating SSR hydration mismatch, `${k}-${idx}` key fix for `G+G` chord in `KeyboardShortcutsModal`, and FR `"écritures"` localization + `.p22-viz-cta` `display: block` ellipsis truncation).

### 6u. Pass 23: Indistinguishable Canary Honeytokens, Forensic Export Watermarks, Admin IP/CIDR Allowlist, New-Device Step-Up, Safe-GET "Not Me" Lock, Proof of Liabilities Merkle-Sum Tree, Security Unlock `.ics`, Creator Performance Attestation, Event Prize Simulator, Campaign Pre-Flight & UX Clarity (`1` forward-only SQL migration #22, `67 -> 71` models, `0 EUR / 0 RU`)

- **Schema & Migration #22 (`prisma/migrations/202612250022_pass23_canary_watermarks_device_pol/migration.sql`):** Adds 4 Prisma models (`ForensicExportWatermark`, `TrustedDevice`, `DeviceStepUpChallenge`, `EmergencyActionToken`) plus `WatchOnlyViewKey.isCanary`/`canaryAutoFreeze`/`trippedCount`/`lastTrippedAt` and `User.adminAllowedCidrs`/`requireNewDeviceStepUp`. Verified clean + upgrade via `node scripts/verify-migrations.mjs` (`22/22`).
- **5 Bank-Grade Zero-Trust Security Hardening Additions:**
  - **Indistinguishable Canary Honeytokens (`WatchOnlyViewKey`):** Identical `ruv_vk_...` format; any presentation to `GET /api/v1/view-key/portfolio` returns a neutral HTTP `401 INVALID_VIEW_KEY` payload identical to invalid keys while firing silent alerts (`AuditLog` `CANARY_HONEYTOKEN_TRIPPED`, `Notification`, encrypted email `CANARY_HONEYTOKEN_TRIPPED`, Threat Radar counter) and optional Auto-Freeze Panic Lock (`suspended + economicHold` + 100% session revocation).
  - **Forensic Export Watermarks (`ForensicExportWatermark`):** Stamps unique `FWM-<12 hex>` `X-Ruvora-Watermark` headers + artifact SHA-256 across JSON/CSV/PDF/ZIP financial & audit exports; Admin MFA attribution lookup at `GET /api/admin/watermarks/lookup?code=FWM-...`.
  - **Admin IP/CIDR Allowlist & Anti-Self-Lockout Guard (`User.adminAllowedCidrs`):** Fail-closed `assertAdminIpAllowed` (`403 ADMIN_IP_NOT_ALLOWED` + Threat Radar tile `ADMIN_IP_BLOCKED`) enforced on 100% of `GET/POST/PATCH/DELETE /api/admin/*` routes; `GET/POST /api/admin/ip-allowlist` refuses any rule set excluding the admin's current IP with HTTP `422 ADMIN_CIDR_SELF_LOCKOUT`.
  - **New-Device Step-Up Challenge & Trusted Devices (`TrustedDevice`, `DeviceStepUpChallenge`, `/device-challenge`):** Requires a 6-digit SHA-256-hashed email OTP or TOTP code on unknown browser/network fingerprints (`loginInteractive` in `src/server/auth.ts`); 5 failed attempts automatically lock the challenge and revoke active sessions (`429 DEVICE_CHALLENGE_LOCKED`).
  - **Safe-GET "Not Me" Emergency Lock Link (`EmergencyActionToken`, `/security-alert/[token]`):** Embedded in 24h guard relaxation and brute-force burst security emails; `GET` is strictly 100% read-only (safe against automated email link scanners), while explicit `POST` executes Panic Lock and cancels any pending 24h relaxation (single-use).
- **5 Non-Redundant `0 EUR / 0 RU` Features:**
  - **Privacy-Preserving Proof of Liabilities Merkle-Sum Tree (`ruvora.pol_merkle_sum.v1`):** `BigInt` non-negative enforcement, zero PII or sibling member balances exposed; public root on `/economy` & `/status`, personal inclusion proof at `GET /api/wallet/proof-of-liabilities` verified offline in WebCrypto on `/verify-receipt` (11th verifiable schema).
  - **RFC 5545 Security & Withdrawal Guard Unlock Calendar (`.ics`):** `GET /api/wallet/guard/unlock.ics` covering pending 24h Banking Ratchet, 24h Saved Destination quarantine (`!dest.active`), and 60-min Anti-ATO cooldown with zero raw IBAN/PII.
  - **Signed Creator Performance Attestation (`ruvora.creator_performance_attestation.v1`):** `GET /api/creator/performance-attestation` (Ed25519 + SHA-256, `0 EUR / 0 RU / 0 PII`, 12th verifiable schema) mounted in `/app/creator?tab=monetization`.
  - **Public Sponsored Event Prize & Tier Simulator (`10,000 bps` `BigInt`):** Largest-remainder exact tier distribution (Top 1/3/10/25) + indicative multi-currency on `/events`.
  - **Advertiser Campaign Pre-Flight Readiness Score (`0–100`, 6 criteria):** Real-time checklist inside `/app/advertiser` `CampaignForm`.
- **5 UI Clarity, Ergonomics & Mobile Upgrades:**
  - **Customizable `/app` Cockpit (`Essentiel` vs `Complet`)** (`useSyncExternalStore` + `⌘K` V8 toggle).
  - **Sequential Prev/Next Navigation (`.seq-nav` + `Alt+←`/`Alt+→`)** on `/offers/[id]` & `/events/[slug]`.
  - **Live Merkle Freshness Pill (`#footer-merkle-pill`)** in `Footer` (acyclic leaf `src/components/pass23-footer-pill.tsx`).
  - **Smart `⌘K` V8 Entity Jumps (`@handle`, `FWM-...` for admins, `pol`, `canary`, `essentiel`) & Conflict-Free `G+M`** (`/app/creator?tab=monetization`), plus balanced **4×2** 8-tile Admin Threat Radar.
  - **Mobile Collapsible Form Sections & Safe-Area Sticky Save Bar (`.p23-sticky-save-bar`, `<= 640px`, `0px` overflow)** and full GDPR Art. 17/20 parity (**31 collections**).

### Verified checks on `feature/pass-23-canary-watermarks-pol-ux` (2026-12-25)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 22`, `upgradeMigrations: 22`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 high/critical production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **34/34 files, 432/432 tests PASS** (including `tests/unit/pass23.test.ts` 4/4 and `tests/unit/i18n.test.ts` 6/6)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **26/26 files, 170/170 tests PASS** (including `tests/integration/pass23-canary-watermarks-pol-device.test.ts` 9/9)
- `pnpm ops:preflight` — **PASS** (`22 migrations applied`, `Ledger balanced (netSum=0, unbalanced=0)`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass23-canary-watermarks-pol-ux.spec.ts`) — **22/22 specs, 42/42 tests PASS** (0 failures, 0 console errors, strict `0px` horizontal overflow across desktop & `390×844` mobile)
- Live French visual QA: 19 screenshots captured (`screenshots_v23/`) and visually inspected via `view_file`; 8 real contrast/layout polishes caught, fixed, and re-verified (canonical Obsidian dark `--amber`/`--ivory`/`--surface` tokens on `.p23-mono-chip`, gold active `.p23-cockpit-switch`, `#fecaca` Canary/Tripped pills, `padding-top: 112px` clearance under `PublicNav` for `/device-challenge` & `/security-alert/[token]`, centered 3-column `.seq-nav`, balanced `4×2` Threat Radar grid, mobile `clamp()` simulator heading, and "12 schemas" dropzone copy).

### 6v. Pass 24: Passkey-Only Sign-In Lock, Custom Sliding Idle Timeout (Admin 2h Cap), Pull-Based SIEM Exporters, Non-Destructive 2FA Drill, Live Staff Sessions Monitor, Member Consolidated Audit Pack, Unified Transparency Bundle, A/B Z-Test, Personal Muted Offers, Zero-SSRF URL Pre-Flight, Operator CLI & Zen Clarity UX (`1` forward-only SQL migration #23, `71 -> 72` models, `0 EUR / 0 RU`)

- **Schema & Migration #23 (`prisma/migrations/202612250023_pass24_passkey_lock_idle_muted/migration.sql`):** Adds 1 Prisma model (`MutedCampaign`) plus `User.passkeyOnlyLogin`, `User.sessionIdleTimeoutMinutes` (default `10080`), `User.mfaLastDrillAt`, and `Session.lastActiveAt`. Verified clean + upgrade via `node scripts/verify-migrations.mjs` (`23/23`).
- **5 Bank-Grade Zero-Trust Security Hardening Additions:**
  - **Passkey-Only Sign-In Lock (`User.passkeyOnlyLogin`, `GET/POST /api/security/passkey-lock`, `src/server/auth.ts`, `src/server/security/passkeys.ts`):** Requires `>= 1` active passkey (`400 PASSKEY_REQUIRED_FOR_LOCK`), rejects password sign-in with uniform zero-enumeration `401 INVALID_CREDENTIALS` (`AuditLog` `LOGIN_BLOCKED_PASSKEY_ONLY`), and prevents deleting the last remaining passkey while locked (`409 LAST_PASSKEY_LOCKED`).
  - **Custom Sliding Session Idle Timeout (`15m | 1h | 24h | 7d`, `Session.lastActiveAt`, `POST /api/security/session-idle`):** Enforces sliding inactivity expiration in `sessionFromToken` with throttled `lastActiveAt` touches (`60s`), while unconditionally capping every `ADMIN` session at `120 minutes` (`2h`) server-side regardless of user preference.
  - **Pull-Based Admin SIEM Exporters (`GET /api/admin/exports/audit.jsonl` & `.cef`):** Enforces Admin role, IP/CIDR allowlist, and unconditional fresh MFA; exports zero raw PII (pseudonymized `usr_...` actors, filtered details), escapes CEF control characters (`\`, `|`, `=`, `\r\n`), and stamps Ed25519 signature + `X-Ruvora-Watermark`.
  - **Non-Destructive 2FA Readiness Drill (`POST /api/security/mfa/drill`):** Strictly read-only verification of live 6-digit TOTP codes (`-1n` without advancing `lastAcceptedCounter`) or case-sensitive base64url recovery codes (without setting `consumedAt`), recording `User.mfaLastDrillAt` and `AuditLog` `MFA_DRILL_PASSED`.
  - **Live Active Staff Sessions Monitor & 4-Eyes Individual Revocation (`GET /api/admin/staff-sessions`, `POST /api/admin/staff-sessions/[id]/revoke`):** Surfaces live admin sessions (`120m` idle cap, Sudo MFA state) in `#admin-staff-sessions-monitor`, requires unconditional fresh MFA on revocation, enforces anti-self-revocation (`403 SELF_SESSION_REVOKE_FORBIDDEN`), and notifies the revoked peer admin.
- **7 Non-Redundant `0 EUR / 0 RU` Features & Ops Upgrades:**
  - **Member Consolidated Period Audit Pack (`GET /api/wallet/audit-pack.json` + `.pdf`):** 13th verifiable schema (`ruvora.member_audit_pack.v1`) computing exact `BigInt` opening + net delta = closing balance, RFC-6962 checkpoint ref, nested PoL Merkle-Sum proof, Ed25519 signature, and `X-Ruvora-Watermark`, paired with a binary `%PDF-1.4` archival export.
  - **Unified Public Transparency Bundle (`GET /api/public/transparency-bundle.json`):** 14th verifiable schema (`ruvora.transparency_bundle.v1`) combining operational status, ledger solvency, Merkle checkpoint, and PoL root in 1 Ed25519-signed zero-PII bundle mounted on `/status` and `/economy`.
  - **A/B Statistical Significance Z-Test (`95% / 99%`):** Pure deterministic two-tailed proportion Z-test (`evaluateAbSignificance`) mounted in `/app/advertiser?tab=analytics` (`AbSignificanceZTestCard`).
  - **Personal Muted Offers (`MutedCampaign`, `GET /api/opportunities/muted`, `POST/DELETE /api/opportunities/mute/[campaignId]`):** User-scoped offer muting across `/app/opportunities` with full GDPR Art. 17/20 parity (**32 collections**).
  - **`/verify-receipt` V2 & `#ruv-seal-cli-cmd`:** Adds _Paste Raw JSON_ tab alongside Drag & Drop across all **14 verifiable schemas**, plus 1-click copyable offline Node canonical SHA-256 CLI commands inside cryptographic seal modals.
  - **Stateless Zero-SSRF URL Pre-Flight Diagnostic (`POST /api/tools/url-preflight`):** Zero outbound network requests; scores HTTPS/public host/credentials/UTM/mobile hygiene (`0–100`) and blocks loopback/private/IPv6-mapped SSRF targets inside `/app/settings` and `CampaignForm`.
  - **Enhanced Admin Ops & Operator CLI (`pnpm security:audit-report`):** Adds `MailOutbox.failedByPurpose` template breakdown + selective retry (`POST /api/admin/ops-health/retry-mail-purpose`) and a zero-PII JSON operator security posture CLI (`scripts/security-audit-report.ts`).
- **3 Progressive-Disclosure Clarity & Ergonomics Upgrades:**
  - **Accessible `?` Glossary Tooltips (`HelpTip`):** Mounted on Passkey Lock, Consolidated Audit Pack / Merkle-Sum, RU vs EUR, Withdrawal Guard 24h Ratchet, SIEM/Watermark, and A/B Z-Test to keep screens uncluttered without filler prose.
  - **Zen Reading Mode (`[data-zen="true"]`) & Zero-CLS Floating Back-to-Top (`#ruv-back-top`):** Distraction-free `780px` reading mode and `prefers-reduced-motion`-aware scroll-to-top across `/guide`, `/economy`, `/privacy`, `/terms`, `/status`, `/verify-receipt`, and `/explore`.
  - **Zero-Reload Quick-Filter Pills & `⌘K` V9:** 1-click client filter pills (_All_, _A/B Test_, _New (7d)_, _Muted_) on `/app/opportunities` & `/explore` + `TOGGLE_ZEN_MODE`, Audit Pack, SIEM NDJSON, and A/B Z-Test commands in `⌘K` V9 with strict `0px` mobile overflow at `390px`.

### Verified checks on `feature/pass-24-passkey-lock-siem-audit-pack-zen-ux` (2026-12-26)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 23`, `upgradeMigrations: 23`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 high/critical production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **35/35 files, 437/437 tests PASS** (including `tests/unit/pass24.test.ts` 5/5 and `tests/unit/i18n.test.ts` 6/6)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **27/27 files, 177/177 tests PASS** (including `tests/integration/pass24-passkey-lock-siem-audit-pack.test.ts` 7/7; caught and fixed `idleCheck.expired` check in `sessionFromToken` during full regression run)
- `pnpm worker:once` — **PASS**
- `pnpm ops:preflight` — **PASS** (`23 migrations applied`, `Ledger balanced (netSum=0, unbalanced=0)`)
- `pnpm security:audit-report` — **PASS** (`ruvora.security_audit_report.v1`, `zeroPiiGuarantee: true`, `ledgerBalanced: true`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass24-passkey-lock-siem-zen-ux.spec.ts`) — **23/23 specs, 45/45 tests PASS** (0 failures, 0 console errors, strict `0px` horizontal overflow on desktop & `390×844` mobile; caught and fixed read-only Admin dashboard MFA gating on `listActiveStaffSessions` + `.status-hero > div { min-width: 0 }` mobile flex guard)
- Live French visual QA: 17 screenshots captured (`screenshots_v24/`) and visually inspected via `view_file`; 4 real visual polishes caught, fixed, and re-verified (`align="right"` on Passkey Lock `HelpTip` preventing right-edge clip, Obsidian border/padding on standalone `.p24-card` inputs/selects, `.p24-card h3.p24-card-title` specificity fix on `390px` mobile, and understated `button-secondary` style on Mute offer pills).

### 6w. Pass 25: Travel Vault Lock, Member IP/CIDR Allowlist, Structuring/Lookalike Shields, Selective Session Revocation, Blocked Domains & IDN Homoglyph Shield, Closure Pre-Flight, Cold Recovery Kit PDF, Guard Dry-Run, Backup Attestation & Staff Dossier 360, Batch/Anti-Rollback Verifier, Period Delta/Horizon Runway & Pro Tables Clarity UX (`1` forward-only SQL migration #24, `72 -> 73` models, `0 EUR / 0 RU`)

- **Schema & Migration #24 (`prisma/migrations/202612260024_pass25_travel_lock_member_ip_blocked_domains/migration.sql`):** Adds 1 Prisma model (`BlockedDomain`) plus `User.travelLockUntil`, `User.travelLockReason`, `User.travelLockLiftAt`, `User.memberAllowedCidrs` (`String[]`), `User.createdBlockedDomains`, and `WithdrawalGuard.maxSingleMinor`. Verified clean + upgrade via `node scripts/verify-migrations.mjs` (`24/24`).
- **5 Bank-Grade Zero-Trust Security Hardening Additions:**
  - **Travel / Vacation Read-Only Vault Lock (`User.travelLockUntil/Reason/LiftAt`, `GET/POST /api/security/travel-lock`, `POST /api/security/travel-lock/lift`):** Blocks fail-closed (`403 ACCOUNT_TRAVEL_LOCKED`) critical mutations (payouts, payout destinations, watch-only view keys, campaign funding, GDPR Art. 17 erasure) for `24h–336h`; early lift requires either a cancellable `12h` ratchet (`SCHEDULE_12H`/`CANCEL_LIFT`) or `IMMEDIATE_STRONG` verification (password + active Passkey + fresh TOTP MFA `< 15 min` verified on `Session.mfaVerifiedAt`).
  - **Personal Member IP / CIDR Allowlist (`User.memberAllowedCidrs`, `GET/POST /api/security/ip-allowlist`):** Enforces anti-self-lockout guard (`422 MEMBER_CIDR_SELF_LOCKOUT`), uniform zero-enumeration `401 INVALID_CREDENTIALS` on blocked login (`AuditLog` `MEMBER_IP_BLOCKED`), fail-closed `403 MEMBER_IP_NOT_ALLOWED` on authenticated API calls, and automatic clearing upon verified password reset (`redeemPasswordReset`).
  - **Withdrawal Structuring Shield (`3 / 60 min`, `429 WITHDRAWAL_STRUCTURING_BLOCKED` with durable audit outside rolled-back tx) + Per-Transaction Cap (`WithdrawalGuard.maxSingleMinor` under 24h banking ratchet) + First-Pay Lookalike Shield (NFKC + homoglyph folding + Levenshtein `<= 2`, `422 PAYOUT_LOOKALIKE_CONFIRM_REQUIRED` + `confirmLast4`):** Hardens payout flows and expands the Admin Threat Radar to **10 balanced tiles** (`withdrawalStructuringBlocks`, `memberIpBlocks`).
  - **Anti-IDOR Selective Session Revocation (`POST /api/security/sessions/revoke-selected`) & High-Risk Audit Filter (`GET /api/security/activity?severity=HIGH`):** Multi-select session checkboxes (excluding current session) in `/app/security?tab=sessions` + `All | High risk` pills in `/app/security?tab=audit`.
  - **Global Blocked Domains (`BlockedDomain`, `GET/POST/DELETE /api/admin/blocked-domains`) & Mixed-Script IDN Homoglyph Shield (pure RFC 3492 Punycode decoder in `src/server/security/pass25-primitives.ts`):** Fail-closed rejection (`DOMAIN_BLOCKED_BY_POLICY` / `SUSPICIOUS_IDN_HOMOGLYPH`) on campaign creation/funding, profile bio links, and stateless URL pre-flight (`POST /api/tools/url-preflight`).
- **6 Non-Redundant `0 EUR / 0 RU` Audit & Analytics Upgrades:**
  - **Read-Only Account Closure Pre-Flight (`GET /api/security/closure-check`, 0 DB writes):** Evaluates 6 deterministic readiness checks before GDPR Art. 17 erasure.
  - **Archival Offline Cold Recovery Kit (`GET /api/security/recovery-kit.pdf`):** Binary `%PDF-1.4` strictly zero-secret recovery reference stamped with `X-Ruvora-Watermark`.
  - **Read-Only Personal Withdrawal Guard Dry-Run Simulator (`POST /api/wallet/guard/simulate`, 0 DB writes):** Evaluates 8 real guard/ratchet/quarantine/structuring/lookalike rules without mutating state.
  - **Signed Backup & Schema Attestation (`GET /api/admin/backup-attestation.json`, 15th verifiable schema `ruvora.backup_attestation.v1`, zero-PII Ed25519) & Zero-Secret Staff User 360° Dossier (`GET /api/admin/users/[idOrHandle]/dossier.json` = 16th verifiable schema `ruvora.user_dossier_360.v1` + `.pdf` `%PDF-1.4`, Admin MFA + CIDR).**
  - **Offline Batch Multi-Artifact Verifier (`2–20 JSON`, 0 POSTs) & Checkpoint Anti-Rollback Comparator (`A -> B`, 6 chain checks) on `/verify-receipt` across all 16 verifiable schemas.**
  - **Wallet 30d Period-over-Period `N` vs `N-1` `BigInt` Delta (`GET /api/wallet/period-delta`, strict EUR/RU/XP separation) & Advertiser Multi-Horizon `7d | 30d | 90d` Burn-Rate / Escrow / Runway (`GET /api/analytics/advertiser?days=7|30|90`).**
- **4 Pro Tables, Focus & Clarity UX Upgrades (`src/app/styles/20-pass25-travel-audit-tables-ux.css`):**
  - **Sticky Opaque Table Headers (`.table-wrap--sticky` + `tabular-nums`) & Compact/Full Column Toggle (`TableCompactToggle`, `ruvora:table-compact`).**
  - **Contextual `Reset filters (N)` Chips (`FilterResetChip`)** (`/app/wallet`, `/app/opportunities`, `/explore`, `/admin?tab=audit`) **& Discreet `Unsaved changes` Guard (`UnsavedChangesPill` + `beforeunload`)** (`ProfileForm`, `CampaignForm`, `WithdrawalGuard`, `MemberIpAllowlist`).
  - **Double-Encoded Admin Queue SLA Aging Badges (`< 6h`, `6–24h`, `> 24h`) & Safe Keyboard `J / K` Navigation (`useQueueKeyboardNav`)** on `/admin?tab=moderation`.
  - **Command Palette `⌘K` V10** (clickable prefix chips `@sec`, `@wallet`, `@admin`, `@verify`, 5 recent pages `ruvora_recent_pages_v1`, Pass 25 shortcuts & `TOGGLE_TABLE_COMPACT`), strict `0px` mobile overflow at `390px`, and full GDPR Art. 17/20 parity (**33 collections**).

### Verified checks on `feature/pass-25-travel-lock-ip-shield-audit-clarity-ux` (2026-12-26)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 24`, `upgradeMigrations: 24`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 high/critical production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **36/36 files, 443/443 tests PASS** (including `tests/unit/pass25.test.ts` 6/6 and `tests/unit/i18n.test.ts` 6/6)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **28/28 files, 183/183 tests PASS** (including `tests/integration/pass25-travel-lock-ip-shield-audit-dossier.test.ts` 6/6)
- `pnpm worker:once` — **PASS**
- `pnpm ops:preflight` — **PASS** (`24 migrations applied`, `Ledger balanced (netSum=0, transactions=10, unbalanced=0)`)
- `pnpm security:audit-report` — **PASS** (`ruvora.security_audit_report.v1`, `zeroPiiGuarantee: true`, `ledgerBalanced: true`, `OPERATIONAL`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass25-travel-lock-audit-clarity-ux.spec.ts`) — **24/24 specs, 48/48 tests PASS** (0 failures, 0 unexpected console errors, strict `0px` horizontal overflow on desktop & `390×844` mobile)
- Live French visual QA: 17 screenshots captured (`screenshots_v25/`) and visually inspected via `view_file`; 3 real visual polishes caught, fixed, and re-verified (`.pill-row` / `.pill-btn` / `.is-active` styling on High-Risk filter pills in `pass14-workspace.tsx`, dropzone schema count updated `14 -> 16` in `src/i18n/pass22.ts` EN & FR, and localized daily burn-rate suffix `/j` vs `/d` in `src/components/growth.tsx`).

### 6x. Pass 26: Concurrent IP-Jump Anomaly Detector, Export Burst Shield, Ed25519 Key Pinning + RFC 9530 Content-Digest / Strong 64-Hex ETag (304), Signed Audit Chain Proof, Read-Only Policy Dry-Run Simulator, Zero-Upload Document Anchors, Dispute Archival PDF Transcripts, Saved Offer Private Notes, Agency Executive Digest, Event Pre-Flight Readiness, Operator CLIs & Calm UX (`1` forward-only SQL migration #25, `73 -> 74` models, `0 EUR / 0 RU`)

- **Schema & Migration #25 (`prisma/migrations/202612290025_pass26_ip_jump_document_anchors_saved_notes/migration.sql`):** Adds 1 Prisma model (`DocumentAnchor`) plus `Session.lastIpHash`, `Session.lastIpSeenAt`, and `SavedCampaign.privateNote`. Verified clean + upgrade via `node scripts/verify-migrations.mjs` (`25/25`).
- **5 Zero-Trust Security & Cryptographic Hardening Additions:**
  - **Concurrent IP-Jump Anomaly Detector (`< 15 min`, zero plaintext IP):** Hashes the normalized `/24` IPv4 or `/48` IPv6 prefix via HMAC-SHA256 (`Session.lastIpHash`, `lastIpSeenAt`); flags rapid subnet jumps inside `sessionFromToken` by emitting `RiskEvent("CONCURRENT_IP_JUMP")`, `AuditLog`, deduped `Notification("SECURITY_IP_JUMP", titleKey: "p26NotifIpJumpTitle", 1/60m)`, and Threat Radar telemetry.
  - **Export Burst Anomaly Shield (`10 exports / 10 min`, `429 EXPORT_BURST_BLOCKED`):** Rolling burst cap enforced inside `stampForensicWatermark` with durable blocked `AuditLog` + `RiskEvent` + 12th Admin Threat Radar tile (**balanced 4×3 = 12-tile Threat Radar**).
  - **Ed25519 SHA-256 Key Pinning + RFC 9530 `Content-Digest` & Strong 64-Hex `ETag` (`304 Not Modified`):** Exposes `publicKeyFingerprintSha256` on `/.well-known/ruvora-signing-key.json` and every Ed25519 signature block, adds `#pubkey-fp-copy` bar + offline key-pin input (`verify-key-pin-input`) in `/verify-receipt` and `CryptoSealInspectorModal`, and emits RFC 9530 `Content-Digest: sha-256=:...:` + deterministic 64-hex `ETag` (`304`) across all 5 public proof/status endpoints.
  - **Signed Audit Chain Proof (`GET /api/admin/audit/chain-proof.json`, 17th verifiable schema `ruvora.audit_chain_proof.v1`):** Zero-PII forward-chained SHA-256 hash proof over up to 100 recent `AuditLog` rows, Ed25519-signed and watermarked, verifiable offline in `/verify-receipt` and via `pnpm ledger:verify-receipt`.
  - **Read-Only Admin Security Policy Dry-Run Simulator (`POST /api/admin/security/policy-dry-run`, strictly 0 DB writes):** Evaluates blast radius across `BLOCK_DOMAIN`, `WITHDRAWAL_STRUCTURING`, `MEMBER_IP_ENFORCEMENT`, and `CIRCUIT_BREAKER_TRIP` with full EN/FR localized impact levels and findings.
- **6 Non-Redundant `0 EUR / 0 RU` Features & Autonomous Operator CLIs:**
  - **Zero-Upload Cryptographic Document Anchors (`DocumentAnchor` 74th model, 18th verifiable schema `ruvora.document_anchor.v1`):** 100% browser WebCrypto SHA-256 hashing (0 bytes uploaded), `GET/POST /api/security/document-anchors`, `DELETE /api/security/document-anchors/[id]`, `GET /api/security/document-anchors/[id]/certificate.json`, offline original local file byte-for-byte SHA-256 verification on `/verify-receipt`, and full GDPR Art. 17/20 parity (**33 collections**).
  - **Archival Dispute Transcript `%PDF-1.4` (`GET /api/disputes/[id]/transcript.pdf`):** Anti-IDOR (`404`), strict member copy redaction (`X-Ruvora-Internal-Redacted: true`, zero staff notes/risk score/reviewer IDs) vs full admin copy (`ADMIN_FULL`), watermarked, mounted on creator and admin dispute rows.
  - **Saved Offer Private Notes & OWASP CSV (`SavedCampaign.privateNote`, `PATCH /api/saved-campaigns/[campaignId]/note`, `GET /api/saved-campaigns/export.csv`):** Anti-IDOR user-scoped notes (max 300 chars) + OWASP formula-neutralized CSV export mounted in `/app/opportunities`.
  - **Agency Workspace Executive Multi-Campaign Digest (`GET /api/workspaces/[id]/executive-digest.pdf` & `.csv`):** Fail-closed `MANAGE_CAMPAIGNS` RBAC (`403` for `VIEWER`/unrelated), exact `BigInt` budget/escrow/spend/CPA/7d burn/runway, zero creator PII, watermarked, mounted in `/app/advertiser?tab=ops`.
  - **Sponsored Event Pre-Flight & Integrity Readiness (`POST /api/events/preflight`, score `0–100`, 0 DB writes):** Validates dates, exact `10,000 bps` tiers, EUR reserve coverage, URL Anti-SSRF/IDN/Blocked Domains, `>= 2` MFA approvers, and rules completeness inside `/app/event-studio?tab=create`.
  - **3 Autonomous Operator CLIs (`package.json`):** `pnpm security:self-test` (`6/6`), `pnpm ledger:verify-chain` (zero-sum ledger + chained Ed25519 Merkle checkpoints), and `pnpm ledger:verify-receipt <file.json> [--pin <64-hex>]`.
- **4 Calm UI, Decluttering, Pro Ergonomics & E2E Stability Upgrades (`src/app/styles/21-pass26-calm-headers-accordions-anchors.css`):**
  - **Progressive Compact Security Accordions (`<details>`) with Live Status Badges & `Compact view / Expand all` Toggle** on `/app/security`, plus server hydration of `activityEvents` and `documentAnchors` in `GET /api/security` and `state.loading && !state.data` guard eliminating mount-time 401 logout races.
  - **Calm Single-Row Action Headers with Auto-Closing `"Exports & Tools ▾"` Popover Menu** (`Escape` / outside-click close) on `/app/wallet`, `/app/security`, `/app/advertiser?tab=ops`, and `/admin?tab=audit`.
  - **Contextual Operational Safety Banner inside `AppShell` (`OperationalSafetyBanner`, zero-CLS):** Hydrated inside `GET /api/dashboard` (`safetyBanner`, zero extra fetch).
  - **Double-Encoded WCAG AAA Signal Glyphs (`.sig-glyph`: `●`/`▲`/`■`/`◆`) & Command Palette `⌘K` V11**, with strict `0px` horizontal overflow at `390px` mobile.

### Verified checks on `feature/pass-26-ip-jump-export-burst-pinning-anchors-calm-ux` (2026-12-29)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 25`, `upgradeMigrations: 25`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 high/critical production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **37/37 files, 451/451 tests PASS** (including `tests/unit/pass26.test.ts` 8/8 and `tests/unit/i18n.test.ts` 6/6)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **29/29 files, 192/192 tests PASS** (including `tests/integration/pass26-ip-jump-export-burst-anchors-digest.test.ts` 9/9 with real `pnpm ledger:verify-receipt --pin` CLI subprocess verification and exact 33-collection GDPR parity)
- `pnpm worker:once` — **PASS**
- `pnpm ops:preflight` — **PASS** (`25 migrations applied`, `Ledger balanced (netSum=0, unbalanced=0)`)
- `pnpm security:audit-report` — **PASS** (`ruvora.security_audit_report.v1`, `zeroPiiGuarantee: true`, `ledgerBalanced: true`)
- `pnpm security:self-test` — **PASS (6/6)**
- `pnpm ledger:verify-chain` — **PASS** (ledger balanced + chained Ed25519 Merkle checkpoints valid)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS (18/18 static pages)**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass26-ip-jump-anchors-calm-ux.spec.ts`) — **25/25 specs, 51/51 tests PASS** (0 failures, 0 console errors, strict `0px` horizontal overflow on desktop & `390×844` mobile)
- Live French visual QA: 13 screenshots captured (`screenshots_v26/`) and visually inspected via `view_file`; 4 real visual polishes caught, fixed, and re-verified (`button-secondary` styling on Document Anchor Delete + Executive Digest PDF/CSV hierarchy in `pass26-security-features-ux.tsx`, full-width single-row Saved Offers filter/CSV export layout in `campaigns.tsx`, EN/FR localization of Security Policy Dry-Run `impactLevel` and all 11 finding codes in `pass26.ts`, and `flex-wrap` + `white-space: nowrap` on `#pubkey-fp-copy` `keyId` badge for `390px` mobile).

### 6y. Pass 27: Persistent Canonical Ambient Stage & Obsidian Smoked Glass, Gallery Focus Mode (`Alt+B`), Decluttered Dashboards, Custom Threshold Alert Rules, Agency Campaign Team Notes, Signed 1-Page Weekly Executive Brief, Public Budget/Split Simulator & Safe Screen Share V2 (`1` forward-only SQL migration #26, `74 -> 76` models, `0 EUR / 0 RU`)

- **Schema & Migration #26 (`prisma/migrations/202612300026_pass27_alert_rules_campaign_team_notes/migration.sql`):** Adds 2 Prisma models (`UserAlertRule` 75th model and `CampaignTeamNote` 76th model) with relational indexes and cascade constraints. Verified clean + upgrade via `node scripts/verify-migrations.mjs` (`26/26`).
- **5 Luxury Premium UI, Visual Organization & Background Appreciation Upgrades (`src/app/styles/22-pass27-ambient-glass-gallery-ux.css`):**
  - **Persistent Canonical Ambient Stage (`WorkspaceAmbientStage`) & Obsidian Smoked Glass Surfaces:** Reuses exclusively the 3 canonical Ruvora WebP artworks (`VISUAL_ASSET_MANIFEST.md`: `/assets/orbs/ruvora-orb-960.webp` on `/app`, `/assets/hero/ruvora-flagship-1280.webp` on `/app/advertiser` & `/app/promote`, `/assets/events/ruvora-event-1280.webp` on `/app/events` & `/app/event-studio` via `resolveAmbientArtwork`) behind translucent smoked-glass surfaces (`backdrop-filter: blur(18px) saturate(124%)`), with strict opaque fallback on `html[data-contrast="high"]` (WCAG AAA) and `prefers-reduced-motion: reduce`, plus sticky-safe `.app-layout { overflow-x: clip; }` guaranteeing deterministic `0px` mobile overflow across all viewport resizes.
  - **Persistent Background Ambience Selector (`gallery` [default] / `balanced` / `minimal`):** Backed by `useSyncExternalStore` (`ruvora:bg-ambience`) + `html[data-ambience]`.
  - **Decluttered Single-Row Topbar:** Compact `32px` icon-only pills (`table-density-toggle`, `<AccessibilityToggles compact />`, `privacy-eye-toggle`, `shortcuts-help-btn`), auto-closing `Display & Ambience ▾` (`DisplayAmbiencePopover`), and non-wrapping `Open public profile ↗` pill.
  - **Luxury Gallery Spacing, Ultra-Slim `28px` 1-Line Dev Pill & Gallery Focus Mode (`Alt+B`):** Opens generous atmospheric margins (`html[data-gallery-focus="true"]`) to appreciate the canonical background artwork without clutter.
  - **Refined 4-System Smoked-Glass KPI Tiles (`min-height: 122px`):** Distinct `2px` colored top accent bar per permanently separated value system (EUR champagne, RU bronze, XP sage emerald, Event Points violet).
- **5 Non-Redundant `0 EUR / 0 RU` Features:**
  - **Custom Threshold Alert Rules (`UserAlertRule` 75th model):** 4 rule types (`CAMPAIGN_BUDGET_LOW`, `CLICKS_7D_THRESHOLD`, `CONVERSIONS_7D_THRESHOLD`, `EVENT_ENDING_SOON`), max 15/user, 24-hour anti-spam cooldown, `GET/POST /api/alert-rules`, `PATCH/DELETE /api/alert-rules/[id]`, batch evaluation inside `pnpm worker:once` (`evaluateAlertRulesBatch`), anti-IDOR `404`, Travel Vault Lock `403`, in-app & encrypted email alerts (`ALERT_RULE_TRIGGERED`), and full GDPR Art. 17/20 parity.
  - **Agency Campaign Team Notes (`CampaignTeamNote` 76th model):** Timestamped collaborative internal notes per campaign with single-pinned-note invariant, `GET/POST /api/campaigns/[id]/team-notes`, `PATCH/DELETE /api/campaigns/[id]/team-notes/[noteId]`, fail-closed workspace RBAC (`VIEW` for read, `MANAGE_CAMPAIGNS` for write/pin/delete → `403` for `VIEWER` & unrelated users), Travel Vault Lock `403`, workspace audit trail, and full GDPR Art. 17/20 parity.
  - **Signed 1-Page Weekly Executive Brief (`GET /api/dashboard/weekly-brief.json` & `.pdf`, 19th verifiable schema `ruvora.weekly_brief.v1`):** Exact `BigInt` 7d deltas & totals across all 4 permanently separated systems, top highlights, security posture snapshot, 3 next actions, strictly zero email PII, detached Ed25519 signature + SHA-256 + `X-Ruvora-Watermark` (enforcing Export Burst Shield), verifiable 100% offline in browser WebCrypto on `/verify-receipt` and via CLI `pnpm ledger:verify-receipt --pin`.
  - **Public Transparent Campaign Budget & Multi-Creator Split Simulator (`/economy#budget-split-simulator`, 0 DB writes):** Exact `BigInt` conservation (`Escrow = Spent + Refund`, `Spent = Margin + CreatorPool`), indicative equal-effort split per creator, and explicit `zeroGuaranteedWithoutValidation` notice.
  - **Safe Screen Share Mode (`Privacy Eye V2`, `Alt+P`):** Extends `Privacy Eye` via `maskSensitiveText(...)` to mask IP/CIDRs (`MemberIpAllowlistPanel`), saved IBAN masks (`WithdrawalGuardAndDestinationsPanel`), saved offer private notes (`SavedOfferPrivateNoteEditor`), and campaign team notes (`CampaignTeamNotesPanel`).
- **5 Existing Feature Upgrades & Targeted Decluttering:**
  - `/app` (`OverviewScreen`) reorganized with full-width `OverviewCockpit` above symmetrical 2-column Gallery Grid (`WeeklyExecutiveBriefCard` + `quick-profile` left, `OnboardingChecklistCard` right) preserving all E2E testids.
  - `/app/advertiser` (`AdvertiserCampaignsTab`) places the **Campaign List FIRST** above a collapsible smoked-glass `<details open data-testid="adv-tools-drawer">` (Templates, Reach Estimator & What-If) and mounts `CampaignTeamNotesPanel` on every `CampaignCard`.
  - `/app/wallet` groups cryptographic proof panels inside a collapsible smoked-glass `<details open data-testid="wallet-crypto-drawer">` and adds Weekly Brief `.pdf`/`.json` to `Exports & Tools ▾`.
  - `/app/security` upgrades `SecurityPostureCard` into a compact 1-row SVG score ring header with 5 inline check chips.
  - Command Palette `⌘K` V12 (`gallery`/`balanced`/`minimal`, `Alt+B`, Weekly Brief `.pdf`, Alert Rules, Budget Split Simulator), `Alt+B` documented in `?` shortcuts modal, and GDPR Art. 17/20 parity expanded to **35 collections**.

### Verified checks on `feature/pass-27-ambient-glass-gallery-ux-alerts-notes-brief` (2026-12-30)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 26`, `upgradeMigrations: 26`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 high/critical production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **38/38 files, 457/457 tests PASS** (including `tests/unit/pass27.test.ts` 6/6 and `tests/unit/i18n.test.ts` 6/6)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **30/30 files, 196/196 tests PASS** (including `tests/integration/pass27-alerts-team-notes-weekly-brief.test.ts` 4/4 with real `pnpm ledger:verify-receipt --pin` CLI verification and exact 35-collection GDPR parity)
- `pnpm worker:once` — **PASS** (`alertRulesEvaluated`, `alertRulesTriggered`, encrypted mail delivery verified)
- `pnpm ops:preflight` — **PASS** (`26 migrations applied`, `Ledger balanced (netSum=0, unbalanced=0)`)
- `pnpm security:audit-report` — **PASS** (`ruvora.security_audit_report.v1`, `zeroPiiGuarantee: true`, `ledgerBalanced: true`)
- `pnpm security:self-test` — **PASS (6/6)**
- `pnpm ledger:verify-chain` — **PASS** (ledger balanced + chained Ed25519 Merkle checkpoints valid)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS (DB-less production build)**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass27-ambient-glass-gallery-alerts-notes.spec.ts`) — **26/26 specs, 54/54 tests PASS** (0 failures, 0 console/page errors, deterministic `0px` horizontal overflow across desktop & `390×844` mobile)
- Live French visual QA: 14 screenshots captured (`screenshots_v27/`) and visually inspected via `view_file`; 5 real visual/responsive polishes caught, fixed, and re-verified (`OverviewCockpit` full-width above symmetrical `1fr 1fr` `.p27-overview-gallery-grid`, 100% French localization of `/economy` simulator eyebrow & zero-write badge via `p27BudgetSimEyebrow`/`p27BudgetSimZeroWriteBadge`, Obsidian Smoked Glass styling on `CampaignTeamNotesPanel` textarea, explicit `waitFor` before `390px` mobile captures, and sticky-safe `.app-layout { overflow-x: clip; }` + instant mobile snap without resize transition lag).

### 6z. Pass 28: Legitimate Revenue Streams (`0 RU / 0 XP`), Obsidian Smoked Glass Public Pages, `/@handle` Bento Luxe V3, Workspace Role Lens, Frost Intensity, Full-Screen Pitch Mode, Signed Deal Room Agreements, Automated UGC Pre-Check, Admin Revenue & Margin P&L Console, Recurring Scheduled Digests & Alert Rules V2 (`1` forward-only SQL migration #27, `76 -> 83` models, `22` verifiable schemas, `41` GDPR collections)

- **Schema & Migration #27 (`prisma/migrations/202612310027_pass28_revenue_storefront_boosts_dealroom/migration.sql`):** Adds 7 Prisma models (`WorkspaceSubscription` 77th, `CampaignFeaturedBoost` 78th, `CreatorStoreProduct` 79th, `CreatorStoreOrder` 80th, `CreatorSupportTip` 81st, `PriorityReviewPass` 82nd, `PartnershipAgreement` 83rd) plus `User.weeklyBriefDigestEnabled`, `User.weeklyBriefDigestLastSentAt`, and `UserAlertRule.triggerCount`. Verified clean + upgrade via `node scripts/verify-migrations.mjs` (`27/27`).
- **5 Legitimate Revenue Streams Strictly in Zero-Sum EUR Ledger (`0 RU / 0 XP / 0 Event Points`, visibly simulated in dev `isDemo: true`, fail-closed outside dev):**
  - **Advertiser & Agency SaaS Plans (`WorkspaceSubscription`, `GET/POST /api/workspaces/[id]/subscription`, `GET /api/workspaces/[id]/subscription/invoice.pdf`):** `STARTER` (`0 EUR`, 3 seats / 5 shortlists / 2 webhooks), `GROWTH` (`49 EUR`, 10 / 25 / 5), `AGENCY` (`149 EUR`, 50 / 100 / 10 + white-label `/reports/[token]`), real server-side quota enforcement (`workspaces.ts`, `shortlists.ts`, `integrations.ts`, `campaign-reports.ts`), `SAAS_SUBSCRIPTION_FEE` → `PLATFORM_REVENUE`, and watermarked `%PDF-1.4` invoice.
  - **Sponsored Featured Campaign Placements (`CampaignFeaturedBoost`, `POST /api/campaigns/[id]/featured-boost`):** `7d = 29 EUR` / `14d = 49 EUR` / `30d = 89 EUR` (`FEATURED_PLACEMENT_FEE` → `PLATFORM_REVENUE`), fail-closed `403` when campaign is not `ACTIVE`, transparent `Sponsored` / `Sponsorisé` badge, priority display on `/explore` & `/deals`, zero impact on activity validation.
  - **Creator Digital Products Storefront (`CreatorStoreProduct` & `CreatorStoreOrder`, `GET /api/public/profiles/[handle]/store`, `GET/POST /api/creator/store/products`, `PATCH/DELETE /api/creator/store/products/[id]`, `POST /api/store/products/[id]/purchase`, `GET /api/store/orders/[id]/receipt.json`):** Up to 12 products/creator with URL Anti-SSRF/IDN/BlockedDomain validation, exact `BigInt` **95% creator (`USER_PAYABLE`) / 5% platform (`PLATFORM_REVENUE`)** split (`CREATOR_STORE_SALE`), anti-self-purchase (`400`), Travel Lock (`403`), and detached Ed25519 **20th verifiable schema `ruvora.commerce_receipt.v1`**.
  - **Creator Direct Support & Tips (`CreatorSupportTip`, `POST /api/public/profiles/[handle]/support`, `PATCH /api/creator/support/[id]/visibility`, `GET /api/support/tips/[id]/receipt.json`):** Exact integer `2 EUR–500 EUR`, exact `BigInt` **95% / 5%** split (`CREATOR_SUPPORT_TIP`), anti-self-tip (`400`), creator visibility moderation, Travel Lock (`403`), and Ed25519 receipt `ruvora.commerce_receipt.v1`.
  - **Priority SLA Review Pass (`PriorityReviewPass`, `POST /api/campaigns/[id]/priority-review`, `POST /api/events/[id]/priority-review`):** `19 EUR` campaign / `39 EUR` event (`PRIORITY_REVIEW_FEE` → `PLATFORM_REVENUE`), surfaced at top of `/admin?tab=moderation` with **zero relaxation** of moderation criteria or 4-Eyes MFA dual approval.
- **5 Luxury UI & Visual Clarity Upgrades (`src/app/styles/23-pass28-public-glass-bento-monetization-pitch.css`):**
  - **Obsidian Smoked Glass & Canonical Ambient Stage on 6 Public Pages (`PublicAmbientStage`):** `/explore`, `/deals`, `/creators`, `/packs`, `/events`, `/economy` reusing exclusively the 3 canonical WebP artworks (`VISUAL_ASSET_MANIFEST.md`) with strict WCAG AAA opaque fallback (`html[data-contrast="high"]`).
  - **`/@handle` Bento Luxe V3 (`CreatorBentoStoreAndSupport`):** Clean Bento grid uniting digital storefront, direct support tips, social/custom links, and partnership availability with strict `0px` mobile overflow at `390px`.
  - **Workspace Role Lens (`WorkspaceRoleLensSwitch`):** `auto` / `creator` / `advertiser` / `all` focus filter across `AppShell` and `OverviewScreen`.
  - **Smoked-Glass Frost Intensity (`subtle` / `balanced` / `deep`):** Persistent selector inside `DisplayAmbiencePopover` (`html[data-frost]`).
  - **Full-Screen Pitch Mode (`PitchModeBar`):** Presentation mode on `/media-kit/[handle]` and `/reports/[token]` hiding `.public-header`/`.footer` cleanly with `Escape` exit.
- **6 New Business, Governance & Reliability Capabilities:**
  - **Deal Room — Signed Collaboration Agreement (`PartnershipAgreement` 83rd model, 21st verifiable schema `ruvora.partnership_agreement.v1`):** `GET/POST /api/creator/inquiries/[id]/agreement`, creator sign (`.../sign`), public brand counter-sign via single-use SHA-256 token (`POST /api/public/agreements/sign`), watermarked Ed25519 `.json` + `%PDF-1.4`.
  - **Automated UGC Deliverable Proof Pre-Check (`POST /api/deliverables/precheck`, 0 DB writes / 0 outbound SSRF):** Deterministic `0–100` score verifying platform detection, HTTPS/Anti-SSRF/IDN/BlockedDomain hygiene, and FR/EU/FTC `#ad` disclosure inside `AdvertiserCreatorsTab` (`UgcDeliverablePrecheckWidget`).
  - **Admin Revenue & Margin P&L Console (`/admin?tab=economy`, `GET /api/admin/economy/revenue-pnl?format=json|csv|signed`, 22nd verifiable schema `ruvora.revenue_pnl_report.v1`):** Zero-sum EUR ledger breakdown across all revenue streams, Ed25519 signed report + OWASP CSV + Admin MFA/CIDR + Export Burst Shield + stacked mobile cards (`<= 640px`).
  - **Recurring Automated Weekly Brief & Workspace Digest Delivery (`GET/PATCH /api/settings/digest-schedule`, `PATCH /api/workspaces/[id]/digest-schedule`):** Advisory-locked `pnpm worker:once` batch dispatching `SCHEDULED_WEEKLY_BRIEF` and `SCHEDULED_WORKSPACE_DIGEST` with 7-day idempotency guard.
  - **Alert Rules V2 Dry-Run Simulator (`POST /api/alerts/rules/[id]/dry-run`, 0 DB writes) & `triggerCount`:** Instant dry-run evaluation in `AlertRulesPanel`.
  - **41-Collection GDPR Art. 17/20 Parity, Command Palette `⌘K` V13 & `ReferralsScreen` Fetch Deduplication:** Full Art. 17 erasure/pseudonymization & Art. 20 export parity across all 41 collections, plus deduplicating `/api/referrals/funnel` between `ReferralsScreen` and `ReferralViralKitPanel` (fixing real `ReferralFunnelData` field mapping and eliminating mount-time logout `401` races).

### Verified checks on `feature/pass-28-revenue-streams-glass-public-bento-dealroom` (2027-01-01)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 27`, `upgradeMigrations: 27`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 high/critical production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **39/39 files, 466/466 tests PASS** (including `tests/unit/pass28.test.ts` 9/9 and `tests/unit/i18n.test.ts` 6/6)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **31/31 files, 204/204 tests PASS** (including `tests/integration/pass28-revenue-storefront-dealroom-pnl.test.ts` 8/8 with real `pnpm ledger:verify-receipt --pin` CLI verification across schemas #20–#22 and exact 41-collection GDPR parity)
- `pnpm worker:once` — **PASS** (mail delivery, rate-limit pruning, alert rule batch, and scheduled weekly digest batch verified)
- `pnpm ops:preflight` — **PASS** (`27 migrations applied`, `Ledger balanced (netSum=0, transactions=52, unbalanced=0)`)
- `pnpm security:audit-report` — **PASS** (`ruvora.security_audit_report.v1`, `zeroPiiGuarantee: true`, `ledgerBalanced: true`, `OPERATIONAL`)
- `pnpm security:self-test` — **PASS (6/6)**
- `pnpm ledger:verify-chain` — **PASS** (`balanced: true`, `netSumMinor: "0"`, `unbalancedTransactions: 0`, `chainValid: true`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS (DB-less production build, 18/18 static pages)**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass28-revenue-glass-bento-dealroom.spec.ts`) — **27/27 specs, 58/58 tests PASS** (0 failures, 0 console/page errors, deterministic `0px` horizontal overflow across desktop & `390×844` mobile)
- Live French visual QA: 14 screenshots captured (`screenshots_v28/`) and visually inspected via `view_file`; 4 real visual/responsive polishes caught, fixed, and re-verified (hiding `.public-header`/`.footer` in `html[data-pitch-mode="true"]`, high-specificity `.button-ghost` contrast on Obsidian surfaces, stacked mobile card layout for `.p28-pnl-table` at `<= 640px` with `data-label`, and WCAG AAA opaque fallbacks for all 6 public smoked-glass page classes & `/@handle` Bento Luxe V3).

### 6aa. Pass 29: Creator Pro Membership (`97/3`), Deal Room Partnership Escrow (`92/8`), Creator Directory Spotlight, 4-Eyes MFA Verified Brand KYB Seal, Annual `-17%` SaaS Billing, Public `/pricing` & Exact `BigInt` ROI Calculator, Storefront Promo Codes, Event Co-Hosts, Commerce Velocity Guard, Unified Public Smoked Glass, Luxury Theme Studio & Admin Revenue P&L V2 `.SVG` (`1` forward-only SQL migration #28, `83 -> 89` models, `23` verifiable schemas, `47` GDPR collections, `13`-tile Threat Radar)

- **Schema & Migration #28 (`prisma/migrations/202701020028_pass29_creator_pro_escrow_kyb_cohost_promo/migration.sql`):** Adds 6 Prisma models (`CreatorSubscription` 84th, `PartnershipEscrow` 85th, `CreatorSpotlightBoost` 86th, `WorkspaceVerifiedBadge` 87th, `StorePromoCode` 88th, `EventCoHost` 89th) plus `WorkspaceSubscription.billingCycle/whiteLabelTheme/hideRuvoraFooter` and `CreatorStoreOrder.promoCodeId/discountMinor/originalGrossMinor`. Verified clean + upgrade via `node scripts/verify-migrations.mjs` (`28/28`).
- **5 New Legitimate Monetization & Revenue Capabilities Strictly in Zero-Sum EUR Ledger (`0 RU / 0 XP / 0 Event Points`, visibly simulated in dev `isDemo: true`, fail-closed outside dev):**
  - **Creator Pro Membership (`CreatorSubscription`, `GET/POST /api/creator/subscription`, `GET /api/creator/subscription/invoice.pdf`):** `€19/mo` or `€190/yr` (`CREATOR_PRO_SUBSCRIPTION_FEE`), reduces store & support fee from 5% to **3% (97% creator payout)**, expands quotas to **50 storefront products** & **30 alert rules**, unlocks white-label Media Kit luxury themes + `hideRuvoraFooter`, and emits a watermarked `%PDF-1.4` invoice.
  - **Deal Room Partnership Escrow (`PartnershipEscrow`, `POST /api/deal-agreements/[id]/escrow/fund`, `POST /api/deal-escrows/[id]/deliverable|release|refund`, `GET /api/deal-escrows/[id]/receipt.json`):** `€50–€50,000` escrow funding (`DEAL_ESCROW_FUND`) strictly on `EXECUTED` agreements, UGC pre-check on submitted deliverable proof, atomic `SERIALIZABLE` **92% creator / 8% platform** settlement (`DEAL_ESCROW_FEE`) or 100% brand refund (`DEAL_ESCROW_REFUND`), and **23rd verifiable schema Ed25519 `ruvora.deal_escrow_settlement.v1`** verified offline via WebCrypto and real `pnpm ledger:verify-receipt --pin`.
  - **Creator Directory Spotlight Boost (`CreatorSpotlightBoost`, `GET/POST /api/creator/spotlight-boost`):** `7d = €15` / `14d = €25` / `30d = €45` (`CREATOR_SPOTLIGHT_FEE`), platform-wide cap of **max 6 active**, transparent `Sponsored` / `Sponsorisé` badge on `/creators`.
  - **Verified Brand / Agency KYB Seal (`WorkspaceVerifiedBadge`, `GET/POST /api/workspaces/[id]/kyb-badge`, `GET /api/admin/kyb-badges`, `POST /api/admin/kyb-badges/[id]/review`):** `€99/yr` escrow-backed corporate verification (`KYB_VERIFICATION_ESCROW_FUND`), strict **4-Eyes MFA** (2 independent administrators required for approval -> `KYB_VERIFICATION_FEE`), automatic 100% ledger refund (`KYB_VERIFICATION_REFUND`) on rejection, seal displayed on `/offers/[id]`, `/explore`, and `/events/[slug]`.
  - **Annual SaaS Billing Cycle (`-17%`, 2 months free):** `PRO €490/yr`, `AGENCY €1,490/yr`, `CREATOR_PRO €190/yr` across `/pricing`, `/app/advertiser?tab=ops`, and `/app/creator?tab=monetization`.
- **5 Luxury UI, Transparency & Clarity Upgrades (`src/app/styles/24-pass29-pricing-creatorpro-escrow-glass.css`):**
  - **Public `/pricing` Page (`PricingPageScreen`, `GET /api/public/pricing`):** Obsidian Smoked Glass plans catalog (Creators & Brands/Agencies, Monthly & Annual `-17%` segmented pills, zero-RU separation strip, à-la-carte transparent fee cards) + exact `BigInt` **Creator Pro ROI Break-Even Calculator** (100% EN/FR).
  - **Unified Obsidian Smoked Glass across Remaining 5 Public Pages:** Extended `PublicAmbientStage` & smoked glass panels with strict WCAG AAA opaque fallback to `/offers/[id]`, `/events/[slug]`, `/c/[handle]/[slug]`, `/status`, and `/guide`.
  - **White-Label & Luxury Theme Studio:** `obsidian_gold` / `ivory_gallery` / `nocturne_bronze` + `hideRuvoraFooter` applied cleanly on `/@handle`, `/media-kit/[handle]`, and `/reports/[token]`.
  - **Landing `/` Discreet Glass Quick-Jump Bar:** `Plans & Fees`, `4 Systems`, `Explore Live` pills without hero clutter.
  - **`/creators` Directory V3, Cockpit Plan Pill & `⌘K` V14:** URL-synced filters (`Creator Pro`, `Store Active`, `Sponsored`) + badges on `/creators`, discreet plan status pill (`cockpit-plan-status-pill`) in `/app`, and `⌘K` V14 Pass 29 shortcuts.
- **6 New Business, Security & Governance Capabilities:**
  - **Storefront Promo Codes (`StorePromoCode`, `GET/POST /api/creator/store/promos`, `PATCH/DELETE .../promos/[id]`, `GET /api/public/profiles/[handle]/store/validate-promo`):** `%` (5–80%) or fixed EUR discounts, atomic server-side usage cap, `€2.00` (`200n`) minimum floor, live discount preview on `/@handle`.
  - **Sponsored Event Co-Hosting (`EventCoHost`, `GET/POST /api/events/[id]/co-hosts`, `GET /api/creator/event-cohosts`, `POST /api/event-cohosts/[id]/respond`, `DELETE /api/event-cohosts/[id]`):** Up to 5 creator co-hosts per event, explicit accept/decline, official attribution strip on `/events/[slug]`, strictly `0` automatic payout.
  - **Commerce Velocity Guard & 13-Tile Admin Threat Radar:** `€2,000/24h` and `15 tx/1h` limits failing closed with `429 COMMERCE_VELOCITY_BLOCKED` and durable `AuditLog` written outside rolled-back transactions, surfaced as the **13th Threat Radar tile** (`commerceVelocityBlocks`).
  - **GDPR Art. 17 Active-Escrow Guard & 47-Collection Art. 20 Parity:** Fail-closed `409 ACTIVE_ESCROW_EXISTS` on Art. 17 erasure while a deal escrow is `FUNDED` or `DELIVERABLE_SUBMITTED`, and complete Art. 17/20 coverage across all **47 collections**.
  - **Admin Revenue & Margin P&L Console V2 (`.SVG` Chart):** Tracks all 10 revenue origins plus XSS-safe stacked `.SVG` export (`GET /api/admin/economy/revenue-pnl/chart.svg`) served with `Content-Security-Policy: sandbox` and forensic watermark.
  - **End-to-End Deal Room V2:** 5-step progress stepper (`Draft` -> `Creator Signed` -> `Executed` -> `Escrow Funded` -> `Settled 92/8`), deliverable UGC pre-check, and downloadable signed Ed25519 escrow receipt.

### Verified checks on `feature/pass-29-creator-pro-escrow-pricing-kyb-cohost-glass` (2027-01-02)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 28`, `upgradeMigrations: 28`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 high/critical production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **40/40 files, 473/473 tests PASS** (including `tests/unit/pass29.test.ts` 7/7 and `tests/unit/i18n.test.ts` 6/6)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **32/32 files, 212/212 tests PASS** (including `tests/integration/pass29-creatorpro-escrow-kyb-cohost-security.test.ts` 8/8 with real `pnpm ledger:verify-receipt --pin` CLI verification of 23rd schema `ruvora.deal_escrow_settlement.v1` and exact 47-collection GDPR parity)
- `pnpm worker:once` — **PASS** (mail delivery, rate-limit pruning, alert rule batch, and scheduled digests verified)
- `pnpm ops:preflight` — **PASS** (`28 migrations applied`, `Ledger balanced (netSum=0, transactions=101, unbalanced=0)`)
- `pnpm security:audit-report` — **PASS** (`ruvora.security_audit_report.v1`, `zeroPiiGuarantee: true`, `ledgerBalanced: true`, `OPERATIONAL`)
- `pnpm security:self-test` — **PASS (6/6)**
- `pnpm ledger:verify-chain` — **PASS** (`balanced: true`, `netSumMinor: "0"`, `unbalancedTransactions: 0`, `chainValid: true`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS (DB-less production build, 18/18 static pages)**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass29-pricing-creatorpro-escrow-kyb-cohost.spec.ts`) — **28/28 specs, 61/61 tests PASS** (0 failures, 0 console/page errors, deterministic `0px` horizontal overflow across desktop & `390×844` mobile)
- Live French visual QA: 14 screenshots captured (`screenshots_v29/`) and visually inspected via `view_file`; real visual & i18n polishes caught, fixed, and re-verified (added `padding-top: 108px` / `96px` mobile clearance under sticky `PublicNav` + luxury display H1 scale on `/pricing`, localized 100% of `/pricing` creator share, white-label summary, theme names, and brand tier labels to EN/FR, unified `.p29-seg-group`/`.p29-seg-btn` pill styling on the Advertiser Ops billing cycle toggle, aliased `.p29-cohost-strip`, and verified `0px` mobile overflow across all routes including `/@mira` storefront promo preview).

### 6ab. Pass 30: Creator Private Club, Storefront Bundles, Multi-Milestone Escrow, UGC Paid-Media Licenses (`92/8`), Sponsorship Booking Calendar, 4-Eyes Escrow Dispute Center, Annual Tax Summary Center, Confidential PIN Media Kit Links, Bilingual Deal Templates, Anti-Hijack Email Change, Bearer-Only REST API Keys, Terms Consent Ledger, Verifier V5 Audit Mode (`25` Schemas), Slide-Over Glass Drawers, Ambient Depth + `Alt+G` Peek & Floating Contextual Dock (`1` forward-only SQL migration #29, `89 -> 100` models, `25` verifiable schemas, `58` GDPR collections, `14`-tile Threat Radar, `12`-origin P&L)

- **Schema & Migration #29 (`prisma/migrations/202701020029_pass30_club_bundles_milestones_licenses_booking_security/migration.sql`):** Adds 11 Prisma models (`CreatorMembershipTier` 90th, `CreatorMembershipSubscription` 91st, `CreatorStoreBundle` 92nd, `PartnershipEscrowMilestone` 93rd, `UgcUsageRightsLicense` 94th, `CreatorBookingSlot` 95th, `DealEscrowDispute` 96th, `MediaKitAccessLink` 97th, `PendingEmailChange` 98th, `WorkspaceApiKey` 99th, `TermsConsentRecord` 100th) plus `CreatorStoreOrder.bundleId`. Verified clean + upgrade via `node scripts/verify-migrations.mjs` (`29/29`, `exactEconomicHistoryPreserved: true`).
- **4 New Monetization & Commerce Capabilities Strictly in Zero-Sum EUR Ledger (`0 RU / 0 XP / 0 Event Points`, visibly simulated in dev `isDemo: true`, fail-closed outside dev):**
  - **Creator Private Club (`CreatorMembershipTier`, `CreatorMembershipSubscription`):** Up to 3 monthly tiers (`€3–€199/mo`) with exclusive member resource links, exact `BigInt` **95/5 Standard** or **97/3 Creator Pro** split (`CREATOR_MEMBERSHIP_FEE`, 11th P&L origin), public join/cancel on `/@handle`, Ed25519 receipt `ruvora.commerce_receipt.v1`.
  - **Creator Storefront Bundles (`CreatorStoreBundle`):** Combine 2–5 active digital products with `15%–40%` off (`€2.00` floor, promo-code compatible), single atomic EUR checkout unlocking all delivery links.
  - **Multi-Milestone Deal Room Escrow (`PartnershipEscrowMilestone`):** Split funded escrow into 2–4 milestones with exact `BigInt` sum conservation (`SUM === escrow.grossMinor`), per-milestone deliverable submission + UGC pre-check and independent 92/8 release or 100% refund.
  - **UGC Paid-Media / Whitelisting Usage Rights Licenses (`UgcUsageRightsLicense`):** `30 / 90 / 365` days (`€25–€25,000`), exact `BigInt` **92% creator / 8% platform** (`UGC_USAGE_LICENSE_FEE`, 12th P&L origin), **24th verifiable schema Ed25519 `ruvora.ugc_usage_license.v1`** + `%PDF-1.4` certificate.
- **5 Operational, Accounting & Governance Capabilities (`0 EUR / 0 RU`):**
  - **Sponsorship Booking Calendar (`CreatorBookingSlot`):** Up to 20 open monthly slots displayed on `/@handle` & `/media-kit/[handle]`, creating pre-filled `BrandInquiry` records on brand booking.
  - **Deal Room Escrow Dispute Center (`DealEscrowDispute`):** Freezes settlement immediately, requires strict **4-Eyes MFA** (2 independent admins) for exact `BigInt` release/refund/custom-split (8% fee on creator share only, 0% on brand refund), blocks GDPR Art. 17 erasure (`409 ACTIVE_ESCROW_DISPUTE_EXISTS`).
  - **Unified Annual Accounting & Tax Summary Center (`/app/wallet?tab=tax`):** Exact `BigInt` 7-category annual breakdown, **25th verifiable schema Ed25519 `ruvora.annual_tax_summary.v1`**, `%PDF-1.4` annual statement, and `.ZIP` accounting pack (informational accounting extract, non-tax-advice disclaimer).
  - **Confidential Expirable Media Kit Links + Optional 6-Digit PIN (`MediaKitAccessLink`):** `/media-kit/[handle]?access=<token>` with rate-limited PIN unlock and zero raw visitor IP stored.
  - **Pre-Filled Bilingual Deal Room Agreement Templates (EN/FR):** 4 templates embedding French Law 2023-451 / FTC commercial disclosure language.
- **4 Zero-Trust Security & Audit Capabilities:**
  - **Anti-Hijack Email Change (`PendingEmailChange`):** Requires current password + fresh MFA, sends dual SHA-256 confirm (new email) & emergency cancel (old email) links via Safe-GET `/auth/email-change`, revokes other sessions, arms 60-min Anti-ATO payout cooldown via `EMAIL_CHANGED`, hydrated directly inside `GET /api/security`.
  - **Scoped Workspace Read-Only REST API Keys (`WorkspaceApiKey`):** `ruv_ak_...` (SHA-256 hashed, revealed once), Bearer-only `GET /api/v1/workspace/data` rejecting `?key=` with `400`, strict read-only scopes + optional CIDR allowlist, emits `API_KEY_ANOMALY` -> **14th Admin Threat Radar tile** (`apiKeyAnomalies`).
  - **Immutable Versioned Commercial Terms Consent Ledger (`TermsConsentRecord`):** Append-only version + SHA-256 record auto-logged on commercial upgrades/purchases, integrated into **58-collection** GDPR Art. 17/20 parity.
  - **Offline Verifier `/verify-receipt` V5 Audit Mode:** Supports all **25 cryptographic schemas**, schema filter pill, verification audit `.json` export, print sheet, and `pnpm ledger:verify-receipt --pin` CLI parity.
- **3 Luxury UI & Ergonomics Upgrades (`src/app/styles/25-pass30-slideover-dock-club-tax-depth.css`):**
  - **Slide-Over Obsidian Glass Drawers (`SlideOverGlassDrawer`):** Reclaims vertical space across Creator & Advertiser studios.
  - **Ambient Background Depth Control (`subtle | cinema | gallery`) + `Alt+G` Pure Background Peek Shortcut:** Showcases the canonical artwork cleanly with strict opaque fallback in `html[data-contrast="high"]`.
  - **Floating Contextual Dock (`/@handle` & `/pricing`) + `⌘K` V15:** Hidden in Pitch Mode, `0px` overflow at `390×844` mobile, `@club`/`@tax`/`@licenses`/`@keys`/`@booking` quick jumps.

### Verified checks on `feature/pass-30-club-bundles-milestones-licenses-booking-tax-security-ux` (2027-01-02)

- `node scripts/verify-migrations.mjs` — **PASS** (`cleanMigrations: 29`, `upgradeMigrations: 29`, `exactEconomicHistoryPreserved: true`)
- `pnpm format:check` — **PASS**
- `pnpm lint` (`eslint . --max-warnings 0`) — **PASS (0 warnings, 0 errors)**
- `pnpm typecheck` (`prisma generate && next typegen && tsc --noEmit`) — **PASS**
- `pnpm audit --prod --audit-level=high` — **PASS (0 high/critical production vulnerabilities)**
- `APP_URL=http://localhost:3000 pnpm test` (Vitest unit + provider contracts) — **41/41 files, 481/481 tests PASS** (including `tests/unit/pass30.test.ts` 8/8 and `tests/unit/i18n.test.ts` 6/6)
- `DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration` (isolated PostgreSQL 18.4 `ruvora_test`) — **33/33 files, 219/219 tests PASS** (including `tests/integration/pass30-club-bundles-milestones-licenses-booking-security.test.ts` 7/7 with real `pnpm ledger:verify-receipt --pin` CLI verification of schemas #24–#25 and exact 58-collection GDPR parity)
- `pnpm worker:once` — **PASS** (16 mail delivered, 28 rate limits pruned)
- `pnpm ops:preflight` — **PASS** (`29 migrations applied`, `Ledger balanced (netSum=0, transactions=136, unbalanced=0)`)
- `pnpm security:audit-report` — **PASS** (`ruvora.security_audit_report.v1`, `zeroPiiGuarantee: true`, `ledgerBalanced: true`, `OPERATIONAL`)
- `pnpm security:self-test` — **PASS (6/6)**
- `pnpm ledger:verify-chain` — **PASS** (`balanced: true`, `netSumMinor: "0"`, `transactionsCount: 136`, `entriesCount: 295`, `unbalancedTransactions: 0`, `chainValid: true`)
- `DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build` — **PASS (DB-less production build, 19/19 static pages)**
- Playwright E2E (`tests/e2e/*.spec.ts`, including `pass30-club-bundles-milestones-licenses-tax-security.spec.ts`) — **29/29 specs, 64/64 tests PASS** (0 failures, 0 console/page errors, deterministic `0px` horizontal overflow across desktop & `390×844` mobile)
- Live French visual QA: 15 screenshots captured (`screenshots_v30/`) and visually inspected via `view_file`; 6 real visual/UX/i18n/race polishes caught, fixed, and re-verified (stripped duplicate `+ ` prefix on 6 drawer buttons using `<Plus />`, localized booking slot status badges & `/ mois` & non-wrapping `90 j` badge, switched Verifier V5 tax/P&L conservation pill from event-reserve copy to `verifierV5ExactSumOk`, fixed stretched submit button in `AntiHijackEmailChangePanel`, hydrated `pendingEmailChange` & `termsConsents` inside `GET /api/security` to eliminate logout-race `401`s, and removed `"packs"` collision from `p30-creator-club` `⌘K` keywords).

---

## 7. Remaining Launch Gates (Do Not Claim Production Readiness Before Completion)

1. **External live provider credentials & end-to-end live sandbox/production verification:** Configure and test with live external keys `STRIPE_SECRET_KEY` / Stripe Connect payouts / chargeback webhooks, live `RESEND_API_KEY` + verified sender domain (`EMAIL_FROM`), S3-compatible object storage for evidence attachments, and externally audited audience/conversion integrations where required (contract tests and `pnpm ops:preflight` are implemented locally; live vendor credentials remain a deployment gate).
2. **Target cloud infrastructure & operational drills:** Execute target cloud/Abacus deployment smoke tests, HTTPS/reverse-proxy cookie/origin validation, scheduled `pnpm worker:once` monitoring/alerting, and database backup + restore drills (local Docker `migration` + `runner` image build/boot is verified).
3. **Compliance, legal & security assurance:** Complete jurisdictional tax/VAT/invoicing legal review (covering SaaS, Creator Pro, Private Club, Storefront Bundles, UGC Licenses, Deal Room escrow, storefront, tips, and KYB verification), real KYC/KYB verification vendor onboarding, age/geo controls, privacy/retention documentation, load testing, and an independent third-party penetration test.
4. **Testing rules:** Keep new tests strictly under `tests/**/*.test.ts`; run integration suites sequentially against an explicit `*_test` database; never capture screenshots/traces while TOTP secrets or recovery codes are rendered; never reset TOTP replay counters to pass tests.
