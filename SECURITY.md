# Security policy

Security fixes target the current release line (1.x). Report vulnerabilities privately through [GitHub's security reporting form](https://github.com/saddamalsalfi/UDMSR/security/advisories/new) where available. If private reporting is unavailable, contact [the maintainer](https://github.com/saddamalsalfi) to arrange a private channel without disclosing the vulnerability publicly.

Include the affected commit, Python and SQLite versions, minimal reproducible steps with synthetic inputs, and observed impact. Never send real credentials or customer data. Ordinary metadata corrections belong in the public data issue form.

Use trusted snapshots. Review SQL dumps before importing them, use a new empty database, and keep optional live collectors separate from untrusted inputs. Mapping conditions are descriptive text, not SQL to execute. An artifact checksum detects changed bytes relative to a trusted manifest; it is not a signature.
