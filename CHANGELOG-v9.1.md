# SVT AI v9.1 — Rapport des changements

Date : 8 décembre 2026 · Base : v9.0 · Même technique (Flask + SQLite + React/Vite). Aucune fonction supprimée.

| Vérification | Résultat |
|---|---|
| Tests backend (`pytest`) | **218 / 218** (207 d’origine + 11 nouveaux) |
| Inventaire des routes (`flask --app app security-audit`) | **292 routes API** : 256 protégées, 36 publiques justifiées, **0 à vérifier** |
| Navigateur (Chrome réel) | 39 pages × téléphone / tablette / PC, plus arabe (RTL) et admin : **0 erreur JavaScript, 0 débordement horizontal** |
| Appels | 2 personnes, vraies caméras simulées PC ↔ téléphone, 4:3 et carré |
| Base de données | Migrations additives m19 et m20 (2 colonnes + 1 nouvelle table), sauvegarde automatique avant migration |

## 1. Appel vidéo (style messagerie mobile)
- Les deux caméras toujours **entières** (jamais zoomées ni coupées) : la disposition côte à côte ou empilée est calculée selon le format réel de chaque vidéo et la taille de l’écran.
- Mode **vignette** (PiP) : touchez pour inverser, glissez pour la coller dans un coin.
- Barre de contrôle compacte : caméra, micro, retourner la caméra, ⋯ (disposition, partage d’écran, tableau, qualité), raccrocher.
- Caméra coupée chez l’autre : son avatar s’affiche au lieu d’un écran noir.
- Écran d’appel entrant, vue audio, appel réduit en pastille.

## 2. Messagerie (style messagerie mobile)
- Liste + conversation côte à côte sur PC, plein écran sur téléphone.
- Bulles avec pointe, ✓ envoyé / ✓✓ bleu lu, séparateurs de jours, bouton « descendre » avec compteur, appui long = menu.
- **Fonds d’écran** : 9 motifs originaux + **votre propre image** (privée, ré-encodée) + **assombrissement** réglable pour garder le texte lisible, couleur des bulles, « appliquer à toutes les conversations ».
- Filtres Toutes / Non lues / Groupes, cartes d’appel avec « Rappeler ».

## 3. Tout le site
- Couche de design commune (`styles/refresh.css`) : boutons, cartes, champs, onglets, fenêtres (en feuille du bas sur téléphone), barre du haut avec icônes.
- **Bug corrigé** : le thème clair était cassé en v9.0 (les couleurs du site écrasaient le fond clair).
- Admin sur téléphone : onglets sur une ligne qui défile, en-tête compact, tableaux qui défilent dans leur carte.

## 4. Nouveaux outils gratuits (2BAC SVT)
| Outil | Où | Service gratuit | Clé ? |
|---|---|---|---|
| **Assistant vocal** : dicter la question, « Mode vocal » (envoi automatique + réponse lue à voix haute), bouton « Écouter » sur chaque réponse | Assistant | Voix du navigateur (Web Speech) | Non |
| **Séismes en direct** : carte mondiale, couleur = profondeur, coupe des foyers (plan de Benioff) pour Andes, Japon, Indonésie, zooms Maroc et Himalaya | Atelier scientifique → Outils géologiques | USGS | Non |
| **Molécules 3D** : ADN, nucléosome, ARNt, EcoRI + ADN, hémoglobine, hémoglobine S (drépanocytose), myosine, actine, anticorps, myoglobine, ou n’importe quel code PDB | Atelier → Outils biologiques | RCSB Protein Data Bank | Non |
| **Wikipédia** fr / ar dans le dictionnaire (bouton « Wiki » + recherche libre) | Dictionnaire | Wikipédia | Non |
| **Créateur d’images IA** : 4 styles, galerie privée, téléchargement, 15 images / jour / élève | Atelier → Outils de travail | Cloudflare Workers AI (FLUX) ou Pollinations | Facultative |

Le navigateur ne parle jamais à ces services : c’est le serveur qui les appelle, avec cache (la CSP reste stricte, les IP des élèves ne sont pas transmises, et la dernière réponse reste affichée si un service tombe).

### Réglages `.env` (tous facultatifs)
```
SCIENCE_APIS_ENABLED=1          # 0 = désactive séismes / molécules / Wikipédia / images
IMAGE_GEN_PROVIDER=auto         # auto | cloudflare | pollinations | off
CLOUDFLARE_ACCOUNT_ID=          # recommandé : plus rapide, quota gratuit quotidien
CLOUDFLARE_API_TOKEN=           # dash.cloudflare.com → AI → Workers AI → Use REST API
POLLINATIONS_TOKEN=             # facultatif (auth.pollinations.ai) : enlève l’attente de 15 s
IMAGE_GEN_DAILY_LIMIT=15
```
Sans clé Cloudflare, les images passent par Pollinations en anonyme : une image toutes les ~15 s pour tout le serveur.

**v9.1.1** : en mode `auto`, si Cloudflare refuse (clé ou Account ID faux, quota du jour, panne), l’image est créée automatiquement avec Pollinations. Les professeurs et admins voient la cause exacte (ex. « HTTP 403 10000: Authentication error ») ; elle est aussi écrite dans le journal du serveur. Les espaces et guillemets copiés par erreur dans `.env` sont ignorés. Avec `IMAGE_GEN_PROVIDER=cloudflare`, pas de secours : un message clair indique le problème de clé.

## 5. À savoir (honnêtement)
- Ces services externes n’étaient **pas joignables depuis l’environnement de test** : le code est testé avec des réponses simulées (9 tests automatiques + captures), pas contre les vrais serveurs. Faites un essai réel après le déploiement.
- **PythonAnywhere gratuit** n’autorise que certains sites en sortie : vérifiez que `earthquake.usgs.gov`, `files.rcsb.org`, `*.wikipedia.org`, `upload.wikimedia.org`, `api.cloudflare.com` ou `image.pollinations.ai` sont sur leur liste. Hugging Face, Fly et un VPS n’ont pas cette limite.
- Dictée vocale : Chrome / Edge / Android envoient l’audio au service vocal de Google ou Microsoft, Safari à Apple ; Firefox ne la propose pas (le bouton est alors masqué). La lecture à voix haute marche partout.
- Les images IA peuvent contenir des erreurs scientifiques ; un filtre simple refuse les demandes inadaptées à un site scolaire.

## Fichiers principaux
- Backend : `backend/api/sciences.py`, `backend/services/science.py`, `backend/models.py` (`GeneratedImage`, champs fonds d’écran), `backend/migrations.py` (m19, m20), `backend/api/messages.py` (fonds d’écran), `backend/api/users.py` (suppression des images privées avec le compte).
- Frontend : `components/CallPanel.jsx` + `call.css`, `pages/Messages.jsx` + `messages.css`, `components/chat/ChatExtras.jsx`, `styles/refresh.css`, `pages/atelier/{Quakes,Molecules,ImageCreator}.jsx` + `sciences.css`, `three/PdbViewer.jsx`, `lib/pdb.js`, `lib/speech.js`, `pages/Assistant.jsx`, `components/WikiCard.jsx`.
- Tests : `tests/test_chat_wallpaper.py`, `tests/test_sciences.py`.
- Captures : `svt-ai-screenshots/v9.1/`.
