"""Writers' room for the blocky story reels: pitch many ideas, judge them harshly, script the winner as a shot list.

Three cheap LLM calls per story: pitch (12 premises, hot), judge (cold, harsh), script (shot list + punch-up).
Output is validated into the exact format town.py renders.
"""
import json, pathlib, random, sys
sys.path.insert(0, str(pathlib.Path(__file__).parent))
from writer import _llm
from common import log

CAST = {
    "dex": "orange hoodie, spiky hair, confident idiot, always one step behind",
    "mira": "purple jacket, ponytail, scheming genius, morally flexible",
    "gus": "big guy, green tank top, cap, gentle, terrifyingly literal",
    "nana": "grandma, pink cardigan, sweet on the surface, secretly the most dangerous person in town",
    "kai": "blue tee, chill, knows something nobody else knows, says very little",
    "boss": "suit and red tie, the mayor / a strict adult, unbothered",
    "mom": "the narrator's mom, calm, knows more than she says",
    "dad": "the narrator's dad, jokey, doesn't believe the rules",
    "thing": "the creature: tall, thin, grey, no face (eyes can glow red). Never explain it fully",
}
SETS = {"street": "suburban street with houses, a red car, trees",
        "room": "bedroom with bed, desk, TV, window",
        "class": "classroom with desks, chalkboard, teacher desk",
        "party": "dark party room, disco floor, speakers, coloured lights",
        "woods": "dark forest of tall blocky trees at the edge of town",
        "square": "town square with a stone statue on a pedestal, lamp posts, old buildings"}
TIMES = ["day", "dusk", "night"]
FX = ["", "red", "flash", "dark"]
ACTS = ["idle", "walk", "run", "talk", "yell", "laugh", "shock", "cry", "wave", "point", "facepalm", "shrug",
        "dance", "sit", "fall", "stare", "slam", "scared", "look", "creep"]
EXPRS = ["neutral", "happy", "laugh", "shock", "sad", "angry", "smug", "blank", "scared"]
CAMS = ["wide", "medium", "close", "low", "high", "full", "ots"]
SFX = ["", "hit", "riser", "boom", "whoosh", "crickets", "knock", "sting", "gasp"]
SPOTS = {"left": -3.6, "center": 0, "right": 3.6, "farleft": -7, "farright": 7}
BASE_Z = {"street": 3, "room": -1, "class": -4.8, "party": 1, "woods": 0, "square": -4}

STORY = """You are the writers' room for "In this town": 60-120 second vertical story reels acted by blocky toy characters.
We studied the full scripts of the biggest ones (6M-17.9M views). The best template right now (clever underdog):
1. Line 1: "In this town, <one strange rule>." Then the FUNNY VISIBLE CONSEQUENCE of breaking it (your shoelaces tie
   themselves and you face-plant; your hair grows; you float away).
2. A fast montage of 5-8 hilarious, oddly specific world details with names and numbers ("Ezekiel is 43. He's still
   waiting." / "It costs $50 to ask." / "He's asked her 11 times."). This is where most of the laughs are.
3. "My name is <kid>" + the narrator's unfair personal problem (matched with Nancy, who is 89 and runs the bait shop).
4. A smug rival (often the mayor's kid) and something the narrator wants (a crush, a title, a prize).
5. A deadline ("Friday is match day") and a Monday/Tuesday/Wednesday/Thursday montage of comic failures, each one
   quietly planting a clue.
6. "That's when I understood": the rule's EXACT wording never said what everyone assumed. The loophole is clever and fair:
   the clues were all shown earlier.
7. Public climax in front of the whole town: the narrator uses the loophole, the rival gets the funny consequence.
8. Last line is a callback to the consequence ("Hank's shoelaces are still tied."). Nothing after it.
Alternative template (eerie): rule, price, first-person kid, "tonight", ticking clock, mid twist, final line flips everything.
Style: first person, short sentences (max 14 words), one sentence per shot, a joke at least every 10 seconds, 220-330 words.
Voice direction tags you may put at the start of a line: [excited] [whisper] [sad] [angry] [shouting] [scared] [dramatic].
Not allowed: real people, brands, games, gore, self-harm, sexual content, AI/technology.
Reply with JSON only."""
from gold_clever import CLEVER
STORY += "\nExample at the level we need (ours; don't reuse):\n" + "\n".join(x["line"].replace("*", "") for x in CLEVER[0]["shots"]) + "\n"


def _cast_txt():
    return "\n".join(f"- {k}: {v}" for k, v in CAST.items())


def pitch(n=12, inspiration="", avoid=()):
    user = (f"Pitch {n} completely different episodes. Each needs a rule nobody has used before, a price, a mid twist and a final "
            f"line that flips everything. Mostly clever-underdog comedy like the template (a funny rule, a rival, a loophole twist); about one in four eerie. Cast:\n{_cast_txt()}\n"
            f"Places: {', '.join(SETS)}.\n"
            + (f"Things trending right now you may riff on (don't copy): {inspiration}\n" if inspiration else "")
            + (f"Do NOT reuse these: {'; '.join(avoid)}\n" if avoid else "")
            + 'JSON: {"ideas":[{"rule":"In this town, ...","price":"...","twist1":"...","ending":"the final line, word for word"}]}')
    return _llm(STORY, user, 5000, temperature=1.0, effort="medium").get("ideas", [])


def judge(ideas, k=1):
    listing = "\n".join(f"{i}. {x.get('rule')} | twist: {x.get('twist1')} | ending: {x.get('ending')}" for i, x in enumerate(ideas))
    user = (f"You are now the harshest comedy editor alive. Most of these are not funny. Score each 1-10 on: hook in 2 seconds, dread/curiosity, how hard the final line flips everything, rewatch/share. "
            f"clarity in 2 seconds, rewatch/share. Then pick the best {k}. For each pick, give 2 concrete punch-up notes "
            f"(what to make weirder, sharper, or more specific; a better ending if you can see one).\n{listing}\n"
            'JSON: {"scores":[{"i":0,"total":0}],"picks":[{"i":0,"notes":["...","..."]}]}')
    r = _llm(STORY, user, 3500, temperature=0.2, effort="medium")
    return [(ideas[p["i"]], p.get("notes", [])) for p in r.get("picks", []) if 0 <= p.get("i", -1) < len(ideas)][:k]


def script(idea, notes):
    user = (f"Write the episode as a shot list. Idea: {json.dumps(idea)}\nEditor notes: {json.dumps(notes)}\n"
            f"Cast:\n{_cast_txt()}\nPlaces: {json.dumps(SETS)}\n"
            "Rules: one sentence per shot, 26-36 shots. The narrator is a kid cast member speaking as 'I' (who='narrator' always). "
            "Wrap 1-2 key words per line in *stars* (they get coloured captions). time: day/dusk/night (scary parts at night). "
            "fx: red (creature or danger), flash (sudden reveal), dark (dread), or empty. sfx max 7: riser (before a reveal), hit (the reveal), whoosh (time jump), knock, sting (creepy realisation), gasp. Footsteps are added automatically. "
            "Camera: wide to set up a place, close on faces for reactions, low + shake for the creature, ots for confrontations, push for dread. "
            "A cast member may have hair (0-9, length of long hair) or grow [from, to] to make hair grow during the shot. "
            f"actors: id, spot ({'/'.join(SPOTS)}), face ('cam','left','right' or an actor id), act ({'/'.join(ACTS)}), expr ({'/'.join(EXPRS)}, creature: glow), optional enter left/right.\n"
            "Before answering, cut every sentence to its shortest, most specific form.\n"
            'JSON: {"title":"3-6 words","caption":"short post caption","hashtags":["..."],"shots":[{"line":"In this town, ... *word* ...","set":"street","time":"night","fx":"","sfx":"",'
            '"cam":{"type":"wide","on":"","push":0.2,"shake":0},"actors":[{"id":"dex","spot":"center","face":"cam","act":"idle","expr":"neutral"}]}]}')
    for attempt in range(3):
        try:
            return _llm(STORY, user, 14000, temperature=0.7, effort="medium")
        except Exception as e:
            log(f"script try {attempt + 1} failed:", str(e)[:120])
    raise RuntimeError("could not write the script")


def punch_up(draft):
    lines = "\n".join(f"{x.get('who')}: {x.get('line') or '(silent beat)'}" for x in draft.get("shots", []))
    user = ("Here is a draft episode. Be brutally honest: which lines are flat, vague, or explain too much? Then:\n"
            "1) Write 5 alternative final lines: a callback to the rule's funny consequence that lands as the last laugh. Pick the funniest.\n"
            "2) Rewrite the whole episode: every line shorter and more specific, a joke every ~10 s with a visible gag the characters act out, a deadline said out loud. Keep line 1 the rule. Keep 1-2 places and the same cast. "
            "Keep the same JSON shot format and keep camera, actors, sfx choices sensible for each new line.\n"
            f"Draft:\n{lines}\nDraft JSON:\n{json.dumps(draft)}\n"
            'JSON: {"flat":["..."],"endings":["..."],"best_ending":"...","episode":{same format as draft}}')
    try:
        r = _llm(STORY, user, 16000, temperature=0.6, effort="medium")
    except Exception as e:                      # keep the draft rather than lose the reel
        log("punch-up skipped:", str(e)[:120])
        return draft
    ep = r.get("episode") or {}
    return ep if ep.get("shots") else draft


def clean(raw):
    """Turn the writer's shot list into exactly what town.py renders. Anything invalid is fixed or dropped."""
    shots = []
    for s in raw.get("shots", [])[:40]:
        st = s.get("set") if s.get("set") in SETS else (shots[-1]["set"] if shots else "street")
        z0 = BASE_Z[st]
        acts = []
        for a in s.get("actors", [])[:4]:
            if a.get("id") not in CAST or any(x["id"] == a["id"] for x in acts):
                continue
            x = SPOTS.get(a.get("spot"), 0)
            spec = {"id": a["id"], "at": [x, z0 + (0.6 if abs(x) < 1 else 0)]}
            f = a.get("face", "cam")
            spec["face"] = {"cam": 0, "left": -70, "right": 70}.get(f, f if f in CAST else 0)
            spec["act"] = a.get("act") if a.get("act") in ACTS else "idle"
            if a.get("expr") in EXPRS or (a["id"] == "thing" and a.get("expr") == "glow"):
                spec["expr"] = a["expr"]
            try:
                if a.get("hair"): spec["hair"] = max(0.0, min(9.0, float(a["hair"])))
                if isinstance(a.get("grow"), list) and len(a["grow"]) == 2: spec["grow"] = [max(0.0, min(9.0, float(x))) for x in a["grow"]]
            except (TypeError, ValueError):
                pass
            if a.get("enter") in ("left", "right"):
                spec["to"] = spec["at"]
                spec["at"] = [(-14 if a["enter"] == "left" else 14), spec["at"][1]]
                spec["dur"] = 1.6
                spec["act"] = "run" if spec["act"] == "run" else "walk"
            acts.append(spec)
        if not acts:
            acts = [{"id": "dex", "at": [0, z0], "face": 0, "act": "idle"}]
        ids = [a["id"] for a in acts]
        who = s.get("who") if s.get("who") in CAST else "narrator"
        if who != "narrator" and who in ids:
            for a in acts:
                if a["id"] == who and a["act"] in ("idle", "stare"):
                    a["act"] = "talk"
        c = s.get("cam") or {}
        cam = {"type": c.get("type") if c.get("type") in CAMS else "medium"}
        on = c.get("on") if c.get("on") in ids else (who if who in ids else ids[0])
        if cam["type"] == "ots":
            fr = c.get("from") if c.get("from") in ids and c.get("from") != on else next((i for i in ids if i != on), None)
            if fr:
                cam["from"] = fr
            else:
                cam["type"] = "close"
        if cam["type"] != "wide":
            cam["on"] = on
        for key, hi in (("push", 0.4), ("shake", 1.0)):
            try:
                v = float(c.get(key) or 0)
                if v > 0:
                    cam[key] = min(hi, v)
            except (TypeError, ValueError):
                pass
        shot = {"who": who, "line": str(s.get("line") or "").strip()[:140], "set": st, "cam": cam, "actors": acts,
                "sfx": s.get("sfx") if s.get("sfx") in SFX else "",
                "time": s.get("time") if s.get("time") in TIMES else "day", "fx": s.get("fx") if s.get("fx") in FX else ""}
        try:
            shot["hold"] = max(0.0, min(2.0, float(s.get("hold") or 0)))
        except (TypeError, ValueError):
            shot["hold"] = 0.0
        if not shot["line"] and not shot["hold"]:
            shot["hold"] = 1.0
        shots.append(shot)
    return {"title": str(raw.get("title", ""))[:60], "caption": str(raw.get("caption", ""))[:300],
            "hashtags": [str(h).lstrip("#") for h in raw.get("hashtags", [])][:6], "shots": shots}


def write_stories(n=1, inspiration="", avoid=()):
    ideas = pitch(12, inspiration, avoid)
    log(f"writers' room: {len(ideas)} pitches")
    out = []
    for idea, notes in judge(ideas, n):
        log("picked:", idea.get("rule"))
        try:
            st = clean(punch_up(script(idea, notes)))
        except Exception as e:
            log("story failed, skipping:", str(e)[:160])
            continue
        st["premise"] = idea
        out.append(st)
    return out, ideas


if __name__ == "__main__":
    stories, ideas = write_stories(int(sys.argv[1]) if len(sys.argv) > 1 else 1)
    pathlib.Path(__file__).parent.parent.joinpath("out").mkdir(exist_ok=True)
    for i, s in enumerate(stories):
        p = pathlib.Path(__file__).parent.parent / "out" / f"story{i}.json"
        p.write_text(json.dumps(s, indent=1))
        print(p)
    print(json.dumps([x.get("rule") for x in ideas], indent=1))
