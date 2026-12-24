import random
import time
from locust import HttpUser, between, task


class CampusMartUser(HttpUser):
    wait_time = between(0.2, 1.0)

    def on_start(self):
        suffix = f"{int(time.time() * 1000)}{random.randint(100,999)}"
        response = self.client.post("/api/register", json={
            "name": "Load Test User",
            "email": f"load{suffix}@example.com",
            "password": "secret123",
        }, name="/api/register")
        self.user_id = response.json().get("id", 1) if response.status_code in (200, 201) else 1

    @task(5)
    def view_products(self):
        self.client.get("/api/products", name="/api/products")

    @task(2)
    def health(self):
        self.client.get("/api/health", name="/api/health")

    @task(3)
    def place_order(self):
        self.client.post("/api/orders", json={
            "user_id": self.user_id,
            "product_id": random.randint(1, 4),
            "quantity": 1,
        }, name="/api/orders")
