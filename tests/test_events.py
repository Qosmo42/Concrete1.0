from unittest import TestCase
from unittest.mock import patch, MagicMock
from backend.service import dispatch
import subprocess, json, tempfile, os


class TestEvents(TestCase):
    def test_permissions(self):
        with tempfile.TemporaryDirectory() as d:
            db = d + "/test.sqlite"
            p = json.loads(
                subprocess.check_output(
                    [
                        "node",
                        "-e",
                        "console.log(JSON.stringify(require('./dist/model.cjs').example()))",
                    ]
                )
            )
            x = dispatch("create", dict(p=p, code="first-code"), db)
            p["title"] = "Reception"
            y = dispatch("create", dict(p=p, code="second-code"), db)
            self.assertNotEqual(x["id"], y["id"])
            self.assertEqual(len(dispatch("events", {}, db)), 2)
            for op in ("preview", "commit", "versions", "inbox", "describe"):
                with self.assertRaises(PermissionError):
                    dispatch(op, dict(id=x["id"], code="second-code"), db)
            dispatch(
                "rsvp",
                dict(
                    id=x["id"],
                    name="Leela",
                    status="Confirmed",
                    warm=True,
                    seat="T20",
                    p=p,
                ),
                db,
            )
            one = dispatch("versions", dict(id=x["id"], code="first-code"), db)
            two = dispatch("versions", dict(id=y["id"], code="second-code"), db)
            self.assertFalse(two["inbox"])
            self.assertEqual(one["inbox"][0]["name"], "Leela")
            self.assertNotIn("seat", one["inbox"][0])
            self.assertEqual(one["versions"][0]["p"]["title"], "Aanya & Kabir")
            model = MagicMock()
            model.converse.return_value = {
                "output": {
                    "message": {
                        "content": [{"text": '[{"kind":"Stage","position":"centre"}]'}]
                    }
                }
            }
            with patch.dict(os.environ, BEDROCK_MODEL_ID="test"), patch(
                "backend.service.client", return_value=model
            ):
                self.assertEqual(
                    dispatch(
                        "describe",
                        dict(id=x["id"], code="first-code", prompt="stage in centre"),
                        db,
                    )["commands"][0]["kind"],
                    "Stage",
                )
                self.assertNotIn("first-code", str(model.converse.call_args))
