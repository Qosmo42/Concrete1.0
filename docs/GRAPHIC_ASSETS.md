# COLLECTIVA graphic assets

| Location under public/images                          | Purpose                                                                                                           |
| ----------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| plai-logo.png                                         | Supplied transparent institutional master. Preserve its proportions and colors.                                   |
| collectiva/branding/plai.webp                         | 512-pixel transparent derivative of the master for the official wordmark and organizer section.                   |
| collectiva/hero/suara.svg                             | Original megaphone illustration. The cover reserves its 620 × 500 aspect ratio and loads it with high priority.   |
| collectiva/competitions/{ctf,hackathon,band,mlbb}.svg | Original flag, laptop, microphone and controller prints. Each uses a 320 × 176 canvas and the discipline's color. |

Deliver approved festival artwork as optimized self-contained SVG, WebP or transparent PNG. Keep SVGs in reviewed source, without scripts, embedded HTML, external fonts or network references. The original prints are illustrations. Editors should use the partner upload form for partner-supplied logos.

## Adding approved photography

Obtain publication permission and a caption for the pictured people and activity. Remove location and camera metadata, export a suitably sized WebP, and place it under `public/images/collectiva/gallery/` with a unique filename. Add an entry to `galleries` in `config/collectiva.php`, keyed by the exact published event slug. Each entry contains the local `src`, descriptive Indonesian `alt`, optional caption (empty string if omitted), and intrinsic pixel `width` and `height`. The section renders only for a nonempty list in the current edition. No photographs are bundled with this phase.
