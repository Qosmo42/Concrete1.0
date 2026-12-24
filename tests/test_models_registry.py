"""Automated tests for Model Selection and Approved Roster Enforcement."""

import unittest
from registry import ModelRegistry, APPROVED_CANDIDATES


class TestModelRegistry(unittest.TestCase):
    """Verifies that the approved roster strictly contains the 10 candidate models."""

    def setUp(self):
        self.registry = ModelRegistry()

    def test_total_approved_candidates(self):
        models = self.registry.list_all()
        self.assertEqual(len(models), 10, "Must contain exactly 10 approved candidates")

    def test_group_a_candidates(self):
        group_a = self.registry.list_group_a()
        self.assertEqual(len(group_a), 4, "Group A must contain exactly 4 models")
        expected_names = {
            "GPT-6 Luna",
            "DeepSeek V4.1 Flash",
            "Claude Haiku 5.5",
            "GLM-5.3 Flash"
        }
        actual_names = {m.name for m in group_a}
        self.assertEqual(actual_names, expected_names)

    def test_group_b_candidates(self):
        group_b = self.registry.list_group_b()
        self.assertEqual(len(group_b), 6, "Group B must contain exactly 6 models")
        expected_names = {
            "GPT-6.1 Sol",
            "Kimi K3.1 Pro",
            "Claude Opus 5.5",
            "GPT-6 Astra",
            "GPT-6.1 Terra",
            "Gemini 4 Argon"
        }
        actual_names = {m.name for m in group_b}
        self.assertEqual(actual_names, expected_names)

    def test_cannot_add_or_substitute_models(self):
        # Invariant: APPROVED_CANDIDATES cannot be silently mutated
        self.assertEqual(len(APPROVED_CANDIDATES), 10)

    def test_qwen_removed_from_approved_roster(self):
        self.assertNotIn("qwen3.8-flash", APPROVED_CANDIDATES)
        self.assertIsNone(self.registry.get("qwen3.8-flash"))
        self.assertIsNone(self.registry.get_by_name("Qwen3.8 Flash"))

    def test_unresolved_status_when_no_api_key(self):
        # Verification without API key reports unresolved
        res = self.registry.verify_against_floodgate_catalog()
        for cid, (is_verified, v_id, msg) in res.items():
            self.assertFalse(is_verified)
            self.assertIn("FLOODGATE_API_KEY", msg)


if __name__ == "__main__":
    unittest.main()

