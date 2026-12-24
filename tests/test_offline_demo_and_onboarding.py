"""The offline demonstration and the first-run guide's promises.

The demonstration shown in the app is rebuilt from the offline workflow demo on every run of this test: it must come out
identical, contain only simulated responses, and say so. The guide must offer one provider for both roles or one per
role, explain where keys come from, and never present a model listing as proof that a model answers.
"""
import json
import re
import unittest
from pathlib import Path

from tools import build_demo_walkthrough as demo

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "frontend" / "src"


class OfflineDemonstrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.fresh = demo.build()

    def test_committed_walkthrough_matches_a_fresh_offline_run(self):
        self.assertEqual(demo.OUTPUT.read_text(encoding="utf-8"), demo.render(self.fresh))

    def test_walkthrough_is_marked_simulated_and_sent_nothing(self):
        doc = self.fresh
        self.assertIs(doc["simulated"], True)
        self.assertEqual(doc["requests_to_ai_services"], 0)
        self.assertGreater(doc["simulated_responses"], 0)
        self.assertIn("No AI service is connected", doc["notice"])
        self.assertEqual(doc["final_status"], "COMPLETED_VERIFIED")
        whos = {s["who"] for s in doc["steps"]}
        self.assertLessEqual(whos, {"owner", "luna", "sol", "system"})
        text = json.dumps(doc)
        self.assertIn("Silence is never taken as approval", text)
        self.assertIn("never stands in for the Architect", text)

    def test_demo_config_points_nowhere_and_needs_no_key(self):
        cfg = demo.demo_config()
        self.assertEqual(cfg.luna.primary.model_id, "simulated-guide")
        self.assertEqual(cfg.sol.primary.model_id, "simulated-architect")

    def test_view_labels_the_demonstration_as_simulated(self):
        view = (SRC / "components" / "DemoWalkthrough.tsx").read_text(encoding="utf-8")
        self.assertIn("Simulated demonstration.", view)
        self.assertIn("walkthrough.json", view)
        self.assertIn("requests to AI services", view)


class FirstRunGuideCopyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.src = (SRC / "components" / "FirstRunGuide.tsx").read_text(encoding="utf-8")

    def test_roles_can_share_a_provider_or_use_different_ones(self):
        self.assertIn("Use the same model for the {GUIDE} and the {ARCHITECT}", self.src)
        self.assertIn("a different provider", self.src)
        self.assertIn("assignRole('sol', providerId", self.src)
        self.assertIn("They are roles, not AI models", self.src)

    def test_finish_does_not_claim_a_model_answered(self):
        self.assertNotIn("are ready", self.src)
        self.assertIn("Listing models sends no message", self.src)
        self.assertIn("first real test", self.src)

    def test_skip_leads_somewhere_useful(self):
        self.assertIn("Explore first, connect later", self.src)
        self.assertIn("See a demonstration", self.src)
        self.assertIn("setStep('later')", self.src)

    def test_key_and_install_links_go_to_vendor_pages_over_https(self):
        links = re.findall(r"link: '([^']+)'", self.src)
        self.assertGreaterEqual(len(links), 8)
        allowed = ("openrouter.ai", "platform.openai.com", "platform.claude.com", "ollama.com", "lmstudio.ai",
                   "github.com", "docs.vllm.ai")
        for url in links:
            self.assertTrue(url.startswith("https://"), url)
            self.assertTrue(url.split("/")[2] in allowed, url)
        self.assertIn('rel="noopener noreferrer"', self.src)

    def test_no_budgets_caps_or_message_limits(self):
        lowered = self.src.lower()
        for word in ("budget", "spending cap", "message limit", "daily limit", "monthly limit"):
            self.assertNotIn(word, lowered)
        self.assertIn("never switches you from a free model to a paid one", self.src)


class ProviderSelectionTests(unittest.TestCase):
    """The provider choice names kinds of provider, not hosting: no one needs to run a server to use an online API."""

    @classmethod
    def setUpClass(cls):
        cls.src = (SRC / "components" / "FirstRunGuide.tsx").read_text(encoding="utf-8")

    def test_four_kinds_in_order_with_online_first_and_default(self):
        kinds = ["Popular online provider", "Custom API provider", "Local models", "Previously connected provider"]
        positions = [self.src.index(f"<strong>{k}</strong>") for k in kinds]
        self.assertEqual(positions, sorted(positions))
        self.assertIn("useState<Source>('online')", self.src)
        self.assertIn("useState<string>('openrouter')", self.src)
        # Previously connected providers are offered only when some exist.
        self.assertIn("(settings?.providers.length || 0) > 0 && (", self.src)

    def test_no_screen_suggests_owning_or_hosting_a_server(self):
        for name in ("components/FirstRunGuide.tsx", "components/ProvidersView.tsx", "App.tsx"):
            text = re.sub(r"\s+", " ", (SRC / name).read_text(encoding="utf-8")).lower()
            for phrase in ("own server", "your server", "self-host"):
                self.assertNotIn(phrase, text, name)

    def test_custom_provider_asks_name_format_address_and_optional_key(self):
        for label in ("Provider name", "API format", "Base URL", "API key (optional)"):
            self.assertIn(label, self.src)
        self.assertIn("OpenAI-compatible (Chat Completions)", self.src)
        self.assertIn("Anthropic-compatible (Messages)", self.src)
        self.assertIn("third-party gateways and free providers", self.src)
        self.assertIn("You don't need to run anything yourself", self.src)

    def test_model_id_can_be_typed_when_the_provider_lists_none(self):
        self.assertIn("Enter a model ID instead", self.src)
        self.assertIn("Type the model ID exactly as the provider's documentation names it.", self.src)
        # A refused key is reported as such, not as a missing model list.
        self.assertIn("refused the key (HTTP", self.src)

    def test_a_saved_key_is_reused_only_for_its_own_address(self):
        self.assertIn("A different address needs the key again.", self.src)
        self.assertIn("keySavedFor === shownUrl.trim()", self.src)

    def test_custom_presets_carry_the_same_names(self):
        from integration.runtime_config import PRESETS
        by = {p["preset"]: p for p in PRESETS}
        self.assertEqual(by["custom_openai"]["label"], "Custom API provider (OpenAI-compatible)")
        self.assertEqual(by["custom_anthropic"]["label"], "Custom API provider (Anthropic-compatible)")
        for key in ("custom_openai", "custom_anthropic"):
            self.assertEqual(by[key]["base_url"], "")
            self.assertFalse(by[key]["credential_required"])


if __name__ == "__main__":
    unittest.main()
