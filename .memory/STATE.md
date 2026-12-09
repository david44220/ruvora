# Ruvora — État Vivant & Handoff (`.memory/STATE.md`)

## Métadonnées de synchronisation

- `workflow_mode`: `HYBRIDE`
- `active_branch`: `develop`
- `default_pr_base`: `develop` _(ne jamais cibler ni modifier `main` sans ordre explicite)_
- `last_environment`: `cloud`
- `last_synced_commit`: `d8d6767` _(base `develop` PR #16 Pass 15 ; PR #17 Pass 16 en cours de finalisation/fusion vers `develop`)_
- `last_updated`: `2026-12-09`
- `pending_branches_or_prs`: `feature/pass-16-clarity-ux-calendar-compliance-debt` (PR #17 ciblant `develop` — fusion automatique dès CI verte)

## État fonctionnel validé (Passes 01 à 16 — 19 migrations SQL, 62 modèles Prisma)

- **Noyau économique & registre (Passes 01–02)** : 4 systèmes séparés (`Money EUR`, `RU`, `XP`, `Event Points`), registre double-entrée à somme nulle (`LedgerAccount/Transaction/Entry`), Margin Governor, attribution opaque 1st-touch (`/go/[slug]`, `/r/[handle]`), parrainage direct plafonné, événements sponsorisés avec réserve séparée et double approbation MFA, MFA TOTP + recovery codes, mail outbox chiffré AES-256-GCM, webhooks signés HMAC.
- **Plateforme universelle & opérations (Passes 04–05)** : quêtes XP, codes promo créateurs + règles, notifications temps réel SSE, passkeys WebAuthn, KYC/retraits (`PayoutRequest`), litiges avec pièces jointes chiffrées, annuaire créateurs + invitations + livrables UGC + threads, workspaces agences multi-comptes, exports PDF/CSV, RGPD Art. 17/20, widget `/embed/[handle]`.
- **Croissance sociale, visibilité & studios (Passes 06–15)** : Studio `/app/promote` 4 onglets, `/app/creator` 4 onglets, `/app/opportunities` 3 onglets + veilles sauvegardées (`SavedOpportunityFilter`) & alertes `CAMPAIGN_MATCH`, `/app/advertiser` 4 onglets + cohortes hebdomadaires `BigInt`, `/app/event-studio` 3 onglets + simulateur autonome + CSV classements, `/admin` 5 onglets + audit dates/CSV + observabilité files (`oldestPendingAt`), Cockpit `/app` + sparklines + `CreatorGoal` (+60 XP) + onboarding V2 (`@handle` live + checklist), éditeur split-screen `/app/settings` segmenté + réordonnancement Haut/Bas + `LiveProfilePreview`, Spotlight & Rate Card indicatif, Shortlists/Templates Pro, Budget Pacing `BigInt`, Wallet/Activité/Referrals V3 + `@media print`, Notifications V2 + pastille SSE topbar, Centre Sécurité V2, Événements V3, raccourcis `?`/`g+*`, `/economy` Trust Center (`FAQPage` JSON-LD), `/packs` (`CollectionPage` JSON-LD), `/creators` + comparateur côte à côte, `/media-kit/[handle]`, `/reports/[token]`, `/explore`, `/deals`, `/offers/[id]`, `/c/[handle]/[slug]`, Drops V2, CRM V3 + Proposition `%PDF-1.4`, `⌘K`, SEO, breadcrumbs & densité tableaux.
- **Pass 16 validée (15 améliorations Clarté UI / Nouvelles fonctions 0 € / Upgrades + Dette technique, 0 nouvelle migration)** :
  - _UI plus lisible & moins chargée (5 refontes)_ : barre latérale desktop repliable en rail d'icônes `76px` (`AppShell`, persistance `localStorage` via `useSyncExternalStore`), header public `PublicNav` allégé avec menu déroulant accessible `Découvrir ▾` (`Explorer`, `Bons plans`, `Créateurs`, `Packs` + liste plate mobile), `/app` Vue d'ensemble découpée en 3 onglets URL (`?tab=today|growth|activity`) sans doublon de checklist, `/app/wallet` découpé en 3 onglets URL (`?tab=overview|ledger|payouts`), formulaire `CampaignForm` structuré en stepper 3 étapes (`1. Essentiel & Budget`, `2. Ciblage & Portée`, `3. Brief, A/B & Routing` + bascule `Tout afficher`), sous-pilules focus dans `PromoteStudioTab` (`Tout / Liens & QR / Scripts & Visuels / Partage`) et cartes CRM V3 compactes repliables (`Tout déplier / Liste compacte`).
  - _5 nouvelles fonctionnalités non redondantes (0 € / 0 RU, zéro migration)_ : Calendrier éditorial mensuel unifié 42 cellules (`GET /api/creator/calendar`, `GET /api/creator/calendar/ics` fusionnant `CreatorPostPlan`, relances `BrandInquiry.followUpAt` et échéances `Event`), Assistant conformité commerciale FR/UE (`LegalDisclosureAssistant`, détection normalisée NFD des mentions `#ad`/`Publicité`/`Partenariat rémunéré`, insertion 1-clic dans `PromoteStudioTab` et `/offers/[id]`), Score Santé Ruvora Link `0–100` (`ProfileLinkHealthCard` dans `/app/settings` avec saut direct vers chaque section à optimiser), Simulateur Comparatif Budget 3 Scénarios (`WhatIfBudgetScenariosCard` en arithmétique `BigInt` exacte : Test / Croissance / Scale avec application 1-clic dans `CampaignForm` et aperçu sur `/explore`), Carte Contact vCard `.vcf` RFC 6350 zéro-PII (`GET /api/public/profiles/[handle]/vcard`, aucun e-mail privé exposé, bouton sur `/@handle` et `/media-kit/[handle]`).
  - _5 upgrades de fonctions existantes_ : Notifications V3 groupées par date (`Aujourd'hui / Cette semaine / Plus tôt`) + bouton `Marquer cet onglet lu`, Comparateur Créateurs V2 avec URL partageable `?compare=mira,nora` (hydratation SSR sans décalage via `searchParams` de `src/app/creators/page.tsx`) + export CSV anti-injection de formules, Registre Wallet & Activité V3 (filtre type d'écriture, tri date/montant, pagination 12/page), Palette `⌘K` V3 (`Récents` en anneau localStorage + `Pour cette page` contextuel), Page `/economy` V2 avec flux visuel interactif 4 étapes du cycle de vie d'une campagne (`EconomyLifecycleFlowCard`).
  - _Assainissement dette technique_ : ajout de `priority` LCP sur la 1re `EventCard` (`/events`, `/app/events`), centralisation de `appOrigin()` dans `src/server/environment.ts`, partage de `formatUtcIcsDate`/`escapeIcsText` (`src/lib/ics.ts`) et `csvCell` (`src/server/export.ts`), vérification 0 `TODO/FIXME/@ts-ignore/: any`, 0 module mort, 0 vulnérabilité prod, 0 warning ESLint.

## Chantier en cours

- Aucun — Pass 16 complète et vérifiée à 0 régression (Unit 381/381, Int 134/134, E2E 31/31, 19 migrations vérifiées, 19 captures FR inspectées et polies).

## Blocages connus & portes de mise en production (ne jamais masquer)

- **Portes externes non connectées** : clés live Stripe / Stripe Connect, Resend + domaine `EMAIL_FROM`, stockage objet S3 pour pièces jointes/avatars en prod, KYC/KYB réel, revue juridique/TVA, déploiement cible Abacus/cloud + sauvegardes/restauration + pentest tiers.
- **Écart de version Node** : `package.json` et CI exigent `Node 24` (`>=24 <25`), tandis que la VM Cloud Antigravity actuelle tourne sous `Node 22.23.5` (compatible avec avertissement pnpm).
- **Environnement dev** : `ALLOW_DEV_SEED=true` est refusé en `NODE_ENV=production` (fail-closed) ; utiliser `pnpm dev` (avec `rm -rf .next` après `pnpm build`) pour les tests E2E locaux et l'aperçu démo.

## Prochaine action exacte

- Exécuter le **Protocole Pré-Vol** (`GEMINI.md`) au démarrage de la prochaine session, puis lancer au choix l'activation des **portes de lancement production** (Stripe / Resend / S3 / Abacus) ou les **extensions P1** (connecteurs OAuth sociaux en lecture seule, co-animation d'événements déléguée).
