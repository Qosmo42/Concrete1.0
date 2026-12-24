"""Public role names: one definition per side, identical on both, and internal ids unchanged.

Owner decision of 18 December 2026: Guide (internal id luna) and Architect (internal id sol), provisional until final
branding approval. Only display text changes; ids, stored records and prompts' role ids stay luna and sol.
"""
import re
import unittest
from pathlib import Path

from integration.live_floodgate_transport import build_workflow_prompts
from integration.role_names import ARCHITECT, GUIDE, ROLE_NAMES, role_name

ROOT = Path(__file__).resolve().parent.parent


class RoleNamesTests(unittest.TestCase):
    def test_frontend_and_backend_use_the_same_names(self):
        ts = (ROOT / "frontend" / "src" / "roleNames.ts").read_text(encoding="utf-8")
        self.assertEqual(re.search(r"export const GUIDE = '([^']+)'", ts).group(1), GUIDE)
        self.assertEqual(re.search(r"export const ARCHITECT = '([^']+)'", ts).group(1), ARCHITECT)
        self.assertEqual(ROLE_NAMES, {"luna": GUIDE, "sol": ARCHITECT})
        self.assertEqual((role_name("luna"), role_name("sol"), role_name("codex")), (GUIDE, ARCHITECT, "codex"))

    def test_help_navigation_is_not_called_guide(self):
        app = (ROOT / "frontend" / "src" / "App.tsx").read_text(encoding="utf-8")
        self.assertNotIn("<span>Guide</span>", app)
        self.assertIn("<span>Help</span>", app)

    def test_prompts_keep_internal_roles_and_name_the_public_ones(self):
        for role, turn in (("luna", "conversation"), ("sol", "conversation"), ("sol", "plan")):
            sys_p, _ = build_workflow_prompts(role=role, turn_type=turn, task_id=None, prompt_payload={"owner_message": "hi"})
            self.assertIn(f'called "{GUIDE}"', sys_p)
            self.assertIn(f'called "{ARCHITECT}"', sys_p)
            self.assertIn("You are Luna" if role == "luna" else "You are Sol", sys_p)


if __name__ == "__main__":
    unittest.main()
