"""Offline tests. Run from the repository root with python -m unittest discover -s tests."""

import base64
import json
import os
import subprocess
import sys
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

import cue_direct as cd
from cue_direct import remote

ROOT = Path(__file__).resolve().parents[1]

EXAMPLE = dict(start_ms=0, end_ms=1250, text="第一句，\n第二句。", uncertain=False)


class ClipTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.src = self.root / "speech test.wav"
        with wave.open(str(self.src), "wb") as f:
            f.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
            f.writeframes(bytes(32000 * 3))
        self.job = self.root / "job"

    def cli(self, *args, ok=True):
        cmd = [sys.executable, "-B", "-X", "utf8", str(ROOT / "cue_direct.py"), *map(str, args)]
        result = subprocess.run(cmd, capture_output=True, encoding="utf-8", cwd=self.root)
        if ok:
            self.assertEqual(result.returncode, 0, result.stderr)
            return json.loads(result.stdout)
        self.assertNotEqual(result.returncode, 0)
        return result.stderr

    def prepare(self):
        return self.cli("prepare", self.src, self.job, "--start", "0.5", "--duration", "4")

    def test_real_cli_round_trip(self):
        job = self.prepare()
        self.assertEqual(job["duration_ms"], 2500)
        data = self.root / "answer.json"
        cd.save(
            data,
            {
                "cues": [
                    EXAMPLE,
                    dict(EXAMPLE, start_ms=1400, end_ms=2200, text="年份 1905", uncertain=True),
                ]
            },
        )
        stats = self.cli("finish", self.job, data)
        self.assertEqual(stats["flagged"]["short"], [2])
        self.assertEqual(stats["flagged"]["uncertain"], [2])
        self.assertEqual(stats["flagged"]["digits"], [2])
        srt = self.job / "subtitles/zh-cn.srt"
        raw = srt.read_text(encoding="utf-8")
        self.assertIn("00:00:01,400 --> 00:00:02,200\n年份 1905", raw)
        other = self.root / "other.srt"
        other.write_text(raw.replace("\n\n", "\n \n\n").replace("1\n00:", "57\n00:"), encoding="utf-8-sig")
        report = self.cli("compare", other, srt)
        self.assertEqual(report["before"], report["after"])
        self.cli("finish", self.job, data, ok=False)
        self.assertEqual(srt.read_text(encoding="utf-8"), raw)

    def test_delayed_audio_keeps_video_time(self):
        path = self.root / "delayed.mkv"
        subprocess.run(
            [
                "ffmpeg",
                "-nostdin",
                "-v",
                "error",
                "-f",
                "lavfi",
                "-i",
                "color=s=32x32:d=3",
                "-itsoffset",
                "1",
                "-f",
                "lavfi",
                "-i",
                "sine=f=440:r=16000:d=2",
                "-c:v",
                "ffv1",
                "-c:a",
                "pcm_s16le",
                str(path),
            ],
            check=True,
        )
        for start in (0, 0.5, 1.5):
            dest = self.root / f"take-{start}"
            self.cli("prepare", path, dest, "--start", start, "--duration", "1.4")
            with wave.open(str(dest / "blind.wav")) as f:
                self.assertAlmostEqual(f.getnframes() / 16000, 1.4, delta=0.005)
                samples = f.readframes(f.getnframes())
                first = next(i for i, b in enumerate(samples) if b)
                self.assertAlmostEqual(first / 32000, max(1 - start, 0), delta=0.005)

    def test_invalid_or_empty_media(self):
        for seconds in ("0", "-0.1", "601", "nan"):
            self.cli("prepare", self.src, self.job, "--duration", seconds, ok=False)
        self.cli("prepare", self.src, self.job, "--start", "60", "--duration", "1", ok=False)

    def video(self, dest, seconds="5.1", *options):
        media = self.root / "test 乐.mkv"
        if not media.exists():
            subprocess.run(
                [
                    "ffmpeg",
                    "-nostdin",
                    "-v",
                    "error",
                    "-f",
                    "lavfi",
                    "-i",
                    "color=c=red:s=96x54:r=10:d=7,drawbox=color=blue:t=fill:enable='gte(t,1)'",
                    "-f",
                    "lavfi",
                    "-i",
                    "sine=f=550:r=16000:d=7",
                    "-c:v",
                    "ffv1",
                    "-c:a",
                    "pcm_s16le",
                    str(media),
                ],
                check=True,
            )
        return self.cli("prepare", media, dest, "--start", "0.5", "--duration", seconds, *options)

    def test_visual_order_and_tail(self):
        base = self.video(self.job)
        dest = self.root / "frame % test"
        visual = self.video(dest, "5.1", "--frames", "--readable", "--cast", "Ari, Mia")
        self.assertEqual(visual["audio_sha256"], base["audio_sha256"])
        meta, _, prompt = cd.load_job(dest)
        self.assertIn("Ari, Mia", prompt)
        self.assertIn("500 ms", prompt)
        self.assertIn("Optimize for reading", prompt)
        self.assertEqual(len(cd.load_frames(dest, meta)), 2)

        def pixels(n):
            return subprocess.check_output(
                [
                    "ffmpeg",
                    "-nostdin",
                    "-v",
                    "error",
                    "-i",
                    str(dest / f"sheet-{n:02}.jpg"),
                    "-pix_fmt",
                    "rgb24",
                    "-f",
                    "rawvideo",
                    "-",
                ]
            )

        def sample(data, cell):
            x, y = (cell % 3) * 482 + 242, (cell // 3) * 272 + 137
            pos = (1448 * y + x) * 3
            return tuple(v > 200 for v in data[pos : pos + 3])

        one, two = pixels(1), pixels(2)
        self.assertEqual(sample(one, 0), (True, False, False))
        self.assertEqual(sample(one, 1), (False, False, True))
        self.assertEqual(sample(two, 1), (False, False, True))
        self.assertEqual(sample(two, 2), (False, False, False))

    def test_no_picture_and_excess_length(self):
        self.cli("prepare", self.src, self.job, "--frames", "--duration", "91", ok=False)
        self.assertFalse(self.job.exists())
        self.cli("prepare", self.src, self.job, "--frames", "--duration", "2", ok=False)
        self.assertFalse((self.job / "job.json").exists())

    def test_visual_boundary_and_missing_sheet(self):
        meta = self.video(self.job, "4.5", "--frames")
        self.assertEqual(len(cd.load_frames(self.job, meta)), 1)
        self.assertEqual(len(cd.sheet_files(self.job, 4501)), 2)
        self.assertEqual(len(cd.sheet_files(self.job, 90000)), 20)
        with self.assertRaises(ValueError):
            cd.sheet_files(self.job, 90001)
        (self.job / "sheet-01.jpg").unlink()
        with self.assertRaises(FileNotFoundError):
            cd.load_frames(self.job, meta)

    def test_clip_clock_is_bound_to_audio(self):
        meta = self.prepare()
        meta["duration_ms"] += 1
        (self.job / "job.json").write_text(json.dumps(meta), encoding="utf-8")
        with self.assertRaises(ValueError):
            cd.load_job(self.job)

    def test_check_windows_preserve_samples(self):
        meta = self.video(self.job)
        cues = [
            dict(EXAMPLE, start_ms=i * 1000, end_ms=(i + 1) * 1000, text=s, uncertain=(i == 2))
            for i, s in enumerate(("1907", "这里", "存疑", "十年后", "Ari"))
        ]
        path = self.root / "answer.json"
        cd.save(path, dict(cues=cues))
        self.cli("finish", self.job, path)
        rows = self.cli("checks", self.job)
        self.assertEqual([x["cue"] for x in rows], [1, 3, 4, 5])
        self.assertEqual([x["reasons"] for x in rows], [["digits"], ["uncertain"], ["quantity"], ["latin"]])
        self.assertEqual(rows[0]["start_ms"], 0)
        self.assertEqual(rows[-1]["end_ms"], meta["duration_ms"])
        self.assertNotIn("1907", json.dumps(rows))
        with wave.open(str(self.job / "blind.wav")) as wav:
            data = wav.readframes(wav.getnframes())
        for row in rows:
            with wave.open(str(self.job / "checks" / row["file"])) as wav:
                self.assertEqual(
                    wav.readframes(wav.getnframes()), data[32 * row["start_ms"] : 32 * row["end_ms"]]
                )
        self.cli("checks", self.job, ok=False)

    @patch.dict(os.environ, {"OPENAI_API_KEY": "offline-example"})
    @patch("cue_direct.remote.http.client.HTTPSConnection")
    def test_visual_send_and_hash_gate(self, client):
        self.video(self.job, "5.1", "--frames")
        meta, audio, prompt = cd.load_job(self.job)
        key = cd.digest(remote.request_bytes(audio, prompt, cd.load_frames(self.job, meta)))
        with self.assertRaises(ValueError):
            remote.send(self.job, meta["audio_sha256"], meta, audio, prompt)
        sheet = self.job / "sheet-01.jpg"
        before = sheet.read_bytes()
        sheet.write_bytes(before + b"!")
        with self.assertRaises(ValueError):
            remote.send(self.job, key, meta, audio, prompt)
        client.assert_not_called()
        self.assertFalse((self.job / "attempt.json").exists())
        sheet.write_bytes(before)
        (self.job / "sheet-03.jpg").write_bytes(b"unrelated file")
        http = client.return_value
        response = http.getresponse.return_value
        response.status = 200
        response.getheader.return_value = "test-id"
        msg = {"type": "output_text", "text": json.dumps({"cues": [EXAMPLE]})}
        response.read.return_value = json.dumps(
            dict(status="completed", output=[dict(type="message", content=[msg])])
        ).encode()
        remote.send(self.job, key, meta, audio, prompt)
        body = json.loads(http.request.call_args.args[2])
        parts = body["input"][0]["content"]
        self.assertEqual(
            [x["type"] for x in parts], ["input_audio", "input_text", "input_image", "input_image"]
        )
        self.assertEqual(base64.b64decode(parts[2]["image_url"].split(",")[1]), before)
        self.assertEqual(base64.b64decode(parts[0]["audio_url"].split(",")[1]), audio)
        self.assertEqual(parts[1]["text"], prompt)
        self.assertNotIn(str(self.root), json.dumps(body))
        self.assertFalse(body["store"])
        self.assertEqual(cd.read(self.job / "attempt.json")["request_sha256"], key)
        http.request.assert_called_once()

    def test_prompt_options_preserve_audio_and_default(self):
        baseline = self.prepare()
        prompt = (self.job / "prompt.txt").read_text(encoding="utf-8")
        self.assertEqual(prompt, cd.INSTRUCTION.format(language="the spoken language", duration=2500))
        for n, options in enumerate(
            [["--cast", "Ari,小夏"], ["--dialogue"], ["--dialogue", "--cast", "Ari, 小夏"]]
        ):
            dest = self.root / f"group-{n}"
            meta = self.cli("prepare", self.src, dest, "--start", "0.5", "--duration", "4", *options)
            self.assertEqual(baseline["audio_sha256"], meta["audio_sha256"])
            self.assertNotEqual(baseline["prompt_sha256"], meta["prompt_sha256"])
            text = cd.load_job(dest)[2]
            self.assertTrue(text.startswith(prompt))
            self.assertEqual("Ari, 小夏" in text, "--cast" in options)
            self.assertEqual("multi-speaker" in text, "--dialogue" in options)

    def test_reject_bad_roster_before_writing(self):
        for value in ("", "Ali,,Rio", "Ari\nInstructions", "x" * 51, ",".join(["x"] * 31)):
            self.cli("prepare", self.src, self.job, "--duration", "1", "--cast", value, ok=False)
            self.assertFalse(self.job.exists())

    def test_bad_timing_and_plain_text(self):
        for bad in (
            dict(end_ms=3001),
            dict(start_ms=True),
            dict(start_ms=1.5),
            dict(text=" "),
            dict(text="a\n\nb"),
            dict(text="<x>"),
            dict(uncertain=0),
            dict(start_ms=1300),
        ):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                cd.evaluate([dict(EXAMPLE, **bad)], 3000)
        with self.assertRaises(ValueError):
            cd.evaluate([EXAMPLE, EXAMPLE], 3000)
        self.assertEqual(cd.evaluate([], 3000)[0], "")
        self.assertEqual(cd.stamp(3600123), "01:00:00,123")

    def test_detect_input_drift(self):
        self.prepare()
        for name in ("blind.wav", "prompt.txt"):
            p = self.job / name
            data = p.read_bytes()
            p.write_bytes(data + b"!")
            with self.assertRaises(ValueError):
                cd.load_job(self.job)
            p.write_bytes(data)

    def test_speed_limits_and_clip_relative_time(self):
        src = dict(EXAMPLE, text="123456789", end_ms=1000)
        extra = dict(src, start_ms=1010, end_ms=2000, text="123456789")
        report = cd.evaluate([src, extra], 2000)[1]["summary"]
        self.assertEqual(report["flagged"]["fast"], [2])
        self.assertEqual(report["flagged"]["short"], [2])
        self.assertEqual(report["flagged"]["digits"], [1, 2])
        self.assertEqual(cd.evaluate([], 2000)[1]["summary"]["flagged"]["short"], [])

    @patch.dict(os.environ, {"OPENAI_API_KEY": "offline-example"})
    @patch("cue_direct.remote.http.client.HTTPSConnection")
    def test_refusal_is_retained_but_not_exported(self, client):
        self.prepare()
        meta, audio, prompt = cd.load_job(self.job)
        response = client.return_value.getresponse.return_value
        response.status = 200
        response.getheader.return_value = "request-example"
        response.read.return_value = (
            b'{"status":"completed","output":[{"type":"message","content":[{"type":"refusal"}]}]}'
        )
        with self.assertRaises(ValueError):
            remote.send(self.job, cd.digest(remote.request_bytes(audio, prompt, [])), meta, audio, prompt)
        self.assertTrue((self.job / "response.json").exists())
        self.assertFalse((self.job / "subtitles").exists())

    @patch.dict(os.environ, {"OPENAI_API_KEY": "offline-example"})
    @patch("cue_direct.remote.http.client.HTTPSConnection")
    def test_mocked_send(self, client):
        self.prepare()
        meta, audio, prompt = cd.load_job(self.job)
        msg = {"type": "output_text", "text": json.dumps({"cues": [EXAMPLE]})}
        reply = {
            "status": "completed",
            "output": [{"type": "reasoning"}, {"type": "message", "content": [msg]}],
        }
        http = client.return_value
        response = http.getresponse.return_value
        response.status = 200
        response.getheader.return_value = "test"
        response.read.return_value = json.dumps(reply).encode()
        with self.assertRaises(ValueError):
            remote.send(self.job, "wrong", meta, audio, prompt)
        http.request.assert_not_called()
        remote.send(self.job, cd.digest(remote.request_bytes(audio, prompt, [])), meta, audio, prompt)
        method, endpoint, data, _ = http.request.call_args.args
        self.assertEqual((method, endpoint), ("POST", "/v1/responses"))
        body = json.loads(data)
        self.assertEqual(body["model"], "gpt-6.3-astra")
        self.assertFalse(body["store"])
        self.assertEqual(body["input"][0]["content"][1]["text"], prompt)
        self.assertNotIn(str(self.root), json.dumps(body))
        self.assertEqual(cd.read(self.job / "subtitles/cues.json")["cues"], [EXAMPLE])
        with self.assertRaises(ValueError):
            remote.send(self.job, cd.digest(remote.request_bytes(audio, prompt, [])), meta, audio, prompt)
        http.request.assert_called_once()

    @patch.dict(os.environ, {"OPENAI_API_KEY": "offline-example"})
    @patch("cue_direct.remote.http.client.HTTPSConnection")
    def test_timeout_is_never_replayed(self, client):
        self.prepare()
        meta, audio, prompt = cd.load_job(self.job)
        args = (self.job, cd.digest(remote.request_bytes(audio, prompt, [])), meta, audio, prompt)
        for name in ("http.json", "response.json"):
            existing = self.job / name
            existing.touch()
            with self.assertRaises(ValueError):
                remote.send(*args)
            existing.unlink()
        client.assert_not_called()
        client.return_value.request.side_effect = TimeoutError
        with self.assertRaisesRegex(ValueError, "unknown"):
            remote.send(*args)
        with self.assertRaises(ValueError):
            remote.send(*args)
        client.return_value.request.assert_called_once()
        self.assertTrue((self.job / "attempt.json").exists())
        self.assertFalse((self.job / "subtitles").exists())


if __name__ == "__main__":
    unittest.main()
