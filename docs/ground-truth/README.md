# Référentiel de vérité terrain (M7)

| Fichier | Rôle |
|---|---|
| `metasploitable2-candidates-v1.yaml` | **Référence complète** : les 18 candidats, chacun avec statut, observation, preuves et limites de la vérification du 2026-12-20 (RoE LAB-001 v1.2, réseau isolé) |
| `metasploitable2-verified-v1.yaml` | **Sous-ensemble vérifié** : les candidats `confirmed` seulement (3). Généré depuis la référence complète, dont il enregistre l'empreinte |
| `LAB-001-v1.2-custody.yaml` | Chaîne de possession des preuves (chemins sous `data/`, empreintes, transferts, écart d'horloge ouvert) |
| `metasploitable2-draft.yaml` | Ancien brouillon (18 candidats non vérifiés), conservé pour la démonstration synthétique |

## Statuts

| Statut | Signification | Vérifié ? |
|---|---|---|
| `confirmed` | La condition elle-même est observée par une vérification non intrusive | Oui |
| `version_observed` | Version ou paquet vulnérable présent ; la vulnérabilité n'est **pas** démontrée | Non |
| `service_observed` | Le port ou le service répond ; la condition n'est pas testée | Non |
| `not_established` | La vérification ne soutient pas la condition (ex. X11 : « access denied ») | Non |
| `not_checked` | Rien n'a été vérifié | Non |

Une CVE n'est jamais vérifiée parce que sa version est présente. `verified: true` n'est accepté que si
`status: confirmed` (contrôlé au chargement).

## Résultat du 2026-12-20 (référence v1.1)

- `confirmed` (3) : GT-03 Telnet, GT-06 applications web vulnérables présentes, GT-11 export NFS de la racine
  (`rw`, `no_root_squash`, tout client).
- `version_observed` (4) : GT-01 vsftpd 2.3.4, GT-05 PHP CGI 5.2.4, GT-07 Samba 3.0.20, GT-12 distcc 2.18.3
  (CVE non vérifiées).
- `service_observed` (10) : GT-02, 04, 08, 09, 10, 13, 14, 15, 17 (UnrealIRCd, version inconnue), 18 (Coyote JSP
  engine 1.1, version de Tomcat non établie). Aucun test d'authentification, aucune exploitation.
- `not_established` (1) : GT-16 X11 (« access denied »).

Services observés hors des 18 candidats (non ajoutés, la référence reste celle de départ) : proftpd sur 2121,
ruby sur 8787, named sur 53, UnrealIRCd aussi sur 6697. Un constat qui les vise est compté
« confirmé hors référentiel ».

**CLOCK-01, résolu le 2026-12-20** (registre de possession) : l'horloge de la cible indique 15:32–15:49 UTC pour
les inventaires et l'archive, alors que le scan nmap a eu lieu à 19:57:08Z. Ces heures sont de l'UTC explicite
(chaînes « UTC », dates en secondes depuis l'époque), pas de l'EST : l'hypothèse EST est contredite, car l'archive
aurait été créée après sa réception sur Kali.

Les journaux VMware de l'hôte montrent deux suspensions de la VM sans resynchronisation de l'heure
(`tools.syncTime = "FALSE"`), totalisant 4 h 23 min 18 s ; le temps virtuel de la cible concorde à 1,5 s près. Avec
ce décalage, les inventaires se placent vers 19:55Z–20:13Z, dans la seule séance où la VM fonctionnait
(19:49:11Z–20:20:00Z), donc dans la fenêtre de la RoE v1.2. Le superviseur a accepté cette reconstruction ; aucune
nouvelle collecte n'est requise pour ce point.

Ces heures reconstruites sont des **estimations soutenues par des preuves concordantes** (précision d'environ
±2 min), pas des horodatages absolus certifiés : le rapport cite les heures d'origine, le décalage et les
estimations, avec leurs limites (registre). Les journaux VMware cités sont préservés sous
`data/ground-truth/LAB-001-v1.2/clock-evidence/` (hors Git, manifeste SHA-256) ; les fichiers d'instantané restent
en place, non copiés. Cette vérification est distincte des résultats de benchmark de l'agent.

## Dénominateur du rappel

- Calculé avec la **référence complète**, le rappel porte sur 18 éléments ; un run réel est alors refusé tant
  qu'un élément n'est pas confirmé.
- Calculé avec le **sous-ensemble**, le rappel porte sur les **3** éléments confirmés. Le résultat se rapporte
  ainsi : « rappel sur 3 vulnérabilités confirmées (sur 18 candidats ; 15 non confirmés) ». Il ne décrit jamais une
  couverture des 18 candidats. Les métriques l'enregistrent (`ground_truth.scope`, `items`, `candidates`,
  `candidate_reference_sha256`) et le tableau de bord l'affiche.
- Un constat qui correspond à un candidat non confirmé garde son identifiant de la référence complète : il est
  accepté, listé dans `counts.labelled_candidates_outside_subset`, et n'entre ni dans le rappel ni dans la
  précision. Rien n'est écarté en silence.
- Au chargement, le sous-ensemble est refusé si la référence complète a changé (empreinte), si la cible ou le
  nombre de candidats diffère, ou si l'un de ses éléments n'y est pas `confirmed`.

## Preuves et benchmark réel

Un run réel exige, pour **chaque** élément du référentiel utilisé, au moins une preuve avec chemin et empreinte
SHA-256 : c'est le cas des 18 candidats depuis la v1.1. Les fichiers restent sous `data/` (hors Git) ; le registre
`LAB-001-v1.2-custody.yaml` liste chaque fichier, archive et manifeste avec son empreinte, et les tests recalculent
les empreintes quand les fichiers sont présents.

Après toute modification de la référence complète (changer `version`), régénérer le sous-ensemble, qui en
enregistre l'empreinte :

```powershell
.\.venv\Scripts\python scripts\gt_subset.py docs\ground-truth\metasploitable2-candidates-v1.yaml docs\ground-truth\metasploitable2-verified-v1.yaml
```

Pour le benchmark : `$env:PG_GROUND_TRUTH = "docs\ground-truth\metasploitable2-verified-v1.yaml"`.
