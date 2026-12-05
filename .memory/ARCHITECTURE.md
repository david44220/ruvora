# Ruvora — Architecture & Registre Anti-Doublon (`.memory/ARCHITECTURE.md`)

> Consulter ce registre **avant toute création** de modèle Prisma, route API, service serveur, composant UI, helper `src/lib/` ou dictionnaire i18n afin de réutiliser l'existant.

## 1. Stack technique vérifiée (`package.json`)

- **Framework & UI** : Next.js `16.4.6` (App Router, Turbopack, standalone), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + feuilles CSS modulaires (`src/app/styles/01..09`), `lucide-react` `^0.577.0`.
- **Données & validation** : PostgreSQL `18` (`embedded-postgres` `18.4` en dev local), Prisma `7.10.1` + `@prisma/adapter-pg` `7.10.1` + `pg` `^8.16.3`, Zod `^4.6.7`, Sharp `^0.35.5` (traitement avatars/images).
- **Qualité & tests** : Vitest `5.1.1` (unit + intégration), Playwright `1.63.0` (E2E Chromium, surcharge optionnelle `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`), ESLint `9.39.5`, Prettier `3.9.6`.
- **Runtime & package manager** : `pnpm@11.19.0`, cible CI/prod `Node >=24 <25` (VM Cloud Antigravity actuellement sur Node `22.23.5`).
- **Architecture** : monolithe modulaire sans Redis (PostgreSQL gère aussi les `RateLimit`, le `MailOutbox`, le `WebhookEvent` inbox et les verrous consultatifs `pg_try_advisory_lock`).

## 2. Arborescence commentée

```text
prisma/
  schema.prisma                    # 61 modèles, 8 enums (source de vérité schéma)
  migrations/202609130001..0018/   # 18 migrations SQL forward-only (ne jamais utiliser db push)
src/
  proxy.ts                         # Middleware/Proxy Next 16 (CSP, headers sécurité, locale)
  domains/
    economy/                       # Calculs déterministes purs sans DB (activity, attribution, distribution,
                                   #   event-settlement, events, ledger, margin, referrals, reward-units, shared)
    policy/                        # Règles d'éligibilité versionnées (index.ts)
  server/                          # Services métier, auth, DB transactions, API dispatcher (45 modules + 2 sous-dossiers)
    providers/                     # adapters, conversions, email, payments
    security/                      # approvals, crypto (AES-256-GCM), email, mfa, passkeys, password, totp, webhook-signature
  app/
    api/                           # Routes dédiées (avatars, profile/avatar, PDFs, ZIP, evidence, SSE, ready, webhooks)
                                   #   + dispatcher principal src/app/api/[...path]/route.ts -> src/server/api.ts
    styles/                        # 01-foundation-landing .. 09-pass14-creators-mediakit-crm.css (importés via globals.css)
    (pages publiques)              # /, /[handle], /creators, /media-kit/[handle], /reports/[token], /explore,
                                   #   /deals, /offers/[id], /events, /events/[slug], /c/[handle]/[slug],
                                   #   /go/[slug], /go-card/[slug], /r/[handle], /share-card/[kind]/[slug],
                                   #   /embed/[handle], /embed/c/[handle]/[slug], /embed/offer/[handle]/[campaignId],
                                   #   /robots.ts, /sitemap.ts, /manifest.ts
    (pages auth/app)               # /login, /register, /onboarding, /verify-email, /forgot-password, /reset-password,
                                   #   /app/[[...section]], /app/event-studio, /app/referrals, /app/security, /admin
  components/                      # Composants client modulaires (+ sous-dossiers promote/, creator/, advertiser/, admin/)
  lib/                             # Helpers partagés (client/serveur) — voir registre ci-dessous
  i18n/                            # messages.ts + pass02..pass14.ts + errors.ts + provider.tsx (parité EN/FR)
scripts/                           # CLI ops, DB locale, seed, worker, vérif migrations, preflight, bootstrap admin
tests/
  unit/                            # 25 fichiers · 364 tests (sans DB)
  integration/                     # 17 fichiers · 126 tests (PostgreSQL isolé *_test)
  e2e/                             # 13 specs · 29 parcours Playwright Chromium
```

## 3. Registre Anti-Doublon des modules existants

### A. Services serveur (`src/server/`)

| Domaine                    | Fichiers existants                                                                                                                                                                                                                                                                  | Responsabilité clé                                                                                                                                                                                                                                                                                                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Core & API**             | `api.ts`, `db.ts`, `environment.ts`, `errors.ts`, `logger.ts`, `validation.ts`, `views.ts`                                                                                                                                                                                          | Dispatcher `/api/*`, `atomic()` `SERIALIZABLE` + retries + `withAdvisoryLock`, guards env fail-closed, projections dashboard/cockpit                                                                                                                                                                                                                         |
| **Auth & Sécurité**        | `auth.ts`, `gdpr.ts`, `risk.ts`, `security/*`                                                                                                                                                                                                                                       | Sessions SHA-256, scrypt2, TOTP/recovery codes, Passkeys WebAuthn, **révocation 1-clic autres sessions + journal personnel sécurité (`mfa.ts`)**, double approbation (`FinancialApproval`), chiffrement AES-256-GCM, export/purge RGPD Art. 17/20 (incluant Spotlight, Rate Card, Shortlists, Templates, `CampaignShareReport`, CRM V3)                      |
| **Économie & Ledger**      | `ledger.ts`, `rules.ts`, `distributions.ts`, `payouts.ts`, `disputes.ts`, `evidence.ts`                                                                                                                                                                                             | Postings double-entrée à somme nulle, règles versionnées, preview/finalisation distributions + Margin Governor, retraits KYC, litiges + pièces jointes                                                                                                                                                                                                       |
| **Campagnes & Annonceurs** | `campaigns.ts`, `campaign-eligibility.ts`, `campaign-reports.ts`, `activities.ts`, `directory-ugc.ts`, `shortlists.ts`, `workspaces.ts`, `integrations.ts`, `webhooks.ts`, `analytics.ts`                                                                                           | CRUD/financement/validation campagnes, **Rapports clients révocables SHA-256 (`campaign-reports.ts`)**, invitations créateurs, livrables & threads UGC, **Shortlists Pro (édition inline + CSV + bulk invite) & Templates personnels (duplication 1-clic)**, workspaces agences, webhooks signés HMAC + inspector, analytics ROI + Budget Pacing `BigInt`    |
| **Créateurs & Croissance** | `profiles.ts`, `avatars.ts`, `attribution.ts`, `referrals.ts`, `promo-codes.ts`, `quests.ts`, `social-promote.ts`, `explore.ts`, `offers.ts`, `collections.ts`, `audience-capture.ts`, `audience-verify.ts`, `retention.ts`, `saved-campaigns.ts`, `brand-inquiries.ts`, `goals.ts` | Profils `/@handle` + Spotlight + Rate Card, **Annuaire public `/creators` + Estimateur Portée & Budget Live (`explore.ts`)**, avatars WebP Sharp, liens `/go/` + `subId` + batch/archive, parrainages, codes promo, quêtes XP, Promote Hub, `/deals`, `/offers/[id]`, Packs `/c/`, Drops V2, **CRM Partenariats V3 (6 étapes + planification Post Planner)** |
| **Événements & Médias**    | `events.ts`, `event-settlement.ts`, `notifications.ts`, `ops-health.ts`, `pdf.ts`, `export.ts`, `share-card.tsx`                                                                                                                                                                    | Événements sponsorisés & settlement + export `.ics` public, notifications DB + SSE + marquage lu unitaire, santé ops admin, génération PDF binaire `%PDF-1.4` (Media Kit incluant Rate Card), exports CSV sécurisés, cartes PNG Satori + ETag 304                                                                                                            |

### B. Helpers partagés (`src/lib/`)

`api.ts` (client fetch + `ApiError`), `budget-alerts.ts`, `campaign-templates.ts`, `collections.ts`, `command-palette.ts`, `hooks.ts`, `ics.ts` (`buildPostPlanIcs` + `buildEventIcs`), `navigation.ts`, `notification-prefs.ts`, `pass13.ts` (Spotlight, Rate Card, 3 modèles réponse inbox, `computeBudgetPacing`, `simulateEventPrizeSplit`, `notificationCategory`, `notificationTargetHref`), `pass14.ts` (CRM 6 étapes, `computeSecurityPosture`, `computeEventMilestoneProgress`, `computeReachBudgetEstimate`, `classifyEventLifecycle`/`filterEventsByLifecycle`, `moveArrayItem`, `filterAndSortOpportunities`, `normalizeDensity`), `preflight.ts`, `qr.ts`, `retention.ts`, `seo.ts` (`buildCreatorsItemListJsonLd` inclus), `share-recovery.ts`, `smart-routing.ts`, `social-channels.ts`, `social-preview.ts`, `types.ts`, `video-scripts.ts`, `zip.ts`.

### C. Composants UI clés (`src/components/`)

- **Shell & transverses** : `ui.tsx` (`PublicNav` lien `/creators` + `Footer`), `workspace-ui.tsx`, `app-context.tsx`, `toast.tsx`, `notifications-bell.tsx`, `pwa-mobile.tsx`, `pass10-command-palette.tsx`, `pass13-shortcuts.tsx`.
- **Pages publiques** : `landing.tsx`, `public-pages.tsx`, `pass07-explore.tsx`, `pass12-deals.tsx`, `pass08-viral.tsx`, `pass09-collections.tsx`, `pass12-visibility.tsx`, `pass13-creator.tsx`, `pass14-public.tsx` (`PublicCreatorsDirectory`, `PublicWebMediaKit`, `PublicCampaignShareReportView`, `EventsFilterStrip`, `EventMilestoneProgressCard`).
- **Workspace authentifié** : `dashboard.tsx` (AppShell breadcrumbs + densité `useSyncExternalStore`, `/app/creator` 4 onglets paresseux, `/app/events` V3, Wallet/Activité V2), `creator/{CreatorInquiriesTab,CreatorAudienceTab,CreatorMonetizationTab,CreatorAnalyticsTab}.tsx`, `pass12-cockpit.tsx` (CRM Partenariats V3), `pass14-workspace.tsx` (`CampaignShareReportsPanel`, `ReachBudgetEstimator`, `SecurityPostureCard`, `SecurityActivityLogPanel`), `pass13-wallet-events.tsx`, `pass13-advertiser.tsx` (Shortlists inline edit + CSV, Template duplicate), `profile-editor.tsx` (onglets segmentés + réordonnancement Haut/Bas + split-screen live), `profile-modules.tsx`, `security.tsx` (Centre Sécurité V2), `pass05-security-admin.tsx`, `campaigns.tsx` (`/app/opportunities` 3 onglets + recherche/filtres/tri), `pass05-creator.tsx`, `advertiser/*`, `pass06-promote.tsx`, `promote/*`, `event-studio.tsx`, `growth.tsx`, `admin.tsx`, `admin/*`, `admin-pass02.tsx`, `pass11-admin-ops.tsx`.

### D. Contrats API & BDD principaux

- **BDD (`prisma/schema.prisma`)** : 61 modèles dont `User` (porte `avatarStorageKey`, `brandInquiriesEnabled`, `spotlightBanner Json?`, `serviceOffers Json?` — **pas de table `UserProfile`**), `CampaignShareReport` (`tokenHash` unique SHA-256, `expiresAt`, `revokedAt`, `includeBudget`, `viewCount`), `BrandInquiry` (6 étapes + `creatorNote`, `agreedEstimateLabel`, `followUpAt`, `linkedPostPlanId`), `CreatorShortlist`, `CreatorShortlistItem`, `AdvertiserCampaignTemplate`, `CreatorGoal`, `LedgerAccount/Transaction/Entry`, `RewardUnit`, `XpEntry`, `QuestClaim`, `Event/EventSettlement`, `Campaign`, `Activity`, `ShareLink`, `CreatorCollection`, `AudienceSubscriber`, `AudienceBroadcast`.
- **Nouvelles routes Pass 14 (`src/server/api.ts`)** :
  - Public : `GET /api/creators`, `GET /api/public/reach-estimator`, `GET /api/public/reports/[token]`.
  - Créateur : `POST /api/creator/inquiries/[id]/schedule-post` (idempotent, 0 € / 0 RU).
  - Annonceur / Agence : `GET/POST /api/advertiser/reports`, `POST /api/advertiser/reports/[id]/revoke`, `POST /api/advertiser/shortlists/[id]/update`, `GET /api/advertiser/shortlists/[id]/export` (CSV anti-injection), `POST /api/advertiser/templates/[id]/duplicate`.
  - Sécurité : `POST /api/security/sessions/revoke-others`, `GET /api/security/activity`.

## 4. Commandes de vérification

### Vérifications universelles (Cloud + Local, sans base de données requise)

```sh
pnpm format:check                                                            # Prettier strict
pnpm lint                                                                    # ESLint --max-warnings 0
pnpm typecheck                                                               # prisma generate + next typegen + tsc --noEmit
pnpm audit --prod --audit-level=high                                         # 0 vulnérabilité prod
APP_URL=http://localhost:3000 pnpm test                                      # 25 fichiers · 364 tests unitaires Vitest
DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build        # Build Next.js 16 sans DB active
```

### Vérifications nécessitant PostgreSQL 18 / Chromium / Docker (Local ou VM Cloud avec services démarrés)

```sh
pnpm db:local                                                                # PostgreSQL 18.4 embarqué sur 127.0.0.1:54329 (ruvora + ruvora_test)
pnpm db:migrate && pnpm db:seed                                              # Applique les 18 migrations + seed dev
node scripts/verify-migrations.mjs                                           # Vérifie 18 migrations clean + upgrade + préservation historique économique
DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration                      # 17 fichiers · 126 tests PostgreSQL isolés (refuse la DB non *_test)
pnpm worker:once                                                             # Exécute outbox mail, drops programmés, webhooks, purge rate-limits
pnpm ops:preflight                                                           # Contrôle migrations + équilibre registre somme nulle (netSum=0)
pnpm test:e2e                                                                # 13 specs · 29 parcours Playwright Chromium (1 worker, serveur pnpm dev requis)
```

### Vérifications strictement locales / opérateur

```sh
pnpm dev:configure                                                           # Initialise .env local ignoré par Git (secrets privés)
pnpm mail:inspect --email <email>                                            # Inspection boîte mail dev (ALLOW_DEV_MAIL_INSPECTION=true)
docker build --target migration . && docker build --target runner .          # Validation image production multi-étapes (requiert daemon Docker)
```
