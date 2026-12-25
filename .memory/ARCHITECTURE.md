# Ruvora — Architecture & Registre Anti-Doublon (`.memory/ARCHITECTURE.md`)

> Consulter ce registre **avant toute création** de modèle Prisma, route API, service serveur, composant UI, helper `src/lib/` ou dictionnaire i18n afin de réutiliser l'existant.

## 1. Stack technique vérifiée (`package.json`)

- **Framework & UI** : Next.js `16.4.6` (App Router, Turbopack, standalone), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + feuilles CSS modulaires (`src/app/styles/01..17`), `lucide-react` `^0.577.0`.
- **Données & validation** : PostgreSQL `18` (`embedded-postgres` `18.4` en dev local), Prisma `7.10.1` + `@prisma/adapter-pg` `7.10.1` + `pg` `^8.16.3`, Zod `^4.6.7`, Sharp `^0.35.5` (traitement avatars/images).
- **Qualité & tests** : Vitest `5.1.1` (unit + intégration), Playwright `1.63.0` (E2E Chromium, surcharge optionnelle `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`), ESLint `9.39.5`, Prettier `3.9.6`.
- **Runtime & package manager** : `pnpm@11.19.0`, cible CI/prod `Node >=24 <25` (VM Cloud Antigravity actuellement sur Node `22.23.5`).
- **Architecture** : monolithe modulaire sans Redis (PostgreSQL gère aussi les `RateLimit`, le `MailOutbox`, le `WebhookEvent` inbox et les verrous consultatifs `pg_try_advisory_lock`).

## 2. Arborescence commentée

```text
prisma/
  schema.prisma                    # 67 modèles, 8 enums (+ PasswordHistory, WithdrawalGuard, SavedPayoutDestination, WatchOnlyViewKey, LedgerMerkleCheckpoint)
  migrations/202609130001..0021/   # 21 migrations SQL forward-only (ne jamais utiliser db push)
src/
  proxy.ts                         # Middleware/Proxy Next 16 (CSP + report-to/Reporting-Endpoints, COOP/CORP, Permissions-Policy, locale)
  domains/
    economy/                       # Calculs déterministes purs sans DB (activity, attribution, distribution,
                                   #   event-settlement, events, ledger, margin, referrals, reward-units, shared)
    policy/                        # Règles d'éligibilité versionnées (index.ts)
  server/                          # Services métier, auth, DB transactions, API dispatcher (56 modules + 2 sous-dossiers)
    providers/                     # adapters, conversions, email (incl. ACCOUNT_PANIC_LOCKED + anti-phishing ap1:), payments
    security/                      # approvals, crypto (AES-256-GCM + rotation), ed25519 (RFC 8410 detached signatures),
                                   #   email, mfa (incl. lockAdminMfaSession), pass22-primitives (acyclic anti-phishing/UA/FIFO/pwd-history/mask),
                                   #   passkeys (incl. renameUserPasskey + signCount), password (incl. assertPasswordNotCompromised), totp, webhook-signature
  app/
    .well-known/                   # ruvora-signing-key.json (Ed25519 SPKI/PEM public key) & security.txt (RFC 9116)
    api/                           # Routes dédiées (v1/view-key/portfolio, security/csp-report, accounting/monthly-zip, campaigns/[id]/campaign-kit-zip,
                                   #   events/[slug]/event-kit-zip, avatars, profile/avatar, PDFs, ZIP, evidence, SSE, ready, webhooks)
                                   #   + dispatcher principal src/app/api/[...path]/route.ts (GET/POST/PATCH/DELETE) -> src/server/api.ts
    styles/                        # 01-foundation-landing .. 17-pass22-merkle-guard-a11y.css (globals.css)
    (pages publiques)              # /, /[handle], /guide, /verify-receipt, /audit-view, /status, /economy, /privacy, /terms, /packs, /creators,
                                   #   /media-kit/[handle], /reports/[token], /explore, /deals, /offers/[id], /events, /events/[slug], /c/[handle]/[slug],
                                   #   /go/[slug], /go-card/[slug], /r/[handle], /share-card/[kind]/[slug],
                                   #   /embed/[handle], /embed/c/[handle]/[slug], /embed/offer/[handle]/[campaignId],
                                   #   /robots.ts, /sitemap.ts, /manifest.ts
    (pages auth/app)               # /login, /register, /onboarding, /verify-email, /forgot-password, /reset-password,
                                   #   /app/[[...section]], /app/event-studio, /app/referrals, /app/security, /admin
  components/                      # Composants client modulaires (+ sous-dossiers promote/, creator/, advertiser/, admin/)
  lib/                             # Helpers partagés (client/serveur) — voir registre ci-dessous
  i18n/                            # messages.ts + pass02..pass22.ts + errors.ts + provider.tsx (parité EN/FR)
scripts/                           # CLI ops, DB locale, seed, worker, vérif migrations, preflight, bootstrap admin
tests/
  unit/                            # 33 fichiers · 428 tests (sans DB)
  integration/                     # 25 fichiers · 161 tests (PostgreSQL isolé *_test)
  e2e/                             # 21 specs · 39 parcours Playwright Chromium
```

## 3. Registre Anti-Doublon des modules existants

### A. Services serveur (`src/server/`)

| Domaine                    | Fichiers existants                                                                                                                                                                                                                                                                                                                      | Responsabilité clé                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Core & API**             | `api.ts`, `db.ts`, `environment.ts`, `errors.ts`, `logger.ts`, `validation.ts`, `views.ts`                                                                                                                                                                                                                                              | Dispatcher `/api/*` (`GET/POST/PATCH/DELETE` avec `assertOrigin`, `Cache-Control: no-store, private`, `X-Content-Type-Options: nosniff`, `CORP: same-origin`, `X-Ruvora-Signature-Ed25519`), `atomic()` `SERIALIZABLE` + retries + `withAdvisoryLock`, guards env fail-closed + `appOrigin()` canonique, Anti-SSRF IPv4/IPv6 + IPv4-mapped hex (`validation.ts`), projections dashboard/cockpit (`cockpit.healthStrip` 4 cellules)                                                                                                                                                             |
| **Auth & Sécurité**        | `auth.ts`, `gdpr.ts`, `risk.ts`, `security/*` (incl. `ed25519.ts`, `pass22-primitives.ts`), `pass17.ts`, `pass19.ts`, `pass20.ts`, `pass21.ts`, `pass22.ts`                                                                                                                                                                             | Sessions SHA-256 + **plafond simultané FIFO (`1..10`) & liaison stricte User-Agent (`SESSION_UA_MISMATCH_REVOKED`)**, scrypt2 + denylist locale + **historique HMAC-SHA256 5 derniers mots de passe (`PASSWORD_RECENTLY_USED`)**, **phrase anti-phishing AES-256-GCM (`ap1:`)** injectée dans les e-mails de sécurité, **clés Watch-Only (`ruv_vk_...` SHA-256) & API Bearer zéro-PII `/api/v1/view-key/portfolio`**, Panic Lock 1-clic, Sudo MFA Lock, Signatures Ed25519 détachées, Passkeys WebAuthn, rotation AES-256-GCM, Radar Menaces Admin 24h/7j, RGPD Art. 17/20 V2 (29 collections) |
| **Économie & Ledger**      | `ledger.ts`, `rules.ts`, `distributions.ts`, `payouts.ts`, `disputes.ts`, `evidence.ts`, `pass17.ts`, `pass18.ts`, `pass19.ts`, `pass20.ts`, `pass21.ts`, `pass22.ts`                                                                                                                                                                   | Postings double-entrée à somme nulle, **Checkpoints Merkle chaînés RFC-6962 & Preuves d'Inclusion $O(\log N)$ (`getOrCreatePublicMerkleCheckpoint`, `exportLedgerEntryMerkleProof`)**, règles versionnées, preview/finalisation distributions + Margin Governor, **retraits KYC + Anti-ATO 60 min + Disjoncteur Global (`503`) + Garde-Fou Retrait & Verrou Bancaire 24 h (`WITHDRAWAL_GUARD_BLOCKED`) + Destinations Enregistrées & Quarantaine 24 h (`PAYOUT_DESTINATION_QUARANTINED`)**, litiges, archives `.ZIP`, **10 artefacts signés Ed25519 + SHA-256**                                |
| **Campagnes & Annonceurs** | `campaigns.ts`, `campaign-eligibility.ts`, `campaign-reports.ts`, `activities.ts`, `directory-ugc.ts`, `shortlists.ts`, `workspaces.ts`, `integrations.ts`, `webhooks.ts`, `analytics.ts`, `pass15.ts`, `pass18.ts`, `pass19.ts`                                                                                                        | CRUD/financement/validation campagnes (+ alertes `CAMPAIGN_MATCH`), Rapports clients révocables SHA-256, Annuaire Créateurs V2, livrables & threads UGC, Shortlists & Templates Pro, workspaces agences (export CSV d'audit d'espace signé SHA-256 fail-closed `OWNER_ONLY`), webhooks HMAC, analytics ROI + Budget Pacing + Cohortes, Kit Campagne `.ZIP`                                                                                                                                                                                                                                     |
| **Créateurs & Croissance** | `profiles.ts`, `avatars.ts`, `attribution.ts`, `referrals.ts`, `promo-codes.ts`, `quests.ts`, `social-promote.ts`, `explore.ts`, `offers.ts`, `collections.ts`, `audience-capture.ts`, `audience-verify.ts`, `retention.ts`, `saved-campaigns.ts`, `brand-inquiries.ts`, `goals.ts`, `pass15.ts`, `pass16.ts`, `pass17.ts`, `pass18.ts` | Profils `/@handle` + Spotlight + Rate Card + Disponibilité Partenariats (`OPEN/LIMITED/BOOKED`), télémétrie Bio Link Clicks V2, vCard `.vcf` RFC 6350, Calendrier éditorial V2 `.ics`, jeton Bio HMAC-SHA256 Zero-OAuth, Annuaires `/creators`, `/packs`, `/explore`, `/deals`, widget `/embed/[handle]` configurable, Trust Center `/economy` + `/verify-receipt` Drag & Drop + Vérificateur WebCrypto **SHA-256 + Ed25519 + Merkle $O(\log N)$ (10 schémas)**, CRM                                                                                                                           |
| **Événements & Médias**    | `events.ts`, `event-settlement.ts`, `notifications.ts`, `ops-health.ts`, `pdf.ts`, `export.ts`, `share-card.tsx`, `pass15.ts`, `pass19.ts`, `pass20.ts`, `pass21.ts`                                                                                                                                                                    | Événements sponsorisés & settlement + `.ics` + CSV + Kit Événement `.ZIP`, notifications DB + SSE, santé ops admin & statut opérationnel public zéro-PII (`/status`, `withdrawalsPaused` + `ed25519KeyId` + signature Ed25519), génération PDF `%PDF-1.4`, `csvCell` canonique anti-injection, Satori PNG                                                                                                                                                                                                                                                                                      |

### B. Helpers partagés (`src/lib/`)

`api.ts`, `budget-alerts.ts`, `campaign-templates.ts`, `collections.ts`, `command-palette.ts` (**`⌘K` V7** incluant `/guide`, `/audit-view`, `/verify-receipt`, `TOGGLE_HIGH_CONTRAST`, `TOGGLE_FONT_SCALE`), `hooks.ts`, `ics.ts`, `navigation.ts`, `notification-prefs.ts`, `pass13.ts`, `pass14.ts`, `pass15.ts`, `pass16.ts`, `pass17.ts`, `pass18.ts` (`inspectVerifiableJsonArtifact` étendu aux **10 schémas** incluant Merkle Checkpoint, Merkle Proof $O(\log N)$ et View Key Portfolio), `pass19.ts`, `pass20.ts`, `pass21.ts`, `pass22.ts` (schémas Zod Pass 22, logique Garde-Fou & Verrou 24 h + fenêtre UTC minuit, `verifyMerkleInclusionProofWebCrypto` RFC-6962, permaliens fragment `#sha256=...`, conversion multi-devises indicative `BigInt`, générateur `.SVG` XSS-safe, store externe A11y AAA & `+12%`), `preflight.ts`, `qr.ts`, `retention.ts`, `seo.ts`, `share-recovery.ts`, `smart-routing.ts`, `social-channels.ts`, `social-preview.ts`, `types.ts`, `video-scripts.ts`, `zip.ts`.

### C. Composants UI clés (`src/components/`)

- **Shell & transverses** : `ui.tsx` (`PublicNav` `Découvrir ▾` incluant `/guide`, `/verify-receipt`, `/audit-view` + `AccessibilityToggles` desktop/tiroir mobile + `Footer`), `pass22-a11y-chrome.tsx` (`ReadingProgressBar` `#ruv-scroll-progress`, `AccessibilityToggles` WCAG AAA & `+12%`, `ArchivalPrintCartouche` `@media print`), `pass22-security-merkle-ux.tsx` (`Pass22SecurityZeroTrustPanels`, `WithdrawalGuardAndDestinationsPanel`, `LedgerMerkleCheckpointCard`, `VectorChartSvgExportButton`, `IndicativeCurrencySelector`, `CockpitAccountHealthStrip`, `LiveThreeInOneCreativeVisualizer`, `PublicAuditViewPortalPage`, `PublicZeroTrustGuidePage`, `PublicVerifyReceiptPage`), `workspace-ui.tsx`, `pass17-visual-ux.tsx`, `pass18-clarity-crypto.tsx` (`OfflineSha256VerifierCard` Drag & Drop + permaliens + 10 schémas + Merkle WebCrypto), `pass19-ops-proofs-analytics.tsx`, `pass20-security-status-ux.tsx`, `pass21-security-trust-ux.tsx`, `app-context.tsx`, `toast.tsx`, `notifications-bell.tsx`, `pwa-mobile.tsx`, `pass10-command-palette.tsx` (`⌘K` V7), `pass13-shortcuts.tsx` (`G+G`, `G+U`, `G+T/L/Y/R`).
- **Pages publiques** : `landing.tsx`, `public-pages.tsx`, `pass07-explore.tsx` (+ `IndicativeCurrencySelector`), `pass12-deals.tsx`, `pass08-viral.tsx`, `pass09-collections.tsx`, `pass12-visibility.tsx`, `pass13-creator.tsx`, `pass14-public.tsx`, `pass15-public.tsx` (+ `ReadingProgressBar`, `LedgerMerkleCheckpointCard`, `IndicativeCurrencySelector`), `pass16-clarity.tsx`.
- **Workspace authentifié** : `auth.tsx`, `dashboard.tsx` (`AccessibilityToggles`, `CockpitAccountHealthStrip`, liens `Merkle .JSON` sur chaque écriture Wallet), `creator/*`, `pass04-creator.tsx`, `pass05-creator.tsx` (`WithdrawalGuardAndDestinationsPanel`), `pass12-cockpit.tsx`, `pass14-workspace.tsx`, `pass15-workspace.tsx`, `pass13-wallet-events.tsx` (`VectorChartSvgExportButton`), `pass13-advertiser.tsx`, `profile-editor.tsx`, `profile-modules.tsx`, `security.tsx` (`Pass22SecurityZeroTrustPanels` réparti sur `auth`, `sessions`, `audit`), `pass05-security-admin.tsx`, `pass05-advertiser.tsx`, `campaigns.tsx`, `advertiser/*`, `pass10-advertiser-pro.tsx`, `pass06-promote.tsx`, `promote/*` (`LiveThreeInOneCreativeVisualizer`), `event-studio.tsx`, `growth.tsx` (`VectorChartSvgExportButton`), `admin.tsx`, `admin/*`, `admin-pass02.tsx`, `pass11-admin-ops.tsx`.

### D. Contrats API & BDD principaux

- **BDD (`prisma/schema.prisma`)** : 67 modèles, 21 migrations SQL (`202612250021_pass22_zero_trust_merkle_viewkeys` ajoute `PasswordHistory`, `WithdrawalGuard`, `SavedPayoutDestination`, `WatchOnlyViewKey`, `LedgerMerkleCheckpoint` + colonnes `User.antiPhishingCiphertext`, `User.maxConcurrentSessions`, `User.strictUserAgentBinding`, `Session.userAgentHash`).
- **Nouvelles routes Pass 22 (`src/app/api/v1/view-key/portfolio/route.ts`, `src/server/api.ts`, `src/server/pass22.ts`)** :
  - Sécurité Membre & Wallet : `GET/POST/DELETE /api/security/anti-phishing` (step-up mot de passe) ; `POST /api/security/session-policy` (plafond FIFO `1..10` + liaison stricte UA) ; `GET/POST /api/wallet/withdrawal-guard` & `POST /api/wallet/withdrawal-guard/cancel-relaxation` (verrou bancaire 24 h) ; `GET/POST /api/wallet/payout-destinations` & `DELETE /api/wallet/payout-destinations/[id]` (AES-256-GCM + quarantaine 24 h + anti-IDOR `404`).
  - Preuves Merkle RFC-6962 & Watch-Only View Keys : `GET /api/public/economy/merkle-checkpoint` (`ruvora.ledger_merkle_checkpoint.v1` + Ed25519) ; `GET /api/wallet/ledger/[entryId]/merkle-proof` (`ruvora.ledger_merkle_proof.v1` anti-IDOR `404` + Ed25519) ; `GET/POST /api/security/view-keys` & `DELETE /api/security/view-keys/[id]` ; `GET /api/v1/view-key/portfolio` (stateless `Authorization: Bearer` uniquement, rejette `?key=`/`?token=` en `400`, rate-limité, zéro PII, Ed25519 + SHA-256).
- **Routes Pass 15–21 conservées** : `/.well-known/ruvora-signing-key.json`, `/.well-known/security.txt`, `POST /api/security/csp-report`, `POST /api/security/panic-lock`, `POST /api/security/mfa/lock`, `PATCH /api/security/passkeys/[id]`, `GET /api/wallet/balance-attestation`, `GET /api/wallet/receipts-bundle`, `GET /api/public/economy/governance-changelog`, `GET /api/admin/threat-radar`, `POST /api/admin/circuit-breaker/withdrawals`, `POST /api/admin/users/[id]/clear-panic-lock`, `GET /api/public/status`, `GET /api/public/economy/solvency-proof`, `POST /api/auth/passkey/begin|verify`, `POST /api/security/mfa/recovery-codes/regenerate`, `GET /api/events/[slug]/settlement-proof`, `GET /api/events/[slug]/event-kit-zip`, `GET /api/workspaces/[id]/audit/export`, `GET /api/security/gdpr/export` (V2), `GET /api/campaigns/[id]/campaign-kit-zip`, `GET /api/wallet/ledger/[entryId]/receipt`, `GET /api/accounting/monthly-zip`, `GET /api/security/activity/export`, `GET /api/admin/audience-verifications`, `GET /api/public/profiles/[handle]/vcard`, `GET /api/creator/calendar[/ics]`, `GET /api/public/trust-metrics`, `GET /api/public/packs`, `GET /api/public/handle-available`, `/api/opportunities/filters`, `GET /api/creator/inquiries/[id]/proposal-pdf`, exports CSV, `GET /api/advertiser/analytics/cohorts`.

## 4. Commandes de vérification

### Vérifications universelles (Cloud + Local, sans base de données requise)

```sh
pnpm format:check                                                            # Prettier strict
pnpm lint                                                                    # ESLint --max-warnings 0
pnpm typecheck                                                               # prisma generate + next typegen + tsc --noEmit
pnpm audit --prod --audit-level=high                                         # 0 vulnérabilité prod high/critical
APP_URL=http://localhost:3000 pnpm test                                      # 33 fichiers · 428 tests unitaires Vitest
DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build        # Build Next.js 16 sans DB active
```

### Vérifications nécessitant PostgreSQL 18 / Chromium / Docker (Local ou VM Cloud avec services démarrés)

```sh
pnpm db:local                                                                # PostgreSQL 18.4 embarqué sur 127.0.0.1:54329 (ruvora + ruvora_test)
pnpm db:migrate && pnpm db:seed                                              # Applique les 21 migrations + seed dev
node scripts/verify-migrations.mjs                                           # Vérifie 21 migrations clean + upgrade + préservation historique économique
DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration                      # 25 fichiers · 161 tests PostgreSQL isolés (refuse la DB non *_test)
pnpm worker:once                                                             # Exécute outbox mail, drops programmés, webhooks, purge rate-limits
pnpm ops:preflight                                                           # Contrôle migrations + clés rotation/Ed25519 + équilibre registre somme nulle (netSum=0)
pnpm test:e2e                                                                # 21 specs · 39 parcours Playwright Chromium (1 worker, serveur pnpm dev requis)
```

### Vérifications strictement locales / opérateur

```sh
pnpm dev:configure                                                           # Initialise .env local ignoré par Git (secrets privés)
pnpm mail:inspect --email <email>                                            # Inspection boîte mail dev (ALLOW_DEV_MAIL_INSPECTION=true)
docker build --target migration . && docker build --target runner .          # Validation image production multi-étapes (requiert daemon Docker)
```
