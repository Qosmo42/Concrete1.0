#!/usr/bin/env python3
"""Updates the fine-grained GitHub PAT in BOTH the local secret store and the cloud Vault (the Settings window does the same)."""
import getpass, hashlib, os, pathlib, sys
import secrets_store as sec, sorne_cloud as cloud
here = pathlib.Path(__file__).resolve().parent
key = sec.get(cloud.KEY) or sys.exit("No Anthropic key stored yet — open Sorne and complete the setup window.")
tok = os.environ.get("SORNE_NEW_PAT") or getpass.getpass("New GitHub token (input hidden): ").strip()
login, err = cloud.check_pat(tok)
if err: sys.exit(err + " Nothing changed.")
if not tok.startswith("github_pat_"): print("Note: this is not a fine-grained token (github_pat_…); it may grant broad access.")
print("GitHub accepted the token for:", login)
cloud.update_vault_token(cloud.client(key), here, tok); sec.set(cloud.PAT, tok)
(here / ".vault_sync").write_text(hashlib.sha256(tok.encode()).hexdigest())
print("Secret store and cloud vault updated.")
