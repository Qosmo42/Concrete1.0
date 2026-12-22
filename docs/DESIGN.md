# Apex Genesis — Game Design

Status: agreed direction, 2026-12-20. Model brief for Astra: `models/ASTRA_BRIEF.md`.

## Decisions
- **Name:** Apex Genesis.
- **Tone:** light and hopeful, with a dark turn in Act 2.
- **Devices:** phone and tablet. **Touch first**; keyboard is a bonus, never required.
- **Structure:** two halves — a **main story** (find and beat the big villain) and an **open world** of procedural crimes that is where you earn XP.
- **Models:** rigged and animated, from Astra.

## 1. Keep from the slice
Touch controls, powers that change the hero's look, destructible props, the cast (Marcus, Vance, Rosa, Thorne, Dev; Sledge, Krell, Voss).

## 2. Problems to fix
| Problem | Today |
|---|---|
| City tiny and empty | ~130 × 165 m, 28 pedestrians on fixed lines, 7 looping cars |
| Growth too fast | Level 4 and ~5 skill points after Chapter 1 (~10 min) |
| Flight too early | 3 points, reachable before Chapter 2 |
| Farmable points | Repeatable side missions give skill points |
| No clear tree | All 19 powers open from level 1 |
| Thin story | 6 chapters, ~40 min, choices change nothing |

## 3. Core loop
```
Roam a district → crimes pop up nearby → stop them → XP, cash, Trust
        ↑                                              ↓
  Main chapter too hard?  ←  level up, unlock powers, free districts
```
- **Open world = XP.** Crimes give most of the XP. Main chapters give story, power-tier unlocks and big moments, little XP.
- **Main chapters have a recommended level.** Below it you can try, and you'll likely lose. On a loss: short scene, "Voss's crew is too strong — get to Lv 8", and the map highlights districts that suit your level. Checkpoints keep progress inside a chapter.
- **One scripted loss** early in Act 1: you meet Voss and he crushes you. That teaches the loop: the city is where you get stronger.

## 4. Districts and difficulty
Tougher districts have tougher criminals, so you can't grind them early. Entering a district above your level shows a warning banner and skull icons on its crimes.

| District | Type | Level | Typical crimes |
|---|---|---|---|
| Old Brick Quarter | Residential | 1–5 | Muggings, assaults, car theft, burglary |
| Meridian Green | Park / residential | 3–8 | Purse-snatch chases, vandal gangs, lost kids |
| Harborfront | Commercial / docks | 6–12 | Store robberies, smuggling, cargo theft |
| Rail Yard | Industrial | 10–16 | Copper theft, Syndicate outposts, train hijack |
| Midtown | Financial | 15–22 | Bank robberies, armoured-truck heists, hostages |
| The Velvet Row (new) | Mafia: clubs, casinos | 20–30 | Protection rackets, gang wars, casino raids |

Enemy level = district level ± 2. Each level up adds enemy HP and damage, so a Lv 3 hero in Midtown dies fast.

**District control.** Each district shows **Syndicate Control %**. Crimes and outposts lower it. At 0%: crime drops, a safehouse opens (respec, save, shop), NPC lines change.

## 5. Procedural crimes
Built from parts, so the same city keeps giving fresh jobs:
- **Template:** robbery, assault, chase (car or foot), hostage, fire rescue, gang fight, heist, outpost.
- **Place:** a real spot in the district (store, bank, alley, pier, rooftop).
- **Enemy pack:** from the district's tier.
- **Twist (sometimes):** timer, getaway car, civilians in danger, a meta-human "spark" enemy, crime wave (3 in a row, bonus).

Crimes appear within ~150 m of you, 2–4 at a time, marked on the radar. Each takes 1–3 minutes. Bonuses: no civilians hurt, fast finish, no collateral.

## 5b. Opening (built)
1. **Your apartment** (Tue 7:42 AM, Old Brick Quarter). TV news: Genesis Lab, Vektor thefts, Voss. Phone: Mom about rent, then Jules from Swift Couriers with a rush job. Pick a reply, tap *Head out*.
2. **Last Delivery:** courier with no powers, no fighting. Pick up the parcel from Marcus (Old Brick Quarter) → run north through Meridian Green → chase a bag thief toward Midtown → Genesis Labs tower in Midtown (its own building). Dr. Thorne takes the parcel; it bursts.
3. **Origin choice:** Strain (Physical / Mind / Elemental / Magic) → starter tome → name and look (uniform Classic/Armored/Stealth, mask, cloak, suit/trim/glow colours; changeable later at the apartment wardrobe). Wake in Old Brick Quarter; street crimes switch on.

## 6. Main story (3 acts, ~3–4 h)
**Premise.** The Genesis lab blast seeded powers in dozens of people. Director Voss's Vektor Syndicate hunts these "sparks" to harvest them. You are the first to wake.

- **Act 1 — Street Level (Lv 1–10).** No flight. Protect Brick Quarter, meet the cast. Scripted loss to Voss. Beat Captain Sledge at the docks. Learn you aren't the only spark.
- **Act 2 — Rising (Lv 10–20). Dark turn.** Flight unlocks in a story moment (a fall from a tower). Sparks you tried to save are taken. Thorne knew about the seeding and hid it. Warden Krell falls in the Rail Yard.
- **Act 3 — Apex (Lv 20–30).** Voss turns the public against meta-humans. Your **Trust** decides who stands with you in the finale. Three endings.

**Choices count.** Trust (public) and Fear (criminals) move with dialogue choices, collateral damage and how you finish fights (arrest or crush). They change NPC lines, prices, which crimes appear and the ending.

## 6b. Act 1 as built (Lv 1–7)
| Ch. | Title | Giver | Rec. Lv | What happens |
|---|---|---|---|---|
| 1 | Wake Up | Marcus | 1 | Run Vektor collectors off Bell's Market, smash their stash, walk into the 9th Precinct, meet Captain Vance (she points you to the case board). |
| 2 | The Man in the Grey Coat | Vance | 3 | Vektor robs the Genesis Lab. A man in a grey coat walks out: **Voss**. Scripted loss: he beats you, speaks, you black out and wake at home. Thorne texts, then explains the "sparks" and the missing dock kid, Kai. |
| 3 | Not the Only One | Rosa | 6 | Break the dock blockade, find Kai (a spark) in a cage, beat Captain Sledge for the key, free Kai. He mentions "the Harvest" (Act 2 hook). |

- Act 2 starts with Ch. 4 (Dev, Warden Krell, Rail Yard), now framed as the Harvest cages.
- **Scripted loss:** a step with `scriptedLoss` never kills you; at 30% HP (or after 75 s) the fight ends, a dark cutscene plays the winner's lines, and you wake in the named place.

## 6c. Trust and Fear (built)
Both 0–100. Start: Trust 50, Fear 10. Shown on the phone home screen.

| Moves it | Trust | Fear |
|---|---|---|
| Story choices (tagged +Trust / +Fear) | +6 to +8 | +6 to +8 |
| Phone replies (some) | +3 | +3 |
| Crime stopped | +2 | +1 |
| Crime failed or abandoned | −2 | |
| Wrecking a car with people watching | −1 | |

| Effect | Rule |
|---|---|
| Crowds | High Trust: people cheer. Trust < 35: people back away from you. |
| Diner meal | $25 at Trust ≥ 65 (else $35). |
| Informant tip | $30 at Fear ≥ 45 (else $50). |
| Crimes | Higher Fear: crimes appear less often; at Fear ≥ 60 one crook in each crew runs before you arrive. |
| TV news | Headlines follow the story and your Trust / Fear. |
| Finale (to build) | Trust decides who stands with you. |

## 7. Progression
| Track | Earned by | Gives |
|---|---|---|
| Hero level 1–30 | XP, mostly from crimes | 1 power point per level |
| Story tiers | Main chapters | Next tier of the power tree; flight |
| District Trust | Crimes, liberation | Safehouses, shops, gear |

**Strains and tomes** (rules in `src/game/powerSystem.ts`, data in `src/data/tomes.ts`):

| Strain | Tomes playable now | Later |
|---|---|---|
| Physical | Might, Flight | Speed, Durability… |
| Elemental | Fire, Frost, Water, Lightning, Earth, Air | — |
| Magic | Energy, Space | Light, Shadow… |
| Mind | Telekinesis, Domination | Precognition… |

- Max **3 tomes**: slot 1 at origin, slot 2 at Ch1 + Lv 5, slot 3 at Ch3 + Lv 14. Origin strain gets +10% potency.
- Each tome: free foundation + 3 branches × ranks II–V (cost 1/2/3/4). Ranks open with chapters and level (III: Ch1+Lv5, IV: Ch2+Lv10, V: Ch4+Lv18).
- Statuses chain: chill → freeze → shatter; wet + fire = steam; lifted + heavy hit = impact. Bosses resist hard control.
- **Combos** (2 pts) need nodes in two tomes, e.g. Shatter Punch (Might + Frost), Meteor Slam (Might + Flight).
- 4 power buttons on screen, chosen in Powers → Buttons. Respec costs $50 × level, not during missions.
- Flight = Flight tome, Aerial Travel rank III.

- ~30 points by Lv 30 against a ~55-point tree: one full branch, half of another.
- Repeatable content gives XP and cash, **never** points.
- Free respec at safehouses. The tree always shows "Next unlock".
- **Pacing:** Lv 2 at ~8 min; Lv 5 ~45 min; Lv 10 end of Act 1; Lv 20 end of Act 2. Next level cost ≈ `80 + 40 × level^1.4`.
- **Movement ladder:** run → sprint → super-jump → wall-run → glide → flight (Act 2) → supersonic (Act 3).
- **Cash:** cosmetics, gear mods (3 slots), safehouse upgrades, rebuilding damaged blocks (Trust).

## 5c. Phone, places and cases (built)
- **Opening:** your apartment teaches walking, jumping and the phone; you walk out to the mission.
- **Phone:** message threads per contact, tap-to-reply, a city map (landmarks, doors, people, crimes, goal), Story, Powers.
- **Characters:** tap one → Talk, or Give a mission item. Far away → you walk over first.
- **Places you can enter** (stand on the blue ring, tap the button):

| Place | District | What you can do |
|---|---|---|
| Your apartment | Old Brick Quarter | Sleep (full heal), Wardrobe |
| Bell's Market | Old Brick Quarter | Shop |
| 9th Precinct | Old Brick Quarter | Case board: 3 cases anywhere in the city, 1.5× pay |
| Genesis Lab | Midtown | Research powers |
| Dockside Diner | Harborfront | Eat ($35): full heal, +25% crime XP for 5 min |
| Velvet Crown Casino | Velvet Row | Informant ($50): Velvet Row jobs, 2× pay |

- **Landmarks** (one per district, on the map): Clock Tower, Velvet Crown Casino, Apex Tower, Sky Wheel, Power Plant, Lighthouse.

## 7b. Physics and models (built)
- **Rapier physics:** debris tumbles and piles up; slams, explosions and charges flip traffic cars (they respawn after ~9 s).
- **Astra hero:** 3 bodies, street clothes before the accident, suit after; power add-ons appear as you learn tomes (gauntlets, wings, halo…).
- **Sound:** ZzFX element sounds per tome.
- Tools verdicts: `docs/TOOLS_AUDIT.md`.

## 8. City: alive, dense, broad
- ~600 × 600 m, six districts, one landmark per district visible from anywhere.
- Modular building kits drawn with instancing (cheap on phones).
- 80–200 pedestrians spawned around the player (fewer on phones), 30–50 cars with traffic lights, buses.
- People flee fights, cheer wins, film you, honk at you on the road.
- Day/night cycle (~20 min a day); more and tougher crime at night.
- Collateral near civilians lowers Trust; pulling people from danger raises it.

## 9. Combat feel
**Built:** lock-on (auto within 11 m, tap an enemy, or the Lock button): the camera keeps the enemy in view and the hero faces it, backing away walks backwards. Walk/Run toggle above the stick.

Planned: perfect dodge with slow-motion, counters on telegraphed attacks, grab-and-throw (enemies, cars), environment kills, a combo meter that charges a super move. Hit-stop, shake, impact rings. Bosses have 3 phases that change the arena.

## 10. Touch controls (phone and tablet)
- Left thumb: move stick (auto-sprint at full tilt). Right thumb: drag to look, attack button, 4 power buttons, jump, dodge.
- Tap an enemy to lock on. One contextual button: talk / grab / rescue / start crime.
- Big targets (at least 48 px), nothing important in the top corners or under thumbs.
- Check every screen at 390 × 844 (phone) and 1024 × 768 / 1180 × 820 (tablet), portrait and landscape.
- Text capped: one headline and one short line per block; details one tap away.

## 11. Build plan
| Phase | Goal | Contents |
|---|---|---|
| 0 | Playable anywhere | GitHub Pages deploy, remove leftover AI Studio server bits, save versioning, rename to Apex Genesis |
| 1 | Growth feels earned | New XP curve, tiered tree, no points from repeats, "next unlock", super-jump and wall-run, flight gated |
| 2 | Open-world loop | District levels and warnings, procedural crime generator, district control, recommended level on chapters, loss flow |
| 3 | Living city | Bigger map with instanced kits, crowd bubble, traffic, day/night, reactions |
| 4 | Story Act 1 | Rewrite chapters, scripted Voss loss, Sledge 3-phase fight, Trust/Fear |
| 5 | Models | glTF loader, swap in Astra models and animations |
| 6 | Acts 2–3 | Velvet Row, remaining chapters, bosses, endings |

Phases 1–4 work with placeholder art; Astra models drop in at phase 5.

## 6d. Look and art pipeline (as built)
- **Genesis accident:** a short letterboxed cutscene in the lab (alarm, the core cracks, energy pours into you, health drains to almost zero, white-out, "your heart stops"), then the strain choice. Skippable.
- **Day and night:** a full day lasts 16 minutes of play. Gradient sky with sun and stars, sunset colours, moonlit nights with lit windows, glowing street lamps and light pools, steam from street vents. The phone clock follows it. Rooms indoors keep daylight.
- **Astra's models in game:** hero, all enemies and bosses (Voss changes to his Apex form at phase 3), 10 civilian types (walk, flee, cheer, film fights on phones), the story cast and shop staff.
- **Asset slots:** the build lists every file under `public/models` and `public/textures`. Any file Astra pushes to `main` at a path from the brief replaces its placeholder on the next deploy, with no code change: vehicles, props (tree, lamp, hydrant, crate, barrier), landmarks with named moving parts, furniture, and facade textures.
- **Map:** parks, sea, roads with centre lines, building shadows, and each district's name with its level range.

## 6e. Visual pass (built)
- Sky draws its own drifting clouds (lit by the sun, pink at sunset, dark at night) and a horizon haze band; Astra's `sky_*.jpg` crossfade in when present.
- Warm sun against a cooler, dimmer sky fill; the sun stays below ~40° so shadows are long; tighter, sharper shadow box around the player.
- Thicker distance haze, darker nights with dimmer far skyline.
- Relief (normal maps) generated from every painted and Astra facade/ground texture; Astra's `_normal` / `_orm` replace them.
- Grime band at the foot of every building plus soft contact shade on the pavement (2 draw calls); Astra's `base_grime.png` replaces it.
- Textured lawn, soft screen vignette.
