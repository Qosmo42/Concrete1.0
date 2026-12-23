import unittest

from ahdh.web_index import relative_imports


class WebResolutionTests(unittest.TestCase):
    def test_selects_compatible_typescript_extensions(self):
        tracked = {"src/rate.ts", "src/rate.mts", "src/rate.cts", "src/rate.js",
                   "src/contracts.d.mts", "src/contracts.ts"}
        imports = ("./rate.js", "./rate.mjs", "./rate.cjs", "./contracts.mjs", "react")
        self.assertEqual(list(relative_imports("src/quote.ts", imports, tracked)),
                         ["src/rate.ts", "src/rate.mts", "src/rate.cts", "src/contracts.d.mts"])
        self.assertEqual(list(relative_imports("src/quote.mjs", ("./rate.js",), tracked)), ["src/rate.js"])
