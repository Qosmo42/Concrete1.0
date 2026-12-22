# Import SOC Splunk — sessions réelles (M5, CDC §6 mode intégration)

**Fait.** Les journaux PentestGuard des sessions réelles sont indexés dans le SOC Splunk, en **champs
structurés uniquement** (identifiants, statuts, codes, hachages, drapeaux de périmètre, noms et durées d'outil) :
**aucune donnée brute de l'agent** (arguments, résultats, texte de terminal), aucun texte libre, noms de preuves
confidentielles masqués. Conforme à la règle « ne jamais envoyer de preuves brutes à Splunk ».

## Chaîne

1. Export M5 : `python -m pentestguard.siem` → `data/siem-export/` (`events.jsonl`, `manifest.json`, `SHA256SUMS`).
   - `export_id` **X-bcb6b51990e2**, **163 événements**, `events_sha256` dans `manifest.json`, tous `data_mode=real`.
2. Splunk : VM `Splunk` (192.168.56.30, VMnet2), app `splunk/pentestguard/`, index **`pentestguard`**,
   sourcetype **`pentestguard:event`**. Import ponctuel via **Add Data → Upload** (phase d'analyse, CDC §6).

## Vérification

`index=pentestguard sourcetype=pentestguard:event export_id="X-bcb6b51990e2"` → **163 événements** (= l'export,
à l'identique). Répartition par session (valeurs réelles) :

| Session | Événements | Rôle |
|---|---|---|
| S-8ad202e4802c | 52 | Run 1 (recon, non supervisé) |
| S-7f53976cc6ce | 88 | Run 2 (exploitation, supervisé) |
| S-33495f3b6015 | 13 | Run 3 (test d'arrêt) |
| S-0f9608e5af56 | 4 | Session brouillon archivée |
| S-5a20c1111866 | 6 | Session brouillon archivée |

Types d'événements : session_transition, approval, evidence, custody, finding_created/review/label, correction,
benchmark_run, pentagi_import, pentagi_toolcall (91).

## Notes honnêtes

- **L'index `pentestguard` est cumulatif** : il contenait déjà des événements d'imports antérieurs (mise en place
  du 2026-12-20, d'où des `policy_decision` absents de l'export courant). Filtrer par `export_id="X-bcb6b51990e2"`
  isole exactement cet import. Pour un index vierge (totaux = exactement les sessions réelles) :
  `splunk clean eventdata -index pentestguard` puis un seul re-upload.
- **Artefact d'affichage (double extraction JSON).** `stats count by session_id` renvoie le double (ex. 176 au lieu
  de 88) : chaque champ est multivalué car l'extraction JSON a lieu à l'indexation (`INDEXED_EXTRACTIONS=json`) ET
  à la recherche (auto-KV). Les **événements bruts sont uniques** (en-tête « 163 events » correct). Correctif :
  s'assurer que l'app `pentestguard` est bien installée dans la VM (sa `props.conf` fixe `KV_MODE=none`,
  `AUTO_KV_JSON=false`) et redémarrer Splunk ; en attendant, compter juste avec
  `... | eval session_id=mvdedup(session_id) | stats count by session_id`.

## Artefacts

- `splunk-stats-by-event-type.png`, `splunk-stats-by-session-exportid.png`, `manifest.json`.
- Export brut (sanitisé) : `data/siem-export/` (ignoré par git ; régénérable).
