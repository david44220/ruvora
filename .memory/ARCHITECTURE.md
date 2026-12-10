# Ruvora — Architecture & Registre Anti-Doublon (`.memory/ARCHITECTURE.md`)

> Consulter ce registre **avant toute création** de modèle Prisma, route API, service serveur, composant UI, helper `src/lib/` ou dictionnaire i18n afin de réutiliser l'existant.

## 1. Stack technique vérifiée (`package.json`)

- **Framework & UI** : Next.js `16.4.6` (App Router, Turbopack, standalone), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + feuilles CSS modulaires (`src/app/styles/01..12`), `lucide-react` `^0.577.0`.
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
  server/                          # Services métier, auth, DB transactions, API dispatcher (48 modules + 2 sous-dossiers)
    providers/                     # adapters, conversions, email, payments
    security/                      # approvals, crypto (AES-256-GCM), email, mfa, passkeys, password, totp, webhook-signature
  app/
    api/                           # Routes dédiées (accounting/monthly-zip, avatars, profile/avatar, PDFs dont proposal-pdf, ZIP, evidence, SSE, ready, webhooks)
                                   #   + dispatcher principal src/app/api/[...path]/route.ts -> src/server/api.ts
    styles/                        # 01-foundation-landing .. 12-pass17-visual-ux-archive.css (importés via globals.css)
    (pages publiques)              # /, /[handle], /economy, /packs, /creators, /media-kit/[handle], /reports/[token], /explore,
                                   #   /deals, /offers/[id], /events, /events/[slug], /c/[handle]/[slug],
                                   #   /go/[slug], /go-card/[slug], /r/[handle], /share-card/[kind]/[slug],
                                   #   /embed/[handle], /embed/c/[handle]/[slug], /embed/offer/[handle]/[campaignId],
                                   #   /robots.ts, /sitemap.ts, /manifest.ts
    (pages auth/app)               # /login, /register, /onboarding, /verify-email, /forgot-password, /reset-password,
                                   #   /app/[[...section]], /app/event-studio, /app/referrals, /app/security, /admin
  components/                      # Composants client modulaires (+ sous-dossiers promote/, creator/, advertiser/, admin/)
  lib/                             # Helpers partagés (client/serveur) — voir registre ci-dessous
  i18n/                            # messages.ts + pass02..pass17.ts + errors.ts + provider.tsx (parité EN/FR)
scripts/                           # CLI ops, DB locale, seed, worker, vérif migrations, preflight, bootstrap admin
tests/
  unit/                            # 28 fichiers · 393 tests (sans DB)
  integration/                     # 20 fichiers · 138 tests (PostgreSQL isolé *_test)
  e2e/                             # 16 specs · 32 parcours Playwright Chromium
```

## 3. Registre Anti-Doublon des modules existants

### A. Services serveur (`src/server/`)

| Domaine                    | Fichiers existants                                                                                                                                                                                                                                                                                                         | Responsabilité clé                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Core & API**             | `api.ts`, `db.ts`, `environment.ts`, `errors.ts`, `logger.ts`, `validation.ts`, `views.ts`                                                                                                                                                                                                                                 | Dispatcher `/api/*`, `atomic()` `SERIALIZABLE` + retries + `withAdvisoryLock`, guards env fail-closed + `appOrigin()` canonique, projections dashboard/cockpit (`overdueBrandFollowUps`)                                                                                                                                                                                                 |
| **Auth & Sécurité**        | `auth.ts`, `gdpr.ts`, `risk.ts`, `security/*`, `pass17.ts`                                                                                                                                                                                                                                                                 | Sessions SHA-256, scrypt2, TOTP/recovery codes, Passkeys WebAuthn, révocation 1-clic autres sessions + journal personnel sécurité (`mfa.ts`) + **export CSV/JSON signé SHA-256 (`exportPersonalSecurityActivity`, `pass17.ts`)**, double approbation (`FinancialApproval`), chiffrement AES-256-GCM, export/purge RGPD Art. 17/20                                                        |
| **Économie & Ledger**      | `ledger.ts`, `rules.ts`, `distributions.ts`, `payouts.ts`, `disputes.ts`, `evidence.ts`, `pass17.ts`                                                                                                                                                                                                                       | Postings double-entrée à somme nulle, règles versionnées, preview/finalisation distributions + Margin Governor, retraits KYC, litiges + pièces jointes, **archive comptable mensuelle 1-clic `.ZIP` (`generateMonthlyAccountingZip`, `%PDF-1.4` + CSV registre/activités + manifeste SHA-256 à 0 € / 0 RU)**                                                                             |
| **Campagnes & Annonceurs** | `campaigns.ts`, `campaign-eligibility.ts`, `campaign-reports.ts`, `activities.ts`, `directory-ugc.ts`, `shortlists.ts`, `workspaces.ts`, `integrations.ts`, `webhooks.ts`, `analytics.ts`, `pass15.ts`                                                                                                                     | CRUD/financement/validation campagnes (+ alertes `CAMPAIGN_MATCH` sur veilles sauvegardées), Rapports clients révocables SHA-256, invitations, livrables & threads UGC, Shortlists & Templates Pro, workspaces agences, webhooks signés HMAC, analytics ROI + Budget Pacing + Cohortes hebdomadaires & qualité créateurs (`pass15.ts`)                                                   |
| **Créateurs & Croissance** | `profiles.ts`, `avatars.ts`, `attribution.ts`, `referrals.ts`, `promo-codes.ts`, `quests.ts`, `social-promote.ts`, `explore.ts`, `offers.ts`, `collections.ts`, `audience-capture.ts`, `audience-verify.ts`, `retention.ts`, `saved-campaigns.ts`, `brand-inquiries.ts`, `goals.ts`, `pass15.ts`, `pass16.ts`, `pass17.ts` | Profils `/@handle` + Spotlight + Rate Card, vCard `.vcf` RFC 6350 zéro-PII & Calendrier éditorial unifié `.ics` (`pass16.ts`), **jeton Bio déterministe HMAC-SHA256 Zero-OAuth (`computeDeterministicBioChallenge`) + audit admin (`listAdminAudienceVerifications`, `pass17.ts`)**, Annuaires `/creators`, `/packs`, `/explore`, `/deals` SSR URL-sync, Trust Center `/economy`, CRM V4 |
| **Événements & Médias**    | `events.ts`, `event-settlement.ts`, `notifications.ts`, `ops-health.ts`, `pdf.ts`, `export.ts`, `share-card.tsx`, `pass15.ts`                                                                                                                                                                                              | Événements sponsorisés & settlement + `.ics` public + export CSV classements, notifications DB + SSE, santé ops admin (`oldestPendingAt` `MailOutbox`/`WebhookEvent`), génération PDF binaire `%PDF-1.4` (`generateInquiryProposalPdf`, Media Kit, relevés/factures), `csvCell` canonique anti-injection + exports CSV Referrals/Activity/Audit, Satori PNG                              |

### B. Helpers partagés (`src/lib/`)

`api.ts` (client fetch + `ApiError`), `budget-alerts.ts`, `campaign-templates.ts`, `collections.ts`, `command-palette.ts` (`⌘K` V3 recents + contextuels), `hooks.ts` (`useResource` supporte `path: string | null`), `ics.ts` (`escapeIcsText`, `formatUtcIcsDate`, `buildPostPlanIcs`, `buildEventIcs`), `navigation.ts`, `notification-prefs.ts`, `pass13.ts`, `pass14.ts`, `pass15.ts`, `pass16.ts`, `pass17.ts` (`subscribePrivacyEye`/`togglePrivacyEyeStore`, `subscribeSidebarCollapsed`/`toggleSidebarCollapsedStore`, `maskSensitiveAmount`, `computeXpLevelProgress`, `buildBrandedQrCardSvg`, `buildRoleAdaptiveMobileNav`, `resolveWorkspaceTabLabelKey`, `evaluateUgcPreflightChecklist`, `classifyCustomLinkLifecycle`/`summarizeCustomLinksLifecycle`, `formatBioChallengeTokenFromHex`/`buildReadyToPasteBioLine`/`detectBioChallengeInText`, `groupEditorialAgendaDays`, `isInquiryFollowUpOverdue`/`computeSnoozedFollowUpDateInput`/`filterAndSortBrandInquiries`, `serializeDirectoryQuery`, `computeSessionRemaining`, `buildMonthlyAccountingManifest`), `preflight.ts`, `qr.ts`, `retention.ts`, `seo.ts`, `share-recovery.ts`, `smart-routing.ts`, `social-channels.ts`, `social-preview.ts`, `types.ts`, `video-scripts.ts`, `zip.ts`.

### C. Composants UI clés (`src/components/`)

- **Shell & transverses** : `ui.tsx` (`PublicNav` `Découvrir ▾` + `/economy` + `Footer`), `workspace-ui.tsx` (cartes KPI codées 4 systèmes `system-money|ru|xp|event` + masquage `usePrivacyEye` + `EventCard` `priority` LCP), `pass17-visual-ux.tsx` (`usePrivacyEye`, `XpLevelAvatarRing`, `MonthlyAccountingZipCard`, `UgcPreflightChecklistCard`, `AdminBioVerificationAuditPanel`), `app-context.tsx`, `toast.tsx`, `notifications-bell.tsx` (V3), `pwa-mobile.tsx` (`MobileBottomNav` adaptative au rôle + tiroir `Plus`), `pass10-command-palette.tsx` (V3), `pass13-shortcuts.tsx` (`?`, `g+*`, `[` rail sidebar, `Alt+P` Mode discret).
- **Pages publiques** : `landing.tsx` (`ProfilePreview` interactif 4 thèmes + 3 onglets), `public-pages.tsx` (`XpLevelAvatarRing` + `.vcf` sur `/@handle`), `pass07-explore.tsx` (filtres URL SSR-safe + `WhatIfBudgetScenariosCard`), `pass12-deals.tsx` (filtres URL SSR-safe), `pass08-viral.tsx`, `pass09-collections.tsx`, `pass12-visibility.tsx` (`ShareQrModalButton` avec téléchargement `.SVG` vectoriel & `.PNG HD`), `pass13-creator.tsx` (`LiveProfilePreview` `Mobile / Carte sociale OG / Bureau`), `pass14-public.tsx` (filtres URL SSR-safe + `XpLevelAvatarRing` sur `/media-kit/[handle]`), `pass15-public.tsx` (filtres URL SSR-safe sur `/packs`), `pass16-clarity.tsx` (`UnifiedEditorialCalendar` V2 grille + agenda 14j + planification rapide `+`).
- **Workspace authentifié** : `dashboard.tsx` (`AppShell` bouton `Mode discret`, rail `76px`, breadcrumb onglet actif `?tab=` sous `<Suspense>`, `XpLevelAvatarRing` sidebar, `MonthlyAccountingZipCard` sur Wallet `payouts`), `creator/*`, `pass04-creator.tsx` (ligne bio prête à coller), `pass05-creator.tsx` (`UgcPreflightChecklistCard`), `pass12-cockpit.tsx` (CRM V4 relances échues, recherche, tri, snooze `+3j/+7j`), `pass14-workspace.tsx` (liens export CSV/JSON journal sécurité), `pass15-workspace.tsx`, `pass13-wallet-events.tsx`, `pass13-advertiser.tsx`, `profile-editor.tsx` (Cycle de vie des liens + barre flottante modifications non enregistrées), `profile-modules.tsx`, `security.tsx` (Sécurité V3 badge `Cet appareil · Actif` + expiration), `pass05-security-admin.tsx`, `pass05-advertiser.tsx`, `campaigns.tsx`, `advertiser/*` (`AdvertiserOpsTab` sous-vues focus + `MonthlyAccountingZipCard`), `pass06-promote.tsx`, `promote/*` (`PromoteStatsTab` sous-pilules `Tous / Unitaire / Lot` + pagination `subId`), `event-studio.tsx`, `growth.tsx`, `admin.tsx`, `admin/*` (`AdminModerationTab` `AdminBioVerificationAuditPanel`), `admin-pass02.tsx`, `pass11-admin-ops.tsx`.

### D. Contrats API & BDD principaux

- **BDD (`prisma/schema.prisma`)** : 62 modèles, 19 migrations SQL (inchangés en Pass 16 & Pass 17).
- **Nouvelles routes Pass 17 (`src/app/api/accounting/monthly-zip/route.ts`, `src/server/api.ts`, `src/server/pass17.ts`)** :
  - Utilisateur / Créateur / Annonceur authentifié : `GET /api/accounting/monthly-zip?period=YYYY-MM&scope=creator|advertiser[&workspaceId=...]` (`application/zip` + `X-Manifest-SHA256`, 0 € / 0 RU, RBAC workspace `BILLING` pour `advertiser`).
  - Utilisateur authentifié : `GET /api/security/activity/export?format=csv|json` (export personnel isolé du journal sécurité avec `X-Content-SHA256`).
  - Administrateur authentifié : `GET /api/admin/audience-verifications` (audit RBAC `ADMIN` des snapshots de vérification bio avec `expectedBioToken` déterministe, zéro e-mail PII).
- **Routes Pass 15–16 conservées** : `GET /api/public/profiles/[handle]/vcard`, `GET /api/creator/calendar`, `GET /api/creator/calendar/ics`, `GET /api/public/trust-metrics`, `GET /api/public/packs`, `GET /api/public/handle-available`, `/api/opportunities/filters`, `GET /api/creator/inquiries/[id]/proposal-pdf`, `GET /api/events/[slug]/leaderboard/export`, `GET /api/referrals/export`, `GET /api/activity/export`, `GET /api/admin/audit/export`, `GET /api/advertiser/analytics/cohorts`.

## 4. Commandes de vérification

### Vérifications universelles (Cloud + Local, sans base de données requise)

```sh
pnpm format:check                                                            # Prettier strict
pnpm lint                                                                    # ESLint --max-warnings 0
pnpm typecheck                                                               # prisma generate + next typegen + tsc --noEmit
pnpm audit --prod --audit-level=high                                         # 0 vulnérabilité prod
APP_URL=http://localhost:3000 pnpm test                                      # 28 fichiers · 393 tests unitaires Vitest
DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build        # Build Next.js 16 sans DB active
```

### Vérifications nécessitant PostgreSQL 18 / Chromium / Docker (Local ou VM Cloud avec services démarrés)

```sh
pnpm db:local                                                                # PostgreSQL 18.4 embarqué sur 127.0.0.1:54329 (ruvora + ruvora_test)
pnpm db:migrate && pnpm db:seed                                              # Applique les 19 migrations + seed dev
node scripts/verify-migrations.mjs                                           # Vérifie 19 migrations clean + upgrade + préservation historique économique
DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration                      # 20 fichiers · 138 tests PostgreSQL isolés (refuse la DB non *_test)
pnpm worker:once                                                             # Exécute outbox mail, drops programmés, webhooks, purge rate-limits
pnpm ops:preflight                                                           # Contrôle migrations + équilibre registre somme nulle (netSum=0)
pnpm test:e2e                                                                # 16 specs · 32 parcours Playwright Chromium (1 worker, serveur pnpm dev requis)
```

### Vérifications strictement locales / opérateur

```sh
pnpm dev:configure                                                           # Initialise .env local ignoré par Git (secrets privés)
pnpm mail:inspect --email <email>                                            # Inspection boîte mail dev (ALLOW_DEV_MAIL_INSPECTION=true)
docker build --target migration . && docker build --target runner .          # Validation image production multi-étapes (requiert daemon Docker)
```
