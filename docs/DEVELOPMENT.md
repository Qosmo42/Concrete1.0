# Developer guide

## Setup

Use Python 3.12 or newer:

```sh
python -m pip install -r requirements.txt -r requirements-security.txt
```

## Building and verifying the bundle

Build the compiled bundle and index into a local directory:

```sh
python tools/build_bundle.py --version 1.0.0 --out artifacts/bundle
```

To verify determinism, build twice into separate directories and compare SHA-256 digests of `data/vulnerability-definitions.json`, `data/notices.txt` and `feeds/v1/stable.json`.

Run the unit and fixture tests:

```sh
python -m unittest discover -s tests -v
```

Run the LibreNMS + NVD CPE 2.0 verifier report (optional `NVD_API_KEY` improves rate limits):

```sh
python tools/verify_upstream.py --out artifacts/verification
```

## Finding and checking mappings with LibreNMS samples

LibreNMS keeps raw snmpsim recordings in `tests/snmpsim` and the version and hardware it derives from some of them in `tests/data`. The report reads both: for recordings without test data it applies the `sysDescr_regex` rules in `os_discovery`. It does not resolve versions that LibreNMS reads from other OIDs or in PHP. Compare the samples with the definitions and NVD's [CPE dictionary](https://nvd.nist.gov/products/cpe), using a LibreNMS checkout at the revision in `sources/librenms.json`:

```sh
python tools/librenms_samples.py --librenms-dir ../librenms --cpe-dictionary nvdcpe-2.0.tar.gz --out artifacts/samples
```

`samples-report.json` lists the operating systems that have a recorded version but no mapping, and shows what each mapped version selects:

- `matched`: NVD's dictionary lists exactly one such release.
- `range comparison only`: the dictionary does not list the release, but its number can be compared with the version ranges in CVEs. This needs a Core version that supports `productMappings`.
- `release not in NVD`, `ambiguous in NVD`, `not parsed` and `unmapped hardware`: DashyNMS shows the device as unresolved or unsupported.

Map a product even when the result is uncertain, and say why with `caveats` on its mapping:

- `few-recent-cves`: NVD has fewer than two CVEs for the product, or none since 2022. No result may only mean nobody files them.
- `exact-versions-only`: the CVEs name single releases, not ranges, so other affected releases can be missed.
- `patch-level-not-reported`: LibreNMS drops part of the release that NVD distinguishes, so a fixed device can still show a CVE.
- `product-not-certain`: LibreNMS does not report enough to tell which of several products the device is.

Do not map an operating system when nothing it reports identifies the product's release. A kernel version, a hardware revision or a build code that NVD never uses gives a wrong result, not an uncertain one. Improve LibreNMS first instead. General-purpose Linux and Windows also stay unmapped: distributions fix CVEs without changing the kernel version, and LibreNMS does not report the Windows build, so each device would show thousands of CVEs.

Read the recordings for format only. Write fixtures with your own synthetic values.

## Definition formats

A file in `definitions/` uses one of two formats. An operating system can appear in only one of them.

- `products` with `versionPatterns` and optional `hardwareOverrides`: operating system and firmware CPEs. These compile into `entries`, which every Core version reads.
- `productMappings`: an ordered list for application CPEs, or for one LibreNMS OS that covers several products. The first mapping whose `hardwarePrefixes` (if any) and version pattern both match selects the product. Each fixture names its `expectedProduct`. Use `versionFormat` when NVD writes the release differently, for example `"{major}.{minor}"` with a pattern that captures `(?<major>...)` and `(?<minor>...)` to turn `V7R4M0` into `7.4`. Mappings that need `caveats` also use this format, because older Core versions cannot show them. These compile into a separate `productMappings` section, which older Core versions ignore, so those devices stay unsupported there.

`product-names.yaml` lists the other names NVD uses for a mapped product, such as `pfsense:pfsense` for `netgate:pfsense`. It compiles into `productNames`, which older Core versions also ignore. Only list a name that shares the product's release numbers and still has CVEs in NVD. Add a `note` when it is more than a second name for the same product.

## Commits, pull requests and issues

Titles use `type(scope): lower-case user-visible result` (under 72 characters, no trailing full stop, no issue numbers).

Supported scopes: `definitions`, `schema`, `tools`, `feed`, `ci`, `docs`, `deps`.

## Release notes

User-visible changes add a bullet to `docs/releases/next.md` in the same PR.

## Security checks

```sh
python -m unittest discover -s scripts/tests -v
python scripts/repository_policy.py
python scripts/security_check.py
```
