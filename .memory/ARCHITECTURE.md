# Ruvora — Architecture & Registre Anti-Doublon (`.memory/ARCHITECTURE.md`)

> Consulter ce registre **avant toute création** de modèle Prisma, route API, service serveur, composant UI, helper `src/lib/` ou dictionnaire i18n afin de réutiliser l'existant.

## 1. Stack technique vérifiée (`package.json`)

- **Framework & UI** : Next.js `16.4.6` (App Router, Turbopack, standalone), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + feuilles CSS modulaires (`src/app/styles/01..20`), `lucide-react` `^0.577.0`.
- **Données & validation** : PostgreSQL `18` (`embedded-postgres` `18.4` en dev local), Prisma `7.10.1` + `@prisma/adapter-pg` `7.10.1` + `pg` `^8.16.3`, Zod `^4.6.7`, Sharp `^0.35.5` (traitement avatars/images).
- **Qualité & tests** : Vitest `5.1.1` (unit + intégration), Playwright `1.63.0` (E2E Chromium, surcharge optionnelle `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`), ESLint `9.39.5`, Prettier `3.9.6`.
- **Runtime & package manager** : `pnpm@11.19.0`, cible CI/prod `Node >=24 <25` (VM Cloud Antigravity actuellement sur Node `22.23.5`).
- **Architecture** : monolithe modulaire sans Redis (PostgreSQL gère aussi les `RateLimit`, le `MailOutbox`, le `WebhookEvent` inbox et les verrous consultatifs `pg_try_advisory_lock`).

## 2. Arborescence commentée

```text
prisma/
  schema.prisma                    # 73 modèles, 8 enums (+ BlockedDomain, User.travelLockUntil/travelLockReason/travelLockLiftAt/memberAllowedCidrs, WithdrawalGuard.maxSingleMinor)
  migrations/202609130001..0024/   # 24 migrations SQL forward-only (ne jamais utiliser db push)
src/
  proxy.ts                         # Middleware/Proxy Next 16 (CSP + report-to/Reporting-Endpoints, COOP/CORP, Permissions-Policy, locale)
  domains/
    economy/                       # Calculs déterministes purs sans DB (activity, attribution, distribution,
                                   #   event-settlement, events, ledger, margin, referrals, reward-units, shared)
    policy/                        # Règles d'éligibilité versionnées (index.ts)
  server/                          # Services métier, auth, DB transactions, API dispatcher (62 modules + 2 sous-dossiers)
    providers/                     # adapters, conversions, email (incl. TRAVEL_LOCK_CHANGED, NEW_DEVICE_OTP, CANARY_HONEYTOKEN_TRIPPED, LOGIN_BRUTE_FORCE_ALERT, Safe-GET notMeUrl), payments
    security/                      # approvals, crypto (AES-256-GCM + rotation), ed25519 (RFC 8410 detached signatures),
                                   #   email, mfa (incl. lockAdminMfaSession, severity=HIGH filter), pass22..pass25-primitives (acyclic travel lock/member IP/structuring/lookalike/blocked domains),
                                   #   passkeys (incl. renameUserPasskey + signCount + anti-self-lockout 409), password (incl. assertPasswordNotCompromised), totp, webhook-signature
  app/
    .well-known/                   # ruvora-signing-key.json (Ed25519 SPKI/PEM public key) & security.txt (RFC 9116)
    api/                           # Routes dédiées (v1/view-key/portfolio, security/csp-report, accounting/monthly-zip, statements, invoices,
                                   #   campaigns/[id]/campaign-kit-zip, events/[slug]/event-kit-zip, avatars, profile/avatar, PDFs, ZIP, evidence, SSE, ready, webhooks)
                                   #   + dispatcher principal src/app/api/[...path]/route.ts (GET/POST/PATCH/DELETE) -> src/server/api.ts
    styles/                        # 01-foundation-landing .. 20-pass25-travel-audit-tables-ux.css (globals.css)
    (pages publiques)              # /, /[handle], /guide, /verify-receipt, /audit-view, /status, /economy, /privacy, /terms, /packs, /creators,
                                   #   /media-kit/[handle], /reports/[token], /explore, /deals, /offers/[id], /events, /events/[slug], /c/[handle]/[slug],
                                   #   /go/[slug], /go-card/[slug], /r/[handle], /share-card/[kind]/[slug],
                                   #   /embed/[handle], /embed/c/[handle]/[slug], /embed/offer/[handle]/[campaignId],
                                   #   /device-challenge, /security-alert/[token], /robots.ts, /sitemap.ts, /manifest.ts
    (pages auth/app)               # /login, /register, /onboarding, /verify-email, /forgot-password, /reset-password,
                                   #   /app/[[...section]], /app/event-studio, /app/referrals, /app/security, /admin
  components/                      # Composants client modulaires (+ sous-dossiers promote/, creator/, advertiser/, admin/)
  lib/                             # Helpers partagés (client/serveur) — voir registre ci-dessous
  i18n/                            # messages.ts + pass02..pass25.ts + errors.ts + provider.tsx (parité EN/FR)
scripts/                           # CLI ops, DB locale, seed, worker, vérif migrations, preflight, bootstrap admin, security-audit-report.ts
tests/
  unit/                            # 36 fichiers · 443 tests (sans DB)
  integration/                     # 28 fichiers · 183 tests (PostgreSQL isolé *_test)
  e2e/                             # 24 specs · 48 parcours Playwright Chromium
```

## 3. Registre Anti-Doublon des modules existants

### A. Services serveur (`src/server/`)

| Domaine                    | Fichiers existants                                                                                                                                                                                                                                                                                                                      | Responsabilité clé                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Core & API**             | `api.ts`, `db.ts`, `environment.ts`, `errors.ts`, `logger.ts`, `validation.ts`, `views.ts`                                                                                                                                                                                                                                              | Dispatcher `/api/*` (`GET/POST/PATCH/DELETE` avec `assertOrigin`, fail-closed `assertMemberIpAllowed` sur routes authentifiées et `assertAdminIpAllowed` sur 100 % `/api/admin/*`, `X-Ruvora-Watermark`, `Cache-Control: no-store, private`, `X-Content-Type-Options: nosniff`, `CORP: same-origin`, `X-Ruvora-Signature-Ed25519`), `atomic()` `SERIALIZABLE` + retries + `withAdvisoryLock`, guards env fail-closed + `appOrigin()` canonique, Anti-SSRF IPv4/IPv6 + IPv4-mapped hex (`validation.ts`), projections dashboard/cockpit                                                                                                                                                                                                                                                  |
| **Auth & Sécurité**        | `auth.ts`, `gdpr.ts`, `risk.ts`, `security/*` (incl. `ed25519.ts`, `pass22..pass25-primitives.ts`), `pass17.ts`, `pass19.ts`..`pass25.ts`                                                                                                                                                                                               | **Verrou Voyage Lecture Seule (`24..336h`, cliquet `12h` / `IMMEDIATE_STRONG` Passkey+MFA)**, **Liste Blanche IP/CIDR Membre (`422` anti-auto-blocage, `401` neutre, `403`, auto-clear sur reset MDP)**, **Révocation Sélective Sessions Anti-IDOR & Filtre `severity=HIGH`**, **Domaines Bloqués Globalement (`BlockedDomain`) & Homoglyphes IDN**, **Pré-Vol Clôture Lecture Seule (0 écriture BDD)**, **Kit de Récupération à Froid `%PDF-1.4` zéro-secret**, **Attestation Sauvegarde & Schéma (`ruvora.backup_attestation.v1`) & Dossier 360° Staff Zéro-Secret (`.json`/`.pdf`)**, Sessions FIFO/UA/Idle (`Admin <= 120m`), Verrou 100 % Passkey, SIEM `.jsonl`/`.cef`, Exercice 2FA, Moniteur Staff 4-Eyes, Radar Menaces **10 tuiles**, RGPD Art. 17/20 V2 (**33 collections**) |
| **Économie & Ledger**      | `ledger.ts`, `rules.ts`, `distributions.ts`, `payouts.ts`, `disputes.ts`, `evidence.ts`, `pass17.ts`..`pass25.ts`                                                                                                                                                                                                                       | Postings double-entrée à somme nulle, **Bouclier Structuration (`3/60m`, `429` + audit durable hors tx annulée)**, **Plafond Par Retrait (`maxSingleMinor`, cliquet 24 h)**, **Bouclier Sosie Premier Paiement (`422` + `confirmLast4`)**, **Simulateur Garde-Fou Retrait À Blanc (0 écriture BDD, 8 contrôles)**, **Delta Période `N` vs `N-1` `BigInt` 30 j**, Pack Audit Consolidé (`.json`/`.pdf`), Bundle Transparence Unifié, Preuve PoL Merkle-Sum, `unlock.ics`, Checkpoints Merkle RFC-6962 & Preuves $O(\log N)$, règles versionnées, distributions + Margin Governor, retraits KYC + Anti-ATO 60 min + Disjoncteur (`503`), **16 artefacts signés Ed25519 + SHA-256**                                                                                                        |
| **Campagnes & Annonceurs** | `campaigns.ts`, `campaign-eligibility.ts`, `campaign-reports.ts`, `activities.ts`, `directory-ugc.ts`, `shortlists.ts`, `workspaces.ts`, `integrations.ts`, `webhooks.ts`, `analytics.ts`, `pass15.ts`, `pass18.ts`, `pass19.ts`, `pass24.ts`, `pass25.ts`                                                                              | CRUD/financement/validation campagnes (+ garde Travel Lock, `BlockedDomain` & IDN Homoglyph, Offres Masquées `MutedCampaign`), Rapports clients SHA-256, Annuaire Créateurs V2, UGC, Shortlists & Templates Pro, workspaces agences, webhooks HMAC, analytics ROI + **Horizons `7j/30j/90j` avec Rythme / Séquestre / Autonomie `BigInt`** + Budget Pacing + Cohortes + Test Z A/B (`95%/99%`), Kit Campagne `.ZIP`                                                                                                                                                                                                                                                                                                                                                                     |
| **Créateurs & Croissance** | `profiles.ts`, `avatars.ts`, `attribution.ts`, `referrals.ts`, `promo-codes.ts`, `quests.ts`, `social-promote.ts`, `explore.ts`, `offers.ts`, `collections.ts`, `audience-capture.ts`, `audience-verify.ts`, `retention.ts`, `saved-campaigns.ts`, `brand-inquiries.ts`, `goals.ts`, `pass15.ts`..`pass18.ts`, `pass23.ts`..`pass25.ts` | Profils `/@handle` (+ garde `BlockedDomain` & IDN Homoglyph) + Spotlight + Rate Card + Disponibilité Partenariats, Attestation Performance Créateur, Bio Link Clicks V2, vCard `.vcf`, Calendrier éditorial V2 `.ics`, jeton Bio HMAC-SHA256 Zero-OAuth, Annuaires `/creators`, `/packs`, `/explore`, `/deals`, `/embed/[handle]`, Trust Center `/economy` + `/verify-receipt` V3 (Drag & Drop + _Coller JSON brut_ + **Batch 2–20 JSON Hors-Ligne** + **Comparateur Anti-Rollback `A → B`** + CLI `#ruv-seal-cli-cmd`, **16 schémas WebCrypto**), CRM                                                                                                                                                                                                                                  |
| **Événements & Médias**    | `events.ts`, `event-settlement.ts`, `notifications.ts`, `ops-health.ts`, `pdf.ts`, `export.ts`, `share-card.tsx`, `pass15.ts`, `pass19.ts`..`pass21.ts`, `pass24.ts`, `pass25.ts`                                                                                                                                                       | Événements sponsorisés & settlement + `.ics` + CSV + Kit Événement `.ZIP`, notifications DB + SSE, santé ops admin (`MailOutbox.failedByPurpose` + retry sélectif) & statut public `/status` + Transparency Bundle, génération PDF `%PDF-1.4` (incl. Cold Recovery Kit & Staff Dossier 360), `csvCell` canonique, Satori PNG                                                                                                                                                                                                                                                                                                                                                                                                                                                            |

### B. Helpers partagés (`src/lib/`)

`api.ts` (support `DELETE`), `budget-alerts.ts`, `campaign-templates.ts`, `collections.ts`, `command-palette.ts` (**`⌘K` V10** préfixes `@sec/@wallet/@admin/@verify`, `recent` section & `TOGGLE_TABLE_COMPACT`), `hooks.ts`, `ics.ts`, `navigation.ts`, `notification-prefs.ts`, `pass13.ts`..`pass24.ts` (`auditSeverityLabel`), `pass18.ts` (`inspectVerifiableJsonArtifact` étendu aux **16 schémas** incluant `BACKUP_ATTESTATION_V1` et `USER_DOSSIER_360_V1`), `pass25.ts` (Travel Lock schemas/ratchet, Member IP schemas, Structuring constants, First-Pay Lookalike NFKC/confusables/Levenshtein, Mixed-Script IDN Homoglyph + Punycode RFC 3492 pur, `BlockedDomain` normalizer/matcher, Closure Pre-Flight & Guard Simulator types, Backup Attestation & Dossier 360 types, `compareMerkleCheckpointsAntiRollback`, `computeExactPeriodDelta`, `computeAdvertiserHorizonRunway`, `classifySlaAging`, store externe `ruvora:table-compact`, `parsePalettePrefixQuery`, `recordRecentPage`/`getRecentPages`), `preflight.ts`, `qr.ts`, `retention.ts`, `seo.ts`, `share-recovery.ts`, `smart-routing.ts`, `social-channels.ts`, `social-preview.ts`, `types.ts`, `video-scripts.ts`, `zip.ts`.

### C. Composants UI clés (`src/components/`)

- **Shell & transverses** : `ui.tsx`, `pass23-footer-pill.tsx`, `pass24-clarity-chrome.tsx` (`HelpTip`, `ZenModeToggle`, `FloatingBackToTopButton`), `pass25-clarity-ux.tsx` (**`TableCompactToggle`**, **`useTableCompactMode`**, **`FilterResetChip`**, **`UnsavedChangesPill`**, **`useUnsavedChangesWarning`**, **`SlaAgingBadge`**, **`useQueueKeyboardNav`**), `pass25-security-audit-ux.tsx` (**`TravelVaultLockPanel`**, **`MemberIpAllowlistPanel`**, **`AccountClosurePreflightCard`** [incl. Cold Recovery Kit `.pdf`], **`WithdrawalGuardSimulatorCard`**, **`WalletPeriodDeltaStrip`**, **`AdminBlockedDomainsAndBackupPanel`**, **`OfflineBatchAndRollbackVerifier`**), `pass24-security-audit-ux.tsx`, `pass23-security-pol-ux.tsx`, `pass22-a11y-chrome.tsx`, `pass22-security-merkle-ux.tsx` (+ `maxSingleMinor`, `confirmLast4`, `UnsavedChangesPill`, `WithdrawalGuardSimulatorCard`), `workspace-ui.tsx`, `pass17-visual-ux.tsx`, `pass18-clarity-crypto.tsx` (**16 schémas** + `<OfflineBatchAndRollbackVerifier />`), `pass19-ops-proofs-analytics.tsx`, `pass20-security-status-ux.tsx`, `pass21-security-trust-ux.tsx` (10 tuiles Radar), `app-context.tsx`, `toast.tsx`, `notifications-bell.tsx`, `pwa-mobile.tsx`, `pass10-command-palette.tsx` (**`⌘K` V10**), `pass13-shortcuts.tsx`.
- **Pages publiques** : `landing.tsx`, `public-pages.tsx`, `pass07-explore.tsx` (+ `FilterResetChip`), `pass12-deals.tsx`, `pass08-viral.tsx`, `pass09-collections.tsx`, `pass12-visibility.tsx`, `pass13-creator.tsx`, `pass14-public.tsx`, `pass15-public.tsx`, `pass16-clarity.tsx`.
- **Workspace authentifié** : `auth.tsx`, `dashboard.tsx` (+ `WalletPeriodDeltaStrip`, `TableCompactToggle`, `.table-wrap--sticky`, `FilterResetChip`), `creator/*`, `pass04-creator.tsx`, `pass05-creator.tsx`, `pass12-cockpit.tsx`, `pass14-workspace.tsx` (+ pilules `Tous | Risque élevé`), `pass15-workspace.tsx`, `pass13-wallet-events.tsx`, `pass13-advertiser.tsx`, `profile-editor.tsx` (+ `UnsavedChangesPill`), `profile-modules.tsx`, `security.tsx` (+ révocation sélective, `TravelVaultLockPanel`, `MemberIpAllowlistPanel`, `AccountClosurePreflightCard`), `pass05-security-admin.tsx`, `pass05-advertiser.tsx`, `campaigns.tsx` (+ `FilterResetChip`, `UnsavedChangesPill`), `advertiser/*`, `pass10-advertiser-pro.tsx`, `pass06-promote.tsx`, `promote/*`, `event-studio.tsx`, `growth.tsx` (+ horizons `7j/30j/90j` Runway & `TableCompactToggle`), `admin.tsx`, `admin/*` (`AdminModerationTab` + `SlaAgingBadge` + `J/K`, `AdminRiskAuditTab` + `AdminBlockedDomainsAndBackupPanel` + `TableCompactToggle` + `FilterResetChip`), `admin-pass02.tsx`, `pass11-admin-ops.tsx`.

### D. Contrats API & BDD principaux

- **BDD (`prisma/schema.prisma`)** : 73 modèles, 24 migrations SQL (`202612260024_pass25_travel_lock_member_ip_blocked_domains` ajoute `BlockedDomain`, `User.travelLockUntil/travelLockReason/travelLockLiftAt/memberAllowedCidrs` et `WithdrawalGuard.maxSingleMinor`).
- **Nouvelles routes Pass 25 (`src/server/api.ts`, `src/server/pass25.ts`)** :
  - Sécurité Zero-Trust : `GET/POST /api/security/travel-lock`, `POST /api/security/travel-lock/lift` (`SCHEDULE_12H | CANCEL_LIFT | IMMEDIATE_STRONG`) ; `GET/POST /api/security/ip-allowlist` (`422 MEMBER_CIDR_SELF_LOCKOUT`, `401`/`403`) ; `POST /api/security/sessions/revoke-selected` (anti-IDOR) ; `GET /api/security/activity?severity=HIGH` ; `GET/POST/DELETE /api/admin/blocked-domains` (`BlockedDomain` + IDN Homoglyph).
  - Audit, Pré-Vol & Analytics : `GET /api/security/closure-check` (0 écriture BDD) ; `GET /api/security/recovery-kit.pdf` (`%PDF-1.4` zéro-secret + `X-Ruvora-Watermark`) ; `POST /api/wallet/guard/simulate` (0 écriture BDD, 8 contrôles) ; `GET /api/wallet/period-delta` (`BigInt` 30 j N vs N-1) ; `GET /api/analytics/advertiser?days=7|30|90` (`horizonRunway`) ; `GET /api/admin/backup-attestation.json` (15e schéma `ruvora.backup_attestation.v1` zéro-PII Ed25519) ; `GET /api/admin/users/[idOrHandle]/dossier.json` (16e schéma `ruvora.user_dossier_360.v1` zéro-secret Ed25519) & `dossier.pdf` (`%PDF-1.4`).
- **Routes Pass 15–24 conservées** : toutes les routes Pass 15–24 (`passkey-lock`, `session-idle`, `mfa/drill`, SIEM `.jsonl`/`.cef`, `staff-sessions`, `audit-pack`, `transparency-bundle`, `opportunities/muted`, `tools/url-preflight`, `retry-mail-purpose`, `watermarks/lookup`, `admin/ip-allowlist`, `device-challenge`, `emergency-lock`, `proof-of-liabilities`, `unlock.ics`, `performance-attestation`, `anti-phishing`, `session-policy`, `withdrawal-guard`, `payout-destinations`, `merkle-checkpoint`, `merkle-proof`, `view-keys`, `v1/view-key/portfolio`, `/.well-known/*`, `csp-report`, `panic-lock`, `circuit-breaker`, `threat-radar`, `status`, `solvency-proof`, `gdpr/export` **33 collections**, kits `.ZIP`).

## 4. Commandes de vérification

### Vérifications universelles (Cloud + Local, sans base de données requise)

```sh
pnpm format:check                                                            # Prettier strict
pnpm lint                                                                    # ESLint --max-warnings 0
pnpm typecheck                                                               # prisma generate + next typegen + tsc --noEmit
pnpm audit --prod --audit-level=high                                         # 0 vulnérabilité prod high/critical
APP_URL=http://localhost:3000 pnpm test                                      # 36 fichiers · 443 tests unitaires Vitest
DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build        # Build Next.js 16 sans DB active
```

### Vérifications nécessitant PostgreSQL 18 / Chromium / Docker (Local ou VM Cloud avec services démarrés)

```sh
pnpm db:local                                                                # PostgreSQL 18.4 embarqué sur 127.0.0.1:54329 (ruvora + ruvora_test)
pnpm db:migrate && pnpm db:seed                                              # Applique les 24 migrations + seed dev
node scripts/verify-migrations.mjs                                           # Vérifie 24 migrations clean + upgrade + préservation historique économique
DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration                      # 28 fichiers · 183 tests PostgreSQL isolés (refuse la DB non *_test)
pnpm worker:once                                                             # Exécute outbox mail, drops programmés, webhooks, purge rate-limits
pnpm ops:preflight                                                           # Contrôle migrations + clés rotation/Ed25519 + équilibre registre somme nulle (netSum=0)
pnpm security:audit-report                                                   # Rapport JSON zéro-PII de posture sécurité & télémétrie Zero-Trust
pnpm test:e2e                                                                # 24 specs · 48 parcours Playwright Chromium (1 worker, serveur pnpm dev requis)
```

### Vérifications strictement locales / opérateur

```sh
pnpm dev:configure                                                           # Initialise .env local ignoré par Git (secrets privés)
pnpm mail:inspect --email <email>                                            # Inspection boîte mail dev (ALLOW_DEV_MAIL_INSPECTION=true)
docker build --target migration . && docker build --target runner .          # Validation image production multi-étapes (requiert daemon Docker)
```
