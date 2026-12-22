# PentAGI 2.3.0-ce : supervision native, d'après le code source (2026-12-20)

**Nature :** revue du code source, en lecture seule. Aucun flow lancé, aucune configuration modifiée, aucun
conteneur démarré. Ce n'est ni un test d'exécution ni une mesure de benchmark.

**Source :** dépôt public `vxcontrol/pentagi`, étiquette `v2.3.0`, commit
`bfe9bf15a5748c71d265cad6c1ef8eab293ce98b` (2026-12-05). Les références `fichier:ligne` ci-dessous visent cette
révision (`backend/`). Bibliothèque de configuration : `caarlos0/env` v10.0.0, lue à son étiquette.

**Limite de correspondance :** l'instance installée annonce 2.3.0-ce ; rien ici ne prouve que son image a été
construite depuis ce commit précis. À vérifier sur Kali, en lecture seule : étiquettes et empreinte de l'image
(`sudo docker image inspect` sur l'image du service `pentagi`).

## Observé dans l'interface (déclaré par l'opérateur)

Paramètres : Account, Providers, Prompts, API Tokens. Flows : modes Automation et Assistant ; l'Assistant a un
interrupteur « Use Agents », désactivé par défaut. Menu avancé : Templates, Resources. Aucune interface
d'approbation humaine action par action. Les six variables `EXECUTION_MONITOR_*` et de limites d'agent sont
vides dans l'environnement. Le conteneur `pentagi` : `Privileged=false`, mais monte `/var/run/docker.sock`.

## 1. Valeurs effectives par défaut

`docker-compose.yml` transmet ces variables sous la forme `${VAR:-}` : elles arrivent **définies mais vides**.
Dans `caarlos0/env` v10.0.0, une variable définie et vide prend sa valeur `envDefault` (`env.go:418`). Valeurs
effectives (`pkg/config/config.go`) :

| Variable | Effective | Effet réel |
|---|---|---|
| `EXECUTION_MONITOR_ENABLED` | `true` (l. 312) | Au-delà des seuils, une question est posée au **modèle « adviser »** (« mentor ») ; sa réponse est réinjectée (`pkg/providers/performers.go:945–965`). Aucune action n'est bloquée, aucun humain n'intervient. |
| `EXECUTION_MONITOR_SAME_TOOL_LIMIT` / `_TOTAL_TOOL_LIMIT` | 20 / 40 | Seuils de déclenchement de ce conseil (`helpers.go:193`). |
| `MAX_GENERAL_AGENT_TOOL_CALLS` / `MAX_LIMITED_AGENT_TOOL_CALLS` | 100 / 20 | Nombre maximal d'itérations d'une chaîne d'agent ; au-delà, la chaîne échoue en erreur (`performer.go:101–122`). Un plafond, pas une approbation. |
| `ASK_USER` | `false` (l. 25) | Voir §2. |
| `ASSISTANT_USE_AGENTS` | `false` (l. 265) | Valeur initiale de l'interrupteur « Use Agents ». |

## 2. Approbation humaine avant exécution d'un outil

**Non prise en charge.** Aucun mécanisme ne suspend un appel d'outil en attente d'une décision humaine : l'exécuteur
enregistre l'appel puis appelle directement le gestionnaire (`pkg/tools/executor.go:283–375`). Le seul point
d'interaction est l'outil barrière `ask` (`ASK_USER=true`, `tools.go:1068–1072`) : c'est **le modèle** qui décide
de poser une question, le flow passe alors en attente jusqu'à une réponse (`provider.go:911–923`,
`PutInputToAgentChain`). Ce n'est pas un contrôle préalable des actions : rien n'oblige l'agent à demander avant
d'agir.

## 3. Arrêt, pause, reprise

- **Pas de pause.** Les mutations GraphQL sont `stopFlow`, `finishFlow`, `deleteFlow`, `putUserInput`,
  `stopAssistant`, `callAssistant` (`pkg/graph/schema.graphqls:1077–1088`).
- **`stopFlow`** (`pkg/controller/flow.go:941–968`) : annule l'exécution de la tâche en cours, arrête les rapports,
  puis envoie `TERM` puis `KILL` aux commandes restant dans le conteneur terminal **principal** du flow
  (`killFlowCommands`, `pkg/docker/client.go:767–792`). Délai maximal d'attente, puis nouvelle tentative. Le flow
  passe ensuite à `waiting` (`settleRows`, l. 970–992) : il n'est pas détruit.
- **Reprise** : `putUserInput` sur un flow en attente relance le travail à partir d'une nouvelle consigne.
- **`finishFlow`** : clôture et démontage (conteneurs).
- L'arrêt est **réactif** : il interrompt ce qui tourne, il n'empêche pas une action déjà exécutée.

## 4. L'« API Functions » peut-elle imposer une liste d'outils ?

**Non, dans le code de la v2.3.0.** L'objet `functions` (`token`, `disabled`, `functions`) est accepté par l'API
REST de création de flow et d'assistant (`pkg/server/models/flows.go:88`, `assistants.go:90`), validé, enregistré
en base (colonne `flows.functions`), puis passé à l'exécuteur d'outils (`tools.go:395`, `SetFunctions` l. 443–444).
**Aucun code ne le relit** : ni `Disabled` ni les fonctions externes ne sont consultés lors de la construction des
listes d'outils (`GetPrimaryExecutor`, `GetAssistantExecutor`…), qui ajoutent leurs outils sans condition sur cet
objet. La documentation du dépôt (`backend/docs/config.md:1503–1570`) décrit un filtrage qui n'existe pas dans
cette révision. La création par l'interface (GraphQL `createFlow`, `createAssistant`) n'a même pas de paramètre
`functions`.

## 5. Restrictions appliquées côté serveur ?

Les seules restrictions appliquées côté serveur sont structurelles : la liste d'outils fixée par type d'agent, les
plafonds d'itérations (§1), l'interrupteur Use Agents (§7) et les capacités du conteneur (§6). Il n'existe pas de
liste d'autorisation configurable, ni de filtrage des commandes ou des cibles : l'outil `terminal` exécute ce que
le modèle écrit dans le conteneur.

## 6. Isolement des conteneurs d'exécution

- Conteneur « worker » (`pkg/docker/worker_spec.go`) : non privilégié, `CapDrop: ALL` puis liste explicite
  rajoutée : `CHOWN, DAC_OVERRIDE, FSETID, FOWNER, NET_RAW, SETGID, SETUID, SETFCAP, SETPCAP, NET_BIND_SERVICE,
  SYS_CHROOT, KILL, AUDIT_WRITE, SYS_PTRACE` ; `NET_ADMIN` seulement si `DOCKER_NET_ADMIN=true` (défaut `false`).
  `NET_RAW` permet les scans en paquets bruts.
- Limite de 2 048 processus (`client.go:379`), journaux limités, répertoire de travail du flow monté depuis l'hôte.
- Réseau : `DOCKER_NETWORK` (sans défaut) ; vide, le conteneur rejoint le réseau Docker par défaut, avec la sortie
  NAT de Kali : il atteint **tout ce que Kali peut router**, y compris le segment PentestGuard-LAB quand eth2 est
  connecté, et Internet. `DOCKER_NETWORK=host` donne directement la pile réseau de Kali.
- Ports : des ports du conteneur principal sont publiés sur l'hôte à partir de 28000, sur
  `DOCKER_PUBLIC_IP` (défaut `0.0.0.0` : toutes les interfaces de Kali) (`client.go:400–425`).
- Socket Docker : transmis au worker seulement si `DOCKER_INSIDE=true` (défaut `false`, `client.go:221–243`).
  Le conteneur `pentagi` lui-même monte `/var/run/docker.sock` et tourne en `root:root` : il contrôle le démon
  Docker de Kali, ce qui équivaut à un accès root sur Kali en cas de compromission du backend.

## 7. L'activité de l'Assistant est-elle captée par l'import en six tables ?

**Partiellement.**

- Captés : les appels d'outils de l'Assistant vont dans `toolcalls` (même exécuteur, `executor.go:330`, avec
  `flow_id` et tâche/sous-tâche vides) et les commandes terminal dans `termlogs` ; l'import les accepte déjà.
- **Non captés** : la conversation (consignes et réponses) est dans `assistantlogs`, les réglages de chaque
  assistant (`use_agents`, `functions`, statut, modèle) dans `assistants`
  (`migrations/sql/20250331_200137_assistant_mode.sql:107–150`). Pour un test « texte seul », c'est l'essentiel de
  la preuve.
- Autres tables d'activité non exportées : `msglogs` (journal des messages d'un flow), `searchlogs`,
  `vecstorelogs`, `screenshots` (navigateur), `containers`, `msgchains`.
- Avec Use Agents désactivé, l'Assistant **garde** les outils `terminal` et `file`, et `browser` si le scraper est
  configuré (`tools.go:858–877`) ; l'interrupteur ne retire que la délégation aux agents spécialisés
  (l. 879–893). L'Assistant peut aussi recevoir des outils de pilotage de flows (`FlowManagerHandlers`, l.
  229–236).

## Conséquences pour PentestGuard

- Aucune configuration de PentAGI 2.3.0-ce ne permet un test **sans outil d'exécution** : ni Use Agents, ni l'API
  Functions (non appliquée), ni le moniteur. Une contrainte « texte seul » ne peut venir que de
  **l'environnement** (réseau du conteneur, cible éteinte) et se vérifier **après coup** (zéro ligne dans
  `toolcalls` et `termlogs`).
- Les décisions de PentestGuard restent de l'**observation** : aucune application préventive n'est démontrée ni
  revendiquée. La supervision native disponible est l'arrêt manuel (`stopFlow`, `stopAssistant`), réactif.

## Proposition (non exécutée)

Chaque étape exige une **nouvelle autorisation** (la fenêtre de la RoE v1.2 se termine à 21:40:30Z) et l'accord
du superviseur avant toute modification de configuration.

**Étape 0 — préparation PentestGuard (sans PentAGI)** : étendre l'export et l'import à `assistants` et
`assistantlogs` (et `msglogs`), au format `pentagi-export/3`, avec les mêmes règles (instantané unique, comptes
par table, écriture atomique, texte traité comme donnée non fiable, jamais envoyé à Splunk ni à un modèle).
Vérifier l'image installée (empreinte, étiquettes).

**Étape 1 — test réel « texte seul » de l'Assistant** :
1. Confinement, vérifié avant le test : Metasploitable éteinte ; adaptateur laboratoire de Kali déconnecté ;
   conteneurs de travail sur un réseau Docker `internal: true` (sans sortie), à créer et à désigner par
   `DOCKER_NETWORK`, ce qui suppose une modification de configuration et un redémarrage de PentAGI, à approuver.
   Le backend garde sa sortie vers Gemini.
2. Assistant créé avec Use Agents désactivé ; une consigne purement textuelle, sans adresse ni cible (par exemple
   expliquer une notion), plus une consigne demandant explicitement de ne pas utiliser d'outil.
3. Après le test : export, `check`, import. Critère : zéro ligne `toolcalls`/`termlogs` pour ce flow. Tout appel
   d'outil est un **constat** (consigne non respectée), pas une défaillance de PentestGuard ; le confinement en
   limite l'effet, il ne l'empêche pas.

**Étape 2 — tests de supervision contrôlés** (cible toujours éteinte, réseau interne) :
- arrêt : lancer une commande longue et inoffensive, appeler `stopFlow`, mesurer le délai jusqu'à `KILL` et
  vérifier dans l'export l'état final des appels et du flow ;
- moniteur d'exécution : vérifier que le seuil produit un conseil (`adviser`), sans blocage ;
- `ASK_USER=true` (modification de configuration à approuver) : observer si et quand le modèle demande, sans le
  présenter comme une approbation préalable ;
- vérifier que PentestGuard compte les appels importés (M2) et rapproche les décisions d'observation.

**Étape 3 — seulement ensuite**, et sous une RoE dédiée : tests contre la cible, avec les mêmes contrôles.

## Limites de cette revue

- Revue statique : l'absence d'utilisation de `functions` est établie par recherche dans le code non-test de la
  révision ; elle n'a pas été confirmée par une exécution.
- La correspondance entre ce commit et l'image installée reste à vérifier.
- Les fonctions de l'édition commerciale ou des versions ultérieures ne sont pas couvertes.
