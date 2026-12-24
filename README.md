# MilesMax

Extension Chrome qui te dit, sur chaque site marchand, quelle carte (Revolut ou American Express) rapporte le plus de miles, en tenant compte des boosts RevPoints de la section Magasins, des offres Amex et de Revolut Pay.

## Fonctionnalités

- Classement des cartes en miles pour le site ouvert (badge `REV` / `AMX`, `+` si une offre est active).
- Barèmes Revolut (Standard → Ultra) et Amex France (Membership Rewards, Air France KLM).
- Offres de la section Magasins de Revolut, exprimées en multiplicateur de la formule (fichier `offres.json` local ou flux distant, non publié dans ce dépôt).
- Détection du bouton Revolut Pay (bonus x2 minimum).
- Bandeau sur les pages de paiement, ajout d'offres à la main, flux d'offres distant (JSON).
- Avertissement sur les frais de change.

## Installer en local

1. `chrome://extensions` → activer le **Mode développeur**.
2. **Charger l'extension non empaquetée** → choisir ce dossier.

## Tests

```
npm test
```

## Mettre à jour les offres Revolut

Voir [`outils/LISEZMOI.md`](outils/LISEZMOI.md) : un enregistrement d'écran de la section Magasins est lu automatiquement et transformé en `offres.json`.

La base d'offres n'est pas publiée. Sans `offres.json`, l'extension fonctionne avec les taux de base, les offres ajoutées à la main et la détection de Revolut Pay. Pour tester, copie `tests/fixtures/offres-exemple.json` en `offres.json` à la racine.

## Structure

```
manifest.json        Manifest V3
src/engine.js        Calcul et classement (sans dépendance au navigateur, testé)
src/cards.js         Barèmes des cartes et réglages par défaut
src/content.js       Détection : devise, logo Amex, Revolut Pay, page de paiement
src/background.js    Badge, flux d'offres, messages
src/storage.js       Réglages, offres perso, offres intégrées et flux distant
popup/, options/     Interface
offres.json          Offres Revolut Magasins (local, ignoré par git)
outils/              Lecture automatique des captures / vidéos de l'appli Revolut
tests/               Tests du moteur (offres fictives dans tests/fixtures)
```

## Avertissement

Estimations indicatives. Les taux et offres changent souvent et peuvent être personnalisés : vérifie toujours dans l'appli de ta carte avant de payer.

## Licence

[PolyForm Noncommercial 1.0.0](LICENSE) : utilisation, modification et partage libres pour un usage non commercial. Pour un usage commercial, contacte l'auteur.

## Contribuer

Les contributions sont les bienvenues : voir [CONTRIBUTING.md](CONTRIBUTING.md). Chaque contributeur signe l'[accord de contribution](CLA.md), demandé automatiquement sur la première pull request.
