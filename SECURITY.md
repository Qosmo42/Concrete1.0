# Security Policy

## What this tool does with your models
`powerbi-validation-agent` reads semantic models (PBIP / TMDL) and, if you point it at an open Power BI Desktop instance, runs **read-only** DAX queries on it.

- It **never writes** to the source model or report. The generated project goes to a new folder; a hash of the source definition is checked before and after, and the output folder is refused if it is inside the source project.
- The DAX runner (`scripts/run_dax.ps1`) only accepts **local** servers (`localhost:<port>`) and only queries that start with `EVALUATE` or `DEFINE`.
- Nothing is published or uploaded by the tool, and it sends nothing anywhere **unless you ask for a published model** (next section).

## Published models (`--workspace` / `--model`)
When you point the tool at a model published in a Fabric / Power BI workspace, `scripts/fetch_published.py` makes **authenticated, read-only requests** to the Fabric API with **your** identity.

- **Allowed calls only**: `GET` on the workspace list, a workspace's semantic-model list and long-running-operation status/result URLs, and one `POST` to `.../getDefinition` (it reads the definition; it changes nothing). Any other method or path is refused in code (`assert_read_only`), and tests cover writes, deletes, refresh, bindings, other hosts and look-alike hosts.
- **Hosts**: `api.fabric.microsoft.com`, plus the cluster host the service itself returns for operation polling (`wabi-<region>-redirect.analysis.windows.net`), and only for `GET` on operation paths.
- **Token**: taken from an existing Azure CLI session, held in memory, never written to disk, logged or put in an output file. Tests check this.
- **TLS verification is never disabled.** Behind a TLS-inspecting corporate proxy, pass `--ca-bundle` with a PEM file; do not turn verification off.
- **What it downloads**: the model definition (tables, measures with their DAX, relationships, partitions, parameters). That can include **data-source server names**. Treat the downloaded folder as confidential and keep it out of version control.
- Downloaded paths are validated: a definition part that would be written outside the output folder is refused.

## What you should still watch for
- The generated working copy **keeps the source model's partitions and parameters** (including data-source server names). It contains no credentials, but do not publish it.
- Running the tester against a model with DirectQuery sends read-only queries to your data source with **your** identity.
- `docs/limitations.md` lists what has and has not been verified.

## Supported versions
Only the latest release receives fixes.

## Reporting a vulnerability
Please **do not open a public issue** for a security problem. Use the private channel of this repository: **Security tab → "Report a vulnerability"**.
Include the version (`scripts/pbv/__init__.py`), what you did, and what you expected. This is a personal project maintained on a best-effort basis: there is no guaranteed response time.
