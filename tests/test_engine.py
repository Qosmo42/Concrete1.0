import random
from datetime import timedelta

import pytest

from support_game.game import budget, events, final, lifecycle, unpopular, voting
from support_game.game.metrics import current_metrics, health_index
from support_game.game.models import Ballot, GameError, Stage, VoteStatus

from .conftest import NOW, participants

PLAYERS = [101, 102, 103, 104, 105]
STRATEGY = ("ai", "knowledge_base", "training", "routing")  # 4 + 3 + 2 + 2 = 11 > 10
VALID_STRATEGY = ("ai", "knowledge_base", "routing")  # 9


def to_stage(content, state, stage):
    while state.stage is not stage:
        if state.stage is Stage.BUDGET and not state.strategy_adopted:
            state = adopt(content, state, VALID_STRATEGY)
        state = lifecycle.advance_stage(content, state, NOW)
    return state


def vote_all(content, state, ballot=Ballot.YES, voters=PLAYERS):
    result = None
    vote_id = state.vote.id
    for uid in voters:
        state, result = voting.cast_ballot(content, state, uid, vote_id, ballot)
    return state, result


def adopt(content, state, ids):
    state = voting.open_strategy_vote(content, state, ids)
    state, _ = vote_all(content, state)
    return state


# --- lifecycle ---------------------------------------------------------------


def test_new_game_deals_unique_roles_and_goals(content, game):
    assert game.stage is Stage.ROLES
    assert len({p.role_id for p in game.players}) == 5
    assert len({p.goal_id for p in game.players}) == 5
    assert game.timer is not None and game.timer.deadline == NOW + timedelta(minutes=10)


def test_new_game_rejects_too_many_or_too_few_players(content):
    with pytest.raises(GameError, match="Ролей всего"):
        lifecycle.new_game(content, participants(6), random.Random(1), NOW)
    with pytest.raises(GameError, match="минимум"):
        lifecycle.new_game(content, participants(1), random.Random(1), NOW)


def test_cannot_leave_budget_stage_without_adopted_strategy(content, game):
    state = lifecycle.advance_stage(content, game, NOW)
    assert state.stage is Stage.BUDGET
    with pytest.raises(GameError, match="общую стратегию"):
        lifecycle.advance_stage(content, state, NOW)


def test_full_walkthrough_reaches_finished(content, game):
    state = to_stage(content, game, Stage.REVEAL)
    assert state.timer is None
    state = lifecycle.advance_stage(content, state, NOW)
    assert state.is_finished and state.finished_at == NOW
    with pytest.raises(GameError):
        lifecycle.advance_stage(content, state, NOW)


def test_card_seen_and_abort(content, game):
    state = lifecycle.mark_card_seen(game, 101)
    assert state.player(101).card_seen and not game.player(101).card_seen
    state = voting.open_strategy_vote(content, lifecycle.advance_stage(content, state, NOW), VALID_STRATEGY)
    aborted = lifecycle.abort_game(state, NOW)
    assert aborted.is_finished and aborted.vote is None
    assert aborted.vote_history[-1].status is VoteStatus.CANCELLED


def test_timers_extend_stop_and_expire(content, game):
    extended = lifecycle.extend_timer(game, 2, NOW)
    assert extended.timer.deadline == game.timer.deadline + timedelta(minutes=2)
    assert extended.timer.id != game.timer.id
    assert lifecycle.expire_timer(extended, game.timer.id).timer == extended.timer
    assert lifecycle.expire_timer(extended, extended.timer.id).timer is None
    assert lifecycle.mark_timer_warned(extended, extended.timer.id).timer.warning_sent
    stopped = lifecycle.stop_timer(extended)
    with pytest.raises(GameError):
        lifecycle.stop_timer(stopped)
    assert lifecycle.extend_timer(stopped, 3, NOW).timer.deadline == NOW + timedelta(minutes=3)


# --- budget -------------------------------------------------------------------


def test_budget_proposal_validation(content, game):
    state = to_stage(content, game, Stage.BUDGET)
    with pytest.raises(GameError, match="превышает бюджет"):
        budget.submit_budget_proposal(content, state, 101, STRATEGY, "")
    with pytest.raises(GameError, match="хотя бы один"):
        budget.submit_budget_proposal(content, state, 101, (), "")
    with pytest.raises(GameError, match="не участвуете"):
        budget.submit_budget_proposal(content, state, 999, VALID_STRATEGY, "")

    state = budget.submit_budget_proposal(content, state, 101, VALID_STRATEGY, "  ИИ спасёт  ")
    state = budget.submit_budget_proposal(content, state, 101, ("training",), "")
    assert len(state.budget_proposals) == 1
    assert state.budget_proposals[0].project_ids == ("training",)


def test_mask_roundtrip(content):
    ids = ("ai", "routing", "root_cause")
    assert budget.ids_from_mask(content, budget.mask_from_ids(content, ids)) == ids


# --- voting -------------------------------------------------------------------


def test_strategy_requires_unanimity_and_applies_effects(content, game):
    state = to_stage(content, game, Stage.BUDGET)
    before = current_metrics(content, state)

    state = voting.open_strategy_vote(content, state, VALID_STRATEGY)
    state, result = vote_all(content, state, voters=PLAYERS[:4])
    assert result is None and state.vote is not None
    state, result = voting.cast_ballot(content, state, 105, state.vote.id, Ballot.NO)
    assert result.status is VoteStatus.REJECTED and not state.strategy_adopted

    state = adopt(content, state, VALID_STRATEGY)
    after = current_metrics(content, state)
    assert state.strategy == VALID_STRATEGY
    assert after["speed"] == before["speed"] + 15 + 10 + 10


def test_majority_vote_and_early_close(content, game):
    state = to_stage(content, game, Stage.EVENTS)
    state = events.open_next_event(content, state, NOW)
    state = voting.open_event_vote(content, state, "Убираем обучение", "Фокус на ИИ")
    state, _ = voting.cast_ballot(content, state, 101, state.vote.id, Ballot.YES)
    state, _ = voting.cast_ballot(content, state, 102, state.vote.id, Ballot.YES)
    state, _ = voting.cast_ballot(content, state, 103, state.vote.id, Ballot.YES)
    state, result = voting.close_vote(content, state)
    assert result.status is VoteStatus.ADOPTED
    assert state.current_event.decision.operational == "Убираем обучение"


def test_veto_blocks_once_per_game(content, game):
    state = to_stage(content, game, Stage.BUDGET)
    state = voting.open_strategy_vote(content, state, VALID_STRATEGY)
    vote_id = state.vote.id
    state, result = voting.veto(content, state, 102, vote_id, "Лучше база знаний и обучение")
    assert result.status is VoteStatus.VETOED and state.vote is None
    assert state.player(102).veto_used

    state = voting.open_strategy_vote(content, state, ("knowledge_base", "training"))
    with pytest.raises(GameError, match="уже использовали"):
        voting.veto(content, state, 102, state.vote.id, "ещё раз")
    with pytest.raises(GameError, match="завершено"):
        voting.cast_ballot(content, state, 101, vote_id, Ballot.YES)
    with pytest.raises(GameError, match="пустым"):
        voting.veto(content, state, 103, state.vote.id, "   ")


def test_only_one_vote_at_a_time_and_cancel(content, game):
    state = to_stage(content, game, Stage.BUDGET)
    state = voting.open_strategy_vote(content, state, VALID_STRATEGY)
    with pytest.raises(GameError, match="текущее голосование"):
        voting.open_strategy_vote(content, state, ("training",))
    with pytest.raises(GameError, match="текущее голосование"):
        lifecycle.advance_stage(content, state, NOW)
    state, result = voting.cancel_vote(state)
    assert result.status is VoteStatus.CANCELLED
    with pytest.raises(GameError):
        voting.cancel_vote(state)


# --- events -------------------------------------------------------------------


def test_budget_cut_event_requires_dropping_exactly_one_project(content, game):
    state = to_stage(content, game, Stage.EVENTS)
    state = events.open_next_event(content, state, NOW)
    assert state.budget_limit == 8
    assert budget.pending_drop(content, state) is not None

    with pytest.raises(GameError, match="ровно от одного"):
        voting.open_strategy_vote(content, state, ("ai",))
    with pytest.raises(GameError, match="ровно от одного"):
        voting.open_strategy_vote(content, state, ("knowledge_base", "routing", "training"))

    state = adopt(content, state, ("ai", "knowledge_base"))
    assert budget.pending_drop(content, state) is None
    assert state.strategy == ("ai", "knowledge_base")


def test_event_impact_includes_mitigations(content, game):
    state = to_stage(content, game, Stage.EVENTS)
    state = events.open_next_event(content, state, NOW)
    impact = events.event_impact(content, state, content.event("ai_race"))
    reasons = [change.reason for change in impact]
    assert reasons[0].startswith("Событие")
    assert any("Внедрение ИИ" in reason for reason in reasons)
    assert not any("Автоматизация" in reason for reason in reasons)


def test_events_open_in_order_until_exhausted(content, game):
    state = to_stage(content, game, Stage.EVENTS)
    for event in content.events:
        state = events.open_next_event(content, state, NOW)
        assert state.current_event.event_id == event.id
        if event.requires_drop:
            state = adopt(content, state, ("ai", "knowledge_base"))
    with pytest.raises(GameError, match="Все события"):
        events.open_next_event(content, state, NOW)


def test_drop_obligation_blocks_next_event_and_stage(content, game):
    state = events.open_next_event(content, to_stage(content, game, Stage.EVENTS), NOW)
    with pytest.raises(GameError, match="откажитесь от одного проекта"):
        events.open_next_event(content, state, NOW)
    with pytest.raises(GameError, match="откажитесь от одного проекта"):
        lifecycle.advance_stage(content, state, NOW)
    state = adopt(content, state, ("ai", "routing"))
    assert events.open_next_event(content, state, NOW).current_event.event_id == "ai_race"


def test_dropping_the_only_project_is_allowed(content, game):
    state = adopt(content, lifecycle.advance_stage(content, game, NOW), ("staff",))
    state = events.open_next_event(content, lifecycle.advance_stage(content, state, NOW), NOW)
    state = adopt(content, state, ())
    assert state.strategy == () and budget.pending_drop(content, state) is None


def test_budget_changing_surprise_waits_for_open_vote(content, game):
    state = voting.open_strategy_vote(content, lifecycle.advance_stage(content, game, NOW), VALID_STRATEGY)
    for surprise_id in ("budget_shrink", "hiring_freeze"):
        with pytest.raises(GameError, match="текущее голосование"):
            events.apply_surprise(content, state, surprise_id)
    assert events.apply_surprise(content, state, "new_channel").vote is not None


def test_event_never_raises_a_budget_already_cut_by_surprise(content, game):
    state = to_stage(content, game, Stage.EVENTS)
    state = events.apply_surprise(content, events.apply_surprise(content, state, "budget_shrink"), "budget_shrink")
    assert state.budget_limit == 6
    assert events.open_next_event(content, state, NOW).budget_limit == 6


def test_event_proposals_are_upserted(content, game):
    state = to_stage(content, game, Stage.EVENTS)
    with pytest.raises(GameError, match="не открыл"):
        events.submit_event_proposal(content, state, 101, "a", "b")
    state = events.open_next_event(content, state, NOW)
    state = events.submit_event_proposal(content, state, 101, "a", "b")
    state = events.submit_event_proposal(content, state, 101, "c", "d")
    assert [p.operational for p in state.current_event.proposals] == ["c"]


def test_surprise_ban_removes_project_and_reverts_effects(content, game):
    state = to_stage(content, game, Stage.BUDGET)
    state = adopt(content, state, ("staff", "training"))
    cost_before = current_metrics(content, state)["cost"]
    state = events.apply_surprise(content, state, "hiring_freeze")
    assert "staff" not in state.strategy and "staff" in state.banned_projects
    assert current_metrics(content, state)["cost"] == cost_before - 20
    with pytest.raises(GameError, match="недоступно"):
        voting.open_strategy_vote(content, state, ("staff",))


def test_surprise_budget_shrink_and_custom_announcement(content, game):
    state = events.apply_surprise(content, game, "budget_shrink")
    assert state.budget_limit == content.budget - 2
    state = events.announce(content, state, "Новый регулятор")
    assert state.surprises[-1].text == "Новый регулятор"
    with pytest.raises(GameError):
        events.apply_surprise(content, state, "unknown")


def test_manual_adjustment_and_clamping(content, game):
    state = game
    for _ in range(30):
        state = events.adjust_metric(content, state, "team", 5, "Оценка ведущего")
    assert current_metrics(content, state)["team"] == 100
    with pytest.raises(GameError):
        events.adjust_metric(content, state, "team", 0, "x")
    with pytest.raises(GameError):
        events.adjust_metric(content, state, "nope", 5, "x")


def test_health_index_inverts_cost(content):
    best = {"satisfaction": 100, "speed": 100, "cost": 0, "team": 100}
    assert health_index(content, best) == 100


# --- stage 4 and 5 ------------------------------------------------------------


def test_unpopular_defense_rotation_and_questions(content, game):
    state = to_stage(content, game, Stage.UNPOPULAR)
    with pytest.raises(GameError, match="никто не сформулировал"):
        unpopular.next_speaker(content, state, NOW)
    state = unpopular.submit_unpopular(content, state, 103, "Отказаться от индивидуальных KPI")
    state = unpopular.submit_unpopular(content, state, 101, "Пересмотреть SLA")

    state = unpopular.next_speaker(content, state, NOW)
    assert state.speaker_id == 101
    with pytest.raises(GameError, match="самому себе"):
        unpopular.ask_question(content, state, 101, "?")
    state = unpopular.ask_question(content, state, 102, "А что скажут клиенты?")
    with pytest.raises(GameError, match="поздно"):
        unpopular.submit_unpopular(content, state, 101, "Передумал")

    state = unpopular.next_speaker(content, state, NOW)
    assert state.speaker_id == 103
    state = unpopular.next_speaker(content, state, NOW)
    assert state.speaker_id is None and state.timer is None
    assert unpopular.entry_of(state, 101).questions[0].text == "А что скажут клиенты?"
    with pytest.raises(GameError, match="Все уже"):
        unpopular.next_speaker(content, state, NOW)


def test_strategy_sentences_commitments_and_reflections(content, game):
    state = to_stage(content, game, Stage.STRATEGY)
    state = final.submit_sentence_proposal(content, state, 101, "vision", "Проактивной")
    state = voting.open_sentence_vote(content, state, "vision", "Проактивной и человечной")
    state, result = vote_all(content, state)
    assert result.status is VoteStatus.ADOPTED
    assert state.sentence_text("vision") == "Проактивной и человечной"

    with pytest.raises(GameError, match="Такого пункта"):
        final.submit_sentence_proposal(content, state, 101, "unknown", "x")
    state = final.submit_commitment(content, state, 101, "Базу знаний")
    with pytest.raises(GameError):
        final.submit_reflection(content, state, 101, "рано")
    state = lifecycle.advance_stage(content, state, NOW)
    state = final.submit_reflection(content, state, 101, "Продвигал автоматизацию")
    assert state.reflections[0].text == "Продвигал автоматизацию"


def test_text_length_is_limited(content, game):
    state = to_stage(content, game, Stage.UNPOPULAR)
    with pytest.raises(GameError, match="слишком длинный"):
        unpopular.submit_unpopular(content, state, 101, "x" * (content.limits.max_text_length + 1))
