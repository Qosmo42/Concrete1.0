// Showcase starter vault for Cinnabar Studio — "Sunken Ink"
// 100% original Xianxia / epic fantasy seed with interconnected lore, maps, timeline, canvas & plot board.

export function createStarterMapSvgDataUri(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 720">
    <defs>
      <radialGradient id="bg" cx="50%" cy="45%" r="65%">
        <stop offset="0%" stop-color="#2a221d"/>
        <stop offset="100%" stop-color="#14110f"/>
      </radialGradient>
      <pattern id="grid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#3a2f28" stroke-width="0.6" opacity="0.5"/>
      </pattern>
    </defs>
    <rect width="1200" height="720" fill="url(#bg)"/>
    <rect width="1200" height="720" fill="url(#grid)"/>
    <path d="M 110 470 Q 170 210 380 180 T 760 150 Q 980 170 1070 340 Q 1030 560 800 590 T 360 610 Q 160 590 110 470 Z" fill="#322821" stroke="#6f533c" stroke-width="3"/>
    <path d="M 140 465 Q 200 240 390 210 T 750 185 Q 945 205 1030 345 Q 990 535 785 560 T 380 580 Q 185 560 140 465 Z" fill="none" stroke="#c49a3a" stroke-width="1" stroke-dasharray="6 6" opacity="0.45"/>
    <!-- Jade Mountain Range -->
    <polygon points="340,260 390,175 440,260" fill="#46372c" stroke="#8a6d52" stroke-width="1.5"/>
    <polygon points="395,275 455,160 515,275" fill="#524034" stroke="#9e7f62" stroke-width="1.5"/>
    <polygon points="465,280 510,200 555,280" fill="#46372c" stroke="#8a6d52" stroke-width="1.5"/>
    <!-- Sunken Ink River -->
    <path d="M 455 275 Q 520 350 470 430 T 620 530 Q 740 545 870 480" fill="none" stroke="#4d7a69" stroke-width="12" stroke-linecap="round" opacity="0.65"/>
    <path d="M 455 275 Q 520 350 470 430 T 620 530 Q 740 545 870 480" fill="none" stroke="#7fb39c" stroke-width="2" stroke-dasharray="10 8" opacity="0.55"/>
    <!-- Eastern Cliffs -->
    <polygon points="810,330 855,260 905,330" fill="#43322a" stroke="#dc4c2e" stroke-width="1.2" opacity="0.8"/>
    <polygon points="870,350 915,285 955,350" fill="#43322a" stroke="#8a6d52" stroke-width="1.2"/>
    <!-- Compass -->
    <g transform="translate(1080, 110)" opacity="0.7">
      <circle r="38" fill="none" stroke="#c49a3a" stroke-width="1.5"/>
      <polygon points="0,-32 6,0 0,32 -6,0" fill="#dc4c2e"/>
      <polygon points="-32,0 0,-6 32,0 0,6" fill="#c49a3a"/>
      <text y="-44" text-anchor="middle" fill="#e8e8ea" font-family="serif" font-size="13">N</text>
    </g>
    <text x="600" y="655" text-anchor="middle" fill="#c49a3a" font-family="serif" font-size="22" letter-spacing="6" opacity="0.75">AZURE INK MARCHES</text>
  </svg>`
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`
}

export function buildSunkenInkVault(): Record<string, string> {
  const now = new Date().toISOString()

  const files: Record<string, string> = {}

  files['project.json'] = JSON.stringify(
    {
      title: 'Sunken Ink',
      subtitle: 'Chronicles of the Cinnabar Seal',
      author: 'Cinnabar Author',
      genre: 'Xianxia / Epic Fantasy',
      premise:
        'An outer-sect archivist with shattered meridians discovers that ink drawn in truth can rewrite heavenly tribulations.',
      fabula:
        'After his clan chronicle is erased by the Crimson Court, Wei Lin survives as an ink-grinder on Jade Mountain. When an ancient inkstone bleeds cinnabar during the winter solstice, he uncovers the forbidden Ink-Dao lineage and must protect the sealed scroll before three great sects converge at the Ashen Ford.',
      setting: 'The Azure Ink Marches — a misty borderland of terraced spirit peaks, floating archive pavilions, and blood-ink treaties.',
      themes: ['Memory vs. Revisionist History', 'Price of Forbidden Truth', 'Discipline Outlasts Talent'],
      targetWordCount: 80000,
      targetWordsPerChapter: 2500,
      calendarId: 'azure-reckoning',
      status: 'drafting',
      createdAt: now,
      updatedAt: now,
    },
    null,
    2,
  )

  files['plot/strands.json'] = JSON.stringify(
    [
      {
        id: 'main-plot',
        name: 'The Sealed Scroll',
        color: '#dc4c2e',
        description: 'Wei Lin must deliver the cracked chronicle before the winter solstice seals the mountain gate.',
      },
      {
        id: 'dao-mystery',
        name: 'Cinnabar Lineage',
        color: '#c49a3a',
        description: 'Uncovering why the broken inkstone recognizes Wei Lin’s erased clan bloodline.',
      },
      {
        id: 'rivalry',
        name: 'Senior Brother’s Debt',
        color: '#3b8c6e',
        description: 'The brittle truce between Wei Lin and Su Yan after the stone-bridge ambush.',
      },
    ],
    null,
    2,
  )

  files['manuscript/_order.json'] = JSON.stringify(
    {
      volumes: [
        {
          id: 'vol-01-sunken-ink',
          title: 'Volume I — Sunken Ink',
          synopsis: 'Wei Lin awakens the Cinnabar Seal on Jade Mountain and survives the first purge.',
          chapters: [
            {
              id: 'ch-01-broken-brush',
              title: 'Chapter 1: The Broken Brush',
              hook: 'An inkstone bleeds vermilion into the snow.',
              scenes: [
                'manuscript/vol-01-sunken-ink/ch-01-broken-brush/sc-01-rain-on-jade.md',
                'manuscript/vol-01-sunken-ink/ch-01-broken-brush/sc-02-stone-bridge.md',
              ],
            },
            {
              id: 'ch-02-ledger-of-ashes',
              title: 'Chapter 2: Ledger of Ashes',
              hook: 'The archive contains a page written in Wei Lin’s future hand.',
              scenes: [
                'manuscript/vol-01-sunken-ink/ch-02-ledger-of-ashes/sc-03-outer-pavilion.md',
                'manuscript/vol-01-sunken-ink/ch-02-ledger-of-ashes/sc-04-sealed-scroll.md',
              ],
            },
          ],
        },
        {
          id: 'vol-02-ashen-ford',
          title: 'Volume II — The Ashen Ford',
          synopsis: 'Beyond the mountain gate, the Crimson Court’s edict sparks a quiet war.',
          chapters: [
            {
              id: 'ch-03-vermilion-edict',
              title: 'Chapter 3: Vermilion Edict',
              hook: 'Every sect elder recognizes the seal, yet none dare speak its name.',
              scenes: [
                'manuscript/vol-02-ashen-ford/ch-03-vermilion-edict/sc-05-ferry-at-dusk.md',
                'manuscript/vol-02-ashen-ford/ch-03-vermilion-edict/sc-06-lantern-pact.md',
              ],
            },
            {
              id: 'ch-04-tribulation-ink',
              title: 'Chapter 4: Tribulation Ink',
              hook: 'To rewrite a single line of fate, he must pay in bone marrow.',
              scenes: [
                'manuscript/vol-02-ashen-ford/ch-04-tribulation-ink/sc-07-mirror-hall.md',
                'manuscript/vol-02-ashen-ford/ch-04-tribulation-ink/sc-08-first-stroke.md',
              ],
            },
          ],
        },
      ],
    },
    null,
    2,
  )

  // Scenes
  const scenes: Array<{ path: string; fm: string; body: string }> = [
    {
      path: 'manuscript/vol-01-sunken-ink/ch-01-broken-brush/sc-01-rain-on-jade.md',
      fm: `---
id: sc-01-rain-on-jade
type: scene
title: "Rain on Jade Mountain"
volume: vol-01-sunken-ink
chapter: ch-01-broken-brush
status: polished
pov: bible/characters/wei-lin.md
location: bible/locations/jade-mountain.md
strands: ["main-plot", "dao-mystery"]
in_world_date: "AR 412, Frostfall, Day 14"
timeline_tick: 4120314
word_target: 1800
hook: "The cracked inkstone bleeds vermilion cinnabar into fresh snow."
goal: "Deliver the evening ledger before the outer-courtyard bell closes the archive."
conflict: "Freezing rain numbs his injured wrist while [[Elder Shen]] demands an impossible deadline."
outcome: "Yes, but — he finishes the ledger, yet the [[Cinnabar Seal]] wakes beneath his sleeve."
promise: "Wei Lin's broken meridian resonates with forgotten ink-dao scripture."
progress: "First droplet of vermilion qi surfaces on the pine-soot stone."
payoff: ""
try_fail_cycle: "Fail #1 — orthodox breathing fails to warm his fingers; ink responds instead."
tags: ["opening", "cultivation", "jade-mountain"]
order: 1
updated_at: "${now}"
---`,
      body: `Rain turned the slate steps of [[Jade Mountain]] into black mirrors. [[Wei Lin]] pressed the wrapped pine-soot ledger against his chest, counting the slow toll of the third watch bell so his breath would not tremble.

Inside his sleeve, the [[Cinnabar Seal]] sat heavy as a river stone. It had never warmed before—not in seven winters of sweeping soot from the outer courtyard, nor when [[Su Yan]] mocked his fractured meridians beneath the plum eaves.

"You are late, archivist," [[Elder Shen]] said from the lantern-lit threshold. His voice carried the dry hush of turning vellum. "The Crimson Court asks for the eastern boundary tallies before dawn."

Wei Lin bowed until his ink-calloused thumb brushed cold stone. When he lifted the grinding pestle, a pale crack split the inkstone down its spine. One bright bead of vermilion rose through the rainwater and refused to wash away.

:::secret
The bead is not pigment—it is condensed Sovereign Marrow left behind when the First Archivist sealed the eastern border 390 years ago.
:::

"Keep it hidden," Wei Lin whispered to himself as the wind snapped the courtyard banner. Outside the gate, footsteps scraped across the stone bridge.`,
    },
    {
      path: 'manuscript/vol-01-sunken-ink/ch-01-broken-brush/sc-02-stone-bridge.md',
      fm: `---
id: sc-02-stone-bridge
type: scene
title: "Ambush on the Stone Bridge"
volume: vol-01-sunken-ink
chapter: ch-01-broken-brush
status: revision
pov: bible/characters/wei-lin.md
location: bible/locations/jade-mountain.md
strands: ["main-plot", "rivalry"]
in_world_date: "AR 412, Frostfall, Day 14"
timeline_tick: 4120314
word_target: 2000
hook: "Two outer-sect enforcers wear seals that belong to the Crimson Court."
goal: "Cross the gorge bridge with the sealed scroll intact."
conflict: "Blocked by disciples armed with spirit-iron staves."
outcome: "No, and — he drops into the mist gorge, saved only by [[Su Yan]] tossing a hemp line."
promise: "Even rival disciples do not trust the Court's sudden audit."
progress: "First glimpse of [[Broken Cinnabar Brush]] channeling raw talisman ink."
payoff: ""
try_fail_cycle: "Fail #2 — brute qi shatters against iron; improvisation draws a binding glyph in rain."
tags: ["action", "ambush"]
order: 2
updated_at: "${now}"
---`,
      body: `Fog pooled beneath the arch of the stone bridge. Two figures stood shoulder to shoulder where the lantern light ended, their hemp cloaks stamped with the dull wax of the {@bible/factions/crimson-court.md}.

"Hand over the eastern tally," the taller enforcer said. "The sect already surrendered jurisdiction."

Wei Lin felt his heels kiss the wet parapet. With his meridians cracked from youth, a direct exchange under [[Ink-Dao Cultivation]] would shatter his shoulder in a single breath. So he dipped the [[Broken Cinnabar Brush]] directly into the bleeding crack of the stone and flicked a single character—*Stop*—onto the mist between them.

The iron staff halted an inch from his ribs, trembling with orange sparks. Then Su Yan's blade hummed out of the fog from the opposite cliff.

"Run, junior brother," Su Yan called coldly. "If you die here, nobody clears my debt."`,
    },
    {
      path: 'manuscript/vol-01-sunken-ink/ch-02-ledger-of-ashes/sc-03-outer-pavilion.md',
      fm: `---
id: sc-03-outer-pavilion
type: scene
title: "The Outer Pavilion"
volume: vol-01-sunken-ink
chapter: ch-02-ledger-of-ashes
status: draft
pov: bible/characters/su-yan.md
location: bible/locations/outer-courtyard.md
strands: ["rivalry", "dao-mystery"]
in_world_date: "AR 412, Frostfall, Day 15"
timeline_tick: 4120315
word_target: 2200
hook: "Su Yan finds ashes of a burned order bearing the sect leader's private chop."
goal: "Verify whether [[Elder Shen]] betrayed the outer courtyard."
conflict: "Archive wards ring if touched by anyone without an archivist's mark."
outcome: "Yes, but — she opens the brazier drawer, only to learn Wei Lin already knew."
promise: "The outer courtyard hides a vault beneath the dry well."
progress: "Su Yan shifts from antagonist to reluctant ally."
payoff: ""
try_fail_cycle: "Discovery beat — confirms political conspiracy."
tags: ["mystery", "pov-su-yan"]
order: 3
updated_at: "${now}"
---`,
      body: `Dawn brought no warmth to the [[Outer Courtyard]]. [[Su Yan]] wiped frost from the scabbard of her willow blade and studied the soot drifting from the high eaves.

She had never trusted clerks. Men who measured spirit-rice in columns of red ink always forgot how sharp cold iron felt in winter. Yet when she slipped behind the brazier in the outer pavilion, she found half-burned orders sealed in the same vermilion wax carried by the enforcers on the bridge.

"You are holding that upside down," Wei Lin murmured from the bookshelf shadow. His left sleeve hung damp with dark qi-stain.

"Your clan vanished under that wax," Su Yan said quietly. "Why stay on [[Jade Mountain]]?"

"Because the paper remembers what the elders try to burn."`,
    },
    {
      path: 'manuscript/vol-01-sunken-ink/ch-02-ledger-of-ashes/sc-04-sealed-scroll.md',
      fm: `---
id: sc-04-sealed-scroll
type: scene
title: "Opening the Sealed Scroll"
volume: vol-01-sunken-ink
chapter: ch-02-ledger-of-ashes
status: draft
pov: bible/characters/wei-lin.md
location: bible/locations/outer-courtyard.md
strands: ["main-plot", "dao-mystery"]
in_world_date: "AR 412, Frostfall, Day 16"
timeline_tick: 4120316
word_target: 2400
hook: "The scroll unrolls to show empty silk—until Wei Lin bleeds onto the seal."
goal: "Decode the inheritance left inside the ledger."
conflict: "Opening the seal triggers a spirit tremor detectable across the valley."
outcome: "Yes, and — the first stanza of the [[Ink-Dao Cultivation]] manual illuminates, alerting the Crimson Court."
promise: "Every stanza requires a true name surrendered to the archive."
progress: "Breakthrough to Ink-Grinding Stage 4."
payoff: "Resolves why the inkstone chose Wei Lin."
try_fail_cycle: "Success with massive escalation."
tags: ["breakthrough", "lore-reveal"]
order: 4
updated_at: "${now}"
---`,
      body: `The [[Cinnabar Seal]] hissed against the silk border of the scroll. Slowly, black lines surfaced where nothing had stood moments before—tall, upright brushstrokes resembling pine needles after frost.

*To write a life cleanly, first erase the hand that begs for mercy.*

[[Elder Shen]] watched silently from the doorway, his lantern lowered. "If you leave before the ferry leaves [[Ashen Ford]], the Court will call you a thief. If you stay, they will erase you like your father."

Wei Lin tucked the [[Broken Cinnabar Brush]] into his belt and checked the road map. "Then I will travel light."`,
    },
    {
      path: 'manuscript/vol-02-ashen-ford/ch-03-vermilion-edict/sc-05-ferry-at-dusk.md',
      fm: `---
id: sc-05-ferry-at-dusk
type: scene
title: "Ferry at Dusk"
volume: vol-02-ashen-ford
chapter: ch-03-vermilion-edict
status: outline
pov: bible/characters/wei-lin.md
location: bible/locations/ashen-ford.md
strands: ["main-plot"]
in_world_date: "AR 412, Deepwinter, Day 2"
timeline_tick: 4120402
word_target: 2000
hook: "The ferryman charges coins minted before the Crimson Court existed."
goal: "Secure passage across the Sunken Ink River."
conflict: "River mist hides a [[River Lantern Spirit]] testing travelers."
outcome: "Yes, but — they cross safely, leaving their trail glowing on the water."
tags: ["travel", "worldbuilding"]
order: 5
updated_at: "${now}"
---`,
      body: `Lanterns floated like fallen embers along [[Ashen Ford]]. Wei Lin and [[Su Yan]] boarded the cedar ferry beneath the gaze of a blind boatman whose oar tasted the current like tea.

Far downstream, a [[River Lantern Spirit]] drifted closer, curious about the cinnabar hum hiding inside Wei Lin's chest.`,
    },
    {
      path: 'manuscript/vol-02-ashen-ford/ch-03-vermilion-edict/sc-06-lantern-pact.md',
      fm: `---
id: sc-06-lantern-pact
type: scene
title: "The Lantern Pact"
volume: vol-02-ashen-ford
chapter: ch-03-vermilion-edict
status: outline
pov: bible/characters/su-yan.md
location: bible/locations/ashen-ford.md
strands: ["rivalry", "dao-mystery"]
in_world_date: "AR 412, Deepwinter, Day 3"
timeline_tick: 4120403
word_target: 2100
hook: "A faction envoy offers Su Yan her clan's restoration in exchange for the brush."
goal: "Decide whether loyalty to Wei Lin outweighs her family debt."
conflict: "The envoy speaks with genuine authority from the [[Crimson Court]]."
outcome: "No — she refuses and burns the writs beside the pier."
tags: ["character-arc", "politics"]
order: 6
updated_at: "${now}"
---`,
      body: `Smoke from the burning writ smelled of bitter alum. Su Yan watched the wax curl into the dark waters of the ford, knowing she had just stepped past the last bridge back to her former life.`,
    },
    {
      path: 'manuscript/vol-02-ashen-ford/ch-04-tribulation-ink/sc-07-mirror-hall.md',
      fm: `---
id: sc-07-mirror-hall
type: scene
title: "The Mirror Hall"
volume: vol-02-ashen-ford
chapter: ch-04-tribulation-ink
status: outline
pov: bible/characters/wei-lin.md
location: bible/locations/jade-mountain.md
strands: ["dao-mystery"]
in_world_date: "AR 412, Deepwinter, Day 11"
timeline_tick: 4120411
word_target: 2500
hook: "Every bronze mirror reflects a different version of the erased chronicle."
goal: "Locate the missing third stanza before the tribulation clouds gather."
conflict: "Echoes of the First Archivist test Wei Lin's core lie."
outcome: "Yes, but — he remembers his true family name at great spiritual cost."
tags: ["climax-setup"]
order: 7
updated_at: "${now}"
---`,
      body: `The bronze mirrors did not show Wei Lin's face. They showed rows of scribes bent over damp tables while ash drifted through broken rafters.`,
    },
    {
      path: 'manuscript/vol-02-ashen-ford/ch-04-tribulation-ink/sc-08-first-stroke.md',
      fm: `---
id: sc-08-first-stroke
type: scene
title: "The First Stroke"
volume: vol-02-ashen-ford
chapter: ch-04-tribulation-ink
status: outline
pov: bible/characters/wei-lin.md
location: bible/locations/ashen-ford.md
strands: ["main-plot", "dao-mystery", "rivalry"]
in_world_date: "AR 412, Deepwinter, Day 12"
timeline_tick: 4120412
word_target: 3000
hook: "Lightning splits the ferry tower as Wei Lin paints a single character across the rain."
goal: "Complete the breakthrough and protect the ford from the Court's vanguard."
conflict: "Heavenly tribulation rejects an unorthodox ink-dao foundation."
outcome: "Yes, and — the storm parts long enough to reveal the true seal across the entire march."
promise: "Volume III opens with the Azure Pact shattered."
progress: "Full Foundation of the Cinnabar Brush."
payoff: "Pays off the cracked inkstone from Scene 1."
tags: ["climax", "breakthrough"]
order: 8
updated_at: "${now}"
---`,
      body: `Thunder coiled low over the river. Raising the [[Broken Cinnabar Brush]], Wei Lin drew his first true character against the open sky—and for one breathless heartbeat, the falling rain stood perfectly still.`,
    },
  ]

  for (const s of scenes) {
    files[s.path] = `${s.fm}\n${s.body}\n`
  }

  // Lore Cards across multiple categories
  const lore: Array<{ path: string; raw: string }> = [
    {
      path: 'bible/characters/wei-lin.md',
      raw: `---
id: wei-lin
type: character
name: "Wei Lin"
aliases: ["Junior Brother Wei", "The Ink-Stained Disciple"]
role: "Protagonist"
status: "Alive"
birth_tick: 3940201
tags: ["protagonist", "outer-sect", "ink-dao"]
infobox:
  Realm: "Ink-Grinding Stage 3"
  Sect: "Jade Mountain Pavilion"
  Weapon: "Broken Cinnabar Brush"
  Affiliation: "Outer Courtyard"
panels: [{"id":"psych","title":"Core Psychology & Flaws","kind":"traits","data":{"desire":"Restore his clan's erased chronicles","fear":"Becoming a forgotten footnote","lie":"Only orthodox power earns survival","truth":"Truth written clearly outlasts empires"}},{"id":"sliders","title":"Disposition Sliders","kind":"sliders","data":{"Ruthless vs Merciful":35,"Cautious vs Reckless":22,"Secretive vs Open":80}},{"id":"interview","title":"Bibisco Deep Interview","kind":"interview","data":{"physical":"Lean frame, ink-calloused right thumb, pale scar across left wrist.","sociological":"Sole surviving son of a disgraced imperial archivist house.","psychological":"Hyper-observant, measured speech, fiercely loyal once sworn.","evolution":"Grows from cautious survivor to defiant chronicler of the marches."}}]
secrets: ["His cracked inkstone contains a fragment of the First Archivist's soul."]
updated_at: "${now}"
---
Wei Lin spent seven winters grinding pine soot beneath the slate eaves of [[Jade Mountain]]. Most disciples assumed his broken meridians barred him forever from [[Ink-Dao Cultivation]].

In truth, the fracture forced him to learn patience—reading the pause between footsteps, the tremor before a sword leaves its sheath, and the tiny inconsistencies in every official ledger.`,
    },
    {
      path: 'bible/characters/su-yan.md',
      raw: `---
id: su-yan
type: character
name: "Su Yan"
aliases: ["Senior Sister Su", "Frost Willow"]
role: "Deuteragonist / Rival"
status: "Alive"
birth_tick: 3920612
tags: ["inner-sect", "sword", "rival"]
infobox:
  Realm: "Quill Formation Stage 6"
  Sect: "Jade Mountain Pavilion"
  Weapon: "Willow-Edge Blade"
panels: [{"id":"psych","title":"Core Psychology","kind":"traits","data":{"desire":"Clear her elder brother's military debt","fear":"Becoming another pawn of the Court","lie":"Only steel keeps promises","truth":"Some debts require trust, not blades"}}]
secrets: ["She secretly warned the outer courtyard watchman the night of the bridge ambush."]
updated_at: "${now}"
---
Sharp-tongued and disciplined, Su Yan climbed the inner courtyard ranks through relentless blade drills. She despises waste—and initially considers Wei Lin's ink-grinding duties a waste of a living spine.`,
    },
    {
      path: 'bible/characters/elder-shen.md',
      raw: `---
id: elder-shen
type: character
name: "Elder Shen"
aliases: ["Keeper of the Cold Lamp"]
role: "Mentor"
status: "Alive"
birth_tick: 3420105
tags: ["mentor", "archive", "mystery"]
infobox:
  Realm: "Golden Folio Stage 2"
  Role: "Chief Archivist"
  Location: "Jade Mountain"
panels: [{"id":"quotes","title":"Voice & Quotes","kind":"quotes","data":{"quote":"Paper remembers what swords pretend to forget."}}]
secrets: ["He helped hide Wei Lin's infant cradle inside the outer brazier house eighteen years ago."]
updated_at: "${now}"
---
Elder Shen oversees the terraced archives of [[Jade Mountain]] with a cracked brass lantern and an uncanny memory for dates.`,
    },
    {
      path: 'bible/locations/jade-mountain.md',
      raw: `---
id: jade-mountain
type: location
name: "Jade Mountain"
aliases: ["Jade Peak", "Terraced Pavilion"]
role: "Major Sect Stronghold"
status: "Active"
tags: ["mountain", "sect", "setting"]
infobox:
  Region: "Northern Azure Ink Marches"
  Climate: "Cold mist, pine rain, long frostfalls"
  Ruler: "Jade Mountain Pavilion"
updated_at: "${now}"
---
A steep ridge of blue-grey slate streaked with pale nephrite veins. Rain lingers along the hanging eaves for half the year, feeding the pine-soot kilns of the [[Outer Courtyard]].`,
    },
    {
      path: 'bible/locations/outer-courtyard.md',
      raw: `---
id: outer-courtyard
type: location
name: "Outer Courtyard"
role: "Archive & Novice Quarters"
parent: "bible/locations/jade-mountain.md"
tags: ["courtyard", "archive"]
infobox:
  Parent: "Jade Mountain"
  Function: "Ink grinding, ledger copying, junior quarters"
updated_at: "${now}"
---
The lowest stone terrace of [[Jade Mountain]], smelling forever of cedar smoke, damp paper, and pine soot.`,
    },
    {
      path: 'bible/locations/ashen-ford.md',
      raw: `---
id: ashen-ford
type: location
name: "Ashen Ford"
role: "River Crossing & Trade Town"
tags: ["river", "crossing", "town"]
infobox:
  River: "Sunken Ink River"
  Landmark: "Cedar Ferry Pier"
updated_at: "${now}"
---
A lantern-lit crossing where spirit timber drifts downstream from the northern ridges. Merchants pay ferry tolls in stamped silver slips.`,
    },
    {
      path: 'bible/factions/crimson-court.md',
      raw: `---
id: crimson-court
type: faction
name: "Crimson Court"
aliases: ["The Court", "Vermilion Registry"]
role: "Imperial Antagonist"
status: "Expanding"
tags: ["empire", "antagonist"]
infobox:
  Capital: "Eastmark Citadel"
  Symbol: "Wax seal split by three needles"
  Doctrine: "Unified Revision of All Chronicles"
updated_at: "${now}"
---
The imperial bureaucracy enforcing strict standardization over sect histories across the Azure Ink Marches. Any unsealed lineage is quietly confiscated and rewritten.`,
    },
    {
      path: 'bible/systems/ink-dao-cultivation.md',
      raw: `---
id: ink-dao-cultivation
type: system
name: "Ink-Dao Cultivation"
role: "Core Magic & Power System"
tags: ["cultivation", "magic", "rules"]
infobox:
  Source: "Refined spirit-pigment and true memory"
  Cost: "Each major glyph drains vitality or personal recollection"
panels: [{"id":"ladder","title":"Realm Progression Ladder","kind":"progression","data":{"1. Ink-Grinding":"Purify raw soot into usable qi pigment","2. Quill Formation":"Manifest short-range talismans and wards","3. Golden Folio":"Bind permanent laws across a pavilion or gorge","4. Sovereign Stroke":"Rewrite a single decree of heavenly tribulation"}},{"id":"rules","title":"Hard System Rules","kind":"rules","data":{"Cost":"Unverified claims shatter the brush","Limitation":"Cannot alter an event no living witness remembers"}}]
updated_at: "${now}"
---
Unlike orthodox sword cultivation, practitioners of Ink-Dao cultivate clarity of perception and historical weight.`,
    },
    {
      path: 'bible/items/cinnabar-seal.md',
      raw: `---
id: cinnabar-seal
type: item
name: "Cinnabar Seal"
role: "Relic / Key Artifact"
tags: ["artifact", "seal"]
infobox:
  Material: "Carved vermilion river jade"
  Owner: "Wei Lin"
updated_at: "${now}"
---
A thumb-sized stamp cracked cleanly along one edge. When pressed onto damp silk, it reveals hidden annotations erased by orthodox scribes.`,
    },
    {
      path: 'bible/items/broken-cinnabar-brush.md',
      raw: `---
id: broken-cinnabar-brush
type: item
name: "Broken Cinnabar Brush"
role: "Spirit Weapon"
tags: ["weapon", "brush"]
infobox:
  Wood: "Charred frost-bamboo"
  Hair: "White mountain fox"
updated_at: "${now}"
---
A calligraphy brush bound with tarnished brass wire. Unusable for court exams, yet unbreakable when dipped in true vermilion ink.`,
    },
    {
      path: 'bible/species/river-lantern-spirit.md',
      raw: `---
id: river-lantern-spirit
type: species
name: "River Lantern Spirit"
role: "Water Spirit"
tags: ["spirit", "river"]
infobox:
  Habitat: "Sunken Ink River"
  Temperament: "Curious, drawn to strong oaths"
updated_at: "${now}"
---
Translucent wisps that gather around sunken cedar piers, glowing warmer when travelers speak aloud without deceit.`,
    },
    {
      path: 'bible/languages/sovereign-marrow.md',
      raw: `---
id: sovereign-marrow
type: language
name: "Sovereign Marrow"
role: "Glossary Term"
definition: "Rare crystallized vermilion pigment left by an ancient Ink-Dao grandmaster upon death."
tags: ["glossary", "terminology"]
updated_at: "${now}"
---
Also called *First Red* in northern ballads. A single drop can stabilize a shattered spirit root or unseal centuries-old archival silk.`,
    },
    {
      path: 'bible/events/eastern-purge.md',
      raw: `---
id: eastern-purge
type: event
name: "The Eastern Archive Purge"
role: "Historical Calamity"
tags: ["history", "war"]
infobox:
  Year: "AR 394"
  Perpetrator: "Crimson Court"
updated_at: "${now}"
---
Eighteen years before the story opens, Crimson Court auditors burned seven independent chronicle houses along the eastern cliffs.`,
    },
  ]

  for (const l of lore) {
    files[l.path] = `${l.raw}\n`
  }

  files['plot/relationships.json'] = JSON.stringify(
    {
      edges: [
        {
          id: 'rel-1',
          source: 'bible/characters/wei-lin.md',
          target: 'bible/characters/su-yan.md',
          kind: 'rival',
          label: 'Reluctant Allies',
          arc: 'vol-01',
          directed: false,
        },
        {
          id: 'rel-2',
          source: 'bible/characters/elder-shen.md',
          target: 'bible/characters/wei-lin.md',
          kind: 'master-disciple',
          label: 'Secret Protector',
          arc: 'vol-01',
          directed: true,
        },
        {
          id: 'rel-3',
          source: 'bible/characters/wei-lin.md',
          target: 'bible/factions/crimson-court.md',
          kind: 'hostile',
          label: 'Hunted Witness',
          arc: 'vol-01',
          directed: true,
        },
        {
          id: 'rel-4',
          source: 'bible/characters/su-yan.md',
          target: 'bible/factions/crimson-court.md',
          kind: 'secret',
          label: 'Elder Brother Debt',
          arc: 'vol-02',
          directed: true,
        },
      ],
      updatedAt: now,
    },
    null,
    2,
  )

  files['plot/board.json'] = JSON.stringify(
    {
      template: 'xianxia-arc',
      nodes: [
        {
          id: 'b1',
          title: 'Inciting Opportunity — Bleeding Inkstone',
          status: 'done',
          arc: 'Volume I',
          scenePath: 'manuscript/vol-01-sunken-ink/ch-01-broken-brush/sc-01-rain-on-jade.md',
          beat: 'Opening Hook',
          promise: 'Broken meridians hold hidden Ink-Dao affinity',
          progress: 'Cinnabar bead wakes in rain',
          subplot: 'dao-mystery',
        },
        {
          id: 'b2',
          title: 'Ambush & Costly Escape',
          status: 'in-progress',
          arc: 'Volume I',
          scenePath: 'manuscript/vol-01-sunken-ink/ch-01-broken-brush/sc-02-stone-bridge.md',
          beat: 'Trial / Ambush',
          tryFail: 'Brute qi fails; forced to use talisman ink',
          subplot: 'main-plot',
        },
        {
          id: 'b3',
          title: 'Secret Revealed in Outer Pavilion',
          status: 'todo',
          arc: 'Volume I',
          scenePath: 'manuscript/vol-01-sunken-ink/ch-02-ledger-of-ashes/sc-03-outer-pavilion.md',
          beat: 'Ally Shift',
          progress: 'Su Yan finds burned orders',
          subplot: 'rivalry',
        },
        {
          id: 'b4',
          title: 'Crossing Ashen Ford',
          status: 'todo',
          arc: 'Volume II',
          scenePath: 'manuscript/vol-02-ashen-ford/ch-03-vermilion-edict/sc-05-ferry-at-dusk.md',
          beat: 'Threshold Crossing',
          subplot: 'main-plot',
        },
        {
          id: 'b5',
          title: 'Breakthrough — First True Stroke',
          status: 'todo',
          arc: 'Volume II',
          scenePath: 'manuscript/vol-02-ashen-ford/ch-04-tribulation-ink/sc-08-first-stroke.md',
          beat: 'Breakthrough / Payoff',
          payoff: 'First stanza pays off Scene 1 inkstone crack',
          subplot: 'dao-mystery',
        },
      ],
      updatedAt: now,
    },
    null,
    2,
  )

  files['plot/calendars.json'] = JSON.stringify(
    [
      {
        id: 'azure-reckoning',
        name: 'Azure Reckoning',
        eraName: 'AR',
        daysPerWeek: 7,
        weekDays: ['Ash', 'Pine', 'Jade', 'River', 'Iron', 'Ink', 'Mist'],
        months: [
          { name: 'First Thaw', days: 30 },
          { name: 'Plum Rain', days: 30 },
          { name: 'Frostfall', days: 30 },
          { name: 'Deepwinter', days: 30 },
        ],
      },
    ],
    null,
    2,
  )

  files['plot/timelines.json'] = JSON.stringify(
    {
      tracks: [
        { id: 'history', name: 'Ancient History', color: '#c49a3a' },
        { id: 'main', name: 'Main Story', color: '#dc4c2e' },
        { id: 'wei-life', name: "Wei Lin's Arc", color: '#3b8c6e' },
      ],
      events: [
        {
          id: 'ev-0',
          trackId: 'history',
          title: 'Sealing of the Eastern Border',
          tick: 220101,
          dateLabel: 'AR 22',
          description: 'First Archivist leaves Sovereign Marrow inside the pine-soot stone.',
          lorePaths: ['bible/items/cinnabar-seal.md'],
        },
        {
          id: 'ev-1',
          trackId: 'history',
          title: 'Eastern Archive Purge',
          tick: 3940201,
          dateLabel: 'AR 394, Plum Rain',
          description: 'Crimson Court burns seven chronicle houses. Wei Lin born the same winter.',
          lorePaths: ['bible/events/eastern-purge.md', 'bible/characters/wei-lin.md'],
        },
        {
          id: 'ev-2',
          trackId: 'main',
          title: 'Rain on Jade Mountain & Bridge Ambush',
          tick: 4120314,
          dateLabel: 'AR 412, Frostfall, Day 14',
          description: 'The inkstone bleeds vermilion; Crimson Court enforcers attack the bridge.',
          scenePath: 'manuscript/vol-01-sunken-ink/ch-01-broken-brush/sc-01-rain-on-jade.md',
          lorePaths: ['bible/characters/wei-lin.md', 'bible/characters/su-yan.md'],
        },
        {
          id: 'ev-3',
          trackId: 'wei-life',
          title: 'Breakthrough at Ashen Ford',
          tick: 4120412,
          dateLabel: 'AR 412, Deepwinter, Day 12',
          description: 'Wei Lin paints his first true character against the storm.',
          scenePath: 'manuscript/vol-02-ashen-ford/ch-04-tribulation-ink/sc-08-first-stroke.md',
          lorePaths: ['bible/characters/wei-lin.md'],
        },
      ],
      updatedAt: now,
    },
    null,
    2,
  )

  files['maps/world-map.map.json'] = JSON.stringify(
    {
      id: 'world-map',
      name: 'Azure Ink Marches',
      imagePath: createStarterMapSvgDataUri(),
      scaleKmPerPercent: 4.5,
      layers: [
        { id: 'sects', name: 'Sect Strongholds', visible: true, color: '#dc4c2e' },
        { id: 'towns', name: 'Crossings & Towns', visible: true, color: '#3b8c6e' },
        { id: 'secrets', name: 'Restricted Sites', visible: true, color: '#c49a3a' },
      ],
      pins: [
        {
          id: 'pin-jade',
          layerId: 'sects',
          x: 38,
          y: 33,
          label: 'Jade Mountain',
          kind: 'sect',
          color: '#dc4c2e',
          lorePath: 'bible/locations/jade-mountain.md',
          notes: 'Terraced archives and pine-soot kilns.',
        },
        {
          id: 'pin-ford',
          layerId: 'towns',
          x: 52,
          y: 72,
          label: 'Ashen Ford',
          kind: 'city',
          color: '#3b8c6e',
          lorePath: 'bible/locations/ashen-ford.md',
          notes: 'Cedar ferry crossing over Sunken Ink River.',
        },
        {
          id: 'pin-east',
          layerId: 'secrets',
          x: 74,
          y: 44,
          label: 'Eastern Cliff Ruins',
          kind: 'ruin',
          color: '#c49a3a',
          lorePath: 'bible/events/eastern-purge.md',
          notes: 'Burned chronicle house of AR 394.',
        },
      ],
      updatedAt: now,
    },
    null,
    2,
  )

  files['canvases/main-arc.canvas.json'] = JSON.stringify(
    {
      id: 'main-arc',
      name: 'Volume I — Story Web',
      nodes: [
        {
          id: 'cn-group-1',
          kind: 'group',
          x: 40,
          y: 40,
          width: 680,
          height: 360,
          title: 'Act I — Jade Mountain',
          color: '#2a2a2f',
        },
        {
          id: 'cn-1',
          kind: 'scene',
          x: 80,
          y: 110,
          title: 'Sc 1: Rain on Jade Mountain',
          body: 'Inkstone cracks and bleeds cinnabar.',
          refPath: 'manuscript/vol-01-sunken-ink/ch-01-broken-brush/sc-01-rain-on-jade.md',
          color: '#dc4c2e',
        },
        {
          id: 'cn-2',
          kind: 'scene',
          x: 400,
          y: 110,
          title: 'Sc 2: Stone Bridge Ambush',
          body: 'Crimson Court enforcers attack.',
          refPath: 'manuscript/vol-01-sunken-ink/ch-01-broken-brush/sc-02-stone-bridge.md',
          color: '#dc4c2e',
        },
        {
          id: 'cn-3',
          kind: 'lore',
          x: 240,
          y: 260,
          title: 'Wei Lin',
          body: 'Broken meridians, Ink-Dao heir.',
          refPath: 'bible/characters/wei-lin.md',
          color: '#c49a3a',
        },
        {
          id: 'cn-4',
          kind: 'note',
          x: 780,
          y: 120,
          title: 'Foreshadowing Reminder',
          body: 'Plant the scar on Wei Lin’s wrist before the Mirror Hall reveal.',
          color: '#3b8c6e',
        },
      ],
      edges: [
        { id: 'ce-1', source: 'cn-1', target: 'cn-2', label: 'same night' },
        { id: 'ce-2', source: 'cn-3', target: 'cn-1', label: 'POV' },
        { id: 'ce-3', source: 'cn-2', target: 'cn-4', label: 'setup' },
      ],
      updatedAt: now,
    },
    null,
    2,
  )

  files['notes/scratchpad.md'] = `# Author Scratchpad\n\n- Remember to double-check travel days between Jade Mountain and Ashen Ford.\n- Keep [[Elder Shen]]'s motive ambiguous through Volume I.\n`

  const today = now.slice(0, 10)
  const d = new Date()
  const dayStr = (offset: number) => {
    const dt = new Date(d.getTime() - offset * 86400000)
    return dt.toISOString().slice(0, 10)
  }
  files['.cinnabar/stats.json'] = JSON.stringify(
    {
      dailyWords: {
        [dayStr(6)]: 840,
        [dayStr(5)]: 1220,
        [dayStr(4)]: 650,
        [dayStr(3)]: 1740,
        [dayStr(2)]: 1110,
        [dayStr(1)]: 1480,
        [today]: 620,
      },
      updatedAt: now,
    },
    null,
    2,
  )

  return files
}
