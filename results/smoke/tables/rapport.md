# Résultats de validation

**Nature :** essais courts (2 threads, 1 s de ramp-up, 7 s maximum) – pas le benchmark complet.

Les percentiles sont calculés par rang empirique sur les échantillons hors ramp-up. RPS = échantillons / durée observée (de la fin de ramp-up au dernier échantillon terminé). Erreurs incluses dans les latences.

| Scénario | Threads | Variante | Nombre hors ramp | RPS | p50 (ms) | p95 (ms) | p99 (ms) | Erreurs % |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| HEAVY-body | 2 | A | 1977 | 380.631 | 4 | 9 | 12 | 0.0 |
| HEAVY-body | 2 | C | 1913 | 371.817 | 4 | 9 | 13 | 0.0 |
| HEAVY-body | 2 | D | 1156 | 224.64 | 6 | 16 | 20 | 0.0 |
| JOIN-filter | 2 | A | 3121 | 605.197 | 2 | 7 | 11 | 0.0 |
| JOIN-filter | 2 | C | 1857 | 358.979 | 3 | 11 | 16 | 0.0 |
| JOIN-filter | 2 | D | 842 | 162.705 | 9 | 25 | 35 | 0.0 |
| MIXED | 2 | A | 802 | 151.264 | 8 | 29 | 39 | 0.0 |
| MIXED | 2 | C | 560 | 108.108 | 12 | 38 | 49 | 0.0 |
| MIXED | 2 | D | 473 | 91.207 | 14 | 50 | 64 | 0.0 |
| READ-heavy | 2 | A | 812 | 152.003 | 11 | 26 | 32 | 0.0 |
| READ-heavy | 2 | C | 640 | 126.133 | 12 | 29 | 36 | 0.0 |
| READ-heavy | 2 | D | 365 | 72.724 | 22 | 58 | 97 | 0.0 |

## Observations descriptives par scénario et palier

- READ-heavy, 2 threads : débit observé le plus élevé A (152.003 RPS) ; p95 la plus faible A (26 ms) ; 0 erreurs sur 1817 échantillons hors ramp-up (trois variantes).
- JOIN-filter, 2 threads : débit observé le plus élevé A (605.197 RPS) ; p95 la plus faible A (7 ms) ; 0 erreurs sur 5820 échantillons hors ramp-up (trois variantes).
- MIXED, 2 threads : débit observé le plus élevé A (151.264 RPS) ; p95 la plus faible A (29 ms) ; 0 erreurs sur 1835 échantillons hors ramp-up (trois variantes).
- HEAVY-body, 2 threads : débit observé le plus élevé A (380.631 RPS) ; p95 la plus faible A (9 ms) ; 0 erreurs sur 5046 échantillons hors ramp-up (trois variantes).

Ces observations décrivent uniquement les fenêtres mesurées ; une différence observée n’établit pas une causalité ni une supériorité durable.
Les tableaux CSV T0–T7, JTL et relevés JVM sont fournis. N/D signifie non disponible / non exécuté, jamais zéro par défaut.

**Analyse :** la FK indexée rend le filtre et la relation paginée comparables. Les DTO des variantes A/C évitent la sérialisation de collections et utilisent l’identifiant de catégorie sans parcourir les objets. D conserve HAL, liens et projections ; ses réponses peuvent être plus volumineuses. Une vraie comparaison doit contrôler la taille réseau et le taux de requêtes, examiner SQL/EXPLAIN ANALYZE, GC et pool Hikari, et répéter les runs. Les opérations de création/suppression sont isolées dans chaque base, réinitialisée avant chaque palier.

**Recommandations :** D pour une exposition CRUD rapide ; C pour contrats DTO et logique métier personnalisée ; A pour intégration JAX-RS et applications qui privilégient ce standard. Aucun vainqueur de performance définitif ne peut être déduit des essais courts.

Les fichiers de dashboards Grafana sont provisionnés pour les futurs runs avec Docker. Les relevés JVM de cette validation proviennent de /actuator/prometheus, pas d’une instance Grafana.
