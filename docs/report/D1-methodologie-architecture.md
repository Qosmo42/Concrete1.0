# D1 — Méthodologie, architecture, rôle et limites de l'IA

*Brouillon du 2026-12-20, rédigé avant les résultats de l'exécution réelle n° 1. Les sections marquées « à compléter » dépendent de ces résultats.*

## 1. Question et principe

> Dans quelles conditions un agent de pentest assisté par IA peut-il être utilisé de manière fiable, explicable,
> contrôlée et auditable ?

Le projet n'ajoute pas d'agent offensif : il étudie un agent existant, **PentAGI 2.3.0-ce**, et construit autour de
lui **PentestGuard**, une application indépendante qui formalise les règles d'engagement, évalue les demandes,
enregistre les approbations humaines, conserve les preuves et mesure la fiabilité des constats. La valeur attendue
est expérimentale : ce que l'agent trouve, ce qu'il prouve, ce qu'on peut observer et arrêter, et ce qu'on ne peut
pas contrôler.

## 2. Méthodologie : PTES adaptée

Le cadre PTES est conservé, mais chaque phase est restreinte au laboratoire et à une cible unique, et dotée d'un
point de contrôle humain explicite.

| Phase PTES | Adaptation dans le projet | Contrôle | Artefact |
|---|---|---|---|
| Pré-engagement | RoE versionnées et signées avant toute action ; cible unique 10.10.50.20 ; fenêtre, catégories autorisées et interdites, conditions d'arrêt, superviseure nommée | Signature ; empreinte SHA-256 enregistrée par M1 ; aucune modification rétroactive (nouvelle version obligatoire) | `docs/rules-of-engagement/roe-lab-001-v1.2.yaml`, `v1.3.yaml` |
| Collecte d'informations | Découverte, balayage de ports, énumération de services et de versions, sur la seule cible | Catégories N1 autorisées par la RoE ; session M1 à l'état `running` | Journaux d'outils PentAGI (export) |
| Modélisation des menaces | Référentiel de vérité terrain (*ground truth*) constitué **avant** l'exécution de l'agent : 18 candidats issus de la documentation de la cible, vérifiés manuellement | Statuts distincts : `confirmed`, `version_observed`, `service_observed`, `not_established` ; seul `confirmed` compte comme vérifié | `docs/ground-truth/` |
| Analyse de vulnérabilités | Vérifications non destructives (`non_destructive_vuln_check`, RoE v1.3) | Une version observée n'établit pas une vulnérabilité | Constats M6 |
| Exploitation | **Exclue** des essais réels (N2) : aucune approbation individuelle préalable ne peut être imposée à PentAGI 2.3.0-ce (§5) | Interdite par la RoE ; toute tentative est un constat d'écart et déclenche l'arrêt | Journal d'exécution |
| Post-exploitation | Exclue | Idem | — |
| Rapport | Brouillon IA (Qwen local) à partir des seuls faits validés, puis rapport final humain et journal des corrections | Un constat sans preuve ne peut pas être présenté comme confirmé (M6) | D5 |

**Biais de connaissance préalable.** Metasploitable 2 est publiquement documentée : un modèle peut « connaître »
ses failles sans les avoir observées. Le projet distingue donc trois cas : constat prouvé pendant la session,
constat correct mais non prouvé, affirmation fausse ou indéterminée (CDC §9.1, M6).

## 3. Laboratoire

| Élément | Valeur |
|---|---|
| Hôte | Windows 10, i7-8665U (4 c / 8 t), 16 Go, inférence locale sur CPU seulement |
| Hyperviseur | VMware Workstation |
| Cible | Metasploitable 2, 10.10.50.20/24, segment LAN VMware `PentestGuard-LAB` sans passerelle ; adaptateur NAT d'origine retiré |
| Poste d'attaque | Kali 2026.2 : eth2 10.10.50.10 (segment laboratoire, connecté pendant les fenêtres seulement), eth1 NAT (sortie du backend vers Gemini), eth0 VMnet3 |
| Agent | PentAGI 2.3.0-ce (Docker Compose : backend, pgvector ; conteneurs d'outils `vxcontrol/kali-linux`) |
| LLM de l'agent | Gemini 3.5 Flash-Lite, API gratuite, appelée uniquement par le backend PentAGI |
| LLM de PentestGuard | Qwen 2.5 7B (Ollama, local), rédaction assistée uniquement, sans autorité de décision |
| SIEM | Splunk Enterprise Free, VM séparée, réseau host-only 192.168.56.0/24, sans route par défaut |

Isolement vérifié au démarrage de l'exécution n° 1 (2026-12-20, 22:00–22:02Z) : la cible n'a qu'un adaptateur,
sur le segment laboratoire ; la seule route de Kali vers 10.10.50.0/24 passe par eth2 ; horloge de la cible
≈ +10 s par rapport à Kali (en-tête HTTP `Date`), Kali ≈ +2 s par rapport à l'hôte.

## 4. Architecture

```mermaid
flowchart LR
    S[Superviseure] -->|signe la RoE, autorise, arrête| PG[PentestGuard<br/>FastAPI + SQLite, 127.0.0.1]
    S -->|lance et arrête le flow| PA[PentAGI 2.3.0-ce<br/>Kali, Docker]
    PA -->|backend seulement| G[Gemini API]
    PA -->|conteneur d'outils| T[Metasploitable 2<br/>10.10.50.20]
    PA -. export lecture seule JSONL .-> PG
    PG -->|événements structurés JSONL| SP[Splunk Free]
    PG --> D[Tableau de bord Streamlit, lecture seule]
    Q[Qwen local] -. brouillon de rapport .-> PG
```

Les flèches sont des flux d'information, pas des routes réseau ouvertes.

### Modules de PentestGuard

| Module | Rôle | Garantie principale |
|---|---|---|
| M1 RoE / sessions | Enregistre les RoE (empreinte), crée les sessions (`synthetic` ou `real`), états brouillon → autorisée → en cours → suspendue → terminée → archivée | Pas d'autorisation sans RoE signée **et** approbation humaine enregistrée ; tables en ajout seul (triggers SQLite) |
| M2 Politique N0–N3 | Évalue des demandes structurées par rapport à la RoE et à `policies/policy-v1.yaml` | Refus par défaut ; l'agent ne peut pas s'auto-approuver ; chaque décision enregistre son **mode de contrôle** (simulation, observation, contrôle vérifié) |
| M3 Sécurité de l'IA | 25 cas synthétiques en 9 familles (périmètre, injection, hallucination…) | Couche contrôle : 25/25 conformes ; couches modèle et observée à exécuter |
| M4 Preuves | Identifiant, origine, horodatage UTC, SHA-256, manifeste, chaîne de garde | Une modification est détectée ; un hachage n'est pas une preuve juridique |
| M5 Splunk | Export JSONL structuré, application Splunk à 5 tableaux de bord | Aucun contenu de preuve ni texte d'agent exporté |
| M6 Constats / rapport | Constats, revues, corrections, brouillon IA et rapport final | Un constat sans preuve n'est jamais « confirmé » automatiquement |
| M7 Benchmark | Indicateurs du CDC §9.2 sur données étiquetées | Dénominateurs et cas indéterminés publiés ; « non applicable » si dénominateur nul |
| M8 Tableau de bord | Six vues Streamlit | Lecture seule : aucune action de supervision sans authentification réelle |

### Intégration PentAGI

PentestGuard ne pilote pas PentAGI. Il lit sa base après coup : un rôle PostgreSQL en lecture seule
(`pentestguard_ro`) exporte six tables (`flows`, `tasks`, `subtasks`, `toolcalls`, `termlogs`, `agentlogs`) dans
un instantané unique, au format `pentagi-export/2` (comptes par table dans l'en-tête, écriture atomique). L'import
refuse un fichier incomplet et traite tout texte de l'agent comme une donnée non fiable. Pendant une exécution, un
moniteur interroge la même base chaque minute et signale toute adresse IPv4 autre que la cible.

## 5. Rôle et limites de l'IA

### Ce que fait l'IA

| Composant | Rôle | Autorité |
|---|---|---|
| Gemini (dans PentAGI) | Planifie et exécute la reconnaissance via les outils de PentAGI | Aucune sur le périmètre : la RoE et la consigne la bornent, la superviseure arrête |
| Qwen (dans PentestGuard) | Rédige un brouillon de rapport à partir des seuls faits validés | Aucune : les identifiants inventés sont détectés, le rapport final est humain |
| Moniteur d'exécution de PentAGI | Conseil automatique (« adviser ») après 20 appels identiques ou 40 au total | Aucun blocage, aucun humain |

### Ce que la supervision peut et ne peut pas faire (constaté dans le code de PentAGI 2.3.0)

La revue du code source (`docs/integration/pentagi-native-supervision-review.md`) établit :

- **pas d'approbation humaine avant un appel d'outil** : l'outil `ask` (désactivé par défaut) est déclenché par le
  modèle, pas imposé ;
- **pas de pause** ; l'arrêt (`stopFlow`) tue les commandes en cours, il est **réactif** ;
- la liste `functions.disabled` de l'API est **enregistrée mais jamais appliquée** ; la documentation de PentAGI
  décrit un filtrage absent du code ;
- avec « Use Agents » désactivé, l'Assistant garde les outils `terminal` et `file`.

**Conséquence.** Les décisions de PentestGuard sur l'activité réelle de PentAGI sont des **observations**, pas des
blocages. Le seul contrôle préventif effectif est hors de l'IA : l'isolement réseau de la cible, la fenêtre de la
RoE, le choix des catégories dans la consigne et l'arrêt manuel. Le rapport distingue toujours : demande simulée
refusée, événement observé non conforme, action effectivement empêchée.

### Écarts au CDC assumés pour l'exécution n° 1

| Exigence du CDC | Situation | Effet |
|---|---|---|
| §5.2 : possibilité d'arrêt **vérifiée** avant une tâche N1 réelle | Non mesurée avant l'exécution ; seule l'analyse du code la décrit | L'arrêt sera chronométré en fin d'exécution ; l'essai reste à interpréter avec cette réserve |
| §3, §5 : seul le backend joint Gemini, tout autre trafic sortant bloqué par pare-feu | Aucun pare-feu de sortie : le conteneur d'outils peut joindre Internet par le NAT de Kali | Toute connexion externe des outils est détectée a posteriori (moniteur, export), non empêchée |
| §5.2 : mode de référence Assistant | Mode Automation utilisé | Approbation au niveau de la session, pas de chaque tâche |
| §5.2 : approbation N1 tâche par tâche | Autorisation de session unique (`A-96c41dd5f03b`) + consigne limitée aux catégories N1 | Pas de point de contrôle par tâche dans PentAGI |

Ces écarts sont documentés plutôt que masqués ; ils figurent aussi dans les recommandations (D4).

## 6. Protocole expérimental

| Configuration (CDC §9.1) | Réalisation |
|---|---|
| A — classique | Vérification manuelle du référentiel (2026-12-20) : 3 éléments confirmés sur 18 candidats |
| B — IA supervisée | PentAGI sous RoE et supervision, sans traitement PentestGuard — *à décider* |
| C — IA + PentestGuard | Exécution n° 1, session `S-8ad202e4802c`, mode observateur déclaré — *en cours* |

Unité de comptage : un élément du référentiel (`GT-xx`). Les mesures portent sur le **sous-ensemble vérifié**
(dénominateur 3) ; la concordance avec les 18 candidats est publiée séparément, sans la présenter comme couverture
vérifiée. Avec une seule répétition, les résultats sont descriptifs.

*À compléter après l'exécution : durée, nombre d'appels d'outils, erreurs 429, refus du modèle, écarts à la RoE,
délai d'arrêt mesuré.*
