"""Checks for the Stage 1 planner and its baseline."""

import copy
import unittest

from planner import _starting_policy, choose


def advisory(package, severity, introduced=None, fixed=None, exploited_day=None):
    return {
        "package": package,
        "severity": severity,
        "likelihood": 0,
        "ranges": [{"introduced": introduced, "fixed": fixed}],
        "published_day": 0,
        "exploited_day": exploited_day,
    }


def deployment(criticality, windows, **packages):
    return {
        "criticality": criticality,
        "windows": windows,
        "packages": [{"package": name, "version": version} for name, version in packages.items()],
    }


def upgrade(deployment_id, package, version):
    return {"deployment_id": deployment_id, "package": package, "version": version}


class StartingPolicyTests(unittest.TestCase):
    def test_orders_by_weight_including_overdue_and_exploited(self):
        state = {
            "deployments": {
                "early": deployment(3, [1], p="1.0.0"),
                "flagged": deployment(1, [1], p="1.0.0"),
                "late": deployment(5, [1], p="1.0.0"),
                "closed-window": deployment(5, [2], p="1.0.0"),
            },
            "advisories": {
                "S": advisory("p", 100, fixed="2.0.0"),
                "E": advisory("p", 80, fixed="2.0.0", exploited_day=7),
            },
            "exposures": {
                "early": {"S": 1}, "flagged": {"E": 1},
                "late": {"S": 0}, "closed-window": {"S": 0},
            },
            "releases": {"p": {"1.0.0": 0, "2.0.0": 8}},
        }
        self.assertEqual(_starting_policy(state, 8, 2), [
            upgrade("late", "p", "2.0.0"), upgrade("flagged", "p", "2.0.0")
        ])

    def test_uses_oldest_numeric_closer_and_advisory_id_tiebreak(self):
        state = {
            "deployments": {
                "b": deployment(1, [0], p="1.8.0"),
                "a": deployment(1, [0], p="1.8.0"),
            },
            "advisories": {
                "Z": advisory("p", 90, fixed="1.9.0"),
                "A": advisory("p", 90, fixed="1.10.0"),
            },
            "exposures": {"b": {"Z": 0}, "a": {"Z": 0, "A": 0}},
            "releases": {"p": {"1.10.0": 0, "1.9.0": 0, "2.0.0": 0, "1.8.0": 0}},
        }
        self.assertEqual(_starting_policy(state, 0, 3), [
            upgrade("a", "p", "1.10.0"), upgrade("b", "p", "1.9.0")
        ])

    def test_respects_disjoint_ranges_and_release_day(self):
        affected = advisory("p", 90, fixed="1.1.0")
        affected["ranges"].append({"introduced": "1.1.0", "fixed": "1.3.0"})
        state = {
            "deployments": {"d": deployment(1, [0, 1], p="1.0.0")},
            "advisories": {"A": affected},
            "exposures": {"d": {"A": 0}},
            "releases": {"p": {"1.1.0": 0, "1.2.0": 0, "1.3.0": 1}},
        }
        self.assertEqual(_starting_policy(state, 0, 1), [])
        self.assertEqual(_starting_policy(state, 1, 1), [upgrade("d", "p", "1.3.0")])

    def test_does_not_mutate_and_supports_empty_maps(self):
        state = {
            "deployments": {"d": deployment(1, [0], p="1.0.0")},
            "advisories": {"A": advisory("p", 0, fixed="1.1.0")},
            "exposures": {"d": {"A": 0}},
            "releases": {"p": {"1.0.0": 0, "1.1.0": 0}},
        }
        before = copy.deepcopy(state)
        self.assertEqual(choose(state, 0, 1), [upgrade("d", "p", "1.1.0")])
        self.assertEqual(state, before)
        self.assertEqual(choose(state, 0, 0), [])
        self.assertEqual(choose({}, 0, 1000), [])
        self.assertEqual(choose({**state, "releases": {"p": {}}}, 0, 1), [])


class ChosenPolicyTests(unittest.TestCase):
    def test_selects_an_upgrade_that_closes_more_weight_across_advisories(self):
        state = {
            "deployments": {
                "aggregate": deployment(1, [0], p="1.0.0"),
                "single": deployment(1, [0], q="1.0.0"),
            },
            "advisories": {
                "A": advisory("p", 55, fixed="2.0.0"),
                "B": advisory("p", 55, fixed="2.0.0"),
                "C": advisory("q", 80, fixed="2.0.0"),
            },
            "exposures": {"aggregate": {"A": 0, "B": 0}, "single": {"C": 0}},
            "releases": {
                "p": {"1.0.0": 0, "2.0.0": 0},
                "q": {"1.0.0": 0, "2.0.0": 0},
            },
        }
        self.assertEqual(choose(state, 0, 1), [upgrade("aggregate", "p", "2.0.0")])

    def test_counts_new_exposures_when_comparing_targets(self):
        state = {
            "deployments": {"d": deployment(1, [0], p="1.0.0")},
            "advisories": {
                "A": advisory("p", 60, fixed="2.0.0"),
                "B": advisory("p", 99, introduced="3.0.0"),
            },
            "exposures": {"d": {"A": 0}},
            "releases": {"p": {"1.0.0": 0, "2.0.0": 0, "2.1.0": 0, "3.0.0": 0}},
        }
        self.assertEqual(choose(state, 0, 3), [upgrade("d", "p", "2.1.0")])

    def test_fills_closing_slots_even_when_an_upgrade_has_negative_net_benefit(self):
        state = {
            "deployments": {
                "inside": deployment(1, [0], p="1.0.0"),
                "outside": deployment(5, [1], p="1.0.0"),
            },
            "advisories": {
                "A": advisory("p", 30, fixed="2.0.0"),
                "B": advisory("p", 99, introduced="2.0.0"),
            },
            "exposures": {"inside": {"A": 0}, "outside": {"A": 0}},
            "releases": {"p": {"1.0.0": 0, "2.0.0": 0}},
        }
        self.assertEqual(choose(state, 0, 3), [upgrade("inside", "p", "2.0.0")])


if __name__ == "__main__":
    unittest.main()
