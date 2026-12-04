# Ruvora — Gouvernance & Mémoire Centrale (`GEMINI.md`)

Ce dépôt GitHub (`david44220/ruvora`) est la **source de vérité unique** pour toutes les sessions (`local`, `cloud` ou alternance `HYBRIDE`). Ce fichier complète [AGENTS.md](AGENTS.md) sans le dupliquer ni le contredire ; en cas d'évolution économique ou visuelle, consulter aussi [ECONOMY.md](ECONOMY.md), [RU_ENGINE.md](RU_ENGINE.md), [LEDGER.md](LEDGER.md) et [VISUAL_ASSET_MANIFEST.md](VISUAL_ASSET_MANIFEST.md).

Le protocole complet est également chargé via [.agent/rules/00-memory-protocol.md](.agent/rules/00-memory-protocol.md).

## 1. Protocole Pré-Vol (obligatoire au démarrage ET avant toute modification)

1. **Lire le mode actif** dans [.memory/STATE.md](.memory/STATE.md) (`workflow_mode` : `HYBRIDE`, `CLOUD_ONLY` ou `LOCAL_ONLY`).
2. **Synchroniser Git selon le mode** :
   - **`HYBRIDE` / `CLOUD_ONLY`** : exécuter `git fetch origin --prune`, vérifier `git status` et `git branch -r --no-merged` (ne jamais ignorer une PR ou branche Cloud en attente), puis synchroniser la branche active (`git pull --rebase` uniquement si l'arbre de travail est propre). **STOPPER et demander arbitrage** en cas de divergence ou d'arbre local sale.
   - **`LOCAL_ONLY`** : vérifier `git status` et `git log` ; si `origin` existe, vérifier l'écart avec `origin/<branche>` avant d'agir.
3. **Charger la mémoire centrale** : lire [.memory/STATE.md](.memory/STATE.md), [.memory/ARCHITECTURE.md](.memory/ARCHITECTURE.md) et [.memory/DECISIONS.md](.memory/DECISIONS.md) _(utiliser `PROJECT_MEMORY.md` comme archive détaillée si un contexte historique Pass 01–12 est nécessaire)_.
4. **Contrôle Anti-Drift** : comparer `last_synced_commit` dans `.memory/STATE.md` avec `git rev-parse HEAD`. En cas d'écart, inspecter `git log <last_synced_commit>..HEAD --stat` avant d'écrire une seule ligne de code afin d'intégrer les améliorations récentes et éviter toute régression.
5. **Contrôle Anti-Doublon** : avant de créer un fichier, modèle Prisma, route API, service, composant ou helper, vérifier dans `.memory/ARCHITECTURE.md` et le codebase qu'aucun équivalent n'existe déjà.
6. **Contrôle Anti-Régression** : vérifier dans `.memory/DECISIONS.md` et `AGENTS.md` que le changement respecte tous les invariants (4 systèmes séparés, ledger somme nulle immuable, sécurité fail-closed, migrations forward-only, parité EN/FR, RGPD Art. 17/20, visuels canoniques).

## 2. Protocole Post-Vol / Handoff (obligatoire en fin de tâche)

1. **Vérifications adaptées à l'environnement** : exécuter les contrôles définis dans `.memory/ARCHITECTURE.md` (universels + DB/E2E si disponibles) et signaler explicitement toute vérification locale non exécutable côté Cloud.
2. **Mise à jour mémoire** : actualiser `.memory/STATE.md` (environnement, branche, prochaines étapes, PR/branches en attente, `last_synced_commit`), `.memory/SESSION_LOG.md` (max 15 entrées actives), et `.memory/ARCHITECTURE.md` / `.memory/DECISIONS.md` si un contrat ou invariant évolue.
3. **Finalisation Git adaptée au mode** _(sauf ordre explicite de l'utilisateur interdisant le commit ou le push, qui prévaut toujours)_ :
   - **`HYBRIDE`** : branche dédiée (`feature/...`, `fix/...`, `chore/...`) → commit propre incluant `.memory/` → `git push` + PR ciblant **`develop`** + CI verte + fusion confirmée avant toute bascule vers l'autre environnement (conforme à la Règle d'Or dans `AGENTS.md`).
   - **`CLOUD_ONLY`** : commit + push / PR vers **`develop`** avec `.memory/` à jour et branche notée dans `STATE.md`.
   - **`LOCAL_ONLY`** : commit propre avec `.memory/` à jour et rappel de `git push` de sauvegarde si `origin` existe.

## 3. Stop Rules (conditions de rejet strictes)

- **Jamais** de `git push --force`, ni de réécriture d'historique distant, ni de push direct sur `main` sans ordre explicite.
- **Jamais** présumer la mémoire à jour sans avoir vérifié `git status`, `git log` et `last_synced_commit`.
- **Jamais** supprimer, affaiblir ou contourner un test existant, un contrôle `SERIALIZABLE` ou une garde `fail-closed` pour faire passer une tâche.
- **Jamais** placer de secrets, clés API, contenu `.env` ou chemins absolus locaux (`C:\`, `/Users/`, `/home/`) dans les fichiers suivis par Git.
- Maintenir `.memory/*.md` concis, factuel et structuré (pas de prose superflue).
