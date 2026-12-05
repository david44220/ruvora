# Ruvora — Architecture & Registre Anti-Doublon (`.memory/ARCHITECTURE.md`)

> Consulter ce registre **avant toute création** de modèle Prisma, route API, service serveur, composant UI, helper `src/lib/` ou dictionnaire i18n afin de réutiliser l'existant.

## 1. Stack technique vérifiée (`package.json`)

- **Framework & UI** : Next.js `16.4.6` (App Router, Turbopack, standalone), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + feuilles CSS modulaires (`src/app/styles/01..08`), `lucide-react` `^0.577.0`.
- **Données & validation** : PostgreSQL `18` (`embedded-postgres` `18.4` en dev local), Prisma `7.10.1` + `@prisma/adapter-pg` `7.10.1` + `pg` `^8.16.3`, Zod `^4.6.7`, Sharp `^0.35.5` (traitement avatars/images).
- **Qualité & tests** : Vitest `5.1.1` (unit + intégration), Playwright `1.63.0` (E2E Chromium, surcharge optionnelle `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`), ESLint `9.39.5`, Prettier `3.9.6`.
- **Runtime & package manager** : `pnpm@11.19.0`, cible CI/prod `Node >=24 <25` (VM Cloud Antigravity actuellement sur Node `22.23.5`).
- **Architecture** : monolithe modulaire sans Redis (PostgreSQL gère aussi les `RateLimit`, le `MailOutbox`, le `WebhookEvent` inbox et les verrous consultatifs `pg_try_advisory_lock`).

## 2. Arborescence commentée

```text
prisma/
  schema.prisma                    # 60 modèles, 8 enums (source de vérité schéma)
  migrations/202609130001..0017/   # 17 migrations SQL forward-only (ne jamais utiliser db push)
src/
  proxy.ts                         # Middleware/Proxy Next 16 (CSP, headers sécurité, locale)
  domains/
    economy/                       # Calculs déterministes purs sans DB (activity, attribution, distribution,
                                   #   event-settlement, events, ledger, margin, referrals, reward-units, shared)
    policy/                        # Règles d'éligibilité versionnées (index.ts)
  server/                          # Services métier, auth, DB transactions, API dispatcher (44 modules + 2 sous-dossiers)
    providers/                     # adapters, conversions, email, payments
    security/                      # approvals, crypto (AES-256-GCM), email, mfa, passkeys, password, totp, webhook-signature
  app/
    api/                           # Routes dédiées (avatars, profile/avatar, PDFs, ZIP, evidence, SSE, ready, webhooks)
                                   #   + dispatcher principal src/app/api/[...path]/route.ts -> src/server/api.ts
    styles/                        # 01-foundation-landing .. 08-pass13-live-shortlists-admin.css (importés via globals.css)
    (pages publiques)              # /, /[handle], /explore, /deals, /offers/[id], /events, /events/[slug],
                                   #   /c/[handle]/[slug], /go/[slug], /go-card/[slug], /r/[handle],
                                   #   /share-card/[kind]/[slug], /embed/[handle], /embed/c/[handle]/[slug],
                                   #   /embed/offer/[handle]/[campaignId], /robots.ts, /sitemap.ts, /manifest.ts
    (pages auth/app)               # /login, /register, /onboarding, /verify-email, /forgot-password, /reset-password,
                                   #   /app/[[...section]], /app/event-studio, /app/referrals, /app/security, /admin
  components/                      # Composants client modulaires (+ sous-dossiers promote/, advertiser/, admin/)
  lib/                             # Helpers partagés (client/serveur) — voir registre ci-dessous
  i18n/                            # messages.ts + pass02..pass13.ts + errors.ts + provider.tsx (parité EN/FR)
scripts/                           # CLI ops, DB locale, seed, worker, vérif migrations, preflight, bootstrap admin
tests/
  unit/                            # 24 fichiers · 356 tests (sans DB)
  integration/                     # 16 fichiers · 120 tests (PostgreSQL isolé *_test)
  e2e/                             # 12 specs · 28 parcours Playwright Chromium
```

## 3. Registre Anti-Doublon des modules existants

### A. Services serveur (`src/server/`)

| Domaine                    | Fichiers existants                                                                                                                                                                                                                                                                  | Responsabilité clé                                                                                                                                                                                                                                                                                                        |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Core & API**             | `api.ts`, `db.ts`, `environment.ts`, `errors.ts`, `logger.ts`, `validation.ts`, `views.ts`                                                                                                                                                                                          | Dispatcher `/api/*`, `atomic()` `SERIALIZABLE` + retries + `withAdvisoryLock`, guards env fail-closed, projections dashboard/cockpit                                                                                                                                                                                      |
| **Auth & Sécurité**        | `auth.ts`, `gdpr.ts`, `risk.ts`, `security/*`                                                                                                                                                                                                                                       | Sessions SHA-256, scrypt2, TOTP/recovery codes, Passkeys WebAuthn, double approbation (`FinancialApproval`), chiffrement AES-256-GCM, export/purge RGPD Art. 17/20 (incluant Spotlight, Rate Card, Shortlists, Templates)                                                                                                 |
| **Économie & Ledger**      | `ledger.ts`, `rules.ts`, `distributions.ts`, `payouts.ts`, `disputes.ts`, `evidence.ts`                                                                                                                                                                                             | Postings double-entrée à somme nulle, règles versionnées, preview/finalisation distributions + Margin Governor, retraits KYC, litiges + pièces jointes                                                                                                                                                                    |
| **Campagnes & Annonceurs** | `campaigns.ts`, `campaign-eligibility.ts`, `activities.ts`, `directory-ugc.ts`, `shortlists.ts`, `workspaces.ts`, `integrations.ts`, `webhooks.ts`, `analytics.ts`                                                                                                                  | CRUD/financement/validation campagnes, invitations créateurs, livrables & threads UGC, **Shortlists créateurs + bulk invite séquentiel + Templates personnels**, workspaces agences, webhooks signés HMAC + inspector, analytics ROI + **Budget Pacing BigInt**                                                           |
| **Créateurs & Croissance** | `profiles.ts`, `avatars.ts`, `attribution.ts`, `referrals.ts`, `promo-codes.ts`, `quests.ts`, `social-promote.ts`, `explore.ts`, `offers.ts`, `collections.ts`, `audience-capture.ts`, `audience-verify.ts`, `retention.ts`, `saved-campaigns.ts`, `brand-inquiries.ts`, `goals.ts` | Profils `/@handle` + **Spotlight + Rate Card**, avatars WebP Sharp, liens `/go/` + `subId` + batch/archive, parrainages, codes promo, quêtes XP, Promote Hub, `/explore`, `/deals`, `/offers/[id]`, Packs `/c/`, abonnés double opt-in & Drops V2, partenariats entrants chiffrés + **export CSV**, objectifs mensuels XP |
| **Événements & Médias**    | `events.ts`, `event-settlement.ts`, `notifications.ts`, `ops-health.ts`, `pdf.ts`, `export.ts`, `share-card.tsx`                                                                                                                                                                    | Événements sponsorisés & settlement + **export `.ics` public**, notifications DB + SSE + marquage lu unitaire, santé ops admin, génération PDF binaire `%PDF-1.4` (Media Kit incluant Rate Card), exports CSV sécurisés, cartes PNG Satori + ETag 304                                                                     |

### B. Helpers partagés (`src/lib/`)

`api.ts` (client fetch + `ApiError`), `budget-alerts.ts`, `campaign-templates.ts`, `collections.ts`, `command-palette.ts`, `hooks.ts`, `ics.ts` (`buildPostPlanIcs` + `buildEventIcs`), `navigation.ts`, `notification-prefs.ts`, `pass13.ts` (Spotlight, Rate Card, 3 modèles réponse inbox, `computeBudgetPacing`, `simulateEventPrizeSplit`, `notificationCategory`, `notificationTargetHref`), `preflight.ts`, `qr.ts`, `retention.ts`, `seo.ts`, `share-recovery.ts`, `smart-routing.ts`, `social-channels.ts`, `social-preview.ts`, `types.ts`, `video-scripts.ts`, `zip.ts`.

### C. Composants UI clés (`src/components/`)

- **Shell & transverses** : `ui.tsx`, `workspace-ui.tsx`, `app-context.tsx`, `toast.tsx`, `notifications-bell.tsx` (V2 onglets + lu unitaire + deep-links), `pwa-mobile.tsx`, `pass10-command-palette.tsx`, `pass13-shortcuts.tsx` (`KeyboardShortcutsController`).
- **Pages publiques** : `landing.tsx`, `public-pages.tsx`, `pass07-explore.tsx`, `pass12-deals.tsx`, `pass08-viral.tsx`, `pass09-collections.tsx`, `pass12-visibility.tsx`, `pass13-creator.tsx` (`LiveProfilePreview`, `PublicSpotlightBanner`, `PublicRateCardSection`).
- **Workspace authentifié** : `dashboard.tsx` (Wallet & Activité V2 + raccourcis), `pass12-cockpit.tsx` (Inbox V2 filtres/notes/modèles/CSV), `pass13-wallet-events.tsx` (`WalletBreakdownCharts`, `PayoutProgressStepper`, `EventCountdownBar`, `EventTop3Podium`, `EventPrizeSimulatorCard`), `pass13-advertiser.tsx` (`CreatorShortlistsPanel`, `BudgetPacingPanel`, `AdvertiserPersonalTemplatesPanel`), `profile-editor.tsx` (split-screen live), `profile-modules.tsx`, `security.tsx`, `pass05-security-admin.tsx`, `campaigns.tsx`, `advertiser/*`, `pass06-promote.tsx`, `promote/*`, `event-studio.tsx`, `growth.tsx`, `admin.tsx` (shell 5 onglets paresseux), `admin/{types,AdminModerationTab,AdminEconomyTab,AdminEventsApprovalsTab,AdminOpsTab,AdminRiskAuditTab}.tsx`, `admin-pass02.tsx`, `pass11-admin-ops.tsx`.

### D. Contrats API & BDD principaux

- **BDD (`prisma/schema.prisma`)** : 60 modèles dont `User` (porte `avatarStorageKey`, `brandInquiriesEnabled`, `spotlightBanner Json?`, `serviceOffers Json?` — **pas de table `UserProfile`**), `CreatorShortlist`, `CreatorShortlistItem`, `AdvertiserCampaignTemplate`, `BrandInquiry` (`creatorNote`), `CreatorGoal`, `LedgerAccount/Transaction/Entry`, `RewardUnit`, `XpEntry`, `QuestClaim`, `Event/EventSettlement`, `Campaign`, `Activity`, `ShareLink`, `CreatorCollection`, `AudienceSubscriber`, `AudienceBroadcast`.
- **Nouvelles routes Pass 13 (`src/server/api.ts`)** :
  - Public : `GET /api/events/[slug]/ics` (`text/calendar; charset=utf-8`).
  - Créateur : `GET /api/creator/inquiries/export` (CSV anti-injection).
  - Annonceur / Agence : `GET/POST /api/advertiser/shortlists`, `POST /api/advertiser/shortlists/[id]/delete`, `POST /api/advertiser/shortlists/[id]/items`, `POST /api/advertiser/shortlists/[id]/items/[creatorId]/remove`, `POST /api/advertiser/shortlists/[id]/invite`, `GET/POST /api/advertiser/templates`, `POST /api/advertiser/templates/[id]/delete`.
  - Notifications : `POST /api/notifications/read` accepte `{ ids: [id] }` pour le marquage lu unitaire.

## 4. Commandes de vérification

### Vérifications universelles (Cloud + Local, sans base de données requise)

```sh
pnpm format:check                                                            # Prettier strict
pnpm lint                                                                    # ESLint --max-warnings 0
pnpm typecheck                                                               # prisma generate + next typegen + tsc --noEmit
pnpm audit --prod --audit-level=high                                         # 0 vulnérabilité prod
APP_URL=http://localhost:3000 pnpm test                                      # 24 fichiers · 356 tests unitaires Vitest
DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build        # Build Next.js 16 sans DB active
```

### Vérifications nécessitant PostgreSQL 18 / Chromium / Docker (Local ou VM Cloud avec services démarrés)

```sh
pnpm db:local                                                                # PostgreSQL 18.4 embarqué sur 127.0.0.1:54329 (ruvora + ruvora_test)
pnpm db:migrate && pnpm db:seed                                              # Applique les 17 migrations + seed dev
node scripts/verify-migrations.mjs                                           # Vérifie 17 migrations clean + upgrade + préservation historique économique
DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration                      # 16 fichiers · 120 tests PostgreSQL isolés (refuse la DB non *_test)
pnpm worker:once                                                             # Exécute outbox mail, drops programmés, webhooks, purge rate-limits
pnpm ops:preflight                                                           # Contrôle migrations + équilibre registre somme nulle (netSum=0)
pnpm test:e2e                                                                # 12 specs · 28 parcours Playwright Chromium (1 worker, serveur pnpm dev requis)
```

### Vérifications strictement locales / opérateur

```sh
pnpm dev:configure                                                           # Initialise .env local ignoré par Git (secrets privés)
pnpm mail:inspect --email <email>                                            # Inspection boîte mail dev (ALLOW_DEV_MAIL_INSPECTION=true)
docker build --target migration . && docker build --target runner .          # Validation image production multi-étapes (requiert daemon Docker)
```
