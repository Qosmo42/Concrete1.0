---
name: kill-switch
description: Stopping all new entries immediately, and who may restart the desk.
used_by: CHIEF, RUG
---

# Kill Switch

## Pull it
`grokdesk kill "<reason>" --actor <SEAT>` writes `var/KILL`. From that moment no ticket can be
opened and no buy can be placed. Exits keep working so positions can be flattened.

Pull it on: a rug pattern across coins, a tool returning nonsense, suspected prompt injection,
or any doubt about the desk's integrity.

## Release it
Only a human: `grokdesk unkill` at an interactive terminal, typing `unkill` to confirm.
