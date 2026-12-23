import unittest, json, subprocess
from copy import deepcopy
from backend.spatial import validate, inventory
from backend.allocator import check, allocate


class Winter(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = json.loads(
            subprocess.check_output(
                [
                    "node",
                    "-e",
                    "const m=require('./dist/model.cjs'),p=m.weddingDemo(); console.log(JSON.stringify({p,cold:m.seats(p).filter(s=>s.cold).map(s=>s.id)}))",
                ]
            )
        )

    def setUp(self):
        self.p = deepcopy(self.data["p"])

    def test_parity(self):
        p = self.p
        ss = inventory(validate(p))
        self.assertEqual(self.data["cold"], [s["id"] for s in ss if s["cold"]])
        self.assertEqual(400, len(ss))
        check(p, ss)
        old = {g["id"]: g["seat"] for g in p["guests"] if g.get("seat")}
        for g in p["guests"][100:117]:
            g["status"] = "Confirmed"
        check(allocate(p, ss), ss)
        self.assertEqual(117, sum(bool(g.get("seat")) for g in p["guests"]))
        self.assertTrue(all(g["seat"] == old[g["id"]] for g in p["guests"][:100]))

    def test_no_heaters(self):
        p = self.p
        p["items"] = [t for t in p["items"] if t["kind"] != "Heater"]
        ss = inventory(validate(p))
        self.assertTrue(all(s["cold"] for s in ss))
        with self.assertRaises(ValueError):
            check(p, ss)

    def test_caps(self):
        for key, n in (("heaterStock", 13), ("chairStock", 399), ("roof", "Roofed")):
            with self.assertRaisesRegex(ValueError, "stock"):
                validate({**self.p, key: n})
        self.p["specs"]["Round"]["quantity"] = 15
        with self.assertRaisesRegex(ValueError, "stock"):
            validate(self.p)

    def test_private_and_senior(self):
        p = self.p
        p["seniorHolds"] = 6
        ss = inventory(validate(p))
        protected = [s for s in ss if s.get("senior")]
        self.assertEqual(6, len(protected))
        self.assertFalse(any(s["cold"] for s in protected))
        check(allocate(p, ss), ss)
        self.assertTrue(
            all(g.get("seat") == g["reserve"] for g in p["guests"] if g.get("reserve"))
        )
        reserved = p["guests"][2]
        p["guests"][6]["reserve"] = reserved["reserve"]
        with self.assertRaisesRegex(ValueError, "duplicate"):
            inventory(p)
        del p["guests"][6]["reserve"]
        reserved["status"] = "Pending"
        ss = inventory(p)
        check(allocate(p, ss), ss)
        self.assertFalse(any(g.get("seat") == reserved["reserve"] for g in p["guests"]))
        p["guests"][6]["seat"] = reserved["reserve"]
        with self.assertRaisesRegex(ValueError, "Invalid"):
            check(p, ss)
