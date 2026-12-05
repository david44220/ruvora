# Ruvora — État Vivant & Handoff (`.memory/STATE.md`)

## Métadonnées de synchronisation

- `workflow_mode`: `HYBRIDE`
- `active_branch`: `develop`
- `default_pr_base`: `develop` _(ne jamais cibler ni modifier `main` sans ordre explicite)_
- `last_environment`: `cloud`
- `last_synced_commit`: `52055cb` _(PR #15 Pass 14 en cours de finalisation/fusion vers `develop`)_
- `last_updated`: `2026-12-05`
- `pending_branches_or_prs`: `feature/pass-14-creators-mediakit-reports-crm` (PR #15 ciblant `develop` — fusion automatique dès CI verte)

## État fonctionnel validé (Passes 01 à 14 — 18 migrations SQL, 61 modèles Prisma)

- **Noyau économique & registre (Passes 01–02)** : 4 systèmes séparés (`Money EUR`, `RU`, `XP`, `Event Points`), registre double-entrée à somme nulle (`LedgerAccount/Transaction/Entry`), Margin Governor, attribution opaque 1st-touch (`/go/[slug]`, `/r/[handle]`), parrainage direct plafonné, événements sponsorisés avec réserve séparée et double approbation MFA, MFA TOTP + recovery codes, mail outbox chiffré AES-256-GCM, webhooks signés HMAC.
- **Plateforme universelle & opérations (Passes 04–05)** : quêtes XP, codes promo créateurs + règles, notifications temps réel SSE, passkeys WebAuthn, KYC/retraits (`PayoutRequest`), litiges avec pièces jointes chiffrées, annuaire créateurs + invitations + livrables UGC + threads, workspaces agences multi-comptes, exports PDF/CSV, RGPD Art. 17/20, widget `/embed/[handle]`.
- **Croissance sociale, visibilité & studios (Passes 06–13)** : Studio `/app/promote` 4 onglets, `/app/advertiser` 4 onglets, `/admin` 5 onglets + recherche audit, Cockpit `/app` + sparklines + `CreatorGoal` (+60 XP), éditeur split-screen `/app/settings` + `LiveProfilePreview`, Spotlight & Rate Card indicatif, Shortlists agence + bulk invite + Templates personnels + Budget Pacing `BigInt`, Wallet/Activité V2, Notifications V2, Événements V2 (countdown, `.ics`, Podium Top 3, simulateur cagnotte), raccourcis `?`/`g+*`, `/explore`, `/deals`, `/offers/[id]`, `/c/[handle]/[slug]`, Drops V2, `BrandInquiry` chiffré, `⌘K` v2, SEO (`robots.txt`, `sitemap.xml`, JSON-LD).
- **Pass 14 validée (Packs A–D, 12 améliorations, migration #18)** :
  - _Pack A (Refontes UI/UX)_ : `/app/creator` refactorisé en 4 onglets paresseux synchronisés URL (`inquiries`, `audience`, `monetization`, `analytics`), `/app/settings` éditeur segmenté (`Toutes | Identité & Thème | Réseaux & Liens | Spotlight & Tarifs | Visibilité & Facturation`) + réordonnancement Haut/Bas sur liens personnalisés et formats Rate Card, `/app/opportunities` refactorisé en 3 onglets (`offers`, `invitations`, `ugc`) + recherche live, filtres, tri (`Smart Match | Gain/action | Récent`) et barre de budget disponible, fil d'Ariane topbar dans `AppShell` + bascule densité de tableaux `Confort / Compact` persistée (`useSyncExternalStore` + `localStorage`).
  - _Pack B (Nouvelles fonctions à forte valeur — 0 € / 0 RU)_ : Annuaire public SEO `/creators` (`GET /api/creators`, JSON-LD `ItemList`, filtres avancés, lien nav `Créateurs`), Media Kit Web interactif public `/media-kit/[handle]` (imprimable `@media print`, QR SVG, PDF officiel, Rate Card + pré-remplissage 1-clic, `sitemap.xml`), Rapports clients agence révocables `/reports/[token]` (`CampaignShareReport`, token SHA-256 unique, expiration, révocation 1-clic, zéro PII/registre interne, `noindex, nofollow` + `Disallow: /reports`), Estimateur Portée & Budget Live (`GET /api/public/reach-estimator`, capacité exacte `BigInt`, monté sur `/explore` et `/app/advertiser?tab=campaigns`).
  - _Pack C (Améliorations fonctionnelles)_ : CRM Partenariats Créateur V3 (6 étapes `NEW|REPLIED|NEGOTIATING|ACCEPTED|COMPLETED|ARCHIVED`, `agreedEstimateLabel`, `followUpAt`, planification 1-clic vers Post Planner `POST /api/creator/inquiries/[id]/schedule-post`, CSV anti-injection), Centre Sécurité V2 (score de posture `0–100` + checklist, journal d'activité sécurité personnel `GET /api/security/activity`, révocation 1-clic des autres sessions `POST /api/security/sessions/revoke-others`), Événements Vivants V3 (onglets cycle de vie `ALL|ACTIVE|UPCOMING|ENDED` + recherche, carte visuelle personnelle de paliers `EventMilestoneProgressCard` isolée aux Points d'Événement), Shortlists & Templates Pro (édition inline + export CSV anti-injection des shortlists, duplication 1-clic de template personnel).
  - _Pack D (Intégrité, QA & Mémoire)_ : migration SQL #18 forward-only vérifiée, couverture RGPD Art. 17/20, parité i18n EN/FR, fix zéro-401 anonyme sur `/explore` et `/offers/[id]`, 5 polishes visuels validés sur 17 captures FR (`0 px` overflow desktop `1440×900` & mobile `390×844`).

## Chantier en cours

- Aucun — Pass 14 complète et vérifiée (Unit 364/364, Int 126/126, E2E 29/29, 18 migrations vérifiées, 17 captures FR inspectées).

## Blocages connus & portes de mise en production (ne jamais masquer)

- **Portes externes non connectées** : clés live Stripe / Stripe Connect, Resend + domaine `EMAIL_FROM`, stockage objet S3 pour pièces jointes/avatars en prod, KYC/KYB réel, revue juridique/TVA, déploiement cible Abacus/cloud + sauvegardes/restauration + pentest tiers.
- **Écart de version Node** : `package.json` et CI exigent `Node 24` (`>=24 <25`), tandis que la VM Cloud Antigravity actuelle tourne sous `Node 22.23.5` (compatible avec avertissement pnpm).
- **Environnement dev** : `ALLOW_DEV_SEED=true` est refusé en `NODE_ENV=production` (fail-closed) ; utiliser `pnpm dev` pour les tests E2E locaux et l'aperçu démo.

## Prochaine action exacte

- Exécuter le **Protocole Pré-Vol** (`GEMINI.md`) au démarrage de la prochaine session, puis lancer au choix l'activation des **portes de lancement production** (Stripe / Resend / S3 / Abacus) ou les **extensions P1** (connecteurs OAuth sociaux en lecture seule, rapports cohortes annonceurs).
