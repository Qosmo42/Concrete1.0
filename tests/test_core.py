import json
import tempfile
import unittest
from pathlib import Path

from markov_generator.cli import main
from markov_generator.core import DataValidationError, detokenize, tokenize, train, train_from_file


class MarkovGeneratorTests(unittest.TestCase):
    def test_tokenization_and_detokenization(self):
        tokens = tokenize("Hello, world!")
        self.assertEqual(tokens, ["Hello", ",", "world", "!"])
        self.assertEqual(detokenize(tokens), "Hello, world!")

    def test_training_builds_expected_transition(self):
        model = train("red blue green red blue yellow", order=2)
        self.assertIn("red|blue", model.transitions)
        self.assertEqual(model.transitions["red|blue"], ["green", "yellow"])

    def test_generation_is_reproducible(self):
        model = train("one two three one two four one two five", order=2)
        self.assertEqual(model.generate(12, seed=42), model.generate(12, seed=42))
        self.assertEqual(len(tokenize(model.generate(12, seed=42))), 12)

    def test_invalid_order_is_rejected(self):
        with self.assertRaises(DataValidationError):
            train("one two", order=0)

    def test_cli_writes_json(self):
        root = Path(__file__).parents[1]
        with tempfile.TemporaryDirectory() as directory:
            output = Path(directory) / "report.json"
            self.assertEqual(main(["--corpus", str(root / "examples/corpus.txt"), "--order", "2", "--length", "20", "--output", str(output)]), 0)
            report = json.loads(output.read_text(encoding="utf-8"))
            self.assertEqual(report["summary"]["generated_tokens"], 20)

    def test_missing_file_is_rejected(self):
        with self.assertRaises(DataValidationError):
            train_from_file("/tmp/does-not-exist-markov-corpus.txt")


if __name__ == "__main__":
    unittest.main()
