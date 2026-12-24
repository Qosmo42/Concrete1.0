import os
from flask import Flask, jsonify, request
from prometheus_client import CONTENT_TYPE_LATEST, Counter, generate_latest
from sqlalchemy import Column, Float, Integer, String, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

Base = declarative_base()
REQUESTS = Counter("product_service_requests_total", "Total product-service requests", ["endpoint", "status"])


class Product(Base):
    __tablename__ = "products"
    id = Column(Integer, primary_key=True)
    name = Column(String(160), nullable=False)
    description = Column(String(255), nullable=False)
    price = Column(Float, nullable=False)
    stock = Column(Integer, nullable=False)

    def public(self):
        return {"id": self.id, "name": self.name, "description": self.description, "price": self.price, "stock": self.stock}


def seed_products(Session):
    with Session() as session:
        if session.query(Product).count() == 0:
            session.add_all([
                Product(name="Wireless Mouse", description="Ergonomic 2.4GHz wireless mouse", price=2499.0, stock=25),
                Product(name="Mechanical Keyboard", description="Hot-swappable RGB mechanical keyboard", price=8999.0, stock=12),
                Product(name="USB-C Hub", description="7-in-1 USB-C hub with HDMI and card reader", price=5499.0, stock=18),
                Product(name="Laptop Stand", description="Adjustable aluminium laptop stand", price=3999.0, stock=20),
            ])
            session.commit()


def create_app(database_url=None):
    app = Flask(__name__)
    database_url = database_url or os.getenv("DATABASE_URL", "sqlite:///products.db")
    engine = create_engine(database_url, pool_pre_ping=True, future=True)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, future=True)
    seed_products(Session)
    app.config["SESSION_FACTORY"] = Session

    @app.after_request
    def count(response):
        REQUESTS.labels(request.path, str(response.status_code)).inc()
        return response

    @app.get("/health")
    def health():
        return jsonify(service="product-service", status="ok")

    @app.get("/metrics")
    def metrics():
        return generate_latest(), 200, {"Content-Type": CONTENT_TYPE_LATEST}

    @app.get("/products")
    def list_products():
        with Session() as session:
            return jsonify([p.public() for p in session.query(Product).order_by(Product.id).all()])

    @app.get("/products/<int:product_id>")
    def get_product(product_id):
        with Session() as session:
            product = session.get(Product, product_id)
            if not product:
                return jsonify(error="product not found"), 404
            return jsonify(product.public())

    @app.post("/products/<int:product_id>/restock")
    def restock(product_id):
        data = request.get_json(force=True)
        quantity = int(data.get("quantity", 0))
        if quantity <= 0:
            return jsonify(error="quantity must be positive"), 400
        with Session() as session:
            product = session.get(Product, product_id)
            if not product:
                return jsonify(error="product not found"), 404
            product.stock += quantity
            session.commit()
            return jsonify(product.public())

    @app.post("/products/<int:product_id>/reserve")
    def reserve(product_id):
        data = request.get_json(force=True)
        quantity = int(data.get("quantity", 0))
        if quantity <= 0:
            return jsonify(error="quantity must be positive"), 400
        with Session() as session:
            product = session.get(Product, product_id)
            if not product:
                return jsonify(error="product not found"), 404
            if product.stock < quantity:
                return jsonify(error="insufficient stock", stock=product.stock), 409
            product.stock -= quantity
            session.commit()
            return jsonify(product.public())

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "5002")))
