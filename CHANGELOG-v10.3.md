# SVT AI v10.3 — Fonctions avancées

Phase 6 de la feuille de route (AUDIT-v10.md). Tout est additif.

## Fonctionnalités ajoutées

### Analyses pédagogiques (Administration › Vue d'ensemble › « Analyses pédagogiques »)
Le Centre de contrôle existant montre déjà l'activité générale. Cette page ajoute l'angle **pédagogique** :
- Période réglable : 7 jours, 30 jours, 3 mois ou 12 mois.
- **Réussite par chapitre** : nombre d'élèves, nombre de réponses et taux de réussite. Chaque chapitre reçoit un niveau (« acquis », « fragile » ou « à retravailler ») écrit en toutes lettres, pas seulement en couleur. On voit aussi le contenu publié du chapitre : leçons (dont vérifiées), QCM et exercices.
- **Questions les plus ratées** : moins de 60 % de réussite, avec au moins 5 réponses d'élèves pour éviter les faux signaux. Cela aide à repérer une notion à revoir en classe, ou une question mal formulée.
- **Contenus à compléter** : chapitres publiés sans leçon, avec moins de 5 QCM, ou sans exercice.
- **Engagement des élèves** : actifs cette semaine, actifs ce mois-ci, inactifs depuis plus de 30 jours, jamais actifs.
- **Activités d'étude** par type.
- Uniquement des chiffres agrégés, aucun nom d'élève. Réservé aux administrateurs (permission `users.view`).

### Attestations de progression (Mon espace › « Mes attestations »)
- Une attestation par chapitre, quand l'élève a répondu à au moins **10 questions** du chapitre avec **70 % de réussite** (c'est sa dernière réponse à chaque question qui compte).
- La condition est **vérifiée par le serveur** : impossible d'obtenir une attestation sans l'avoir méritée.
- L'attestation est imprimable (ou enregistrable en PDF). Elle porte un **code de vérification** et un **QR code**.
- **Page publique de vérification** `/attestation/<code>` : elle affiche le nom, le chapitre, le score et la date, et indique si l'attestation est authentique ou annulée. Le code est aléatoire (10 caractères), et la page est limitée en nombre de requêtes.
- Un administrateur peut annuler une attestation (`POST /api/admin/certificates/<code>/revoke`, action enregistrée dans le journal d'audit).
- Le texte précise clairement que **ce n'est ni un diplôme ni un document officiel du ministère**.

### QR code de la classe
- Dans l'onglet Membres d'une classe, un bouton « ▦ QR code » affiche un QR code téléchargeable.
- L'élève le scanne avec son téléphone : la page « Mes classes » s'ouvre avec le code déjà rempli.
- Cela utilise la bibliothèque `qrcode`, déjà présente pour la double authentification : **aucune nouvelle dépendance**.

## Non réalisé (votre accord est nécessaire)
- **Rôles supplémentaires** (parent, inspecteur…) : cela modifie le modèle de sécurité et les permissions. À valider avec vous avant tout développement.
- **Projets et portfolio de classe** : ces fonctions recouvrent en partie les devoirs, les tableaux et le portfolio individuel (Mon bilan). Il faut d'abord préciser le besoin, pour ne pas créer de doublon.

## Fichiers modifiés
- **Backend**
  - Nouveau : `backend/api/insights.py`.
  - Modifiés : `backend/models.py` (modèle `Certificate`), `backend/migrations.py`, `backend/__init__.py`, `backend/services/security_audit.py` (route publique de vérification justifiée).
- **Frontend**
  - Nouveaux : `pages/admin/Analytics.jsx`, `pages/Attestations.jsx`.
  - Modifiés : `pages/auth/AuthPages.jsx` (page publique de vérification), `pages/Classes.jsx` (QR code et code prérempli), `pages/classes.css`, `pages/pages.css`, `pages/admin/admin.css`, `pages/admin/AdminLayout.jsx`, `lib/workspaces.js`, `App.jsx`.
- **Tests** : `tests/test_v103_insights.py` (2 tests).

## Migration 23 (additive)
- Nouvelle table `certificate`.
- Sauvegarde vérifiée automatique avant la migration (`…-before-v23-….db`).

## Tests
- `pytest` : **258 réussis**.
- Audit de sécurité : 347 routes, 310 protégées, 37 publiques justifiées, **0 à vérifier**.
- oxlint : 0 erreur. Build : OK.
- Navigateur :
  - Balayage de 41 pages sur PC et téléphone : aucune erreur.
  - Scénario complet : obtention d'une attestation, vérification publique sur téléphone, page d'analyses, QR code de classe et code prérempli. Aucune erreur, aucun débordement sur téléphone.

## Limites connues
- Les seuils d'attestation (10 questions, 70 %) sont fixés dans le code (`CERT_THRESHOLD` et `CERT_MIN_ANSWERS` dans `insights.py`).
- L'annulation d'une attestation se fait pour l'instant par l'API, sans bouton dans l'administration.
- Les analyses se basent sur les QCM et les activités enregistrées. Les devoirs et les exercices corrigés à la main n'entrent pas dans le taux de réussite.

## Déploiement
Même procédure que v10.2 :
1. Arrêter le serveur.
2. Remplacer le code, en gardant `.env`, `uploads/`, la base et les sauvegardes.
3. Redémarrer : la migration 23 s'applique seule, après une sauvegarde automatique.

## Retour arrière
1. Remettre le code v10.2. La table `certificate` est simplement ignorée.
2. Pour revenir exactement à l'état d'avant : restaurer `…-before-v23-….db`.
