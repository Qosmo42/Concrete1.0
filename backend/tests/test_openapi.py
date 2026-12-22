from __future__ import annotations

from typing import Any

from fastapi import FastAPI

try:
    from openapi_spec_validator import validate
except ModuleNotFoundError:  # The structural assertions remain runnable without the extra.
    validate = None


def _response_schema(
    document: dict[str, Any],
    *,
    path: str,
    method: str,
    status_code: str,
) -> dict[str, Any]:
    response = document["paths"][path][method]["responses"][status_code]
    return response["content"]["application/json"]["schema"]


def test_openapi_contains_initial_api_surface_and_is_valid(app: FastAPI) -> None:
    document = app.openapi()
    if validate is not None:
        validate(document)

    expected_paths = {
        "/health",
        "/ready",
        "/health/live",
        "/version",
        "/api/v1/dashboard",
        "/api/v1/meetings",
        "/api/v1/meetings/{meeting_id}/seal",
        "/api/v1/meetings/{meeting_id}/audio",
        "/api/v1/meetings/{meeting_id}/transcript",
        "/api/v1/meetings/{meeting_id}/analysis",
        "/api/v1/meetings/{meeting_id}/status",
        "/api/v1/meetings/{meeting_id}/speakers",
        "/api/v1/meetings/{meeting_id}/speakers/{speaker_label}/identity",
        "/api/v1/people",
        "/api/v1/people/{person_id}",
        "/api/v1/people/{person_id}/appearances",
        "/api/v1/people/{person_id}/relationship-graph",
        "/api/v1/relationships",
        "/api/v1/relationships/{relationship_id}",
        "/api/v1/relationships/{relationship_id}/confirm",
        "/api/v1/relationships/{relationship_id}/reject",
        "/api/v1/relationship-graph",
        "/api/v1/project-authorizations",
        "/api/v1/project-authorizations/{profile_id}",
        "/api/v1/project-authorizations/{profile_id}/activate",
        "/api/v1/project-authorizations/{profile_id}/deactivate",
        "/api/v1/project-authorizations/{profile_id}/preview",
        "/api/v1/privacy/settings",
        "/api/v1/privacy/cleanup/preview",
        "/api/v1/privacy/cleanup/execute",
        "/api/v1/backups",
        "/api/v1/backups/{backup_id}",
        "/api/v1/backups/{backup_id}/verify",
        "/api/v1/backups/{backup_id}/restore/preview",
        "/api/v1/backups/{backup_id}/restore",
        "/api/v1/exports/preview",
        "/api/v1/exports",
        "/api/v1/exports/{export_id}",
        "/api/v1/exports/{export_id}/download",
        "/api/v1/jobs/{job_id}",
        "/api/v1/jobs/{job_id}/retry",
        "/api/v1/analysis-jobs/{job_id}/retry",
        "/api/v1/analysis-jobs/{job_id}",
        "/api/v1/analysis-candidates/{candidate_id}",
        "/api/v1/analysis-candidates",
        "/api/v1/analysis-candidates/batch-confirm",
        "/api/v1/analysis-candidates/batch-reject",
        "/api/v1/analysis-candidates/{candidate_id}/confirm",
        "/api/v1/analysis-candidates/{candidate_id}/reject",
        "/api/v1/analysis-candidates/{candidate_id}/publish",
        "/api/v1/meetings/{meeting_id}/knowledge-objects",
        "/api/v1/knowledge-objects/{knowledge_object_id}",
        "/api/v1/knowledge-objects",
        "/api/v1/knowledge-objects/{knowledge_object_id}/deactivate",
        "/api/v1/knowledge-objects/{knowledge_object_id}/reactivate",
        "/api/v1/knowledge-objects/{knowledge_object_id}/reindex",
        "/api/v1/uploads",
        "/api/v1/uploads/{upload_id}/parts/{part_number}/complete",
        "/api/v1/uploads/{upload_id}/freeze",
        "/api/v1/processing-tasks",
        "/api/v1/processing-tasks/internal/claim",
        "/api/v1/processing-tasks/{task_id}/results",
        "/api/v1/results/{result_id}/confirm",
        "/api/v1/knowledge-indexes",
        "/api/v1/search",
        "/api/v1/qa",
        "/api/v1/digital-avatar/grants",
        "/api/v1/digital-avatar/tokens/exchange",
        "/api/v1/voice-qa/avatar-token",
    }
    assert expected_paths <= set(document["paths"])
    assert document["info"]["version"] == "9.8.7"
    locator = document["components"]["schemas"]["SourceLocator"]
    assert {"meeting_id", "candidate_id", "segment_id"} <= set(
        locator["properties"]
    )
    assert locator["additionalProperties"] is False
    qa_request = document["components"]["schemas"]["QARequest"]
    assert "synthesize_answer_audio" not in qa_request["properties"]
    qa_response = document["components"]["schemas"]["QAResponseData"]
    assert "answer_audio_base64" not in qa_response["properties"]


def test_openapi_documents_unified_error_schema(app: FastAPI) -> None:
    document = app.openapi()
    schemas = document["components"]["schemas"]

    error_schema = schemas["ErrorResponse"]
    assert {"error", "meta"} <= set(error_schema["required"])
    assert set(error_schema["properties"]) == {"success", "error", "meta"}
    success_property = error_schema["properties"]["success"]
    assert (
        success_property.get("const") is False
        or success_property.get("enum") == [False]
        or success_property.get("default") is False
    )
    assert error_schema["properties"]["error"]["$ref"].endswith("/ErrorBody")
    assert error_schema["properties"]["meta"]["$ref"].endswith("/ResponseMeta")

    for status_code in ("400", "401", "403", "404", "409", "422", "500", "503"):
        schema = _response_schema(
            document,
            path="/api/v1/uploads/{upload_id}/freeze",
            method="post",
            status_code=status_code,
        )
        assert schema["$ref"].endswith("/ErrorResponse")

    validation_schema = _response_schema(
        document,
        path="/api/v1/meetings",
        method="post",
        status_code="422",
    )
    assert validation_schema["$ref"].endswith("/ErrorResponse")

    replay_schema = _response_schema(
        document,
        path="/api/v1/meetings/{meeting_id}/audio",
        method="post",
        status_code="200",
    )
    assert replay_schema["$ref"].endswith("/SuccessResponse_AudioUploadRead_")


def test_openapi_documents_audio_multipart_contract(app: FastAPI) -> None:
    document = app.openapi()
    operation = document["paths"]["/api/v1/meetings/{meeting_id}/audio"]["post"]
    header = next(
        parameter
        for parameter in operation["parameters"]
        if parameter["name"] == "Idempotency-Key"
    )
    assert header["in"] == "header"
    assert header["required"] is True

    body_schema_ref = operation["requestBody"]["content"]["multipart/form-data"][
        "schema"
    ]["$ref"]
    body_schema = document["components"]["schemas"][body_schema_ref.rsplit("/", 1)[1]]
    assert set(body_schema["required"]) == {"file", "sha256"}
    assert set(body_schema["properties"]) == {"file", "sha256"}
