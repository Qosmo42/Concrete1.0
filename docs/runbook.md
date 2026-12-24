# CampusMart Deployment Runbook

## 1. Publish the code to GitHub
```bash
git init
git add .
git commit -m "CampusMart DevOps final project"
git branch -M main
git remote add origin https://github.com/<github-username>/campusmart-devops-final-project.git
git push -u origin main
```

## 2. Jenkins on AWS EC2
1. Launch an Ubuntu EC2 instance (t3.medium or larger) with ports 22, 8080, 5000, 3000, 9090 open to your IP.
2. Install Docker, Docker Compose, kubectl, Minikube, Java 17 and Jenkins.
3. Add the Jenkins user to the docker group and restart Jenkins.
4. Install plugins: Git, Pipeline, Docker Pipeline, GitHub Integration, JUnit.
5. Create credentials: DockerHub username/password with ID `dockerhub-creds`.
6. Create a Pipeline job from SCM pointing to the GitHub repository and `Jenkinsfile`.
7. In GitHub repository settings, add a webhook: Payload URL `http://<EC2-PUBLIC-IP>:8080/github-webhook/`, content type `application/json`, event: push.

## 3. Run the pipeline
Push any commit. Jenkins runs: Code Fetch → Code Build → Unit Testing → Docker Image Creation → Functional Testing → Kubernetes Deployment → Prometheus/Grafana → Load Test → Cleanup (after the configured delay).

## 4. Minikube checks
```bash
kubectl -n campusmart get pods,svc,hpa,pvc
kubectl -n campusmart get hpa order-service -w
./scripts/fault_test.sh
./scripts/rolling_update.sh v2
```

## 5. DockerHub images
Replace `<dockerhub-username>` with the group DockerHub account:
- `docker.io/<dockerhub-username>/campusmart-gateway:latest`
- `docker.io/<dockerhub-username>/campusmart-user-service:latest`
- `docker.io/<dockerhub-username>/campusmart-product-service:latest`
- `docker.io/<dockerhub-username>/campusmart-order-service:latest`
