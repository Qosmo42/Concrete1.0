from __future__ import annotations

from pathlib import Path
from types import SimpleNamespace

import pytest

from vagaxcore.core import areas
from vagaxcore.core.config import load_pack
from vagaxcore.onboarding import wizard
from vagaxcore.sources import linkedin_public


def _run(tmp_path: Path, statuses: list[int], **options: object) -> tuple[dict, float]:
    now = [0.0]
    answers = iter(statuses)

    def sleep(seconds: float) -> None:
        now[0] += seconds

    config = {
        "search": {"queries": ["a", "b", "c"]},
        "sources": {"linkedin_public": {"delay_seconds": 5, "max_pages": 1, **options}},
    }
    linkedin_public.fetch(
        config,
        get=lambda *_a, **_k: SimpleNamespace(status_code=next(answers, 200), text=""),
        sleep=sleep, clock=lambda: now[0], state_path=tmp_path / "state.json",
    )
    return linkedin_public.LAST_STATS, now[0]


def test_four_blocks_in_a_row_stop_the_source(tmp_path: Path) -> None:
    stats, _ = _run(tmp_path, [200, *[429] * 10])
    assert (stats["stopped"], stats["blocks"], stats["requests"]) == ("bloqueio", 4, 1)


def test_a_wait_never_goes_past_the_time_limit(tmp_path: Path) -> None:
    stats, elapsed = _run(tmp_path, [200, 429, 429, 429], time_budget_minutes=3)
    assert (stats["stopped"], stats["done"]) == ("tempo", 1)
    assert elapsed <= 180
    # The next run starts from the search that was left.
    assert linkedin_public._load_state(tmp_path / "state.json")["cursor"] == 1


@pytest.mark.parametrize("title", ["Brand Designer", "Designer de Marca", "Pesquisador UX", "UX UI Designer"])
def test_terms_no_longer_searched_are_still_recognized(title: str) -> None:
    design = areas.areas_for_pack(load_pack("design-br"))[0]
    assert areas.title_evidence({"title": title}, design)
    assert areas.specialty_matches({"title": title}, design)


def test_design_engineer_is_still_known_by_the_pack() -> None:
    design = areas.areas_for_pack(load_pack("design-br"))[0]
    assert "ux_ui" in areas.specialty_matches({"title": "Design Engineer", "description": "Figma"}, design)


def _config(area: str) -> dict:
    pack = "design-br" if area == "design" else "tech-br"
    return wizard.build_initial_files(
        pack_name=pack, pack=load_pack(pack), display_name="A", level="junior", city="Curitiba", state_code="PR", area=area,
    )[0]


def _group_size(config: dict) -> int:
    return config["sources"]["linkedin_public"]["group_size"]


def test_design_joins_more_terms_in_each_linkedin_search() -> None:
    assert (_group_size(_config("design")), _group_size(_config("programming"))) == (5, 3)


@pytest.mark.parametrize(
    ("before", "saved", "after", "expected"),
    [("programming", 3, "design", 5), ("design", 5, "programming", 3), ("design", 3, "design", 3), ("programming", 4, "design", 4)],
)
def test_group_size_follows_the_area_and_keeps_manual_values(before: str, saved: int, after: str, expected: int) -> None:
    previous, config = _config(before), _config(after)
    previous["sources"]["linkedin_public"]["group_size"] = saved
    wizard.keep_manual_settings(config, previous)
    assert _group_size(config) == expected
