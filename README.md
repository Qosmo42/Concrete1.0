# TP comparatif REST — Jersey / Spring MVC / Spring Data REST

Projet multi-modules Maven Java 21, Spring Boot 3.5.8, Hibernate, PostgreSQL 16.4, JMeter 5.6.3. Le projet compare les mêmes entités et les mêmes requêtes sur **trois bases indépendantes**, chacune avec 2 000 catégories et 100 000 produits.

## Modules et ports

| Variante | Port | Stack |
|---|---:|---|
| A (`variant-a`) | 8081 | Jersey JAX-RS manuel + Hibernate JPA (hébergé par Spring Boot pour le même environnement Tomcat/Hikari) |
| C (`variant-c`) | 8083 | Spring MVC `@RestController` + Hibernate JPA |
| D (`variant-d`) | 8084 | Spring Data REST + Hibernate JPA, CRUD automatique |
| common | — | Mappings, repositories et service DTO partagés |

Le modèle respecte le script SQL de l'énoncé. Une colonne **description VARCHAR(6000)** a été ajoutée aux deux tables pour permettre des payloads réels de 1 KB / 5 KB ; la colonne est vide dans le jeu initial. Les descriptions des catégories rendent également possibles les écritures d'environ 0,5 à 1 KB. Les types, contraintes, index et relations sont les mêmes dans les trois bases. `updated_at` est actualisé à la persistance.

### D : précision concernant les routes imposées

Le CRUD est généré automatiquement par Spring Data REST. Un repository de recherche expose aussi `/items/search/byCategoryId?categoryId=1`. Cependant, la route conventionnelle de Spring Data REST n'est pas `GET /items?categoryId=1`. `FilterBridge` ajoute uniquement ce filtre et la pagination explicite de `/categories/{id}/items?page=&size=`. Sans paramètres de pagination, l'association suit le comportement natif de Spring Data REST. Ce compromis respecte les URL du TP tout en conservant CRUD/relations natifs.

A/C renvoient un JSON DTO avec `content` et métadonnées de pagination ; D conserve HAL (`_embedded`, `_links`, `page`). Cette différence est intentionnelle et doit être prise en compte dans l'analyse de taille et débit. Les écritures emploient **la même forme JSON** pour tous : `category` est l'URI d'une catégorie (format natif Spring Data REST), non un objet imbriqué. 

## 1. Installation

Installer JDK 21, Maven (ou wrapper inclus), Docker Desktop ou Docker/Compose, JMeter 5.6.3, Python 3.10+. Sur Windows, démarrer Docker Desktop avant les commandes.

Dans le dossier du projet :

```bash
docker compose up -d
mvn clean package
```

Alternative Maven sans installation : `./mvnw clean package` (Linux/macOS) ou `mvnw.cmd clean package` (Windows).

Le conteneur PostgreSQL crée `benchmark_a`, `benchmark_c`, `benchmark_d` au premier démarrage (script `db/init.sh`). Vérifier l'initialisation :

```bash
docker compose logs postgres
docker compose exec postgres psql -U perf -d benchmark_a -c "SELECT COUNT(*) FROM category;"
docker compose exec postgres psql -U perf -d benchmark_a -c "SELECT COUNT(*) FROM item;"
```

Valeurs attendues : 2 000, 100 000. Les autres bases contiennent les mêmes lignes initiales. Les données sont déterministes.

**Important :** ne pointer ces scripts que vers des bases réservées au TP. `seed.sql` exécute TRUNCATE des deux tables. Le runner exige `--confirm-reset` pour réinitialiser chaque base de benchmark avant un palier.

## 2. Lancer les variantes

Dans 3 terminaux, pour tests manuels uniquement :
```bash
java -Xms512m -Xmx512m -XX:+UseG1GC -Duser.timezone=UTC -jar variant-a/target/variant-a-1.0.0.jar
java -Xms512m -Xmx512m -XX:+UseG1GC -Duser.timezone=UTC -jar variant-c/target/variant-c-1.0.0.jar
java -Xms512m -Xmx512m -XX:+UseG1GC -Duser.timezone=UTC -jar variant-d/target/variant-d-1.0.0.jar
```
Variables possibles : DB_URL, DB_USER, DB_PASSWORD. Par défaut PostgreSQL localhost:5432, utilisateur/mot de passe perf. Si la variable DB_PASSWORD a changé dans Compose, la transmettre aussi au processus Java.

Arrêter les applications manuelles avant tout test automatisé. Pour une mesure juste, lancer **une seule variante à la fois**, sans autre charge importante et avec la même configuration : heap 512 MiB, G1GC, Hikari min 5/max 20 et timeout 30 s, 200 threads Tomcat, mêmes index, même source de données et même client JMeter. Les trois variantes gardent Open Session in View activé pour conserver la compatibilité des relations de D. Les DTO A/C sont construits en transaction.

## 3. Tests des endpoints

Toutes les URL ci-dessous utilisent le port de la variante (exemple A 8081).

| Requête | Fonction |
|---|---|
| GET /categories?page=0&size=50&sort=id,asc | Catégories paginées |
| GET /categories/1 | Catégorie |
| POST /categories | Ajouter |
| PUT /categories/{id} | Remplacer |
| DELETE /categories/{id} | Supprimer une catégorie sans produits |
| GET /items?page=0&size=50&sort=id,asc | Produits paginés |
| GET /items/1 | Produit |
| GET /items?categoryId=1&page=0&size=50&sort=id,asc | Filtre |
| POST /items | Ajouter |
| PUT /items/{id} | Remplacer |
| DELETE /items/{id} | Supprimer |
| GET /categories/1/items?page=0&size=50&sort=id,asc | Relation inverse |

Exemple catégorie : `{"code":"CAT-TEST","name":"Test","description":""}`

Exemple produit :
```json
{
  "sku": "SKU-TEST",
  "name": "Produit de test",
  "price": 149.90,
  "stock": 50,
  "category": "http://localhost:8081/categories/1",
  "description": "Texte de test"
}
```

Le POST retourne 201, un ID et une URL Location. GET/PUT retourne 200 (PUT peut être 204 selon les en-têtes) ; DELETE 200 ou 204 selon la variante, puis GET sur l'ID supprimé retourne 404. Le script de contrat vérifie les lectures, les deux écritures et suppressions des deux entités, le filtre, la relation paginée et les métriques.

```bash
python scripts/contract_test.py 8081
python scripts/contract_test.py 8083
python scripts/contract_test.py 8084
```

À lancer sur une base fraîche pour la vérification des totaux (2 000 et 100 000).

## 4. JMeter

Les plans `jmeter/*.jmx` utilisent HTTP Request Defaults, deux CSV (IDs et textes), un préprocesseur Groovy pour générer les opérations avec les proportions demandées, et un postprocesseur pour vérifier les codes HTTP et récupérer l'ID créé. Ils n'activent pas les listeners lourds. Les POST utilisent un UUID pour éviter les doublons, les PUT gardent les codes/SKU initiaux, les DELETE suppriment un item créé par le même thread plutôt que de détruire les IDs de lecture. Le mix d'opérations est déterministe par cycle et exactement proportionné sur chaque cycle complet. Une fin de palier peut tronquer le dernier cycle.

| Scénario | Paliers | Ramp-up | Plateau |
|---|---|---:|---:|
| READ-heavy | 50/100/200 | 60s | 10min |
| JOIN-filter | 60/120 | 60s | 8min |
| MIXED | 50/100 | 60s | 10min |
| HEAVY-body | 30/60 | 60s | 8min |

Les plans utilisent une durée totale ramp-up + plateau. La taille JSON est approximative ; les textes ASCII sont générés dans le CSV. Les valeurs de sentBytes dans JTL incluent les en-têtes HTTP. Tous les paramètres sont modifiables via `-Jthreads`, `-Jramp`, `-Jduration`, `-Jhost`, `-Jport`, `-Jvariant` et `-Jdata_dir`.

### Exécution automatique, complète

Avec JMeter dans le PATH. Sous Windows, fournir le chemin complet de `jmeter.bat` avec `--jmeter` si nécessaire. En bash, activer le Backend Listener avec le token créé par Compose :
```bash
export INFLUX_TOKEN=tp-local-token-change-me
python scripts/run.py --confirm-reset --output results/full
python scripts/analyze.py results/full
```
Sous PowerShell, remplacer export par `$env:INFLUX_TOKEN="tp-local-token-change-me"`. Si vous avez changé le token, utiliser sa valeur réelle. La configuration utilise InfluxDB v2 : org=perf, bucket=jmeter et API /api/v2/write (documentation officielle JMeter : https://jmeter.apache.org/usermanual/realtime-results.html).

Le runner redémarre la JVM et réinitialise la base avant chaque palier. **L'ensemble complet représente environ 4 h 33 min de ramp-up/plateaux**, auxquels s'ajoutent les démarrages. On peut limiter à une variante et/ou un scénario :

```bash
python scripts/run.py --variants A --scenario READ-heavy --confirm-reset --output results/A-read
```

Pour une simple vérification fonctionnelle avec données réelles :
```bash
python scripts/run.py --smoke --confirm-reset --output results/smoke-local
python scripts/analyze.py results/smoke-local
```

Les essais courts utilisent 2 threads, 1s ramp-up, 7s au total. Ils ne remplacent pas les paliers complets.

### Exécution manuelle JMeter

Exemple premier palier A, en se plaçant à la racine du projet avec A seul déjà lancé :
```bash
jmeter -n -t jmeter/read-heavy.jmx -Jdata_dir=jmeter/data -Jport=8081 -Jthreads=50 -Jramp=60 -Jduration=660 -l read-A-50.jtl
jmeter -g read-A-50.jtl -o report-read-A-50
```

Dans les JMX, le Backend Listener est désactivé par défaut pour permettre les essais sans InfluxDB. Le runner crée une copie activée si INFLUX_TOKEN est défini ; en mode manuel, activer le listener dans JMeter, puis fournir `-Jinflux_token` et `-Jinflux_url`. Les JTL sont conservés et les mesures T2 calculées sur les échantillons réellement observés hors ramp-up.

## 5. Monitoring

- Prometheus : http://localhost:9090 (cibles /actuator/prometheus des trois ports).
- Grafana : http://localhost:3001, compte admin / tp-grafana-local (ou GRAFANA_PASSWORD).
- InfluxDB : http://localhost:8086, org perf, bucket jmeter.
- Dashboards provisionnés : dossier **Benchmark**, « Benchmark REST — JVM et Hikari » et « Benchmark REST — JMeter ».

Pendant un run, seule la variante active est UP dans Prometheus, ce qui est volontaire. Les autres cibles DOWN ne signifient pas une erreur de l'API. Depuis Grafana, sélectionner l'intervalle du palier. Pour le T3, utiliser les relevés `jvm.csv` du runner (Actuator Prometheus) ou exporter les séries Grafana en CSV. Pour les T2/T4/T5, privilégier les JTL bruts : les percentiles d'une fenêtre ne doivent pas être moyennés pour produire un percentile global.

Grafana et InfluxDB sont fournis en configuration importable ; les essais locaux de vérification ont utilisé PostgreSQL et JMeter réels, avec collecte directe de /actuator/prometheus, pas Docker/Grafana/InfluxDB en fonctionnement.
Les identifiants et ports de Compose sont réservés à une démo locale ; ne pas exposer publiquement ces services ni leurs métriques.

<img width="810" height="571" alt="image" src="https://github.com/user-attachments/assets/d17b4a4b-4b3a-4f2c-b57e-593cd6b83604" />
