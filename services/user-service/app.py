import os
from flask import Flask, jsonify, request
from prometheus_client import CONTENT_TYPE_LATEST, Counter, generate_latest
from sqlalchemy import Column, Integer, String, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker
from werkzeug.security import check_password_hash, generate_password_hash

Base = declarative_base()
REQUESTS = Counter("user_service_requests_total", "Total user-service requests", ["endpoint", "status"])


class User(Base):
    __tablename__ = "users"
    id = Column(Integer, primary_key=True)
    name = Column(String(120), nullable=False)
    email = Column(String(160), unique=True, nullable=False)
    password_hash = Column(String(255), nullable=False)

    def public(self):
        return {"id": self.id, "name": self.name, "email": self.email}


def create_app(database_url=None):
    app = Flask(__name__)
    database_url = database_url or os.getenv("DATABASE_URL", "sqlite:///users.db")
    engine = create_engine(database_url, pool_pre_ping=True, future=True)
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine, future=True)
    app.config["SESSION_FACTORY"] = Session

    @app.after_request
    def count(response):
        REQUESTS.labels(request.path, str(response.status_code)).inc()
        return response

    @app.get("/health")
    def health():
        return jsonify(service="user-service", status="ok")

    @app.get("/metrics")
    def metrics():
        return generate_latest(), 200, {"Content-Type": CONTENT_TYPE_LATEST}

    @app.post("/register")
    def register():
        data = request.get_json(force=True)
        name = (data.get("name") or "").strip()
        email = (data.get("email") or "").strip().lower()
        password = data.get("password") or ""
        if not name or not email or len(password) < 6:
            return jsonify(error="name, email and a 6+ character password are required"), 400
        with Session() as session:
            if session.query(User).filter_by(email=email).first():
                return jsonify(error="email already registered"), 409
            user = User(name=name, email=email, password_hash=generate_password_hash(password))
            session.add(user)
            session.commit()
            return jsonify(user.public()), 201

    @app.post("/login")
    def login():
        data = request.get_json(force=True)
        email = (data.get("email") or "").strip().lower()
        password = data.get("password") or ""
        with Session() as session:
            user = session.query(User).filter_by(email=email).first()
            if not user or not check_password_hash(user.password_hash, password):
                return jsonify(error="invalid email or password"), 401
            return jsonify(message="login successful", user=user.public())

    @app.get("/users/<int:user_id>")
    def get_user(user_id):
        with Session() as session:
            user = session.get(User, user_id)
            if not user:
                return jsonify(error="user not found"), 404
            return jsonify(user.public())

    return app


app = create_app()

if __name__ == "__main__":
    app.run(host="0.0.0.0", port=int(os.getenv("PORT", "5001")))
