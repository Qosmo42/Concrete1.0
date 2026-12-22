# Test d'intégration réel PentAGI → PentestGuard, base vide (2026-12-20)

**Nature :** test d'intégration de la chaîne d'export et d'import sur l'instance PentAGI réelle, base **vide**.
**Ce n'est pas** une exécution de l'agent, ni une mesure de benchmark (M7), ni une preuve de supervision. Aucun
flow n'existait, aucun n'a été lancé. Ce résultat ne figure dans aucune exécution de benchmark et ne doit pas
être cité comme tel.

## Ce qui a été testé

Que le rôle en lecture seule peut se connecter et lire les six tables, que le script d'export produit un fichier
au format attendu, que le fichier traverse la copie vers Windows sans altération, et que l'importeur l'accepte.

## Résultats

« Déclaré » = relevé par l'opérateur sur Kali ; « vérifié » = recalculé sur l'hôte PentestGuard.

| Élément | Résultat | Base |
|---|---|---|
| PentAGI / PostgreSQL | 2.3.0-ce / 16.3 (Debian 16.3-1.pgdg120+1) | déclaré ; version PostgreSQL aussi dans l'en-tête |
| Instance | `kali-pentagi`, base `pentagidb` | en-tête du fichier |
| Rôle `pentestguard_ro` | créé | déclaré |
| `SELECT` | autorisé sur exactement les six tables exportées | déclaré |
| `INSERT`, `UPDATE`, `DELETE`, `TRUNCATE` | refusés sur les 26 tables de l'application | déclaré |
| `CREATE` sur le schéma `public` | refusé | déclaré |
| `default_transaction_read_only` | `on` (valeur par défaut de session, pas une restriction de droits) | déclaré |
| `pg_hba.conf` | `trust` pour la socket Unix locale et le TCP de bouclage du conteneur | déclaré |
| Export | réussi, droits 600 sur Kali, horodatage 2026-12-20T20:36:40Z, 234 octets, 0 enregistrement | déclaré ; taille et horodatage vérifiés |
| Copie SCP vers Windows | comparaison SHA-256 : `True` | déclaré, puis vérifié |
| SHA-256 | `39dc83c83e8361be45ba3ba68fe207a58c18a9daa9ead73d52763830cbb837b7` | vérifié |
| `pentagi check` | `ok: true`, `records: {}`, `rejected: {}` | vérifié |
| Exclusion Git | `.gitignore:5:/data/` couvre le fichier | vérifié (`git check-ignore -v`) |

Fichier : `data/pentagi-exports/pentagi-export-20261220T203639Z.jsonl` (hors Git, non modifié). Sous Windows, il
porte les droits NTFS du dossier ; le mode 600 était celui de Kali.

## Limites

- **Format `pentagi-export/1`**, sans comptes par table : le fichier ne prouve pas à lui seul qu'il est complet.
  Pour une base vide (une seule ligne, l'en-tête, JSON complet, empreinte identique de bout en bout), le risque
  est faible, mais l'importeur actuel le lit avec `"complete": null` et refuse de l'importer. Le prochain export
  doit utiliser le script actuel (format `/2`, écriture atomique, comptes dans l'en-tête) : fait à 21:03:43Z,
  voir la dernière section.
- Aucune donnée d'activité n'a été lue : la correspondance du schéma avec des lignes réelles (types, valeurs de
  statut, fuseaux horaires) reste à vérifier sur le premier export non vide.
- `trust` dans `pg_hba.conf` : tout processus du conteneur peut se connecter sous n'importe quel rôle. Le rôle
  limite l'export, pas l'accès à la base.
- La supervision native de PentAGI et toute application préventive restent **non vérifiées**.

## Second export, version atomique (`pentagi-export/2`)

| Élément | Résultat | Base |
|---|---|---|
| Script sur Kali | `pentagi_export_v2.sh`, SHA-256 `3a4900ef…d35aa0`, identique à `scripts/pentagi_export.sh` du dépôt | vérifié (SSH) |
| Export | 2026-12-20T21:03:43Z, 337 octets, droits 600, base vide : six comptes à 0, `records` 0 | vérifié |
| SHA-256 (Kali = Windows) | `a12891940ca21d7502f89644231451e6dd7f48a0a92a6faffea160003fe694c3` | vérifié |
| `pentagi check` | `ok: true`, `complete: true` | vérifié |
| Exclusion Git | `data/pentagi-exports/` couvert par `/data/` | vérifié |

L'exporteur atomique avec comptes a donc fonctionné sur l'instance réelle. Cela reste un test d'intégration sur base
vide : ni une exécution de l'agent, ni une mesure de benchmark.
