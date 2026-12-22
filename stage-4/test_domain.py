import copy
import unittest
from unittest import mock

import domain
import versions


class DomainTests(unittest.TestCase):
    def setUp(self):
        self.state = {
            "day": 0,
            "deployments": {
                deployment_id: {
                    "deployment_id": deployment_id, "team_id": team, "criticality": 2,
                    "windows": [0, 3], "packages": [], "last_scan_day": None,
                }
                for deployment_id, team in [("Box:1", "east"), ("box.2", "west"), ("node-3", "east")]
            },
        }
        domain.initialize_history(self.state)

    def request(self, method, path, body=None, query=None, team=None):
        query = {} if query is None else query
        domain.validate(method, path, body, query)
        status, response = domain.execute(self.state, method, path, body, query, team)
        if method == "POST":
            self.state["day"] = max(self.state["day"], body["day"])
        return status, response

    def release(self, version, day=0, package="charting", ecosystem=None, requires=None):
        body = {"package": package, "version": version, "day": day}
        if ecosystem is not None:
            body["ecosystem"] = ecosystem
        if requires is not None:
            body["requires"] = requires
        return self.request("POST", "/releases", body)

    def publish(self, advisory_id, severity, day, ranges=None, package="charting", ecosystem=None):
        if ranges is None:
            ranges = [{"introduced": None, "fixed": None}]
        body = {
            "advisory_id": advisory_id, "package": package, "ranges": ranges,
            "severity": severity, "likelihood": 600, "day": day,
        }
        if ecosystem is not None:
            body["ecosystem"] = ecosystem
        return self.request("POST", "/advisories", body)

    def scan(self, deployment_id, day, packages):
        return self.request("POST", f"/deployments/{deployment_id}/scans", {
            "day": day, "packages": [{"package": package, "version": version} for package, version in packages],
        })

    def exposures(self, query=None, team=None):
        return self.request("GET", "/exposures", query=query, team=team)[1]

    def assert_error(self, status, code, operation, *args, **kwargs):
        before = copy.deepcopy(self.state)
        with self.assertRaises(domain.Error) as captured:
            operation(*args, **kwargs)
        self.assertEqual((captured.exception.status, captured.exception.code), (status, code))
        self.assertEqual(self.state, before)

    def test_numeric_versions_and_half_open_ranges(self):
        self.assertLess(versions.key("plain", "7.9.999999999"), versions.key("plain", "7.10.0"))
        intervals = [{"introduced": "7.9.999999999", "fixed": "7.10.0"}]
        self.assertFalse(domain.is_affected("plain", "7.9.999999998", intervals))
        self.assertTrue(domain.is_affected("plain", "7.9.999999999", intervals))
        self.assertFalse(domain.is_affected("plain", "7.10.0", intervals))
        for version in ("07.9.0", "7.9", "7.9.0-rc1", "7.9.1000000000", "7.9.0\n", "7.9.０"):
            with self.subTest(version=version):
                self.assert_error(422, "validation_failed", self.release, version)
        self.assertEqual(self.release("999999999.0.1"), (201, {"release": {
            "ecosystem": "plain", "package": "charting", "version": "999999999.0.1", "day": 0, "requires": [],
        }}))

    def test_crane_range_compares_the_end_of_a_zero_revision(self):
        backwards = [{"introduced": "4.7", "fixed": "4.7-00~"}]
        self.assert_error(422, "validation_failed", self.publish, "crane-range", 75, 0,
                          backwards, ecosystem="crane")

        forwards = [{"introduced": "4.7-00~", "fixed": "4.7"}]
        status, response = self.publish("crane-range", 75, 0, forwards, ecosystem="crane")
        self.assertEqual(status, 201)
        self.assertEqual(response["advisory"]["ranges"], forwards)

    def test_releases_and_advisories_refuse_duplicates_without_mutation(self):
        status, result = self.publish("rev:one", 90, 0, package="unreleased")
        self.assertEqual(status, 201)
        self.assertEqual(result["advisory"]["published_day"], 0)
        self.assertIsNone(result["advisory"]["exploited_day"])
        self.assert_error(409, "already_exists", self.publish, "rev:one", 31, 1)
        self.release("0.2.0", 1, "unreleased")
        self.assert_error(409, "already_released", self.release, "0.2.0", 2, "unreleased")
        path = "/advisories/rev:one/exploited"
        self.request("POST", path, {"day": 2})
        self.assert_error(409, "already_exploited", self.request, "POST", path, {"day": 3})
        self.assertEqual(self.request("GET", "/advisories/rev:one")[1]["advisory"]["exploited_day"], 2)

    def test_scan_and_publication_open_exposures_and_rescan_tracks_continuity(self):
        for version in ("0.9.0", "1.0.0", "1.1.0", "1.2.0", "1.3.0"):
            self.release(version)
        self.release("0.0.0", package="archive")
        self.assertIsNone(self.request("GET", "/deployments/Box:1")[1]["deployment"]["last_scan_day"])
        self.scan("Box:1", 1, [("charting", "1.0.0"), ("archive", "0.0.0")])
        self.publish("b", 70, 2, [
            {"introduced": "1.0.0", "fixed": "1.1.0"},
            {"introduced": "1.2.0", "fixed": "1.3.0"},
        ])
        self.publish("c", 90, 3, [{"introduced": None, "fixed": "1.0.0"}])
        self.assertEqual(self.state["exposures"], {"Box:1": {"b": 2}})
        self.scan("Box:1", 4, [("charting", "1.2.0"), ("archive", "0.0.0")])
        deployment = self.request("GET", "/deployments/Box:1")[1]["deployment"]
        self.assertEqual([entry["package"] for entry in deployment["packages"]], ["archive", "charting"])
        self.assertEqual(self.exposures()["exposures"], [{
            "deployment_id": "Box:1", "advisory_id": "b", "ecosystem": "plain",
            "package": "charting", "version": "1.2.0", "via": ["charting"], "accepted_until": None,
            "opened_day": 2, "fix_by": 32, "exploited": False, "overdue": False,
        }])
        self.scan("Box:1", 5, [("charting", "1.1.0")])
        self.assertEqual(self.exposures(), {"exposures": [], "has_more": False})
        self.scan("Box:1", 6, [("charting", "0.9.0")])
        self.assertEqual(self.state["exposures"]["Box:1"], {"c": 6})
        self.scan("Box:1", 7, [("charting", "1.0.0")])
        self.assertEqual(self.state["exposures"]["Box:1"], {"b": 7})
        self.assertEqual(self.exposures()["exposures"][0]["fix_by"], 37)
        self.scan("Box:1", 8, [])
        self.assertEqual(self.request("GET", "/deployments/Box:1")[1]["deployment"]["packages"], [])
        self.assertEqual(self.exposures(), {"exposures": [], "has_more": False})

    def test_scan_rejects_unknown_release_atomically(self):
        self.publish("known", 54, 0)
        self.release("0.4.1")
        self.scan("Box:1", 1, [("charting", "0.4.1")])
        self.assert_error(409, "unknown_release", self.scan, "Box:1", 2, [
            ("charting", "0.4.1"), ("archive", "0.0.0"),
        ])
        self.assert_error(422, "validation_failed", self.scan, "Box:1", 2, [
            ("charting", "0.4.1"), ("charting", "0.0.0"),
        ])

    def test_risk_uses_accepted_day_and_current_criticality(self):
        self.release("8.2.1")
        start = 2**53 + 1
        for severity in (0, 39, 40, 69, 70, 89, 90, 100):
            self.publish(f"risk-{severity:03}", severity, start)
        self.scan("Box:1", start, [("charting", "8.2.1")])
        self.request("POST", "/advisories/risk-090/exploited", {"day": start + 6})
        self.release("8.2.2", start + 7)
        severities = 0 + 39 + 40 + 69 + 70 + 89 + 900 + 100
        self.assertEqual(self.request("GET", "/summary")[1], {
            "day": start + 7, "open_exposures": 8, "overdue": 0,
            "exploited_open": 1, "risk": 2 * severities,
        })
        _, changed = self.request("POST", "/deployments/Box:1/changes", {
            "day": start + 8, "criticality": 5, "windows": [6, 1],
        })
        self.assertEqual(changed["deployment"]["windows"], [6, 1])
        self.assertEqual(changed["deployment"]["last_scan_day"], start)
        self.assertEqual(changed["deployment"]["packages"], [{
            "ecosystem": "plain", "package": "charting", "version": "8.2.1",
        }])
        self.assertEqual(self.request("GET", "/summary")[1], {
            "day": start + 8, "open_exposures": 8, "overdue": 2,
            "exploited_open": 1, "risk": 5 * (severities + 4 * (900 + 100)),
        })
        expected_offsets = [180, 180, 90, 90, 30, 30, 7, 7]
        self.assertEqual([row["fix_by"] - start for row in self.exposures()["exposures"]], expected_offsets)

    def test_exposure_pagination_filters_by_team_and_sorts_the_pair(self):
        self.release("4.0.0")
        for advisory_id in ("m", "Z", "a:2"):
            self.publish(advisory_id, 50, 1)
        for deployment_id in self.state["deployments"]:
            self.scan(deployment_id, 2, [("charting", "4.0.0")])

        def keys(page):
            return [(row["deployment_id"], row["advisory_id"]) for row in page["exposures"]]

        first = self.exposures({"limit": "2"}, "east")
        self.assertEqual(keys(first), [("Box:1", "Z"), ("Box:1", "a:2")])
        self.assertTrue(first["has_more"])
        filtered = self.exposures({"limit": "1", "after": "box.2/unused"}, "east")
        self.assertEqual(keys(filtered), [("node-3", "Z")])
        self.assertTrue(filtered["has_more"])
        last = self.exposures({"limit": "001", "after": "node-3/a:2"}, "east")
        self.assertEqual(keys(last), [("node-3", "m")])
        self.assertFalse(last["has_more"])
        target = self.exposures({"deployment_id": "box.2"})
        self.assertEqual(keys(target), [("box.2", "Z"), ("box.2", "a:2"), ("box.2", "m")])
        self.assert_error(404, "not_found", self.exposures, {"deployment_id": "box.2"}, "east")
        self.assert_error(404, "not_found", self.exposures, {"deployment_id": "unknown"})
        self.assert_error(404, "not_found", self.request, "GET", "/deployments/box.2", team="east")

    def test_invalid_fields_types_values_and_cursors(self):
        change = "/deployments/Box:1/changes"
        invalid = [
            ("/releases", {"day": True, "package": "charting", "version": "1.0.0"}),
            ("/releases", {"day": 0.0, "package": "charting", "version": "1.0.0"}),
            ("/releases", {"day": 0, "package": "Charting", "version": "1.0.0"}),
            ("/deployments/Box:1/scans", {"day": 0, "packages": [{
                "package": "charting", "version": "1.0.0", "extra": None,
            }]}),
            (change, {"day": 0}), (change, {"day": 0, "criticality": False}),
            (change, {"day": 0, "windows": []}), (change, {"day": 0, "windows": [6, 6]}),
            (change, {"day": 0, "windows": [True]}), (change, {"day": 0, "windows": [7]}),
            (change, {"day": 0, "windows": [0], "extra": 0}),
            ("/advisories/a/exploited", {"day": 0, "exploited": True}),
        ]
        for path, body in invalid:
            with self.subTest(path=path, body=body):
                self.assert_error(422, "validation_failed", self.request, "POST", path, body)
        for ranges in ([], [{"introduced": "1.11.0", "fixed": "1.9.0"}],
                       [{"introduced": "1.9.0", "fixed": "1.9.0"}], [{"introduced": None}],
                       [{"introduced": None, "fixed": None, "extra": False}]):
            with self.subTest(ranges=ranges):
                self.assert_error(422, "validation_failed", self.publish, "a", 50, 0, ranges)
        for query in ({"after": "onlyone"}, {"after": "two/"}, {"after": "a/b/c"},
                      {"after": "a/b\n"}, {"limit": "0"}, {"limit": "501"}, {"limit": "1.0"},
                      {"ecosystem": ""}, {"ecosystem": "Heron"}, {"ecosystem": "unknown"}):
            with self.subTest(query=query):
                self.assert_error(422, "validation_failed", self.exposures, query)

    def test_aliases_resolve_identity_and_preserve_request_spelling(self):
        for ecosystem, released, alias, bound in [
            ("heron", "5.0", "0!5.0.0", "5.0.0.0"),
            ("wren", "5.0.0+seed", "5.0.0+scan", "5.0.0"),
            ("crane", "5.01", "0:5.1-0", "05.001"),
        ]:
            with self.subTest(ecosystem=ecosystem):
                _, result = self.release(released, ecosystem=ecosystem)
                self.assertEqual(result["release"]["version"], released)
                self.assert_error(409, "already_released", self.release, alias, ecosystem=ecosystem)
                self.publish(ecosystem, 81, 0, [{"introduced": bound, "fixed": None}], ecosystem=ecosystem)
                self.assertEqual(self.state["advisories"][ecosystem]["ranges"][0]["introduced"], bound)
                self.assert_error(422, "validation_failed", self.publish, "invalid", 81, 0, [
                    {"introduced": released, "fixed": alias},
                ], ecosystem=ecosystem)
        packages = [
            {"ecosystem": "wren", "package": "charting", "version": "5.0.0+scan"},
            {"ecosystem": "heron", "package": "charting", "version": "0!5.0.0"},
            {"ecosystem": "crane", "package": "charting", "version": "0:5.1-0"},
        ]
        _, scan = self.request("POST", "/deployments/Box:1/scans", {"day": 1, "packages": packages})
        self.assertEqual(scan["deployment"]["packages"], list(reversed(packages)))
        self.assertEqual(
            [(row["ecosystem"], row["version"]) for row in self.exposures()["exposures"]],
            [(entry["ecosystem"], entry["version"]) for entry in reversed(packages)],
        )
        _, yank = self.request("POST", "/yanks", {"ecosystem": "heron", "package": "charting",
                                                   "version": "0!5.0.0", "day": 2})
        self.assertEqual(yank, {"yank": {"ecosystem": "heron", "package": "charting", "version": "5.0", "day": 2}})
        self.assertEqual(self.state["yanked"], {("heron", "charting", "5.0")})
        self.assert_error(409, "already_yanked", self.request, "POST", "/yanks", {
            "ecosystem": "heron", "package": "charting", "version": "5.0.0.0", "day": 2,
        })
        self.assert_error(409, "unknown_release", self.request, "POST", "/yanks", {
            "package": "charting", "version": "5.0.0", "day": 2,
        })
        self.request("POST", "/deployments/Box:1/scans", {"day": 3, "packages": [packages[1]]})
        self.assertEqual(self.state["exposures"]["Box:1"], {"heron": 1})
        self.assertEqual(self.exposures()["exposures"][0]["version"], "0!5.0.0")

    def test_ecosystem_filter_and_identity_apply_before_counting(self):
        self.release("1.0.0")
        self.release("1.0.0", ecosystem="wren")
        self.publish("a", 0, 1, ecosystem="wren")
        self.publish("b", 0, 1)
        plain = {"package": "charting", "version": "1.0.0"}
        wren = {**plain, "ecosystem": "wren"}
        self.request("POST", "/deployments/Box:1/scans", {"day": 2, "packages": [wren]})
        self.request("POST", "/deployments/node-3/scans", {"day": 2, "packages": [plain, wren]})
        page = self.exposures({"limit": "1", "ecosystem": "plain"}, "east")
        self.assertFalse(page["has_more"])
        self.assertEqual([(x["deployment_id"], x["advisory_id"]) for x in page["exposures"]], [("node-3", "b")])
        page = self.exposures({"after": "Box:1/a", "ecosystem": "wren", "limit": "1"}, "east")
        self.assertFalse(page["has_more"])
        self.assertEqual([(x["deployment_id"], x["advisory_id"]) for x in page["exposures"]], [("node-3", "a")])
        duplicate = [plain, {**plain, "ecosystem": "plain"}]
        self.assert_error(422, "validation_failed", self.request, "POST", "/deployments/Box:1/scans", {
            "day": 3, "packages": duplicate,
        })
        for ecosystem in ("", "unknown", None, {}):
            self.assert_error(422, "validation_failed", self.request, "POST", "/advisories", {
                "day": 3, "ranges": [{"introduced": None, "fixed": None}], "package": "charting",
                "advisory_id": "bad", "severity": 0, "likelihood": 0, "ecosystem": ecosystem,
            })

    def test_freeze_validates_inclusive_interval_and_deployment_visibility(self):
        day = 2**54
        freeze = {"deployment_id": "Box:1", "from": day, "until": day, "day": day}
        self.assertEqual(self.request("POST", "/freezes", freeze, team="east"), (201, {"freeze": freeze}))
        longer = {**freeze, "until": day + 51}
        self.assertEqual(self.request("POST", "/freezes", longer), (201, {"freeze": longer}))
        self.assertEqual(self.state["freezes"], {"Box:1": [(day, day), (day, day + 51)]})
        self.assert_error(404, "not_found", self.request, "POST", "/freezes", freeze, team="west")
        self.assert_error(404, "not_found", self.request, "POST", "/freezes", {**freeze, "deployment_id": "missing"})
        for changes in ({"from": day - 1}, {"until": day - 1}, {"until": True}, {"from": None}, {"extra": 0}):
            self.assert_error(422, "validation_failed", self.request, "POST", "/freezes", {**freeze, **changes})

    def test_summary_cache_is_reused_and_tracks_same_day_writes_and_clock(self):
        self.release("6.1.0")
        self.publish("one", 100, 1)
        self.scan("Box:1", 1, [("charting", "6.1.0")])
        summary = self.request("GET", "/summary")[1]
        self.assertEqual(summary["risk"], 200)
        summary["risk"] = -1
        with mock.patch("domain.fix_by_day", side_effect=AssertionError("summary recomputed")):
            self.assertEqual(self.request("GET", "/summary")[1]["risk"], 200)
        self.request("POST", "/deployments/Box:1/changes", {"day": 1, "criticality": 5})
        self.assertEqual(self.request("GET", "/summary")[1]["risk"], 500)
        self.request("POST", "/advisories/one/exploited", {"day": 1})
        self.assertEqual(self.request("GET", "/summary")[1]["risk"], 5000)
        self.state["day"] = 9  # Builder advances the accepted day after a plan or token change.
        self.assertEqual(self.request("GET", "/summary")[1]["risk"], 25000)
        self.scan("Box:1", 9, [])
        self.assertEqual(self.request("GET", "/summary")[1]["risk"], 0)

    def test_release_requirements_preserve_bounds_and_reject_invalid_records(self):
        def requirement(package, introduced=None, fixed=None):
            return {"package": package, "range": {"introduced": introduced, "fixed": fixed}}

        requirements = [requirement("future-dependency", "0!1.0.0", "2.0")]
        status, response = self.release("3.1", ecosystem="heron", requires=requirements)
        self.assertEqual(status, 201)
        self.assertEqual(response["release"]["requires"], requirements)
        self.assertEqual(self.state["requires"]["heron", "charting", "3.1"], requirements)
        self.assertEqual(self.release("3.2", ecosystem="heron")[1]["release"]["requires"], [])

        invalid = [
            None, {}, "future-dependency", [requirement("charting")], requirements * 2,
            [requirement(f"dep-{i}") for i in range(11)], [{"package": "x"}],
            [{**requirement("x"), "ecosystem": "crane"}],
            [{"package": "x", "range": {"introduced": None}}],
            [requirement("Bad-Name")], [requirement("equal", "2.0", "0!2.0.0")],
            [requirement("backwards", "3", "2")], [requirement("wrong-format", "1~rc0", "2")],
        ]
        for entries in invalid:
            with self.subTest(entries=entries):
                self.assert_error(422, "validation_failed", self.request, "POST", "/releases", {
                    "package": "charting", "ecosystem": "heron", "version": "3.3", "day": 8,
                    "requires": entries,
                })
        maximum = [requirement(f"dep-{i}") for i in range(10)]
        self.assertEqual(self.release("3.3", ecosystem="heron", requires=maximum)[0], 201)

    def test_via_tracks_roots_through_cycles_and_historical_aliases(self):
        # The left root's edge still exists when its constraint is broken.
        dependencies = {
            "left": ["charting", "middle"], "right": ["middle"],
            "middle": ["charting"], "charting": ["middle"],
            "loop-a": ["loop-b"], "loop-b": ["loop-a"],
            "standalone": ["absent"],
        }
        for package, targets in dependencies.items():
            self.release("1.2", package=package, ecosystem="heron", requires=[
                {"package": target, "range": {"introduced": "4" if package == "left" else None, "fixed": None}}
                for target in targets
            ])
        for package in ("charting", "loop-a", "standalone"):
            self.publish(package, 90, 0, package=package, ecosystem="heron")
        self.release("1.2.0", package="charting", ecosystem="wren")
        self.publish("other-ecosystem", 90, 0, package="charting", ecosystem="wren")
        packages = [
            {"package": package, "version": "0!1.2.0", "ecosystem": "heron"} for package in dependencies
        ] + [{"package": "charting", "version": "1.2.0+fixture", "ecosystem": "wren"}]
        scan = "/deployments/Box:1/scans"
        self.request("POST", scan, {"day": 2, "packages": packages})
        first = {row["advisory_id"]: row for row in self.exposures()["exposures"]}
        self.assertEqual({key: row["via"] for key, row in first.items()}, {
            "charting": ["left", "right"], "loop-a": [], "standalone": ["standalone"],
            "other-ecosystem": ["charting"],
        })
        self.request("POST", scan, {"day": 4, "packages": [
            {"package": "charting", "version": "1.2", "ecosystem": "heron"},
        ]})
        current = self.exposures()["exposures"][0]
        self.assertEqual((current["via"], current["version"], current["opened_day"]), (["charting"], "1.2", 2))
        previous = self.exposures({"as_of": "3", "limit": "1", "ecosystem": "heron"}, "east")
        self.assertEqual(previous, {"exposures": [first["charting"]], "has_more": True})
        previous = self.exposures({"as_of": "3", "after": "Box:1/standalone", "ecosystem": "heron"})
        self.assertEqual(previous, {"exposures": [], "has_more": False})

    def test_history_keeps_end_of_day_deployment_exposure_and_risk(self):
        self.release("1.0.0")
        self.release("2.0.0")
        self.publish("first", 90, 1, [{"introduced": None, "fixed": "2.0.0"}])
        self.scan("Box:1", 2, [("charting", "1.0.0")])
        self.scan("box.2", 2, [("charting", "1.0.0")])
        change = "/deployments/Box:1/changes"
        self.request("POST", change, {"day": 3, "criticality": 4, "windows": [5]})
        self.scan("Box:1", 3, [])
        self.scan("Box:1", 3, [("charting", "1.0.0")])
        self.scan("box.2", 3, [])
        self.request("POST", "/advisories/first/exploited", {"day": 10})
        self.scan("Box:1", 12, [("charting", "2.0.0")])

        def summary(day):
            return self.request("GET", "/summary", query={"as_of": str(day)})[1]

        def deployment(day):
            path = "/deployments/Box:1"
            return self.request("GET", path, query={"as_of": str(day)}, team="east")[1]["deployment"]

        self.assertIsNone(deployment(0)["last_scan_day"])
        self.assertEqual((deployment(2)["criticality"], deployment(2)["windows"]), (2, [0, 3]))
        self.assertEqual((deployment(4)["criticality"], deployment(4)["windows"]), (4, [5]))
        self.assertEqual(deployment(4)["last_scan_day"], 3)
        self.assertEqual([summary(day)["risk"] for day in (1, 2, 3, 9, 10, 11, 12)],
                         [0, 360, 360, 360, 3600, 18000, 0])
        row = self.exposures({"as_of": "2", "deployment_id": "Box:1"}, "east")["exposures"][0]
        self.assertEqual((row["opened_day"], row["fix_by"], row["exploited"]), (2, 9, False))
        row = self.exposures({"as_of": "10"})["exposures"][0]
        self.assertEqual((row["opened_day"], row["fix_by"], row["exploited"], row["overdue"]),
                         (3, 10, True, False))
        self.assert_error(404, "not_found", self.exposures, {"deployment_id": "box.2", "as_of": "2"}, "east")

    def test_history_import_floor_keeps_older_opening_dates(self):
        self.release("1.0.0")
        self.scan("Box:1", 1, [("charting", "1.0.0")])
        self.publish("carried", 98, 2)
        self.state["day"] = 7
        domain.initialize_history(self.state, floor=7)
        self.request("POST", "/deployments/Box:1/changes", {"day": 7, "criticality": 3})
        self.scan("Box:1", 8, [])
        for path in ("/exposures", "/summary", "/deployments/Box:1"):
            for value in ("", "-1", "+7", "7.0", "6", "9", "7 "):
                with self.subTest(path=path, value=value):
                    self.assert_error(422, "validation_failed", self.request, "GET", path, query={"as_of": value})
        row = self.exposures({"as_of": "007"})["exposures"][0]
        self.assertEqual((row["opened_day"], row["fix_by"], row["version"]), (2, 9, "1.0.0"))
        self.assertEqual(self.exposures({"as_of": "8"})["exposures"], [])
        self.assertEqual(self.request("GET", "/summary", query={"as_of": "7"})[1]["risk"], 294)


    def test_advisory_revisions_and_dynamic_due_dates(self):
        self.release("1.0.0")
        self.release("2.0.0")
        self.publish("revised", 50, 1, [{"introduced": None, "fixed": "2.0.0"}])
        self.scan("Box:1", 2, [("charting", "1.0.0")])
        path = "/advisories/revised"
        self.assert_error(409, "before_publication", self.request, "POST", path + "/exploited",
                          {"day": 3, "since": 0})
        self.assert_error(422, "validation_failed", self.request, "POST", path + "/exploited",
                          {"day": 3, "since": 4})
        self.assert_error(422, "validation_failed", self.request, "POST", path + "/amendments",
                          {"day": 3, "ranges": [{"introduced": "1.0.0", "fixed": "1.0.0"}]})
        amended = self.request("POST", path + "/amendments", {"day": 9, "severity": 95})[1]["advisory"]
        self.assertEqual((amended["amended_day"], amended["withdrawn_day"]), (9, None))
        row = self.exposures()["exposures"][0]
        self.assertEqual((row["opened_day"], row["fix_by"], row["overdue"]), (2, 9, False))
        old = self.exposures({"as_of": "8"})["exposures"][0]
        self.assertEqual((old["opened_day"], old["fix_by"]), (2, 92))

        self.request("POST", path + "/amendments", {
            "day": 10, "ranges": [{"introduced": "2.0.0", "fixed": None}],
        })
        self.assertEqual(self.exposures()["exposures"], [])
        self.request("POST", path + "/amendments", {
            "day": 10, "ranges": [{"introduced": None, "fixed": "2.0.0"}],
        })
        row = self.exposures()["exposures"][0]
        self.assertEqual((row["opened_day"], row["fix_by"]), (10, 17))
        self.request("POST", path + "/exploited", {"day": 13, "since": 4})
        affected = self.exposures({"as_of": "8"})["exposures"][0]
        earlier = self.exposures({"as_of": "8", "known": "12"})["exposures"][0]
        self.assertTrue(affected["exploited"])
        self.assertFalse(earlier["exploited"])
        self.request("POST", path + "/withdrawal", {"day": 14})
        self.assertEqual(self.exposures()["exposures"], [])
        self.assertEqual(self.request("GET", path)[1]["advisory"]["withdrawn_day"], 14)
        for action, body in (("withdrawal", {}), ("amendments", {"severity": 1}), ("exploited", {})):
            with self.subTest(action=action):
                self.assert_error(409, "withdrawn", self.request, "POST", path + "/" + action,
                                  {"day": 14, **body})

    def test_late_scans_rewrite_exposure_openings_and_preserve_known_prefix(self):
        self.release("1.0.0")
        self.release("2.0.0")
        self.publish("revised", 90, 1, [{"introduced": None, "fixed": "2.0.0"}])
        self.scan("Box:1", 2, [("charting", "1.0.0")])
        self.scan("Box:1", 8, [("charting", "1.0.0")])
        self.request("POST", "/deployments/Box:1/changes", {"day": 12, "criticality": 4, "windows": [2]})
        summary = "/summary"
        self.assertEqual(self.request("GET", summary, query={"as_of": "7"})[1]["risk"], 180)
        late = self.scan("Box:1", 5, [("charting", "2.0.0")])[1]["deployment"]
        self.assertEqual((late["last_scan_day"], late["criticality"], late["windows"]), (8, 4, [2]))
        self.assertEqual(self.state["day"], 12)
        self.assertEqual(self.state["exposures"]["Box:1"], {"revised": 8})
        self.assertEqual(self.request("GET", summary, query={"as_of": "7"})[1]["risk"], 0)
        self.assertEqual(self.request("GET", summary, query={"as_of": "7", "known": "11"})[1]["risk"], 180)
        self.assertEqual(self.request("GET", summary, query={"as_of": "7", "known": "12"})[1]["risk"], 0)
        earlier = self.exposures({"as_of": "9", "known": "11"})["exposures"][0]
        corrected = self.exposures({"as_of": "9"})["exposures"][0]
        self.assertEqual((earlier["opened_day"], corrected["opened_day"]), (2, 8))
        deployment = self.request("GET", "/deployments/Box:1", query={"as_of": "7"})[1]["deployment"]
        self.assertEqual((deployment["last_scan_day"], deployment["packages"][0]["version"]), (5, "2.0.0"))
        self.scan("Box:1", 5, [("charting", "1.0.0")])
        self.assertEqual(self.state["exposures"]["Box:1"], {"revised": 5})

    def test_acceptance_is_pair_scoped_and_overlaps_without_changing_open_counts(self):
        self.release("1.0.0")
        self.publish("accept", 90, 1)
        self.scan("Box:1", 2, [("charting", "1.0.0")])
        self.request("POST", "/advisories/accept/exploited", {"day": 3})
        acceptance = {"deployment_id": "Box:1", "advisory_id": "accept", "day": 10, "until": 14}
        self.assert_error(404, "not_found", self.request, "POST", "/acceptances", acceptance, None, "west")
        self.assert_error(409, "not_exposed", self.request, "POST", "/acceptances",
                          {**acceptance, "advisory_id": "unknown"}, None, "east")
        self.assertEqual(self.request("POST", "/acceptances", acceptance, team="east"), (201, {
            "acceptance": {"deployment_id": "Box:1", "advisory_id": "accept", "from": 10, "until": 14},
        }))
        self.request("POST", "/acceptances", {**acceptance, "day": 11, "until": 17})
        self.scan("Box:1", 11, [])
        self.scan("Box:1", 12, [("charting", "1.0.0")])
        self.assertEqual(domain.accepted_until(self.state, "Box:1", "accept", 12), 17)
        self.assertIsNone(domain.accepted_until(self.state, "Box:1", "accept", 18))
        self.assertEqual(self.request("GET", "/summary", query={"as_of": "10"})[1], {
            "day": 10, "open_exposures": 1, "overdue": 0, "exploited_open": 1, "risk": 0,
        })
        row = self.exposures()["exposures"][0]
        self.assertEqual((row["opened_day"], row["accepted_until"], row["overdue"]), (12, 17, False))
        self.state["day"] = 20
        row = self.exposures()["exposures"][0]
        self.assertEqual((row["accepted_until"], row["overdue"]), (None, True))

    def test_known_floor_and_date_validation_preserve_corrected_history(self):
        self.release("1.0.0")
        self.publish("old", 80, 1)
        self.scan("Box:1", 2, [("charting", "1.0.0")])
        self.state["day"] = 8
        domain.set_history_cutoffs(self.state, known_floor=6)
        for query in ({"known": "8"}, {"as_of": "5", "known": "5"}, {"as_of": "7", "known": "6"},
                      {"as_of": "6", "known": "9"}, {"as_of": "6", "known": "6.0"}):
            with self.subTest(query=query):
                self.assert_error(422, "validation_failed", self.exposures, query)
        self.assertEqual(self.exposures({"as_of": "2"})["exposures"][0]["opened_day"], 2)
        self.assertEqual(self.exposures({"as_of": "2", "known": "6"})["exposures"][0]["opened_day"], 2)


if __name__ == "__main__":
    unittest.main()
