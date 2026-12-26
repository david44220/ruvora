# Ruvora — Architecture & Registre Anti-Doublon (`.memory/ARCHITECTURE.md`)

> Consulter ce registre **avant toute création** de modèle Prisma, route API, service serveur, composant UI, helper `src/lib/` ou dictionnaire i18n afin de réutiliser l'existant.

## 1. Stack technique vérifiée (`package.json`)

- **Framework & UI** : Next.js `16.4.6` (App Router, Turbopack, standalone), React `19.3.0`, TypeScript `5.9.3`, Tailwind CSS `4.3.3` + feuilles CSS modulaires (`src/app/styles/01..19`), `lucide-react` `^0.577.0`.
- **Données & validation** : PostgreSQL `18` (`embedded-postgres` `18.4` en dev local), Prisma `7.10.1` + `@prisma/adapter-pg` `7.10.1` + `pg` `^8.16.3`, Zod `^4.6.7`, Sharp `^0.35.5` (traitement avatars/images).
- **Qualité & tests** : Vitest `5.1.1` (unit + intégration), Playwright `1.63.0` (E2E Chromium, surcharge optionnelle `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`), ESLint `9.39.5`, Prettier `3.9.6`.
- **Runtime & package manager** : `pnpm@11.19.0`, cible CI/prod `Node >=24 <25` (VM Cloud Antigravity actuellement sur Node `22.23.5`).
- **Architecture** : monolithe modulaire sans Redis (PostgreSQL gère aussi les `RateLimit`, le `MailOutbox`, le `WebhookEvent` inbox et les verrous consultatifs `pg_try_advisory_lock`).

## 2. Arborescence commentée

```text
prisma/
  schema.prisma                    # 72 modèles, 8 enums (+ MutedCampaign, User.passkeyOnlyLogin/sessionIdleTimeoutMinutes/mfaLastDrillAt, Session.lastActiveAt)
  migrations/202609130001..0023/   # 23 migrations SQL forward-only (ne jamais utiliser db push)
src/
  proxy.ts                         # Middleware/Proxy Next 16 (CSP + report-to/Reporting-Endpoints, COOP/CORP, Permissions-Policy, locale)
  domains/
    economy/                       # Calculs déterministes purs sans DB (activity, attribution, distribution,
                                   #   event-settlement, events, ledger, margin, referrals, reward-units, shared)
    policy/                        # Règles d'éligibilité versionnées (index.ts)
  server/                          # Services métier, auth, DB transactions, API dispatcher (60 modules + 2 sous-dossiers)
    providers/                     # adapters, conversions, email (incl. NEW_DEVICE_OTP, CANARY_HONEYTOKEN_TRIPPED, LOGIN_BRUTE_FORCE_ALERT, Safe-GET notMeUrl), payments
    security/                      # approvals, crypto (AES-256-GCM + rotation), ed25519 (RFC 8410 detached signatures),
                                   #   email, mfa (incl. lockAdminMfaSession), pass22-primitives, pass23-primitives, pass24-primitives (acyclic idle/lock/SIEM/URL preflight),
                                   #   passkeys (incl. renameUserPasskey + signCount + anti-self-lockout 409), password (incl. assertPasswordNotCompromised), totp, webhook-signature
  app/
    .well-known/                   # ruvora-signing-key.json (Ed25519 SPKI/PEM public key) & security.txt (RFC 9116)
    api/                           # Routes dédiées (v1/view-key/portfolio, security/csp-report, accounting/monthly-zip, statements, invoices,
                                   #   campaigns/[id]/campaign-kit-zip, events/[slug]/event-kit-zip, avatars, profile/avatar, PDFs, ZIP, evidence, SSE, ready, webhooks)
                                   #   + dispatcher principal src/app/api/[...path]/route.ts (GET/POST/PATCH/DELETE) -> src/server/api.ts
    styles/                        # 01-foundation-landing .. 19-pass24-zen-helptip-siem-ux.css (globals.css)
    (pages publiques)              # /, /[handle], /guide, /verify-receipt, /audit-view, /status, /economy, /privacy, /terms, /packs, /creators,
                                   #   /media-kit/[handle], /reports/[token], /explore, /deals, /offers/[id], /events, /events/[slug], /c/[handle]/[slug],
                                   #   /go/[slug], /go-card/[slug], /r/[handle], /share-card/[kind]/[slug],
                                   #   /embed/[handle], /embed/c/[handle]/[slug], /embed/offer/[handle]/[campaignId],
                                   #   /device-challenge, /security-alert/[token], /robots.ts, /sitemap.ts, /manifest.ts
    (pages auth/app)               # /login, /register, /onboarding, /verify-email, /forgot-password, /reset-password,
                                   #   /app/[[...section]], /app/event-studio, /app/referrals, /app/security, /admin
  components/                      # Composants client modulaires (+ sous-dossiers promote/, creator/, advertiser/, admin/)
  lib/                             # Helpers partagés (client/serveur) — voir registre ci-dessous
  i18n/                            # messages.ts + pass02..pass24.ts + errors.ts + provider.tsx (parité EN/FR)
scripts/                           # CLI ops, DB locale, seed, worker, vérif migrations, preflight, bootstrap admin, security-audit-report.ts
tests/
  unit/                            # 35 fichiers · 437 tests (sans DB)
  integration/                     # 27 fichiers · 177 tests (PostgreSQL isolé *_test)
  e2e/                             # 23 specs · 45 parcours Playwright Chromium
```

## 3. Registre Anti-Doublon des modules existants

### A. Services serveur (`src/server/`)

| Domaine                    | Fichiers existants                                                                                                                                                                                                                                                                                                                                                | Responsabilité clé                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Core & API**             | `api.ts`, `db.ts`, `environment.ts`, `errors.ts`, `logger.ts`, `validation.ts`, `views.ts`                                                                                                                                                                                                                                                                        | Dispatcher `/api/*` (`GET/POST/PATCH/DELETE` avec `assertOrigin`, fail-closed `assertAdminIpAllowed` sur 100 % `/api/admin/*`, `X-Ruvora-Watermark`, `Cache-Control: no-store, private`, `X-Content-Type-Options: nosniff`, `CORP: same-origin`, `X-Ruvora-Signature-Ed25519`), `atomic()` `SERIALIZABLE` + retries + `withAdvisoryLock`, guards env fail-closed + `appOrigin()` canonique, Anti-SSRF IPv4/IPv6 + IPv4-mapped hex (`validation.ts`), projections dashboard/cockpit (`cockpit.healthStrip` 4 cellules)                                                                                                                      |
| **Auth & Sécurité**        | `auth.ts`, `gdpr.ts`, `risk.ts`, `security/*` (incl. `ed25519.ts`, `pass22-primitives.ts`, `pass23-primitives.ts`, `pass24-primitives.ts`), `pass17.ts`, `pass19.ts`, `pass20.ts`, `pass21.ts`, `pass22.ts`, `pass23.ts`, `pass24.ts`                                                                                                                             | Sessions SHA-256 + FIFO (`1..10`) & User-Agent binding + **Délai d'inactivité glissant (`15m                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 1h  | 24h | 7j`, `Session.lastActiveAt`, plafond Admin `120m`)**, **Verrou 100 % Passkey (`User.passkeyOnlyLogin`, anti-auto-blocage `400`/`409`, zéro-énumération `401`)**, **Test de Préparation 2FA Non-Destructif (`POST /api/security/mfa/drill`)**, **Exporters SIEM Admin `.jsonl`/`.cef` (Ed25519 + filigrane + échappement CEF)**, **Moniteur Live Sessions Staff & Révocation 4-Eyes (`403`anti-auto-révocation)**, **Pré-Vol URL Statique Zéro-SSRF**,`loginInteractive`+ New-Device Step-Up, Safe-GET « Ce n'était pas moi », Canary Honeytokens, Filigranes`FWM-...`, IP/CIDR Admin, anti-phishing `ap1:`, Panic Lock, Sudo MFA Lock, Ed25519, Passkeys, AES rotation, Radar Menaces Admin 4×2, RGPD Art. 17/20 V2 (**32 collections**) |
| **Économie & Ledger**      | `ledger.ts`, `rules.ts`, `distributions.ts`, `payouts.ts`, `disputes.ts`, `evidence.ts`, `pass17.ts`, `pass18.ts`, `pass19.ts`, `pass20.ts`, `pass21.ts`, `pass22.ts`, `pass23.ts`, `pass24.ts`                                                                                                                                                                   | Postings double-entrée à somme nulle, **Pack d'Audit Consolidé par Période (`.json` `ruvora.member_audit_pack.v1` + `.pdf` `%PDF-1.4`)**, **Bundle Public Unifié de Transparence (`ruvora.transparency_bundle.v1`)**, Preuve de Passif Privée Merkle-Sum (`ruvora.pol_merkle_sum.v1`), Calendrier Déblocage Sécurité `.ics`, Checkpoints Merkle chaînés RFC-6962 & Preuves $O(\log N)$, règles versionnées, distributions + Margin Governor, retraits KYC + Anti-ATO 60 min + Disjoncteur Global (`503`) + Garde-Fou 24 h + Destinations Quarantaine 24 h, litiges, archives `.ZIP` filigranées, **14 artefacts signés Ed25519 + SHA-256** |
| **Campagnes & Annonceurs** | `campaigns.ts`, `campaign-eligibility.ts`, `campaign-reports.ts`, `activities.ts`, `directory-ugc.ts`, `shortlists.ts`, `workspaces.ts`, `integrations.ts`, `webhooks.ts`, `analytics.ts`, `pass15.ts`, `pass18.ts`, `pass19.ts`, `pass24.ts`                                                                                                                     | CRUD/financement/validation campagnes (+ alertes `CAMPAIGN_MATCH`, **Offres Masquées Personnelles `MutedCampaign`**), Rapports clients révocables SHA-256, Annuaire Créateurs V2, livrables & threads UGC, Shortlists & Templates Pro, workspaces agences (audit CSV signé `OWNER_ONLY`), webhooks HMAC, analytics ROI + Budget Pacing + Cohortes + **Test Z Statistique A/B (`95 % / 99 %`)**, Kit Campagne `.ZIP`                                                                                                                                                                                                                        |
| **Créateurs & Croissance** | `profiles.ts`, `avatars.ts`, `attribution.ts`, `referrals.ts`, `promo-codes.ts`, `quests.ts`, `social-promote.ts`, `explore.ts`, `offers.ts`, `collections.ts`, `audience-capture.ts`, `audience-verify.ts`, `retention.ts`, `saved-campaigns.ts`, `brand-inquiries.ts`, `goals.ts`, `pass15.ts`, `pass16.ts`, `pass17.ts`, `pass18.ts`, `pass23.ts`, `pass24.ts` | Profils `/@handle` + Spotlight + Rate Card + Disponibilité Partenariats, Attestation Signée de Performance Créateur (`ruvora.creator_performance_attestation.v1`), Bio Link Clicks V2, vCard `.vcf`, Calendrier éditorial V2 `.ics`, jeton Bio HMAC-SHA256 Zero-OAuth, Annuaires `/creators`, `/packs`, `/explore` (+ pilules filtres rapides), `/deals`, `/embed/[handle]`, Trust Center `/economy` + `/verify-receipt` V2 (Drag & Drop + _Coller JSON brut_ + CLI `#ruv-seal-cli-cmd`, **14 schémas WebCrypto**), CRM                                                                                                                    |
| **Événements & Médias**    | `events.ts`, `event-settlement.ts`, `notifications.ts`, `ops-health.ts`, `pdf.ts`, `export.ts`, `share-card.tsx`, `pass15.ts`, `pass19.ts`, `pass20.ts`, `pass21.ts`, `pass24.ts`                                                                                                                                                                                 | Événements sponsorisés & settlement + `.ics` + CSV + Kit Événement `.ZIP`, notifications DB + SSE, santé ops admin (`MailOutbox.failedByPurpose` + retry sélectif par modèle) & statut opérationnel public zéro-PII (`/status` + Unified Transparency Bundle), génération PDF `%PDF-1.4`, `csvCell` canonique, Satori PNG                                                                                                                                                                                                                                                                                                                  |

### B. Helpers partagés (`src/lib/`)

`api.ts` (support `DELETE`), `budget-alerts.ts`, `campaign-templates.ts`, `collections.ts`, `command-palette.ts` (**`⌘K` V9** incluant `TOGGLE_ZEN_MODE`, Audit Pack, SIEM NDJSON, A/B Z-Test), `hooks.ts`, `ics.ts`, `navigation.ts`, `notification-prefs.ts`, `pass13.ts`..`pass23.ts`, `pass18.ts` (`inspectVerifiableJsonArtifact` étendu aux **14 schémas** incluant `MEMBER_AUDIT_PACK_V1` et `TRANSPARENCY_BUNDLE_V1`), `pass24.ts` (`effectiveIdleTimeoutMinutes`, `classifyAuditSeverity`, `formatNdjsonAuditLine`, `formatCefAuditLine`, `escapeCefHeader`/`escapeCefExt`, `evaluateAbSignificance` Test Z `95%/99%`, `buildOfflineCliVerifyCommand`, `validateUrlPreflightPure`, store externe `ZenMode` sans drift d'hydratation), `preflight.ts`, `qr.ts`, `retention.ts`, `seo.ts`, `share-recovery.ts`, `smart-routing.ts`, `social-channels.ts`, `social-preview.ts`, `types.ts`, `video-scripts.ts`, `zip.ts`.

### C. Composants UI clés (`src/components/`)

- **Shell & transverses** : `ui.tsx` (`PublicNav` + `Footer` avec `#footer-merkle-pill`), `pass23-footer-pill.tsx`, `pass24-clarity-chrome.tsx` (**`HelpTip`** `?` accessible, **`ZenModeToggle`** `[data-zen="true"]`, **`FloatingBackToTopButton`** `#ruv-back-top` zéro-CLS), `pass24-security-audit-ux.tsx` (**`PasskeyOnlyLockAndDrillPanel`**, **`AdminSiemAndStaffSessionsPanel`**, **`WalletAuditPackCard`**, **`UnifiedTransparencyBundleButton`**, **`AbSignificanceZTestCard`**, **`UrlPreflightCheckerWidget`**), `pass23-security-pol-ux.tsx`, `pass22-a11y-chrome.tsx`, `pass22-security-merkle-ux.tsx`, `workspace-ui.tsx`, `pass17-visual-ux.tsx`, `pass18-clarity-crypto.tsx` (**14 schémas** + onglet _Coller JSON brut_ + WebCrypto PoL Merkle-Sum), `pass19-ops-proofs-analytics.tsx`, `pass20-security-status-ux.tsx` (+ `#ruv-seal-cli-cmd` + Transparency Bundle), `pass21-security-trust-ux.tsx` (+ `#ruv-seal-cli-cmd` + Zen Mode), `app-context.tsx`, `toast.tsx`, `notifications-bell.tsx`, `pwa-mobile.tsx`, `pass10-command-palette.tsx` (`⌘K` V9), `pass13-shortcuts.tsx`.
- **Pages publiques** : `landing.tsx`, `public-pages.tsx`, `pass07-explore.tsx` (+ pilules filtres rapides + Back-to-Top), `pass12-deals.tsx`, `pass08-viral.tsx`, `pass09-collections.tsx`, `pass12-visibility.tsx`, `pass13-creator.tsx`, `pass14-public.tsx`, `pass15-public.tsx` (+ Transparency Bundle + Zen Mode + Back-to-Top), `pass16-clarity.tsx`.
- **Workspace authentifié** : `auth.tsx`, `dashboard.tsx` (+ `WalletAuditPackCard`, `HelpTip` RU vs EUR), `creator/*`, `pass04-creator.tsx`, `pass05-creator.tsx`, `pass12-cockpit.tsx`, `pass14-workspace.tsx`, `pass15-workspace.tsx`, `pass13-wallet-events.tsx`, `pass13-advertiser.tsx`, `profile-editor.tsx` (+ `UrlPreflightCheckerWidget`), `profile-modules.tsx`, `security.tsx` (+ `PasskeyOnlyLockAndDrillPanel`), `pass05-security-admin.tsx`, `pass05-advertiser.tsx`, `campaigns.tsx` (+ pilules filtres rapides, Masquer/Afficher offres, `UrlPreflightCheckerWidget`), `advertiser/*`, `pass10-advertiser-pro.tsx`, `pass06-promote.tsx`, `promote/*`, `event-studio.tsx`, `growth.tsx` (+ `AbSignificanceZTestCard`), `admin.tsx`, `admin/*` (+ `AdminSiemAndStaffSessionsPanel`), `admin-pass02.tsx`, `pass11-admin-ops.tsx` (+ `failedByPurpose` + retry sélectif).

### D. Contrats API & BDD principaux

- **BDD (`prisma/schema.prisma`)** : 72 modèles, 23 migrations SQL (`202612250023_pass24_passkey_lock_idle_muted` ajoute `MutedCampaign` + `User.passkeyOnlyLogin`/`sessionIdleTimeoutMinutes`/`mfaLastDrillAt` + `Session.lastActiveAt`).
- **Nouvelles routes Pass 24 (`src/server/api.ts`, `src/server/pass24.ts`)** :
  - Sécurité Zero-Trust : `GET/POST /api/security/passkey-lock` (`400 PASSKEY_REQUIRED_FOR_LOCK`, `409 LAST_PASSKEY_LOCKED` sur suppression dernière passkey, `401` zéro-énumération) ; `POST /api/security/session-idle` (`15|60|1440|10080`, plafond Admin `120m`) ; `POST /api/security/mfa/drill` (lecture seule stricte) ; `GET /api/admin/exports/audit.jsonl` & `.cef` (Admin MFA + CIDR + Ed25519 + `X-Ruvora-Watermark` + zéro PII brute) ; `GET /api/admin/staff-sessions` & `POST /api/admin/staff-sessions/[id]/revoke` (`403 SELF_SESSION_REVOKE_FORBIDDEN`) ; `POST /api/tools/url-preflight` (statique zéro-SSRF, 0 appel sortant).
  - Audit, Transparence & Ops : `GET /api/wallet/audit-pack.json` (`ruvora.member_audit_pack.v1` + Ed25519 + PoL Merkle-Sum + `X-Ruvora-Watermark`) & `GET /api/wallet/audit-pack.pdf` (`%PDF-1.4`) ; `GET /api/public/transparency-bundle.json` (`ruvora.transparency_bundle.v1`, 14e schéma) ; `GET /api/opportunities/muted`, `POST/DELETE /api/opportunities/mute/[campaignId]` ; `POST /api/admin/ops-health/retry-mail-purpose`.
- **Routes Pass 15–23 conservées** : `GET /api/admin/watermarks/lookup`, `GET/POST /api/admin/ip-allowlist`, `POST /api/auth/device-challenge/verify`, `GET/POST /api/security/device-stepup`, `DELETE /api/security/trusted-devices/[id]`, `GET/POST /api/security/emergency-lock/[token]`, `GET /api/public/economy/proof-of-liabilities`, `GET /api/wallet/proof-of-liabilities`, `GET /api/wallet/guard/unlock.ics`, `GET /api/creator/performance-attestation`, `GET/POST/DELETE /api/security/anti-phishing`, `POST /api/security/session-policy`, `GET/POST /api/wallet/withdrawal-guard`, `POST /api/wallet/withdrawal-guard/cancel-relaxation`, `GET/POST/DELETE /api/wallet/payout-destinations`, `GET /api/public/economy/merkle-checkpoint`, `GET /api/wallet/ledger/[entryId]/merkle-proof`, `GET/POST/DELETE /api/security/view-keys`, `GET /api/v1/view-key/portfolio`, `/.well-known/ruvora-signing-key.json`, `/.well-known/security.txt`, `POST /api/security/csp-report`, `POST /api/security/panic-lock`, `POST /api/security/mfa/lock`, `PATCH /api/security/passkeys/[id]`, `GET /api/wallet/balance-attestation`, `GET /api/wallet/receipts-bundle`, `GET /api/public/economy/governance-changelog`, `GET /api/admin/threat-radar`, `POST /api/admin/circuit-breaker/withdrawals`, `POST /api/admin/users/[id]/clear-panic-lock`, `GET /api/public/status`, `GET /api/public/economy/solvency-proof`, `POST /api/auth/passkey/begin|verify`, `POST /api/security/mfa/recovery-codes/regenerate`, `GET /api/events/[slug]/settlement-proof`, `GET /api/events/[slug]/event-kit-zip`, `GET /api/workspaces/[id]/audit/export`, `GET /api/security/gdpr/export` (V2, **32 collections**), `GET /api/campaigns/[id]/campaign-kit-zip`, `GET /api/wallet/ledger/[entryId]/receipt`, `GET /api/accounting/monthly-zip`.

## 4. Commandes de vérification

### Vérifications universelles (Cloud + Local, sans base de données requise)

```sh
pnpm format:check                                                            # Prettier strict
pnpm lint                                                                    # ESLint --max-warnings 0
pnpm typecheck                                                               # prisma generate + next typegen + tsc --noEmit
pnpm audit --prod --audit-level=high                                         # 0 vulnérabilité prod high/critical
APP_URL=http://localhost:3000 pnpm test                                      # 35 fichiers · 437 tests unitaires Vitest
DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build pnpm build        # Build Next.js 16 sans DB active
```

### Vérifications nécessitant PostgreSQL 18 / Chromium / Docker (Local ou VM Cloud avec services démarrés)

```sh
pnpm db:local                                                                # PostgreSQL 18.4 embarqué sur 127.0.0.1:54329 (ruvora + ruvora_test)
pnpm db:migrate && pnpm db:seed                                              # Applique les 23 migrations + seed dev
node scripts/verify-migrations.mjs                                           # Vérifie 23 migrations clean + upgrade + préservation historique économique
DATABASE_URL="$TEST_DATABASE_URL" pnpm test:integration                      # 27 fichiers · 177 tests PostgreSQL isolés (refuse la DB non *_test)
pnpm worker:once                                                             # Exécute outbox mail, drops programmés, webhooks, purge rate-limits
pnpm ops:preflight                                                           # Contrôle migrations + clés rotation/Ed25519 + équilibre registre somme nulle (netSum=0)
pnpm security:audit-report                                                   # Rapport JSON zéro-PII de posture sécurité & télémétrie Zero-Trust
pnpm test:e2e                                                                # 23 specs · 45 parcours Playwright Chromium (1 worker, serveur pnpm dev requis)
```

### Vérifications strictement locales / opérateur

```sh
pnpm dev:configure                                                           # Initialise .env local ignoré par Git (secrets privés)
pnpm mail:inspect --email <email>                                            # Inspection boîte mail dev (ALLOW_DEV_MAIL_INSPECTION=true)
docker build --target migration . && docker build --target runner .          # Validation image production multi-étapes (requiert daemon Docker)
```
