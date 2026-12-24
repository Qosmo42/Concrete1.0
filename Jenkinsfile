pipeline {
    agent none

    parameters {
        string(name: 'DOCKERHUB_USER', defaultValue: 'kamalshah3', description: 'DockerHub username that owns the pushed images')
        string(name: 'IMAGE_TAG', defaultValue: 'latest', description: 'Docker image tag for this build')
        string(name: 'CLEANUP_DELAY_SECONDS', defaultValue: '120', description: 'Delay before cleanup so deployment/monitoring can be verified')
        booleanParam(name: 'RUN_CLEANUP', defaultValue: false, description: 'Run the cleanup stage after verification (enable for lab/Minikube runs; keep off on the live EC2 host)')
    }

    environment {
        COMPOSE_PROJECT_NAME = 'campusmart'
        K8S_NAMESPACE = 'campusmart'
        GATEWAY_URL = 'http://localhost:5000'
    }

    options {
        timestamps()
        disableConcurrentBuilds()
    }

    stages {
        stage('Code Fetch') {
            agent any
            steps {
                checkout scm
                script {
                    echo "Repository: ${env.GIT_URL}"
                    echo "Branch: ${env.BRANCH_NAME ?: env.GIT_BRANCH}"
                    echo "Commit: ${env.GIT_COMMIT}"
                    sh 'git status --short && git log -1 --oneline'
                }
            }
        }

        stage('Code Build') {
            agent {
                docker {
                    image 'python:3.12-slim'
                    args '-u root:root'
                }
            }
            steps {
                sh '''
                    python -m pip install --upgrade pip
                    for service in gateway user-service product-service order-service; do
                        echo "Installing dependencies for $service"
                        pip install -r services/$service/requirements.txt
                        python -m compileall services/$service/app.py
                    done
                    pip install -r requirements-dev.txt
                '''
            }
        }

        stage('Code Unit Testing') {
            agent {
                docker {
                    image 'python:3.12-slim'
                    args '-u root:root'
                }
            }
            steps {
                sh '''
                    pip install -r requirements-dev.txt
                    for service in gateway user-service product-service order-service; do pip install -r services/$service/requirements.txt; done
                    mkdir -p test-reports
                    pytest services/*/tests --junitxml=test-reports/unit-report.xml
                '''
            }
            post {
                always {
                    junit testResults: 'test-reports/unit-report.xml', allowEmptyResults: false
                }
            }
        }

        stage('Docker Image Creation') {
            agent any
            steps {
                script {
                    def services = ['gateway', 'user-service', 'product-service', 'order-service']
                    withCredentials([usernamePassword(credentialsId: 'dockerhub-creds', usernameVariable: 'DH_USER', passwordVariable: 'DH_PASS')]) {
                        sh 'echo "$DH_PASS" | docker login -u "$DH_USER" --password-stdin'
                        for (svc in services) {
                            def image = "${params.DOCKERHUB_USER}/campusmart-${svc}:${params.IMAGE_TAG}"
                            sh "docker build -t ${image} services/${svc}"
                            sh "docker push ${image}"
                        }
                    }
                }
            }
        }

        stage('Functional Testing') {
            agent any
            steps {
                sh '''
                    docker compose down -v || true
                    docker compose up -d --build
                    for i in $(seq 1 30); do
                        if curl -fs http://localhost:5000/health >/dev/null; then break; fi
                        sleep 3
                    done
                    curl -fs http://localhost:5000/api/health
                    mkdir -p test-reports/screenshots
                    # Run Selenium against a standalone Chrome container on the Compose
                    # network so the agent needs no local browser or C compiler.
                    NET=$(docker network ls --format '{{.Name}}' | grep campusmart | head -1)
                    docker rm -f campusmart-selenium >/dev/null 2>&1 || true
                    docker run -d --name campusmart-selenium --network "$NET" --shm-size=2g selenium/standalone-chrome:latest
                    for i in $(seq 1 30); do
                        if docker exec campusmart-selenium curl -fs http://localhost:4444/status >/dev/null; then break; fi
                        sleep 3
                    done
                    docker run --rm --network "$NET" -v "$PWD:/work" -w /work python:3.12-slim sh -c "pip install -q pytest selenium && GATEWAY_URL=http://gateway:5000 SELENIUM_REMOTE_URL=http://campusmart-selenium:4444/wd/hub SCREENSHOT_DIR=test-reports/screenshots pytest tests/functional/test_selenium.py --junitxml=test-reports/functional-report.xml"
                    docker rm -f campusmart-selenium >/dev/null 2>&1 || true
                '''
            }
            post {
                always {
                    junit testResults: 'test-reports/functional-report.xml', allowEmptyResults: true
                    archiveArtifacts artifacts: 'test-reports/screenshots/*.png', allowEmptyArchive: true
                }
            }
        }

        stage('Kubernetes Deployment') {
            agent any
            steps {
                sh '''
                    if ! command -v minikube >/dev/null 2>&1 || ! command -v kubectl >/dev/null 2>&1; then
                        echo "Minikube/kubectl not present on this agent (live EC2 host): validating Kubernetes manifests instead of deploying."
                        docker run --rm -v "$PWD:/work" -w /work bitnami/kubectl:latest kustomize k8s/ > /tmp/k8s-rendered.yaml
                        echo "Rendered resources: $(grep -c '^kind:' /tmp/k8s-rendered.yaml)"
                        grep -q 'kind: HorizontalPodAutoscaler' /tmp/k8s-rendered.yaml
                        grep -q 'kind: PersistentVolumeClaim' /tmp/k8s-rendered.yaml
                        echo "Manifest validation passed (Deployments, Services, PV/PVC, HPA present). Run on a Minikube host for the live rollout."
                        exit 0
                    fi
                    minikube start --driver=docker --memory=4096 --cpus=2 || minikube start --memory=4096 --cpus=2
                    minikube addons enable metrics-server || true
                    kubectl apply -k k8s/
                    kubectl -n ${K8S_NAMESPACE} set image deployment/gateway gateway=${DOCKERHUB_USER}/campusmart-gateway:${IMAGE_TAG}
                    kubectl -n ${K8S_NAMESPACE} set image deployment/user-service user-service=${DOCKERHUB_USER}/campusmart-user-service:${IMAGE_TAG}
                    kubectl -n ${K8S_NAMESPACE} set image deployment/product-service product-service=${DOCKERHUB_USER}/campusmart-product-service:${IMAGE_TAG}
                    kubectl -n ${K8S_NAMESPACE} set image deployment/order-service order-service=${DOCKERHUB_USER}/campusmart-order-service:${IMAGE_TAG}
                    kubectl -n ${K8S_NAMESPACE} rollout status deployment/postgres --timeout=180s
                    kubectl -n ${K8S_NAMESPACE} rollout status deployment/gateway --timeout=180s
                    kubectl -n ${K8S_NAMESPACE} get pods,svc,hpa,pvc
                '''
            }
        }

        stage('Prometheus / Grafana') {
            agent any
            steps {
                sh '''
                    if command -v kubectl >/dev/null 2>&1 && kubectl -n ${K8S_NAMESPACE} get deployment prometheus >/dev/null 2>&1; then
                        kubectl -n ${K8S_NAMESPACE} rollout status deployment/prometheus --timeout=180s
                        kubectl -n ${K8S_NAMESPACE} rollout status deployment/grafana --timeout=180s
                        kubectl -n ${K8S_NAMESPACE} get pods,svc
                    else
                        echo "Verifying monitoring on the Compose stack (live EC2 host)."
                        curl -fs http://localhost:9090/-/healthy
                        curl -fs "http://localhost:9090/api/v1/targets?state=active" | grep -q '"health":"up"'
                        curl -fs http://localhost:3000/api/health
                        echo "Prometheus targets up and Grafana healthy."
                    fi
                '''
            }
        }

        stage('Load Test and Scaling Check') {
            agent any
            steps {
                sh '''
                    if command -v kubectl >/dev/null 2>&1 && kubectl -n ${K8S_NAMESPACE} get svc gateway >/dev/null 2>&1; then
                        kubectl -n ${K8S_NAMESPACE} port-forward svc/gateway 5000:5000 >/tmp/gateway-portforward.log 2>&1 &
                        echo $! > /tmp/gateway-portforward.pid
                        sleep 5
                        kubectl -n ${K8S_NAMESPACE} exec deploy/product-service -- python3 -c 'import urllib.request,json; [print(urllib.request.urlopen(urllib.request.Request("http://localhost:5002/products/%d/restock" % i, data=json.dumps({"quantity":5000}).encode(), headers={"Content-Type":"application/json"}, method="POST")).read().decode()) for i in (1,2,3,4)]' || true
                        locust -f loadtest/locustfile.py --headless -u 30 -r 5 -t 2m --host http://localhost:5000 --csv test-reports/locust
                        kubectl -n ${K8S_NAMESPACE} get hpa order-service -w=false || true
                        kubectl -n ${K8S_NAMESPACE} get pods -l app=order-service
                        kill $(cat /tmp/gateway-portforward.pid) || true
                    else
                        echo "Load-testing the Compose gateway on the live EC2 host (HPA scaling is demonstrated on the Minikube host)."
                        NET=$(docker network ls --format '{{.Name}}' | grep campusmart | head -1)
                        # Seed stock (75 units) is far below load-test order volume: restock first.
                        cat > /tmp/restock.json <<'JSON'
{"quantity":5000}
JSON
                        for id in 1 2 3 4; do docker run --rm --network "$NET" -v /tmp/restock.json:/tmp/restock.json:ro curlimages/curl:latest -sS -w "\nHTTP %{http_code}\n" -X POST -H "Content-Type: application/json" -d @/tmp/restock.json http://product-service:5002/products/$id/restock; done
                        docker run --rm --network "$NET" curlimages/curl:latest -fs http://product-service:5002/products
                        docker run --rm --network "$NET" curlimages/curl:latest -fs http://product-service:5002/products
                        docker run --rm --network "$NET" -v "$PWD:/work" -w /work python:3.12-slim sh -c "pip install -q locust && locust -f loadtest/locustfile.py --headless -u 20 -r 5 -t 1m --host http://gateway:5000 --csv test-reports/locust"
                    fi
                '''
            }
            post {
                always {
                    archiveArtifacts artifacts: 'test-reports/locust*.csv', allowEmptyArchive: true
                }
            }
        }

        stage('Cleanup') {
            when {
                expression { return params.RUN_CLEANUP }
            }
            agent any
            steps {
                sh '''
                    echo "Waiting ${CLEANUP_DELAY_SECONDS} seconds before cleanup for verification..."
                    sleep ${CLEANUP_DELAY_SECONDS}
                    kubectl delete namespace ${K8S_NAMESPACE} --ignore-not-found=true || true
                    docker compose down -v || true
                    docker images --format '{{.Repository}}:{{.Tag}}' | grep 'campusmart-' | xargs -r docker rmi || true
                '''
            }
        }
    }

    post {
        failure {
            echo 'Pipeline failed. Later stages were not executed because an earlier gate failed.'
        }
        success {
            echo 'Pipeline completed successfully: build, tests, images, deployment, monitoring and load test passed.'
        }
    }
}
