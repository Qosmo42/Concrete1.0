# SVT AI

> **v8.0 — sécurité** : Argon2id, sessions par appareil avec expiration, 2FA, protection CSRF/Origin, en-têtes de sécurité, verrouillage anti-force brute, tableau de bord de sécurité, 147 tests. Voir [SECURITY_REPORT.md](SECURITY_REPORT.md). Mise à jour depuis v7 : gardez `.env`, `database/`, `uploads/`, remplacez le code, `pip install -r requirements.txt`, lancez `python app.py` (sauvegarde + migration automatiques).

**L'intelligence artificielle au service de la réussite en SVT.**
Plateforme d'apprentissage pour les élèves de 2BAC SVT (Maroc).

Ankot Rida × Prof. Nadia Aït Hsain · Lycée Qualifiant Aït Asem
Créé par Ankot Rida, en collaboration avec Prof. Nadia Aït Hsain.

> « Comprendre la science. Maîtriser le savoir. Réussir le BAC. »

---

## Status

| Area | State |
|---|---|
| Landing page with interactive 3D DNA (R3F, lazy-loaded, SVG fallback) | ✅ |
| Student dashboard, 13 sidebar routes, FR/AR + RTL, dark/light | ✅ |
| AI assistant: 7 answer modes, SSE streaming, source citations, "not in the knowledge base" warnings | ✅ (mock-tested, see below) |
| RAG over admin-uploaded PDFs and manual lessons (SQLite FTS5 / BM25) | ✅ |
| Admin: login, PDF upload + extraction, edit extracted text, verify → publish, chapters, lessons, dictionary, free-model priority, usage & error log | ✅ |
| Programme, Cours, Leçon, Dictionnaire (FR/AR search), Paramètres | ✅ |
| Laboratoire 3D: cell, mitochondria, sarcomere (contraction slider + live band measurements), DNA, protein synthesis (step by step), meiosis (7 phases, crossing-over), antibody / immune complex, subduction (Wadati-Benioff foci). Click a structure to identify it; each model links to its lesson and is its own lazy chunk | ✅ v5 |
| Exercices BAC, Analyse de documents, Révisions (incl. BAC simulation), QCM (timed, auto-corrected), Flashcards (Leitner), Progression (streak, charts, badges) | ✅ v5 |
| Built-in 2BAC SVT library: 6 units, 17 chapters, 28 lessons (FR + AR + Darija), 132 QCM/V-F, 15 BAC exercises, 76 terms | ✅ v5, **AI-written, labelled "non vérifié" until a professor verifies it** |
| Students attach an image or PDF to a question (PDF text → free vision model → Tesseract OCR) | ✅ |
| OCR for scanned PDFs in the admin curriculum import | ⏳ Next slice |

### About the built-in library (v5)
The programme structure (units, chapters, exam weights) follows the official *Cadre de référence de
l'examen national du baccalauréat – SVT, option SVT* (CNEEBAC). The lesson text, questions, exercises
and definitions were **written by an AI assistant** and are stored with `origin = "ai_draft"`. Students
always see them with the badge *Contenu rédigé par IA, non vérifié*, and the assistant adds a line saying
so when it cites them. A professor verifies an item in *Administration → Programme & leçons* or
*Bibliothèque & QCM*; students then see "Vérifié · <professor's name>".

The library is loaded automatically on first start (`AUTO_SEED_LIBRARY=1`). The loader is insert-only:
it never overwrites an item that exists, so professors' corrections are never lost. Manual load:
`flask --app app seed-library`.

## Quick start (Windows)

Requirements: [Python 3.11+](https://www.python.org/downloads/) (tick "Add python.exe to PATH") and
[Node.js 20+ LTS](https://nodejs.org/). In **PowerShell**, from the `svt-ai` folder:

```powershell
# 1. Backend
py -m venv .venv
.\.venv\Scripts\Activate.ps1          # if blocked: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
pip install -r requirements.txt
copy .env.example .env                 # then edit .env (SECRET_KEY, OPENROUTER_API_KEY, ...)
flask --app app create-admin VOTRE_IDENTIFIANT   # creates a SUPER ADMIN (asks for a password)
# The first start backs up the database, migrates it and loads the 2BAC SVT library.
python app.py                          # http://127.0.0.1:5000

# 2. Frontend (second PowerShell window)
cd frontend
npm install
npm run build                          # Flask then serves the site at http://127.0.0.1:5000
# or, while developing: npm run dev    -> http://localhost:5173
```

Generate a SECRET_KEY: `py -c "import secrets; print(secrets.token_hex(32))"`

Optional OCR on Windows: install Tesseract from https://github.com/UB-Mannheim/tesseract/wiki
(tick French and Arabic language data), then add `C:\Program Files\Tesseract-OCR` to PATH.

**Upgrading from v3:** keep your `.env`, `database/` and `uploads/` folders, replace the code,
run `pip install -r requirements.txt`, then start the app. On first start it copies your
database to `database/backups/` and migrates it automatically. Your existing admin account
becomes a **super admin** with the same password. Nothing is deleted.

Linux/macOS: same steps with `python3 -m venv .venv && source .venv/bin/activate` and `cp`.

Tests: `pytest` (backend).

## Accounts & roles (v4)

| Role | Can |
|---|---|
| Élève | Use the platform, own profile, optional Massar code |
| Professeur | + create/upload/verify/publish **their own** lessons, PDFs and terms |
| Administrateur | + edit all content, programme chapters, AI settings, usage; manage professors and students |
| Super administrateur | + manage administrators and other super admins |

Security rules enforced on the server (not just hidden in the UI):
- You can only manage accounts with a role **below** yours (super admin excepted), and only grant roles you can manage.
- Nobody can block, demote or delete their own account; the **last active super admin** can never be removed.
- Blocking, role change, password change/reset and "log out everywhere" immediately end the account's sessions.
- Deleting requires typing the exact username; content the person created is kept.
- Every sensitive action is written to the **audit log** (who, what, target, IP, time). Login attempts are logged.
- Reset and invitation links are single-use, expire (1 h / 7 days) and only their SHA-256 is stored.
- "Forgot password" answers identically whether or not the email exists.

**Massar:** there is no public Massar API, so SVT AI does **not** connect to Massar. Students may
enter their Massar *code* as an optional, unverified identifier. The app never asks for a Massar
password and refuses any request that contains one.

**Email:** invitations and password resets are emailed only if SMTP is set in `.env`. Without it,
admins get a one-time link to copy and hand over. Free options: a Gmail account with an
*app password*, or Brevo (300 emails/day free).

## Architecture

```
app.py                     entry point (gunicorn app:app)
backend/
  __init__.py              app factory, error handlers, SPA serving
  config.py                env-driven config (.env)
  models.py                Chapter, Lesson, Document, Chunk, Term, UsageLog, Setting, AdminUser
  security.py              session auth, CSRF header guard, rate limiter
  api/                     auth · public (students) · chat (SSE) · admin
  services/
    pdf_extract.py         PyMuPDF text extraction, scanned-PDF detection
    chunking.py            ~1000-char passages with overlap, sentence-aware
    retrieval.py           FTS5 index + BM25 search, published-only filter, coverage score
    openrouter.py          free-model discovery, fallback, streaming, error mapping
    prompts.py             system prompt + 7 answer modes
frontend/src/
  pages/                   Landing, Home, Assistant, Programme, Courses, Lesson, Dictionary, Lab, Settings, admin/*
  three/                   DnaHelix (R3F) + lazy wrapper with WebGL fallback
  lib/                     api client (SSE over fetch), i18n strings, prefs (lang/theme)
database/  uploads/  knowledge_base/  tests/
```

### Key design decisions

- **Content workflow: upload → extract → review/edit → verify → publish.** Only published
  content is visible to students or sent to the model. Publishing requires verification,
  and editing a verified lesson resets it to unverified.
- **RAG with SQLite FTS5 (BM25), not embeddings — for now.** No extra service, no model
  download, works offline, handles French accents and Arabic diacritics. Trade-off: no
  semantic matching (synonyms, paraphrases). `services/retrieval.py` exposes a small
  interface (`index_*`, `search`) so a vector backend (e.g. sqlite-vec + a multilingual
  embedding model) can replace it without touching the API.
- **"Insufficient sources" is computed, not guessed.** Retrieval returns a keyword
  coverage score. Below 50%, the UI shows a warning and the prompt tells the model to
  say the information is not in the verified courses.
- **OpenRouter safety.**
  - Key in server env only. The browser only talks to `/api/chat`.
  - Only models with prompt and completion price `0` are ever called. If discovery fails,
    only ids ending in `:free` are allowed. Never a silent switch to a paid model.
  - Fallback to the next free model on 404/408/429/5xx/timeout, **before the first token
    only** (never mixes two models' output). 401/402/403 stop immediately (another model won't fix a bad key).
  - Every request logs model, tokens, latency, status and error for the admin dashboard.
- **Streaming:** SSE over `fetch` (EventSource can't POST). Event types: `sources`,
  `model`, `fallback`, `delta`, `error`, `done`.
- **Context management:** the client sends recent history; the server keeps the last
  turns within a 6,000-char budget. Stateless server, so it scales horizontally.
- **Security:** HttpOnly + SameSite session cookie, custom-header CSRF guard on admin
  writes, login and chat rate limits, uploaded files renamed to UUIDs and checked for
  `%PDF-` magic bytes, model output rendered with react-markdown (no `innerHTML`).
- **Performance:** route-level code splitting. three.js (~250 kB gzip) loads only on the
  landing page and the lab; the canvas stops rendering when scrolled off-screen; fewer
  particles and base pairs on mobile; `prefers-reduced-motion` stops auto-rotation.

## What is tested, and what is not

Tested:
- 40 backend tests (including UTF-8/emoji streaming, lesson-scoped summaries, student attachments): admin permissions, CSRF guard, login rate limit, PDF upload and
  extraction, scanned-PDF detection, non-PDF rejection, verify-before-publish,
  published-only retrieval, accent-insensitive search, Arabic dictionary search,
  chunk editing re-indexes, real-data stats, paid-model exclusion, rate-limit fallback,
  timeout fallback, first-token deadline, dropped stream before/after first token, empty answer, keepalives, invalid-key no-fallback, missing key, key never in responses.
- Headless Chrome run: landing (3D canvas renders), all 13 sidebar routes, chat with
  sources and error state, Arabic RTL, light theme, admin login (wrong + right password),
  PDF upload via UI, chapter creation, mobile layout and menu, no horizontal overflow.

Not tested yet:
- **A real OpenRouter call.** The build environment blocked openrouter.ai, so streaming
  and fallback are tested against a scripted fake of the OpenRouter API. Set
  `OPENROUTER_API_KEY` and send one message to confirm.
- Real curriculum PDFs (only generated test PDFs so far), Arabic PDF extraction quality.
- Screen readers, Safari/iOS, low-end Android GPUs.

## Deployment notes

Any host that runs Python (Render, Railway, Fly.io free tiers; a small VPS):
`npm run build` then `gunicorn -w 2 -k gthread --threads 8 app:app`. Use threads, since SSE
holds a connection per answer. SQLite is fine for one instance; move to PostgreSQL and
a shared rate limiter (Redis) before running several instances. Set `FLASK_ENV=production`
so cookies are `Secure`.


## Bibliothèque — lot 2 (master upgrade, phase 2)
- +19 exercices corrigés (types : BAC, application, graphique/mesures, analyse de documents, schéma), +68 QCM/vrai-faux avec difficulté, +34 termes avec exemple et notions liées. Tous marqués « rédigé par IA, non vérifié ».
- Chargement automatique et **insert-only** : une base existante ne reçoit que le lot 2 (les éléments supprimés par un professeur ne sont jamais recréés). Version suivie dans `schema_meta.library_version`.
- Migration additive m4 : colonne `term.example` (sauvegarde vérifiée automatique avant).
- Fiche de révision imprimable par chapitre (`/app/chapitre/<id>/fiche`), dictionnaire filtrable par chapitre, filtre par type d'exercice.

## Studio visuel (master upgrade, phase 3)
- `/app/animations` : 5 animations à timeline (lecture/pause, vitesse ×0,5 à ×2, curseur, étapes cliquables) — réplication, traduction, méiose, phagocytose, subduction.
- `/app/schemas` : atelier de schémas à légender (glisser-déposer ou toucher, correction automatique, solution, export PNG, impression/PDF) — mitochondrie, sarcomère, ADN, anticorps, subduction.
- `/app/simulations` : laboratoire virtuel clairement marqué « SIMULATION » — respiration de mitochondries isolées, croisements + test du χ², Hardy-Weinberg/sélection/dérive.
- Modèles 3D : déplacement (pan) et plein écran. Tous les visuels sont dessinés par le code (géométrie procédurale/SVG), aucun fichier 3D externe : pas de licence tierce à gérer.
- Registre : `frontend/src/visuals/registry.js` ↔ `backend/resources.py` (un test vérifie qu'ils concordent).

## Organisation & BAC (master upgrade, phase 4)
- `/app/bac` : archive des sujets du BAC. Le badge « Officiel » exige un administrateur ET un lien https vers un domaine officiel (`BAC_OFFICIAL_DOMAINS`, par défaut `men.gov.ma`) ; sinon « Source non officielle ou non vérifiée ». Aperçu/téléchargement du PDF si le document est publié. Gestion : Admin → « Archive BAC ».
- `/app/carnet` : carnet de notes privé (Markdown, par chapitre, recherche, épingles, export PDF). Aucun accès admin.
- `/app/planning` : planning de révision (date du BAC, jours/semaine, remplissage automatique des jours libres uniquement, tâches cochables).
- Accueil : carte « Aujourd'hui » (tâches du jour, retards, flashcards dues, défi du jour + série). Rappels dans l'application uniquement.
- Défi du jour : 5 questions identiques pour tous, tirées chaque jour (`/app/qcm?mode=daily`).
- `GET /api/documents/<id>/file` : PDF des documents publiés seulement.
- Nouvelles tables (créées automatiquement, rien n'est modifié dans les tables existantes) : `bac_exam`, `note`, `study_plan`, `plan_item`.

## Documents & outils IA (master upgrade, phase 5)
- `/app/documents` : documents publiés — recherche dans le texte (avec page et extrait), filtres type/chapitre, aperçu intégré (ouvrir/imprimer), téléchargement, favoris.
- « Mes fichiers » : espace privé par élève (PDF, Word .docx, JPG/PNG/WEBP ; 10 Mo/fichier, 200 Mo/élève). Texte extrait (PDF, Word sans dépendance), OCR des photos seulement si Tesseract est installé. Bouton « Demander à l'assistant » (pièce jointe pour une question). Stockés dans `uploads/personal/<id élève>/` : à sauvegarder avec le reste de `uploads/`.
- Leçons : « Outils IA » (explication simple, 5 QCM, fiche, flashcards, question type BAC) — l'IA reste facultative, tout le reste fonctionne sans clé API.
- Nouvelles tables : `doc_favorite`, `personal_file`.

## Finitions (master upgrade, phases 6-7)
- Menu regroupé par usage : Apprendre · S'entraîner · Visualiser · S'organiser (FR/AR).
- Accessibilité : 0 violation WCAG 2 A/AA (axe-core) sur 18 pages, thèmes sombre et clair ; contrastes corrigés.
- Performance : three.js (≈ 940 Ko) chargé seulement sur le laboratoire 3D ; pages découpées en petits fichiers (entrée ≈ 43 Ko).
- Régression complète sur une COPIE de la base réelle : utilisateurs (y compris empreintes des mots de passe), tentatives de QCM et leçons identiques avant/après ; aucune table n'a perdu de ligne ; sauvegarde vérifiée créée automatiquement avant la migration.

### Mise à jour sous Windows
```
cd svt-ai
.venv\Scripts\activate
flask --app app backup-db --to D:\sauvegardes
pip install -r requirements.txt
cd frontend && npm install && npm run build && cd ..
flask --app app run
```
Gardez votre `.env`, `database\` et `uploads\` (y compris `uploads\personal\`). Au premier démarrage : migration additive m4 (sauvegarde automatique vérifiée), nouvelles tables, puis ajout du lot 2 de la bibliothèque.

## Messagerie en temps réel (v6.1)

Menu **Messages** (`/app/messages`) : conversations privées élève ↔ professeur, entre camarades
de la même classe, et groupes.
- Texte, photos (PNG/JPG/WEBP/GIF), fichiers audio, **messages vocaux** enregistrés dans le
  navigateur, PDF et Word. 15 Mo par fichier, 300 Mo par compte. Le type est vérifié sur le
  contenu du fichier (SVG/HTML refusés).
- Répondre à un message, **modifier** et **supprimer** ses messages (le fichier est effacé du
  disque). L'admin d'un groupe peut supprimer n'importe quel message du groupe, renommer,
  ajouter ou retirer des membres. « Vu » dans les conversations privées, compteur de non-lus
  dans le menu.
- **Sans rafraîchir** : flux Server-Sent Events `/api/messages/stream` (aucune dépendance en
  plus). Reprise automatique après une coupure grâce au dernier identifiant d'événement.
- Qui peut écrire à qui : un élève écrit à ses professeurs et aux élèves de **sa classe**
  (champ « classe » du profil). Les professeurs et administrateurs peuvent écrire à tout le monde.
- Confidentialité : seuls les membres lisent une conversation ; même un administrateur reçoit 404.
- Données : 4 nouvelles tables (`msg_room`, `msg_member`, `msg_message`, `msg_event`) via la
  migration 5, précédée d'une sauvegarde vérifiée. Aucune table existante n'est modifiée.
  Fichiers dans `uploads\messages\` : à sauvegarder avec le reste de `uploads\`.
- Production : chaque onglet ouvert garde une connexion. Avec gunicorn, prévoir assez de threads
  (`--threads 32` pour ~50 élèves connectés). `flask run` en local n'a pas cette limite.

## Classes, devoirs et appels vidéo (v6.2)

Tout est gratuit et hébergé par l'application elle-même (aucun service payant).

**Mes classes** (`/app/classes`)
- Le professeur crée sa classe et reçoit un **code à 6 caractères**. Les élèves le saisissent
  pour rejoindre. Il peut générer un nouveau code, fermer les inscriptions, retirer un élève ou
  archiver la classe. Une classe a automatiquement sa **discussion de classe** (messagerie).
- **Annonces et cours** : le professeur publie une annonce ou partage un PDF, un Word, une image,
  un audio ou un lien, rangé par chapitre. Seuls les membres de la classe ouvrent les fichiers.
  Chaque publication envoie un message dans la discussion de classe : les élèves sont prévenus
  en direct (badge + notification du navigateur).
- **Devoirs** : QCM (mêmes questions pour toute la classe), **examen blanc chronométré noté
  sur 20** (rendu automatique à la fin du temps, sujet pondéré comme le BAC si aucun chapitre),
  exercice de la bibliothèque, ou travail libre à rendre (texte, photo de la copie, PDF).
  Le professeur voit qui a rendu, le score, ouvre les copies et met une note /20 avec un commentaire.
  Un devoir commencé par un élève ne peut plus être supprimé, seulement fermé.
- **Progression** (professeur seulement) : carte de chaleur élèves × chapitres (maîtrise =
  bonnes réponses à la dernière tentative), devoirs rendus et moyenne /20. Un élève ne voit
  jamais les résultats des autres.
- Les camarades d'une même classe peuvent s'écrire, même sans « classe » dans leur profil.

**Appels audio/vidéo avec partage d'écran** : bouton « 📞 Appel » dans chaque conversation et
« Appel de classe » sur la page de la classe. WebRTC pair-à-pair : le son et la vidéo vont
directement d'un navigateur à l'autre, le serveur ne relaie que la mise en relation et
n'enregistre rien. Jusqu'à 8 personnes par appel (au-delà, la connexion de chacun sature).
- La caméra et le micro exigent **HTTPS** (ou `localhost`). En local sur le PC ça marche ; pour
  les élèves sur un autre appareil, il faut l'application en HTTPS (Render, Railway… le donnent gratuitement).
- Serveur STUN public gratuit par défaut. Certains réseaux (wifi d'établissement strict, 4G)
  bloquent les connexions directes : il faut alors un serveur TURN (coturn, gratuit, auto-hébergé)
  à déclarer dans `CALL_ICE_SERVERS` (voir `.env.example`). Rien à changer si tout le monde est
  sur le même réseau.

**Notifications** : bouton « Activer les notifications » dans Messages (notifications du
navigateur, aucun service externe).

Données : 8 nouvelles tables via la migration 6, précédée d'une sauvegarde vérifiée ; aucune
table existante modifiée. Fichiers dans `uploads\classes\` et `uploads\submissions\`.

## Outils BAC, quiz en direct, contrôles, atelier (v6.3)

Tout est gratuit, dans le programme 2BAC SVT, sans service payant.

- **Outils BAC** (`/app/outils`) :
  - Échiquier de croisement : monohybridisme, dihybridisme (gènes indépendants ou liés avec
    taux de recombinaison), hérédité liée au sexe. Gamètes avec proportions, échiquier, phénotypes,
    rapport (9:3:3:1…) et effectifs attendus.
  - Calculs avec de nouveaux nombres à chaque fois : Hardy-Weinberg (codominance), porteurs d'une
    maladie récessive, test-cross avec χ² (ddl 3, seuil 7,81) et distance génétique. Vérification et
    correction détaillée.
  - Code génétique : ADN → ARNm → protéine (brin transcrit ou non), comparaison avec un allèle muté
    (silencieuse, faux-sens, non-sens, décalage du cadre de lecture), tableau du code.
  - Jeu « relier » terme ↔ définition, et Méthode BAC : 12 verbes de consigne (ce que le correcteur
    attend, exemple, piège) et répartition du temps de l'épreuve.
  - Vérification de la logique : `node frontend/tools/check-genetics.mjs`.
- **Atelier analyse de document** (`/app/atelier`) : 5 documents (levures, phosphocréatine, ADN et
  cycle, réponse immunitaire secondaire, foyers sismiques). Réponse en 3 étapes, grille BAC
  d'auto-évaluation, réponse modèle, et correction par IA gratuite étiquetée « non vérifiée ».
  Données simplifiées à but pédagogique (affiché).
- **Quiz en direct** (page de la classe, professeur) : style Kahoot, chronomètre, points selon la
  rapidité, classement après chaque question, podium. Les réponses comptent dans la progression.
- **Générer un contrôle** (`/app/controle`, professeurs) : chapitres, nombre de questions et
  d'exercices, difficulté, barème, en-tête ; impression ou PDF avec corrigé sur une page séparée.
- **Objectifs et concentration** (`/app/objectifs`) : simulateur de moyenne (25 % contrôle continu,
  25 % régional, 50 % national ; coefficients modifiables) et note de SVT nécessaire pour l'objectif ;
  minuteur Pomodoro avec statistiques de la semaine. Données gardées dans le navigateur.
- **Fiches audio** : bouton « Écouter le résumé » sur chaque leçon, prononciation FR/AR dans le
  dictionnaire (voix du navigateur, hors ligne sur la plupart des appareils).

Données : migration 7 (tables `live_quiz`, `live_answer`), précédée d'une sauvegarde vérifiée.

## Messages vocaux, appels persistants, application installable, nouveaux outils (v6.4)

**Messages vocaux** : lecteur façon messagerie (onde sonore calculée à partir du vrai son, durée, glisser pour avancer, vitesse ×1 / ×1,5 / ×2 mémorisée). Pendant l’enregistrement : niveau du micro en direct, pause / reprise, suppression. Le temps est compté avec l’horloge (pas avec des « ticks »), donc il reste juste si l’onglet passe en arrière-plan ; l’écran reste allumé pendant l’enregistrement quand le navigateur le permet (Wake Lock). Quitter la conversation pendant un enregistrement envoie ce qui a été enregistré au lieu de le perdre.

**Appels qui continuent** : l’appel vit au niveau de l’application (`lib/call.jsx`), pas dans la page. Changer de page le réduit en une petite barre (micro, fenêtre flottante, agrandir, quitter). Bouton « Fenêtre flottante » (Picture-in-Picture) pour garder la vidéo visible hors de l’onglet. Commandes système (raccrocher, micro, caméra) via Media Session sur Chrome / Edge / Android. Écran gardé allumé pendant l’appel. Côté serveur, une présence n’expire qu’après 90 s (au lieu de 25 s) et un navigateur dont la présence a expiré rejoint l’appel tout seul ; quitter l’appel prévient les autres immédiatement.
Limites honnêtes : sur téléphone, Android et surtout iPhone peuvent couper la caméra (parfois le micro) d’une application web en arrière-plan ; c’est une règle du système, pas de SVT AI.

**Application installable (PWA)** : `manifest.webmanifest`, icônes, `sw.js`. Bouton « 📲 Installer l’app » quand le navigateur le propose. Hors connexion : l’application et les contenus publics déjà ouverts (programme, leçons, exercices, vocabulaire, atelier) restent lisibles ; les messages, classes, appels, comptes et fichiers ne sont jamais mis en cache. Ce cache est vidé à la déconnexion.

**Nouveaux outils BAC** (onglets de « Outils BAC », tout est calculé dans le navigateur, gratuit, hors ligne) :
- Arbres généalogiques générés (familles simulées, un seul mode de transmission possible vérifié par recherche exhaustive) avec le raisonnement par élimination.
- Bilan énergétique (respiration 38 ATP, fermentation 2 ATP, rendements) et exercices de quotient respiratoire.
- Enzymes de restriction (EcoRI, BamHI, HindIII, SmaI) et gel d’électrophorèse.
- Quantité d’ADN, chromosomes et chromatides en mitose / méiose, avec courbe et entraînement.
- Diagramme P-T du métamorphisme : andalousite / disthène / sillimanite, faciès, solidus du granite hydraté, gradients (limites approximatives, signalées comme telles).

**Messagerie** : réactions emoji (une par personne, recliquer pour retirer) et « … écrit » en direct.
**Professeur** : onglets « Présences » (présence et minutes aux derniers appels de classe, imprimable) et « Questions ratées » (questions des devoirs les plus ratées, avec la bonne réponse).

**Base de données** : migration 8 = une NOUVELLE table `msg_reaction`, rien d’autre n’est modifié. Sauvegarde vérifiée automatique avant la migration (comme les versions précédentes). Vérifié sur une copie de la vraie base : aucune ligne perdue, aucune table existante modifiée, comptes et mots de passe identiques.

Vérifications : `pytest` (105 tests), `node frontend/tools/check-genetics.mjs`, `node frontend/tools/check-pedigree.mjs`, `node frontend/tools/check-svtcalc.mjs`.

## Laboratoire : manipulations (v6.5)

Nouvelle page « Manipulations (labo) » (`/app/manipulations`). L’élève choisit lui-même les étapes, l’ordre et les quantités ; le résultat est calculé avec les règles du cours (`frontend/src/lib/manips.js`) et chaque erreur est expliquée. Simulations pédagogiques, clairement signalées comme telles (pas de mesures réelles). Tout est gratuit, dans le navigateur, sans IA, sans changement de base de données.
- Extraction de l’ADN de la banane : écraser, eau salée (3 quantités), détergent (3 quantités), jus d’ananas, bain-marie 60 °C, filtration, alcool glacé ou tiède, agitation. Rendement, pureté et aspect des filaments.
- Levures en ExAO : milieu aéré ou non, glucose au début / injecté à 5 min / absent, 5-20-35-60 °C ; courbes O₂, CO₂, éthanol ; tests eau de chaux et dichromate.
- Myogramme : intensité (seuil, recrutement), fréquence (secousses isolées, tétanos imparfait, tétanos parfait), fatigue.
- Groupes sanguins : sérums anti-A, anti-B, anti-D sur un patient inconnu, agglutination, réponse vérifiée.
- Test d’Ouchterlony : sérums immuns ou témoin, 6 puits d’antigènes, arcs de précipitation, identité (arcs fusionnés) et non-identité (arcs croisés).

Vérification : `node frontend/tools/check-manips.mjs`.

## Concentration animée, mascotte Nucléo, nouvelles manipulations (v6.6)

- **« Je construis en me concentrant »** (page Objectifs) : pendant une session de concentration, un objet SVT se construit pièce par pièce, avec le nom de chaque pièce (double hélice d’ADN, cellule animale, chaîne de montagnes de subduction, mitochondrie). Quitter la page plus de 10 s fissure la construction ; les constructions terminées vont dans une collection (⭐ si parfaites). Stocké uniquement dans le navigateur.
- **Nucléo**, mascotte originale (une petite cellule avec une antenne d’ADN) : suit l’élève sur toutes les pages, donne un conseil adapté à la page, réagit (fête une session réussie, est triste si la construction se fissure). Conseils écrits à l’avance (aucun appel IA, rien n’est envoyé). Masquable, et réactivable dans Paramètres. Animations désactivées si le système demande moins d’animations.
- **Nouvelles manipulations** : Meselson et Stahl (hypothèses conservative / semi-conservative / dispersive testées en CsCl), électrophorèse de l’hémoglobine (HbA / HbS, génotypes d’une famille), microscope virtuel (mitose dans une racine d’oignon, ×100 / ×400), plan de Benioff (placer les foyers, ajuster le pendage).

## Espaces de travail, apparence, atelier scientifique (v7)

Règle de cette version : **ajouter seulement**. Aucune page, route, table, donnée ni fonction IA n’a été supprimée.

- **8 espaces** dans la barre latérale (Tableau de bord, Apprendre, S’entraîner, Espace BAC, Laboratoire, Atelier scientifique, Mon espace, Communauté). Chaque espace a une page d’accueil et des onglets ; toutes les anciennes adresses fonctionnent toujours.
- **Admin › Apparence** (`/admin/apparence`, permission `site.customize`, admin) : nom du site, textes d’accueil, annonce, couleurs, arrondis, police, effets, verre, mascotte, boutons IA. **Aperçu en direct** dans un cadre (bureau / mobile) ; rien n’est publié avant « Enregistrer ». API : `GET /api/site`, `PUT /api/admin/site`, `POST /api/admin/site/reset` (journalisé).
- **Laboratoire unifié** : `/app/laboratoire` (accueil), `/app/laboratoire/3d` (modèles 3D ; `?modele=` redirige), `/app/laboratoire/protocoles` (14 protocoles du programme), `/app/laboratoire/resultats` (résultats enregistrés depuis les manipulations, export PDF).
- **Atelier scientifique** (`/app/atelier-scientifique/<outil>`) : tableau de dessin, traceur de graphiques, comparaison de courbes, numériseur de courbe, annotation de documents (PDF/images de Mes fichiers), tableaux avec formules, cahier d’expériences, convertisseur d’unités, calculateur de génétique (χ², distance, Hardy-Weinberg), coupe géologique (chronologie relative), roches et minéraux (clé de détermination), tectonique (subduction / obduction / collision), échelle des temps géologiques.
- **Mon espace** : favoris, travaux enregistrés, historique d’étude.
- **Cours** : nouvelle page leçon (sommaire collant, barre de lecture, points clés, ressources liées, leçon précédente / suivante) et liste des cours par unité.
- **Migration 9** (additive) : table `sci_item` (travaux privés de chaque élève, 400 max, 1,5 Mo max par travail). Rendu des pages PDF : `GET /api/my-files/<id>/page/<n>` (PyMuPDF).
- Non fait volontairement : classification des fossiles (hors programme 2BAC). Les exports PDF passent par la boîte d’impression du navigateur.

## Notifications et HTTPS en local (v8)

**Ce qui est envoyé automatiquement** (cloche 🔔 dans le site + push sur les appareils qui l’ont activé) :
nouveaux messages quand vous êtes absent, appels, annonces et documents de classe, nouveaux devoirs, copies rendues (prof),
devoirs corrigés, quiz en direct, alertes de sécurité, et **rappels automatiques** :
- « 📚 C’est l’heure de réviser » à l’heure et aux jours choisis (Paramètres → Notifications), avec le programme du jour du Planning ;
- « 🔥 Ta série de N jours t’attend » à 20h30 si rien n’a été travaillé aujourd’hui ;
- « ⏰ Devoir à rendre » la veille puis 1 h avant, seulement si le devoir n’est pas rendu.

**Professeurs et administration** : Notifications → ✉️ Envoyer. Un professeur écrit à ses classes ou à un de leurs élèves ;
l’administration écrit à tout le monde, aux élèves, aux professeurs, à une classe ou à une personne (aussi depuis Administration → 📢 Annonces).
Envoi immédiat ou programmé (annulable tant qu’il n’est pas parti). Les droits sont vérifiés par le serveur, au moment de l’envoi aussi.

**Push** : Paramètres → Notifications → Activer, puis « Tester ». Gratuit (service push du navigateur, contenu chiffré de bout en bout).
Le serveur doit avoir Internet pour envoyer un push ; sans Internet, la cloche dans le site fonctionne quand même.
Pas de push en double : si le site est ouvert, la notification arrive directement dans la page.

**Téléphones sur le même Wi-Fi** :
```
python app.py --lan            # http://IP-du-PC:5000 (pas de caméra/micro/push sur téléphone : il faut HTTPS)
python app.py --lan --https    # https://IP-du-PC:5000 avec un certificat auto-signé (database/certs)
```
Avec le certificat auto-signé, le navigateur affiche un avertissement une fois (« Continuer vers le site ») : ensuite caméra, micro
et appels marchent. Pour le **push sur téléphone**, le certificat doit être reconnu : installez [mkcert](https://github.com/FiloSottile/mkcert)
(open source), lancez `mkcert -install` puis `mkcert 192.168.1.20 localhost` (votre IP), installez le certificat racine
(`mkcert -CAROOT`) sur le téléphone, et mettez `SSL_CERT_FILE` / `SSL_KEY_FILE` dans `.env`.
Sur iPhone, le push ne marche qu’après « Ajouter à l’écran d’accueil ».

## Appels audio et vidéo (v8)

- 📞 **audio** ou 🎥 **vidéo** depuis chaque conversation ; la caméra peut être activée pendant un appel audio.
- **Appel entrant** sur n’importe quelle page : sonnerie (réglable, mode silencieux respecté), vibration, Refuser / Audio / Vidéo.
  Push si le site est fermé. Après 45 s sans réponse : « Appel manqué » dans la cloche et dans l’historique.
- Côté appelant : écran « Ça sonne… », puis « Appel refusé » ou « Pas de réponse ».
- **Historique** : Communauté → Appels (entrants, sortants, manqués, durée, rappeler en un clic).
- Pendant l’appel : micro, caméra, changer de caméra (avant/arrière), qualité (économie / normale / HD), plein écran,
  fenêtre flottante, partage d’écran, indicateur de connexion par participant, contour vert sur la personne qui parle,
  reconnexion automatique après un changement de réseau.
- Les médias vont directement d’un navigateur à l’autre (WebRTC), jusqu’à `CALL_MAX_PARTICIPANTS` personnes.
  Rien n’est enregistré. Sur le même Wi-Fi, aucun serveur externe n’est nécessaire ; à travers Internet, certains réseaux
  demandent un relais TURN (`TURN_URLS`, `TURN_SECRET`, par exemple coturn, gratuit et open source).
- Sur téléphone, caméra et micro demandent HTTPS : `python app.py --lan --https`.

## SVT Smart Board, tableau blanc partagé (v8)

`/app/tableaux` : tableaux personnels, de classe (onglet « Tableaux » d’une classe) et de conversation (bouton 🧑‍🏫 dans une conversation ou pendant un appel).

- **Outils** : stylo (pression du stylet), surligneur, gomme, effacer un objet, ligne, flèche, rectangle, ellipse, triangle (remplissage optionnel), texte, sélection et déplacement, pointeur laser, annuler / rétablir (Ctrl+Z / Ctrl+Y), zoom (Ctrl+molette, pincement), déplacement de la vue (espace ou ✋).
- **Pages** : fonds blanc, quadrillage, lignes, points, ardoise ; ajout, navigation, suppression.
- **Import** : PDF (une page de tableau par page du PDF, 40 maximum), images, Word `.docx` (texte seulement : la mise en page Word n’est pas reproduite). Le rendu est fait sur le serveur (PyMuPDF), rien n’est envoyé à un service extérieur.
- **Export** : page en PNG, tableau complet en PDF, générés dans le navigateur.
- **Direct** : chaque trait est enregistré puis diffusé aux autres (SSE) ; curseurs et laser des participants visibles.
- **Contrôles de l’animateur** (propriétaire, professeurs de la classe) : tout le monde peut écrire ou non, autorisations individuelles, verrouillage, « les participants suivent ma page », effacer la page. Les permissions sont vérifiées par le serveur à chaque opération ; un élève ne peut annuler que ses propres actions.
- **Dans un appel** : « 🧑‍🏫 Tableau » ouvre le tableau de la conversation à côté des vidéos et prévient les participants ; « 📡 Diffuser en vidéo » envoie en plus le tableau comme flux vidéo (comme un partage d’écran).
- « Copier » garde une copie personnelle modifiable (par exemple le tableau du cours pour un élève).

## Classe en direct (v8)

Onglet « 🔴 En direct » d’une classe, ou bandeau rouge quand une séance est en cours. Une séance utilise l’appel de la classe (vidéo, partage d’écran) et un tableau SVT créé pour elle.

- **Programmer** (date, durée) : les élèves sont prévenus, puis rappelés 10 minutes avant. Ou **démarrer maintenant**.
- **Salle d’attente** : l’élève demande à entrer, le professeur admet, refuse ou admet tout le monde. Pendant la séance, l’appel de la classe refuse côté serveur les élèves non admis, retirés, ou quand la classe est verrouillée.
- **Contrôles du professeur** (panneau « 👥 Classe » dans l’appel) : couper un micro ou tous, interdire micros ou caméras des élèves, élèves muets en entrant, baisser les mains, retirer un élève (il ne peut pas revenir pendant la séance), fermer le chat, terminer pour tous.
- **Élèves** : lever la main, chat, questions au professeur (marquées « répondu » par lui).
- **Présence** : présent, en retard (plus de 5 min), absent, minutes dans l’appel, mains levées, messages ; export CSV (s’ouvre dans Excel).
- Limite honnête : le son et la vidéo passent directement entre les appareils. « Couper le micro » est appliqué par l’application de l’élève ; le serveur ne transporte pas le son. Au-delà de `LIVE_MAX_PARTICIPANTS` (16 par défaut), un élève suit le tableau et le chat sans vidéo.

## Vidéos des cours (v8)

`/app/videos` (espace « Apprendre ») et section « 🎬 Vidéos du cours » de chaque leçon.

- **Ajout** (enseignants) : lien YouTube ou Vimeo, ou fichier MP4/WebM qu’ils ont le droit de diffuser (`VIDEO_MAX_MB`, 500 par défaut), avec une version légère facultative, une miniature et des sous-titres `.vtt` ou `.srt`. Chaque vidéo indique leçon, auteur, source, lien d’origine, licence, durée, langue et niveau.
- **Vérification** : les vidéos d’un enseignant restent invisibles aux élèves jusqu’à leur publication par un administrateur (`/admin/videos`, avec motif en cas de refus). L’administration gère aussi les **sources** (chaînes, institutions, enseignants, licence par défaut, source vérifiée ou non).
- **Lecteur** pour les fichiers : lecture et pause, avance et recul de 10 s, volume, vitesses de 0.5x à 2x, HD ou version légère, sous-titres, plein écran, fenêtre flottante, raccourcis clavier, reprise là où l’élève s’est arrêté. Les fichiers sont diffusés par morceaux (HTTP Range).
- **YouTube / Vimeo** : lecteur officiel intégré (youtube-nocookie), avec reprise, vitesse et suivi de progression via son interface de messages. Aucun téléchargement ni contournement : seul le bouton « Source originale » est proposé.
- **Téléchargement** : seulement pour un fichier envoyé sur la plateforme, avec une licence qui autorise les copies, et si l’enseignant l’a autorisé.
- **Progression honnête** : le serveur ne compte que le temps réellement joué, comparé à son horloge (2x au maximum). Une vidéo est « vue » à 85 % de sa durée regardée ; sauter à la fin ne suffit pas.

### Vidéos et documents intégrés pour les 28 leçons (v8.9)

- `backend/seed/media.py` relie **49 vidéos YouTube** aux 28 leçons du programme. En priorité la chaîne **Driss DOTCOM** (`@driss.dotcom`), qui n’a des vidéos SVT que pour l’unité 1 (chapitre 1) et « L’information génétique » ; les autres leçons utilisent d’autres professeurs marocains de 2BAC SVT BIOF (Prof Elbrahimi, Pr. Elfiout, Kezakoo, svt plus kerbal, Les SVT à domicile, AJIN9RAW SVT). Chaque identifiant a été vérifié (titre et chaîne) avec l’oEmbed public de YouTube en décembre 2026.
- Lecture avec le lecteur officiel uniquement, licence « YouTube standard », pas de téléchargement, lien « Source originale ».
- Chargement **une seule fois** au démarrage (`library_version` 3) et **insertion seule** : rien n’est modifié ni supprimé ; une vidéo déjà rattachée à la même leçon n’est pas dupliquée ; une vidéo supprimée par un administrateur ne revient pas. `flask seed-videos` complète à la main les vidéos manquantes.
- Section « 📄 Documents du cours » sur chaque leçon : cours, activités et exercices du chapitre, **liens** vers AlloSchool et Dyrassa (jamais copiés). Registre : `EXTERNAL_COURSES` et `EXTERNAL_EXTRAS` dans `backend/resources.py`.

## SVT Points : points, niveaux, badges, classements (v8)

Page **Tableau de bord → SVT Points** (`/app/points`), administration **Admin → ⭐ SVT Points**.

- **Le serveur décide seul.** Aucune route ne permet au navigateur de « demander » des points : ils sont donnés dans les routes qui enregistrent un vrai travail (leçon terminée, exercice, QCM, vidéo, devoir, classe en direct), une seule fois par élément (clé unique en base).
- **Anti-triche :** une leçon compte seulement si elle a été ouverte sur le serveur au moins 45 s avant (20 s pour un exercice) ; recharger la page ne donne rien. Une question de QCM ne rapporte que si la **première** réponse jamais donnée est juste. Vidéo : 85 % réellement regardés (horloge du serveur). Classe en direct : 10 minutes de présence dans l’appel. Devoir : rendu avant la date limite.
- **Limites :** maximum par jour pour chaque type, et 300 points par jour au total (hors badges et corrections de l’administration). Seuls les élèves gagnent des points ; les professeurs testent le contenu.
- **Niveaux :** calculés sur les points gagnés (dépenser en boutique ne fait pas baisser le niveau ni le classement).
- **Badges :** First Lesson, First Quiz, Biology Explorer, Chemistry Master (chimie du vivant, unité 1), Physics Explorer (physique du globe, géologie), Consistency Champion, Weekly Learner, SVT Expert, avec barre de progression. +50 points et une notification à chaque badge.
- **Classements :** aujourd’hui, 7 jours, 30 jours, depuis le début, et par classe (membres seulement ; le professeur voit toute sa classe). Un élève peut **ne pas apparaître** dans les classements (il garde ses points). « Points et niveau » peut aussi être masqué du profil public.
- **Boutique :** thèmes, cadres, animations de fond et décorations de profil achetés avec des points ; le serveur refuse un élément non acheté dans la personnalisation du profil.
- **Administration :** correction de points (−5000 à +5000), raison obligatoire, journal d’audit et notification à l’élève.
- Limite honnête : le système rend la triche difficile et visible, il ne la rend pas impossible (par exemple un élève peut laisser une leçon ouverte sans la lire).

## Tableaux de bord et rapports PDF / Excel (v8)

- **Tableau professeur** (`/app/enseignant`, professeurs et administrateurs) : toutes vos classes avec élèves actifs, réussite aux QCM, devoirs rendus, copies à corriger, **élèves à accompagner** avec la raison (inactif 7 jours, moins de 50 % aux QCM sur 30 jours avec 5 réponses au moins, 2 devoirs non rendus), échéances et classes en direct de la semaine, chapitres à réexpliquer. Un professeur ne voit que les classes qu’il enseigne.
- **Rapport de classe** en PDF ou Excel : élèves, devoirs, chapitres à revoir et présence aux classes en direct.
- **Centre de contrôle** (Admin → 🛰️ Centre de contrôle) : comptes et activité (1, 7, 30 jours), courbes sur 30 jours, contenu, éléments à traiter (vidéos, questions non vérifiées, documents en échec, alertes), enseignement, sécurité, assistant IA et santé du système (taille de la base, sauvegardes, version du schéma). **Chiffres agrégés seulement** : ni noms ni contenu de messages. Rapport PDF / Excel.
- Les fichiers sont produits par le serveur (Excel avec `openpyxl`, PDF avec PyMuPDF et la police DejaVu Sans incluse, qui affiche le français et l’arabe). Chaque export est inscrit au journal d’audit. Une valeur qui commence par `=` (par exemple un nom) reste du texte dans Excel, jamais une formule.
- **Mise à jour :** une nouvelle dépendance, `openpyxl`. Lancez `pip install -r requirements.txt` comme indiqué dans « Mise à jour sous Windows ».
