---
layout: default
title: Troubleshooting and recovery
nav_order: 5
---

# Troubleshooting and recovery

## Permissions and recovery

- Give passwords, purchase approvals and Wi-Fi credentials directly to macOS. Skills confer no administrator or UI automation privileges. Managed Macs may restrict settings.
- Keep a local recovery path before changing remote networking, display modes or input methods. Keep your original values somewhere private. A later agent session may lack the original conversation.
- Installing an older app, recovering deleted files and reversing synced changes may require backups. Moving files to Trash may reclaim no space until permanent deletion. Removing a local iCloud download affects offline access.
- Ask for a report that separates verified results, skipped items and remaining manual steps. If a change fails halfway, restore the affected settings using the recorded values. Check for intervening edits first.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Skill missing | Verify folder depth, filename case, installation scope and client support. Restart the session and try the exact skill name. |
| Instructions appear but nothing changes | Confirm the agent runs on the target Mac and can interact with the current desktop. A cloud shell may belong to a different machine. |
| Control missing or greyed out | Check macOS version, connected hardware, management policy and the relevant app's own controls. |
| Setting appears to revert | Check for a Focus schedule, shared device preference, managed profile or another app controlling the value. |
| Only part of a task worked | Ask for the observed state per item before retrying. Avoid reapplying a whole preset blindly. |

## Development status

The main package, its twelve guides and the optional DisplayLink package passed local packaging and isolated project installation checks. A Chrome display move and its reversal were verified through the Window menu. Broader live testing of client routing, GUI changes, elevated actions and rollback remains open. See [research and test coverage](https://github.com/JohannesBertens/macos-skills/blob/main/RESEARCH.md), [contributor instructions](https://github.com/JohannesBertens/macos-skills/blob/main/AGENTS.md) and [test scenarios](https://github.com/JohannesBertens/macos-skills/blob/main/tests/AGENTS.md).
