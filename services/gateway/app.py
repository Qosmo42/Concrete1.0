import os
import requests
from flask import Flask, jsonify, render_template_string, request
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest

REQUESTS = Counter("gateway_requests_total", "Total gateway requests", ["endpoint", "status"])
LATENCY = Histogram("gateway_request_seconds", "Gateway request latency", ["endpoint"])

HTML = """
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>CampusMart Microservices</title>
  <style>
    body { font-family: Arial, sans-serif; margin: 0; background: #f4f7fb; color: #17233b; }
    header { background: #123a6d; color: white; padding: 28px 40px; }
    main { max-width: 1050px; margin: 28px auto; padding: 0 20px 40px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
    .card { background: white; border-radius: 14px; padding: 18px; box-shadow: 0 8px 24px rgba(18,58,109,.10); }
    button { background: #f59e0b; border: 0; border-radius: 8px; padding: 9px 14px; cursor: pointer; font-weight: bold; }
    input { padding: 9px; border: 1px solid #cbd5e1; border-radius: 8px; margin: 4px; }
    .ok { color: #15803d; font-weight: bold; }
  </style>
</head>
<body>
<header>
  <h1>CampusMart Microservices</h1>
  <p>DevOps final project: Jenkins CI/CD, Docker, Kubernetes, Prometheus and Grafana.</p>
  <p id="health" class="ok">Checking services...</p>
</header>
<main>
  <section class="card">
    <h2>Register</h2>
    <input id="name" placeholder="Full name" value="Sayyed Kamal Shah">
    <input id="email" placeholder="Email" value="kamal@example.com">
    <input id="password" type="password" placeholder="Password" value="secret123">
    <button id="registerBtn">Register</button>
    <p id="registerResult"></p>
  </section>
  <h2>Products</h2>
  <div id="products" class="grid"></div>
  <section class="card">
    <h2>Create order</h2>
    <input id="userId" placeholder="User ID" value="1">
    <input id="productId" placeholder="Product ID" value="1">
    <input id="quantity" placeholder="Quantity" value="1">
    <button id="orderBtn">Place order</button>
    <pre id="orderResult"></pre>
  </section>
</main>
<script>
async function loadHealth() {
  const r = await fetch('/api/health'); const d = await r.json();
  document.getElementById('health').textContent = 'Gateway: ' + d.gateway + ' | User: ' + d.user + ' | Product: ' + d.product + ' | Order: ' + d.order;
}
async function loadProducts() {
  const r = await fetch('/api/products'); const products = await r.json();
  document.getElementById('products').innerHTML = products.map(p => `<article class="card"><h3>${p.name}</h3><p>${p.description}</p><p><strong>Rs. ${p.price}</strong> · Stock: ${p.stock}</p></article>`).join('');
}
document.getElementById('registerBtn').onclick = async () => {
  const body = {name: document.getElementById('name').value, email: document.getElementById('email').value, password: document.getElementById('password').value};
  const r = await fetch('/api/register', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body)});
  const d = await r.json();
  document.getElementById('registerResult').textContent = r.ok ? `Registered user ID ${d.id}` : d.error;
  if (d.id) document.getElementById('userId').value = d.id;
};
document.getElementById('orderBtn').onclick = async () => {
  const body = {user_id: Number(document.getElementById('userId').value), product_id: Number(document.getElementById('productId').value), quantity: Number(document.getElementById('quantity').value)};
  const r = await fetch('/api/orders', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(body)});
  document.getElementById('orderResult').textContent = JSON.stringify(await r.json(), null, 2);
  loadProducts();
};
loadHealth(); loadProducts();
</script>
</body>
</html>
"""


class HttpClient:
    def get(self, url, timeout=5):
        return requests.get(url, timeout=timeout)

    def post(self, url, json=None, timeout=5):
        return requests.post(url, json=json, timeout=timeout)


def create_app(user_service_url=None, product_service_url=None, order_service_url=None, http_client=None):
    app = Flask(__name__)
    urls = {
        "user": (user_service_url or os.getenv("USER_SERVICE_URL", "http://localhost:5001")).rstrip("/"),
        "product": (product_service_url or os.getenv("PRODUCT_SERVICE_URL", "http://localhost:5002")).rstrip("/"),
        "order": (order_service_url or os.getenv("ORDER_SERVICE_URL", "http://localhost:5003")).rstrip("/"),
    }
    http_client = http_client or HttpClient()
    app.config.update(SERVICE_URLS=urls, HTTP_CLIENT=http_client)

    @app.after_request
    def count(response):
        REQUESTS.labels(request.path, str(response.status_code)).inc()
        return response

    def proxy(method, service, path):
        url = f"{urls[service]}{path}"
        try:
            with LATENCY.labels(path).time():
                resp = http_client.post(url, json=request.get_json(silent=True) or {}) if method == "POST" else http_client.get(url)
        except Exception as exc:
            return jsonify(error=f"{service} service unavailable", detail=str(exc)), 502
        try:
            payload = resp.json()
        except ValueError:
            payload = {"error": resp.text}
        return jsonify(payload), resp.status_code

    @app.get("/")
    def home():
        return render_template_string(HTML)

    @app.get("/health")
    def health():
        return jsonify(service="gateway", status="ok")

    @app.get("/api/health")
    def api_health():
        result = {"gateway": "ok"}
        for name, base in urls.items():
            try:
                resp = http_client.get(f"{base}/health", timeout=2)
                result[name] = "ok" if resp.status_code == 200 else f"http {resp.status_code}"
            except Exception:
                result[name] = "unreachable"
        return jsonify(result)

    @app.get("/metrics")
    def metrics():
        return generate_latest(), 200, {"Content-Type": CONTENT_TYPE_LATEST}

    @app.get("/api/products")
    def products():
        return proxy("GET", "product", "/products")

    @app.post("/api/register")
    def register():
        return proxy("POST", "user", "/register")

    @app.post("/api/login")
    def login():
        return proxy("POST", "user", "/login")

    @app.post("/api/orders")
    def create_order():
        return proxy("POST", "order", "/orders")

    @app.get("/api/orders")
    def orders():
        return proxy("GET", "order", "/orders")

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "5000")))
