"""Our own "In this town" episodes, written to the studied formula. EERIE[0] is the example the writers' room aims for."""
from gold_stories import A, S


def N(line, set, time, cam, actors, fx="", sfx="", on="", frm="", push=0, shake=0, hold=0):
    s = S("narrator", line, set, cam, actors, sfx=sfx, hold=hold, on=on, frm=frm, push=push, shake=shake)
    s["time"], s["fx"] = time, fx
    return s


EERIE = [
 {"title": "say goodnight to the woods", "caption": "always say it back", "hashtags": ["inthistown", "story", "creepy", "animation"],
  "shots": [
   N("In this town, at exactly *nine* p.m., everyone says goodnight to the *woods*.", "street", "night", "wide",
     [A("mom", "left", "cam"), A("dex", "center", "cam"), A("dad", "right", "cam")], push=0.25),
   N("If one house forgets, the woods come to say it *back*.", "woods", "night", "wide", [A("thing", "center", "cam", "stare", "glow")], fx="dark", push=0.3),
   N("Every window on our street opens at *once*.", "street", "night", "medium", [A("boss", "center", "cam", "wave", "neutral")], on="boss"),
   N("Old Mr. Hale says it *twice*. Just to be safe.", "street", "night", "close", [A("boss", "center", "cam", "talk", "neutral")], on="boss"),
   N("We moved here on a *Tuesday*.", "street", "dusk", "wide",
     [A("dad", "left", "cam", "walk", enter="left"), A("mom", "center", "cam", "walk", enter="left"), A("dex", "right", "cam", "walk", enter="left")], sfx="whoosh"),
   N("Dad thought the whole thing was *ridiculous*.", "street", "dusk", "medium", [A("dad", "center", "cam", "shrug", "smug")], on="dad"),
   N("Our first night, at *8:59*, he shut the window.", "room", "night", "medium", [A("dad", "center", "cam", "slam", "smug"), A("dex", "left", "dad")], on="dad"),
   N("*Nine* o'clock. Nobody in our house said a word.", "room", "night", "close", [A("dex", "center", "cam", "stare", "blank")], on="dex", push=0.35, sfx="riser"),
   N("Then something *knocked*.", "room", "night", "wide", [A("dex", "left", "cam", "scared"), A("mom", "center", "cam", "shock"), A("dad", "right", "cam", "look")], fx="flash", sfx="knock"),
   N("Not on the door. On the *ceiling*.", "room", "night", "low", [A("dex", "center", "cam", "scared")], on="dex", shake=0.6, sfx="gasp"),
   N("It knocked nine times. Then it said, very *politely*...", "room", "night", "close", [A("mom", "center", "cam", "scared")], on="mom", push=0.3, fx="dark"),
   N("*Goodnight*.", "woods", "night", "close", [A("thing", "center", "cam", "creep", "glow")], on="thing", fx="red", sfx="hit", shake=0.5),
   N("In the morning, Dad was at breakfast, *smiling*.", "room", "day", "medium", [A("dad", "center", "cam", "idle", "happy")], on="dad", sfx="whoosh"),
   N("He said goodnight to the mailman. At *8 a.m.*", "street", "day", "medium", [A("dad", "left", "right", "wave", "happy"), A("kai", "right", "dad", "stare", "blank")], on="dad"),
   N("He said goodnight to his *cereal*.", "room", "day", "close", [A("dad", "center", "cam", "talk", "happy")], on="dad"),
   N("Mom stopped *eating*.", "room", "day", "close", [A("mom", "center", "dad", "stare", "blank")], on="mom", push=0.3, sfx="sting"),
   N("Tonight at nine, our whole street said goodnight to the *woods*.", "street", "night", "wide",
     [A("mom", "left", "cam"), A("dex", "center", "cam"), A("boss", "right", "cam", "wave")], push=0.2),
   N("And from the trees, a hundred voices said it *back*.", "woods", "night", "wide", [A("thing", "farleft", "cam", "stare", "glow"), A("thing", "farright", "cam", "stare", "glow")], fx="dark", sfx="riser"),
   N("One of them was *Dad's*.", "woods", "night", "close", [A("dad", "center", "cam", "stare", "blank")], on="dad", fx="red", sfx="hit", shake=0.4),
   N("The one at our table hasn't blinked since *Tuesday*.", "room", "night", "close", [A("dad", "center", "cam", "stare", "happy")], on="dad", push=0.4, hold=1.0),
  ]},
]


def as_text(st):
    return "\n".join(x["line"].replace("*", "") for x in st["shots"])
