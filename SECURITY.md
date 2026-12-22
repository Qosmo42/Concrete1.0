# Security

This is an alpha release. Use trusted XML documents only. The parser limits source length and rejects XML entity declarations. It is not a sanitizer or a sandbox. Keep uploaded files separate from HTML. The demo does not upload files. Do not post sensitive reports publicly. Contact the maintainer privately at contact@voxsplit.com.

Studio caps editor file uploads at 8,000,000 bytes. Its MXL reader streams XML entries only, with a 256-entry cap, 65,536 bytes for the container, 8,000,000 bytes per XML and 12,000,000 bytes total decoded XML. The direct Core API separately checks the source character count. External watermark images require a user action for the current document. Restrict image origins using host CSP as well. Browser-side checks do not sandbox third-party importers, limit all possible layout costs or enforce a CPU timeout. Accept trusted files only. Untrusted service-side workflows need separate process isolation and resource limits.
