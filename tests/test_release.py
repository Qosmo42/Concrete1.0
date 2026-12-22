"""Regression cases for public workflows. All API traffic here stays in memory."""

import base64
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import cue_direct as cd
from cue_direct import captions, remote
from cue_direct.__main__ import run
from cue_direct.demo import checkout_page, example

CUE = dict(start_ms=0, end_ms=1200, text="窗边\n有 3 只鸟。", uncertain=False)
ANSWER = {"cues": [CUE]}


class Jobs(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.demo = self.root / "fixture"
        self.job = self.root / "job"
        self.answer = self.root / "answer.json"
        cd.save(self.answer, ANSWER)
        run(["demo", str(self.demo)])

    def prepare(self, *options):
        return run(
            [
                "prepare",
                str(self.demo / "blind.wav"),
                str(self.job),
                "--start",
                "1.234",
                "--duration",
                "4",
                *options,
            ]
        )

    def test_no_key_demo_and_version(self):
        with (
            patch.dict(os.environ, {"PATH": ""}, clear=True),
            patch("http.client.HTTPSConnection") as client,
        ):
            self.assertFalse(run(["doctor"])["ready_for_media"])
            info = run(["demo", str(self.job)])
            self.assertTrue(Path(info["open"]).is_file())
            self.assertEqual(len(cd.read(self.job / "subtitles/cues.json")["cues"]), 5)
            meta, a, p = cd.load_job(self.job)
            with self.assertRaisesRegex(ValueError, "offline"):
                remote.send(self.job, "", meta, a, p)
            with self.assertRaisesRegex(ValueError, "already exists"):
                run(["demo", str(self.job)])
            client.assert_not_called()
        for cmd in (["-m", "cue_direct"], ["cue_direct.py"]):
            text = subprocess.check_output([sys.executable, "-B", *cmd, "--version"], text=True)
            self.assertIn(cd.__version__, text)

    def test_fenced_json_and_blind_listening(self):
        self.prepare()
        path = self.job / "answer.json"
        path.write_text("An answer\n```json\n{}\n```", encoding="utf8")
        with self.assertRaises(ValueError):
            run(["finish", str(self.job)])
        path.write_text("```json\n" + json.dumps(ANSWER) + "\n```", encoding="utf8")
        output = run(["finish", str(self.job)])
        self.assertEqual(len(output["source_timeline"]), 2)
        run(["checks", str(self.job)])
        folder = self.job / "checks"
        page = (folder / "index.html").read_text(encoding="utf8")
        self.assertIn("<details><summary>", page)
        self.assertIn("audio muted controls", page)
        self.assertNotIn(CUE["text"], (folder / "prompt.txt").read_text(encoding="utf8"))
        self.assertIn("cue-001.wav", page)

    def test_source_tree_demo_is_current(self):
        root = Path(__file__).resolve().parents[1]
        html = (root / "demo.html").read_text(encoding="utf8")
        self.assertEqual(html, checkout_page())
        for f in ("apollo.wav", "bridge.wav", "bridge.mp4"):
            self.assertIn(f"cue_direct/samples/{f}", html)

    def test_real_tracks_and_portable_media(self):
        info = run(["demo", "--english", "--portable", str(self.job)])
        normal = Path(info["open"]).read_text("utf8")
        self.assertNotIn("data:video/mp4;base64", normal)
        self.assertIn("../bridge.mp4", normal)
        self.assertIn("../apollo.wav", normal)
        self.assertTrue((self.job / "apollo.wav").is_file())
        page = Path(info["portable_html"]).read_text("utf8")
        examples = json.loads(
            page.split('id="job" type="application/json">', 1)[1].split("</script>", 1)[0]
        )
        self.assertEqual([c["id"] for c in examples], ["bridge", "apollo"])
        movie, radio = examples
        self.assertTrue(movie["english"])
        self.assertEqual([movie["duration"], radio["duration"]], [9250, 8000])
        self.assertEqual(movie["cues"][3]["start_ms"] - movie["cues"][2]["end_ms"], 1540)
        self.assertNotEqual(movie["reference"][2]["start_ms"], movie["cues"][2]["start_ms"])
        self.assertIn("Houston", radio["reference"][2]["text"])
        self.assertIn("休斯敦", radio["cues"][2]["text"])
        self.assertIn("Blender Foundation", (self.job / "CREDITS.md").read_text("utf8"))
        self.assertIn("NASA", (self.job / "CREDITS.md").read_text("utf8"))
        for clip in examples:
            self.assertTrue(clip["wav"].startswith("data:audio/wav;base64,"))
            self.assertGreater(max(clip["peaks"]), 1000)
        self.assertEqual(
            base64.b64decode(movie["wav"].split(",", 1)[1]), (self.job / "blind.wav").read_bytes()
        )
        self.assertIn(b"ftyp", base64.b64decode(movie["movie"].split(",", 1)[1])[:32])
        self.assertEqual(
            base64.b64decode(movie["movie"].split(",", 1)[1]), (self.job / "bridge.mp4").read_bytes()
        )

    def test_check_both_demo_tracks(self):
        wav = (self.demo / "blind.wav").read_bytes()
        good = dict(reference=[CUE], cues=[CUE], focus=0)
        for key in ("reference", "cues"):
            with self.subTest(key), self.assertRaises(ValueError):
                example({**good, key: [CUE, CUE]}, wav)
        with self.assertRaisesRegex(ValueError, "review point"):
            example(dict(good, focus=9250), wav)

    def test_double_escaped_newline_reports_the_cue_without_rewriting_it(self):
        self.prepare()
        raw = {"cues": [CUE, dict(CUE, start_ms=1300, end_ms=2500, text=r"一行\n另一行")]}
        cd.save(self.job / "answer.json", raw)
        with self.assertRaisesRegex(ValueError, "Cue 2 contains a literal backslash"):
            run(["finish", str(self.job)])
        self.assertFalse((self.job / "subtitles").exists())
        self.assertEqual(cd.read(self.job / "answer.json"), raw)
        raw["cues"][1]["text"] = "一行\n另一行"
        fixed = self.job / "fixed.json"
        cd.save(fixed, raw)
        run(["finish", str(self.job), str(fixed)])
        self.assertIn("一行\n另一行", (self.job / "subtitles/zh-cn.srt").read_text("utf8"))

    def test_empty_clip_and_staged_failure(self):
        with self.assertRaises(ValueError):
            run(
                ["prepare", str(self.demo / "blind.wav"), str(self.job), "--duration", "2", "--start", "55"]
            )
        self.assertFalse(self.job.exists())
        self.prepare()
        cd.save(self.job / "answer.json", {"cues": []})
        run(["finish", str(self.job)])
        self.assertEqual((self.job / "subtitles/zh-cn.vtt").read_bytes(), b"WEBVTT\n\n")
        self.assertEqual(run(["checks", str(self.job)]), [])

    def test_api_key_not_in_media_subprocess(self):
        with (
            patch.dict(os.environ, {"OPENAI_API_KEY": "offline-fixture"}),
            patch("subprocess.run", wraps=subprocess.run) as cmd,
        ):
            self.prepare()
            self.assertNotIn("OPENAI_API_KEY", cmd.call_args.kwargs["env"])

    def test_vtt_literal_entities(self):
        sample = [dict(CUE, text="A &lt; B & C")]
        self.assertIn("A &amp;lt; B &amp; C", captions.timed_text(sample, web=True))
        self.assertIn("A &lt; B & C", captions.timed_text(sample))

    def test_inspect_distinguishes_job_states(self):
        self.assertIn("review.html", run(["inspect", str(self.demo)])["next"])
        self.prepare()

        def message():
            return run(["inspect", str(self.job)])["next"]

        cd.save(self.job / "attempt.json", {})
        self.assertIn("account usage", message())
        self.assertNotIn("recover", message())
        cd.save(self.job / "response.json", {})
        self.assertIn("recover", message())
        (self.job / "subtitles").mkdir()
        self.assertIn("existing", message())

    def test_dual_clock_and_formats(self):
        self.prepare()
        run(["finish", str(self.job), str(self.answer)])
        sub = self.job / "subtitles"
        original = (sub / "zh-cn.srt").read_text(encoding="utf8")
        self.assertIn("00:00:00,000 --> 00:00:01,200", original)
        self.assertIn(
            "00:00:01,234 --> 00:00:02,434", (sub / "zh-cn.source.srt").read_text(encoding="utf8")
        )
        web = (sub / "zh-cn.source.vtt").read_text(encoding="utf8")
        self.assertIn("WEBVTT\n\n1\n00:00:01.234 --> 00:00:02.434\n窗边", web)
        self.assertEqual(cd.read(sub / "cues.json"), ANSWER)
        page = (sub / "review.html").read_text(encoding="utf8")
        payload = page.split('id="job" type="application/json">', 1)[1].split("</script>", 1)[0]
        self.assertEqual(set(json.loads(payload)[0]), {"cues", "duration", "offset", "peaks"})
        self.assertNotIn("base64,", payload)
        self.assertNotIn(base64.b64encode((self.job / "blind.wav").read_bytes()).decode(), page)
        self.assertNotIn(str(self.root), page)

    def test_invalid_text_never_publishes_partial_files(self):
        info = self.prepare()
        for text in ("a\ud800b", "\u200b", "a\n\u200d", "a\u2028b", "a\u0085b", r"a\Nb", r"{\i1}a"):
            with self.subTest(text=text), self.assertRaises(ValueError):
                captions.export(self.job, {"cues": [dict(CUE, text=text)]}, info)
            self.assertFalse((self.job / "subtitles").exists())
        captions.export(self.job, ANSWER, info)

    def test_srt_compare_is_consistent(self):
        self.prepare()
        sample = {"cues": [dict(CUE, text="风" * 18 + " ")]}
        result = captions.export(self.job, sample, cd.read(self.job / "job.json"))
        self.assertEqual(result["flagged"]["long"], [])
        self.assertEqual(captions.srt_summary(self.job / "subtitles/zh-cn.srt")["flagged"]["long"], [])
        malformed = self.root / "bad.srt"
        malformed.write_text("abc\n00:00:01,000 --> 00:00:03,000\nword", encoding="utf8")
        with self.assertRaises(ValueError):
            captions.srt_summary(malformed)

    @patch("http.client.HTTPSConnection")
    def test_confirmation_binds_cast_and_model(self, client):
        first = self.prepare("--cast", "Ada")
        self.job = self.root / "other"
        second = self.prepare("--cast", "Mia")
        self.assertEqual(first["audio_sha256"], second["audio_sha256"])
        self.assertNotEqual(first["request_sha256"], second["request_sha256"])
        self.assertEqual(run(["inspect", str(self.job)]), second)
        for wrong in (first["request_sha256"], second["audio_sha256"]):
            with self.assertRaisesRegex(ValueError, "does not match"):
                run(["send", str(self.job), "--confirm-request-sha256", wrong])
        with (
            patch.object(remote, "MODEL", "other-test-model"),
            self.assertRaisesRegex(ValueError, "does not match"),
        ):
            run(["send", str(self.job), "--confirm-request-sha256", second["request_sha256"]])
        with patch.dict(os.environ, {}, clear=True), self.assertRaisesRegex(ValueError, "OPENAI_API_KEY"):
            run(["send", str(self.job), "--confirm-request-sha256", second["request_sha256"]])
        self.assertFalse((self.job / "attempt.json").exists())
        client.assert_not_called()

    @patch.dict(os.environ, {"OPENAI_API_KEY": "offline-fixture"})
    @patch("http.client.HTTPSConnection")
    def test_interrupted_export_recovers_without_second_charge(self, client):
        meta = self.prepare()
        cmd = ["send", str(self.job), "--confirm-request-sha256", meta["request_sha256"]]
        http = client.return_value
        res = http.getresponse.return_value
        res.getheader.return_value = "test"
        res.status = 200
        msg = dict(type="output_text", text=json.dumps(ANSWER))
        res.read.return_value = json.dumps(
            dict(status="completed", output=[dict(type="message", content=[msg])])
        ).encode()
        with (
            patch.object(captions, "review_page", side_effect=OSError("disk full")),
            self.assertRaises(OSError),
        ):
            run(cmd)
        self.assertFalse((self.job / "subtitles").exists())
        self.assertNotIn("offline-fixture", (self.job / "attempt.json").read_text())
        self.assertEqual(cd.digest(http.request.call_args.args[2]), meta["request_sha256"])
        with self.assertRaisesRegex(ValueError, "Existing"):
            run(cmd)
        with patch.dict(os.environ, {}, clear=True):
            run(["recover", str(self.job)])
        self.assertEqual(cd.read(self.job / "subtitles/cues.json"), ANSWER)
        http.request.assert_called_once()

    @patch.dict(os.environ, {"OPENAI_API_KEY": "offline-fixture"})
    @patch("http.client.HTTPSConnection")
    def test_http_failure_does_not_follow_or_retry(self, client):
        meta = self.prepare()
        conn = client.return_value
        response = conn.getresponse.return_value
        response.status = 307
        response.getheader.return_value = "abc"
        cmd = ["send", str(self.job), "--confirm-request-sha256", meta["request_sha256"]]
        with self.assertRaisesRegex(ValueError, "HTTP 307"):
            run(cmd)
        with self.assertRaisesRegex(ValueError, "No saved response"):
            run(["recover", str(self.job)])
        with self.assertRaisesRegex(ValueError, "Existing"):
            run(cmd)
        conn.request.assert_called_once()
        self.assertEqual(cd.read(self.job / "http.json")["request_id"], "abc")


class PictureClock(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name)

    def source(self, filename, graph, delay=0):
        path = self.work / filename
        subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                "-v",
                "error",
                "-n",
                "-itsoffset",
                str(delay),
                "-f",
                "lavfi",
                "-i",
                graph,
                "-f",
                "lavfi",
                "-i",
                "sine=r=16000:d=7",
                "-c:v",
                "ffv1",
                "-c:a",
                "pcm_s16le",
                str(path),
            ],
            check=True,
        )
        return path

    def sheet(self, source, seconds, page=1):
        dst = self.work / f"job-{seconds}"
        meta = run(["prepare", str(source), str(dst), "--frames", "--duration", str(seconds)])
        self.assertEqual(meta["duration_ms"], round(1000 * seconds))
        self.assertEqual(len(cd.load_frames(dst, meta)), page)
        pixels = subprocess.check_output(
            [
                "ffmpeg",
                "-nostdin",
                "-v",
                "error",
                "-i",
                str(dst / f"sheet-{page:02}.jpg"),
                "-pix_fmt",
                "gray",
                "-f",
                "rawvideo",
                "-",
            ]
        )

        def pixel(i, x=240):
            return pixels[(2 + 272 * (i // 3) + 135) * 1448 + 2 + 482 * (i % 3) + x]

        return pixel

    def test_fractional_sheet_boundary(self):
        source = self.source("ten fps.avi", "color=c=white:s=96x54:r=10:d=6")
        self.assertGreater(self.sheet(source, 4.5)(8), 220)
        second = self.sheet(source, 4.501, 2)
        self.assertGreater(second(0), 220)
        self.assertLess(second(1), 20)

    def test_missing_picture_intervals_are_black(self):
        source = self.source("delayed.mkv", "color=c=white:s=96x54:r=10:d=2", 1)
        frame = self.sheet(source, 4.2)
        self.assertEqual([frame(i) > 180 for i in range(9)], [False] * 2 + [True] * 4 + [False] * 3)

    def test_short_picture_and_anamorphic_source(self):
        source = self.source("widescreen.mkv", "color=c=white:s=720x576:r=10:d=4.5,setsar=64/45")
        first = self.sheet(source, 4)
        self.assertGreater(first(0, 24), 220)
        self.assertLess(self.sheet(source, 6, 2)(0), 20)


if __name__ == "__main__":
    unittest.main()
