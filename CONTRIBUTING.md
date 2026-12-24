# Contributing to DashyNMS vulnerability definitions

Thank you for helping improve firmware vulnerability coverage for DashyNMS.

## Before opening a pull request

1. Open or find an existing issue describing the OS mapping, version pattern or tool change.
2. Never include real customer hostnames, IP addresses, credentials or identifiable network inventory in issues, fixtures or PRs. Use synthetic examples only.
3. Add synthetic `fixtures` (affected/matched and ambiguous/unmatched version strings) for every new or updated OS definition.
4. Run the test suite, deterministic build check and security checks locally:

```sh
python -m pip install -r requirements.txt -r requirements-security.txt
python -m unittest discover -s tests -v
python -m unittest discover -s scripts/tests -v
python scripts/repository_policy.py
python scripts/security_check.py
```

5. Use one issue per PR into `main`, with a PR title matching `type(scope): lower-case user-visible result` and `Closes #NN` in the body.
