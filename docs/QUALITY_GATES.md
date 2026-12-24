# Quality requirements

Before release, perform local Composer and npm audits, isolated PostgreSQL Pest tests, static and frontend checks, Compose validation, a production image rehearsal and a manual image security scan. Document failures and unresolved vulnerabilities. Campus must separately verify target identity, capacity, existing data, consistent backup and isolated restore, migrations, rollback compatibility, and service health. See [manual deployment](DEPLOYMENT.md).
