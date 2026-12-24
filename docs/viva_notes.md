# Viva Notes — CampusMart DevOps Final Project

**Why microservices?** Each service owns one responsibility and can be built, tested, deployed and scaled independently. The order service is the scaling target because order creation touches user validation, stock reservation and the database.

**How do services communicate?** Synchronous REST over HTTP using Kubernetes Service DNS names (for example `http://order-service:5003`). The gateway is the only public entry point.

**Why does the order flow prove interdependence?** Creating an order calls user-service to validate the user, then product-service to reserve stock, and only then writes the order to PostgreSQL. If validation or reservation fails, no order is saved.

**How does HPA work here?** The order-service Deployment requests 100m CPU. HPA targets 50% average CPU utilization and scales from 1 to 5 replicas. Locust load raises CPU, metrics-server reports it, and HPA adds pods.

**Fault tolerance?** Kubernetes Deployments keep the desired replica count. Deleting an order pod triggers a replacement pod; readiness probes keep traffic away until the new pod passes `/health`.

**Rolling update safety?** `maxUnavailable: 0` and `maxSurge: 1` start the new pod before removing the old one, so the Service always has a ready endpoint.

**Monitoring?** Every Flask service exposes `/metrics`. Prometheus scrapes application metrics and Kubernetes cAdvisor metrics; Grafana visualizes request rate, p95 latency, order creations, pod CPU and memory.

**Biggest bottleneck found?** Registration averaged about 668 ms under load because password hashing is intentionally expensive. Corrective actions: scale user-service, keep hashing cost balanced, and move registration behind rate limiting in production.

**Cleanup?** The Jenkins cleanup stage waits for verification, deletes the `campusmart` namespace (Deployments, Services, HPA, PVC, Prometheus, Grafana), stops Compose containers and removes local CampusMart images.
