# Ruvora — Architecture & Registre Anti-Doublon (`.memory/ARCHITECTURE.md`)

> Consulter ce registre **avant toute création** de modèle Prisma, route API, service serveur, composant UI, helper `src/lib/` ou dictionnaire i18n afin de réutiliser l'existant.

## 1. Stack technique vérifiée (`package.json`)

- **Framework & UI** : Next.js `16.4.6` (App Router, Turbopack, standalone), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + feuilles CSS modulaires (`src/app/styles/01..13`), `lucide-react` `^0.577.0`.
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
  server/                          # Services métier, auth, DB transactions, API dispatcher (49 modules + 2 sous-dossiers)
    providers/                     # adapters, conversions, email, payments
    security/                      # approvals, crypto (AES-256-GCM), email, mfa, passkeys, password, totp, webhook-signature
  app/
    api/                           # Routes dédiées (accounting/monthly-zip, campaigns/[id]/campaign-kit-zip, avatars,
                                   #   profile/avatar, PDFs dont proposal-pdf, ZIP, evidence, SSE, ready, webhooks)
                                   #   + dispatcher principal src/app/api/[...path]/route.ts -> src/server/api.ts
    styles/                        # 01-foundation-landing .. 13-pass18-clarity-crypto-governance.css (globals.css)
    (pages publiques)              # /, /[handle], /economy, /packs, /creators, /media-kit/[handle], /reports/[token], /explore,
                                   #   /deals, /offers/[id], /events, /events/[slug], /c/[handle]/[slug],
                                   #   /go/[slug], /go-card/[slug], /r/[handle], /share-card/[kind]/[slug],
                                   #   /embed/[handle], /embed/c/[handle]/[slug], /embed/offer/[handle]/[campaignId],
                                   #   /robots.ts, /sitemap.ts, /manifest.ts
    (pages auth/app)               # /login, /register, /onboarding, /verify-email, /forgot-password, /reset-password,
                                   #   /app/[[...section]], /app/event-studio, /app/referrals, /app/security, /admin
  components/                      # Composants client modulaires (+ sous-dossiers promote/, creator/, advertiser/, admin/)
  lib/                             # Helpers partagés (client/serveur) — voir registre ci-dessous
  i18n/                            # messages.ts + pass02..pass18.ts + errors.ts + provider.tsx (parité EN/FR)
scripts/                           # CLI ops, DB locale, seed, worker, vérif migrations, preflight, bootstrap admin
tests/
  unit/                            # 29 fichiers · 400 tests (sans DB)
  integration/                     # 21 fichiers · 141 tests (PostgreSQL isolé *_test)
  e2e/                             # 17 specs · 33 parcours Playwright Chromium
```

## 3. Registre Anti-Doublon des modules existants

### A. Services serveur (`src/server/`)

| Domaine                    | Fichiers existants                                                                                                                                                                                                                                                                                                                   | Responsabilité clé                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Core & API**             | `api.ts`, `db.ts`, `environment.ts`, `errors.ts`, `logger.ts`, `validation.ts`, `views.ts`                                                                                                                                                                                                                                           | Dispatcher `/api/*`, `atomic()` `SERIALIZABLE` + retries + `withAdvisoryLock`, guards env fail-closed + `appOrigin()` canonique, projections dashboard/cockpit (`overdueBrandFollowUps`)                                                                                                                                                                                                                                                                    |
| **Auth & Sécurité**        | `auth.ts`, `gdpr.ts`, `risk.ts`, `security/*`, `pass17.ts`                                                                                                                                                                                                                                                                           | Sessions SHA-256, scrypt2, TOTP/recovery codes, Passkeys WebAuthn, révocation 1-clic autres sessions + journal personnel sécurité (`mfa.ts`) + export CSV/JSON signé SHA-256 (`exportPersonalSecurityActivity`, `pass17.ts`), double approbation (`FinancialApproval`), chiffrement AES-256-GCM, export/purge RGPD Art. 17/20 (incluant `partnershipAvailability`)                                                                                          |
| **Économie & Ledger**      | `ledger.ts`, `rules.ts`, `distributions.ts`, `payouts.ts`, `disputes.ts`, `evidence.ts`, `pass17.ts`, `pass18.ts`                                                                                                                                                                                                                    | Postings double-entrée à somme nulle, règles versionnées, preview/finalisation distributions (`participantHandles` hors empreinte snapshot) + Margin Governor, retraits KYC, litiges + pièces jointes, archive comptable mensuelle `.ZIP` (`generateMonthlyAccountingZip`), **reçus vérifiables du registre à somme nulle (`exportVerifiableLedgerReceipt`, `ruvora.ledger_receipt.v1` + `X-Canonical-Payload-SHA256`, zéro IDOR/PII)**                     |
| **Campagnes & Annonceurs** | `campaigns.ts`, `campaign-eligibility.ts`, `campaign-reports.ts`, `activities.ts`, `directory-ugc.ts`, `shortlists.ts`, `workspaces.ts`, `integrations.ts`, `webhooks.ts`, `analytics.ts`, `pass15.ts`, `pass18.ts`                                                                                                                  | CRUD/financement/validation campagnes (+ alertes `CAMPAIGN_MATCH`), Rapports clients révocables SHA-256, Annuaire Créateurs V2 (`searchCreatorDirectory` avec `country`, `availability`, `sort`, `invitedCampaignIds`), livrables & threads UGC, Shortlists & Templates Pro, workspaces agences, webhooks HMAC, analytics ROI + Budget Pacing + Cohortes, **Kit Campagne Prêt-à-Poster 1-clic `.ZIP` (`generateCampaignKitZip`, `0 € / 0 RU`)**             |
| **Créateurs & Croissance** | `profiles.ts`, `avatars.ts`, `attribution.ts`, `referrals.ts`, `promo-codes.ts`, `quests.ts`, `social-promote.ts`, `explore.ts`, `offers.ts`, `collections.ts`, `audience-capture.ts`, `audience-verify.ts`, `retention.ts`, `saved-campaigns.ts`, `brand-inquiries.ts`, `goals.ts`, `pass15.ts`, `pass16.ts`, `pass17.ts`, `pass18` | Profils `/@handle` + Spotlight + Rate Card + **Disponibilité Partenariats (`partnershipAvailability` `OPEN/LIMITED/BOOKED`)**, vCard `.vcf` RFC 6350 zéro-PII & Calendrier éditorial V2 `.ics`, jeton Bio HMAC-SHA256 Zero-OAuth + audit admin, Annuaires `/creators` (`?availability=`), `/packs`, `/explore`, `/deals` SSR URL-sync, widget `/embed/[handle]` configurable (`?theme=&limit=&packs=`), Trust Center `/economy` + Vérificateur SHA-256, CRM |
| **Événements & Médias**    | `events.ts`, `event-settlement.ts`, `notifications.ts`, `ops-health.ts`, `pdf.ts`, `export.ts`, `share-card.tsx`, `pass15.ts`                                                                                                                                                                                                        | Événements sponsorisés & settlement + `.ics` public + export CSV classements, notifications DB + SSE, santé ops admin (`oldestPendingAt` `MailOutbox`/`WebhookEvent`), génération PDF binaire `%PDF-1.4` (`generateInquiryProposalPdf`, Media Kit, Brief, relevés/factures), `csvCell` canonique anti-injection + exports CSV Referrals/Activity/Audit, Satori PNG                                                                                          |

### B. Helpers partagés (`src/lib/`)

`api.ts` (client fetch + `ApiError`), `budget-alerts.ts`, `campaign-templates.ts`, `collections.ts`, `command-palette.ts` (`⌘K` V4 actions clavier directes `TOGGLE_PRIVACY_EYE | TOGGLE_DENSITY | TOGGLE_SIDEBAR | DOWNLOAD_MONTHLY_ZIP`), `hooks.ts` (`useResource` supporte `path: string | null`), `ics.ts`, `navigation.ts`, `notification-prefs.ts`, `pass13.ts`, `pass14.ts`, `pass15.ts`, `pass16.ts` (`LedgerDirectionFilter` `ALL | CREDIT | DEBIT` + recherche par `entry.id`), `pass17.ts`, `pass18.ts` (`partnershipAvailabilitySchema`/`normalizePartnershipAvailability`, `buildProfileEmbedConfig`, `canonicalizeJson`/`normalizeSha256Hex`/`inspectVerifiableJsonArtifact`, `computeEconomicRulesDiff`, `movePickedCampaignOrder`/`buildDuplicatedPackDraft`, `simulateFourSystemsSeparation`, `csvSafeCell`/`evaluateUgcDeliverableCompliance`/`filterAdvertiserUgcItems`/`buildAdvertiserUgcCsv`/`filterAdvertiserCampaigns`, `computeUtcDistributionPeriodPreset`/`buildDistributionPreviewCsv`), `preflight.ts`, `qr.ts`, `retention.ts`, `seo.ts`, `share-recovery.ts`, `smart-routing.ts`, `social-channels.ts`, `social-preview.ts`, `types.ts`, `video-scripts.ts`, `zip.ts`.

### C. Composants UI clés (`src/components/`)

- **Shell & transverses** : `ui.tsx` (`PublicNav` `Découvrir ▾` + `/economy` + `Footer`), `workspace-ui.tsx` (cartes KPI codées 4 systèmes + masquage `usePrivacyEye` + `EventCard` `priority` LCP), `pass17-visual-ux.tsx`, `pass18-clarity-crypto.tsx` (`PartnershipAvailabilityPill`, `InteractiveProfileEmbedConfigurator`, `OfflineSha256VerifierCard`, `FourSystemsSeparationExplorerCard`, `EconomicRulesDiffInspector`), `app-context.tsx`, `toast.tsx`, `notifications-bell.tsx` (V3), `pwa-mobile.tsx` (`MobileBottomNav` adaptative + tiroir `Plus`), `pass10-command-palette.tsx` (V4), `pass13-shortcuts.tsx`.
- **Pages publiques** : `landing.tsx`, `public-pages.tsx` (`PartnershipAvailabilityPill` + `XpLevelAvatarRing` + `.vcf` sur `/@handle`), `pass07-explore.tsx`, `pass12-deals.tsx`, `pass08-viral.tsx` (bouton `Kit Campagne (.ZIP)` + `Imprimer / PDF` sur `/offers/[id]`), `pass09-collections.tsx` (duplication 1-clic & réordonnancement `↑ / ↓`), `pass12-visibility.tsx`, `pass13-creator.tsx`, `pass14-public.tsx` (filtre disponibilité `/creators`, pilule disponibilité `/media-kit/[handle]` & bouton `Imprimer le rapport / PDF` sur `/reports/[token]`), `pass15-public.tsx` (`FourSystemsSeparationExplorerCard` + `OfflineSha256VerifierCard` sur `/economy`), `pass16-clarity.tsx`.
- **Workspace authentifié** : `dashboard.tsx` (Grand Livre Wallet V3 avec filtre `Tous / Crédits / Débits`, badge `SOMME = 0` et bouton `Reçu .JSON`), `creator/*`, `pass04-creator.tsx` (Bannière niveau XP + barre de progression + filtres quêtes + galerie badges), `pass05-creator.tsx` (`InteractiveProfileEmbedConfigurator`), `pass12-cockpit.tsx`, `pass14-workspace.tsx`, `pass15-workspace.tsx`, `pass13-wallet-events.tsx`, `pass13-advertiser.tsx`, `profile-editor.tsx` (éditeur `Disponibilité Partenariats` intégré au diff `isDirty`), `profile-modules.tsx`, `security.tsx`, `pass05-security-admin.tsx`, `pass05-advertiser.tsx` (Annuaire Créateurs V2 + Boîte UGC V2 avec filtres, badges conformité & export CSV), `campaigns.tsx` (`Kit Campagne (.ZIP)` sur `/app/opportunities`), `advertiser/*` (`AdvertiserCreatorsTab` & `AdvertiserCampaignsTab` sous-pilules focus + recherche/filtres campagnes), `pass06-promote.tsx`, `promote/*` (`PromoteStudioTab` ruban 3 formats + `InteractiveProfileEmbedConfigurator`, `PromotePacksTab` sous-pilules focus), `event-studio.tsx`, `growth.tsx`, `admin.tsx`, `admin/*` (`AdminEconomyTab` présélections UTC, colonne `@handle`, CSV preview & `EconomicRulesDiffInspector`), `admin-pass02.tsx`, `pass11-admin-ops.tsx`.

### D. Contrats API & BDD principaux

- **BDD (`prisma/schema.prisma`)** : 62 modèles, 20 migrations SQL (`User.partnershipAvailability Json?` ajoutée par `202612110020_pass18_partnership_availability`).
- **Nouvelles routes Pass 18 (`src/app/api/campaigns/[id]/campaign-kit-zip/route.ts`, `src/server/api.ts`, `src/server/pass18.ts`)** :
  - Public / Créateur : `GET /api/campaigns/[id]/campaign-kit-zip[?lang=fr|en]` (`application/zip` + `X-Manifest-SHA256`, 0 € / 0 RU, inclut Brief `%PDF-1.4`, 3 scripts, mention légale FR/UE/FTC, QR `.SVG` et `05-manifest.json` `ruvora.campaign_kit_manifest.v1`).
  - Propriétaire du compte / Workspace `BILLING` / `ADMIN` : `GET /api/wallet/ledger/[entryId]/receipt` (`application/json` `ruvora.ledger_receipt.v1` + `X-Canonical-Payload-SHA256`, contrôle `BigInt` somme nulle `SUM = 0`, fail-closed `404` anti-IDOR, contreparties pseudonymisées).
  - Extensions filtres existants : `GET /api/creators?availability=OPEN|LIMITED|BOOKED` et `GET /api/directory/creators?country=..&availability=..&sort=..&campaignId=..`.
- **Routes Pass 15–17 conservées** : `GET /api/accounting/monthly-zip`, `GET /api/security/activity/export`, `GET /api/admin/audience-verifications`, `GET /api/public/profiles/[handle]/vcard`, `GET /api/creator/calendar[/ics]`, `GET /api/public/trust-metrics`, `GET /api/public/packs`, `GET /api/public/handle-available`, `/api/opportunities/filters`, `GET /api/creator/inquiries/[id]/proposal-pdf`, exports CSV Referrals/Activity/Audit/Leaderboard, `GET /api/advertiser/analytics/cohorts`.

## 4. Commandes de vérification

### Vérifications universelles (Cloud + Local, sans base de données requise)

```sh
pnpm format:check                                                            # Prettier strict
pnpm lint                                                                    # ESLint --max-warnings 0
pnpm typecheck                                                               # prisma generate + next typegen + tsc --noEmit
pnpm audit --prod --audit-level=high                                         # 0 vulnérabilité prod
APP_URL=http://localhost:3000 pnpm test                                      # 29 fichiers · 400 tests unitaires Vitest
DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build        # Build Next.js 16 sans DB active
```

### Vérifications nécessitant PostgreSQL 18 / Chromium / Docker (Local ou VM Cloud avec services démarrés)

```sh
pnpm db:local                                                                # PostgreSQL 18.4 embarqué sur 127.0.0.1:54329 (ruvora + ruvora_test)
pnpm db:migrate && pnpm db:seed                                              # Applique les 20 migrations + seed dev
node scripts/verify-migrations.mjs                                           # Vérifie 20 migrations clean + upgrade + préservation historique économique
DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration                      # 21 fichiers · 141 tests PostgreSQL isolés (refuse la DB non *_test)
pnpm worker:once                                                             # Exécute outbox mail, drops programmés, webhooks, purge rate-limits
pnpm ops:preflight                                                           # Contrôle migrations + équilibre registre somme nulle (netSum=0)
pnpm test:e2e                                                                # 17 specs · 33 parcours Playwright Chromium (1 worker, serveur pnpm dev requis)
```

### Vérifications strictement locales / opérateur

```sh
pnpm dev:configure                                                           # Initialise .env local ignoré par Git (secrets privés)
pnpm mail:inspect --email <email>                                            # Inspection boîte mail dev (ALLOW_DEV_MAIL_INSPECTION=true)
docker build --target migration . && docker build --target runner .          # Validation image production multi-étapes (requiert daemon Docker)
```
