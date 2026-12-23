# SVT AI : audit complet avant la v10 (Phase 1, audit et sécurité)

Date : 10 décembre 2026 · Base auditée : v9.3 (Flask 3.1 + SQLAlchemy + SQLite, React 19 + Vite 8).
Méthode : lecture des 63 modèles de données, des **314 routes API** (inventaire automatique), des 85 composants de pages React, des
permissions, des tests (**242 tests passent**) et contrôle dans Chrome (27 pages, PC et téléphone).

Légende : ✅ existe (ne pas refaire) · 🟡 existe mais incomplet (à améliorer) · ❌ manquant (à créer) · 🔴 cassé (à réparer)

---

## 1. Architecture actuelle
- **Backend** : Flask, 26 blueprints (`backend/api/*`), services métier (`backend/services/*`), modèles dans
  `backend/models.py`, migrations additives versionnées (`backend/migrations.py`, schéma v20), planificateur
  intégré (rappels, notifications programmées, sauvegardes auto).
- **Base** : SQLite (WAL), recherche plein texte FTS5, fichiers dans `uploads/`.
- **Temps réel** : SSE (messages, appels WebRTC, tableaux blancs, classe en direct, quiz en direct).
- **IA** : chaîne OpenRouter (modèles gratuits), puis Gemini, puis un fournisseur compatible OpenAI. Clés gérées
  depuis l'admin, chiffrées.
- **Frontend** : React avec routes chargées à la demande, PWA (hors ligne), FR / AR (RTL), thèmes clair et sombre.
- **Rôles** : `student` < `professor` < `admin` < `super_admin`, avec 17 permissions vérifiées **côté serveur**.

## 2. Inventaire des fonctions existantes
| Domaine | Ce qui existe déjà |
|---|---|
| Apprendre | Programme officiel (6 unités, 17 chapitres, 30 leçons), cours FR/AR/darija, fiches de chapitre, dictionnaire FR/AR, vidéos par leçon, documents PDF, carte des ressources, animations, schémas, simulations, labo 3D, manipulations |
| S'entraîner | QCM (~200 questions), flashcards (répétition espacée), révisions ciblées, **exercices (85, dont 51 ajoutés en v10)**, analyse de documents, analyse guidée, contrôles générés par IA, archive BAC |
| Atelier scientifique | 16 outils : dessin, traceur de graphiques, tableaux, numériseur de courbes, annotation, coupes géologiques, calcul génétique, comparaison, unités et échelles, molécules 3D, séismes en direct, roches et minéraux, tectonique, échelle des temps, carnet de laboratoire, créateur d'images |
| Mon espace | Tableau de bord, objectifs, planning d'étude (généré), carnet de notes, mes fichiers (avec questions à l'IA), favoris de documents, progression et séries (streaks), SVT Points (badges, récompenses, classement), profil personnalisable, récents |
| Assistant IA | Chat avec sources, pièces jointes et photos (OCR), voix, cartes mentales, mode correction |
| Communauté | Messagerie type WhatsApp (groupes, réactions, transferts, recherche), appels audio et vidéo, tableaux blancs collaboratifs, notifications et push |
| Classes | Classes avec code d'invitation, fil de classe (annonces, ressources, épinglage), devoirs (QCM, examen, exercice, tâche) avec limite de temps, date limite et retards, rendus et notes avec commentaire, absences, progression de classe, rapport, quiz en direct, classe en direct (main levée, modération, présence CSV) |
| Professeur | Tableau de bord enseignant, publication de contenu (documents, leçons, QCM, exercices), import JSON et générateur IA |
| Admin | Centre de contrôle, documents, programme, import et export JSON, bibliothèque, archive BAC, dictionnaire, vidéos, utilisateurs (création, rôles, invitation, blocage, lien de réinitialisation, déconnexion partout), points, annonces (programmées), sécurité (alertes, verrouillages), journal d'audit, intégrations et API, IA et consommation, apparence, **sauvegardes, système et maintenance (v9.3)** |
| Sécurité | Hachage des mots de passe, CSRF par en-tête et origine, limitation de débit, double authentification TOTP (optionnelle), sessions révocables, journal d'audit, événements de sécurité, fichiers servis après contrôle d'accès, en-têtes de sécurité, secrets chiffrés |

## 3. Déjà fait : ne pas dupliquer (réponses aux points de la demande)
Chat IA, voix, OCR, cartes mentales, mode révision, 3D, dictionnaire, hors ligne et planning sont **tous présents**.
Également déjà présents : notes personnelles, bibliothèque personnelle de documents, leçons récentes, historique,
objectifs, séries, galerie de badges, statistiques, rappels, préférences de notifications, planning, fil de classe,
documents de classe, codes d'invitation, archivage de classe (champ `archived`), devoirs avec date limite et retards,
notes et commentaires, quiz en direct, tableau blanc, mode classe en direct, annonces ciblées et programmées,
journal d'audit, historique de connexion, blocage et déblocage, sessions, MFA, limitation de débit, sauvegardes,
mode maintenance, santé du système, version de l'application, statut des migrations.

## 4. Existe mais incomplet : à améliorer
| Fonction | Manque |
|---|---|
| Exercices | ✅ fait en v10 : +51 exercices, recherche, niveau, statut fait / à faire, exercice au hasard, chrono |
| Rôles | Seulement 4 rôles. Coordinateur pédagogique, admin de contenu, professeur assistant et support absents. |
| Classes | Pas de validation des inscriptions, pas d'import CSV d'élèves, pas de groupes, pas de professeur assistant (le rôle `teacher` existe dans `ClassMember`, mais rien dans l'interface) |
| Devoirs | Pas de barème (rubric), pas de nombre de tentatives, pas de duplication ni de modèle, pas de « rendre pour correction » |
| Correction | Notes et commentaire présents, mais pas de boîte de correction unifiée, de commentaires réutilisables, de correction en lot, ni d'historique des notes |
| Leçons | Pas d'historique des versions, de publication programmée ni d'objectifs et prérequis structurés |
| Utilisateurs | Pas d'import CSV, pas d'actions en lot, pas d'export, pas de détection des doublons, pas de validation des inscriptions |
| Analyses | Progression de classe et rapport présents ; pas de « questions les plus ratées », ni d'évolution dans le temps, ni d'export CSV par devoir |
| Notifications | Pas de tickets de support, ni de FAQ ou de centre d'aide |

## 5. Cassé : réparé pendant l'audit
- 🔴→✅ Test `test_notifications` instable selon l'heure (le rappel quotidien de révision s'ajoutait) : corrigé.
- Aucun autre défaut bloquant trouvé : 242 tests OK, 0 erreur JavaScript, 0 débordement sur téléphone.

## 6. Manquant : à créer (priorisé)
**Haute valeur, peu risqué :**
1. Entraîneur de raisonnement scientifique : hypothèse, variables, observation ou interprétation, conclusion,
   graphiques et tableaux, erreurs à repérer, avec retour pas à pas.
2. Liste « questions au professeur », signets privés de leçons, collection personnelle de vocabulaire, journal
   d'étude, gestionnaire de tâches, portfolio téléchargeable, rapport hebdomadaire.
3. Gestion des classes : validation des inscriptions, import CSV, groupes, professeurs assistants, rappels individuels.
4. Devoirs : barèmes, tentatives, duplication, version imprimable ; boîte de correction unifiée avec commentaires réutilisables.
5. Admin : import CSV et actions en lot sur les utilisateurs, validation des inscriptions, activation des modules
   par rôle (fonctions bêta), tickets de support et FAQ, historique des réglages.
6. Contenu : historique des versions de leçons avec restauration, publication programmée, signalement de contenu.

**Plus lourd (phases suivantes) :** rôles supplémentaires, analyses avancées (maîtrise des compétences),
évaluation par les pairs, projets scientifiques, concours entre classes, accès par QR, certificats, synchronisation
hors ligne des rendus.

## 7. Doublons à éviter
- « Notes » existe (`Note`) : on y ajoute des fonctions, sans créer de second carnet.
- « Signets » : `SciItem` a déjà le type `bookmark` et `DocFavorite` couvre les documents. On réutilise `SciItem`.
- « Tableau blanc » : déjà fait (Boards). « Mode projecteur » : on ajoute un affichage grand texte, pas un nouveau tableau.
- « Annonces » : admin (Notifications) et classe (ClassPost) existent déjà.
- « Calendrier » : `PlanItem` existe déjà ; on y ajoute les dates limites des devoirs au lieu d'un autre calendrier.

## 8. Risques base de données
- SQLite : une seule écriture à la fois, ce qui convient pour un lycée. Au-delà de quelques centaines d'élèves
  actifs en même temps, prévoir PostgreSQL.
- Toute évolution passe par une **migration additive** (nouvelles tables ou colonnes avec valeur par défaut), et
  une **sauvegarde automatique est faite avant chaque migration** (déjà en place).
- Le contenu officiel ou BAC ne doit jamais être inventé : les contenus IA restent marqués « non vérifié ».

## 9. Risques sécurité
- Import CSV d'utilisateurs : risque d'injection de formules à l'export (cellules commençant par `=`) → échapper.
- Tickets et FAQ : contenu saisi par les utilisateurs → rendu en texte, jamais en HTML.
- Nouveaux rôles : chaque route doit passer par `permission_required` ; l'audit automatique des routes vérifie
  qu'aucune route n'est oubliée (0 à vérifier aujourd'hui).
- Exports : à journaliser (qui a exporté quoi).

## 10. Feuille de route
| Version | Contenu |
|---|---|
| **v10.0** (en cours) | +51 exercices et nouvelle page Exercices ✅ ; entraîneur de raisonnement scientifique ; espace personnel (questions au professeur, signets, vocabulaire, tâches, journal, portfolio, rapport hebdomadaire) |
| v10.1 | Professeur : validation des inscriptions, import CSV, groupes, assistants, barèmes, boîte de correction, duplication de devoirs, version imprimable |
| v10.2 | Admin : utilisateurs en lot et import CSV, activation des modules par rôle, tickets de support et FAQ, historique des versions de leçons, publication programmée |
| v10.3 | Analyses avancées, rôles supplémentaires, projets, portfolio de classe, QR, certificats |

Chaque version : tests automatiques, contrôle navigateur PC et téléphone, rapport en français avec fichiers modifiés,
migrations, déploiement et **retour arrière**.
