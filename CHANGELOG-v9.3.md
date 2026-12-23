# SVT AI v9.3 — Sauvegardes, système & maintenance, thèmes de l’administration

Date : 10 décembre 2026 · Base : v9.2 · Même technique (Flask + SQLite + React/Vite). Aucune fonction supprimée, **aucune migration de base** (les réglages utilisent la table `setting` existante).

| Vérification | Résultat |
|---|---|
| Tests backend (`pytest`) | **241 / 241** (234 de la v9.2 + 7 nouveaux) |
| Inventaire des routes (`flask --app app security-audit`) | **314 routes API** : 278 protégées, 36 publiques justifiées, **0 à vérifier** |
| Navigateur (Chrome réel) | 27 pages × PC et téléphone : **0 erreur JavaScript, 0 débordement horizontal** |
| `oxlint` / `npm run build` | 0 erreur / OK |

## 1. Sauvegardes (Admin → Sécurité → Sauvegardes, super administrateur)
- **Sauvegarder maintenant** : une archive `.zip` contenant la base SQLite (copie cohérente, même site en marche) **et** les fichiers envoyés (PDF, vidéos, photos, fichiers des messages), avec un manifeste (version, schéma, nombre de lignes, empreinte SHA-256 de chaque fichier). Note facultative (« avant la rentrée »).
- **Télécharger** une sauvegarde sur votre ordinateur, **importer** une sauvegarde (.zip) venant de ce serveur ou d’un autre.
- **Vérifier** : structure du zip, protection contre les chemins piégés, empreintes, `integrity_check` SQLite, schéma compatible.
- **Restaurer** en 2 étapes : vérification, puis confirmation (taper `RESTAURER` + votre mot de passe). **Une sauvegarde de l’état actuel est faite automatiquement juste avant**, donc une restauration peut toujours être annulée. Après restauration : mise à niveau automatique de la base si la sauvegarde est plus ancienne.
- **Sauvegardes automatiques** : toutes les 6 h / 12 h / jour / 3 jours / semaine, garder les N dernières (les plus anciennes sont supprimées), avec ou sans fichiers. Elles tournent dans le planificateur existant.
- Supprimer une sauvegarde demande le mot de passe. Tout est noté dans le journal d’audit.
- `.env` : `BACKUP_DIR` (dossier, par défaut `database/backups`) et `BACKUP_MAX_UPLOAD_MB` (taille max d’un import, 2048 Mo).

## 2. Système & maintenance (Admin → Configuration, administrateur)
- **Santé** : version, schéma de la base, taille de la base et des fichiers, jauge du disque, clé secrète, dernière sauvegarde, nombre de réglages modifiés depuis l’admin, fuseau horaire.
- **Services** : IA OpenRouter, Gemini, e-mail, images IA, OCR, notifications push, rappels — actif / à configurer / optionnel.
- **Contenu de la base** : nombre de comptes, leçons, questions, documents, messages, notifications…
- **Mode maintenance** : un interrupteur + un message. Les élèves voient un écran « Maintenance en cours » (FR/AR) ; professeurs et admins continuent à travailler. Le serveur bloque aussi l’API pour les élèves (réponse 503), pas seulement l’affichage.
- **Nettoyage** en un clic : vieilles notifications (> 60 j), historique IA (> 90 j), événements de sécurité (> 90 j), pièces jointes expirées, optimisation de la base (VACUUM).

## 3. Thèmes et confort de l’administration
- Bouton **Thème** en bas du menu : **6 couleurs d’accent** (cyan, indigo, émeraude, ambre, rose, violet), **densité** confortable/compacte, **animations** on/off, **menu réduit** (icônes seules). Gardé dans ce navigateur, sans effet sur le site élève. Fonctionne en thème clair et sombre.
- **Raccourcis clavier** (touche `?`) : `Ctrl K` recherche, `G` puis `D` / `I` / `U` / `C` / `S` pour aller aux Documents, Import, Utilisateurs, Centre de contrôle, Sauvegardes ; `[` pour réduire le menu.
- **Animations** : apparition douce des pages et des cartes, chiffres qui défilent, cartes qui se soulèvent au survol, lignes qui arrivent en cascade. Désactivées automatiquement si le système demande « réduire les animations ».
- Centre de contrôle : raccourcis vers Sauvegardes et Système. Correction : le badge « nouveau » n’est plus coupé dans le menu.

## 4. Fichiers
- Nouveaux : `backend/services/backups.py`, `backend/api/admin_system.py`, `frontend/src/pages/admin/Backups.jsx`, `System.jsx`, `ui.jsx`, `tests/test_v93_system.py`.
- Modifiés : `backend/__init__.py`, `config.py`, `permissions.py` (`system.manage` → admin, `system.backup` → super admin), `api/workspace.py` (état de maintenance dans `/api/site`), `services/scheduler.py`, `.env.example`, `AdminLayout.jsx`, `admin.css`, `ControlCenter.jsx`, `App.jsx`, `AppLayout.jsx`, `layout.css`, `lib/site.jsx`, `lib/api.js`.

## 5. Déploiement et retour arrière
1. Faire une sauvegarde (de la v9.2 : copie de `instance/*.db` et `uploads/`).
2. Remplacer le code, `pip install -r requirements.txt`, `cd frontend && npm ci && npm run build`, redémarrer.
3. Retour arrière : remettre le code v9.2. Aucune table n’a changé, la base reste compatible.

## 6. Limites connues
- Sauvegarde/restauration disponibles avec **SQLite** seulement (la page l’indique si une autre base est utilisée).
- Une restauration remplace les comptes et sessions : vous devrez peut-être vous reconnecter.
- Avec plusieurs processus serveur, redémarrez-les après une restauration.
