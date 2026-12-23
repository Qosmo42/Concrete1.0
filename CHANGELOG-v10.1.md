# SVT AI v10.1 — Espace professeur

Phase 3 de la feuille de route (AUDIT-v10.md). Tout est additif : aucune donnée, aucun compte et aucune route existante n'ont été supprimés.

## Fonctionnalités ajoutées

### Classes
- **Validation des inscriptions** : case « Valider chaque inscription moi-même ». Un élève qui saisit le code passe en « demande en attente » ; le professeur accepte ou refuse dans l'onglet Membres. Le compteur de demandes apparaît sur l'onglet.
- **Ajout en masse** : coller une liste d'identifiants ou d'e-mails (une colonne Excel/CSV). Seuls les comptes élèves **existants** sont ajoutés ; un rapport indique ajoutés / déjà membres / inconnus / non élèves / classe pleine. Aucun compte n'est créé automatiquement.
- **Groupes** : chaque membre peut recevoir un groupe (Groupe A, B…), avec suggestions.
- **Export CSV de la liste** (séparateur `;`, compatible Excel, protégé contre l'injection de formules).

### Devoirs et correction
- **Barème par critères** : jusqu'à 12 critères, avec un modèle « type BAC » (6/6/5/3). La note /20 est calculée automatiquement.
- **Renvoyer pour correction** : la copie revient à l'élève avec le commentaire ; l'élève la modifie et la rend de nouveau (sauf QCM).
- **Banque de commentaires** : le professeur garde ses commentaires fréquents et les insère en un clic.
- **Boîte de correction** (`/app/corrections`) : toutes les copies à corriger de toutes les classes, filtres par état et par classe, copie précédente / suivante.
- **Dupliquer un devoir** vers une autre classe (la copie est créée fermée).
- **Relancer** les élèves qui n'ont pas rendu (tous ou une sélection), avec limite anti-spam.
- **Impression** du suivi d'un devoir.
- Journal d'audit pour chaque changement de note, chaque export et chaque ajout en masse.

## Fonctionnalités déjà existantes (non refaites)
- Co-enseignement : un professeur qui rejoint avec le code devient déjà co-enseignant.
- Annonces, cours, appels, quiz en direct, présences, questions ratées, progression de classe.

## Fichiers modifiés
- Backend : `backend/models.py`, `backend/migrations.py`, `backend/api/classes.py`, `backend/__init__.py`
- Nouveau : `backend/api/teaching.py`
- Frontend : `pages/Classes.jsx`, `pages/Assignment.jsx`, `pages/TeacherDashboard.jsx`, `pages/classes.css`, `App.jsx`, `lib/workspaces.js`
- Nouveaux : `components/GradingPanel.jsx`, `pages/Corrections.jsx`
- Tests : `tests/test_v101_teacher.py`

## Migration 21 (additive)
- `classroom.join_approval`, `class_member.group_name`, `assignment.rubric_json`, `assignment_submission.rubric_json`, `assignment_submission.graded_at`
- Nouvelle table `class_join_request`
- Une sauvegarde vérifiée est créée automatiquement avant la migration.

## Tests
- `pytest` : **250 réussis** (dont 3 nouveaux pour l'espace professeur).
- Audit de sécurité : 327 routes, 291 protégées, 36 publiques justifiées, **0 à vérifier**.
- oxlint : 0 erreur. Build Vite : OK.
- Parcours navigateur (PC + téléphone, 34 pages) : aucune erreur, aucun débordement.

## Limites connues
- L'ajout en masse ne crée pas de comptes : utiliser l'import d'utilisateurs de l'administration (prévu en v10.2).
- Le barème ne s'applique pas aux QCM (notés automatiquement).
- Les relances passent par les notifications de l'application, pas par e-mail.

## Déploiement
1. Arrêter le serveur.
2. Remplacer le code (garder `.env`, `uploads/`, la base et `database/backups/`).
3. `pip install -r requirements.txt` (aucune nouvelle dépendance).
4. Démarrer : la migration 21 s'applique seule, après sauvegarde automatique.
5. `cd frontend && npm ci && npm run build` si vous reconstruisez le front (le `dist` est inclus).

## Retour arrière
1. Arrêter le serveur et remettre le code v10.0.
2. Les nouvelles colonnes sont ignorées par v10.0 : aucune action nécessaire.
3. Pour revenir exactement à l'état d'avant, restaurer le fichier `…-before-v21-….db` créé automatiquement dans `database/backups/` (ou le dossier `BACKUP_DIR`).
