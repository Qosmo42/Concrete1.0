import os
import requests
from flask import Flask, jsonify, request
from prometheus_client import CONTENT_TYPE_LATEST, Counter, Histogram, generate_latest
from sqlalchemy import Column, Float, Integer, String, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

Base = declarative_base()
REQUESTS = Counter("order_service_requests_total", "Total order-service requests", ["endpoint", "status"])
ORDER_LATENCY = Histogram("order_create_seconds", "Time spent creating an order")


class Order(Base):
    __tablename__ = "orders"
    id = Column(Integer, primary_key=True)
    user_id = Column(Integer, nullable=False)
    product_id = Column(Integer, nullable=False)
    quantity = Column(Integer, nullable=False)
    total = Column(Float, nullable=False)
    status = Column(String(40), nullable=False, default="confirmed")

    def public(self):
        return {"id": self.id, "user_id": self.user_id, "product_id": self.product_id, "quantity": self.quantity, "total": self.total, "status": self.status}


class HttpClient:
    def get(self, url, timeout=5):
        return requests.get(url, timeout=timeout)

    def post(self, url, json=None, timeout=5):
        return requests.post(url, json=json, timeout=timeout)


def create_app(database_url=None, user_service_url=None, product_service_url=None, http_client=None):
    app = Flask(__name__)
    database_url = database_url or os.getenv("DATABASE_URL", "sqlite:///orders.db")
    user_service_url = (user_service_url or os.getenv("USER_SERVICE_URL", "http://localhost:5001")).rstrip("/")
    product_service_url = (product_service_url or os.getenv("PRODUCT_SERVICE_URL", "http://localhost:5002")).rstrip("/")
    http_client = http_client or HttpClient()
    engine = create_engine(database_url, pool_pre_ping=True, future=True)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, future=True)
    app.config.update(SESSION_FACTORY=Session, USER_SERVICE_URL=user_service_url, PRODUCT_SERVICE_URL=product_service_url, HTTP_CLIENT=http_client)

    @app.after_request
    def count(response):
        REQUESTS.labels(request.path, str(response.status_code)).inc()
        return response

    @app.get("/health")
    def health():
        return jsonify(service="order-service", status="ok")

    @app.get("/metrics")
    def metrics():
        return generate_latest(), 200, {"Content-Type": CONTENT_TYPE_LATEST}

    @app.post("/orders")
    @ORDER_LATENCY.time()
    def create_order():
        data = request.get_json(force=True)
        user_id = int(data.get("user_id", 0))
        product_id = int(data.get("product_id", 0))
        quantity = int(data.get("quantity", 0))
        if user_id <= 0 or product_id <= 0 or quantity <= 0:
            return jsonify(error="user_id, product_id and positive quantity are required"), 400
        user_resp = http_client.get(f"{user_service_url}/users/{user_id}")
        if user_resp.status_code != 200:
            return jsonify(error="user validation failed", detail=user_resp.text), 422
        reserve_resp = http_client.post(f"{product_service_url}/products/{product_id}/reserve", json={"quantity": quantity})
        if reserve_resp.status_code != 200:
            return jsonify(error="product reservation failed", detail=reserve_resp.text), 422
        product = reserve_resp.json()
        total = round(float(product["price"]) * quantity, 2)
        with Session() as session:
            order = Order(user_id=user_id, product_id=product_id, quantity=quantity, total=total)
            session.add(order)
            session.commit()
            return jsonify(order.public()), 201

    @app.get("/orders")
    def list_orders():
        with Session() as session:
            return jsonify([o.public() for o in session.query(Order).order_by(Order.id).all()])

    @app.get("/orders/<int:order_id>")
    def get_order(order_id):
        with Session() as session:
            order = session.get(Order, order_id)
            if not order:
                return jsonify(error="order not found"), 404
            return jsonify(order.public())

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "5003")))
