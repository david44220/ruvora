# Ruvora — Architecture & Registre Anti-Doublon (`.memory/ARCHITECTURE.md`)

> Consulter ce registre **avant toute création** de modèle Prisma, route API, service serveur, composant UI, helper `src/lib/` ou dictionnaire i18n afin de réutiliser l'existant.

## 1. Stack technique vérifiée (`package.json`)

- **Framework & UI** : Next.js `16.4.6` (App Router, Turbopack, standalone), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + feuilles CSS modulaires (`src/app/styles/01..16`), `lucide-react` `^0.577.0`.
- **Données & validation** : PostgreSQL `18` (`embedded-postgres` `18.4` en dev local), Prisma `7.10.1` + `@prisma/adapter-pg` `7.10.1` + `pg` `^8.16.3`, Zod `^4.6.7`, Sharp `^0.35.5` (traitement avatars/images).
- **Qualité & tests** : Vitest `5.1.1` (unit + intégration), Playwright `1.63.0` (E2E Chromium, surcharge optionnelle `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`), ESLint `9.39.5`, Prettier `3.9.6`.
- **Runtime & package manager** : `pnpm@11.19.0`, cible CI/prod `Node >=24 <25` (VM Cloud Antigravity actuellement sur Node `22.23.5`).
- **Architecture** : monolithe modulaire sans Redis (PostgreSQL gère aussi les `RateLimit`, le `MailOutbox`, le `WebhookEvent` inbox et les verrous consultatifs `pg_try_advisory_lock`).

## 2. Arborescence commentée

```text
prisma/
  schema.prisma                    # 62 modèles, 8 enums (+ User.partnershipAvailability Json?)
  migrations/202609130001..0020/   # 20 migrations SQL forward-only (ne jamais utiliser db push)
src/
  proxy.ts                         # Middleware/Proxy Next 16 (CSP + report-to/Reporting-Endpoints, COOP/CORP, Permissions-Policy, locale)
  domains/
    economy/                       # Calculs déterministes purs sans DB (activity, attribution, distribution,
                                   #   event-settlement, events, ledger, margin, referrals, reward-units, shared)
    policy/                        # Règles d'éligibilité versionnées (index.ts)
  server/                          # Services métier, auth, DB transactions, API dispatcher (55 modules + 2 sous-dossiers)
    providers/                     # adapters, conversions, email (incl. ACCOUNT_PANIC_LOCKED), payments
    security/                      # approvals, crypto (AES-256-GCM + rotation), ed25519 (RFC 8410 detached signatures),
                                   #   email, mfa (incl. lockAdminMfaSession), passkeys (incl. renameUserPasskey + signCount),
                                   #   password (incl. assertPasswordNotCompromised), totp, webhook-signature
  app/
    .well-known/                   # ruvora-signing-key.json (Ed25519 SPKI/PEM public key) & security.txt (RFC 9116)
    api/                           # Routes dédiées (security/csp-report, accounting/monthly-zip, campaigns/[id]/campaign-kit-zip,
                                   #   events/[slug]/event-kit-zip, avatars, profile/avatar, PDFs, ZIP, evidence, SSE, ready, webhooks)
                                   #   + dispatcher principal src/app/api/[...path]/route.ts (GET/POST/PATCH/DELETE) -> src/server/api.ts
    styles/                        # 01-foundation-landing .. 16-pass21-trust-security-ux.css (globals.css)
    (pages publiques)              # /, /[handle], /status, /economy, /privacy, /terms, /packs, /creators, /media-kit/[handle],
                                   #   /reports/[token], /explore, /deals, /offers/[id], /events, /events/[slug], /c/[handle]/[slug],
                                   #   /go/[slug], /go-card/[slug], /r/[handle], /share-card/[kind]/[slug],
                                   #   /embed/[handle], /embed/c/[handle]/[slug], /embed/offer/[handle]/[campaignId],
                                   #   /robots.ts, /sitemap.ts, /manifest.ts
    (pages auth/app)               # /login, /register, /onboarding, /verify-email, /forgot-password, /reset-password,
                                   #   /app/[[...section]], /app/event-studio, /app/referrals, /app/security, /admin
  components/                      # Composants client modulaires (+ sous-dossiers promote/, creator/, advertiser/, admin/)
  lib/                             # Helpers partagés (client/serveur) — voir registre ci-dessous
  i18n/                            # messages.ts + pass02..pass21.ts + errors.ts + provider.tsx (parité EN/FR)
scripts/                           # CLI ops, DB locale, seed, worker, vérif migrations, preflight, bootstrap admin
tests/
  unit/                            # 32 fichiers · 423 tests (sans DB)
  integration/                     # 24 fichiers · 155 tests (PostgreSQL isolé *_test)
  e2e/                             # 20 specs · 37 parcours Playwright Chromium
```

## 3. Registre Anti-Doublon des modules existants

### A. Services serveur (`src/server/`)

| Domaine                    | Fichiers existants                                                                                                                                                                                                                                                                                                                      | Responsabilité clé                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Core & API**             | `api.ts`, `db.ts`, `environment.ts`, `errors.ts`, `logger.ts`, `validation.ts`, `views.ts`                                                                                                                                                                                                                                              | Dispatcher `/api/*` (`GET/POST/PATCH/DELETE` avec `assertOrigin`, `Cache-Control: no-store, private`, `X-Content-Type-Options: nosniff`, `CORP: same-origin`, `X-Ruvora-Signature-Ed25519`), `atomic()` `SERIALIZABLE` + retries + `withAdvisoryLock`, guards env fail-closed + `appOrigin()` canonique, Anti-SSRF IPv4/IPv6 + IPv4-mapped hex (`validation.ts`), projections dashboard/cockpit                                                                                                                                                                                                                               |
| **Auth & Sécurité**        | `auth.ts`, `gdpr.ts`, `risk.ts`, `security/*` (incl. `ed25519.ts`), `pass17.ts`, `pass19.ts`, `pass20.ts`, `pass21.ts`                                                                                                                                                                                                                  | Sessions SHA-256, scrypt2 + **denylist locale zéro-appel-externe (`assertPasswordNotCompromised`)**, **détection rafales brute-force 5+/15m (`LOGIN_BRUTE_FORCE_BURST`)**, **Panic Lock 1-clic & déverrouillage Admin MFA (`triggerAccountPanicLock`, `adminClearPanicLock`)**, **Verrouillage volontaire Sudo MFA (`lockAdminMfaSession`)**, **Signatures Ed25519 détachées (`signCanonicalJson`, `getEd25519PublicKeyMetadata`)**, Passkeys WebAuthn (**renommage anti-IDOR `renameUserPasskey` + `signCount`**), rotation AES-256-GCM, **Radar Menaces Admin 24h/7j (`getAdminZeroTrustThreatRadar`)**, RGPD Art. 17/20 V2 |
| **Économie & Ledger**      | `ledger.ts`, `rules.ts`, `distributions.ts`, `payouts.ts`, `disputes.ts`, `evidence.ts`, `pass17.ts`, `pass18.ts`, `pass19.ts`, `pass20.ts`, `pass21.ts`                                                                                                                                                                                | Postings double-entrée à somme nulle, règles versionnées (**historique public gouvernance `exportPublicGovernanceChangelog`**), preview/finalisation distributions + Margin Governor, **retraits KYC + verrou Anti-ATO 60 min (`403`) + disjoncteur global (`503 PAYOUT_CIRCUIT_BREAKER_ACTIVE`)**, litiges + pièces jointes, archive `.ZIP`, **7 artefacts signés Ed25519 + SHA-256** (`ledger_receipt`, `event_settlement_proof`, `gdpr_export.v2`, `ledger_solvency_proof`, `balance_attestation`, `receipts_bundle`, `governance_changelog`)                                                                              |
| **Campagnes & Annonceurs** | `campaigns.ts`, `campaign-eligibility.ts`, `campaign-reports.ts`, `activities.ts`, `directory-ugc.ts`, `shortlists.ts`, `workspaces.ts`, `integrations.ts`, `webhooks.ts`, `analytics.ts`, `pass15.ts`, `pass18.ts`, `pass19.ts`                                                                                                        | CRUD/financement/validation campagnes (+ alertes `CAMPAIGN_MATCH`), Rapports clients révocables SHA-256, Annuaire Créateurs V2, livrables & threads UGC, Shortlists & Templates Pro, workspaces agences (export CSV d'audit d'espace signé SHA-256 fail-closed `OWNER_ONLY`), webhooks HMAC, analytics ROI + Budget Pacing + Cohortes, Kit Campagne `.ZIP`                                                                                                                                                                                                                                                                    |
| **Créateurs & Croissance** | `profiles.ts`, `avatars.ts`, `attribution.ts`, `referrals.ts`, `promo-codes.ts`, `quests.ts`, `social-promote.ts`, `explore.ts`, `offers.ts`, `collections.ts`, `audience-capture.ts`, `audience-verify.ts`, `retention.ts`, `saved-campaigns.ts`, `brand-inquiries.ts`, `goals.ts`, `pass15.ts`, `pass16.ts`, `pass17.ts`, `pass18.ts` | Profils `/@handle` + Spotlight + Rate Card + Disponibilité Partenariats (`OPEN/LIMITED/BOOKED`), télémétrie Bio Link Clicks V2, vCard `.vcf` RFC 6350, Calendrier éditorial V2 `.ics`, jeton Bio HMAC-SHA256 Zero-OAuth, Annuaires `/creators`, `/packs`, `/explore`, `/deals`, widget `/embed/[handle]` configurable, Trust Center `/economy` + Vérificateur WebCrypto **SHA-256 + Ed25519 (7 artefacts)**, CRM                                                                                                                                                                                                              |
| **Événements & Médias**    | `events.ts`, `event-settlement.ts`, `notifications.ts`, `ops-health.ts`, `pdf.ts`, `export.ts`, `share-card.tsx`, `pass15.ts`, `pass19.ts`, `pass20.ts`, `pass21.ts`                                                                                                                                                                    | Événements sponsorisés & settlement + `.ics` + CSV + Kit Événement `.ZIP`, notifications DB + SSE, santé ops admin & statut opérationnel public zéro-PII (`/status`, `withdrawalsPaused` + `ed25519KeyId` + signature Ed25519), génération PDF `%PDF-1.4`, `csvCell` canonique anti-injection, Satori PNG                                                                                                                                                                                                                                                                                                                     |

### B. Helpers partagés (`src/lib/`)

`api.ts` (support `GET/POST/PATCH/DELETE`), `budget-alerts.ts`, `campaign-templates.ts`, `collections.ts`, `command-palette.ts` (**`⌘K` V6** incluant `/status`, `/privacy`, `/terms`, `security.txt`, **Verrouiller Sudo MFA**), `hooks.ts`, `ics.ts`, `navigation.ts`, `notification-prefs.ts`, `pass13.ts`, `pass14.ts`, `pass15.ts`, `pass16.ts`, `pass17.ts`, `pass18.ts` (`inspectVerifiableJsonArtifact` étendu aux **7 schémas** + métadonnées `ed25519Signature`), `pass19.ts`, `pass20.ts` (`evaluatePasswordStrength` enrichi avec `isCompromised` + `PASSWORD_RESET_SESSIONS_REVOKED`), `pass21.ts` (`checkPasswordDenylist`, `verifyEd25519SignatureWebCrypto`, `sanitizeCspViolationReport`, `filterTableRows`, `classifyThreatLevel`, types Pass 21), `preflight.ts` (validation `SECURITY_PREVIOUS_ENCRYPTION_KEYS` & `SECURITY_ED25519_PRIVATE_KEY`), `qr.ts`, `retention.ts`, `seo.ts`, `share-recovery.ts`, `smart-routing.ts`, `social-channels.ts`, `social-preview.ts`, `types.ts`, `video-scripts.ts`, `zip.ts`.

### C. Composants UI clés (`src/components/`)

- **Shell & transverses** : `ui.tsx` (`PublicNav` `Découvrir ▾` + `PwaOfflineBanner` + `Footer` incluant `security.txt`), `workspace-ui.tsx`, `pass17-visual-ux.tsx`, `pass18-clarity-crypto.tsx` (`OfflineSha256VerifierCard` vérifiant **SHA-256 + Ed25519** hors-ligne via WebCrypto), `pass19-ops-proofs-analytics.tsx`, `pass20-security-status-ux.tsx` (`SecurePasswordInput` avec alerte denylist, `PasskeyLoginButton`, `AdminMfaCountdownBanner` avec bouton `Verrouiller Sudo MFA`, `PayoutCooldownAlertBanner`, `MfaRecoveryRegenPanel`, `PublicOperationalStatusPage` avec carte disjoncteur & modale Sceau, `ProfileBackupRestorePanel`, `OfflineWebhookHmacSandboxCard`, `CampaignBurnGuardrailBadge`), `pass21-security-trust-ux.tsx` (`EmergencyPanicLockPanel`, `WalletCircuitBreakerBanner`, `AdminZeroTrustThreatRadarCard`, `WalletCryptoProofsPanel`, `PublicGovernanceChangelogCard`, `CryptoSealInspectorModal`, `CryptoSealModalTrigger`, `EnrichedLegalDocumentPage`, `StickyContextMiniBar`, `SmartTableToolbar`), `app-context.tsx`, `toast.tsx`, `notifications-bell.tsx`, `pwa-mobile.tsx`, `pass10-command-palette.tsx` (`⌘K` V6), `pass13-shortcuts.tsx` (`G+T/L/Y/R`).
- **Pages publiques** : `landing.tsx`, `public-pages.tsx` (`LegalPage` enrichi `/privacy` & `/terms`, Comparateur `/events?compare=`, recherche profil), `pass07-explore.tsx`, `pass12-deals.tsx`, `pass08-viral.tsx`, `pass09-collections.tsx`, `pass12-visibility.tsx`, `pass13-creator.tsx`, `pass14-public.tsx`, `pass15-public.tsx` (`PublicGovernanceChangelogCard` + bouton Solvabilité sur `/economy`), `pass16-clarity.tsx`.
- **Workspace authentifié** : `auth.tsx`, `dashboard.tsx` (`StickyContextMiniBar` + `WalletCryptoProofsPanel` + `.p21-stacked-table` RU), `creator/*`, `pass04-creator.tsx`, `pass05-creator.tsx` (`WalletCircuitBreakerBanner` + `SmartTableToolbar` retraits), `pass12-cockpit.tsx`, `pass14-workspace.tsx`, `pass15-workspace.tsx`, `pass13-wallet-events.tsx`, `pass13-advertiser.tsx`, `profile-editor.tsx`, `profile-modules.tsx`, `security.tsx` (`StickyContextMiniBar` + `SmartTableToolbar` sessions + `EmergencyPanicLockPanel`), `pass05-security-admin.tsx` (renommage inline passkey + badges `signCount`/algorithme), `pass05-advertiser.tsx`, `campaigns.tsx` (`StickyContextMiniBar`), `advertiser/*`, `pass10-advertiser-pro.tsx`, `pass06-promote.tsx` (`StickyContextMiniBar`), `promote/*`, `event-studio.tsx`, `growth.tsx`, `admin.tsx` (`StickyContextMiniBar` + `AdminMfaCountdownBanner` lock), `admin/*` (`AdminRiskAuditTab` intégrant `AdminZeroTrustThreatRadarCard` + `.p21-stacked-table` audit), `admin-pass02.tsx`, `pass11-admin-ops.tsx`.

### D. Contrats API & BDD principaux

- **BDD (`prisma/schema.prisma`)** : 62 modèles, 20 migrations SQL (`0` nouvelle migration pour Pass 21).
- **Nouvelles routes Pass 21 (`src/app/.well-known/*`, `src/app/api/security/csp-report/route.ts`, `src/server/api.ts`, `src/server/pass21.ts`, `src/server/security/ed25519.ts`, `src/server/security/mfa.ts`, `src/server/security/passkeys.ts`)** :
  - Public `.well-known` & Gouvernance : `GET /.well-known/ruvora-signing-key.json` (`ruvora.signing_key.v1`) ; `GET /.well-known/security.txt` (RFC 9116) ; `GET /api/public/economy/governance-changelog` (`ruvora.governance_changelog.v1` + Ed25519) ; `POST /api/security/csp-report` (`<= 8192` octets, `413` oversize, IP rate-limit, purge URL zéro-PII).
  - Sécurité Membre & Wallet : `POST /api/security/panic-lock` (mot de passe + `"LOCK"`) ; `POST /api/security/mfa/lock` (fermeture volontaire Sudo 15 min) ; `PATCH /api/security/passkeys/[id]` (+ alias `POST .../rename`, anti-IDOR `404`) ; `GET /api/wallet/balance-attestation` (`ruvora.balance_attestation.v1` + Ed25519) ; `GET /api/wallet/receipts-bundle?from=&to=` (`ruvora.receipts_bundle.v1` + Ed25519).
  - Sécurité Admin Zero-Trust : `GET /api/admin/threat-radar?window=24h|7d` ; `POST /api/admin/circuit-breaker/withdrawals` (Admin + MFA frais) ; `POST /api/admin/users/[id]/clear-panic-lock` (Admin + MFA frais + anti-auto-modération).
- **Routes Pass 15–20 conservées** : `GET /api/public/status`, `GET /api/public/economy/solvency-proof`, `POST /api/auth/passkey/begin|verify`, `POST /api/security/mfa/recovery-codes/regenerate`, `GET /api/events/[slug]/settlement-proof`, `GET /api/events/[slug]/event-kit-zip`, `GET /api/workspaces/[id]/audit/export`, `GET /api/security/gdpr/export` (V2), `GET /api/campaigns/[id]/campaign-kit-zip`, `GET /api/wallet/ledger/[entryId]/receipt`, `GET /api/accounting/monthly-zip`, `GET /api/security/activity/export`, `GET /api/admin/audience-verifications`, `GET /api/public/profiles/[handle]/vcard`, `GET /api/creator/calendar[/ics]`, `GET /api/public/trust-metrics`, `GET /api/public/packs`, `GET /api/public/handle-available`, `/api/opportunities/filters`, `GET /api/creator/inquiries/[id]/proposal-pdf`, exports CSV, `GET /api/advertiser/analytics/cohorts`.

## 4. Commandes de vérification

### Vérifications universelles (Cloud + Local, sans base de données requise)

```sh
pnpm format:check                                                            # Prettier strict
pnpm lint                                                                    # ESLint --max-warnings 0
pnpm typecheck                                                               # prisma generate + next typegen + tsc --noEmit
pnpm audit --prod --audit-level=high                                         # 0 vulnérabilité prod high/critical
APP_URL=http://localhost:3000 pnpm test                                      # 32 fichiers · 423 tests unitaires Vitest
DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build        # Build Next.js 16 sans DB active
```

### Vérifications nécessitant PostgreSQL 18 / Chromium / Docker (Local ou VM Cloud avec services démarrés)

```sh
pnpm db:local                                                                # PostgreSQL 18.4 embarqué sur 127.0.0.1:54329 (ruvora + ruvora_test)
pnpm db:migrate && pnpm db:seed                                              # Applique les 20 migrations + seed dev
node scripts/verify-migrations.mjs                                           # Vérifie 20 migrations clean + upgrade + préservation historique économique
DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration                      # 24 fichiers · 155 tests PostgreSQL isolés (refuse la DB non *_test)
pnpm worker:once                                                             # Exécute outbox mail, drops programmés, webhooks, purge rate-limits
pnpm ops:preflight                                                           # Contrôle migrations + clés rotation/Ed25519 + équilibre registre somme nulle (netSum=0)
pnpm test:e2e                                                                # 20 specs · 37 parcours Playwright Chromium (1 worker, serveur pnpm dev requis)
```

### Vérifications strictement locales / opérateur

```sh
pnpm dev:configure                                                           # Initialise .env local ignoré par Git (secrets privés)
pnpm mail:inspect --email <email>                                            # Inspection boîte mail dev (ALLOW_DEV_MAIL_INSPECTION=true)
docker build --target migration . && docker build --target runner .          # Validation image production multi-étapes (requiert daemon Docker)
```
