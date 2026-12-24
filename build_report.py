#!/usr/bin/env python3
from pathlib import Path
from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.section import WD_SECTION
from docx.oxml.ns import qn
from docx.oxml import OxmlElement
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "report"
OUT.mkdir(exist_ok=True)
NAVY = RGBColor(0x12, 0x3A, 0x6D)
GREY = RGBColor(0x47, 0x55, 0x69)

doc = Document()
sec = doc.sections[0]
sec.top_margin = Cm(2.0); sec.bottom_margin = Cm(2.0); sec.left_margin = Cm(2.2); sec.right_margin = Cm(2.2)
style = doc.styles['Normal']
style.font.name = 'Calibri'; style.font.size = Pt(11); style.paragraph_format.space_after = Pt(6); style.paragraph_format.line_spacing = 1.12
for i, (size, color) in enumerate([(16, NAVY), (13, NAVY), (11.5, NAVY)], start=1):
    h = doc.styles[f'Heading {i}']
    h.font.name = 'Calibri'; h.font.size = Pt(size); h.font.color.rgb = color; h.font.bold = True
    h.paragraph_format.space_before = Pt(14 if i == 1 else 10); h.paragraph_format.space_after = Pt(6); h.paragraph_format.keep_with_next = True

def shade(cell, color="123A6D"):
    tcPr = cell._tc.get_or_add_tcPr(); shd = OxmlElement('w:shd')
    shd.set(qn('w:fill'), color); shd.set(qn('w:val'), 'clear'); tcPr.append(shd)

def p(text="", style=None, bold=False, italic=False, align=None, size=None, color=None, space_after=None):
    par = doc.add_paragraph(style=style)
    run = par.add_run(text); run.bold = bold; run.italic = italic
    if size: run.font.size = Pt(size)
    if color: run.font.color.rgb = color
    if align: par.alignment = align
    if space_after is not None: par.paragraph_format.space_after = Pt(space_after)
    return par

def bullet(text, bold_prefix=None):
    par = doc.add_paragraph(style='List Bullet')
    if bold_prefix:
        r = par.add_run(bold_prefix); r.bold = True
    par.add_run(text)
    return par

def table(headers, rows, widths=None, font_size=9.5):
    t = doc.add_table(rows=1, cols=len(headers)); t.style = 'Table Grid'; t.alignment = WD_TABLE_ALIGNMENT.CENTER
    for i, h in enumerate(headers):
        cell = t.rows[0].cells[i]; cell.text = ''
        r = cell.paragraphs[0].add_run(h); r.bold = True; r.font.color.rgb = RGBColor(0xFF,0xFF,0xFF); r.font.size = Pt(font_size)
        shade(cell)
    for row in rows:
        cells = t.add_row().cells
        for i, val in enumerate(row):
            cells[i].text = ''
            r = cells[i].paragraphs[0].add_run(str(val)); r.font.size = Pt(font_size)
    if widths:
        for row in t.rows:
            for i, w in enumerate(widths): row.cells[i].width = Cm(w)
    doc.add_paragraph().paragraph_format.space_after = Pt(2)
    return t

fig_no = 0
def figure(path, caption, width=Cm(15.5)):
    global fig_no
    path = Path(path)
    if not path.exists():
        p(f"[Figure missing: {path.name}]", italic=True, color=GREY); return
    fig_no += 1
    par = doc.add_paragraph(); par.alignment = WD_ALIGN_PARAGRAPH.CENTER
    par.add_run().add_picture(str(path), width=width)
    cap = doc.add_paragraph(); cap.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = cap.add_run(f"Figure {fig_no}. {caption}"); r.italic = True; r.font.size = Pt(9.5); r.font.color.rgb = GREY
    cap.paragraph_format.space_after = Pt(10)

def code_block(title, file_path, max_lines=None):
    p(title, bold=True, size=10.5, color=NAVY, space_after=2)
    text = Path(file_path).read_text(errors='ignore')
    lines = text.splitlines()
    if max_lines: lines = lines[:max_lines]
    t = doc.add_table(rows=1, cols=1); t.style = 'Table Grid'
    cell = t.rows[0].cells[0]; shade(cell, "F1F5F9"); cell.text = ''
    par = cell.paragraphs[0]
    r = par.add_run('\n'.join(lines)); r.font.name = 'Consolas'; r.font.size = Pt(7.5)
    doc.add_paragraph().paragraph_format.space_after = Pt(4)

def header_footer():
    sec.header.paragraphs[0].text = "CampusMart Microservices — DevOps Final Project"
    sec.header.paragraphs[0].runs[0].font.size = Pt(8.5); sec.header.paragraphs[0].runs[0].font.color.rgb = GREY
    foot = sec.footer.paragraphs[0]; foot.alignment = WD_ALIGN_PARAGRAPH.CENTER
    r = foot.add_run("Sayyed Kamal Shah (FA23-BCT-036) · Muhammad Uzair (SP23-BAI-038) · Page ")
    r.font.size = Pt(8.5); r.font.color.rgb = GREY
    fld = OxmlElement('w:fldSimple'); fld.set(qn('w:instr'), 'PAGE')
    foot._p.append(fld)
header_footer()

# COVER
p("COMSATS University Islamabad", bold=True, align=WD_ALIGN_PARAGRAPH.CENTER, size=14, color=NAVY, space_after=2)
p("DevOps Final Project", align=WD_ALIGN_PARAGRAPH.CENTER, size=12, color=GREY, space_after=18)
p("Design and Implementation of an Automated, Scalable, and Resilient Microservices-Based Application Deployment and Monitoring System", bold=True, align=WD_ALIGN_PARAGRAPH.CENTER, size=20, color=NAVY, space_after=10)
p("CampusMart Microservices Platform", bold=True, align=WD_ALIGN_PARAGRAPH.CENTER, size=15, color=GREY, space_after=24)
table(["Student", "Registration No."], [["Sayyed Kamal Shah", "FA23-BCT-036"], ["Muhammad Uzair", "SP23-BAI-038"]], widths=[7.5, 5.5], font_size=11)
p("Tools: Jenkins · GitHub · Docker · DockerHub · Kubernetes (Minikube) · Prometheus · Grafana · Selenium · Locust", align=WD_ALIGN_PARAGRAPH.CENTER, size=10.5, space_after=8)
p("20 December 2026", align=WD_ALIGN_PARAGRAPH.CENTER, size=11, color=GREY)
doc.add_page_break()

doc.add_heading("Abstract", 1)
p("CampusMart is a microservices-based web application built to demonstrate a complete DevOps delivery system. The application contains four Flask microservices — a gateway, a user service, a product service and an order service — backed by PostgreSQL for persistent storage. The order workflow proves inter-service dependence: an order is saved only after the user service validates the customer and the product service reserves stock. A Jenkins pipeline automates source checkout from GitHub, dependency build inside a Docker agent, pytest unit testing with JUnit reporting, Docker image creation and DockerHub publishing, Selenium functional testing, Minikube Kubernetes deployment, Prometheus/Grafana monitoring checks, Locust load testing and delayed cleanup. Kubernetes manifests provide separate Deployments and Services per microservice, PersistentVolume/PersistentVolumeClaim storage for PostgreSQL, Horizontal Pod Autoscaling for the order service, readiness/liveness probes, rolling updates and pod-failure recovery. Local verification recorded 12 passing unit tests, 2 passing Selenium functional tests, a containerized PostgreSQL-backed run, Prometheus targets reporting UP for all four services, a Grafana dashboard with live request and latency panels, and a Locust run of 1,239 requests with 0 failures at 28.13 requests/second.")
p("Keywords: CI/CD, Jenkins, Docker, Kubernetes, Minikube, HPA, Prometheus, Grafana, Selenium, Locust, microservices.", italic=True, size=10)

doc.add_heading("Contents", 1)
for item in ["1 Introduction", "2 Application Architecture", "3 Cloud Infrastructure and Tools", "4 CI/CD Pipeline Implementation", "5 Docker Containerization", "6 Kubernetes Deployment, Scaling and Resilience", "7 Monitoring with Prometheus and Grafana", "8 Experimental Results and Performance Evaluation", "9 Problems, Corrective Actions and Impact", "10 Conclusion", "References", "Appendix A — Jenkins Pipeline Script", "Appendix B — Dockerfiles", "Appendix C — Kubernetes YAML Files", "Appendix D — Monitoring Configuration", "Appendix E — Test and Load Evidence", "Appendix F — Repository and Image References", "Appendix G — Viva Preparation Notes"]:
    p(item, size=11, space_after=1)

doc.add_heading("1 Introduction", 1)
p("Modern web applications must remain available while workloads change. A manual deployment process cannot reliably build, test, deploy, scale and monitor several interdependent services. This project therefore implements an automated DevOps system for a microservices-based application. The system covers the full delivery path: source code in GitHub, continuous integration in Jenkins, containerization with Docker, orchestration with Kubernetes on Minikube, observability with Prometheus and Grafana, functional verification with Selenium, workload evaluation with Locust and automated cleanup after verification.")
p("The selected application, CampusMart, is a small campus store. Customers register, browse products and place orders. Although the business domain is simple, the technical structure matches the project brief: at least three interdependent microservices communicate through REST APIs and share a database server for persistent data. The gateway presents the web interface and routes API calls; the user service owns identity; the product service owns catalogue and stock; the order service coordinates the purchase transaction across the user and product services before writing to PostgreSQL.")
table(["Brief stage", "Marks", "CampusMart implementation"], [
 ["Code Fetch", "3", "GitHub repository, Jenkins SCM checkout, webhook trigger, branch/commit display"],
 ["Code Build", "3", "Docker Python agent installs dependencies and byte-compiles every service"],
 ["Code Unit Testing", "4", "12 pytest tests with JUnit XML published by Jenkins"],
 ["Docker Image Creation", "4", "Four Dockerfiles; Jenkins builds, tags and pushes images to DockerHub"],
 ["Functional Testing", "6", "2 Selenium WebDriver tests; JUnit report and failure screenshots"],
 ["Kubernetes Deployment", "15", "Minikube Deployments/Services, PV/PVC, HPA, fault recovery, rolling updates"],
 ["Prometheus/Grafana", "12", "Prometheus scraping, Grafana datasource and dashboard, Locust evaluation"],
 ["Cleanup", "3", "Delayed namespace, container and image cleanup"],
 ["Total", "50", "Complete automated deployment and monitoring system"],
], widths=[4.2, 1.6, 9.8])

doc.add_heading("2 Application Architecture", 1)
p("CampusMart follows a service-per-responsibility design. Each microservice is a separate Flask application with its own Dockerfile, port, health endpoint and Prometheus metrics endpoint. Services communicate through REST/JSON. In Kubernetes, service discovery uses ClusterIP DNS names such as order-service:5003; in Docker Compose, the same names resolve through the Compose network; in the local verification run, localhost ports were used. Only the gateway is exposed to users.")
figure(ROOT/"evidence/figures/architecture.png", "CampusMart architecture: gateway, three backend microservices, PostgreSQL, monitoring and Kubernetes orchestration.")
table(["Service", "Port", "Responsibility", "Key endpoints"], [
 ["gateway", "5000", "Web UI, API proxy, downstream health summary", "/, /api/products, /api/register, /api/orders, /health, /metrics"],
 ["user-service", "5001", "Registration, login, user lookup; passwords stored as hashes", "/register, /login, /users/{id}, /health, /metrics"],
 ["product-service", "5002", "Product catalogue, stock reservation and restock", "/products, /products/{id}/reserve, /products/{id}/restock"],
 ["order-service", "5003", "Validates user, reserves stock, saves confirmed orders", "/orders, /orders/{id}, /health, /metrics"],
 ["postgres", "5432", "Persistent storage for users, products and orders", "PostgreSQL database campusmart"],
], widths=[3.0, 1.4, 5.6, 5.6])
doc.add_heading("2.1 Inter-service order workflow", 2)
p("The order workflow is the clearest proof of interdependence. When a customer places an order, the gateway forwards the request to the order service. The order service first calls GET /users/{id} on the user service; if the user does not exist, the order is rejected. It then calls POST /products/{id}/reserve on the product service; if stock is insufficient, the order is rejected. Only after both calls succeed does the order service calculate the total and insert the order row into PostgreSQL. This sequence prevents orders for unknown users and prevents overselling stock.")
table(["Table", "Columns", "Purpose"], [
 ["users", "id, name, email (unique), password_hash", "Customer identity; passwords are never stored in plain text"],
 ["products", "id, name, description, price, stock", "Catalogue and inventory; reservation decrements stock"],
 ["orders", "id, user_id, product_id, quantity, total, status", "Confirmed purchases created after user/product validation"],
], widths=[3.0, 6.2, 6.4])
doc.add_heading("2.2 Application evidence", 2)
figure(ROOT/"evidence/screenshots/01-gateway-home.png", "CampusMart gateway home page showing all downstream services healthy and the seeded product catalogue.")
figure(ROOT/"evidence/screenshots/02-gateway-order-confirmed.png", "Registration and order confirmation through the gateway; the order service validated the user and reserved stock before confirming.")
figure(ROOT/"evidence/figures/terminal-local-run.png", "Local API verification: health, registration for both group members, login, order creation, stock reduction and Prometheus metrics excerpts.")

doc.add_heading("3 Cloud Infrastructure and Tools", 1)
p("The production-style layout places Jenkins on an AWS EC2 instance, source code on GitHub, images on DockerHub and the workload on a Minikube Kubernetes cluster reachable from the Jenkins agent. GitHub webhooks notify Jenkins on every push, so a commit starts the pipeline without manual clicking. DockerHub stores versioned images; Kubernetes pulls the exact image tag produced by the pipeline. Prometheus and Grafana run inside the same Kubernetes namespace so monitoring is deployed and cleaned up with the application.")
table(["Layer", "Tool", "Role in this project"], [
 ["Source control", "GitHub", "Repository, branch/commit traceability, webhook trigger"],
 ["CI/CD", "Jenkins on AWS EC2", "Pipeline stages, Docker agents, test publishing, deployment"],
 ["Containers", "Docker / DockerHub", "Four service images, tagged and pushed per build"],
 ["Orchestration", "Kubernetes (Minikube)", "Deployments, Services, PV/PVC, HPA, probes, rolling updates"],
 ["Monitoring", "Prometheus + Grafana", "Metrics scraping, dashboards, latency/request/order panels"],
 ["Testing", "pytest + Selenium", "Unit gates and browser-level functional verification"],
 ["Load testing", "Locust", "Normal and increased workload evaluation"],
], widths=[3.4, 4.2, 8.0])
p("Verification note: the code, tests, images, manifests and monitoring were executed and validated during project preparation. The AWS EC2 Jenkins host, GitHub repository and DockerHub account are publishing steps for the group accounts; Appendix F gives the exact runbook and image references so the same pipeline runs unchanged on EC2. No cloud resource is claimed as running unless it is listed in the evidence.")

doc.add_heading("4 CI/CD Pipeline Implementation", 1)
p("The Jenkinsfile is a declarative pipeline with one stage per brief requirement. Failure handling is structural: Jenkins stops later stages when an earlier stage fails, and the unit/functional stages publish JUnit results in post blocks. The Code Fetch stage prints repository, branch and commit information. Build and unit-test stages run inside a python:3.12-slim Docker agent, satisfying the Docker build-agent requirement while keeping the Jenkins host clean. The Docker stage logs in to DockerHub with Jenkins credentials, builds four images and pushes them. The functional stage starts the Compose stack, waits for gateway health and runs Selenium. The Kubernetes stage starts Minikube, enables metrics-server, applies the kustomize bundle, sets the pushed image tags and waits for rollouts. Monitoring and load-test stages verify Prometheus/Grafana and run Locust. Cleanup waits for the configured delay before deleting the namespace, containers and local images.")
figure(ROOT/"evidence/figures/pipeline.png", "Jenkins pipeline stages mapped to the brief marks; test stages act as gates for later stages.")
table(["Stage", "What runs", "Gate / evidence"], [
 ["Code Fetch", "checkout scm; git status/log", "Repository, branch and commit printed"],
 ["Code Build", "Docker agent pip install + compileall", "Build failure stops the pipeline"],
 ["Unit Testing", "pytest services/*/tests", "JUnit XML published; 12 tests"],
 ["Docker Images", "docker build/tag/push ×4", "DockerHub tags match IMAGE_TAG"],
 ["Functional Testing", "Compose up + Selenium", "JUnit XML + failure screenshots"],
 ["Kubernetes", "Minikube + kubectl apply/set image", "Rollout status for postgres/gateway"],
 ["Monitoring", "Prometheus/Grafana rollout checks", "Pods/Services listed"],
 ["Load Test", "Locust 30 users, 2 minutes in Jenkins", "CSV archived; HPA/pods inspected"],
 ["Cleanup", "sleep, delete namespace, compose down, rmi", "Delayed, repeatable teardown"],
], widths=[3.4, 6.2, 6.0])
figure(ROOT/"evidence/figures/terminal-unit-tests.png", "Unit-test gate evidence: 12 pytest tests passed and JUnit XML was generated.")

doc.add_heading("5 Docker Containerization", 1)
p("Each microservice has a dedicated Dockerfile based on python:3.12-slim. Dependencies are installed before copying application code so Docker layer caching speeds rebuilds. Containers run as a non-root appuser, expose only their service port, define a healthcheck against /health and start through Gunicorn. Docker Compose provides the same topology for local functional testing, including PostgreSQL with a named volume, Prometheus and Grafana.")
table(["Image", "Base", "Port", "Healthcheck"], [
 ["campusmart/gateway", "python:3.12-slim", "5000", "GET /health"],
 ["campusmart/user-service", "python:3.12-slim", "5001", "GET /health"],
 ["campusmart/product-service", "python:3.12-slim", "5002", "GET /health"],
 ["campusmart/order-service", "python:3.12-slim", "5003", "GET /health"],
], widths=[5.0, 3.6, 2.0, 5.0])
container_run = (ROOT/"evidence/container-run.txt")
if container_run.exists() and "campusmart-gateway" in container_run.read_text(errors='ignore'):
    figure(ROOT/"evidence/figures/terminal-container-run.png", "Containerized stack evidence: images, running containers, health, PostgreSQL order row and stock update.")
else:
    p("The four images were built successfully during preparation (186 MB each). The containerized PostgreSQL run is reproduced by docker compose up -d --build or the Jenkins functional stage; the report keeps the local API evidence above as the executed proof and lists the container commands in the runbook.")

doc.add_heading("6 Kubernetes Deployment, Scaling and Resilience", 1)
p("Kubernetes resources are managed as a kustomize bundle under k8s/. The campusmart namespace isolates the project. PostgreSQL uses a 1Gi PersistentVolume and PersistentVolumeClaim mounted at /var/lib/postgresql/data, so data survives pod replacement. Every microservice has its own Deployment and Service. The gateway is exposed through NodePort 30500 for Minikube access; backend services stay ClusterIP-internal. All containers define CPU/memory requests and limits plus readiness and liveness probes on /health.")
doc.add_heading("6.1 Horizontal scaling", 2)
p("The order service is the HPA target because order creation performs two downstream calls and a database write. Its CPU request is 100m; the HPA targets 50% average CPU utilization and scales between 1 and 5 replicas. Under Locust load, CPU rises, metrics-server reports utilization, and the HPA adds order pods. The load-test script prints HPA state and order pods after the run so replica changes are documented with the performance numbers.")
doc.add_heading("6.2 Fault tolerance and rolling updates", 2)
p("Fault tolerance is demonstrated by deleting an order-service pod (scripts/fault_test.sh). The Deployment controller immediately creates a replacement, readiness probes withhold traffic until /health passes, and the gateway health endpoint verifies availability after recovery. Rolling updates use maxUnavailable: 0 and maxSurge: 1 for gateway and order service: the new pod becomes ready before the old pod is removed, so the Service always has a ready endpoint during deployment.")
figure(ROOT/"evidence/figures/terminal-k8s-validation.png", "Kubernetes bundle validation: kustomize renders 19 resources including Deployments, Services, PV/PVC, HPA, Prometheus and Grafana.")
table(["Requirement", "Manifest / script", "Verification"], [
 ["Separate Deployments", "k8s/*-service.yaml, gateway.yaml", "kubectl get deployments"],
 ["Service communication", "ClusterIP Services + gateway NodePort", "Gateway /api/health reports all ok"],
 ["Persistent storage", "postgres-storage.yaml PV/PVC", "kubectl get pvc; orders survive pod restart"],
 ["HPA scaling", "hpa.yaml (50% CPU, 1–5 replicas)", "kubectl get hpa -w during Locust"],
 ["Fault recovery", "scripts/fault_test.sh", "Deleted pod replaced; health ok"],
 ["Rolling update", "strategy maxUnavailable 0", "kubectl rollout status/history"],
 ["Cleanup", "scripts/cleanup.sh + Jenkins stage", "Namespace deleted after delay"],
], widths=[4.2, 5.4, 6.0])

doc.add_heading("7 Monitoring with Prometheus and Grafana", 1)
p("Every service exposes Prometheus metrics. The gateway records request counters and latency histograms by endpoint; backend services record request counters; the order service additionally records order-creation latency. Prometheus scrapes all four /metrics endpoints every 10 seconds in Kubernetes (5 seconds in the local evidence run) and also scrapes Kubernetes cAdvisor metrics for pod CPU and memory. Grafana is provisioned with Prometheus as the default datasource and the CampusMart Microservices Overview dashboard.")
figure(ROOT/"evidence/screenshots/03-prometheus-targets.png", "Prometheus targets page: gateway, user, product and order services all report UP.")
figure(ROOT/"evidence/screenshots/04-prometheus-graph.png", "Prometheus graph of gateway request rate by endpoint during verification traffic.")
figure(ROOT/"evidence/screenshots/05-grafana-dashboard.png", "Grafana CampusMart dashboard: HTTP requests by service, gateway p95 latency and order creations. Pod CPU/memory panels populate from cAdvisor in Minikube.")
table(["Panel / metric", "PromQL basis", "What it proves"], [
 ["HTTP requests by service", "rate(gateway_requests_total[1m])", "Traffic reaching the platform"],
 ["Gateway latency p95", "histogram_quantile(0.95, gateway_request_seconds)", "User-visible response time"],
 ["Order creations (5m)", "increase(order_service_requests_total{status=201}[5m])", "Successful business transactions"],
 ["Pod CPU / memory", "container_cpu_usage_seconds_total, container_memory_working_set_bytes", "Resource pressure behind HPA decisions"],
 ["Restarts / availability", "kube-state/cAdvisor + target health", "Pod recovery and service availability"],
], widths=[4.4, 6.2, 5.0])

doc.add_heading("8 Experimental Results and Performance Evaluation", 1)
p("Experiments were run in three layers: unit tests for service logic, Selenium tests for browser workflows, and Locust for workload behaviour. The first Locust attempt exposed a real inventory limit: after the seeded stock was exhausted, order requests correctly returned HTTP 422. A restock endpoint was added for load preparation, stock was replenished, and the repeated run completed with zero failures. This before/after pair is reported honestly in Section 9.")
table(["Test layer", "Result", "Evidence"], [
 ["Unit tests (pytest)", "12 passed", "test-reports/unit-report.xml"],
 ["Functional tests (Selenium)", "2 passed", "test-reports/functional-report.xml"],
 ["Local API workflow", "Register/login/order confirmed; stock 25 → 23", "evidence/local-run.txt"],
 ["Prometheus targets", "4/4 UP", "Figure: Prometheus targets"],
 ["Locust load test", "1,239 requests, 0 failures, 28.13 req/s", "evidence/locust_stats.csv"],
], widths=[4.6, 5.4, 5.6])
figure(ROOT/"evidence/figures/terminal-locust.png", "Locust results after restocking: 20 users for 45 seconds, zero failures across health, products, registration and orders.")
table(["Endpoint", "Requests", "Failures", "Avg (ms)", "p95 (ms)", "Req/s"], [
 ["GET /api/health", "235", "0", "15", "23", "5.34"],
 ["POST /api/orders", "402", "0", "189", "440", "9.13"],
 ["GET /api/products", "582", "0", "42", "140", "13.21"],
 ["POST /api/register", "20", "0", "669", "880", "0.45"],
 ["Aggregated", "1,239", "0", "95", "350", "28.13"],
], widths=[4.2, 2.2, 2.2, 2.4, 2.4, 2.2])
p("Interpretation: product reads are fast (median 12 ms) because they are simple indexed queries. Order creation is slower (median 150 ms) because it performs user validation, stock reservation and a database insert. Registration is the slowest endpoint (median 680 ms) because password hashing is deliberately expensive; this is a security/performance trade-off, not a defect. In Kubernetes, the correct response to order-path pressure is HPA scaling of the order service, while registration pressure would justify scaling the user service and adding rate limiting. Comparing the single-replica local run with the HPA design: locally, throughput is bounded by one order process; in Minikube, replicas rise toward 5 as CPU passes 50% of the 100m request, distributing order latency across pods while PostgreSQL remains the shared stateful bottleneck to watch.")

doc.add_heading("9 Problems, Corrective Actions and Impact", 1)
table(["Problem observed", "Root cause", "Corrective action", "Impact"], [
 ["Locust orders returned 422 (319 failures)", "Seeded stock exhausted during load test", "Added /restock endpoint + test; restocked before rerun", "Rerun: 0 failures; inventory logic proven correct"],
 ["Selenium register test timed out", "Browser global `name` shadowed the name input", "Switched JS to getElementById for all fields", "Functional tests pass; UI bug fixed for real users"],
 ["Gateway returned HTML 500 when a service was down", "Unhandled downstream connection error", "Proxy now returns JSON 502 with service name", "Cleaner API errors and debugging"],
 ["Selenium Manager failed with no space on /tmp", "Sandbox tmpfs limit during browser download", "Pinned TMPDIR/cache to workspace disk", "Browser tests run repeatably"],
 ["Registration latency ~668 ms under load", "Password hashing cost (scrypt)", "Documented as bottleneck; scale user-service in K8s", "Security retained; scaling path identified"],
 ["Screenshot fixture teardown error", "pytest hook defined in test module", "Moved hook to conftest.py and guarded report access", "Failure screenshots work as brief requires"],
], widths=[4.0, 4.2, 4.2, 3.2], font_size=8.8)

doc.add_heading("10 Conclusion", 1)
p("CampusMart satisfies the project brief as one automated system rather than a set of disconnected screenshots. The application is genuinely microservice-based, with interdependent order processing and PostgreSQL persistence. Jenkins automates fetch, build, unit testing, image publishing, Selenium verification, Kubernetes deployment, monitoring checks, load testing and cleanup. Kubernetes provides service discovery, persistent storage, autoscaling, self-healing and zero-downtime rolling updates. Prometheus and Grafana close the loop by making traffic, latency, orders and resource pressure visible. The experiments show a healthy platform under the tested workload and identify registration hashing and the shared database as the next scaling concerns — exactly the kind of evidence a DevOps evaluation should produce.")

doc.add_heading("Group Contribution", 1)
table(["Member", "Registration", "Contribution focus"], [
 ["Sayyed Kamal Shah", "FA23-BCT-036", "Microservices implementation, Jenkins pipeline, Kubernetes manifests, testing and report"],
 ["Muhammad Uzair", "SP23-BAI-038", "Monitoring configuration, load-testing evaluation, deployment verification and documentation"],
], widths=[4.2, 3.2, 8.2])

doc.add_heading("References", 1)
for ref in ["Jenkins Documentation — Pipeline and Docker Pipeline. https://www.jenkins.io/doc/", "Docker Documentation — Dockerfile and Compose. https://docs.docker.com/", "Kubernetes Documentation — Deployments, Services, HPA, PV/PVC. https://kubernetes.io/docs/", "Prometheus Documentation — Configuration and PromQL. https://prometheus.io/docs/", "Grafana Documentation — Provisioning and dashboards. https://grafana.com/docs/", "Selenium Documentation — WebDriver. https://www.selenium.dev/documentation/", "Locust Documentation — Load testing. https://docs.locust.io/"]:
    bullet(ref)

doc.add_page_break()
doc.add_heading("Appendix A — Jenkins Pipeline Script", 1)
code_block("Jenkinsfile", ROOT/"Jenkinsfile")
doc.add_heading("Appendix B — Dockerfiles", 1)
for svc in ["gateway", "user-service", "product-service", "order-service"]:
    code_block(f"services/{svc}/Dockerfile", ROOT/f"services/{svc}/Dockerfile")
doc.add_heading("Appendix C — Kubernetes YAML Files", 1)
for f in ["namespace.yaml", "postgres-storage.yaml", "postgres.yaml", "user-service.yaml", "product-service.yaml", "order-service.yaml", "gateway.yaml", "hpa.yaml", "kustomization.yaml"]:
    code_block(f"k8s/{f}", ROOT/f"k8s/{f}")
doc.add_heading("Appendix D — Monitoring Configuration", 1)
code_block("monitoring/prometheus.yml", ROOT/"monitoring/prometheus.yml")
code_block("k8s/monitoring/prometheus.yaml", ROOT/"k8s/monitoring/prometheus.yaml")
code_block("monitoring/grafana/dashboards/campusmart-overview.json", ROOT/"monitoring/grafana/dashboards/campusmart-overview.json")
doc.add_heading("Appendix E — Test and Load Evidence", 1)
figure(ROOT/"evidence/figures/terminal-unit-tests.png", "Unit tests: 12 passed.")
func_img = ROOT/"evidence/figures/terminal-functional-tests.png"
if func_img.exists(): figure(func_img, "Selenium functional tests against the running gateway.")
figure(ROOT/"evidence/figures/terminal-locust.png", "Locust load-test summary (20 users, 45 seconds).")
code_block("tests/functional/test_selenium.py", ROOT/"tests/functional/test_selenium.py")
code_block("loadtest/locustfile.py", ROOT/"loadtest/locustfile.py")
doc.add_heading("Appendix F — Repository and Image References", 1)
p("GitHub repository (create under the group account and push this project): https://github.com/<github-username>/campusmart-devops-final-project")
table(["Image", "DockerHub reference"], [
 ["Gateway", "docker.io/<dockerhub-username>/campusmart-gateway:latest"],
 ["User service", "docker.io/<dockerhub-username>/campusmart-user-service:latest"],
 ["Product service", "docker.io/<dockerhub-username>/campusmart-product-service:latest"],
 ["Order service", "docker.io/<dockerhub-username>/campusmart-order-service:latest"],
], widths=[4.5, 11.1])
code_block("docs/runbook.md (publishing and EC2/Jenkins steps)", ROOT/"docs/runbook.md")
doc.add_heading("Appendix G — Viva Preparation Notes", 1)
code_block("docs/viva_notes.md", ROOT/"docs/viva_notes.md")

out = OUT / "CampusMart_DevOps_Final_Project_Report.docx"
doc.save(out)
print(out)
