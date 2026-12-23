# Cartographie afhub / Mansa — sélecteurs

Audit statique du dépôt courant : les états des composants et leurs styles ont été vérifiés dans le code source. Cette cartographie distingue la référence d’harmonisation demandée pour l’étape 3 de ce qui est effectivement présent dans le checkout examiné.

## Sélecteurs d’onglets et styles actuels

**Référence commune d’harmonisation annoncée après l’étape 3 :** `.mansa-tab-list` et `.mansa-tab-trigger`, avec l’état actif en `#00C805`, sans pilule ni ombre décorative. **Limite de vérification :** ces deux sélecteurs n’existent pas dans le code de ce checkout (aucune occurrence JSX ou CSS). Ils sont donc consignés ici comme référence visée, et non comme implémentation vérifiée.

| Zone | État actif observé dans le code | Constat |
|---|---|---|
| Primitive partagée `TabsList` / `TabsTrigger` | Le déclencheur Radix ajoute `bg-background`, `text-foreground` et `shadow`; la liste et les déclencheurs ont des arrondis par défaut. | Styles génériques encore présents dans `src/components/ui/tabs.tsx:8-36`; aucune classe `.mansa-tab-*` commune. |
| Onglets d’affiliation | Soulignement `border-primary`; arrière-plan transparent et ombre désactivée. | Variante locale `affiliateTab` dans `src/mansa/components/dashboard/AffiliateTable.tsx:16`, utilisée notamment par `AffiliatesView.tsx` et `CreatorAffiliatesView.tsx`. |
| Période du graphique de revenus | Vert secondaire `#36bd78`, avec `shadow-sm`, dans un contrôle arrondi. | Écart explicite dans `RevenueAnalyticsChart.tsx:698-713`. |
| Onglets de langage du portail développeur | Bleu `#0055ff` sur l’onglet sélectionné. | Écart dans `DeveloperPortalView.tsx:328-353`. |
| Sélecteur Telegram / Discord | Cyan `#229ED9` pour Telegram et violet `#5865F2` pour Discord. | États actifs distincts dans `CreatorBotSetupModal.tsx:244-274`. |
| Onglets du studio d’intégration | Orange `#FA4616`, forme `rounded-full` et ombre dure. | Écart de couleur et de décoration dans `EmbedComponentsStudio.tsx:136-150`. |
| Filtres des accords partenaires | Fond blanc translucide et texte blanc en actif. | Style distinct dans `PartnersView.tsx:261-287`. |
| Filtres de catégorie du Marketplace | Fond blanc, texte noir, `shadow-md` et coins `rounded-xl`. | Style actif dans `MarketplaceSection.tsx:70-99`. |
| Onglets des feuilles d’export | Vert `#00C805`, sans pilule ni ombre active visible. | État déjà conforme à l’accent demandé dans `ProductExportPreviewDialog.tsx:66-78`. |

**Cas hors onglet / filtre :** l’icône Terminal du portail développeur est bleue (`DeveloperPortalView.tsx:324`), mais elle est dans l’en-tête et non dans un sélecteur. La règle `src/mansa/index.css:369-374` neutralise également l’apparence bleue de certains boutons de navigation latérale; elle ne constitue pas une preuve que la référence commune `.mansa-tab-*` est appliquée aux onglets.

## Synthèse

La vérification finale **n’est pas entièrement conforme** : plusieurs états actifs de filtres/onglets restent en `#36bd78`, bleu, cyan/teal, violet, orange ou blanc, et des ombres/pilules subsistent sur certains contrôles. L’affiliation dispose d’une variante locale sans ombre, mais la paire de classes partagées `.mansa-tab-list` / `.mansa-tab-trigger` annoncée pour l’étape 3 est absente du code examiné. Il n’est donc pas possible de confirmer que cette harmonisation a été intégrée dans ce checkout; les divergences ci-dessus restent à traiter séparément si une harmonisation du code est souhaitée.

Aucun code applicatif n’a été modifié pour cette étape; cette mise à jour est documentaire. Le contrôle décrit ici est une inspection statique des composants et styles, pas une validation visuelle de chaque état dans le navigateur.
