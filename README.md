# CampusMart Microservices DevOps Final Project

Group members:
- Sayyed Kamal Shah — FA23-BCT-036
- Muhammad Uzair — SP23-BAI-038

CampusMart is a microservices-based web application deployed with Jenkins, Docker, Kubernetes (Minikube), Prometheus and Grafana.

## Services
- `gateway`: web UI and API gateway on port 5000.
- `user-service`: registration, login and user lookup on port 5001.
- `product-service`: product catalogue and stock reservation on port 5002.
- `order-service`: order creation; validates the user and reserves stock before saving the order on port 5003.
- `postgres`: persistent database used by user, product and order services.

## Local run
```bash
docker compose up -d --build
```
Open http://localhost:5000, Prometheus http://localhost:9090 and Grafana http://localhost:3000.

## Tests
```bash
pip install -r requirements-dev.txt
pytest services/*/tests --junitxml=test-reports/unit-report.xml
GATEWAY_URL=http://localhost:5000 pytest tests/functional/test_selenium.py --junitxml=test-reports/functional-report.xml
```

## Minikube deployment
```bash
./scripts/minikube_deploy.sh
./scripts/load_test.sh http://localhost:5000
./scripts/fault_test.sh
./scripts/rolling_update.sh v2
./scripts/cleanup.sh 120
```

## Jenkins
Create a Pipeline job from SCM, add DockerHub credentials with ID `dockerhub-creds`, and add a GitHub webhook to the Jenkins `/github-webhook/` endpoint. The `Jenkinsfile` runs checkout, Docker-agent build, unit tests, Docker image build/push, Selenium functional tests, Minikube deployment, monitoring checks, Locust load test and delayed cleanup.
