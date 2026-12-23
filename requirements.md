# Exigences d’import

- Importer le dépôt GitHub Interface Innovation Hub dans le projet Webdev.
- Conserver le fonctionnement, le design, les routes et les composants existants.
- Ne pas copier les fichiers d’environnement ou secrets du dépôt source.
- Rendre l’application accessible dans l’aperçu Webdev.
- Vérifier que le hostname d’aperçu courant est autorisé par Vite.
- Maintenir `public/manus-routes.json` comme manifeste des routes applicatives.
- Sur la communauté « Hustler flow », ne rendre le conteneur de bannière que si une bannière existe ; sans bannière, aucun espace ou placeholder ne doit rester et l’accès à la modale de personnalisation doit rester disponible.
- Ne rendre l’onglet et la section « Avis » que lorsqu’au moins un avis existe, sans état vide ni séparateur résiduel.
- Préserver la charte Mansa existante : fonds sombres, bordures uniformes, vert actif `#00C805` et aucun compteur numérique ajouté.
- Ne jamais produire de diagnostic rapide, spéculatif ou hors sujet ; vérifier le parcours exact qui échoue et distinguer le chargement initial de la page des onglets ou fonctionnalités secondaires avant toute conclusion.
- Dans « Cours & Formations », chaque clic sur « Ajouter un cours » doit ouvrir la page existante « Lier Cours & Vidéos à un produit » avant le formulaire de création.
- La sélection d’un ou plusieurs produits confirme le rattachement du nouveau cours uniquement ; les cours déjà existants des autres produits restent visibles et le nouveau cours apparaît immédiatement sous chaque produit sélectionné.


## Page Analytique de l’espace créateur

- Les états de chargement, d’erreur et de structure graphique sont gérés en interne ; aucun sélecteur de simulation ni libellé de maquette n’est exposé aux utilisateurs.
- Les filtres couvrent les périodes 7j, 30j, 90j, 12m, Tout et une plage personnalisée, ainsi que le type d’offre et le produit ; la réinitialisation n’apparaît que lorsqu’un filtre est actif.
- Les KPI utilisent « — » lorsqu’aucune mesure confirmée n’existe et ne montrent une comparaison temporelle que lorsqu’une période précédente est disponible.
- Les graphiques, classements produits/catégories, répartitions géographiques et journal utilisent uniquement les ventes confirmées ; les origines absentes sont regroupées sous « Non renseigné ».
- Le journal des ventes est triable et paginé sans limite visible à 50 lignes. Sur mobile et tablette, les filtres restent accessibles et les lignes du journal deviennent des cartes empilées.
