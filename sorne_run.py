#!/usr/bin/env python3
"""sorne: one-shot CLI. Starts a cloud agent session on a GitHub repo, streams the answer, prints session, check, PR and cost."""
import argparse, os, pathlib, re, secrets, subprocess, sys
import anthropic
import secrets_store as sec, sorne_cloud as cloud, prompts

here = pathlib.Path(__file__).resolve().parent
ap = argparse.ArgumentParser(prog="sorne")
ap.add_argument("--repo", required=True, help="owner/repo"); ap.add_argument("--base", default="main")
ap.add_argument("--task", required=True)
ap.add_argument("--slug", default="task")
ap.add_argument("--paths", default="", help="optional comma-separated folders for sparse-checkout")
ap.add_argument("--check", default="", help='pre-PR check command, e.g. "npm test" or "python3 validate_narrative.py Narrative"')
ap.add_argument("--branch", help="continue on an existing branch (follow-up)")
a = ap.parse_args()

key = sec.get(cloud.KEY) or sys.exit("No Anthropic key stored (open Sorne and complete the setup window, or run sorne-init).")
pat = sec.get(cloud.PAT)
if not pat:
    print("WARNING: no GitHub token stored; falling back to the broad `gh` token", file=sys.stderr)
    pat = cloud.gh_token() or sys.exit("No GitHub token available.")
client = cloud.client(key)
agent_id = cloud.agent_id(here, "sonnet") or sys.exit("Cloud is not set up yet — open Sorne and complete the setup window (or run sorne-init).")
vault_id = (here / ".vault_id").read_text().strip(); env_id = (here / ".environment_id").read_text().strip()

branch = a.branch or f"sorne/{re.sub(r'[^a-z0-9-]+','-',a.slug.lower()).strip('-')}-{secrets.token_hex(3)}"
prompt = prompts.first_prompt(a.repo, a.base, branch, a.paths, a.check, a.task, followup=bool(a.branch)) + "\nAt the end also print a line `PR: <url>`."
session = client.beta.sessions.create(
    agent=agent_id, environment_id=env_id, vault_ids=[vault_id], title=a.task[:100],
    budget={"type": "limit", "max_list_cost": {"amount": "500", "currency": "USD"}},
    resources=[{"type": "github_repository", "url": f"https://github.com/{a.repo}", "authorization_token": pat,
                "checkout": {"type": "branch", "name": a.branch or a.base}}],
    initial_events=[{"type": "user.message", "content": [{"type": "text", "text": prompt}]}])
print("session:", session.id, "| branch:", branch, flush=True)
text, cost, parked = [], "0", None
for ev in client.beta.sessions.events.stream(session.id):
    if ev.type == "agent.message":
        t = "".join(getattr(b, "text", "") for b in ev.content); text.append(t); print(t, flush=True)
    elif ev.type == "session.usage":
        cost = ev.usage.list_cost.amount; print(f"COST: ${int(cost)/100:.2f}", flush=True)
    elif ev.type == "session.status_idle":
        sr = getattr(ev, "stop_reason", None)
        if sr is not None and sr.type == "requires_action": parked = "the agent is waiting for confirmation of an action blocked by policy"
        break
    elif ev.type == "session.status_terminated": break
full = "\n".join(text)
pr = re.findall(r"https://github\.com/[^\s)>\]]+/pull/\d+", full); chk = re.findall(r"CHECK:\s*(OK|FAIL|SKIPPED)", full)
print("\n===== SUMMARY =====")
print("session:", session.id); print("check  :", chk[-1] if chk else "no data")
print("PR     :", pr[-1] if pr else "not opened"); print(f"cost   : ${int(cost)/100:.2f}")
if parked: print("NOTE   :", parked)
