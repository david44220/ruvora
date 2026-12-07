# Ruvora — État Vivant & Handoff (`.memory/STATE.md`)

## Métadonnées de synchronisation

- `workflow_mode`: `HYBRIDE`
- `active_branch`: `develop`
- `default_pr_base`: `develop` _(ne jamais cibler ni modifier `main` sans ordre explicite)_
- `last_environment`: `cloud`
- `last_synced_commit`: `1e439c5` _(PR #16 Pass 15 en cours de finalisation/fusion vers `develop`)_
- `last_updated`: `2026-12-07`
- `pending_branches_or_prs`: `feature/pass-15-economy-packs-cohorts-filters` (PR #16 ciblant `develop` — fusion automatique dès CI verte)

## État fonctionnel validé (Passes 01 à 15 — 19 migrations SQL, 62 modèles Prisma)

- **Noyau économique & registre (Passes 01–02)** : 4 systèmes séparés (`Money EUR`, `RU`, `XP`, `Event Points`), registre double-entrée à somme nulle (`LedgerAccount/Transaction/Entry`), Margin Governor, attribution opaque 1st-touch (`/go/[slug]`, `/r/[handle]`), parrainage direct plafonné, événements sponsorisés avec réserve séparée et double approbation MFA, MFA TOTP + recovery codes, mail outbox chiffré AES-256-GCM, webhooks signés HMAC.
- **Plateforme universelle & opérations (Passes 04–05)** : quêtes XP, codes promo créateurs + règles, notifications temps réel SSE, passkeys WebAuthn, KYC/retraits (`PayoutRequest`), litiges avec pièces jointes chiffrées, annuaire créateurs + invitations + livrables UGC + threads, workspaces agences multi-comptes, exports PDF/CSV, RGPD Art. 17/20, widget `/embed/[handle]`.
- **Croissance sociale, visibilité & studios (Passes 06–14)** : Studio `/app/promote` 4 onglets, `/app/creator` 4 onglets, `/app/opportunities` 3 onglets, `/app/advertiser` 4 onglets, `/admin` 5 onglets + recherche audit, Cockpit `/app` + sparklines + `CreatorGoal` (+60 XP), éditeur split-screen `/app/settings` segmenté + réordonnancement Haut/Bas + `LiveProfilePreview`, Spotlight & Rate Card indicatif, Shortlists Pro (édition + CSV + bulk invite) & Templates Pro (duplication), Budget Pacing `BigInt`, Wallet/Activité V2, Notifications V2, Centre Sécurité V2 (score 0–100 + révocation autres sessions + journal), Événements V3 (filtres cycle de vie + paliers visuels + countdown + `.ics` + Podium Top 3 + simulateur), raccourcis `?`/`g+*`, `/explore` + estimateur portée/budget `BigInt`, `/deals`, `/creators`, `/media-kit/[handle]`, `/reports/[token]`, `/offers/[id]`, `/c/[handle]/[slug]`, Drops V2, `BrandInquiry` CRM V3 (6 étapes + Post Planner), `⌘K` v2, SEO (`robots.txt`, `sitemap.xml`, JSON-LD), breadcrumbs & densité tableaux `Confort/Compact`.
- **Pass 15 validée (Packs A–C, 12 améliorations, migration #19)** :
  - _Pack A (Surfaces publiques & valeur métier — 0 € / 0 RU)_ : Centre de confiance économique SEO `/economy` (`GET /api/public/trust-metrics`, JSON-LD `FAQPage`, badge registre somme nulle vérifié en direct, 6 compteurs zéro-PII, 4 cartes systèmes séparés, simulateur pédagogique Margin Governor & `allocateLargestRemainder`, FAQ transparente, lien nav `L'économie` migré vers `/economy`), Annuaire public SEO des Packs multi-offres `/packs` (`GET /api/public/packs`, JSON-LD `CollectionPage`, filtres recherche/niche/créateur/vérifiés/tri, nav + Footer + `robots.txt` + `sitemap.xml` + `⌘K`), Comparateur multi-créateurs côte à côte (jusqu'à 3 créateurs, `CreatorCompareBarAndModal` monté sur `/creators` public et `/app/advertiser?tab=creators` avec `+ Shortlist`), Proposition commerciale indicative PDF (`%PDF-1.4`) depuis CRM V3 (`GET /api/creator/inquiries/[id]/proposal-pdf`, isolation propriétaire 404, mention non contractuelle 0 € / 0 RU).
  - _Pack B (Refontes UI/UX & confort transverse)_ : `/app/event-studio` refactorisé en 3 onglets synchronisés URL (`events`, `create`, `simulator`) + simulateur autonome `EventStandalonePrizeSimulator` + export CSV classements anti-injection (`GET /api/events/[slug]/leaderboard/export`, RBAC organisateur/sponsor/hôte/ADMIN), `/app/referrals` & `/app/activity` V3 (entonnoir visuel de conversion, sélecteurs période `7d|30d|90d|all`, synthèse statuts, exports CSV `GET /api/referrals/export` et `GET /api/activity/export`), Onboarding V2 (vérification `@handle` en direct `GET /api/public/handle-available` + aperçu lien public dans `ProfileForm`, `OnboardingChecklistCard` adaptée par rôle sur `/app`), confort transverse (indicateur SSE temps réel `sse-topbar-dot` vert/ambre sur `NotificationsBell`, `@media print` propre + boutons Imprimer/PDF sur `/app/wallet` et `/app/advertiser?tab=analytics`, `⌘K` enrichi avec `/packs` en section `pack` et `/economy`).
  - _Pack C (Upgrades modules existants)_ : Analytics Annonceur V3 — Cohortes hebdomadaires & Qualité Créateurs (`GET /api/advertiser/analytics/cohorts`, `AdvertiserCohortsPanel` SVG + tableau `BigInt` + top créateurs contributeurs), Veilles d'opportunités sauvegardées & alertes in-app (`SavedOpportunityFilter`, max 5/utilisateur, CRUD `/api/opportunities/filters`, notifications non monétaires `CAMPAIGN_MATCH` automatiques dans `reviewCampaign` sur `APPROVE`, RGPD Art. 17/20), Profil public `/@handle` V3 (`PublicNativeShareButton` Web Share API + fallback presse-papiers + passerelle `/packs?creator=<handle>`), Admin V3 (filtre plage de dates `from`/`to` + action + export CSV audit `GET /api/admin/audit/export` strict `ADMIN`, observabilité files `oldestPendingAt` `MailOutbox` & `WebhookEvent` dans `ops-health.ts` + `AdminOpsQueueObservability`).
  - _Correctifs qualité & QA visuelle_ : `useResource` supporte `path: string | null` pour éviter tout 403 `/api/payments/account` sur `/app/event-studio` pour les rôles non-annonceurs ; 4 polishes visuels validés sur 19 captures FR (`0 px` overflow desktop `1440×900` & mobile `390×844`, 0 erreur console).

## Chantier en cours

- Aucun — Pass 15 complète et vérifiée (Unit 372/372, Int 132/132, E2E 30/30, 19 migrations vérifiées, 19 captures FR inspectées).

## Blocages connus & portes de mise en production (ne jamais masquer)

- **Portes externes non connectées** : clés live Stripe / Stripe Connect, Resend + domaine `EMAIL_FROM`, stockage objet S3 pour pièces jointes/avatars en prod, KYC/KYB réel, revue juridique/TVA, déploiement cible Abacus/cloud + sauvegardes/restauration + pentest tiers.
- **Écart de version Node** : `package.json` et CI exigent `Node 24` (`>=24 <25`), tandis que la VM Cloud Antigravity actuelle tourne sous `Node 22.23.5` (compatible avec avertissement pnpm).
- **Environnement dev** : `ALLOW_DEV_SEED=true` est refusé en `NODE_ENV=production` (fail-closed) ; utiliser `pnpm dev` (avec `rm -rf .next` après `pnpm build`) pour les tests E2E locaux et l'aperçu démo.

## Prochaine action exacte

- Exécuter le **Protocole Pré-Vol** (`GEMINI.md`) au démarrage de la prochaine session, puis lancer au choix l'activation des **portes de lancement production** (Stripe / Resend / S3 / Abacus) ou les **extensions P1** (connecteurs OAuth sociaux en lecture seule, co-animation d'événements déléguée).
