# SVT AI v9.2 — Administration professionnelle, import JSON, clés API, Gemini

Date : 10 décembre 2026 · Base : v9.1 · Même technique (Flask + SQLite + React/Vite). Aucune fonction supprimée, aucune migration de base (les réglages utilisent la table `setting` existante).

| Vérification | Résultat |
|---|---|
| Tests backend (`pytest`) | **234 / 234** (218 d’origine + 16 nouveaux) |
| Inventaire des routes (`flask --app app security-audit`) | **303 routes API** : 267 protégées, 36 publiques justifiées, **0 à vérifier** |
| Navigateur (Chrome réel) | 25 pages (17 admin + 8 élève) × PC et téléphone : **0 erreur JavaScript, 0 débordement horizontal** |

## 1. Nouvelle administration
- **Menu latéral groupé** : Vue d’ensemble · Contenu pédagogique · Communauté · Sécurité · Configuration, avec icônes. Sur téléphone : menu coulissant (bouton ☰).
- **Barre du haut** avec fil d’Ariane (« Administration · Contenu pédagogique · Documents »), langue et thème.
- **Recherche Ctrl K** : tapez quelques lettres (« import », « clé », « utilisateurs »…) pour aller à n’importe quelle section.
- Carte utilisateur en bas du menu (avatar, rôle, « Site », « Quitter »).
- **Centre de contrôle** : raccourcis vers les actions courantes (importer des leçons, ajouter des documents, clés API…).
- Composants communs : tuiles de chiffres, cartes avec en-tête et pied, pastilles d’état, zone de dépôt, barre de sélection, interrupteurs. Thème clair/sombre et arabe (RTL) respectés.

## 2. Import / export JSON (Admin → Import / export JSON)
- **Coller du JSON ou déposer un fichier .json** (jusqu’à 15 Mo) : chapitres, leçons, QCM / vrai-faux, exercices et termes du dictionnaire, en une seule fois.
- **Aperçu avant import** : rien n’est écrit tant que vous ne confirmez pas. Pour chaque élément : « à créer », « à mettre à jour », « ignoré » ou « erreur », avec le message exact et l’emplacement dans le fichier (ex. `chapters[0].lessons[2].questions[1]`).
- **Doublons** : ignorer (par défaut), mettre à jour, ou créer un doublon. Un chapitre existant est retrouvé par son titre (majuscules et accents ignorés).
- **Réponses de QCM** souples : `"B"`, `["A","C"]`, `1`, le texte de la bonne proposition, ou `true/false` pour un vrai/faux.
- Par défaut tout arrive **non vérifié et non publié** ; la case « vérifié et publier » enregistre votre nom comme vérificateur.
- Les professeurs peuvent importer leçons et questions dans les chapitres existants ; créer un chapitre reste réservé aux administrateurs.
- **Export JSON** (tout, ou des chapitres choisis) dans le même format : sauvegarde, partage, modification en masse puis réimport.
- Fichier d’exemple complet : bouton « Fichier d’exemple » (ou `backend/seed/import_example.json`).

## 3. ✨ Générateur IA de contenu (nouvel outil)
Dans Import / export → « Générer avec l’IA » : à partir d’un **sujet**, d’une **leçon existante** (pour lui ajouter des QCM) ou d’un **document importé**, l’IA rédige leçons, QCM, exercices type BAC, traduction arabe, explication en darija et termes du dictionnaire, **directement au format d’import**. Le brouillon s’ouvre dans l’aperçu : vous le relisez, le corrigez, puis l’importez (toujours « non vérifié »).

## 4. Intégrations & API (Admin → Configuration)
- Toutes les clés se règlent **depuis la page**, sans toucher au `.env` ni redémarrer : OpenRouter, **Google Gemini**, autre fournisseur compatible OpenAI (Groq, Mistral, Ollama… avec boutons « prêts »), Cloudflare / Pollinations (images), e-mail SMTP, relais TURN, inscriptions et limites.
- Chaque réglage indique sa source : « défini ici », « valeur du serveur (.env) » ou « valeur par défaut », avec « Rétablir la valeur de .env ».
- **Sécurité** : les clés sont **chiffrées** dans la base (AES + HMAC, clé dérivée de SECRET_KEY), **jamais renvoyées** au navigateur (seulement « ••••1234 »), et modifier une clé demande **votre mot de passe**. Le journal d’audit garde le nom du réglage, jamais sa valeur.
- Bouton **« Tester la connexion »** : OpenRouter, Gemini, autre fournisseur, Cloudflare, SMTP (sans envoyer d’e-mail).
- Plusieurs processus serveur (gunicorn) se synchronisent tout seuls en quelques secondes.
- Si SECRET_KEY change, les clés ne sont plus lisibles : la page le signale et demande de les ressaisir (rien ne plante).

## 5. Google Gemini
- Clé gratuite sur aistudio.google.com/apikey → collez-la dans Intégrations & API.
- **Assistant** : Gemini sert « en secours » (si tous les modèles gratuits d’OpenRouter échouent) ou « en premier ». Modèles par défaut : `gemini-3.8-flash`, puis `gemini-2.5-flash` (modifiable). Gemini lit aussi les images envoyées par les élèves.
- **Générateur IA** et **correction IA de l’Atelier** utilisent la même chaîne (OpenRouter → Gemini → autre fournisseur).
- **Images IA** : choisissez un modèle d’images (ex. `gemini-2.5-flash-image`) ; en mode automatique l’ordre est Cloudflare → Gemini → Pollinations, avec secours automatique.
- Règle conservée : on ne passe au fournisseur suivant **qu’avant** le premier mot affiché ; une réponse n’est jamais mélangée entre deux modèles.

## 6. Documents
- **Plusieurs fichiers à la fois** (glisser-déposer), avec une file d’envoi et l’état de chaque fichier.
- Nouveaux formats : **Word (.docx)**, **texte (.txt)**, **Markdown (.md)** et **photos (JPG, PNG, WEBP)**. Tout est converti en PDF (ce que les élèves ouvrent), le texte est indexé pour l’assistant. Arabe pris en charge.
- **OCR** des PDF scannés et des photos si Tesseract est installé sur le serveur.
- Recherche, filtres (type, statut), compteurs (publiés, à vérifier, en échec).
- **Actions groupées** : vérifier et publier, dépublier, changer le type, supprimer.
- Par document : aperçu du PDF (même non publié), « relancer l’extraction », supprimer.

## 7. Corrections
- Test `test_scheduled_notification_sent_once_and_cancellable` qui échouait selon l’heure (le rappel quotidien de révision tombait dans la fenêtre du test).
- Téléphone : les filtres du tableau de sécurité et les onglets/tableaux longs de l’Atelier débordaient de l’écran.
- Messages d’erreur des fournisseurs IA plus robustes (certains renvoient l’erreur dans une liste).

## 8. À savoir (honnêtement)
- Gemini, Groq, Cloudflare et SMTP n’étaient **pas joignables depuis l’environnement de test** : tout est testé avec des réponses simulées. Faites un essai réel avec « Tester la connexion » après le déploiement.
- Le générateur IA produit un **brouillon** : il peut contenir des erreurs scientifiques. Relisez avant de publier.
- La création d’images avec Gemini peut ne pas être gratuite selon votre compte Google.
- PythonAnywhere gratuit : ajoutez `generativelanguage.googleapis.com` à la liste des sites autorisés si besoin.
- Les fichiers `.doc` (ancien Word) ne sont pas acceptés : enregistrez-les en `.docx` ou en PDF.

## Fichiers principaux
- Backend : `backend/api/admin_tools.py`, `backend/services/{runtime_settings,bulk_import,ai_providers,doc_convert}.py`, `backend/services/openrouter.py` (`CompatibleClient`), `backend/api/admin.py` (documents), `backend/services/science.py` (images Gemini), `backend/permissions.py` (`integrations.manage`), `backend/seed/import_example.json`.
- Frontend : `pages/admin/{AdminLayout,Integrations,ImportExport,Documents,ControlCenter}.jsx`, `pages/admin/admin.css`, `components/Icon.jsx`.
- Tests : `tests/test_v92_admin.py`.
