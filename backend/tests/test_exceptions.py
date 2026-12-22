from fastapi import FastAPI
from fastapi.testclient import TestClient

from backend.app.core.exceptions import (
    AppException,
    register_exception_handlers,
)


def create_test_app():

    app = FastAPI(debug=False)

    register_exception_handlers(app)

    @app.get("/application-error")
    def application_error():

        raise AppException(
            message="Dataset not found",
            status_code=404,
            error_code="DATASET_NOT_FOUND",
        )

    @app.get("/unexpected-error")
    def unexpected_error():

        raise RuntimeError("Sensitive internal information")

    return app


def test_application_exception():

    with TestClient(create_test_app()) as client:
        response = client.get("/application-error")

        assert response.status_code == 404

        assert response.json() == {
            "success": False,
            "error": {
                "code": "DATASET_NOT_FOUND",
                "message": "Dataset not found",
            },
        }


def test_unexpected_exception():

    with TestClient(
        create_test_app(),
        raise_server_exceptions=False,
    ) as client:
        response = client.get("/unexpected-error")

        assert response.status_code == 500

        assert response.json()["error"]["code"] == ("INTERNAL_SERVER_ERROR")


def test_sensitive_error_information_hidden():

    with TestClient(
        create_test_app(),
        raise_server_exceptions=False,
    ) as client:
        response = client.get("/unexpected-error")

        assert "Sensitive internal information" not in response.text
