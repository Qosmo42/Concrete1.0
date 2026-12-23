# Validation effectuée

- Compilation du réacteur Maven : modules common, A, C et D, **BUILD SUCCESS** (extrait du journal : validation-build.txt).
- Tests de contrat HTTP exécutés sur les trois variantes contre un serveur PostgreSQL 16.4 réel. Les routes CRUD, le filtre, la relation paginée et les métriques Actuator ont répondu comme attendu. Les DELETE de D répondent 200, ceux d'A/C répondent 204 ; après suppression, GET retourne 404.
- Pour Jersey, le test initial avec enregistrement comme filtre a échoué ; le mode servlet a corrigé ce problème, a passé le contrat et est intégré à la configuration finale. Les runs JMeter utilisent cette version finale.
- Les bases de benchmark ont été recréées avant les runs : 2 000 catégories, 100 000 produits par base.
- La configuration de monitoring Docker/Grafana/Prometheus/InfluxDB est fournie, mais n'a pas été exécutée ici faute de Docker. Les métriques JVM ont été collectées réellement par l'endpoint Actuator Prometheus.
- Les tests JMeter ici sont courts (2 threads, 7 s au total). Les captures Apache JMeter Dashboard représentent les JTL de validation, ramp-up comprise. Les tableaux calculés par analyze.py excluent la première seconde après le premier échantillon, d'où les écarts entre les statistiques des captures et les tableaux CSV.
- Le rapport JVM local représente les relevés CSV réels ; ce n'est pas une capture de Grafana.

## Bilan des essais courts

12 runs (3 variantes × 4 scénarios), **15 289 échantillons au total, 0 erreur**, ramp-up compris. Les valeurs détaillées hors ramp-up sont dans les tableaux T2 à T6.
