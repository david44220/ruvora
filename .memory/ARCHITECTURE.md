# Ruvora — Architecture & Registre Anti-Doublon (`.memory/ARCHITECTURE.md`)

> Consulter ce registre **avant toute création** de modèle Prisma, route API, service serveur, composant UI, helper `src/lib/` ou dictionnaire i18n afin de réutiliser l'existant.

## 1. Stack technique vérifiée (`package.json`)

- **Framework & UI** : Next.js `16.4.6` (App Router, Turbopack, standalone), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + feuilles CSS modulaires (`src/app/styles/01..14`), `lucide-react` `^0.577.0`.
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
  proxy.ts                         # Middleware/Proxy Next 16 (CSP, headers sécurité, locale)
  domains/
    economy/                       # Calculs déterministes purs sans DB (activity, attribution, distribution,
                                   #   event-settlement, events, ledger, margin, referrals, reward-units, shared)
    policy/                        # Règles d'éligibilité versionnées (index.ts)
  server/                          # Services métier, auth, DB transactions, API dispatcher (53 modules + 2 sous-dossiers)
    providers/                     # adapters, conversions, email, payments
    security/                      # approvals, crypto (AES-256-GCM), email, mfa, passkeys, password, totp, webhook-signature
  app/
    api/                           # Routes dédiées (accounting/monthly-zip, campaigns/[id]/campaign-kit-zip,
                                   #   events/[slug]/event-kit-zip, avatars, profile/avatar, PDFs, ZIP, evidence, SSE, ready, webhooks)
                                   #   + dispatcher principal src/app/api/[...path]/route.ts -> src/server/api.ts
    styles/                        # 01-foundation-landing .. 14-pass19-moderation-proofs-analytics.css (globals.css)
    (pages publiques)              # /, /[handle], /economy, /packs, /creators, /media-kit/[handle], /reports/[token], /explore,
                                   #   /deals, /offers/[id], /events, /events/[slug], /c/[handle]/[slug],
                                   #   /go/[slug], /go-card/[slug], /r/[handle], /share-card/[kind]/[slug],
                                   #   /embed/[handle], /embed/c/[handle]/[slug], /embed/offer/[handle]/[campaignId],
                                   #   /robots.ts, /sitemap.ts, /manifest.ts
    (pages auth/app)               # /login, /register, /onboarding, /verify-email, /forgot-password, /reset-password,
                                   #   /app/[[...section]], /app/event-studio, /app/referrals, /app/security, /admin
  components/                      # Composants client modulaires (+ sous-dossiers promote/, creator/, advertiser/, admin/)
  lib/                             # Helpers partagés (client/serveur) — voir registre ci-dessous
  i18n/                            # messages.ts + pass02..pass19.ts + errors.ts + provider.tsx (parité EN/FR)
scripts/                           # CLI ops, DB locale, seed, worker, vérif migrations, preflight, bootstrap admin
tests/
  unit/                            # 30 fichiers · 410 tests (sans DB)
  integration/                     # 22 fichiers · 146 tests (PostgreSQL isolé *_test)
  e2e/                             # 18 specs · 34 parcours Playwright Chromium
```

## 3. Registre Anti-Doublon des modules existants

### A. Services serveur (`src/server/`)

| Domaine                    | Fichiers existants                                                                                                                                                                                                                                                                                                                      | Responsabilité clé                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Core & API**             | `api.ts`, `db.ts`, `environment.ts`, `errors.ts`, `logger.ts`, `validation.ts`, `views.ts`                                                                                                                                                                                                                                              | Dispatcher `/api/*`, `atomic()` `SERIALIZABLE` + retries + `withAdvisoryLock`, guards env fail-closed + `appOrigin()` canonique, projections dashboard/cockpit (`overdueBrandFollowUps`, `paletteMeta.events`)                                                                                                                                                                                                                                                        |
| **Auth & Sécurité**        | `auth.ts`, `gdpr.ts`, `risk.ts`, `security/*`, `pass17.ts`, `pass19.ts`                                                                                                                                                                                                                                                                 | Sessions SHA-256, scrypt2, TOTP/recovery codes, Passkeys WebAuthn, révocation 1-clic autres sessions + journal personnel sécurité (`mfa.ts`) + export CSV/JSON signé SHA-256 (`exportPersonalSecurityActivity`), double approbation (`FinancialApproval`), chiffrement AES-256-GCM, **export RGPD Art. 20 V2 signé SHA-256 (`ruvora.gdpr_export.v2` + `X-Canonical-Payload-SHA256`, rétrocompatible `ruvora-gdpr-v1`)** & purge Art. 17                               |
| **Économie & Ledger**      | `ledger.ts`, `rules.ts`, `distributions.ts`, `payouts.ts`, `disputes.ts`, `evidence.ts`, `pass17.ts`, `pass18.ts`, `pass19.ts`                                                                                                                                                                                                          | Postings double-entrée à somme nulle, règles versionnées, preview/finalisation distributions + Margin Governor, retraits KYC, litiges + pièces jointes, archive comptable mensuelle `.ZIP`, reçus vérifiables du registre (`ruvora.ledger_receipt.v1`), **preuve vérifiable de règlement d'événement (`exportEventSettlementProof`, `ruvora.event_settlement_proof.v1`, conservation `BigInt` réserve = distribué + retourné)**                                       |
| **Campagnes & Annonceurs** | `campaigns.ts`, `campaign-eligibility.ts`, `campaign-reports.ts`, `activities.ts`, `directory-ugc.ts`, `shortlists.ts`, `workspaces.ts`, `integrations.ts`, `webhooks.ts`, `analytics.ts`, `pass15.ts`, `pass18.ts`, `pass19.ts`                                                                                                        | CRUD/financement/validation campagnes (+ alertes `CAMPAIGN_MATCH`), Rapports clients révocables SHA-256, Annuaire Créateurs V2, livrables & threads UGC, Shortlists & Templates Pro, workspaces agences (**export CSV d'audit d'espace signé SHA-256 fail-closed `OWNER_ONLY` via `exportWorkspaceAuditCsv`**), webhooks HMAC, analytics ROI + Budget Pacing + Cohortes, Kit Campagne `.ZIP`                                                                          |
| **Créateurs & Croissance** | `profiles.ts`, `avatars.ts`, `attribution.ts`, `referrals.ts`, `promo-codes.ts`, `quests.ts`, `social-promote.ts`, `explore.ts`, `offers.ts`, `collections.ts`, `audience-capture.ts`, `audience-verify.ts`, `retention.ts`, `saved-campaigns.ts`, `brand-inquiries.ts`, `goals.ts`, `pass15.ts`, `pass16.ts`, `pass17.ts`, `pass18.ts` | Profils `/@handle` + Spotlight + Rate Card + Disponibilité Partenariats (`OPEN/LIMITED/BOOKED`), **télémétrie Bio Link Clicks V2 (`clicks7d`, `clicks30d`, `clicksAllTime`)**, vCard `.vcf` RFC 6350, Calendrier éditorial V2 `.ics`, jeton Bio HMAC-SHA256 Zero-OAuth, Annuaires `/creators`, `/packs`, `/explore` (`?compare=` SSR), `/deals`, widget `/embed/[handle]` configurable, Trust Center `/economy` + Vérificateur WebCrypto SHA-256 multi-artefacts, CRM |
| **Événements & Médias**    | `events.ts`, `event-settlement.ts`, `notifications.ts`, `ops-health.ts`, `pdf.ts`, `export.ts`, `share-card.tsx`, `pass15.ts`, `pass19.ts`                                                                                                                                                                                              | Événements sponsorisés & settlement + `.ics` public + export CSV classements + **Kit Presse & Promoteur Événement `.ZIP` (`generateEventKitZip`, `ruvora.event_kit_manifest.v1` + `X-Manifest-SHA256`)**, notifications DB + SSE, santé ops admin, génération PDF `%PDF-1.4`, `csvCell` canonique anti-injection, Satori PNG                                                                                                                                          |

### B. Helpers partagés (`src/lib/`)

`api.ts` (client fetch + `ApiError`), `budget-alerts.ts`, `campaign-templates.ts`, `collections.ts`, `command-palette.ts` (`⌘K` V5 avec section `"event"` + actions directes & raccourci Vérificateur SHA-256), `hooks.ts`, `ics.ts`, `navigation.ts`, `notification-prefs.ts`, `pass13.ts`, `pass14.ts`, `pass15.ts`, `pass16.ts`, `pass17.ts`, `pass18.ts` (`inspectVerifiableJsonArtifact` étendu aux 3 schémas `ruvora.ledger_receipt.v1`, `ruvora.event_settlement_proof.v1`, `ruvora.gdpr_export.v2`), `pass19.ts` (`ADMIN_MODERATION_REASON_PRESETS`, `parseEventPrizeTierBps`, `evaluateOfferEligibilityAndEstimate`, `calculateCampaignAbCapacity`, `filterBioLinkClicksByWindow`, `buildBioLinkClicksCsv`, `parseCompareIdsParam`, `buildExploreCompareCsv`, `filterPromoCodes`, `buildPromoCodesCsv`, `filterDisputes`, `classifyWorkspaceAuditCategory`, `filterWorkspaceAuditEntries`, `buildWorkspaceAuditCsv`), `preflight.ts`, `qr.ts`, `retention.ts`, `seo.ts`, `share-recovery.ts`, `smart-routing.ts`, `social-channels.ts`, `social-preview.ts`, `types.ts`, `video-scripts.ts`, `zip.ts`.

### C. Composants UI clés (`src/components/`)

- **Shell & transverses** : `ui.tsx` (`PublicNav` `Découvrir ▾` + `/economy` + `Footer`), `workspace-ui.tsx`, `pass17-visual-ux.tsx`, `pass18-clarity-crypto.tsx` (`OfflineSha256VerifierCard` multi-artefacts Ledger/Event/GDPR V2), `pass19-ops-proofs-analytics.tsx` (`OfferEligibilityAndEstimatorCard`, `CampaignAbCapacityCalculatorCard`, `DisputeFourEyesTimeline`), `app-context.tsx`, `toast.tsx`, `notifications-bell.tsx`, `pwa-mobile.tsx` (`MediaKitAndLinksPanel` Télémétrie Bio V2 + `MobileBottomNav`), `pass10-command-palette.tsx` (V5), `pass13-shortcuts.tsx` (`G+V`, `G+K`).
- **Pages publiques** : `landing.tsx`, `public-pages.tsx` (recherche instantanée liens profil `/@handle` + CTA `Collaborer`, boutons `Kit Événement (.ZIP)`, `Preuve de règlement (.JSON)` & `Imprimer / PDF` sur `/events/[slug]`), `pass07-explore.tsx` (Comparateur V2 `?compare=` SSR + copie lien + CSV), `pass12-deals.tsx`, `pass08-viral.tsx` (`OfferEligibilityAndEstimatorCard` sur `/offers/[id]`), `pass09-collections.tsx` (`Imprimer / PDF` sur `/c/[handle]/[slug]`), `pass12-visibility.tsx`, `pass13-creator.tsx`, `pass14-public.tsx`, `pass15-public.tsx`, `pass16-clarity.tsx`.
- **Workspace authentifié** : `dashboard.tsx`, `creator/*`, `pass04-creator.tsx` (`CreatorPromoCodesPanel` V2 recherche/filtres/copie lien/CSV), `pass05-creator.tsx` (Suivi Litiges V2 + frise 4-Eyes), `pass12-cockpit.tsx`, `pass14-workspace.tsx`, `pass15-workspace.tsx`, `pass13-wallet-events.tsx`, `pass13-advertiser.tsx`, `profile-editor.tsx`, `profile-modules.tsx`, `security.tsx`, `pass05-security-admin.tsx` (RGPD V2 + lien `/economy#sha256-verifier` + Admin Disputes V2), `pass05-advertiser.tsx`, `campaigns.tsx` (`CampaignAbCapacityCalculatorCard` dans `CampaignForm`), `advertiser/*`, `pass10-advertiser-pro.tsx` (`WorkspaceAuditLogPanel` V2 + export CSV signé `OWNER_ONLY`), `pass06-promote.tsx`, `promote/*`, `event-studio.tsx` (Stepper 3 étapes + garde `10 000 bps` + boutons Kit `.ZIP` & Preuve `.JSON`), `growth.tsx`, `admin.tsx`, `admin/*` (`AdminModerationTab` sous-pilules focus + présélections motifs d'audit 1-clic, `AdminEconomyTab`), `admin-pass02.tsx`, `pass11-admin-ops.tsx`.

### D. Contrats API & BDD principaux

- **BDD (`prisma/schema.prisma`)** : 62 modèles, 20 migrations SQL (`0` nouvelle migration pour Pass 19).
- **Nouvelles routes Pass 19 (`src/app/api/events/[slug]/event-kit-zip/route.ts`, `src/server/api.ts`, `src/server/pass19.ts`)** :
  - Public : `GET /api/events/[slug]/settlement-proof` (`application/json` `ruvora.event_settlement_proof.v1` + `X-Canonical-Payload-SHA256`, contrôle `BigInt` réserve = distribué + retourné, pseudonymisation zéro-PII) ; `GET /api/events/[slug]/event-kit-zip[?lang=fr|en]` (`application/zip` + `X-Manifest-SHA256`, `ruvora.event_kit_manifest.v1`, 0 € / 0 RU).
  - Propriétaire Workspace Agence (`OWNER_ONLY`, fail-closed `403` pour `MEMBER` / `BILLING` / tiers) : `GET /api/workspaces/[id]/audit/export` et `GET /api/advertiser/team/audit/export` (`text/csv` neutralisé OWASP + `X-Content-SHA256`, `X-Export-Scope`, `X-Row-Count`).
  - Extension RGPD Art. 20 V2 : `GET /api/security/gdpr/export` conserve `schemaVersion: "ruvora-gdpr-v1"` + ajoute `integrity: { schema: "ruvora.gdpr_export.v2", algorithm: "SHA-256", canonicalPayloadSha256, recordCounts }` & en-tête `X-Canonical-Payload-SHA256`.
- **Routes Pass 15–18 conservées** : `GET /api/campaigns/[id]/campaign-kit-zip`, `GET /api/wallet/ledger/[entryId]/receipt`, `GET /api/accounting/monthly-zip`, `GET /api/security/activity/export`, `GET /api/admin/audience-verifications`, `GET /api/public/profiles/[handle]/vcard`, `GET /api/creator/calendar[/ics]`, `GET /api/public/trust-metrics`, `GET /api/public/packs`, `GET /api/public/handle-available`, `/api/opportunities/filters`, `GET /api/creator/inquiries/[id]/proposal-pdf`, exports CSV Referrals/Activity/Audit/Leaderboard, `GET /api/advertiser/analytics/cohorts`.

## 4. Commandes de vérification

### Vérifications universelles (Cloud + Local, sans base de données requise)

```sh
pnpm format:check                                                            # Prettier strict
pnpm lint                                                                    # ESLint --max-warnings 0
pnpm typecheck                                                               # prisma generate + next typegen + tsc --noEmit
pnpm audit --prod --audit-level=high                                         # 0 vulnérabilité prod
APP_URL=http://localhost:3000 pnpm test                                      # 30 fichiers · 410 tests unitaires Vitest
DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build        # Build Next.js 16 sans DB active
```

### Vérifications nécessitant PostgreSQL 18 / Chromium / Docker (Local ou VM Cloud avec services démarrés)

```sh
pnpm db:local                                                                # PostgreSQL 18.4 embarqué sur 127.0.0.1:54329 (ruvora + ruvora_test)
pnpm db:migrate && pnpm db:seed                                              # Applique les 20 migrations + seed dev
node scripts/verify-migrations.mjs                                           # Vérifie 20 migrations clean + upgrade + préservation historique économique
DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration                      # 22 fichiers · 146 tests PostgreSQL isolés (refuse la DB non *_test)
pnpm worker:once                                                             # Exécute outbox mail, drops programmés, webhooks, purge rate-limits
pnpm ops:preflight                                                           # Contrôle migrations + équilibre registre somme nulle (netSum=0)
pnpm test:e2e                                                                # 18 specs · 34 parcours Playwright Chromium (1 worker, serveur pnpm dev requis)
```

### Vérifications strictement locales / opérateur

```sh
pnpm dev:configure                                                           # Initialise .env local ignoré par Git (secrets privés)
pnpm mail:inspect --email <email>                                            # Inspection boîte mail dev (ALLOW_DEV_MAIL_INSPECTION=true)
docker build --target migration . && docker build --target runner .          # Validation image production multi-étapes (requiert daemon Docker)
```
