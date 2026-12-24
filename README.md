<p align="center"><img src="https://dashynms.net/assets/img/favicon.svg" alt="" width="96" height="96"></p>
<h1 align="center">DashyNMS vulnerability definitions</h1>
<p align="center"><strong>Declarative firmware CPE mappings and version-parsing rules.</strong><br>A shared feed that updates independently of the apps.</p>
<p align="center"><a href="https://dashynms.net/">Website</a> · <a href="https://github.com/DashyNMS/vulnerability-definitions/releases">Releases</a> · <a href="https://github.com/DashyNMS/vulnerability-definitions/issues">Issues</a></p>

---

DashyNMS vulnerability definitions maps LibreNMS device operating systems, hardware models, and real-world version strings to NIST National Vulnerability Database (NVD) CPE 2.3 identities. [Core](https://github.com/DashyNMS/core) ships a bundled baseline snapshot and refreshes against this feed for Desktop, Mobile and MCP.

## How it works

- **Declarative and zero-code:** the compiled `vulnerability-definitions.json` bundle contains only structured CPE targets, timeout-bounded regular expressions with `(?<version>...)` capture groups, hardware overrides, and the other names NVD uses for a product.
- **Verified products, stated caveats:** OS mappings are cross-checked against LibreNMS `os_detection` YAML definitions and NVD. A mapping whose result can be uncertain says why, for example because LibreNMS does not report the patch level.
- **Privacy preserving:** downloading this feed is a static public fetch that sends zero device data. NVD CVE lookups remain strictly behind per-connection opt-in consent in DashyNMS apps.
- **Custom overrides:** operators can point DashyNMS at a compatible custom repository or layer a local custom JSON override file on top of the official feed.

## Build and development

Use Python 3.12 and Git.

```text
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
python tools/build_bundle.py --version 1.0.0 --out artifacts/bundle
```

See [the developer guide](docs/DEVELOPMENT.md), [schemas](schemas/) and [CONTRIBUTING.md](CONTRIBUTING.md) for the schema, verifier workflow and release process.

## Help and feedback

- Bugs or missing OS mappings: [open an issue](https://github.com/DashyNMS/vulnerability-definitions/issues) with synthetic examples.
- Security problems: report privately using [SECURITY.md](SECURITY.md).

---

<sub>DashyNMS is not affiliated with LibreNMS, NIST/NVD or the vendors represented in the feed.<br>
Original generator code, schemas, tests and documentation use the MIT licence: see [LICENSE](LICENSE). Source notices appear in [NOTICES.md](NOTICES.md).</sub>

## Contributing and accessibility

See [CONTRIBUTING.md](CONTRIBUTING.md) for reports, proposed changes and validation,
[ACCESSIBILITY.md](ACCESSIBILITY.md) for barriers and supported environments, and
[the code of conduct](CODE_OF_CONDUCT.md) for community participation.
Report vulnerabilities privately under [SECURITY.md](SECURITY.md).
