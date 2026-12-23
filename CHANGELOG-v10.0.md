# SVT AI v10.0 — Exercices, raisonnement scientifique, bilan personnel

Date : 10 décembre 2026 · Base : v9.3 · Même technique. **Aucune migration de base** : tout s'appuie sur les tables
existantes (`exercise`, `study_event`, `sci_item`, `points_ledger`…). Aucune fonction existante supprimée.
Avant de coder : audit complet → `AUDIT-v10.md` (ce qui existe, ce qui est incomplet, cassé ou manquant, risques, feuille de route).

| Vérification | Résultat |
|---|---|
| Tests backend (`pytest`) | **247 / 247** (242 + 5 nouveaux) |
| Inventaire des routes | **319 routes API** : 283 protégées, 36 publiques justifiées, **0 à vérifier** |
| Navigateur (Chrome réel) | 33 pages × PC et téléphone : **0 erreur JavaScript, 0 débordement** |
| `oxlint` / `npm run build` | 0 erreur / OK |

## 1. Exercices (S'entraîner → Exercices)
- **+51 exercices** avec correction détaillée, **3 de plus pour chacun des 17 chapitres** (85 au total) : type BAC,
  graphiques, analyse de documents, schémas, applications (ex. test du χ², arbres généalogiques, Meselson-Stahl,
  plan de Benioff, schistes bleus et éclogites, réponse immunitaire, rendement énergétique…).
- Comme le reste de la bibliothèque, ils sont marqués **« rédigé par IA, non vérifié »** jusqu'à vérification par un
  professeur (ce ne sont ni des sujets ni des corrigés officiels).
- Chargement automatique au démarrage (lot 4 de la bibliothèque, **insertion seule** : un exercice supprimé par un
  professeur ne revient pas ; rien d'existant n'est modifié).
- Page améliorée : **recherche**, filtre **niveau**, filtre **faits / à faire**, barre de progression,
  **exercice au hasard** (parmi ceux pas encore faits), **chrono** réglé sur la durée conseillée, **exercice suivant**.

## 2. Raisonnement scientifique (S'entraîner → Raisonnement) — nouveau
9 compétences notées au BAC, 35 exercices courts, **corrigés pas à pas** :
observation ou interprétation · identifier les variables (facteur testé, grandeur mesurée, conditions fixées, témoin) ·
formuler une hypothèse · lire graphiques et tableaux (graphique dessiné, calcul) · conclure sans dépasser les données ·
repérer l'erreur scientifique · construire un paragraphe (remettre dans l'ordre) · verbes de consigne (décrire,
expliquer, déduire, comparer, justifier) · unités et échelles.
- La correction reste **sur le serveur** et n'est envoyée qu'après la réponse : on ne peut pas tricher en lisant la page.
- Explication pour **chaque** proposition, chaque phrase ou chaque étape de calcul ; bouton « Expliquer autrement (IA) ».
- Progression par compétence, +3 SVT Points par exercice réussi (une fois, plafond quotidien).

## 3. Mon bilan (Mon espace → Mon bilan) — nouveau
- **Rapport de la semaine** comparé à la semaine précédente : jours actifs, leçons, QCM et moyenne, exercices,
  raisonnements réussis, flashcards, points ; navigation semaine par semaine.
- **Conseils** calculés à partir des chiffres (régularité, moyenne, exercices…).
- **Points à travailler** : chapitres sous 60 % aux QCM ou jugés fragiles, avec liens directs Fiche / QCM / Exercices.
- **Auto-évaluation** par chapitre (pas compris · fragile · compris · je sais l'expliquer), et alerte quand
  l'impression ne correspond pas aux résultats.
- **Portfolio** : impression / PDF propre du bilan, et **téléchargement de toutes mes données d'apprentissage** (JSON,
  sans mot de passe ni jeton ; l'export est noté dans le journal d'audit).

## 4. Mes listes (Mon espace → Mes listes) — nouveau
- **Mon vocabulaire** : bouton « ☆ Mon vocabulaire » sur chaque terme du dictionnaire ; liste FR/AR avec définition,
  et **auto-test** (cartes à retourner, ordre mélangé).
- **Questions au professeur** : noter ce qu'on n'a pas compris, par chapitre, puis **l'envoyer à son professeur** en un
  clic (message privé dans la messagerie existante, lien vers la conversation), et marquer « résolue ».

## 5. Corrections
- Test de notifications instable selon l'heure (rappel quotidien) : corrigé.

## 6. Fichiers
- Nouveaux : `backend/seed/exercises_a.py`, `exercises_b.py`, `reasoning.py`, `backend/api/reasoning.py`, `backend/api/me.py`,
  `frontend/src/pages/Raisonnement.jsx`, `Bilan.jsx`, `MesListes.jsx`, `tests/test_v10_reasoning.py`, `tests/test_v10_me.py`, `AUDIT-v10.md`.
- Modifiés : `backend/seed/__init__.py` (lot 4), `backend/api/learn.py` (exercices faits), `backend/models.py` (3 types de
  travaux personnels, sans changement de table), `backend/services/points.py`, `backend/__init__.py`, `App.jsx`,
  `lib/workspaces.js`, `pages/Exercises.jsx`, `pages/Dictionary.jsx`, `pages/pages.css`, `tests/test_lesson_media.py`,
  `tests/test_notifications.py`.

## 7. Déploiement et retour arrière
1. Sauvegarde : Admin → Sauvegardes → « Sauvegarder maintenant ».
2. Remplacer le code, `pip install -r requirements.txt`, `cd frontend && npm ci && npm run build`, redémarrer.
   Au démarrage, les 51 exercices sont ajoutés (une seule fois).
3. Retour arrière : remettre le code v9.3. Les tables sont identiques ; les exercices ajoutés restent (on peut les
   supprimer depuis Admin → QCM & exercices) et les nouveaux types de travaux personnels sont simplement ignorés.

## 8. Limites connues et suite
- Le contenu ajouté (exercices, raisonnement) est rédigé par IA : à faire vérifier par un professeur.
- Prochaines étapes (voir `AUDIT-v10.md`) : v10.1 espace professeur (validation des inscriptions, import CSV, groupes,
  barèmes, boîte de correction), v10.2 administration (actions en lot, modules par rôle, tickets et FAQ, versions des leçons).
