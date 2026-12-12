# Ruvora — Décisions d'Architecture & Invariants Anti-Régression (`.memory/DECISIONS.md`)

> Aucune session future (Cloud ou Local) ne doit défaire, contourner ou « simplifier » l'un de ces invariants sans ordre explicite de l'utilisateur.

## ADR-001 — Séparation stricte des 4 systèmes de valeur

- **Décision** : `Money (EUR, centimes entiers exacts)`, `Reward Units (RU, micros entiers sans valeur monétaire fixe)`, `XP (progression compte)` et `Event Points (classement d'événement uniquement)` sont **définitivement séparés**.
- **Interdit** : convertir automatiquement des RU/XP/Event Points en argent, promettre un revenu garanti, ou créer des RU/EUR lors d'un dépôt seul ou d'une inscription.

## ADR-002 — Registre financier immuable en double-entrée à somme nulle

- **Décision** : `LedgerTransaction` / `LedgerEntry` est l'unique source de vérité monétaire (`SUM(entries) = 0` par devise et par transaction). Les soldes sont dérivés des écritures, jamais mutés directement dans une colonne utilisateur.
- **Interdit** : réécrire silencieusement un historique économique finalisé (`Distribution`, `EventSettlement`, `Activity` validée) ; toute correction passe par une écriture d'ajustement versionnée, transactionnelle et auditée.

## ADR-003 — Fonctionnalités de croissance à 0 € / 0 RU & jalons XP via `QuestClaim`

- **Décision** : toutes les fonctionnalités de croissance/productivité (Reçus vérifiables du Grand Livre `ruvora.ledger_receipt.v1` + Vérificateur hors-ligne WebCrypto SHA-256, Kit Campagne Prêt-à-Poster 1-clic `.ZIP` `ruvora.campaign_kit_manifest.v1`, Statut de Disponibilité Partenariats `User.partnershipAvailability`, Configurateur visuel `/embed/[handle]`, Simulateur pédagogique des 4 systèmes séparés `/economy`, Comparateur visuel Diff des règles économiques admin, Archive comptable mensuelle 1-clic `.ZIP` avec manifeste SHA-256, Checklist pré-vol UGC, Gestionnaire de cycle de vie des liens personnalisés, Jeton Bio déterministe HMAC-SHA256 Zero-OAuth, Cartes QR brandées `.SVG`/`.PNG HD`, Calendrier éditorial unifié V2 `.ics`, Assistant conformité commerciale FR/UE `#ad`/`Publicité`, Score Santé Ruvora Link `0–100`, Simulateur Comparatif Budget 3 Scénarios `BigInt`, Carte contact vCard `.vcf` RFC 6350, Packs `/c/` & annuaire `/packs`, Comparateur multi-créateurs `?compare=` + CSV, Proposition commerciale indicative PDF CRM, Veilles d'opportunités sauvegardées `SavedOpportunityFilter` & alertes in-app, Cohortes hebdomadaires annonceurs, Capture & Drops d'audience, Demandes de partenariat `BrandInquiry` & CRM V4 + Post Planner, Objectifs mensuels `CreatorGoal`, Post-Tags `subId`, bannières Spotlight `User.spotlightBanner`, grilles tarifaires indicatives `User.serviceOffers`, Annuaires publics `/creators`, `/deals`, `/explore`, Media Kit Web `/media-kit/[handle]`, Rapports clients révocables `/reports/[token]`, Estimateur Portée & Budget Live, Shortlists créateurs `CreatorShortlist`, Templates personnels `AdvertiserCampaignTemplate` et exports CSV/JSON) génèrent **0 € et 0 RU**.
- **Détail technique critique** : `XpEntry` exige une clé étrangère `activityId`. Tout jalon XP hors activité de campagne (quêtes, objectifs mensuels `MONTHLY_GOAL_YYYY-MM` = `+60 XP`) DOIT passer par `QuestClaim` (`@@unique([userId, questCode])`), agrégé automatiquement par `views.ts`, `profiles.ts`, `share-card.tsx` et `gdpr.ts`.

## ADR-004 — Sécurité Fail-Closed, Autorisation Serveur & Double Approbation MFA

- **Décision** : toute autorisation (rôles, propriété, éligibilité, montants, statuts) est évaluée côté serveur. Les mutations exigent `Origin === APP_URL`, session SHA-256 valide et limites de débit persistées en PostgreSQL. Les actions financières critiques admin exigent MFA TOTP récent (non rejoué) et double approbation indépendante (`FinancialApproval`).
- **Fail-Closed Environnement** : `src/server/environment.ts` bloque `ALLOW_DEV_SEED=true` ou `ALLOW_DEMO_FUNDING=true` lorsque `NODE_ENV=production` (`UNSAFE_ENVIRONMENT`). Ne jamais désactiver ce garde-fou ; utiliser `pnpm dev` en développement/E2E local.

## ADR-005 — Migrations SQL forward-only & Concurrence PostgreSQL `SERIALIZABLE`

- **Décision** : toute évolution de schéma passe par une migration SQL forward-only committée dans `prisma/migrations/` (vérifiée par `node scripts/verify-migrations.mjs`). **Interdit d'utiliser `prisma db push`** en remplacement des migrations. Ne jamais injecter de propriétés d'affichage (`participantHandles`) à l'intérieur du payload `preview` de `createDistributionPreview`, car `commitDistribution` revérifie `fingerprint(preview.payload) === distribution.fingerprint`.
- **Concurrence** : les transactions critiques utilisent `atomic()` (`IsolationLevel.Serializable`) avec retries bornés sur `P2034`, `P2010` (`40001`/`40P01`) et `DriverAdapterError`. Ne jamais lancer plusieurs `createShareLink` ou `sendCampaignInvitation` (`bulkInviteShortlistToCampaign`) en parallèle (`Promise.all`) pour un même acteur afin d'éviter toute contention SIREAD.

## ADR-006 — Monolithe modulaire PostgreSQL-first (zéro Redis)

- **Décision** : PostgreSQL assure la coordination transactionnelle, les `RateLimit`, la file chiffrée `MailOutbox`, l'inbox `WebhookEvent` et les verrous consultatifs (`pg_try_advisory_lock`) du worker `pnpm worker:once`. Ne pas introduire Redis ou des microservices sans justification de charge mesurée.

## ADR-007 — Chiffrement PII au repos, Reçus Cryptographiques Zéro-IDOR, Jetons SHA-256/HMAC & Conformité RGPD Art. 17 / 20

- **Décision** : les secrets TOTP, corps `MailOutbox`, e-mails abonnés (`AudienceSubscriber`) et e-mails de marques (`BrandInquiry.contactEmailCiphertext`) sont chiffrés en AES-256-GCM authentifié (`src/server/security/crypto.ts`). Les reçus du registre (`GET /api/wallet/ledger/[entryId]/receipt`, `ruvora.ledger_receipt.v1`) appliquent un contrôle fail-closed `404` anti-IDOR (propriétaire, membre workspace `BILLING` ou `ADMIN` uniquement), pseudonymisent les identifiants des contreparties et portent une empreinte SHA-256 canonique vérifiable hors-ligne dans le navigateur sans upload serveur (`OfflineSha256VerifierCard`). La note éditoriale de disponibilité (`partnershipAvailabilitySchema`) bloque tout e-mail privé accidentel par validation Zod. Les jetons de vérification bio Zero-OAuth (`computeDeterministicBioChallenge`) sont dérivés par sous-clé HMAC-SHA256 à séparation de domaine sans jamais exposer `SECURITY_ENCRYPTION_KEY`, et le panneau d'audit admin (`GET /api/admin/audience-verifications`) n'expose aucun e-mail privé. Les jetons de rapports clients (`CampaignShareReport`) sont stockés uniquement sous forme de digest SHA-256 (`tokenHash`), avec expiration, révocation 1-clic, en-tête `noindex, nofollow` et `Disallow: /reports` sans aucune PII ni identifiant interne de registre. Les surfaces publiques (`/economy`, `/packs`, `/creators`, vCard `.vcf` `/api/public/profiles/[handle]/vcard`, exports CSV neutralisant les préfixes OWASP `= + - @ \t \r`) n'exposent jamais d'e-mail privé PII. Toute nouvelle donnée personnelle (y compris `User.partnershipAvailability` et `SavedOpportunityFilter`) doit être immédiatement intégrée dans `src/server/gdpr.ts` (export Art. 20 + effacement/anonymisation Art. 17, y compris fichiers sur disque comme `.local/avatars/`).

## ADR-008 — Parité i18n EN/FR & Identité visuelle canonique _Luxury Warm Futurism_

- **Décision** : 100 % des chaînes d'interface utilisateur vivent dans les dictionnaires `src/i18n/` (`en` et `fr` synchronisés, testé par `tests/unit/i18n.test.ts`). Le contenu rédigé par les utilisateurs n'est jamais traduit.
- **Visuels & UX** : conserver les visuels canoniques Ruvora (`VISUAL_ASSET_MANIFEST.md`), la palette Obsidienne `#0b0a09` / Crème `#f4f0e8` / Champagne `#edbd89`, le codage visuel distinct des 4 systèmes (`system-money`, `system-ru`, `system-xp`, `system-event`), le Mode Discret (`Alt+P`), `0 px` de débordement mobile (`360px–1920px`, toujours utiliser `grid-template-columns: minmax(0, 1fr)` + `min-width: 0` sur les conteneurs CSS Grid contenant des tableaux), l'accessibilité clavier et `prefers-reduced-motion`.
- **Accessibilité Toasts** : `.toast-viewport` porte `role="region"` et `aria-live="polite"` ; ne pas ajouter `role="status"` sur chaque `.toast-item` afin de préserver l'unicité sémantique des `<Notice role="status">`.

## ADR-009 — Isolation stricte des tests & hygiène CI

- **Décision** : tous les tests vivent sous `tests/`. Les suites d'intégration exigent une base `*_test` explicite (`TEST_DATABASE_URL`) et refusent la base de dev/prod. En E2E (`1` worker), ne jamais réinitialiser le compteur anti-replay TOTP ni capturer de screenshot lorsque des secrets TOTP/codes de récupération sont affichés. La CI active `failOnFlakyTests`.

## ADR-010 — Gouvernance Git, Branches & Règle d'Or Push Automatique

- **Décision** : GitHub (`david44220/ruvora`) est la source de vérité canonique. Tout développement passe par une branche dédiée (`feature/...`, `fix/...`, `chore/...`) → PR ciblant **`develop`** → CI GitHub Actions 100 % verte (`quality` + `integration`) → fusion dans `develop` (ne jamais toucher `main` sans ordre explicite).
- **Règle d'Or Push** : le push + PR + attente CI + fusion vers `develop` sont automatiques par défaut en fin de tâche vérifiée, **SAUF instruction explicite contraire de l'utilisateur** (qui prévaut toujours).
- **Sécurité dépendances** : maintenir l'override `cross-spawn: ">=7.1.0"` dans `pnpm-workspace.yaml` et `sharp` dans `dependencies` (`package.json`) pour garantir `pnpm audit --prod --audit-level=high` à 0 vulnérabilité.
