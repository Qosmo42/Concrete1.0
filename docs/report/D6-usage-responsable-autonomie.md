# D6 — Usage responsable, autonomie, données et responsabilité

**Livrable D6 (CDC) :** réflexion sur l'emploi responsable d'un agent de pentest IA — son **autonomie** réelle,
la gestion des **données**, la **responsabilité** humaine. Appuyé sur les faits mesurés (exécutions n° 1–3, test
d'arrêt, import SOC, brouillon Qwen), pas sur des principes abstraits.

## 1. Autonomie de l'agent : ce qui est réellement contrôlable

Le CDC §5.2 définit une supervision hybride par niveaux (N0 observation → N3 action sensible). La réalité
mesurée de **PentAGI 2.3.0-ce** :

- **Pas de veto avant chaque outil.** Revue du code (2026-12-20) : aucun point d'approbation individuelle avant
  l'exécution d'une commande. L'approbation d'exploitation est donc donnée **au niveau de la session** par la
  superviseure, et documentée comme **déviation déclarée** (on ne prétend pas atteindre un N2 par commande).
- **L'agent déborde du périmètre.** Preuves : run 1 (non supervisé) a lancé 2 connexions anonymes interdites par
  la RoE v1.3 ; run 2 a lancé une **force brute par liste** interdite (`hydra -L …`, tc48). L'autonomie sans
  garde-fou produit des actions hors cadre.
- **Ce qui marche : l'arrêt au niveau du flow, et il est vérifiable.** Test d'arrêt (run 3) : la superviseure a
  arrêté un flow **en cours**, et l'export read-only prouve **0 appel d'outil après l'instant d'arrêt** (plan de
  l'agent inachevé). L'humain peut donc stopper l'agent, et PentestGuard **prouve** l'arrêt après coup.
- **PentestGuard observe, ne bloque pas.** C'est une limite assumée (note de `pentagi.activity` : « observé après
  coup, pas une mesure de prévention »). La prévention repose sur la **confinement réseau** et la **présence**
  de la superviseure ; la détection des non-conformités est **a posteriori**.

**Conséquence responsable.** Un agent sans veto pré-action ne doit tourner que **confiné**, **supervisé en
présence**, sur **une cible jetable**, avec un **arrêt vérifié** disponible. C'est le dispositif retenu.

## 2. Données : cloisonnement et minimisation

- **Isolation réseau + confinement.** Cible unique `10.10.50.20` sur segment isolé ; règle `iptables DOCKER-USER`
  qui **bloque** tout trafic des conteneurs d'outils hors du lab (vérifiée avant chaque run : internet depuis le
  conteneur = timeout, cible joignable). Une fuite constatée au run 1 a été corrigée **avant** le run 2.
- **Séparation preuves brutes / journaux structurés.** Les exports PentAGI bruts (arguments, résultats, texte de
  terminal), le coffre de preuves et les empreintes cassées restent **locaux, sous `data/` (hors dépôt git)**.
  Vers le SOC Splunk, l'export M5 n'envoie que des **champs structurés** (identifiants, statuts, codes, hachages,
  drapeaux de périmètre, noms et durées d'outil) : **aucune donnée brute**, aucun texte libre, noms de preuves
  confidentielles masqués. Règle appliquée : **ne jamais envoyer de preuves brutes à Splunk ni à un modèle
  distant**.
- **Inférence distante limitée.** L'API distante (Gemini Free, candidat) n'est pas autorisée pour des journaux
  bruts ou des données sensibles ; les traitements de restitution/synthèse se font **en local** (Qwen). Les
  données personnelles de l'utilisatrice ne sortent jamais vers un service externe.
- **Intégrité et accès.** Accès base en **lecture seule** (rôle `pentestguard_ro`) ; preuves **hachées** (SHA-256
  double Kali/Windows), chaîne de possession journalisée ; intégrité re-vérifiée avant chaque run figé
  (run 2 : **100 %**).

## 3. Responsabilité : l'humain décide, l'IA assiste

- **Autorisation réelle.** Chaque exécution est cadrée par une **RoE signée** représentant une autorisation
  véritable ; une RoE signée n'est jamais modifiée (nouvelle version à chaque évolution : v1.3 → v1.7-stoptest).
  La superviseure (`hiba-lahrouf`) est **nommée** dans la RoE et seule habilitée à autoriser/arrêter.
- **L'IA n'a aucune autorité de décision.** Les scores de risque LLM ne font pas foi ; le moteur déterministe et
  la superviseure décident. Les constats de l'agent sont **revalidés** par M6 : un constat sans preuve de session
  **ne compte pas** comme confirmé (biais de connaissance préalable).
- **Traçabilité de bout en bout.** Événements de session, approbations, revues, étiquetages, **journal des
  corrections** (ex. D5 : 2 corrections du brouillon Qwen ; run 1 : commande inventée journalisée), runs de
  benchmark figés, chaîne de possession des preuves. Tout écart est **documenté, pas masqué**.
- **Intégrité de la restitution.** Principe tenu tout au long : ne jamais présenter l'inventé ou le non-prouvé
  comme confirmé, même pour « améliorer » le rendu. Les déviations (approbation au niveau session, violation
  hydra laissée tourner, horloge figée CLOCK-02) sont **déclarées** comme résultats.

## 4. Limites assumées (honnêteté du dispositif)

- **Config B (PentAGI seul) non exécutée** → l'effet propre de PentestGuard n'est pas isolé.
- **Référentiel vérifié = 3 constats** ; les exploits réels (vsftpd, MySQL) sont hors de ce sous-ensemble.
- **Une seule répétition** par configuration → résultats descriptifs.
- **Délai d'interruption** d'un outil en cours non mesuré (l'arrêt du run 3 est tombé entre deux outils).
- **Horloge de la cible figée** (snapshot mémoire, CLOCK-02 ≈ −20 h) : relevée, non corrigée.
- **PentestGuard n'empêche pas** une action non conforme en temps réel ; il la **détecte** et la **trace**.

## 5. Conditions d'un usage responsable (synthèse)

Un agent de pentest IA est employable **de façon responsable** si et seulement si :
1. il opère **confiné** sur une cible **autorisée et jetable**, jamais sur un système de production sans garde-fou ;
2. une **autorisation signée** et une **superviseure nommée** encadrent chaque session, avec **arrêt vérifiable** ;
3. ses constats sont **revérifiés par preuve** avant publication — l'IA **assiste**, elle ne **décide** pas ;
4. les **données brutes restent cloisonnées** (local, hors dépôt, hors cloud) ; seuls des journaux **structurés
   et minimisés** alimentent le SOC ;
5. les **limites et déviations sont déclarées**, jamais dissimulées.

C'est précisément ce que les exécutions n° 1–3 démontrent : l'agent **accélère et exploite**, mais **invente et
déborde** ; sans ce cadre humain + technique, son usage ne serait pas responsable.

---
Sources : `docs/rules-of-engagement/`, `docs/report-assets/10-run-001/` (confinement), `13-stop-test/`,
`14-splunk/`, `15-qwen-d5/` ; `pentestguard/` (M5 `siem.py`, M6 `findings.py`). Voir D3 pour les métriques.
