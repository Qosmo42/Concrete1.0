# Maelia — Studio de crochet

Prototype d’application de bureau pour **Linux et Windows**, conçu pour créer des patrons personnalisés, dessiner des grilles et suivre ses ouvrages. L’interface est en français, utilisable hors ligne et aucun compte n’est nécessaire.

> **Maelia est un nom de travail**, modifiable dans `package.json`, `index.html` et `src-tauri/tauri.conf.json`.

## Fonctions incluses

- **Générateur en 3 étapes** : 9 modèles, dimensions, format en ligne ou en cercle, 13 points, échantillon, crochet, fil, couleur et marge de sécurité.
- **Patron visuel automatique** : schéma paginé avec symboles, couleur du fil, légende et rang courant surligné, sans stocker des milliers de cases.
- Calcul des mailles utiles avec respect du multiple du point, du montage initial, des rangs ou tours et d’une estimation de fil/pelotes.
- **Bibliothèque** : recherche, filtres, favoris, instructions, symboles, rangs répétés et conseils.
- **Éditeur de grille en ligne ou en cercle** : tours concentriques cliquables, mailles initiales et augmentations paramétrables, crayon, gomme, remplissage adapté, couleurs, symboles, zoom, annuler/rétablir et légende automatique.
- **Suivi de projet** : rang ou tour actuel, progression, statut et notes.
- **Export PDF** des patrons avec leurs schémas visuels et des grilles, avec dialogue d’enregistrement natif dans Tauri.
- Sauvegarde automatique dans le stockage local de l’application.
- Interface adaptable, polices intégrées et fonctionnement sans CDN.
- Animation d’ouverture avec fondu, jouée uniquement au lancement et désactivée si le système demande de réduire les animations.

## Important : portée des patrons générés

Maelia produit une **base de patron calculée à partir de vos mesures**, pas encore un patron de vêtements complètement abouti.

- Les emmanchures, encolures, augmentations et diminutions des vêtements restent à ajouter.
- Pour un amigurumi, les formes sphériques et les façonnages ne sont pas générés automatiquement.
- Le format **En cercle** produit un tube droit à nombre constant de mailles. Les augmentations et diminutions de façonnage ne sont pas inventées ; le schéma est une représentation indicative de la répétition du point.
- Les fiches de points constituent une base éditoriale à faire relire par une référence en crochet avant publication.
- La quantité de fil est indicative : tension, point, blocage et finitions peuvent la modifier.
- Réalisez toujours un échantillon d’au moins 12 × 12 cm et vérifiez les instructions avant de commencer.

## Technologie

- React 19 + TypeScript + Vite
- Tauri 2 pour la version de bureau
- jsPDF pour les exports
- Vitest pour les tests unitaires
- Playwright pour les parcours de bout en bout

## Démarrer le prototype

Prérequis communs : **Node.js 22 LTS**, **Rust stable** et les dépendances natives de Tauri.

```bash
npm ci
npm run dev        # version web sur http://localhost:1420
npm run tauri dev  # fenêtre de bureau avec rechargement à chaud
```

## Compiler sous Windows 10/11

1. Installez Node.js 22 LTS et Rust via <https://rustup.rs/>.
2. Installez **Visual Studio Build Tools 2022** avec la charge de travail **Développement Desktop en C++** (MSVC et SDK Windows).
3. WebView2 Evergreen est normalement déjà présent sur Windows 10/11 ; sinon installez-le depuis le site de Microsoft.
4. Dans le dossier du projet :

```powershell
npm ci
npm run tauri build
```

Les installateurs sont créés dans :

```text
src-tauri/target/release/bundle/nsis/*.exe
src-tauri/target/release/bundle/msi/*.msi
```

Les binaires de ce prototype ne sont pas signés : Windows SmartScreen peut afficher un avertissement. Pour une distribution publique, il faudra signer les installateurs.

## Compiler sous Linux

### Debian / Ubuntu

```bash
sudo apt update
sudo apt install -y build-essential curl libgtk-3-dev libwebkit2gtk-4.1-dev \
  libayatana-appindicator3-dev librsvg2-dev patchelf
npm ci
npm run tauri build
```

### Fedora / Bazzite

Installez les paquets de développement GTK3, WebKit2GTK 4.1, libappindicator et librsvg dans votre environnement de compilation. Sur un système atomic comme Bazzite, le plus simple est d’utiliser un conteneur **distrobox** ou le workflow GitHub Actions fourni.

Les paquets sont créés dans :

```text
src-tauri/target/release/bundle/appimage/*.AppImage
src-tauri/target/release/bundle/deb/*.deb
```

Rendre l’AppImage exécutable si nécessaire :

```bash
chmod +x src-tauri/target/release/bundle/appimage/*.AppImage
```

Pour installer l’AppImage avec son icône dans le menu et sur le Bureau :

```bash
./scripts/install-linux.sh
```

Le script installe l’application dans `~/.local/share/maelia`, crée `~/.local/share/applications/maelia.desktop` et place un lanceur dans le dossier Bureau XDG. Sous GNOME, ajoutez ensuite `maelia.desktop` aux favoris pour conserver l’icône dans la barre.

Sur les configurations où le rendu DMA-BUF de WebKitGTK laisse la fenêtre invisible, le lanceur définit `WEBKIT_DISABLE_DMABUF_RENDERER=1`. Ce réglage a été validé sous GNOME/Wayland tout en conservant la composition nécessaire à l’animation d’ouverture.

**La compilation Windows doit être effectuée sous Windows ou sur une CI Windows** : elle n’est pas produite par une compilation croisée depuis Linux.

## Produire les deux installateurs avec GitHub Actions

1. Publiez ce dossier dans un dépôt GitHub.
2. Ouvrez **Actions → Compilation Linux et Windows → Run workflow**.
3. Récupérez les artefacts `maelia-linux` et `maelia-windows` à la fin des deux jobs.

Un tag `v*` déclenche également la compilation. Le workflow installe les dépendances Linux, exécute les tests unitaires et compile sur `ubuntu-22.04` et `windows-latest`.

## Tests

```bash
npm test           # calculs, projets, utilitaires et signatures PDF
npm run build      # typage TypeScript + build de production

# Une seule fois, pour installer le navigateur de test :
npx playwright install chromium
npm run test:e2e   # création, PDF, favoris, grille, persistance et mobile
```

Les tests Playwright démarrent automatiquement le serveur Vite s’il n’est pas déjà actif.

## Données et confidentialité

- Les projets, grilles et favoris sont enregistrés dans `localStorage` sous la clé `maelia:data:v1`.
- Aucune donnée n’est envoyée à un serveur par l’application.
- Effacer les données du site/de l’application réinitialise les projets : pensez à exporter vos patrons importants en PDF.
- La synchronisation cloud et l’export/restauration JSON ne sont pas encore inclus dans ce prototype.
- Les exports PDF natifs n’autorisent l’écriture que sur le fichier choisi dans le dialogue de sauvegarde.

## Structure

```text
src/
  components/       interface commune, navigation, cartes et fenêtres
  data/             points et modèles de projets
  lib/              calculs, stockage, contexte et PDF
  pages/            tableau de bord, générateur, projets, grille et bibliothèque
  test/             tests unitaires
e2e/                parcours Playwright
src-tauri/         configuration native, permissions et icônes
.github/workflows/  compilation Linux et Windows
```

## Vérifications réalisées dans l’environnement de développement

- Compilation TypeScript et build Vite de production.
- 22 tests unitaires, dont les calculs de référence, les schémas visuels paginés, les tours circulaires et les signatures `%PDF`.
- 9 scénarios Playwright : animation d’ouverture et mode réduit, création/suivi/export/persistance de patrons visuels en ligne et en cercle, bibliothèque, grilles et petit écran.
- Compilation native Tauri et génération de l’AppImage Linux dans un conteneur Fedora.
- Installation de l’AppImage, validation des fichiers `.desktop` et lancement réel depuis le raccourci Bureau avec `gio launch` sous GNOME/Wayland.
- Ajout de `maelia.desktop` aux favoris GNOME et vérification de la visibilité de l’icône.
