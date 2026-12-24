#!/usr/bin/env python3
"""CLI version of the setup window: stores your keys and creates/updates the cloud environment, vault and agents."""
import getpass, pathlib, sys
import secrets_store as sec, sorne_cloud as cloud
here = pathlib.Path(__file__).resolve().parent
key = sec.get(cloud.KEY)
if not key:
    key = getpass.getpass("Anthropic API key (input hidden): ").strip()
    err = cloud.check_key(key)
    if err: sys.exit(err)
    sec.set(cloud.KEY, key)
pat = sec.get(cloud.PAT) or cloud.gh_token()
if not pat and not (here / ".vault_id").exists(): sys.exit("No GitHub token: run `gh auth login` or sorne-set-github-token first.")
cloud.cloud_init(here, key, pat)
