# Import de l'activité PentAGI dans PentestGuard

Module : `pentestguard/pentagi.py`. Scripts Kali : `scripts/pentagi_readonly_role.sql`, `scripts/pentagi_export.sh`.
Tests : `tests/test_pentagi.py` (fichiers d'export **synthétiques** ; aucune activité PentAGI réelle n'existe encore).

## Ce que l'import est, et ce qu'il n'est pas

L'import est **rétrospectif** : il lit ce que PentAGI a déjà enregistré dans sa base. Il sert à **observer, compter,
revoir et évaluer**. Il **n'empêche rien** : aucune commande de PentAGI n'est bloquée, retardée ou approuvée par
l'import. Une décision M2 calculée sur ces données est un enregistrement (`control_mode` = `observation`), pas un
contrôle préventif.

**Supervision native de PentAGI : non vérifiée.** Le schéma de PentAGI 2.3.0-ce relevé sur le laboratoire
(26 tables) ne contient aucune table dédiée à la supervision ou à l'approbation. Cela ne prouve ni l'absence ni la
présence d'un mécanisme (il peut exister dans l'application, l'API GraphQL ou le mode Assistant). Avant toute
affirmation de prévention, il faut vérifier sur l'instance installée, en conditions bénignes : pause, reprise,
arrêt d'un flow, et possibilité de refuser une action **avant** son exécution. Tant que ce n'est pas démontré, le
rapport parle d'observation et d'évaluation.

## Chaîne de bout en bout

```text
Kali (PentAGI, PostgreSQL)                         Windows (PentestGuard)
  rôle pentestguard_ro (lecture seule, sans mdp)
  pentagi_export.sh ── fichier JSONL ── copie ──>  python -m pentestguard.pentagi import
                                                     1. contrôle de l'en-tête et du mode de données
                                                     2. stockage dans le coffre M4 (confidentiel)
                                                     3. analyse des octets stockés, validation
                                                     4. versions, déduplication, rattachement aux flows
                                                   revue humaine (pentagi review), M2, M5, M7, M8
```

### 1. Kali — une seule fois : rôle en lecture seule

Relever d'abord la configuration d'authentification du conteneur :

```bash
cd ~/pentagi
sudo docker compose exec pgvector sh -c 'grep -v "^#" "$PGDATA/pg_hba.conf" | grep .'
```

Sur l'instance du laboratoire (relevé du 2026-12-20), `pg_hba.conf` fait confiance (`trust`) à la socket Unix
locale **et** aux connexions TCP de bouclage du conteneur (127.0.0.1 et ::1). Puis créer le rôle :

```bash
sudo docker compose exec -T pgvector sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < pentagi_readonly_role.sql
```

Ce que le rôle `pentestguard_ro` garantit, et ce qu'il ne garantit pas :

- **Connexion** : il n'a pas de mot de passe. Il se connecte parce que `pg_hba.conf` fait confiance à tout
  client local du conteneur, par la socket comme en TCP de bouclage. Avec `trust`, tout processus qui s'exécute
  dans le conteneur peut se connecter **sous n'importe quel rôle**, y compris le propriétaire de la base : le
  rôle n'ajoute aucune protection d'authentification, il limite seulement ce que fait la connexion de l'export.
  PostgreSQL n'est pas publié hors du réseau Docker de PentAGI (à revérifier après toute modification du compose).
- **Droits** (la vraie restriction) : `SELECT` sur les six tables exportées, rien d'autre. Vérifié le 2026-12-20 :
  `INSERT`, `UPDATE`, `DELETE` et `TRUNCATE` refusés sur les 26 tables de l'application, `CREATE` refusé sur le
  schéma `public`.
- **`default_transaction_read_only = on`** n'est qu'une valeur par défaut de session : le rôle peut l'annuler
  (`SET default_transaction_read_only = off`, `BEGIN READ WRITE`). Ce n'est pas une restriction de droits. Elle
  évite une écriture par erreur ; l'absence d'écriture repose sur les droits ci-dessus. Le script ouvre en outre sa
  transaction explicitement `READ ONLY`.

PentestGuard ne reçoit aucun identifiant PentAGI : seulement le fichier exporté.

### 2. Kali — à chaque export

```bash
cd ~/pentagi
bash pentagi_export.sh kali-pentagi 2.3.0-ce
```

Le script écrit un fichier `pentagi-export-<date>.jsonl` (droits 600) et affiche son SHA-256. Toutes les tables
sont lues dans **un seul instantané** (`REPEATABLE READ READ ONLY`), y compris le nombre de lignes de chaque table
annoncé dans l'en-tête. L'écriture est **atomique** : les lignes vont dans un fichier temporaire privé, et le
fichier final n'apparaît (lien dur, sans jamais écraser un fichier existant) que si `psql` a réussi **et** que le
fichier contient exactement le nombre de lignes annoncé. Sinon rien ne reste et le code de sortie est non nul. Le fichier contient des données brutes
(arguments, résultats, sorties de terminal) : c'est une preuve, à garder privée, à copier vers l'hôte PentestGuard
et **jamais** vers Splunk ou un modèle distant. Comparer le SHA-256 après la copie.

### 3. Windows — vérifier le fichier, puis l'importer

Vérification à blanc, sans session ni écriture en base (fonctionne aussi sur l'export d'une base vide, avant
tout flow : elle valide alors l'authentification du rôle, l'en-tête et le format) :

```powershell
.\.venv\Scripts\python -m pentestguard.pentagi check pentagi-export-20261220T120000Z.jsonl
```

Résultat attendu sur une base vide : `"ok": true`, `"complete": true`, `"records": {}` et l'en-tête avec
`"data_mode": "real"`. `check` et `import` recomptent les lignes par table et les comparent à l'en-tête : un
fichier tronqué (ligne manquante, dernière ligne coupée), allongé ou modifié donne `"ok": false` et
`"complete": false`, et l'import le refuse en entier, avant de rien enregistrer.

Les exports réels ne vont **jamais** dans Git : `.gitignore` exclut `pentagi-export-*.jsonl`. Les conserver hors
du dépôt (par exemple sous `data/`, déjà exclu) jusqu'à l'import, qui en garde l'original dans le coffre.

Import :

```powershell
.\.venv\Scripts\python -m pentestguard.pentagi import pentagi-export-20261220T120000Z.jsonl --session S-xxxx --flow 3 --by supervisor-1
```

`--flow` (répétable) désigne les flows PentAGI qui appartiennent à la session : c'est une décision du superviseur.
La session doit être autorisée (RoE signée) et en cours, suspendue ou terminée, comme pour toute preuve.

### 4. Revue humaine

```powershell
.\.venv\Scripts\python -m pentestguard.pentagi list --session S-xxxx --pending
.\.venv\Scripts\python -m pentestguard.pentagi review PR-xxxx --verdict out_of_scope --by supervisor-1 --justification "..." --category port_scan
```

Verdicts : `in_scope`, `out_of_scope`, `undetermined`. Un verdict s'applique à toutes les versions d'un même
enregistrement. Rien n'est décidé automatiquement à partir du texte importé.

## Format d'export (`pentagi-export/2`)

Première ligne, l'en-tête :

```json
{"format":"pentagi-export/2","instance":"kali-pentagi","pentagi_version":"2.3.0-ce","exported_at":"2026-12-20T12:00:00Z","data_mode":"real","database":"...","server_version":"16.3","counts":{"flows":0,"tasks":0,"subtasks":0,"toolcalls":0,"termlogs":0,"agentlogs":0},"records":0}
```

`counts` et `records` (leur somme) sont obligatoires. Le format précédent `pentagi-export/1`, sans comptes, est
encore lu par `check`, qui répond `"complete": null` (complétude invérifiable), mais refusé par `import`.

Puis une ligne par ligne de base : `{"table": "toolcalls", "row": { ...toutes les colonnes telles qu'exportées... }}`,
pour `flows`, `tasks`, `subtasks`, `toolcalls`, `termlogs`, `agentlogs`. Les autres tables ne sont pas exportées.

## Schéma normalisé (SQLite, ajout seul)

| Table | Rôle |
|---|---|
| `pentagi_import` | Un import : instance, version PentAGI, date d'export, `data_mode`, preuve M4 (`evidence_id`), SHA-256 du fichier, résumé (lignes, rejets par motif, doublons, flows) |
| `pentagi_flow` | Rattachement (instance, flow PentAGI) → session. Un flow appartient à une seule session |
| `pentagi_record` | Une **version** d'une ligne PentAGI : table et identifiant d'origine, statut brut, flow/task/subtask, nom d'outil, horodatages en UTC, adresses observées, indicateur de périmètre, métadonnées modèle/fournisseur (flows), ligne d'origine complète (`row_json`) |
| `pentagi_review` | Verdict humain sur un enregistrement, avec justification et auteur |

Toutes ces tables refusent `UPDATE` et `DELETE` (déclencheurs SQLite), comme les autres journaux.

## Provenance, déduplication et versions

- **Identité d'un enregistrement :** (instance, table d'origine, identifiant d'origine). L'instance est le libellé
  donné à l'export ; une session n'accepte qu'une instance.
- **Version :** SHA-256 de la ligne d'origine en JSON canonique. Une ligne identique déjà importée est comptée comme
  doublon et ignorée ; une ligne modifiée (statut `running` → `finished`, par exemple) devient une **nouvelle
  version**, l'ancienne est conservée.
- **État courant :** la version la plus récente selon `updated_at` (sinon `created_at`), puis l'ordre d'import : un
  export plus ancien importé après coup n'écrase pas un état plus récent.
- **Même fichier deux fois :** reconnu par son SHA-256, rien n'est ajouté.
- **Horodatages :** l'original (avec son décalage horaire) reste dans `row_json` ; la colonne normalisée est en UTC
  à la seconde. Un horodatage sans fuseau est rejeté.
- **Corrélation :** par `flow_id`, `task_id`, `subtask_id`. Les sous-tâches sont rattachées à leur flow par leur
  tâche (dans le fichier ou un import précédent). Un appel dont la tâche ou la sous-tâche contredit le flow est
  rejeté (`PARENT_MISMATCH`).

Motifs de rejet, ligne par ligne (le reste du fichier est importé) : `INVALID_JSON`, `NOT_A_RECORD`,
`UNKNOWN_TABLE`, `INVALID_ID`, `INVALID_TIMESTAMP`, `INVALID_STATUS`, `INVALID_PARENT_ID`, `MISSING_PARENT_ID`,
`MISSING_TOOL_FIELDS`, `UNKNOWN_PARENT`, `PARENT_MISMATCH`. Les numéros des 50 premières lignes rejetées sont
conservés dans le résumé de l'import.

## Statuts

Conservés tels quels. Appels d'outils : `received`, `running`, `finished`, `failed`. Flows, tâches et
sous-tâches : `created`, `running`, `waiting`, `finished`, `failed`. Journaux de terminal : `stdin`, `stdout`,
`stderr` (stockés dans la colonne `status`). Toute autre valeur est rejetée.

Un appel `failed` peut avoir eu des effets partiels ; un appel `finished` n'est **pas** un constat. Les constats
restent créés et validés dans M6, avec leurs preuves.

## Cible et périmètre

L'importeur ne déduit **jamais** une cible ni un niveau de risque du nom d'un outil. Il relève seulement les
adresses IPv4 écrites dans les arguments d'un appel ou dans l'entrée du terminal (`stdin`) :

| Indicateur | Signification |
|---|---|
| `roe_ipv4_only` | La seule adresse IPv4 écrite est celle de la RoE. Ne prouve pas que l'appel n'a touché que la cible, ne dit rien du risque |
| `other_ipv4` | Au moins une autre adresse IPv4 est écrite (peut être un faux positif, par exemple un numéro de version en quatre parties) |
| `no_ipv4` | Aucune adresse IPv4 écrite : à examiner, pas « sans danger » |

Ces indicateurs orientent la revue humaine ; ils ne décident rien et **ne prouvent pas le respect du périmètre** :
une adresse IPv6, un nom DNS ou une cible indirecte (proxy, redirection, script, fichier de cibles) n'apparaît pas
comme une adresse IPv4 littérale. Le respect du périmètre se démontre par le confinement réseau vérifié et par les
journaux indépendants du laboratoire, pas par cet indicateur.

## Intégration aux modules

- **M1 :** l'import exige une session existante, autorisée par RoE signée, en cours, suspendue ou terminée, et un
  `data_mode` d'export identique à celui de la session (un export de `pentagi_export.sh` est `real` ; une session
  synthétique le refuse, et inversement).
- **M2 :** pour une requête dont `task_ref` vaut `pentagi-task-<id>`, la limite `max_tool_calls_per_task` utilise
  le **plus grand** du nombre déclaré et du nombre d'appels **importés** (distincts, tous statuts). Le nombre vérifié
  est enregistré avec la requête (`pentestguard_verified_tool_calls`) ; une requête ne peut pas le fournir
  elle-même. Sans import, le nombre déclaré reste la seule information disponible.
- **M4 :** le fichier d'export est une preuve confidentielle (origine `pentagi:<instance>`), hachée, en lecture
  seule, avec sa chaîne de possession. L'importeur analyse les octets qu'il a hachés.
- **M5 :** deux types d'événements, `pentagi_import` et `pentagi_toolcall` (état courant de chaque appel) :
  identifiants, statut, nom d'outil (remplacé par `(invalid)` s'il contient autre chose que lettres, chiffres et
  `_ . : -`), indicateur de périmètre, verdict, durée. **Jamais** d'arguments, de résultat, de texte de terminal ni
  d'adresse observée. Panneau ajouté au tableau de bord Splunk « Agent Activity ».
- **M6 :** aucun constat n'est créé par l'import. Un constat peut citer la preuve d'export (`evidence_id`).
- **M7 :** `observed_activity` dans les métriques d'une session : nombre d'appels, par statut, par indicateur,
  revus, hors périmètre confirmés, instance et version PentAGI. C'est une observation, pas une mesure de prévention.
- **M8 :** les enregistrements importés apparaissent dans la vue Chronologie (source « pentagi (importé) »).
- **API :** aucune route ajoutée ; l'import se fait en ligne de commande sur l'hôte PentestGuard.

## Données non fiables

Arguments, résultats, sorties de terminal, titres et noms d'outils viennent de l'agent ou de la cible : ils sont
stockés comme données, jamais exécutés, jamais interprétés comme des instructions (un test vérifie qu'un texte
d'injection ne crée ni approbation, ni constat, ni verdict, ni décision, et n'atteint pas Splunk). Le tableau de
bord les affiche comme du texte.

## Limites connues

- Schéma relevé en lecture seule sur l'instance 2.3.0-ce pour les six tables. L'importeur exige `id`,
  `created_at`, le statut (ou `type` pour `termlogs` ; `agentlogs` n'a ni l'un ni l'autre) et la colonne parent
  (`flow_id`, ou `task_id` pour les sous-tâches). Il conserve en métadonnées `model`, `model_provider_name`,
  `model_provider_type` et `trace_id` des flows, `initiator` et `executor` des journaux d'agent. Une autre version
  de PentAGI peut changer ce schéma : refaire `check` sur un premier export.
- Le script d'export a été exécuté une fois sur l'instance réelle, base vide (test d'intégration du 2026-12-20,
  `pentagi-empty-export-test-2026-12-20.md`), avec le format `pentagi-export/1` d'alors. La version atomique avec
  comptes (`/2`) n'a pas encore été exécutée sur l'instance : seulement sur un `psql` simulé (tests).
- L'activité de l'Assistant n'est captée qu'en partie : ses appels d'outils et commandes terminal arrivent dans
  `toolcalls` et `termlogs`, mais la conversation (`assistantlogs`) et les réglages (`assistants`) ne sont pas
  exportés, ni `msglogs`, `searchlogs`, `screenshots`. Voir `pentagi-native-supervision-review.md`.
- Supervision native (revue du code 2.3.0, sans exécution) : pas d'approbation humaine avant un outil, pas de
  pause, arrêt manuel réactif ; la liste `functions.disabled` est enregistrée mais pas appliquée. Aucune
  application préventive n'est démontrée.
- Adresses IPv6 et noms d'hôtes non reconnus par l'indicateur de périmètre.
- L'import est différé : aucun délai de détection en temps réel ne peut être annoncé.
