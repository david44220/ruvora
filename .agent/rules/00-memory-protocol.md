# Protocole d'Orchestration & Mémoire Centrale (`.agent/rules/00-memory-protocol.md`)

Ce protocole impératif s'applique automatiquement à toute session (Antigravity Cloud, Local, ou alternance `HYBRIDE`) en complément de [AGENTS.md](../../AGENTS.md) et [GEMINI.md](../../GEMINI.md).

## 1. Source de vérité mémoire

| Fichier                   | Rôle                                                                                               | Règle d'usage                                            |
| ------------------------- | -------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| `.memory/STATE.md`        | Snapshot vivant, mode workflow, `last_synced_commit`, PR/branches en cours, prochaine action       | Lire en premier ; mettre à jour à chaque fin de tâche    |
| `.memory/ARCHITECTURE.md` | Stack exacte, registre anti-doublon (services, modèles, routes, UI, helpers), commandes CI/locales | Consulter avant toute création de fichier/route/modèle   |
| `.memory/DECISIONS.md`    | ADR & invariants anti-régression (économie, ledger, sécurité, RGPD, i18n, Git)                     | Consulter avant toute modification structurelle          |
| `.memory/SESSION_LOG.md`  | Journal court antéchronologique (15 entrées max)                                                   | Ajouter 1 ligne par tâche terminée, purger au-delà de 15 |
| `AGENTS.md`               | Règles d'ingénierie Ruvora & Règle d'Or Push Automatique                                           | Référence permanente, ne pas contredire                  |
| `PROJECT_MEMORY.md`       | Archive historique détaillée des Passes 01–12                                                      | Référence contextuelle approfondie                       |

## 2. Protocole Pré-Vol (avant toute modification)

1. **Détecter l'environnement** (`cloud` ou `local`) et lire `workflow_mode` dans `.memory/STATE.md` (`HYBRIDE` par défaut).
2. **Synchroniser Git selon `workflow_mode`** :
   - **`HYBRIDE` et `CLOUD_ONLY`** :
     - Exécuter `git fetch origin --prune`, `git status`, `git branch --show-current` et `git branch -r --no-merged`.
     - Vérifier les PR ouvertes (`gh pr list --state open` si `gh` disponible) pour ne jamais dupliquer ou écraser une session Cloud/PR en attente.
     - Si l'arbre est propre et la branche suivie est en retard sans divergence, exécuter `git pull --rebase`.
     - Si divergence ou arbre local sale : **STOPPER immédiatement** et demander l'arbitrage de l'utilisateur.
   - **`LOCAL_ONLY`** :
     - Exécuter `git status` et `git log -n 5 --oneline`.
     - Si `origin` est configuré, vérifier l'écart éventuel avec `origin/<branche>` avant d'agir.
3. **Contrôle Anti-Drift obligatoire** :
   - Lire `last_synced_commit` dans `.memory/STATE.md` et comparer avec `git rev-parse HEAD`.
   - Si `last_synced_commit != HEAD` : exécuter `git log <last_synced_commit>..HEAD --stat` et analyser les changements récents avant d'écrire la moindre ligne de code.
4. **Contrôle Anti-Doublon obligatoire** :
   - Vérifier dans `.memory/ARCHITECTURE.md` et par recherche (`rg`) qu'aucune table Prisma, route API, service `src/server/`, helper `src/lib/` ou composant `src/components/` équivalent n'existe déjà.
   - Réutiliser et étendre l'existant plutôt que dupliquer.
5. **Contrôle Anti-Régression obligatoire** :
   - Vérifier dans `.memory/DECISIONS.md` tous les invariants impactés (notamment : 4 systèmes de valeur séparés, ledger somme nulle immuable, `QuestClaim` pour XP hors activité, `atomic()` `SERIALIZABLE` sans `Promise.all` concurrent sur le même utilisateur, migrations forward-only sans `db push`, parité EN/FR, RGPD Art. 17/20, `0 px` overflow mobile).

## 3. Protocole Post-Vol & Handoff (obligatoire en fin de tâche)

1. **Exécuter les vérifications applicables** définies dans `.memory/ARCHITECTURE.md` :
   - Toujours exécuter les vérifications universelles (`pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm audit --prod --audit-level=high`, `pnpm test`, `pnpm build` sans DB) si du code est modifié (ou au minimum `pnpm format:check` + `pnpm lint` pour des changements strictement documentaires).
   - Exécuter les vérifications DB/E2E (`verify-migrations.mjs`, `pnpm test:integration`, `pnpm worker:once`, `pnpm ops:preflight`, `pnpm test:e2e`) dès qu'un changement touche schéma, API, logique serveur ou UI.
   - Signaler explicitement toute vérification non exécutée ou impossible dans l'environnement courant (ex. Docker ou clés live absentes).
2. **Mettre à jour la mémoire centrale** :
   - Mettre à jour `.memory/STATE.md` (`last_environment`, `active_branch`, `pending_branches_or_prs`, état fonctionnel, blocages, prochaine action exacte, `last_synced_commit`).
   - Mettre à jour `.memory/ARCHITECTURE.md` si un module, modèle, route ou script a été ajouté/modifié.
   - Mettre à jour `.memory/DECISIONS.md` si une décision structurante ou un invariant a été établi.
   - Ajouter une ligne en tête de `.memory/SESSION_LOG.md` et tronquer au-delà de 15 entrées.
3. **Finaliser Git selon `workflow_mode`** _(en respectant prioritairement tout ordre explicite de l'utilisateur demandant de ne pas commiter ou pousser)_ :
   - **`HYBRIDE`** : travailler sur une branche dédiée → commiter code + `.memory/` → pousser sur `origin` → ouvrir PR ciblant **`develop`** → vérifier CI 100 % verte → fusionner dans `develop` avant de basculer entre Cloud et Local.
   - **`CLOUD_ONLY`** : commiter et pousser la branche / PR ciblant **`develop`** avec `.memory/` à jour et inscrire la branche/PR dans `pending_branches_or_prs` de `.memory/STATE.md`.
   - **`LOCAL_ONLY`** : commiter proprement avec `.memory/` à jour et rappeler à l'utilisateur de faire `git push` vers `origin` pour sauvegarde.

## 4. Stop Rules absolues

- **Interdiction absolue** de `git push --force`, `git reset --hard` sur historique partagé, ou modification directe de `main` sans ordre explicite.
- **Interdiction absolue** de présumer `.memory/` à jour sans exécuter `git status`, `git log` et le contrôle `last_synced_commit`.
- **Interdiction absolue** de supprimer, désactiver ou contourner un test existant pour faire passer une vérification.
- **Interdiction absolue** de commiter des secrets, tokens, `.env`, captures de secrets TOTP/recovery codes ou chemins absolus locaux (`C:\`, `/Users/`, `/home/`).
- **Discipline de concision** : garder `.memory/*.md` structuré, tabulaire et dense pour préserver la fenêtre de contexte.
