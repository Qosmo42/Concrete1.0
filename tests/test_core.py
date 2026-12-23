import json, unittest, tempfile, subprocess
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from pathlib import Path
from backend.spatial import inventory, validate
from backend.allocator import check, allocate
from backend.service import local, Conflict, process


def setUpModule():
    global fixture
    fixture = json.loads(
        subprocess.check_output(
            [
                "node",
                "-e",
                "console.log(JSON.stringify(require('./dist/model.cjs').example()))",
            ]
        )
    )
    fixture["release"] = -1


class TestWedding(unittest.TestCase):
    def setUp(self):
        self.p = deepcopy(fixture)
        self.ss = inventory(validate(self.p))

    def test_late_batches(self):
        p = self.p
        guests = p["guests"]
        for n in (100, 110, 116, 117, 400):
            old = {g["id"]: g.get("seat") for g in guests if g.get("seat")}
            for g in guests[:n]:
                g["status"] = "Confirmed"
            ss = inventory(p)
            check(allocate(p, ss), ss)
            self.assertEqual(sum(bool(g.get("seat")) for g in guests), n)
            for g in guests:
                if g["id"] in old:
                    self.assertEqual(g.get("seat"), old[g["id"]])
            if n >= 116:
                self.assertEqual(
                    len({g["seat"].split(".")[0] for g in guests[110:116]}), 1
                )
        for g in guests[-30:]:
            g["status"] = "Declined"
        allocate(p, ss)
        self.assertEqual(sum(bool(g.get("seat")) for g in guests), 370)

    def test_conflict_and_validation(self):
        a = self.p["guests"]
        a[0]["seat"] = a[1]["seat"]
        with self.assertRaises(ValueError):
            check(self.p, self.ss)
        a[0]["seat"] = "T36.4"
        with self.assertRaises(ValueError):
            check(self.p, self.ss)
        a[0].pop("seat")
        a[3]["seat"] = a[2]["seat"].split(".")[0] + ".10"
        with self.assertRaises(ValueError):
            check(self.p, self.ss)

    def test_no_access(self):
        for t in self.p["items"]:
            t["accessible"] = False
        ss = inventory(self.p)
        allocate(self.p, ss)
        self.assertFalse(self.p["guests"][4].get("seat"))

    def test_blocked_path(self):
        self.p["items"] = [
            t for t in self.p["items"] if not t.get("cap") or t["y"] < 12
        ]
        self.p["items"].append(dict(id="barrier", kind="Wall", x=30, y=20, w=60, h=1))
        with self.assertRaisesRegex(ValueError, "Unreachable"):
            inventory(self.p)

    def test_over_capacity(self):
        self.p["guests"] = self.p["guests"][20:34]
        self.p["items"] = self.p["items"][:3]
        self.p["holds"] = {}
        allocate(self.p, inventory(self.p))
        self.assertEqual(sum(bool(g.get("seat")) for g in self.p["guests"]), 10)

    def test_stale_concurrent_commit(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = str(Path(tmp) / "test.sqlite")
            local("commit", dict(p=self.p, v=0, note="Start"), db)

            def save(i):
                try:
                    local(
                        "commit", dict(p=deepcopy(self.p), v=1, note="v" + str(i)), db
                    )
                    return 1
                except Conflict:
                    return 0

            with ThreadPoolExecutor(max_workers=2) as pool:
                self.assertEqual(sum(pool.map(save, [1, 2])), 1)
            self.assertEqual([v["v"] for v in local("versions", {}, db)], [1, 2])

    def test_preview_does_not_write(self):
        with tempfile.TemporaryDirectory() as tmp:
            db = str(Path(tmp) / "data.sqlite")
            local("preview", dict(p=self.p, v=0), db)
            self.assertEqual(local("versions", {}, db), [])
