# Ruvora — État Vivant & Handoff (`.memory/STATE.md`)

## Métadonnées de synchronisation

- `workflow_mode`: `HYBRIDE`
- `active_branch`: `develop`
- `default_pr_base`: `develop` _(ne jamais cibler ni modifier `main` sans ordre explicite)_
- `last_environment`: `cloud`
- `last_synced_commit`: `fae9f6a` _(PR #14 Pass 13 en cours de finalisation/fusion vers `develop`)_
- `last_updated`: `2026-12-04`
- `pending_branches_or_prs`: `feature/pass-13-live-editor-shortlists-admin-tabs` (PR #14 ciblant `develop` — fusion automatique dès CI verte)

## État fonctionnel validé (Passes 01 à 13 — 17 migrations SQL, 60 modèles Prisma)

- **Noyau économique & registre (Passes 01–02)** : 4 systèmes séparés (`Money EUR`, `RU`, `XP`, `Event Points`), registre double-entrée à somme nulle (`LedgerAccount/Transaction/Entry`), Margin Governor, attribution opaque 1st-touch (`/go/[slug]`, `/r/[handle]`), parrainage direct plafonné, événements sponsorisés avec réserve séparée et double approbation MFA, MFA TOTP + recovery codes, mail outbox chiffré AES-256-GCM, webhooks signés HMAC.
- **Plateforme universelle & opérations (Passes 04–05)** : quêtes XP, codes promo créateurs + règles, notifications temps réel SSE, passkeys WebAuthn, KYC/retraits (`PayoutRequest`), litiges avec pièces jointes chiffrées, annuaire créateurs + invitations + livrables UGC + threads, workspaces agences multi-comptes, exports PDF/CSV, RGPD Art. 17/20, widget `/embed/[handle]`.
- **Croissance sociale, visibilité & studios (Passes 06–12)** : Studio `/app/promote` 4 onglets paresseux, `/app/advertiser` 4 onglets paresseux, Cockpit `/app` + sparklines + `CreatorGoal` (+60 XP), vitrine SSR `/`, avatars WebP Sharp + Satori, `/explore`, `/deals`, `/offers/[id]`, `/c/[handle]/[slug]`, Drops V2 programmés, `BrandInquiry` chiffré, Embeds V2, `⌘K` v2, Centre Santé Ops admin, SEO (`robots.txt`, `sitemap.xml`, JSON-LD).
- **Pass 13 validée (Packs A–D, 13 améliorations, migration #17)** :
  - _Pack A_ : éditeur split-screen `/app/settings` (`LiveProfilePreview` Mobile/Desktop), bannière Spotlight temporaire épinglée (`User.spotlightBanner`), grille tarifaire créateur indicative (`User.serviceOffers`, max 6 formats, `/@handle` + Media Kit PDF, pré-remplissage 1-clic vers `PublicBrandInquiryBox`, 0 € / 0 RU), Inbox Partenariats V2 (filtres statut, `creatorNote`, 3 modèles de réponse EN/FR, export CSV anti-injection).
  - _Pack B_ : Shortlists créateurs agence (`CreatorShortlist`/`CreatorShortlistItem`) + invitation groupée séquentielle idempotente en 1 clic + `+ Shortlist` dans l'annuaire, Budget Pacing & prévision d'épuisement `BigInt` (`BudgetPacingPanel`), Templates personnels de campagnes (`AdvertiserCampaignTemplate`, snapshot depuis campagne existante).
  - _Pack C_ : `/admin` refactorisé en 5 onglets paresseux synchronisés URL (`moderation`, `economy`, `events`, `ops`, `audit` avec recherche live), Wallet & Activité V2 (graphiques SVG séparés EUR vs RU, stepper 4 étapes retraits, filtres instantanés Ledger/RU/Activité), Centre Notifications V2 (onglets catégorie, marquage lu unitaire, deep-links).
  - _Pack D_ : Événements Vivants V2 (compte à rebours `reduced-motion`, export calendrier `.ics` `/api/events/[slug]/ics`, Podium Top 3 Or/Argent/Bronze, simulateur de cagnotte exact `allocateLargestRemainder` dans Event Studio), raccourcis clavier globaux (`?` + `g o/p/w/c/a/s/e`), alignement documentaire anti-drift (`README.md`, `ARCHITECTURE.md`, `ROADMAP.md`, `PROJECT_MEMORY.md`, `.memory/*`).

## Chantier en cours

- Aucun — Pass 13 complète et vérifiée (Unit 356/356, Int 120/120, E2E 28/28, 17 migrations vérifiées, 15 captures FR inspectées).

## Blocages connus & portes de mise en production (ne jamais masquer)

- **Portes externes non connectées** : clés live Stripe / Stripe Connect, Resend + domaine `EMAIL_FROM`, stockage objet S3 pour pièces jointes/avatars en prod, KYC/KYB réel, revue juridique/TVA, déploiement cible Abacus/cloud + sauvegardes/restauration + pentest tiers.
- **Écart de version Node** : `package.json` et CI exigent `Node 24` (`>=24 <25`), tandis que la VM Cloud Antigravity actuelle tourne sous `Node 22.23.5` (compatible avec avertissement pnpm).
- **Environnement dev** : `ALLOW_DEV_SEED=true` est refusé en `NODE_ENV=production` (fail-closed) ; utiliser `pnpm dev` pour les tests E2E locaux et l'aperçu démo.

## Prochaine action exacte

- Exécuter le **Protocole Pré-Vol** (`GEMINI.md`) au démarrage de la prochaine session, puis lancer au choix l'activation des **portes de lancement production** (Stripe / Resend / S3 / Abacus) ou les **extensions P1** (connecteurs OAuth sociaux en lecture seule, rapports cohortes annonceurs).
