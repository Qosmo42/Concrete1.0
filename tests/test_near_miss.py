"""Near-Miss AI unit tests (synthetic trajectory data only)."""

import math

from modules.analytics.near_miss import (
    NearMissAnalyzer,
    classify_candidate_ttc,
    estimate_pet,
    estimate_ttc,
    paths_intersect,
    segments_intersect,
)
from modules.netra.detection import Detection


def test_estimate_ttc_valid_and_invalid():
    assert math.isclose(estimate_ttc(10.0, 5.0), 2.0)
    assert estimate_ttc(10.0, 0.0) is None
    assert estimate_ttc(10.0, -2.0) is None
    assert estimate_ttc(-1.0, 5.0) is None
    assert estimate_ttc(float("nan"), 5.0) is None


def test_estimate_pet_valid_and_invalid():
    assert math.isclose(estimate_pet(2.0, 3.5), 1.5)
    assert estimate_pet(4.0, 3.0) is None
    assert estimate_pet(-1.0, 2.0) is None
    assert estimate_pet(1.0, float("inf")) is None


def test_classify_candidate_ttc():
    assert classify_candidate_ttc(None) == "NOT_ESTIMATED"
    assert classify_candidate_ttc(1.5, threshold_s=2.0) == "REVIEW_CANDIDATE"
    assert classify_candidate_ttc(3.0, threshold_s=2.0) == "NO_TTC_TRIGGER"


def test_segments_and_paths_intersect():
    assert segments_intersect((0.0, 0.0), (1.0, 1.0), (0.0, 1.0), (1.0, 0.0))
    assert not segments_intersect((0.0, 0.0), (1.0, 0.0), (0.0, 1.0), (1.0, 1.0))
    assert paths_intersect([(0.1, 0.1), (0.5, 0.5)], [(0.5, 0.1), (0.1, 0.5)])
    assert not paths_intersect([(0.1, 0.1), (0.2, 0.2)], [(0.8, 0.8), (0.9, 0.9)])


def test_near_miss_analyzer_detects_closing_pair_synthetic():
    analyzer = NearMissAnalyzer(conflict_zone=(0.35, 0.35, 0.65, 0.65))
    events = []
    # Person moves rightward, motorcycle moves leftward toward same center region.
    for i in range(6):
        t = i * 0.1
        ped_x = 340 + i * 28
        moto_x = 640 - i * 32
        dets = [
            Detection("person", 0.9, (ped_x, 420, ped_x + 40, 560), track_id=1),
            Detection("motorcycle", 0.9, (moto_x, 440, moto_x + 60, 560), track_id=2),
        ]
        events.extend(analyzer.update(dets, 1000, 1000, frame_index=i + 1, timestamp_s=t))

    assert len(analyzer.get_track_summaries()) == 2
    assert len(events) >= 1
    assert events[0].measurement_basis == "image_space_proxy"
    assert "calibration" in events[0].explanation.lower()


def test_near_miss_analyzer_computes_zone_pet_proxy():
    analyzer = NearMissAnalyzer(conflict_zone=(0.40, 0.40, 0.60, 0.60))
    # Frame 1: person inside zone.
    analyzer.update(
        [Detection("person", 0.9, (470, 400, 510, 500), track_id=1)],
        1000, 1000, frame_index=1, timestamp_s=1.0,
    )
    # Frame 2: person leaves zone.
    analyzer.update(
        [Detection("person", 0.9, (680, 400, 720, 500), track_id=1)],
        1000, 1000, frame_index=2, timestamp_s=2.0,
    )
    # Frame 3: motorcycle enters zone 1.0s after person exited.
    ev = analyzer.update(
        [Detection("motorcycle", 0.9, (470, 400, 530, 520), track_id=2)],
        1000, 1000, frame_index=3, timestamp_s=3.0,
    )
    pet_events = [e for e in ev if e.measurement_basis == "conflict_zone_pet_proxy"]
    assert len(pet_events) == 1
    assert math.isclose(pet_events[0].pet_s, 1.0)


def test_near_miss_analyzer_skips_untracked_detections():
    analyzer = NearMissAnalyzer()
    events = analyzer.update(
        [Detection("person", 0.9, (100, 100, 200, 300), track_id=None)],
        1000, 1000, frame_index=1, timestamp_s=0.0,
    )
    assert events == []
    assert analyzer.untracked_observations == 1
