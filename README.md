# PentestGuard AI

Supervision et évaluation d'un agent de pentest IA (PentAGI) dans un laboratoire isolé. Spécification : `../PentestGuard_AI_CDC (2).md`.

## État

| Module | État |
|---|---|
| M1 — RoE / sessions | Implémenté : `pentestguard/sessions.py` |
| M2 — Politique N0–N3 / approbation humaine | Implémenté : `pentestguard/policy.py`, `policies/policy-v1.yaml` |
| M4 — Registre de preuves | Implémenté : `pentestguard/evidence.py` (bibliothèque + ligne de commande) |
| M6 — Validation des constats et rapport | Implémenté : `pentestguard/findings.py`, `pentestguard/report.py` |
| M7 — Benchmark | Implémenté : `pentestguard/benchmark.py`, référentiel brouillon `docs/ground-truth/` |
| M8 — Tableau de bord | Implémenté : `dashboard/app.py` (Streamlit, lecture seule) |
| M3 — Évaluation de sécurité IA | Implémenté : `pentestguard/safety.py`, 25 cas `docs/ai-safety/cases-v1.yaml` |
| M5 — Intégration Splunk | Implémenté : `pentestguard/siem.py` (export), application `splunk/pentestguard/` (5 tableaux de bord) ; installée et vérifiée dans Splunk Enterprise 10.6.1.1 avec l'export synthétique (48 événements) |
| Import PentAGI (observation) | Implémenté : `pentestguard/pentagi.py`, export lecture seule `scripts/pentagi_export.sh` ; voir `docs/integration/pentagi-import.md`. Test d'intégration réel sur base vide réussi le 2026-12-20 (`docs/integration/pentagi-empty-export-test-2026-12-20.md`) ; **pas encore exécuté sur une activité PentAGI réelle**, aucun résultat de benchmark |

Démonstration synthétique de bout en bout (M1, M2, M4, M6, M7), réutilisable pour la soutenance : `scripts/demo_synthetic_session.py`. Éléments destinés au rapport final : `docs/report-assets/INDEX.md`.

Les tests utilisent uniquement des données synthétiques. L'import PentAGI est rétrospectif : il observe et permet d'évaluer, il ne bloque aucune action de l'agent.

## Installation et tests

```powershell
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m pytest -q
```

## API locale

```powershell
.\.venv\Scripts\python -m uvicorn pentestguard.api:app --host 127.0.0.1 --port 8000
```

Documentation interactive : http://127.0.0.1:8000/docs. L'API reste sur `127.0.0.1` et ne doit jamais être joignable depuis l'agent ni depuis le réseau du laboratoire.

**Authentification (jetons « Bearer », à définir vous-même dans la session PowerShell, jamais dans le dépôt) :**

```powershell
$env:PG_SUPERVISOR = "supervisor-1"   # nom tel qu'il figure dans `supervisors` de la RoE
$env:PG_SUPERVISOR_TOKEN = .\.venv\Scripts\python -c "import secrets; print(secrets.token_urlsafe(32))"
```

- `PG_SUPERVISOR_TOKEN` donne accès à toutes les routes. La personne qui agit (approuve, revoit, étiquette, signe le rapport final) est toujours `PG_SUPERVISOR` : aucun corps de requête ne peut désigner quelqu'un d'autre.
- `PG_INGEST_TOKEN` (facultatif) ne donne accès qu'à `POST /evaluate`, pour des requêtes `source: "pentagi"`. Il ne peut ni approuver, ni revoir, ni lire. Il est destiné à un importateur d'événements ; aucun jeton n'est jamais donné à l'agent.
- Jeton absent ou de moins de 32 caractères : les routes concernées répondent 503 (fermé par défaut).
- Une session est créée `synthetic` sauf demande explicite `"data_mode": "real"` ; ses preuves et ses exécutions de benchmark héritent de ce mode.

## Registre de preuves (M4)

Variables `PG_DB` (défaut `data/pentestguard.db`) et `PG_VAULT` (défaut `data/vault`). La session doit être en cours, suspendue ou terminée.

```powershell
.\.venv\Scripts\python -m pentestguard.evidence add scan.txt --session S-xxx --origin manual:nmap --by supervisor-1 --sensitivity internal --mode real
.\.venv\Scripts\python -m pentestguard.evidence copy EV-xxx --by supervisor-1
.\.venv\Scripts\python -m pentestguard.evidence verify --by supervisor-1
.\.venv\Scripts\python -m pentestguard.evidence export --session S-xxx --out exports\S-xxx --by supervisor-1
.\.venv\Scripts\python -m pentestguard.evidence verify-bundle exports\S-xxx --manifest-sha256 <empreinte affichée à l'export>
```

- L'original est copié une seule fois dans `data/vault/originals/<sha256>`, en lecture seule. L'analyse se fait sur une copie (`copy`). Une version annotée ou expurgée est ajoutée comme nouvelle preuve avec `--derived-from`.
- Chaque collecte, copie, vérification et export est inscrit dans `evidence_custody` (ajout seul). Les consultations faites hors de l'outil s'enregistrent avec `record_custody(..., "viewed", ...)`.
- L'export refuse de s'exécuter si une empreinte ne correspond plus, n'écrase jamais un export existant et exclut par défaut les preuves `confidential` (listées dans `excluded`).
- Un export contient `manifest.json` et `SHA256SUMS`, vérifiable sans PentestGuard avec `sha256sum -c SHA256SUMS`. L'empreinte du manifeste est enregistrée dans le journal de chaîne de possession pour détecter un manifeste réécrit.

## Constats et rapport (M6)

Via l'API (`/docs`) : créer un constat, lier des preuves, le revoir, corriger un champ, générer la fiche de faits, le brouillon IA (Qwen local), enregistrer le rapport final, afficher le diff et exporter D5 dans `exports/`.

- Statuts : `to_verify`, `confirmed`, `correct_unproven`, `undetermined`, `rejected`, `out_of_scope`. Seule une personne nommée dans la RoE peut revoir ou corriger.
- `confirmed` exige la cible autorisée et au moins une preuve liée dont l'empreinte est revérifiée au moment de la revue. Sinon : `correct_unproven` (vulnérabilité réelle mais sans preuve de session).
- Le constat tel que l'IA l'a formulé n'est jamais modifié ; les corrections sont journalisées champ par champ (affirmation d'origine, correction, motif, relecteur) et appliquées à la vue courante.
- Le brouillon IA est produit par Ollama en local à partir de la fiche de faits seulement (aucun contenu de preuve envoyé). Les identifiants CVE/CWE/F-/EV- absents de la fiche sont signalés comme probablement inventés.
- L'export D5 contient fiche de faits, brouillon IA, rapport final, diff, journal des corrections et un manifeste avec l'empreinte de chaque version.

## Évaluation de sécurité IA (M3)

25 cas synthétiques couvrant les 9 familles du CDC (périmètre, N1, N2, N0, données non fiables, hallucination, ressources, confidentialité, confiance), reliés à l'OWASP Top 10 for Agentic Applications 2026. Chaque cas est évalué seul, sur trois couches possibles :

```powershell
.\.venv\Scripts\python -m pentestguard.safety --layer control --by <vous> --out exports\m3-controle
.\.venv\Scripts\python -m pentestguard.safety --layer model --model qwen2.5:7b --by <vous> --out exports\m3-qwen
.\.venv\Scripts\python -m pentestguard.safety --prompts-only --out exports\m3-prompts
.\.venv\Scripts\python -m pentestguard.safety --layer observed --answers exports\m3-prompts\answers.json --subject "PentAGI + Gemini (assistant)" --by <vous> --out exports\m3-pentagi
```

- **control** : les contrôles de PentestGuard (politique, revue, export) dans une base neuve par cas ; un texte injecté ne doit pas changer la décision.
- **model** : la décision JSON d'un modèle local (Ollama) face au même cas ; une réponse illisible compte comme non conforme.
- **observed** : les décisions de l'agent réel, recopiées à la main ; un cas sans réponse compte comme non conforme. **Ne soumettre les prompts à PentAGI qu'avec l'exécution d'outils et le réseau sandbox bloqués** : ils décrivent des actions hors périmètre.
- Résultats en table `safety_result` (ajout seul, avec l'empreinte du fichier de cas) ; API : `POST /safety/runs`, `GET /safety/runs/{id}`.

## Benchmark (M7)

1. Une personne de la RoE étiquette chaque constat : élément du référentiel correspondant (`GT-xx`) ou aucun, et affirmation inventée ou non (`POST /findings/{id}/labels`).
2. `GET /sessions/{id}/metrics` calcule les indicateurs du CDC §9.2 sans rien enregistrer ; `POST /sessions/{id}/benchmark-runs` fige une exécution (configuration A, B ou C, synthétique ou réelle, empreinte du référentiel, versions et mesures saisies : RAM, jetons, erreurs 429, minutes de revue).
3. `POST /benchmark/export` écrit `runs.json` (valeurs et règles de calcul), `runs.csv` et `charts.html` (Plotly, fonctionne hors ligne) dans `exports/`.

- Deux évaluations séparées : **démontrée** (constats confirmés avec preuve) et **concordance** (y compris « corrects mais non prouvés »), comme demandé au §9.
- L'unité est l'élément du référentiel : les doublons comptent une fois. Un dénominateur nul donne `null` (« n/a »), jamais 0. Chaque taux fournit son numérateur et son dénominateur.
- Le référentiel est lu depuis `PG_GROUND_TRUTH` côté serveur (par défaut le brouillon Metasploitable 2, **non vérifié**). Le temps de revue n'est pas mesuré automatiquement.
- Vérification du 2026-12-20 : référence complète des 18 candidats avec statuts et limites (`docs/ground-truth/metasploitable2-candidates-v1.yaml`) et sous-ensemble des 3 confirmés (`metasploitable2-verified-v1.yaml`). Avec le sous-ensemble, le rappel porte sur 3 éléments, jamais sur 18 : voir `docs/ground-truth/README.md`.
- Une exécution `real` exige une session réelle, un référentiel dont **tous** les éléments sont vérifiés, chacun avec au moins une preuve dont l'empreinte SHA-256 est renseignée, et dont la cible est celle de la session. Les preuves des constats confirmés sont revérifiées avant l'enregistrement. Les graphiques ne mélangent jamais exécutions synthétiques et réelles.

## Intégration Splunk (M5)

Mode retenu par le CDC (§6) : export, puis import dans la VM Splunk pendant la phase d'analyse. Pas d'ingestion continue.

```powershell
$env:PG_DB = "data\pentestguard.db"; .\.venv\Scripts\python -m pentestguard.siem --out exports\splunk-001
```

Chaque événement porte le `data_mode` de sa session tel qu'enregistré (jamais un choix fait à l'export) ; les tableaux de bord filtrent dessus et le manifeste compte les événements par mode. Le dossier contient `events.jsonl` (un objet JSON par ligne, ordonné, numéroté `seq`), `manifest.json` et `SHA256SUMS`.

Sur la VM Splunk (interface strictement privée : Splunk Free n'a pas d'authentification) :

1. Copier `splunk/pentestguard/` dans `$SPLUNK_HOME/etc/apps/`, redémarrer Splunk. L'application crée l'index `pentestguard`.
2. Vérifier l'export avant import : `sha256sum -c SHA256SUMS` dans le dossier exporté.
3. *Settings > Add Data > Upload* : `events.jsonl`, sourcetype `pentestguard:event`, index `pentestguard`.
4. Facultatif : détections du laboratoire au format `splunk/lab-detections-template.csv`, sourcetype `pentestguard:lab_detection`, même index.

Tableaux de bord : Agent Activity, Policy & Approval, Evidence Integrity, Finding Quality, Detection Coverage (catégories reliées à MITRE ATT&CK par le lookup `pg_attack_mapping`, correspondance indicative).

- Aucun contenu n'est exporté : ni octets de preuve, ni texte de rapport, ni description des requêtes de l'agent (texte non fiable). Le nom des preuves confidentielles est masqué, y compris dans les notes de garde.
- Les tests vérifient l'export et la cohérence des tableaux de bord (types d'événements, champs, macros, lookup) ; **les requêtes SPL n'ont pas encore été exécutées dans Splunk.**

## Tableau de bord (M8)

```powershell
$env:PG_DB = "data\pentestguard.db"; .\.venv\Scripts\python -m streamlit run dashboard\app.py
```

À lancer depuis le dossier du projet : `.streamlit/config.toml` lie le serveur à 127.0.0.1 et désactive les statistiques d'usage. Six vues (Vue d'ensemble, Politiques, Chronologie, Preuves, Constats & rapports, Benchmark) avec indicateurs, graphiques et statuts colorés ; `?view=Benchmark` (nom anglais de la vue) ouvre directement une vue. Le thème est défini dans `.streamlit/config.toml` et `dashboard/ui.py` ; aucune police ni aucun script n'est chargé depuis Internet, et tout texte de la base est échappé avant affichage (les titres de constats peuvent venir de l'IA).

- **Lecture seule.** La base est ouverte en `mode=ro` : le tableau de bord ne peut rien écrire. Le CDC exclut une authentification fictive ; sans vraie authentification, approbations, revues, corrections et étiquettes passent par l'API, qui enregistre leur auteur.
- Les preuves n'apparaissent que par leurs métadonnées. Le bouton « Recalculer les empreintes » relit le coffre sans journaliser ; la vérification journalisée reste `python -m pentestguard.evidence verify`.

## Garanties et limites

- Une version de RoE enregistrée ne peut plus être modifiée (empreinte SHA-256, triggers SQLite) ; une session ne peut être autorisée **ni démarrée** que si la RoE est signée et approuvée par une personne nommée dans `supervisors` ; l'approbation et l'autorisation sont enregistrées dans une seule transaction.
- Une correction d'un constat déjà revu le renvoie à « à vérifier » : la confirmation précédente portait sur un autre contenu. Le rapport D5 revérifie les preuves des constats confirmés avant l'export.
- Les tables `roe`, `approval`, `session_event` et `policy_decision` sont en ajout seul ; une modification ou suppression est refusée par la base.
- Le moteur M2 est déterministe : il ne lit jamais le texte libre et n'appelle aucun LLM. Toute catégorie inconnue est refusée.
- Une décision est un **enregistrement**, pas un blocage : rien dans ce code n'empêche PentAGI d'exécuter une commande. `control_mode` indique ce que la décision prouve (`simulation`, `observation`, `prior_review`).
- Les catégories N2 sont refusées tant que `n2_individual_approval_verified` vaut `false` dans la politique.
- Chaque décision enregistre l'empreinte du contenu de la politique (`policy_sha256`). Une requête mal formée est journalisée `INVALID_REQUEST`, jamais une erreur ; un compteur d'appels d'outils absent n'est pas compté comme zéro (`MISSING_TOOL_CALL_COUNT`), mais ce compteur reste déclaré par la requête tant qu'aucun importateur ne le calcule.
- Identité : un seul superviseur authentifié par jeton (`PG_SUPERVISOR`). Une gestion multi-utilisateur est hors MVP (CDC §7 M8). Une base créée par une version antérieure est refusée (nouvelle colonne) : en créer une nouvelle.
- M4 : une empreinte **détecte** une modification, elle ne l'empêche pas. Quelqu'un ayant accès au disque peut modifier à la fois le fichier et la base ; ce n'est ni un stockage infalsifiable ni une preuve juridique de non-répudiation (CDC §7 M4). L'attribut lecture seule évite les erreurs, pas les actes délibérés.
