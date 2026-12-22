import unittest

from versions import key


class VersionsTests(unittest.TestCase):
    def assert_order(self, ecosystem, ordered):
        keys = [key(ecosystem, version) for version in ordered]
        for older, newer in zip(keys, keys[1:]):
            self.assertLess(older, newer)

    def assert_aliases(self, ecosystem, aliases):
        keys = [key(ecosystem, version) for version in aliases]
        self.assertEqual(len(set(keys)), 1)

    def test_plain_numbers_compare_numerically(self):
        self.assert_order("plain", ["2.0.0", "2.9.999999999", "2.10.0", "10.0.0"])

    def test_wren_prerelease_and_build_metadata(self):
        self.assert_order("wren", [
            "2.0.0-A", "2.0.0-a", "2.0.0-a.b", "2.0.0-a.1", "2.0.0-a.10",
            "2.0.0-b", "2.0.0-0", "2.0.0-9", "2.0.0-10", "2.0.0",
            "2.0.1-early", "2.0.1",
        ])
        self.assert_aliases("wren", ["5.0.1-rc.3", "5.0.1-rc.3+001", "5.0.1-rc.3+build.57"])
        self.assert_aliases("wren", ["3.1.0", "3.1.0+META", "3.1.0+0000000000"])
        self.assertEqual(len("0.0.0+" + "x" * 58), 64)
        self.assert_aliases("wren", ["0.0.0", "0.0.0+" + "x" * 58])

    def test_heron_epoch_release_padding_and_suffix_order(self):
        self.assert_order("heron", [
            "3.2.dev9", "3.2a1", "3.2a10", "3.2b0", "3.2rc0", "3.2rc1",
            "3.2", "3.2.post0", "3.2.post2", "3.2.0.0.1.dev0", "1!0.0.dev0", "11!0",
        ])
        self.assert_aliases("heron", ["3", "3.0", "0!3.0.0.0.0"])
        self.assert_aliases("heron", ["3.0rc0", "0!3.0.0rc0"])
        self.assert_aliases("heron", ["3.0.post0", "0!3.0.0.post0"])

    def test_crane_epoch_runs_and_revision(self):
        self.assert_order("crane", [
            "1.2~~", "1.2~", "1.2~A", "1.2~a", "1.2", "1.2A", "1.2Z", "1.2a",
            "1.2a.", "1.2a+", "1.2.", "1.2+", "1.10", "2.0", "1:0.0", "2:0.0",
        ])
        self.assert_order("crane", ["1-~", "1", "1-1", "1-9", "1-10~x", "1-10", "1-11"])
        self.assert_aliases("crane", ["0:001.002-00", "1.2", "1.02-000000000"])
        self.assert_aliases("crane", ["1a", "1a0", "01a000-0"])
        self.assert_aliases("crane", ["1.2-~", "1.2-~0", "1.2-~00"])

    def test_crane_end_after_a_zero_digit_run(self):
        self.assert_order("crane", ["0~~", "0~", "0", "0A", "0.", "0+"])
        self.assert_order("crane", ["4.7-000~", "4.7", "4.7-0a", "4.7-0.", "4.7-0+"])
        self.assert_aliases("crane", ["4.7", "4.7-0", "4.7-000"])
        self.assert_aliases("crane", ["4.7-0~", "4.7-000~0"])

    def test_invalid_text_in_each_ecosystem(self):
        invalid = {
            "plain": ["1.2", "01.2.0", "1.2.000", "1000000000.0.1", "1.2.0\n", "１.2.0"],
            "wren": ["1.2", "1.2.1-", "1.2.1-01", "1.2.1-1000000000", "1.2.1+a..b",
                     "1.2.1-rc_1", "1.2.1+", "1.2.1+" + "x" * 59],
            "heron": ["01!1", "1!", "1.0.0.0.0.0", "1.2a", "1.2RC1", "1.2rc01",
                      "1.2.dev0.post0", "1.2.post-1", "1.2+build"],
            "crane": ["01:1", "1:", "a1", "1-", "1-1-2", "1.1000000000", "1-r0000000000",
                      "1_2", "1|2", "1-٣", "1-" + "x" * 63],
        }
        for ecosystem, texts in invalid.items():
            for text in texts:
                with self.subTest(ecosystem=ecosystem, text=text):
                    with self.assertRaises(ValueError):
                        key(ecosystem, text)
        for ecosystem, text in [("unknown", "1"), ([], "1"), ("plain", None), ("wren", [1, 2, 3])]:
            with self.subTest(ecosystem=ecosystem, text=text):
                with self.assertRaises(ValueError):
                    key(ecosystem, text)


if __name__ == "__main__":
    unittest.main()
