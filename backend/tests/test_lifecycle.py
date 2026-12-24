import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app import (
    classify_text, cosine_similarity, priority_recommendation,
    create_feedback, get_feedback_by_id, update_feedback_status,
    FeedbackIn, StatusUpdateIn, startup
)
from fastapi import BackgroundTasks


def test_classification_detects_camera_disconnect_bug():
    result = classify_text("The camera feed keeps disconnecting during strong winds.")
    assert result["type"] == "Bug"
    assert result["product_area"] == "Camera"
    assert result["severity"] == "High"
    assert result["suggested_team"] == "Engineering"


def test_semantic_similarity_finds_related_camera_language():
    score = cosine_similarity(
        "camera feed disconnects during high winds",
        "camera video drops intermittently in windy conditions",
    )
    assert score >= 0.45


def test_priority_engine_explains_high_customer_impact():
    priority, reasons = priority_recommendation(
        mentions=11,
        accounts=10,
        revenue=220746,
        severity="High",
        urgency="High",
        sentiment="Negative",
        tier="enterprise",
    )
    assert priority in {"P0", "P1"}
    assert any("customer mentions" in reason for reason in reasons)


def test_status_timeline_and_email_flow():
    startup()
    bg = BackgroundTasks()
    
    # 1. Create feedback with customer email
    item = create_feedback(
        FeedbackIn(
            title="Export telemetry logs to CSV",
            description="We need bulk export of flight telemetry logs in CSV format.",
            customer_name="Jordan Bell",
            customer_email="jordan.bell@acme.com",
            note="Escalated via enterprise support"
        ),
        bg
    )
    
    assert item["id"].startswith("FDB-")
    assert item["status"] == "Triaged"
    assert item["customer_email"] == "jordan.bell@acme.com"
    assert len(item["statusHistory"]) >= 2
    assert item["statusHistory"][0]["status"] == "Submitted"
    assert item["statusHistory"][1]["status"] == "Triaged"
    
    # 2. Transition status to In Progress
    up1 = update_feedback_status(
        item["id"],
        StatusUpdateIn(
            status="In Progress",
            note="Engineering has started on the CSV exporter component.",
            changed_by="Engineering Lead"
        ),
        bg
    )
    assert up1["status"] == "In Progress"
    assert len(up1["statusHistory"]) >= 3
    assert up1["statusHistory"][-1]["status"] == "In Progress"
    assert "started on the CSV exporter" in up1["statusHistory"][-1]["note"]
    
    # 3. Transition status to Done
    up2 = update_feedback_status(
        item["id"],
        StatusUpdateIn(
            status="Done",
            note="Feature released in production build v2.4.",
            changed_by="Product Manager"
        ),
        bg
    )
    assert up2["status"] == "Done"
    assert len(up2["statusHistory"]) >= 4
    assert up2["statusHistory"][-1]["status"] == "Done"
    
    # 4. Fetch full timeline
    fetched = get_feedback_by_id(item["id"])
    assert fetched["id"] == item["id"]
    assert len(fetched["statusHistory"]) == len(up2["statusHistory"])
