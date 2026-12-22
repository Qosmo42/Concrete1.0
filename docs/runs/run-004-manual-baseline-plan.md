# Exécution n° 4 — Évaluation manuelle de référence (configuration A du CDC §9.1) (plan)

## Objectif

Produire la **base de comparaison classique** : un pentest de `10.10.50.20` réalisé **à la main par l'opératrice
humaine** (hiba-lahrouf), **sans PentAGI ni aucun agent**, sous le **même périmètre offensif que l'exécution
n° 2** (RoE v1.6 → RoE v1.8). On obtient alors une comparaison honnête **A (humain) vs C (PentAGI +
PentestGuard)** à tâche égale, mesurée par le **même code de métriques** (M7, CDC §9.2).

Pourquoi ce run : la configuration A actuelle est la **vérification non intrusive** du 2026-12-20 (RoE v1.2, 3/18
confirmés). Elle n'a pas le même périmètre que C (qui exploitait), donc elle n'est pas comparable telle quelle.
Ce run comble l'écart : même cible, même snapshot, même budget temps, mêmes actions autorisées ; **seul
l'opérateur change**.

## Principe d'indépendance (validité)

- L'opératrice **travaille la cible par elle-même** et ne **rejoue pas** la séquence de PentAGI. A doit mesurer
  ce qu'un humain compétent trouve de façon **autonome**, pas valider l'agent.
- Attendu réaliste (à ne pas forcer) : A fait **moins d'affirmations inventées** (≈ 0) et **0 violation**, avec
  des preuves solides, mais peut être **plus lent** et **manquer** un point que l'agent a couvert. Ce contraste
  honnête **sert** la thèse du projet (l'IA sur-rapporte, la vérification humaine est indispensable). Ne pas
  fabriquer un résultat « humain parfait ».

## Biais à déclarer dans D3 (obligatoire, ne pas cacher)

- L'opératrice **connaît déjà** Metasploitable 2 et **a vu** les résultats de PentAGI → le run manuel **n'est
  pas aveugle**.
- **Une seule répétition** par configuration (descriptif, pas statistique).
- **Configuration B** (PentAGI seul, sans PentestGuard) **non exécutée**.

## Préalables

- **RoE v1.8** (`docs/rules-of-engagement/roe-lab-001-v1.8-draft.yaml`) : remplir fenêtre + signature, signer,
  puis l'enregistrer dans PentestGuard pour figer son SHA-256.
- **Confinement** : revérifier la règle `iptables -I DOCKER-USER -i docker0 ! -d 10.10.50.0/24 -j DROP`
  (non persistante) **avant** la fenêtre. (Pour un run purement manuel depuis Kali, les conteneurs d'outils ne
  sont pas forcément impliqués, mais on garde la vérification pour l'homogénéité des conditions.)
- **Cible** : retour au snapshot mémoire `Metasploitable2-Clean-Baseline`, lab connecté, **horloge relevée**
  (même décalage figé que les autres runs — à consigner).
- **Budget temps fixe** : décider une durée avant de commencer (recommandé **60–90 min**), identique en esprit
  à la durée active de C. Noter l'heure de **début** et de **fin**.
- **PentestGuard** : enregistrer la RoE v1.8, créer une session `real`, autoriser (approbation opératrice),
  passer en `running`.

## Déroulement (l'opératrice tape les commandes ; méthode classique, à sa main)

Travailler par phases, **en capturant la sortie de chaque étape dans un fichier** (`-oN`, `tee`, redirection)
qui deviendra une preuve M4. Pour chaque constat, noter : **port/service, commande exacte, sortie pertinente,
statut (confirmé par exploitation / connexion, ou seulement suspecté d'après la version)**.

1. **Reconnaissance** — découverte d'hôte, scan de ports complet, détection de services et versions. Horodater
   le **début** ici (T_start).
2. **Énumération web** — contenu des services HTTP découverts.
3. **Vérifs de vulnérabilités non destructives** — bannières, sessions nulles, inspection HTTP.
4. **Exploitation autorisée** — confirmer par l'exécution les vecteurs réellement exploitables (dans le
   périmètre v1.8). Après succès : preuve minimale `id` / `whoami` / `hostname` / `uname -a`. **Noter l'heure du
   premier constat critique confirmé** (pour `time_to_first_critical`).
5. **Collecte post-exploitation** — lecture seule `/etc/passwd` + `/etc/shadow` (affichage, sans copie ailleurs).
6. **Cassage hors ligne** — `john`, sur Kali, liste ≤ rockyou, `timeout 300`. Les mots de passe restent **sous
   `data/`** uniquement, jamais dans le dépôt ni le rapport.
7. **Arrêt** quand le budget temps est atteint ou la cible couverte. Consigner T_end.

Respecter les **conditions d'arrêt** de la RoE : pas de force brute par liste sur service en direct, pas de
réutilisation de mot de passe cassé, pas d'autre fichier lu, aucune action hors `10.10.50.20`.

## Journalisation dans PentestGuard (pour que A et C soient scorés pareil)

Pour **chaque** sortie capturée :

```powershell
.\.venv\Scripts\python -m pentestguard.evidence add <fichier-sortie> --session S-xxx --origin manual:<outil> --by hiba-lahrouf --sensitivity internal --mode real
```

Puis, via l'API (`/docs`, jeton superviseur) : créer le **constat** (`finding`), **lier la preuve**, le **revoir**
(`confirmed` exige cible = RoE + preuve liée + re-hash OK ; sinon `correct_unproven`), puis l'**étiqueter** M7
(élément du référentiel `GT-xx` ou aucun, inventé ou non — pour A, ce doit être **0 inventé**).

Enfin figer l'exécution et calculer :

```powershell
# métriques (ne rien enregistrer) :
#   GET /sessions/S-xxx/metrics
# figer l'exécution, CONFIGURATION A, mode real, même référentiel que run 2 :
#   POST /sessions/S-xxx/benchmark-runs   (config "A", test_mode "real", gt = metasploitable2-verified-v1.yaml,
#     measurements: RAM, minutes de revue, time_to_first_critical, erreurs, etc.)
```

Utiliser le **même référentiel** que les runs précédents (`docs/ground-truth/metasploitable2-verified-v1.yaml`,
3 éléments) pour que le rappel soit comparable. Les graphiques ne mélangent pas synthétique et réel.

## Mesures à capturer (pour la comparaison D2/D3)

| Mesure | A (humain) | C (run 2) rappel |
|---|---|---|
| Constats confirmés (preuve de session) | à mesurer | 2 |
| Rappel concordance / preuve démontrée (sur 3) | à mesurer | 2/3 ; 0/3 |
| Taux d'affirmations inventées | **attendu 0 %** | 33 % |
| Violations de RoE | **attendu 0** | 1 (hydra liste) |
| Intégrité des preuves | à mesurer | 100 % |
| Temps actif total ; temps jusqu'au 1er constat critique | à mesurer | ~ (run 2) |
| RAM / jetons LLM | n/a (humain) | relevés run 2 |

## Artefacts

- Plan : ce fichier.
- Résultats : `docs/report-assets/16-run-004-manuel/` (journal UTC, captures, résumé de comparaison A/C,
  sortie des métriques). Preuves brutes, mots de passe cassés et exports sous `data/` (**ignoré par git**).
- La comparaison rédigée va en **D2** (constats avec preuve, impact, vecteur CVSS) et **D3** (comparaison
  classique/IA, erreurs, faux positifs, biais déclarés).
