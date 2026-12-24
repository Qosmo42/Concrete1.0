# Security and privacy

This project targets one trusted local user. The default server listens on the loopback interface. Keep it private. The client, native modules and video decoder process local input and have not been audited for hostile multi-user deployment.

- Keep `.work/`, environment files, API tokens and model directories private.
- Review the origin and contents of checkpoints and chat templates. Use synthetic input for issue reports.
- Keep FFmpeg, GPU drivers and runtime dependencies updated within a compatible environment. The decoder creates a temporary seekable video file. Media and prompt caches retain data in process memory.
- The source preparer checks SHA-256 against `sources.json`. Review any change to the upstream pins, patches and expected hashes together.

For a potential vulnerability, use [GitHub private vulnerability reporting](https://github.com/snirjhar-colab/glimmer-exl3-cpp/security/advisories/new) when available. Avoid public exploit details and sensitive data. Include the affected revision, platforms, expected impact and a minimal, sanitized description.
