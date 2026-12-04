# Ruvora — État Vivant & Handoff (`.memory/STATE.md`)

## Métadonnées de synchronisation

- `workflow_mode`: `HYBRIDE`
- `active_branch`: `develop`
- `default_pr_base`: `develop` _(ne jamais cibler ni modifier `main` sans ordre explicite ; `origin/main` est à 31 commits derrière `develop`)_
- `last_environment`: `cloud`
- `last_synced_commit`: `ec2b34c19ede8b7075d701ec8fc1f16d8954d9eb`
- `last_updated`: `2026-12-04`
- `pending_branches_or_prs`: Aucune (`0` branche distante non fusionnée, `0` PR ouverte)

## État fonctionnel validé (Passes 01 à 12 — 16 migrations SQL)

- **Noyau économique & registre (Passes 01–02)** : 4 systèmes séparés (`Money EUR`, `RU`, `XP`, `Event Points`), registre double-entrée à somme nulle (`LedgerAccount/Transaction/Entry`), Margin Governor, attribution opaque 1st-touch (`/go/[slug]`, `/r/[handle]`), parrainage direct plafonné, événements sponsorisés avec réserve séparée et double approbation MFA, MFA TOTP + recovery codes, mail outbox chiffré AES-256-GCM, webhooks signés HMAC.
- **Plateforme universelle & opérations (Passes 04–05)** : quêtes XP, codes promo créateurs + règles, notifications temps réel SSE (`/api/notifications/stream`), passkeys WebAuthn, KYC/retraits (`PayoutRequest`), litiges avec pièces jointes chiffrées (`ActivityDispute`, `EvidenceAttachment`), annuaire créateurs + invitations + livrables UGC + threads, workspaces agences multi-comptes, exports PDF/CSV (relevés, factures, briefs, rapports), RGPD Art. 17/20, widget `/embed/[handle]`.
- **Croissance sociale & studio créateur (Passes 06–11)** : Studio `/app/promote` en 4 onglets paresseux (`studio`, `packs`, `audience`, `stats`), QuickStart 60s, cartes PNG Satori (`9:16`, `1:1`, `16:9`, carrousels `4:5`), Media Kit PDF & `.zip`, PWA installable + nav mobile, marketplace `/explore` + comparateur + Smart Match `0–100%`, `/offers/[id]`, liens vanity + bridge `/go-card/[slug]`, Planning Social `.ics`, Packs multi-offres `/c/[handle]/[slug]`, capture d'audience double opt-in & Audience Drops, Post-Tags `subId`, palette `⌘K`, sidebar groupée, Centre Santé Ops admin, SEO (`robots.txt`, `sitemap.xml`, JSON-LD).
- **Pass 12 fusionnée (`ec2b34c`, PR #12, CI 4/4 verte)** :
  - _Pack A_ : vitrine SSR live sur `/`, avatars personnalisés WebP `256×256` intégrés aux cartes Satori, filtres `/@handle` + modale Partage/QR, annuaire `/deals` (`GET /api/deals`) + JSON-LD `ItemList`, prévisualisation Open Graph multi-réseaux.
  - _Pack B_ : `/app/advertiser` en 4 onglets paresseux (`campaigns`, `creators`, `analytics`, `ops`), Cockpit `/app` (checklist 5 étapes, sparklines SVG 14j, actions prioritaires), toasts accessibles (`ToastProvider`) & skeletons `reduced-motion`.
  - _Pack C_ : demandes de partenariat marques entrantes (`BrandInquiry`, e-mail chiffré AES-256-GCM, 0 € / 0 RU), 3 angles éditoriaux de scripts, Post-Tags `subId` V2 (batch, filtres/tri, CSV anti-injection, archivage), objectifs mensuels créateur (`CreatorGoal`, jalon `QuestClaim` `+60 XP` pur).
  - _Pack D_ : Audience Drops V2 (`sourceFilter`, e-mail test sans cooldown, programmation `scheduledFor` + annulation + worker), Embeds V2 (`obsidian | champagne | compact` + aperçu `<iframe>`), `⌘K` v2 (Actions Rapides, Packs, codes promo).

## Chantier en cours

- Aucun — mémoire centrale (`.memory/`, `GEMINI.md`, `.agent/rules/00-memory-protocol.md`) déployée et 6 dérives §6j corrigées dans `PROJECT_MEMORY.md`.

## Blocages connus & portes de mise en production (ne jamais masquer)

- **Portes externes non connectées** : clés live Stripe / Stripe Connect, Resend + domaine `EMAIL_FROM`, stockage objet S3 pour pièces jointes/avatars en prod, KYC/KYB réel, revue juridique/TVA, déploiement cible Abacus/cloud + sauvegardes/restauration + pentest tiers.
- **Dérives documentaires historiques (non bloquantes)** : `README.md`, `ARCHITECTURE.md` (racine) et `ROADMAP.md` datent encore de la Pass 02 ; utiliser `.memory/` et `PROJECT_MEMORY.md` comme référence d'état actuel.
- **Écart de version Node** : `package.json` et CI exigent `Node 24` (`>=24 <25`), tandis que la VM Cloud Antigravity actuelle tourne sous `Node 22.23.5` (compatible avec avertissement pnpm).
- **Environnement dev** : `ALLOW_DEV_SEED=true` est refusé en `NODE_ENV=production` (fail-closed) ; utiliser `pnpm dev` pour les tests E2E locaux et l'aperçu démo.

## Prochaine action exacte

- Exécuter le **Protocole Pré-Vol** (`GEMINI.md`) au démarrage de la prochaine session, puis lancer au choix le chantier **Pass 13** (nouvelles fonctionnalités / remise à niveau `README.md` & `ROADMAP.md`) ou l'activation des **portes de lancement production** (Stripe / Resend / S3 / Abacus).
