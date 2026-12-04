# Ruvora — Architecture & Registre Anti-Doublon (`.memory/ARCHITECTURE.md`)

> Consulter ce registre **avant toute création** de modèle Prisma, route API, service serveur, composant UI, helper `src/lib/` ou dictionnaire i18n afin de réutiliser l'existant.

## 1. Stack technique vérifiée (`package.json`)

- **Framework & UI** : Next.js `16.4.6` (App Router, Turbopack, standalone), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + feuilles CSS modulaires (`src/app/styles/01..07`), `lucide-react` `^0.577.0`.
- **Données & validation** : PostgreSQL `18` (`embedded-postgres` `18.4` en dev local), Prisma `7.10.1` + `@prisma/adapter-pg` `7.10.1` + `pg` `^8.16.3`, Zod `^4.6.7`, Sharp `^0.35.5` (traitement avatars/images).
- **Qualité & tests** : Vitest `5.1.1` (unit + intégration), Playwright `1.63.0` (E2E Chromium), ESLint `9.39.5`, Prettier `3.9.6`.
- **Runtime & package manager** : `pnpm@11.19.0`, cible CI/prod `Node >=24 <25` (VM Cloud Antigravity actuellement sur Node `22.23.5`).
- **Architecture** : monolithe modulaire sans Redis (PostgreSQL gère aussi les `RateLimit`, le `MailOutbox`, le `WebhookEvent` inbox et les verrous consultatifs `pg_try_advisory_lock`).

## 2. Arborescence commentée

```text
prisma/
  schema.prisma                    # 57 modèles, 8 enums (source de vérité schéma)
  migrations/202609130001..0016/   # 16 migrations SQL forward-only (ne jamais utiliser db push)
src/
  proxy.ts                         # Middleware/Proxy Next 16 (CSP, headers sécurité, locale)
  domains/
    economy/                       # Calculs déterministes purs sans DB (activity, attribution, distribution,
                                   #   event-settlement, events, ledger, margin, referrals, reward-units, shared)
    policy/                        # Règles d'éligibilité versionnées (index.ts)
  server/                          # Services métier, auth, DB transactions, API dispatcher (43 modules + 2 sous-dossiers)
    providers/                     # adapters, conversions, email, payments
    security/                      # approvals, crypto (AES-256-GCM), email, mfa, passkeys, password, totp, webhook-signature
  app/
    api/                           # Routes dédiées (avatars, profile/avatar, PDFs, ZIP, evidence, SSE, ready, webhooks)
                                   #   + dispatcher principal src/app/api/[...path]/route.ts -> src/server/api.ts
    styles/                        # 01-foundation-landing .. 07-pass12-cockpit-visibility.css (importés via globals.css)
    (pages publiques)              # /, /[handle], /explore, /deals, /offers/[id], /events, /events/[slug],
                                   #   /c/[handle]/[slug], /go/[slug], /go-card/[slug], /r/[handle],
                                   #   /share-card/[kind]/[slug], /embed/[handle], /embed/c/[handle]/[slug],
                                   #   /embed/offer/[handle]/[campaignId], /robots.ts, /sitemap.ts, /manifest.ts
    (pages auth/app)               # /login, /register, /onboarding, /verify-email, /forgot-password, /reset-password,
                                   #   /app/[[...section]], /app/event-studio, /app/referrals, /app/security, /admin
  components/                      # Composants client modulaires (+ sous-dossiers promote/ et advertiser/)
  lib/                             # Helpers partagés (client/serveur) — voir registre ci-dessous
  i18n/                            # messages.ts + pass02..pass12.ts + errors.ts + provider.tsx (parité EN/FR)
scripts/                           # CLI ops, DB locale, seed, worker, vérif migrations, preflight, bootstrap admin
tests/
  unit/                            # 23 fichiers · 347 tests (sans DB)
  integration/                     # 15 fichiers · 115 tests (PostgreSQL isolé *_test)
  e2e/                             # 11 specs · 27 parcours Playwright Chromium
```

## 3. Registre Anti-Doublon des modules existants

### A. Services serveur (`src/server/`)

| Domaine                    | Fichiers existants                                                                                                                                                                                                                                                                  | Responsabilité clé                                                                                                                                                                                                                                                                                               |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Core & API**             | `api.ts`, `db.ts`, `environment.ts`, `errors.ts`, `logger.ts`, `validation.ts`, `views.ts`                                                                                                                                                                                          | Dispatcher `/api/*`, `atomic()` `SERIALIZABLE` + retries + `withAdvisoryLock`, guards env fail-closed, projections dashboard/cockpit                                                                                                                                                                             |
| **Auth & Sécurité**        | `auth.ts`, `gdpr.ts`, `risk.ts`, `security/*`                                                                                                                                                                                                                                       | Sessions SHA-256, scrypt2, TOTP/recovery codes, Passkeys WebAuthn, double approbation (`FinancialApproval`), chiffrement AES-256-GCM, export/purge RGPD Art. 17/20                                                                                                                                               |
| **Économie & Ledger**      | `ledger.ts`, `rules.ts`, `distributions.ts`, `payouts.ts`, `disputes.ts`, `evidence.ts`                                                                                                                                                                                             | Postings double-entrée à somme nulle, règles versionnées, preview/finalisation distributions + Margin Governor, retraits KYC, litiges + pièces jointes                                                                                                                                                           |
| **Campagnes & Annonceurs** | `campaigns.ts`, `campaign-eligibility.ts`, `activities.ts`, `directory-ugc.ts`, `workspaces.ts`, `integrations.ts`, `webhooks.ts`, `analytics.ts`                                                                                                                                   | CRUD/financement/validation campagnes, invitations créateurs, livrables & threads UGC, workspaces agences, webhooks signés HMAC + inspector, analytics ROI                                                                                                                                                       |
| **Créateurs & Croissance** | `profiles.ts`, `avatars.ts`, `attribution.ts`, `referrals.ts`, `promo-codes.ts`, `quests.ts`, `social-promote.ts`, `explore.ts`, `offers.ts`, `collections.ts`, `audience-capture.ts`, `audience-verify.ts`, `retention.ts`, `saved-campaigns.ts`, `brand-inquiries.ts`, `goals.ts` | Profils `/@handle`, avatars WebP Sharp, liens `/go/` + `subId` + batch/archive, parrainages, codes promo, quêtes XP, Promote Hub, `/explore`, `/deals`, `/offers/[id]`, Packs `/c/`, abonnés double opt-in & Drops V2 (dont `processScheduledBroadcasts`), partenariats entrants chiffrés, objectifs mensuels XP |
| **Événements & Médias**    | `events.ts`, `event-settlement.ts`, `notifications.ts`, `ops-health.ts`, `pdf.ts`, `export.ts`, `share-card.tsx`                                                                                                                                                                    | Événements sponsorisés & settlement, notifications DB + SSE, santé ops admin, génération PDF binaire `%PDF-1.4`, exports CSV sécurisés, cartes PNG Satori + ETag 304                                                                                                                                             |

### B. Helpers partagés (`src/lib/`)

`api.ts` (client fetch + `ApiError`), `budget-alerts.ts`, `campaign-templates.ts`, `collections.ts`, `command-palette.ts`, `hooks.ts`, `ics.ts`, `navigation.ts`, `notification-prefs.ts`, `preflight.ts`, `qr.ts` (QR SVG zéro dépendance), `retention.ts`, `seo.ts` (JSON-LD & canonical), `share-recovery.ts`, `smart-routing.ts`, `social-channels.ts` (dont 3 angles de script), `social-preview.ts`, `types.ts`, `video-scripts.ts`, `zip.ts` (archive ZIP pure JS).

### C. Composants UI clés (`src/components/`)

- **Shell & transverses** : `ui.tsx` (incluant `AvatarBadge`, `PublicNav`, `Footer`, `Eyebrow`, `ButtonLink`, `SkeletonPanel`), `workspace-ui.tsx`, `app-context.tsx`, `toast.tsx` (`ToastProvider`, `useToast`), `notifications-bell.tsx`, `pwa-mobile.tsx`, `pass10-command-palette.tsx`.
- **Pages publiques** : `landing.tsx` (avec vitrine SSR live), `public-pages.tsx` (`/@handle` + onglets filtres), `pass07-explore.tsx` (`/explore`), `pass12-deals.tsx` (`/deals`), `pass08-viral.tsx` (`/offers/[id]`), `pass09-collections.tsx` (`/c/[handle]/[slug]`), `pass12-visibility.tsx` (`ShareQrModal`, `OpenGraphPreviewCard`, `PublicBrandInquirySection`).
- **Workspace authentifié** : `dashboard.tsx`, `pass12-cockpit.tsx` (`OverviewCockpit`, `CreatorGoalsCard`, `BrandInquiriesInboxPanel`), `profile-editor.tsx`, `profile-modules.tsx`, `security.tsx`, `pass05-security-admin.tsx`, `campaigns.tsx` (shell 4 onglets annonceur), `advertiser/{AdvertiserCampaignsTab,AdvertiserCreatorsTab,AdvertiserAnalyticsTab,AdvertiserOpsTab}.tsx`, `pass06-promote.tsx` (shell 4 onglets promote), `promote/{PromoteStudioTab,PromotePacksTab,PromoteAudienceTab,PromoteStatsTab,types}.tsx`, `event-studio.tsx`, `growth.tsx`, `admin.tsx`, `admin-pass02.tsx`, `pass11-admin-ops.tsx`.

### D. Contrats API & BDD principaux

- **BDD (`prisma/schema.prisma`)** : 57 modèles dont `User` (porte directement `avatarStorageKey` & `brandInquiriesEnabled` — **pas de table `UserProfile`**), `LedgerAccount/Transaction/Entry`, `RewardUnit`, `XpEntry`, `QuestClaim`, `Event/EventMembership/EventPoint/EventSettlement`, `Campaign`, `Activity`, `ShareLink`, `AttributionContext`, `GrowthEvent`, `CreatorCollection` (**pas `LinkCollection`**), `AudienceSubscriber`, `AudienceBroadcast` (`status`, `sourceFilter`, `scheduledFor`, `sentAt`), `BrandInquiry` (`contactEmailCiphertext`, `budgetRange`, `status`), `CreatorGoal` (`periodMonth`, unique `(userId, periodMonth)`).
- **Routes dédiées (`src/app/api/`)** :
  - `POST/DELETE /api/profile/avatar` (corps JSON jusqu'à 3,2 Mo hors limite 32 Ko de `readJson`), `GET /api/avatars/[handle]`
  - `GET /api/ready`, `GET /api/notifications/stream`, `POST /api/webhooks/[provider]`
  - `POST /api/evidence/upload`, `GET /api/evidence/[id]`
  - `GET /api/media-kit/[handle]`, `GET /api/promote/media-kit-zip`, `GET /api/campaigns/[id]/brief-pdf`, `GET /api/campaigns/[id]/report-pdf`, `GET /api/invoices/advertiser/[period]`, `GET /api/statements/creator/[period]`
- **Routes principales du dispatcher (`src/server/api.ts`)** :
  - Public : `GET /api/health`, `/api/explore`, `/api/deals`, `/api/landing/showcase`, `/api/leaderboard`, `/api/offers/[id]`, `/api/collections/[handle]/[slug]`, `/api/events`, `POST /api/profiles/[handle]/inquiries`, `/api/profiles/[handle]/link-click`, `/api/audience/[handle]/subscribe`, `/api/audience/confirm`, `/api/audience/unsubscribe`, `/api/attribution/start`.
  - Créateur / Promote : `GET /api/dashboard`, `/api/promote/hub`, `/api/promote/subid-export`, `/api/promote/audience/export`, `/api/creator/inquiries`, `/api/creator/goals`, `POST /api/shares`, `/api/shares/batch`, `/api/shares/[id]/archive`, `/api/promote/audience/broadcasts`, `/api/promote/audience/broadcasts/[id]/cancel`, `/api/creator/inquiries/[id]/status`, `/api/creator/goals`, `/api/creator/goals/claim`.
  - Cartes OG/Story : `GET /share-card/[kind]/[slug]` (`profile`, `campaign`, `event`, `collection`, `milestone`, `referral`).

## 4. Commandes de vérification

### Vérifications universelles (Cloud + Local, sans base de données requise)

```sh
pnpm format:check                                                            # Prettier strict
pnpm lint                                                                    # ESLint --max-warnings 0
pnpm typecheck                                                               # prisma generate + next typegen + tsc --noEmit
pnpm audit --prod --audit-level=high                                         # 0 vulnérabilité prod
APP_URL=http://localhost:3000 pnpm test                                      # 23 fichiers · 347 tests unitaires Vitest
DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build        # Build Next.js 16 sans DB active
```

### Vérifications nécessitant PostgreSQL 18 / Chromium / Docker (Local ou VM Cloud avec services démarrés)

```sh
pnpm db:local                                                                # PostgreSQL 18.4 embarqué sur 127.0.0.1:54329 (ruvora + ruvora_test)
pnpm db:migrate && pnpm db:seed                                              # Applique les 16 migrations + seed dev
node scripts/verify-migrations.mjs                                           # Vérifie migrations clean + upgrade + préservation historique économique
DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration                      # 15 fichiers · 115 tests PostgreSQL isolés (refuse la DB non *_test)
pnpm worker:once                                                             # Exécute outbox mail, drops programmés, webhooks, purge rate-limits
pnpm ops:preflight                                                           # Contrôle migrations + équilibre registre somme nulle (netSum=0)
pnpm test:e2e                                                                # 11 specs · 27 parcours Playwright Chromium (1 worker, serveur pnpm dev requis)
```

### Vérifications strictement locales / opérateur

```sh
pnpm dev:configure                                                           # Initialise .env local ignoré par Git (secrets privés)
pnpm mail:inspect --email <email>                                            # Inspection boîte mail dev (ALLOW_DEV_MAIL_INSPECTION=true)
docker build --target migration . && docker build --target runner .          # Validation image production multi-étapes (requiert daemon Docker)
```
