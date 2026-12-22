import copy
import unittest

import domain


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

    def request(self, method, path, body=None, query=None, team=None):
        query = {} if query is None else query
        domain.validate(method, path, body, query)
        status, response = domain.execute(self.state, method, path, body, query, team)
        if method == "POST":
            self.assertLessEqual(self.state["day"], body["day"])
            self.state["day"] = body["day"]
        return status, response

    def release(self, version, day=0, package="charting"):
        return self.request("POST", "/releases", {"package": package, "version": version, "day": day})

    def publish(self, advisory_id, severity, day, ranges=None, package="charting"):
        if ranges is None:
            ranges = [{"introduced": None, "fixed": None}]
        return self.request("POST", "/advisories", {
            "advisory_id": advisory_id, "package": package, "ranges": ranges,
            "severity": severity, "likelihood": 600, "day": day,
        })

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
        self.assertLess(domain.version_key("7.9.999999999"), domain.version_key("7.10.0"))
        intervals = [{"introduced": "7.9.999999999", "fixed": "7.10.0"}]
        self.assertFalse(domain.is_affected("7.9.999999998", intervals))
        self.assertTrue(domain.is_affected("7.9.999999999", intervals))
        self.assertFalse(domain.is_affected("7.10.0", intervals))
        for version in ("07.9.0", "7.9", "7.9.0-rc1", "7.9.1000000000", "7.9.0\n", "7.9.０"):
            with self.subTest(version=version):
                self.assert_error(422, "validation_failed", self.release, version)
        self.assertEqual(self.release("999999999.0.1"), (201, {"release": {
            "package": "charting", "version": "999999999.0.1", "day": 0,
        }}))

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
            "deployment_id": "Box:1", "advisory_id": "b", "package": "charting", "version": "1.2.0",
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
        self.assertEqual(changed["deployment"]["packages"], [{"package": "charting", "version": "8.2.1"}])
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
                      {"after": "a/b\n"}, {"limit": "0"}, {"limit": "501"}, {"limit": "1.0"}):
            with self.subTest(query=query):
                self.assert_error(422, "validation_failed", self.exposures, query)


if __name__ == "__main__":
    unittest.main()
