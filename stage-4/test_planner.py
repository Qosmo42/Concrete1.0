"""Baseline, shared slots and simultaneous dependency planning checks."""

import copy
import unittest
from unittest.mock import patch

from planner import _starting_policy, choose


def package(ecosystem, name, version):
    return {"ecosystem": ecosystem, "package": name, "version": version}


def deployment(*packages, criticality=1, windows=(0,)):
    return {"criticality": criticality, "windows": list(windows), "packages": list(packages)}


def advisory(ecosystem, name, severity, fixed=None, introduced=None, exploited_day=None):
    return {
        "ecosystem": ecosystem,
        "package": name,
        "severity": severity,
        "likelihood": 0,
        "ranges": [{"introduced": introduced, "fixed": fixed}],
        "published_day": 0,
        "exploited_day": exploited_day,
    }


def upgrade(deployment_id, ecosystem, name, version):
    return {"deployment_id": deployment_id, **package(ecosystem, name, version)}


class StartingPolicyTests(unittest.TestCase):
    def test_keeps_walking_after_saturation_and_moves_to_the_oldest_admissible_target(self):
        state = {
            "deployments": {
                "early": deployment(package("heron", "lib", "1.0")),
                "blocked": deployment(package("plain", "other", "1.0.0")),
                "later": deployment(package("heron", "lib", "2.0")),
            },
            "advisories": {
                "High": advisory("heron", "lib", 100, fixed="3.0", introduced="2.0"),
                "Medium": advisory("plain", "other", 80, fixed="2.0.0"),
                "Low": advisory("heron", "lib", 70, fixed="2.5"),
            },
            "exposures": {"early": {"Low": 0}, "blocked": {"Medium": 0}, "later": {"High": 0, "Low": 0}},
            "releases": {("heron", "lib"): {"1.0": 0, "2.0": 0, "2.5": 0, "3.0": 0},
                         ("plain", "other"): {"1.0.0": 0, "2.0.0": 0}},
        }
        self.assertEqual(_starting_policy(state, 0, 1), [
            upgrade("later", "heron", "lib", "3.0"), upgrade("early", "heron", "lib", "3.0")
        ])

    def test_never_shares_plain_or_collapses_ecosystems(self):
        state = {
            "deployments": {
                "a": deployment(package("plain", "p", "1.0.0"), package("wren", "p", "1.0.0")),
                "b": deployment(package("plain", "p", "1.0.0"), package("heron", "p", "1")),
            },
            "advisories": {"P": advisory("plain", "p", 100, fixed="2.0.0"),
                           "W": advisory("wren", "p", 80, fixed="2.0.0"),
                           "H": advisory("heron", "p", 75, fixed="2")},
            "exposures": {"b": {"H": 0, "P": 0}, "a": {"P": 0, "W": 0}},
            "releases": {("plain", "p"): {"2.0.0": 0}, ("wren", "p"): {"2.0.0": 0},
                         ("heron", "p"): {"2": 0}},
        }
        self.assertEqual(_starting_policy(state, 0, 2), [
            upgrade("a", "plain", "p", "2.0.0"), upgrade("b", "plain", "p", "2.0.0")
        ])
        self.assertEqual(_starting_policy(state, 0, 4), [
            upgrade("a", "plain", "p", "2.0.0"), upgrade("b", "plain", "p", "2.0.0"),
            upgrade("a", "wren", "p", "2.0.0"), upgrade("b", "heron", "p", "2")
        ])

    def test_aliases_yanks_release_day_and_original_spelling(self):
        state = {
            "deployments": {"d": deployment(package("wren", "p", "1.4.0+scan"), windows=(0, 1))},
            "advisories": {"A": advisory("wren", "p", 90, fixed="1.5.0-rc.2+feed")},
            "exposures": {"d": {"A": 0}},
            "releases": {("wren", "p"): {"1.4.0+old": 0, "1.5.0-rc.2+build": 0,
                                         "1.5.0-rc.3+build": 1, "1.5.0-rc.10": 0}},
            "yanked": {("wren", "p", "1.5.0-rc.2+build")},
        }
        self.assertEqual(_starting_policy(state, 0, 1), [upgrade("d", "wren", "p", "1.5.0-rc.10")])
        self.assertEqual(_starting_policy(state, 1, 1), [upgrade("d", "wren", "p", "1.5.0-rc.3+build")])

    def test_freeze_is_inclusive_and_window_is_current(self):
        state = {
            "deployments": {"d": deployment(package("crane", "p", "0:1.0-0"), windows=(0, 1, 2, 4))},
            "advisories": {"A": advisory("crane", "p", 100, fixed="1.0-1")},
            "exposures": {"d": {"A": 0}},
            "releases": {("crane", "p"): {"1.0": 0, "1.0-1": 0}},
            "freezes": {"d": [(1, 2)]},
        }
        self.assertEqual(_starting_policy(state, 0, 1), [upgrade("d", "crane", "p", "1.0-1")])
        for day in (1, 2, 3):
            self.assertEqual(_starting_policy(state, day, 1), [])
        self.assertEqual(_starting_policy(state, 4, 1), [upgrade("d", "crane", "p", "1.0-1")])

    def test_weight_uses_opening_date_criticality_and_exploitation_day(self):
        state = {
            "deployments": {
                "new": deployment(package("plain", "p", "1.0.0"), criticality=3, windows=(1,)),
                "late": deployment(package("plain", "p", "1.0.0"), criticality=2, windows=(1,)),
                "flag": deployment(package("plain", "q", "1.0.0"), criticality=2, windows=(1,)),
            },
            "advisories": {"P": advisory("plain", "p", 100, fixed="2.0.0"),
                           "Q": advisory("plain", "q", 80, fixed="2.0.0", exploited_day=8)},
            "exposures": {"new": {"P": 1}, "late": {"P": 0}, "flag": {"Q": 0}},
            "releases": {("plain", "p"): {"2.0.0": 0}, ("plain", "q"): {"2.0.0": 0}},
        }
        self.assertEqual(_starting_policy(state, 8, 2), [
            upgrade("flag", "plain", "q", "2.0.0"), upgrade("late", "plain", "p", "2.0.0")
        ])

    def test_planner_does_not_mutate_state_and_respects_zero_slots(self):
        state = {
            "deployments": {"d": deployment(package("heron", "p", "1.0.0"))},
            "advisories": {"A": advisory("heron", "p", 0, fixed="2")},
            "exposures": {"d": {"A": 0}},
            "releases": {("heron", "p"): {"1": 0, "2.0": 0}},
            "yanked": set(),
            "freezes": {"d": [(2, 3)]},
        }
        before = copy.deepcopy(state)
        self.assertEqual(choose(state, 0, 1), [upgrade("d", "heron", "p", "2.0")])
        self.assertEqual(state, before)
        self.assertEqual(choose(state, 0, 0), [])
        self.assertEqual(choose({}, 0, 1000), [])


class RiskReductionTests(unittest.TestCase):
    def test_prefers_one_shared_slot_that_closes_more_total_risk(self):
        state = {
            "deployments": {
                "a": deployment(package("heron", "lib", "1.0")),
                "b": deployment(package("heron", "lib", "1.0.0")),
                "plain": deployment(package("plain", "other", "1.0.0")),
            },
            "advisories": {"H": advisory("heron", "lib", 55, fixed="2"),
                           "P": advisory("plain", "other", 100, fixed="2.0.0")},
            "exposures": {"a": {"H": 0}, "b": {"H": 0}, "plain": {"P": 0}},
            "releases": {("heron", "lib"): {"1": 0, "2.0": 0, "2.1": 0},
                         ("plain", "other"): {"2.0.0": 0}},
        }
        self.assertEqual(choose(state, 0, 1), [
            upgrade("a", "heron", "lib", "2.1"), upgrade("b", "heron", "lib", "2.1")
        ])

    def test_revalues_a_group_after_its_deployments_are_chosen_elsewhere(self):
        state = {
            "deployments": {
                "a": deployment(package("heron", "lib", "1"), criticality=5, windows=(2,)),
                "b": deployment(package("heron", "lib", "1"), criticality=5, windows=(2,)),
                "c": deployment(package("heron", "lib", "2"), windows=(2,)),
                "d": deployment(package("plain", "other", "1.0.0"), criticality=2, windows=(2,)),
            },
            "advisories": {
                "A": advisory("heron", "lib", 100, fixed="2", exploited_day=100),
                "B": advisory("heron", "lib", 100, introduced="3"),
                "C": advisory("heron", "lib", 50, introduced="2", fixed="3"),
                "P": advisory("plain", "other", 100, fixed="2.0.0"),
            },
            "exposures": {"a": {"A": 100}, "b": {"A": 100}, "c": {"C": 0}, "d": {"P": 100}},
            "releases": {("heron", "lib"): {"1": 0, "2": 0, "3": 0},
                         ("plain", "other"): {"1.0.0": 0, "2.0.0": 0}},
        }
        self.assertEqual(choose(state, 100, 2), [
            upgrade("a", "heron", "lib", "2"), upgrade("b", "heron", "lib", "2"),
            upgrade("d", "plain", "other", "2.0.0")
        ])

    def test_fills_free_capacity_even_when_every_closer_increases_net_risk(self):
        state = {
            "deployments": {
                "a": deployment(package("wren", "p", "1.0.0")),
                "b": deployment(package("wren", "p", "1.0.0")),
            },
            "advisories": {
                "A": advisory("wren", "p", 10, fixed="2.0.0"),
                "B": advisory("wren", "p", 99, introduced="2.0.0"),
            },
            "exposures": {"a": {"A": 0}, "b": {"A": 0}},
            "releases": {("wren", "p"): {"1.0.0": 0, "2.0.0": 0}},
        }
        self.assertEqual(choose(state, 0, 2), [
            upgrade("a", "wren", "p", "2.0.0"), upgrade("b", "wren", "p", "2.0.0")
        ])


def requirement(package_name, introduced=None, fixed=None):
    return {"package": package_name, "range": {"introduced": introduced, "fixed": fixed}}


def dependency_state(releases, requirements, *, ecosystem="plain", ids=("d",)):
    return {
        "deployments": {did: deployment(*(package(ecosystem, name, "1.0.0") for name in releases))
                        for did in ids},
        "advisories": {"A": advisory(ecosystem, "lib", 95, fixed="2.0.0")},
        "exposures": {did: {"A": 0} for did in ids},
        "releases": {(ecosystem, name): dict.fromkeys(texts, 0) for name, texts in releases.items()},
        "requires": {(ecosystem, name, text): needs for (name, text), needs in requirements.items()},
    }


class DependencyTests(unittest.TestCase):
    def test_dense_requirements_keep_boundaries_and_newest_equivalent_release(self):
        state = dependency_state(
            {"lib": ("1.0.0", "1.1.0", "2.0.0", "2.1.0", "3.0.0"),
             "app": ("1.0.0", "2.0.0")},
            {("app", "1.0.0"): [requirement("lib", fixed="2.0.0")],
             ("app", "2.0.0"): [requirement("lib", "2.0.0", "3.0.0")]},
            ecosystem="wren", ids=("a", "b"),
        )
        state["deployments"]["b"]["packages"][0]["version"] = "1.1.0"
        with patch("planner._MAX_WEIGHTED_REQUIREMENTS", 0):
            self.assertCountEqual(choose(state, 0, 2), [
                upgrade(did, "wren", name, version) for did in ("a", "b")
                for name, version in (("app", "2.0.0"), ("lib", "2.1.0"))
            ])

    def test_baseline_prefers_a_smaller_bundle_to_an_older_target(self):
        state = dependency_state(
            {"lib": ("1.0.0", "2.0.0", "3.0.0"),
             "app": ("1.0.0", "2.0.0"), "helper": ("1.0.0", "2.0.0")},
            {("app", "1.0.0"): [requirement("lib", fixed="2.0.0")],
             ("lib", "2.0.0"): [requirement("helper", introduced="2.0.0")]},
        )
        self.assertCountEqual(_starting_policy(state, 0, 3), [
            upgrade("d", "plain", "app", "2.0.0"),
            upgrade("d", "plain", "lib", "3.0.0"),
        ])

    def test_selects_smallest_bundle_and_checks_incoming_bounds(self):
        state = dependency_state(
            {"lib": ("1.0.0", "2.0.0", "3.0.0"),
             "app": ("1.0.0", "2.0.0"), "worker": ("1.0.0", "2.0.0"),
             "helper": ("1.0.0", "2.0.0")},
            {("app", "1.0.0"): [requirement("lib", fixed="2.0.0")],
             ("worker", "1.0.0"): [requirement("lib", fixed="2.0.0")],
             ("app", "2.0.0"): [requirement("lib", introduced="2.0.0")],
             ("worker", "2.0.0"): [requirement("lib", "2.0.0", "3.0.0")],
             ("lib", "3.0.0"): [requirement("helper", introduced="2.0.0")]},
        )
        expected = [upgrade("d", "plain", name, "2.0.0") for name in ("app", "lib", "worker")]
        for policy in (_starting_policy, choose):
            self.assertEqual(policy(state, 0, 2), [])
            self.assertCountEqual(policy(state, 0, 3), expected)
            self.assertCountEqual(policy(state, 0, 4), expected)

    def test_repeats_single_walk_before_adding_a_bundle(self):
        state = dependency_state(
            {"lib": ("1.0.0", "2.0.0"), "app": ("1.0.0", "2.0.0")},
            {("app", "1.0.0"): [requirement("lib", fixed="2.0.0")]},
        )
        state["advisories"]["B"] = advisory("plain", "app", 50, fixed="2.0.0")
        state["exposures"]["d"]["B"] = 0
        self.assertEqual(_starting_policy(state, 0, 2), [
            upgrade("d", "plain", "app", "2.0.0"),
            upgrade("d", "plain", "lib", "2.0.0"),
        ])

    def test_simultaneous_cycle_uses_aliases_and_can_share_bundle_slots(self):
        state = dependency_state(
            {"lib": ("1.0.0", "2.0.0+canonical"), "app": ("1.0.0+canonical", "2.0.0")},
            {("app", "1.0.0+canonical"): [requirement("lib", fixed="2.0.0")],
             ("app", "2.0.0"): [requirement("lib", introduced="2.0.0+bound")],
             ("lib", "2.0.0+canonical"): [requirement("app", introduced="2.0.0")]},
            ecosystem="wren", ids=("a", "b", "c"),
        )
        state["freezes"] = {"b": [(0, 0)]}
        expected = [upgrade(did, "wren", name, version) for did in ("a", "c")
                    for name, version in (("app", "2.0.0"), ("lib", "2.0.0+canonical"))]
        for policy in (_starting_policy, choose):
            self.assertEqual(policy(state, 0, 1), [])
            self.assertCountEqual(policy(state, 0, 2), expected)
            state["yanked"] = {("wren", "app", "2.0.0")}
            self.assertEqual(policy(state, 0, 2), [])
            state.pop("yanked")

    def test_unrelated_broken_edge_is_ignored_and_a_missing_dependency_blocks_its_holder(self):
        state = dependency_state(
            {"lib": ("1.0.0", "2.0.0", "3.0.0"), "app": ("1.0.0", "2.0.0")},
            {("app", "1.0.0"): [requirement("absent")],
             ("lib", "3.0.0"): [requirement("absent")]},
        )
        for policy in (_starting_policy, choose):
            self.assertEqual(policy(state, 0, 1), [upgrade("d", "plain", "lib", "2.0.0")])

    def test_upgrading_target_of_an_already_broken_requirement_must_repair_it(self):
        state = dependency_state(
            {"lib": ("1.0.0", "2.0.0", "3.0.0"), "app": ("1.0.0",)},
            {("app", "1.0.0"): [requirement("lib", introduced="3.0.0")]},
        )
        for policy in (_starting_policy, choose):
            self.assertEqual(policy(state, 0, 1), [upgrade("d", "plain", "lib", "3.0.0")])

    def test_bundle_can_use_an_already_paid_group(self):
        state = dependency_state(
            {"lib": ("1.0.0", "2.0.0"), "app": ("1.0.0", "2.0.0")},
            {("app", "1.0.0"): [requirement("lib", fixed="2.0.0")],
             ("app", "2.0.0"): [requirement("lib", introduced="2.0.0")]},
            ecosystem="wren", ids=("a", "b"),
        )
        state["deployments"]["a"]["packages"].pop()
        self.assertEqual(_starting_policy(state, 0, 1), [upgrade("a", "wren", "lib", "2.0.0")])
        self.assertCountEqual(_starting_policy(state, 0, 2), [
            upgrade("a", "wren", "lib", "2.0.0"),
            upgrade("b", "wren", "lib", "2.0.0"),
            upgrade("b", "wren", "app", "2.0.0"),
        ])


class AcceptedRiskTests(unittest.TestCase):
    def test_acceptance_expires_after_the_final_day_and_planning_preserves_state(self):
        state = dependency_state({"lib": ("1.0.0", "2.0.0")}, {})
        state["deployments"]["d"]["windows"] = [0, 1, 2, 3]
        state["acceptances"] = {("d", "A"): [(0, 1), (1, 2)]}
        before = copy.deepcopy(state)
        for policy in (_starting_policy, choose):
            for day in (0, 1, 2):
                self.assertEqual(policy(state, day, 2), [])
            self.assertEqual(policy(state, 3, 2), [upgrade("d", "plain", "lib", "2.0.0")])
            self.assertEqual(state, before)

    def test_accepted_package_can_be_a_required_companion_upgrade(self):
        state = dependency_state(
            {"lib": ("1.0.0", "2.0.0"), "app": ("1.0.0", "2.0.0")},
            {("app", "1.0.0"): [requirement("lib", fixed="2.0.0")],
             ("app", "2.0.0"): [requirement("lib", introduced="2.0.0")]},
            ecosystem="wren",
        )
        state["advisories"]["B"] = advisory("wren", "app", 100, fixed="2.0.0")
        state["exposures"]["d"]["B"] = 0
        state["acceptances"] = {("d", "B"): [(0, 0)]}
        expected = [upgrade("d", "wren", name, "2.0.0") for name in ("app", "lib")]
        for policy in (_starting_policy, choose):
            self.assertEqual(policy(state, 0, 1), [])
            self.assertCountEqual(policy(state, 0, 2), expected)

    def test_count_only_unaccepted_live_advisories_when_scoring_target(self):
        state = dependency_state({"lib": ("1.0.0", "2.0.0"), "app": ("1.0.0", "2.0.0")}, {})
        state["advisories"].update({
            "B": advisory("plain", "app", 40, fixed="2.0.0"),
            "C": advisory("plain", "lib", 100, introduced="2.0.0", exploited_day=0),
            "D": {**advisory("plain", "lib", 100, introduced="2.0.0", exploited_day=0),
                  "withdrawn_day": 0},
        })
        state["exposures"]["d"]["B"] = 0
        state["acceptances"] = {("d", "C"): [(0, 1)]}
        self.assertEqual(choose(state, 0, 1), [upgrade("d", "plain", "lib", "2.0.0")])
        state["acceptances"].clear()
        self.assertEqual(choose(state, 0, 1), [upgrade("d", "plain", "app", "2.0.0")])

    def test_unchanged_scan_remains_eligible_after_an_upgrade_fails(self):
        state = dependency_state({"lib": ("1.0.0", "2.0.0")}, {})
        state["deployments"]["d"]["windows"] = [0, 1]
        expected = [upgrade("d", "plain", "lib", "2.0.0")]
        for policy in (_starting_policy, choose):
            self.assertEqual(policy(state, 0, 1), expected)
            self.assertEqual(policy(state, 1, 1), expected)


if __name__ == "__main__":
    unittest.main()
