# Lab Demo Guide — CampusMart DevOps Final Project

Group: Sayyed Kamal Shah (FA23-BCT-036) and Muhammad Uzair (SP23-BAI-038)

## Where the project lives right now
- The complete project exists as files: source code, Dockerfiles, Jenkinsfile, Kubernetes YAML, monitoring config, tests, evidence screenshots and the 32-page report.
- It was verified running during preparation (containers + PostgreSQL + Prometheus + Grafana + Selenium + Locust).
- It is NOT yet published on a public cloud URL. There is no live EC2/GitHub/DockerHub deployment until the group pushes it with its own accounts.
- In the lab, you run it on your laptop (or the lab PC) from the ZIP. That is the access route if ma'am asks for a live demo.

## Fastest live demo (Docker Compose) — 5 minutes
Requirements: Docker Desktop running, internet for the first image pull.

```bash
unzip Kamal_Uzair_DevOps_Final_Project.zip
cd CampusMart-DevOps-Final-Project
docker compose up -d --build
docker compose ps
```

Open:
- Application: http://localhost:5000
- Prometheus: http://localhost:9090 (Status → Targets: all UP)
- Grafana: http://localhost:3000 (admin / admin → CampusMart dashboard)

Demo flow for ma'am:
1. Show the home page health line: Gateway/User/Product/Order all ok.
2. Register a user, then place an order. Explain: order-service validates the user, reserves stock, then saves to PostgreSQL.
3. Show products stock decreasing after the order.
4. Open Prometheus Targets, then the Grafana dashboard (requests, latency, orders).
5. Run tests if asked:
   ```bash
   pip install -r requirements-dev.txt
   pytest services/*/tests -q
   GATEWAY_URL=http://localhost:5000 pytest tests/functional/test_selenium.py -q
   ```

## Kubernetes demo (Minikube) — if ma'am asks for HPA/fault tolerance
Requirements: Minikube + kubectl installed, metrics-server enabled.

```bash
./scripts/minikube_deploy.sh
kubectl -n campusmart get pods,svc,hpa,pvc
kubectl -n campusmart get hpa order-service -w
./scripts/load_test.sh http://localhost:5000
./scripts/fault_test.sh
./scripts/rolling_update.sh v2
./scripts/cleanup.sh 30
```

## Jenkins demo
- Jenkinsfile is in the project root. On an EC2 Jenkins host: Pipeline job from SCM → GitHub webhook → push triggers Code Fetch → Build → Unit Tests → Docker Images → Selenium → Kubernetes → Monitoring → Load Test → Cleanup.
- DockerHub credentials ID must be `dockerhub-creds`.

## If the lab PC has no Docker/Minikube
Use the report evidence: architecture diagram, application screenshots, Prometheus/Grafana screenshots, test results and Locust results are all in the report. Then explain the runbook commands above.

## Publishing checklist (to make it publicly accessible)
1. Push the project to a GitHub repository.
2. Push the four images to DockerHub (`campusmart-gateway`, `campusmart-user-service`, `campusmart-product-service`, `campusmart-order-service`).
3. Run Jenkins on EC2 with the webhook, or deploy Minikube on the demo laptop.
4. Replace `<github-username>` and `<dockerhub-username>` in the report Appendix F with the real links.
