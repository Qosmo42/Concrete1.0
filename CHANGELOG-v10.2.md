# SVT AI v10.2 — Outils d'administration

Phase 2 de la feuille de route (AUDIT-v10.md). Tout est additif : aucun compte, aucun contenu et aucune route existante n'ont été supprimés ou modifiés dans leur comportement.

## Fonctionnalités ajoutées

### Import de comptes par CSV (Administration › Utilisateurs › « Importer (CSV) »)
- Fichier CSV ou copier-coller depuis Excel, séparateur `;` ou `,`, en-têtes en français ou en anglais (`identifiant`, `nom`, `role`, `email`, `massar`, `classe`, `établissement`).
- **Aperçu ligne par ligne avant création** : à créer / existe déjà / erreur (identifiant invalide, doublon dans le fichier, rôle non autorisé…).
- Les comptes **existants ne sont jamais modifiés**. 500 comptes maximum par import.
- Un mot de passe provisoire fort est généré pour chaque compte. Il est montré **une seule fois**, à télécharger en CSV ou à imprimer ; il n'est jamais stocké en clair.
- Un administrateur ne peut créer que les rôles qu'il a le droit de gérer (règle déjà appliquée au formulaire « Nouveau compte »).
- Modèle CSV téléchargeable.

### Actions groupées sur les comptes
- Cases à cocher dans la liste des utilisateurs : **bloquer**, **débloquer**, **déconnecter partout**.
- Mêmes règles que pour un compte seul : pas soi-même, pas un rôle égal ou supérieur, jamais le dernier super administrateur.

### Modules par rôle (Administration › Configuration › « Modules par rôle »)
- 10 modules réglables séparément pour les élèves et les professeurs : Assistant IA, Messages, Appels, Tableaux SVT, Cours et quiz en direct, Vidéos, SVT Points, Analyse guidée, Raisonnement scientifique, Aide & support.
- **Appliqué côté serveur** : les routes API d'un module coupé répondent 403. Le menu cache l'outil, et une page coupée affiche un message clair au lieu d'une erreur.
- Les administrateurs gardent toujours tous les modules, pour pouvoir les rallumer.

### Historique des leçons
- Chaque modification du texte d'une leçon garde la version précédente (30 dernières versions par leçon).
- Bouton « 🕘 Historique » dans l'éditeur : relire une ancienne version et la **restaurer**.
- Une version restaurée repasse en « non vérifiée » : un professeur doit la relire, comme pour toute modification.

### Publication programmée
- Champ « Publication programmée » dans l'éditeur de leçon.
- À l'heure prévue, la leçon est publiée **si elle a été vérifiée** ; sinon elle reste en attente (badge « ⏰ … · à vérifier »). Rien n'est publié sans contrôle humain.
- Le planificateur s'en charge. Si le planificateur est coupé, la publication se fait à la première visite après l'heure prévue.

### Aide & support
- Côté utilisateurs : nouvelle page **Mon espace › Aide & support**, avec une FAQ (recherche et catégories) et « Mes demandes » (ouvrir une demande, suivre la réponse, clôturer).
- Côté administration : page **Aide & support** avec les demandes par état (en attente / répondues / clôturées), la réponse dans le fil, et un **éditeur de FAQ** (ajouter, réordonner, supprimer).
- Notifications : les administrateurs sont prévenus d'une nouvelle demande, l'utilisateur est prévenu d'une réponse (nouveau type de notification « Aide & support », réglable).
- Limites : 5 demandes ouvertes maximum par personne, plus des limites de fréquence.

## Fonctionnalités déjà existantes (non refaites)
- L'historique de configuration est déjà assuré par le **Journal d'audit**. Il enregistre aussi désormais les changements de modules, les imports de comptes, les actions groupées, les restaurations de leçons, les réponses au support et les modifications de la FAQ.
- La création de comptes un par un et les invitations par e-mail existaient déjà.

## Fichiers modifiés
- **Backend :**
  - Nouveaux : `backend/api/admin_plus.py`, `backend/api/support.py`, `backend/services/modules.py`.
  - Modifiés : `backend/models.py`, `backend/migrations.py`, `backend/permissions.py` (nouvelle permission `support.manage`, admin), `backend/api/admin.py` (historique et programmation dans l'édition de leçon), `backend/api/public.py`, `backend/api/auth.py` (`modules_off` dans `/api/auth/me`), `backend/services/scheduler.py`, `backend/services/notify.py`, `backend/__init__.py`.
- **Frontend :**
  - Nouveaux : `pages/Aide.jsx`, `components/SupportThread.jsx`, `pages/admin/Modules.jsx`, `pages/admin/Support.jsx`, `pages/admin/UserImport.jsx`.
  - Modifiés : `pages/admin/Users.jsx`, `pages/admin/Curriculum.jsx`, `pages/admin/AdminLayout.jsx`, `pages/admin/ControlCenter.jsx`, `pages/admin/admin.css`, `pages/pages.css`, `components/AppLayout.jsx`, `components/workspace.jsx`, `lib/workspaces.js`, `lib/auth.jsx`, `lib/notifications.js`, `App.jsx`.
- **Tests :** `tests/test_v102_admin.py` (6 tests).

## Migration 22 (additive)
- Nouvelle colonne `lesson.publish_at`.
- Nouvelles tables `lesson_revision`, `support_ticket` et `support_message`.
- Une sauvegarde vérifiée est créée automatiquement avant la migration (`…-before-v22-….db`).

## Tests
- `pytest` : **256 réussis** (dont 6 nouveaux).
- Audit de sécurité : 342 routes, 306 protégées, 36 publiques justifiées, **0 à vérifier**.
- oxlint : 0 erreur. Build Vite : OK.
- Parcours navigateur, sans aucune erreur :
  - Balayage de 39 pages, sur PC et sur téléphone.
  - Scénario complet : import de 3 comptes, module « Appels » coupé pour les élèves (la route API répond 403), demande d'aide puis réponse, historique et restauration d'une leçon.
  - Aucun débordement horizontal sur téléphone.

## Limites connues
- Les mots de passe provisoires ne sont pas envoyés par e-mail : l'administrateur les transmet lui-même (fichier téléchargé ou impression).
- Le module « SVT Points » coupé cache les classements et récompenses, mais les points restent comptés en arrière-plan, pour ne rien perdre si on le rallume.
- La publication programmée concerne les leçons. Les documents et exercices se publient toujours manuellement.

## Déploiement
1. Arrêter le serveur.
2. Remplacer le code, en gardant `.env`, `uploads/`, la base et `database/backups/`.
3. `pip install -r requirements.txt` (aucune nouvelle dépendance).
4. Démarrer : la migration 22 s'applique seule, après une sauvegarde automatique.
5. Le `dist` du frontend est inclus dans l'archive. Si vous reconstruisez le frontend : `cd frontend && npm ci && npm run build`.

## Retour arrière
1. Arrêter le serveur et remettre le code v10.1.
2. Aucune autre action n'est nécessaire : v10.1 ignore les nouvelles tables et la nouvelle colonne.
3. Pour revenir exactement à l'état d'avant, restaurer le fichier `…-before-v22-….db` créé automatiquement dans `database/backups/` (ou dans le dossier `BACKUP_DIR`).
