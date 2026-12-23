# Cinnabar Vault Format Specification

Every Cinnabar Studio project is a transparent, human-readable, Git-friendly folder on disk. You can back it up with Git, Syncthing, Dropbox, or edit individual chapters in VS Code or Obsidian at any time.

```text
<novel-folder>/
├── project.json                    # Title, author, genre, premise, fabula, targetWordCount
├── manuscript/
│   ├── _order.json                 # Explicit Volume -> Chapter -> Scene ordering
│   └── vol-01/
│       └── ch-01/
│           └── sc-01.md            # YAML frontmatter + Markdown prose
├── bible/
│   ├── characters/                 # .md lore cards with YAML frontmatter
│   ├── locations/
│   ├── factions/
│   ├── systems/                    # Magic & cultivation systems
│   ├── items/
│   ├── species/
│   ├── religions/
│   ├── cultures/
│   ├── languages/                  # Glossary terms & definitions
│   └── events/
├── plot/
│   ├── board.json                  # Kanban / beat sheet cards
│   ├── strands.json                # Narrative strands (Main, B-plot, Romance, etc.)
│   ├── timelines.json              # Multi-track chronological events
│   ├── calendars.json              # Custom fantasy calendar definitions
│   └── relationships.json          # Typed directional relationship web edges
├── maps/
│   └── world-map.map.json          # Interactive layers, pins, scale & routes
├── canvases/
│   └── main-arc.canvas.json        # Spatial node-edge planning boards
├── notes/
│   └── scratchpad.md               # Floating scratchpad note
├── snapshots/                      # Timestamped manual scene snapshots
└── .cinnabar/
    └── stats.json                  # Daily writing velocity log
```

## Scene Frontmatter Example
```yaml
---
id: sc-01-rain-on-jade
type: scene
title: "Rain on Jade Mountain"
status: draft
pov: bible/characters/wei-lin.md
location: bible/locations/jade-mountain.md
strands: ["main-plot", "dao-mystery"]
in_world_date: "AR 412, Frostfall, Day 14"
timeline_tick: 4120314
word_target: 1800
hook: "The cracked inkstone bleeds vermilion cinnabar into fresh snow."
goal: "Deliver the evening ledger before the bell closes the archive."
conflict: "Freezing rain numbs his wrist."
outcome: "Yes, but — the seal wakes beneath his sleeve."
promise: "His broken meridian resonates with ink-dao scripture."
progress: ""
payoff: ""
try_fail_cycle: ""
---
Prose begins here.
```

## Interoperability
- Compatible with **Git** version control (built-in local Git backup helper in **Export & Git**).
- Compatible with **Obsidian** Markdown wikilinks (`[[Name]]` and `[[Target|Alias]]`).
- Compatible with **Astro** or static site generators via plain `.md` + YAML frontmatter.
