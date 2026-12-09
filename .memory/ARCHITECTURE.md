# Ruvora — Architecture & Registre Anti-Doublon (`.memory/ARCHITECTURE.md`)

> Consulter ce registre **avant toute création** de modèle Prisma, route API, service serveur, composant UI, helper `src/lib/` ou dictionnaire i18n afin de réutiliser l'existant.

## 1. Stack technique vérifiée (`package.json`)

- **Framework & UI** : Next.js `16.4.6` (App Router, Turbopack, standalone), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + feuilles CSS modulaires (`src/app/styles/01..11`), `lucide-react` `^0.577.0`.
- **Données & validation** : PostgreSQL `18` (`embedded-postgres` `18.4` en dev local), Prisma `7.10.1` + `@prisma/adapter-pg` `7.10.1` + `pg` `^8.16.3`, Zod `^4.6.7`, Sharp `^0.35.5` (traitement avatars/images).
- **Qualité & tests** : Vitest `5.1.1` (unit + intégration), Playwright `1.63.0` (E2E Chromium, surcharge optionnelle `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`), ESLint `9.39.5`, Prettier `3.9.6`.
- **Runtime & package manager** : `pnpm@11.19.0`, cible CI/prod `Node >=24 <25` (VM Cloud Antigravity actuellement sur Node `22.23.5`).
- **Architecture** : monolithe modulaire sans Redis (PostgreSQL gère aussi les `RateLimit`, le `MailOutbox`, le `WebhookEvent` inbox et les verrous consultatifs `pg_try_advisory_lock`).

## 2. Arborescence commentée

```text
prisma/
  schema.prisma                    # 62 modèles, 8 enums (source de vérité schéma)
  migrations/202609130001..0019/   # 19 migrations SQL forward-only (ne jamais utiliser db push)
src/
  proxy.ts                         # Middleware/Proxy Next 16 (CSP, headers sécurité, locale)
  domains/
    economy/                       # Calculs déterministes purs sans DB (activity, attribution, distribution,
                                   #   event-settlement, events, ledger, margin, referrals, reward-units, shared)
    policy/                        # Règles d'éligibilité versionnées (index.ts)
  server/                          # Services métier, auth, DB transactions, API dispatcher (47 modules + 2 sous-dossiers)
    providers/                     # adapters, conversions, email, payments
    security/                      # approvals, crypto (AES-256-GCM), email, mfa, passkeys, password, totp, webhook-signature
  app/
    api/                           # Routes dédiées (avatars, profile/avatar, PDFs dont proposal-pdf, ZIP, evidence, SSE, ready, webhooks)
                                   #   + dispatcher principal src/app/api/[...path]/route.ts -> src/server/api.ts
    styles/                        # 01-foundation-landing .. 11-pass16-clarity-ux-calendar.css (importés via globals.css)
    (pages publiques)              # /, /[handle], /economy, /packs, /creators, /media-kit/[handle], /reports/[token], /explore,
                                   #   /deals, /offers/[id], /events, /events/[slug], /c/[handle]/[slug],
                                   #   /go/[slug], /go-card/[slug], /r/[handle], /share-card/[kind]/[slug],
                                   #   /embed/[handle], /embed/c/[handle]/[slug], /embed/offer/[handle]/[campaignId],
                                   #   /robots.ts, /sitemap.ts, /manifest.ts
    (pages auth/app)               # /login, /register, /onboarding, /verify-email, /forgot-password, /reset-password,
                                   #   /app/[[...section]], /app/event-studio, /app/referrals, /app/security, /admin
  components/                      # Composants client modulaires (+ sous-dossiers promote/, creator/, advertiser/, admin/)
  lib/                             # Helpers partagés (client/serveur) — voir registre ci-dessous
  i18n/                            # messages.ts + pass02..pass16.ts + errors.ts + provider.tsx (parité EN/FR)
scripts/                           # CLI ops, DB locale, seed, worker, vérif migrations, preflight, bootstrap admin
tests/
  unit/                            # 27 fichiers · 381 tests (sans DB)
  integration/                     # 19 fichiers · 134 tests (PostgreSQL isolé *_test)
  e2e/                             # 15 specs · 31 parcours Playwright Chromium
```

## 3. Registre Anti-Doublon des modules existants

### A. Services serveur (`src/server/`)

| Domaine                    | Fichiers existants                                                                                                                                                                                                                                                                                            | Responsabilité clé                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Core & API**             | `api.ts`, `db.ts`, `environment.ts`, `errors.ts`, `logger.ts`, `validation.ts`, `views.ts`                                                                                                                                                                                                                    | Dispatcher `/api/*`, `atomic()` `SERIALIZABLE` + retries + `withAdvisoryLock`, guards env fail-closed + `appOrigin()` canonique, projections dashboard/cockpit                                                                                                                                                                                                           |
| **Auth & Sécurité**        | `auth.ts`, `gdpr.ts`, `risk.ts`, `security/*`                                                                                                                                                                                                                                                                 | Sessions SHA-256, scrypt2, TOTP/recovery codes, Passkeys WebAuthn, révocation 1-clic autres sessions + journal personnel sécurité (`mfa.ts`), double approbation (`FinancialApproval`), chiffrement AES-256-GCM, export/purge RGPD Art. 17/20 (incluant `SavedOpportunityFilter`, `CampaignShareReport`, CRM V3, Spotlight, Rate Card, Shortlists, Templates)            |
| **Économie & Ledger**      | `ledger.ts`, `rules.ts`, `distributions.ts`, `payouts.ts`, `disputes.ts`, `evidence.ts`                                                                                                                                                                                                                       | Postings double-entrée à somme nulle, règles versionnées, preview/finalisation distributions + Margin Governor, retraits KYC, litiges + pièces jointes                                                                                                                                                                                                                   |
| **Campagnes & Annonceurs** | `campaigns.ts`, `campaign-eligibility.ts`, `campaign-reports.ts`, `activities.ts`, `directory-ugc.ts`, `shortlists.ts`, `workspaces.ts`, `integrations.ts`, `webhooks.ts`, `analytics.ts`, `pass15.ts`                                                                                                        | CRUD/financement/validation campagnes (+ alertes `CAMPAIGN_MATCH` sur veilles sauvegardées), Rapports clients révocables SHA-256, invitations, livrables & threads UGC, Shortlists & Templates Pro, workspaces agences, webhooks signés HMAC, analytics ROI + Budget Pacing + Cohortes hebdomadaires & qualité créateurs (`pass15.ts`)                                   |
| **Créateurs & Croissance** | `profiles.ts`, `avatars.ts`, `attribution.ts`, `referrals.ts`, `promo-codes.ts`, `quests.ts`, `social-promote.ts`, `explore.ts`, `offers.ts`, `collections.ts`, `audience-capture.ts`, `audience-verify.ts`, `retention.ts`, `saved-campaigns.ts`, `brand-inquiries.ts`, `goals.ts`, `pass15.ts`, `pass16.ts` | Profils `/@handle` + Spotlight + Rate Card, **vCard `.vcf` RFC 6350 zéro-PII & Calendrier éditorial unifié `.ics` (`pass16.ts`)**, Annuaire `/creators`, Annuaire `/packs`, Trust Center `/economy`, vérification live `@handle`, Veilles `SavedOpportunityFilter`, avatars WebP Sharp, liens `/go/` + `subId`, parrainages, codes promo, quêtes XP, Promote Hub, CRM V3 |
| **Événements & Médias**    | `events.ts`, `event-settlement.ts`, `notifications.ts`, `ops-health.ts`, `pdf.ts`, `export.ts`, `share-card.tsx`, `pass15.ts`                                                                                                                                                                                 | Événements sponsorisés & settlement + `.ics` public + export CSV classements, notifications DB + SSE, santé ops admin (`oldestPendingAt` `MailOutbox`/`WebhookEvent`), génération PDF binaire `%PDF-1.4` (`generateInquiryProposalPdf`, Media Kit, relevés/factures), `csvCell` canonique anti-injection + exports CSV Referrals/Activity/Audit, Satori PNG              |

### B. Helpers partagés (`src/lib/`)

`api.ts` (client fetch + `ApiError`), `budget-alerts.ts`, `campaign-templates.ts`, `collections.ts`, `command-palette.ts` (`⌘K` V3 recents + contextuels), `hooks.ts` (`useResource` supporte `path: string | null`), `ics.ts` (`escapeIcsText`, `formatUtcIcsDate`, `buildPostPlanIcs`, `buildEventIcs`), `navigation.ts`, `notification-prefs.ts`, `pass13.ts`, `pass14.ts`, `pass15.ts`, `pass16.ts` (`hasLegalDisclosure`, `appendLegalDisclosure`, `computeProfileLinkHealth`, `computeWhatIfScenarios`, `buildMonthGrid`, `buildUnifiedCalendarIcs`, `buildPublicCreatorVCard`, `groupNotificationsByDateBucket`, `parseCompareHandlesParam`, `serializeCompareHandlesParam`, `buildCreatorCompareCsv`, `filterAndPaginateLedgerEntries`, `paginateItems`, `recordRecentPaletteAction`), `preflight.ts`, `qr.ts`, `retention.ts`, `seo.ts`, `share-recovery.ts`, `smart-routing.ts`, `social-channels.ts`, `social-preview.ts`, `types.ts`, `video-scripts.ts`, `zip.ts`.

### C. Composants UI clés (`src/components/`)

- **Shell & transverses** : `ui.tsx` (`PublicNav` avec menu déroulant accessible `Découvrir ▾` + `/economy` + `Footer`), `workspace-ui.tsx` (`EventCard` avec prop `priority` LCP), `app-context.tsx`, `toast.tsx`, `notifications-bell.tsx` (V3 groupage chronologique + `Marquer cet onglet lu` + pastille SSE live), `pwa-mobile.tsx`, `pass10-command-palette.tsx` (V3 `Récents` + `Pour cette page`), `pass13-shortcuts.tsx`.
- **Pages publiques** : `landing.tsx`, `public-pages.tsx` (lien `.vcf` sur `/@handle` + `priority` LCP `/events`), `pass07-explore.tsx` (`WhatIfBudgetScenariosCard`), `pass12-deals.tsx`, `pass08-viral.tsx` (`LegalDisclosureAssistant` sur `/offers/[id]`), `pass09-collections.tsx`, `pass12-visibility.tsx`, `pass13-creator.tsx`, `pass14-public.tsx` (`initialCompare` SSR-safe + lien `.vcf` `/media-kit/[handle]`), `pass15-public.tsx` (`EconomyLifecycleFlowCard` sur `/economy` + `Copier lien partagé` & `Exporter CSV` dans `CreatorCompareBarAndModal`), `pass16-clarity.tsx` (`ProfileLinkHealthCard`, `UnifiedEditorialCalendar`, `LegalDisclosureAssistant`, `WhatIfBudgetScenariosCard`, `EconomyLifecycleFlowCard`).
- **Workspace authentifié** : `dashboard.tsx` (`AppShell` rail desktop `76px` repliable, `OverviewScreen` 3 onglets URL, `WalletScreen` 3 onglets URL + Registre V3 filtre/tri/pagination, `ActivityScreen` tri/pagination), `creator/*`, `pass12-cockpit.tsx` (CRM V3 cartes compactes repliables + `Tout déplier`), `pass14-workspace.tsx`, `pass15-workspace.tsx`, `pass13-wallet-events.tsx`, `pass13-advertiser.tsx`, `profile-editor.tsx` (`ProfileLinkHealthCard` 0–100), `profile-modules.tsx`, `security.tsx`, `pass05-security-admin.tsx`, `pass05-advertiser.tsx`, `campaigns.tsx` (`CampaignForm` stepper 3 étapes + `whatIfPreset`), `pass05-creator.tsx`, `advertiser/*` (`WhatIfBudgetScenariosCard` 1-clic apply), `pass06-promote.tsx`, `promote/*` (`PromoteStudioTab` sous-pilules focus + `LegalDisclosureAssistant`, `PromoteAudienceTab` `UnifiedEditorialCalendar`), `event-studio.tsx`, `growth.tsx`, `admin.tsx`, `admin/*`, `admin-pass02.tsx`, `pass11-admin-ops.tsx`.

### D. Contrats API & BDD principaux

- **BDD (`prisma/schema.prisma`)** : 62 modèles, 19 migrations SQL (inchangés en Pass 16).
- **Nouvelles routes Pass 16 (`src/server/api.ts` + `src/server/pass16.ts`)** :
  - Public : `GET /api/public/profiles/[handle]/vcard` (`text/vcard; charset=utf-8`, RFC 6350, zéro e-mail PII, rate-limité, 404 pour comptes invalides/suspendus/anonymisés).
  - Créateur authentifié : `GET /api/creator/calendar` (fusionne `CreatorPostPlan`, `BrandInquiry.followUpAt` et échéances `Event` à 0 € / 0 RU), `GET /api/creator/calendar/ics` (`text/calendar; charset=utf-8`, RFC 5545).
- **Routes Pass 15 conservées** : `GET /api/public/trust-metrics`, `GET /api/public/packs`, `GET /api/public/handle-available`, `/api/opportunities/filters`, `GET /api/creator/inquiries/[id]/proposal-pdf`, `GET /api/events/[slug]/leaderboard/export`, `GET /api/referrals/export`, `GET /api/activity/export`, `GET /api/admin/audit/export`, `GET /api/advertiser/analytics/cohorts`.

## 4. Commandes de vérification

### Vérifications universelles (Cloud + Local, sans base de données requise)

```sh
pnpm format:check                                                            # Prettier strict
pnpm lint                                                                    # ESLint --max-warnings 0
pnpm typecheck                                                               # prisma generate + next typegen + tsc --noEmit
pnpm audit --prod --audit-level=high                                         # 0 vulnérabilité prod
APP_URL=http://localhost:3000 pnpm test                                      # 27 fichiers · 381 tests unitaires Vitest
DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build        # Build Next.js 16 sans DB active
```

### Vérifications nécessitant PostgreSQL 18 / Chromium / Docker (Local ou VM Cloud avec services démarrés)

```sh
pnpm db:local                                                                # PostgreSQL 18.4 embarqué sur 127.0.0.1:54329 (ruvora + ruvora_test)
pnpm db:migrate && pnpm db:seed                                              # Applique les 19 migrations + seed dev
node scripts/verify-migrations.mjs                                           # Vérifie 19 migrations clean + upgrade + préservation historique économique
DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration                      # 19 fichiers · 134 tests PostgreSQL isolés (refuse la DB non *_test)
pnpm worker:once                                                             # Exécute outbox mail, drops programmés, webhooks, purge rate-limits
pnpm ops:preflight                                                           # Contrôle migrations + équilibre registre somme nulle (netSum=0)
pnpm test:e2e                                                                # 15 specs · 31 parcours Playwright Chromium (1 worker, serveur pnpm dev requis)
```

### Vérifications strictement locales / opérateur

```sh
pnpm dev:configure                                                           # Initialise .env local ignoré par Git (secrets privés)
pnpm mail:inspect --email <email>                                            # Inspection boîte mail dev (ALLOW_DEV_MAIL_INSPECTION=true)
docker build --target migration . && docker build --target runner .          # Validation image production multi-étapes (requiert daemon Docker)
```
