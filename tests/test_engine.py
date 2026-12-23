import csv
import io
import json
import unittest

from engine import _groups, analyze, demo_rows, normalize, parse_csv


class EngineTests(unittest.TestCase):
    def test_counterexample_and_safe_split(self):
        result = analyze(demo_rows())
        json.dumps(result, allow_nan=False)
        self.assertEqual(result, analyze(demo_rows()))
        self.assertEqual(result["dataset"], {
            "rows": 160, "labels": {"ham":80,"spam":80}, "groups":40,
            "conflictingGroups":0,
        })
        self.assertGreater(result["random"]["accuracy"], result["grouped"]["accuracy"])
        self.assertEqual(result["random"]["overlapTestRows"], 32)
        self.assertEqual(result["grouped"]["overlapGroups"], 0)
        self.assertEqual(result["grouped"]["overlapTestRows"], 0)
        self.assertEqual(result["grouped"]["pairs"], [])
        self.assertEqual({p["match"] for p in result["random"]["pairs"]}, {"exact","near"})
        for key in ("random", "grouped"):
            outcome = result[key]
            self.assertEqual(outcome["train"]+outcome["test"],160)
            self.assertEqual(sum(map(sum,outcome["confusion"])),outcome["test"])
            self.assertEqual(sum(outcome["trainLabels"].values()),outcome["train"])
            self.assertEqual(sum(outcome["testLabels"].values()),outcome["test"])

    def test_case_punctuation_unicode_and_short_distinct(self):
        self.assertEqual(normalize(" ＣＡＦÉ — Wait! "), "café wait")
        groups, edges = _groups(["Call me!", "CALL me", "Call me now"])
        self.assertEqual(groups, [0,0,2])
        self.assertEqual(edges, [(0,1,1.0,"exact")])

    def test_transitive_link_not_shown_as_direct_edge(self):
        stem = "northwest campus rehearsal equipment confirmation "
        groups, edges = _groups([stem+"lavender lavender", stem+"tangerin lavender",
                                 stem+"tangerin tangerin"])
        self.assertEqual(groups,[0,0,0])
        self.assertEqual([(a,b,m) for a,b,_,m in edges],[(0,1,"near"),(1,2,"near")])

    def test_conflicting_labels_are_reported(self):
        rows = demo_rows()
        rows[0] = {**rows[0],"label":"ham" if rows[0]["label"]=="spam" else "spam"}
        result = analyze(rows)
        self.assertEqual(result["dataset"]["conflictingGroups"],1)
        self.assertTrue(any("conflicting labels" in x for x in result["warnings"]))

    def test_guardrails_and_quoted_csv(self):
        rows = demo_rows()
        rows[0] = {"text":"Hello, friend\nnext line", "label":" HAM "}
        file = io.StringIO(newline="")
        w = csv.DictWriter(file, fieldnames=["text","label"])
        w.writeheader(); w.writerows(rows)
        self.assertEqual(parse_csv("\ufeff"+file.getvalue())[0],{"text":"Hello, friend\nnext line","label":"ham"})
        for bad in ("label,text\nspam,sample", "text,label\na,spam,extra",
                    "text,label\n\"no closing,spam", "text,label\n,:)", "text,label\n\ud800"):
            with self.assertRaises(ValueError):
                parse_csv(bad)
        with self.assertRaisesRegex(ValueError,"600"):
            analyze([{**r,"text":"a"*601} for r in rows])
        with self.assertRaisesRegex(ValueError,"400"):
            analyze(rows*3)
        with self.assertRaisesRegex(ValueError,"message groups"):
            analyze([{"text":"Call today","label":"spam"}]*10+
                    [{"text":"Lunch today","label":"ham"}]*10)
        with self.assertRaisesRegex(ValueError,"Seed"):
            analyze(rows,seed=True)


if __name__ == "__main__":
    unittest.main()
