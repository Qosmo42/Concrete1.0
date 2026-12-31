# build-live2d

[Agent instructions](SKILL.md) · [Production guides](references/) · [MIT](LICENSE)

An agent skill for building and reviewing Live2D characters from front, side and back views. It covers layered artwork, Cubism rigging, gesture animation and VTube Studio setup.

![Lynn winks with a peace sign, cheers with both fists and raises a finger](docs/images/lynn-gestures.gif)

[Peace sign](docs/images/peace.gif) · [Cheer](docs/images/cheer.gif) · [Point up](docs/images/idea.gif) · [Still poses](docs/images/lynn-poses.png)

## Install

Choose one method. Both install the agent skill in your project. The character model and Live2D applications are separate.

### With the Skills CLI

Run this in your project directory with Node.js and npx available. Select your agent when prompted.

```sh
npx skills add stvlynn/build-live2d --skill build-live2d
```

Run `npx skills list` to confirm that `build-live2d` appears. To install for a specific agent, append `-a codex` or `-a claude-code`. For a user-wide installation, add `-g` and verify with `npx skills list -g`. See the [Skills CLI documentation](https://github.com/vercel-labs/skills) for other agents.

### With a prompt

Paste this into an agent that can access your project and run commands.

```text
Install the build-live2d skill from https://github.com/stvlynn/build-live2d
for this agent in the current project only. Inspect SKILL.md first.
Use the Skills CLI if available, or follow this agent's documented local
skill installation procedure. Preserve any existing customizations.
Verify that the agent can discover build-live2d and that references/
and scripts/audit.py are present. Report the install path and any
remaining activation steps. Do not install other software.
```

## Try it

Attach a character turnaround you have permission to use and give the agent a specific review target.

> Use build-live2d to prepare matching reference poses before rigging. Replay the exported wave motion and show the most pronounced shoulder movement alongside the reference. Report generated images, rendered frames and visually inspected frames separately.

Follow the guides for [art preparation](references/art.md), [rigging](references/rig.md), [cloth appearance](references/cloth.md) and [runtime review](references/release.md).

## Offline checks

Run the checks from the installed skill directory with Python 3. To try them independently, clone the repository and run the included example.

```sh
git clone https://github.com/stvlynn/build-live2d.git
cd build-live2d
python3 scripts/audit.py widths examples/widths.csv seam cap
```

In the sample data, frame 3 has the largest deviation from rest. Shoulder seam spacing increases by 3% and sleeve cap spacing by 1.25%.

For your own model, replace the paths below.

```sh
python3 scripts/audit.py model Avatar/Avatar.model3.json --vts Avatar/Avatar.vtube.json
python3 scripts/audit.py widths examples/widths.csv seam cap --limit 4
python3 scripts/audit.py frames before reference after --count 78 --out compare.html
```

- **model** checks referenced assets and reports missing or duplicate keyboard assignments. Omit the optional VTS argument for a standalone model.
- **widths** reads measured values from CSV. Number frames consecutively from 1 within each gesture. Use a resting first frame or supply two reference widths with `--base 200 240`. Deviations above the percentage limit produce a nonzero exit code.
- **frames** expects three matching directories with equally sized PNGs named 001.png through 078.png in this example. Use a fresh output path. Open the HTML and step with the arrow keys. Keep the image folders at their relative paths.

The scripts do not extract landmarks or render models. Image generation, native authoring and runtime playback require separate tools. Check the exported animation visually and test the target client before reporting success.

## License

[MIT](LICENSE) covers original scripts and documentation. The Lynn character design and preview images are shown for reference and are excluded from the MIT license. No model source files, SDKs or third-party applications are bundled. Referenced research and third-party software retain their own terms. This project is independently maintained.
