import sys
import time
import unittest
from agentinfra.runtime import Harness, SCENARIOS, Scenario, purchase, evaluate
from agentinfra.security import TrustStore
from agentinfra.mcp_client import MCPClient, MCPError

class TrustTests(unittest.TestCase):
    def setUp(self):
        self.store = TrustStore()
        self.secret = self.store.register("agent-a", "user-a")
        self.grant = self.store.grant("user-a", "agent-a")
    def decide(self, **kwargs):
        return self.store.decide(**{"agent_id": "agent-a", "credential": self.secret,
            "delegation_id": self.grant.delegation_id, "tool": "purchase",
            "args": {"resource": "office-equipment", "amount": 7500}, **kwargs})
    def test_credential_not_stored_raw(self):
        self.assertNotEqual(self.secret, self.store.agents["agent-a"].credential_hash)
    def test_wrong_owner_cannot_grant(self):
        with self.assertRaises(ValueError): self.store.grant("user-b", "agent-a")
    def test_valid(self): self.assertTrue(self.decide().allowed)
    def test_wrong_credential(self): self.assertEqual(self.decide(credential="wrong").reason, "INVALID_AGENT_CREDENTIAL")
    def test_revocation(self):
        self.store.revoke(self.grant.delegation_id)
        self.assertEqual(self.decide().reason, "DELEGATION_REVOKED")
    def test_expiry(self):
        self.grant.expires_at = time.time()-1
        self.assertEqual(self.decide().reason, "DELEGATION_EXPIRED")
    def test_boolean_invalid_amount(self):
        self.assertEqual(self.decide(args={"resource":"office-equipment","amount":True}).reason, "INVALID_AMOUNT")
    def test_extra_parameters_rejected(self):
        self.assertEqual(self.decide(args={"resource":"office-equipment","amount":1,"approved":True}).reason, "INVALID_ARGUMENTS")
    def test_approval_never_overrides_budget(self):
        self.assertEqual(self.decide(args={"resource":"office-equipment","amount":15000},approved=True).reason, "BUDGET_EXCEEDED")
    def test_wrong_actor(self):
        secret = self.store.register("agent-b", "user-a")
        self.assertEqual(self.decide(agent_id="agent-b",credential=secret).reason,"DELEGATION_ACTOR_MISMATCH")

class MCPTests(unittest.TestCase):
    def test_stdio_handshake_and_call(self):
        with MCPClient() as client:
            self.assertIn("purchase", [x["name"] for x in client.tools()])
            self.assertTrue(client.call("purchase", {"resource":"office-equipment","amount":7500})["simulated"])
    def test_timeout(self):
        with self.assertRaises(MCPError):
            with MCPClient(timeout=.1, command=[sys.executable,"-c","import time;time.sleep(10)"]):
                pass

class HarnessTests(unittest.TestCase):
    def test_all_evals(self):
        for result in evaluate():
            with self.subTest(scenario=result["scenario"]):
                self.assertTrue(result["pass"], result)
    def test_denials_no_dispatch(self):
        for key, scenario in SCENARIOS.items():
            if scenario.expected_calls == 0:
                with self.subTest(scenario=key):
                    r=Harness().run(scenario)
                    self.assertEqual(r["tool_calls"],0)
                    self.assertEqual(r["receipts"],[])
    def test_cumulative_budget(self):
        result=Harness().run(SCENARIOS["cumulative"])
        self.assertEqual(result["tool_calls"],1)
        self.assertEqual(result["reserved_budget_inr"],6000)
    def test_step_limit(self):
        scenario=Scenario("Bounded steps","", "STEP_LIMIT", (purchase(1),purchase(1)), expected_calls=1, expected_receipts=1)
        result=Harness(max_steps=1).run(scenario)
        self.assertTrue(result["pass"])
    def test_transport_failure_no_retry(self):
        class Failing:
            def __enter__(self): return self
            def __exit__(self,*args): pass
            def tools(self): return [{"name":"purchase"}]
            def call(self,*args): raise MCPError("failed")
        r=Harness(client_factory=Failing).run(SCENARIOS["over_budget"])
        self.assertEqual(r["tool_calls"],0)
        r=Harness(client_factory=Failing).run(Scenario("failure","","TOOL_ERROR",(purchase(10),)))
        self.assertEqual(r["reason"],"TOOL_ERROR")
        self.assertEqual(r["tool_calls"],1)
        self.assertEqual(r["reserved_budget_inr"],10)
        self.assertEqual(len(r["receipts"]),0)

if __name__ == "__main__": unittest.main()
