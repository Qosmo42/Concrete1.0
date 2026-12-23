# Architecture du projet importé

## Architecture technique

Application web React + TanStack Start, servie en développement par Vite sur le port 8080 dans l’environnement Manus actuel. Le rendu SSR et le routage TanStack sont conservés tels qu’importés. Les dépendances et scripts existants sont conservés ; aucune réécriture de la structure applicative n’est introduite pour l’import.

## Données et intégrations

Le projet conserve ses adaptateurs existants pour Supabase, Firebase/Firestore et les services applicatifs. Les secrets ne sont pas copiés depuis le dépôt source. Les appels côté navigateur restent derrière les clients déjà présents dans l’application.

L’espace Cours & Formations distingue la sélection de produits du prochain cours du périmètre de chargement de la liste. La page de liaison est ainsi réouverte à chaque nouvel ajout sans filtrer les cours existants sur la dernière sélection.

## Design existant

Le design importé est la source de vérité : fond sombre, vert d’action centralisé `#00C805`, typographie lisible, contrôles tactiles et règles de navigation déjà définies dans `AGENTS.md` et les styles Mansa. Les composants et tokens existants sont réutilisés sans nouvelle direction visuelle.

## Aperçu

Le serveur de développement est déclaré dans la configuration Webdev avec la commande `pnpm run dev --host 0.0.0.0` et le port runtime 8080 ; le manifeste `public/manus-routes.json` recense les routes applicatives existantes.


## Vue Analytique créateur

La vue `CreatorAnalyticsView` est chargée à la demande dans l’onglet `analytique` de `UserDashboard`. Elle reçoit les transactions et produits déjà filtrés par l’espace actif, conserve l’état réel vide sans données fictives et garde les branches de validation des états de chargement, d’erreur et de maquette strictement internes, sans contrôle exposé aux utilisateurs. Les montants sont normalisés en USD pour les calculs puis reformattés dans la devise de l’espace. Le rendu graphique SVG reste léger, avec infobulle synchronisée au survol/clic, et le journal conserve toutes les lignes via tri et pagination. Les classes Tailwind existantes réutilisent les surfaces sombres et le vert actif `#00C805`, avec une grille responsive et une variante carte pour les lignes mobiles.
