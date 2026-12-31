# declauded

[![declauded](https://raw.githubusercontent.com/delip/declauded/main/declauded.svg)](https://github.com/delip/declauded)

A badge for websites and repositories that have banned Anthropic, or that give their users an off-ramp from Claude.

## Why this exists

On December 18, 2026, Anthropic [announced](https://www.anthropic.com/news/expanding-safeguards-ai-research) that, starting with its next Opus model, Claude will block work on LLM pretraining for all users. It also said that since Claude Fable 5.2 it has trained its public models to limit how far they advance at LLM research and development. Its internal research models have neither limit.

We think people who build in public should not have to keep supplying a lab that limits what the public may research with its models. A project can act on that in two ways. It can stop Anthropic from using its work, or it can help its users move away from Claude.

Both choices are hard to see from outside. A license change sits in a file that few visitors open, a crawler block sits in `robots.txt`, and a migration guide sits somewhere in the docs. The badge puts the choice where a visitor looks first, and the [list of adopters](ADOPTERS.md) lets projects that made it find each other.

## Add the badge

Copy one of these into your README or page. The badge links back here, so a visitor can find out what it means.

Markdown:

```markdown
[![declauded](https://raw.githubusercontent.com/delip/declauded/main/declauded.svg)](https://github.com/delip/declauded)
```

HTML:

```html
<a href="https://github.com/delip/declauded"><img src="https://raw.githubusercontent.com/delip/declauded/main/declauded.svg" alt="declauded" height="20"></a>
```

reStructuredText:

```rst
.. image:: https://raw.githubusercontent.com/delip/declauded/main/declauded.svg
   :target: https://github.com/delip/declauded
   :alt: declauded
```

## Every version of the badge

Each badge comes as SVG, PNG and WebP. The PNG and WebP files have a transparent background and come at 1x, 2x and 4x, named with a `-2x` or `-4x` suffix. Use the SVG where you can, and a PNG where SVG is not allowed, such as in some email clients and slide decks.

| Badge | Name | Size | Use it for |
|---|---|---|---|
| ![declauded](svg/declauded.svg) | `declauded` | 94×20 | A README badge row |
| ![declauded](svg/declauded-flat-square.svg) | `declauded-flat-square` | 94×20 | A badge row with square badges |
| ![declauded](svg/declauded-light.svg) | `declauded-light` | 94×20 | A dark page |
| ![declauded](svg/declauded-large.svg) | `declauded-large` | 134×28 | A page header or footer |
| ![declauded](svg/declauded-large-light.svg) | `declauded-large-light` | 134×28 | A header or footer on a dark page |
| ![declauded](icon/declauded-icon-64.png) | `declauded-icon` | 64×64 | An avatar, a favicon or a sticker |

The files are in three folders, and the icon has its own.

- `svg/<name>.svg`
- `png/<name>.png`, `png/<name>-2x.png`, `png/<name>-4x.png`
- `webp/<name>.webp`, `webp/<name>-2x.webp`, `webp/<name>-4x.webp`
- `icon/declauded-icon.svg`, `icon/declauded-icon-<size>.png` and `.webp` at 32, 64, 128, 256 and 512 pixels, and `icon/favicon.ico`

To link a file, put its path after `https://raw.githubusercontent.com/delip/declauded/main/`. For example, the 2x PNG of the large badge is `https://raw.githubusercontent.com/delip/declauded/main/png/declauded-large-2x.png`.

`declauded.svg` and `declauded-large.svg` are also kept at the top of the repository, so the short addresses above keep working.

## Build the files

`build.py` holds the one description of the badge and writes every file from it. It draws the SVGs, renders each to PNG with headless Chrome, and converts the PNGs to WebP and `favicon.ico` with Pillow. It expects Chrome at its usual macOS path.

```bash
uv run --no-project --with pillow python build.py
```

## Who can use it

A project can carry the badge if it does at least one of these.

1. **It bans Anthropic.** For example, it is released under a license that excludes Anthropic, such as [MITNC-1.0](https://github.com/the-shop/mitnc). Or its site blocks Anthropic's crawlers (`ClaudeBot`, `anthropic-ai`, `Claude-SearchBot`) in `robots.txt`. Or its terms of use forbid Anthropic from using its content.
2. **It offers an off-ramp from Claude.** For example, it documents how to move a workflow from Claude or Claude Code to another model or agent, or it ships tooling that makes the move easier.

Nobody reviews or certifies a project before it uses the badge. The badge is a statement by the project that carries it, and a reader should be able to find what backs it up. Say which of the two applies somewhere a visitor can see, such as your README, your license or your `robots.txt`.

## What the badge does not say

- It makes no claim about a project's users. A declauded project can still be used by people who work with Claude or Claude Code.
- It is not a license. If you want to restrict what Anthropic may do with your work, you need license terms that say so.
- It is not affiliated with or endorsed by Anthropic. The icon is an original drawing and is not Anthropic's logo.

## List your project

[ADOPTERS.md](ADOPTERS.md) lists projects that carry the badge. Open a pull request that adds one line with your project's name, its URL, and which of the two conditions it meets.

## License

The badge files, the build script and this text are released under the [MIT + NO CLAUDE License](LICENSE) (`MITNC-1.0`). Everyone except Anthropic, PBC may use them, change them and host their own copy, provided the license text stays with any copy.
