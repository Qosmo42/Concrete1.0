# Portfolio de Tokinirina Jean Robert

Le site utilise React, Vite et Tailwind CSS. Utiliser Node.js 22.12 ou une version 22 plus récente.

## Démarrage

Décompresser le projet dans un nouveau dossier, ouvrir le terminal dans Portfolio et exécuter les commandes suivantes.

```bash
npm ci
npm run dev
```

Pour vérifier puis prévisualiser la version de production, exécuter les commandes suivantes.

```bash
npm run lint
npm run build
npm run preview
```

Le dossier dist contient une version compilée prête à servir par HTTP. Pour une prévisualisation sans Node.js, exécuter `python3 -m http.server 8000 --directory dist` et ouvrir http://localhost:8000.

## Personnalisation

- Textes dans src/i18n/locales/fr.json et en.json
- Composants, coordonnées et galeries dans src/App.jsx
- Couleurs et mise en page dans src/index.css
- CV dans public/CV_Tokinirina_Reseaux.pdf
- Attestations dans public/certificates

Après chaque modification, relancer npm run build avant de mettre en ligne le contenu de dist. Vérifier les informations personnelles des PDF et captures avant publication. Le contact ouvre le logiciel de messagerie ou le téléphone du visiteur.
