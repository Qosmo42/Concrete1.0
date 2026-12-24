# Moving a research project

Keep two private copies of the original export. A Claude export may contain links without the underlying artifact, uploaded document or saved state. Download critical files separately while you still have access. See [Anthropic’s export guide](https://support.claude.com/en/articles/9450526-export-your-claude-data).

## Capture

Use a short private path on Windows. The output is unencrypted and can contain secrets. Choose storage with restricted access outside Git, cloud sync and live vaults. Every file in a selected folder is copied, including hidden files. Select only material that belongs in this backup.

```text
brainpack pack "Claude export.zip" "PrivateCopies"
brainpack verify "PrivateCopies/SNAPSHOT_ID"
```

Alternatively put all export parts, downloaded skills, documents, artifacts, memory.md and HANDOFF.md in one dedicated folder and pass its path as the input. ZIP members are indexed without unpacking arbitrary paths. Recognized metadata includes conversations, projects, memories, memory, attachments, files and artifacts JSON with optional numeric suffixes. The parser expects Claude chat_messages. Use the existing import command for ChatGPT exports. The safety limit is 512 MiB per metadata document and 1 GiB of recognized metadata per snapshot. Unknown formats remain in the originals.

## Review and restore

Open index.html locally. Compare source message counts with text counts. Review assets.json for missing originals. Embedded text can be a partial extract. Check members.json for ZIP entries. Projects without an explicit relationship stay unassigned. Research excerpts use English labels and require human review. Review files are redacted on a best effort basis and can still contain confidential material.

Run `brainpack restore PrivateCopies/SNAPSHOT_ID Recovered` to recreate supplied files in a fresh directory with an existing parent. Restore only trusted snapshots. This recovers the supplied ZIP as a ZIP and does not change assistant settings.

The sources.json map associates original relative filenames with SHA256 values. To recover a file, copy originals/DIGEST to a new location with the original name. Keep the printed manifest digest separately. Verification checks the file set and bytes against the local manifest. A person who can replace both data and manifest can change both. Identical runs reuse verified snapshots. Changed inputs produce new independent snapshots. Duplicate bytes are stored once within originals. Distinct revisions of the same chat remain separate.

For ChatGPT, review each review/projects document, remove private content, then add the appropriate document to its project. Review memory.md separately. For a BrainPack vault, copy only approved notes into knowledge or memory. Importing into a vault can expose content to connected assistants.

## Local profiles

Use `brainpack self-pack codex PrivateCopies` or select `claude-code` or `gemini`. Find reusable files under profile. Claude Code includes CLAUDE.md, skills, agents and commands. Codex includes AGENTS.md, skills and prompts. Gemini includes GEMINI.md and commands. These are standard home directory locations only. Hidden entries, session stores and account configuration files are excluded. Review scripts and embedded secrets before reuse. No live profile is changed. Save a separate handoff for project context. For supported MCP imports use the existing import workflow in a separate vault after reviewing its scope.
