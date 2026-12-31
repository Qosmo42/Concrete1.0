# Contributing to UDMSR

Start with the [developer guide](docs/DEVELOPMENT.md) and [evidence policy](docs/PROVENANCE.md). A small correction tied to an exact version and reproducible example is more useful than an unsupported claim covering an entire engine family.

1. Search existing issues. For a data change, record the engine, version scope, current feature or rule ID, expected value, primary reference, collection date and applicable terms.
2. Fork the repository, create a branch and keep each change focused. Separate metadata corrections from unrelated formatting.
3. Update source inputs or generation logic, not just derived database files. Add a regression case including the condition that would fail without the change.
4. Run the offline tests, rebuild and check the exports, documentation and digests. State whether the evidence is documented, modeled or observed.
5. Open a pull request with the coverage change and reviewer instructions. Do not include a login, host inventory, private schema, raw server dump or data belonging to a third party.

Contribute only material you may share. Original code and documentation contributions are submitted under the [MIT license](LICENSE). Preserve attribution and upstream notices for data. Please follow the [code of conduct](CODE_OF_CONDUCT.md).
