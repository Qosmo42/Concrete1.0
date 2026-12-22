# Rules for every model

One model, one folder: `models/<id>/`. The id has only `a-z`, `0-9` and `_`, and does not change once it is published.

| File | What it must be |
|---|---|
| `model.glb` | One self-contained file. Metres, standing on the floor at 0, front towards +Z (glTF). No other files needed. Node names without spaces or `[].:/` |
| `hero.jpg` | The standard picture, 2048 x 2048. Always the same studio, light, angle and background, from `hero.py` in shab-modeling. This is how you recognise the model |
| `looks.jpg` | The model in three looks (street at night, shop at night, room in the morning): whole, close, and grey at phone size |
| `form.jpg` | Front, side, back, scale beside a person or a 10 cm cube, half way and at the end of its motion, outline |
| `motion.mp4` | Its own motion, whole and close. A model that does not move turns round once |
| `model.json` | The card that search reads. Below |
| `recipe.py` | The shab-modeling recipe that builds it. This is its only home; the few examples of the toolkit itself are copied from there |
| `brief.md` | Optional: what it is for, what moves, what is touched |

No other files. No file over 10 MB. Only models we made ourselves, or whose rights are clear.

## model.json

Written by a person:

- `title`, and `description` of 40 to 400 characters: what it is, what moves, what can be held.
- `category`: `architecture`, `character`, `container`, `furniture`, `room` or `street`.
- `tags`: five or more, lower case, the words somebody would search for, in English.
- `status`: `approved` (its look was accepted for use) or `demo` (made to test the toolkit).

Filled in by the tool, never by hand: `size_m`, `triangles`, `seconds`, `moving`, `grips`, `materials`, `repaintable`, `bytes`, `sha256`, `recipe`, `license`, `author`.

`repaintable` are the materials named after a surface: give them another colour and the model fits another look.

## Adding one

```sh
# write models/<id>/recipe.py and brief.md; keep both repositories side by side
cd shab-modeling && ./make.sh <id>                                       # build, check, looks, form, motion
cd ../shab-models
python3 tools/library.py add <id> ../shab-modeling/out/make/<id>/<time>
# write title, description, category, tags and status in models/<id>/model.json
python3 tools/library.py index
python3 tools/library.py check
```

The same check runs on GitHub for every push and pull request.
