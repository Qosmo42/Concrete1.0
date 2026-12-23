"""Our own episode on the template of the biggest current hits (funny world details, rival, Mon-Fri countdown,
three clues, a loophole in the rule's exact wording, public climax, callback last line)."""
from gold_stories import A


def H(id, spot="center", face="cam", act="idle", expr=None, hair=0, grow=None, enter=None):
    a = A(id, spot, face, act, expr, enter)
    if hair: a["hair"] = hair
    if grow: a["grow"] = grow
    return a


def N(line, set, time, cam, actors, fx="", sfx="", on="", frm="", push=0, shake=0, hold=0):
    return {"who": "narrator", "line": line, "set": set, "time": time, "fx": fx, "sfx": sfx, "hold": hold,
            "cam": {"type": cam, "on": on, "from": frm, "push": push, "shake": shake}, "actors": actors}


CLEVER = [
 {"title": "every lie grows your hair", "caption": "he believed me", "hashtags": ["inthistown", "story", "funny", "animation"],
  "shots": [
   N("In this town, every time you tell a lie, your hair grows one *inch*.", "street", "day", "wide",
     [H("mira", "left", "cam", "idle", "smug", hair=1.5), H("dex", "center", "cam", "idle", "neutral", hair=3), H("gus", "right", "cam", "wave", "happy")], push=0.25),
   N("[excited] Tell a big one, and it grows a whole *foot*.", "street", "day", "close", [H("kai", "center", "cam", "talk", "smug", grow=[0, 2.5])], on="kai", sfx="whoosh"),
   N("So the barber, Gus, is the richest man in *town*.", "street", "day", "medium", [H("gus", "center", "cam", "wave", "happy")], on="gus"),
   N("He owns *three* boats.", "street", "day", "close", [H("gus", "center", "cam", "stare", "smug")], on="gus", push=0.3),
   N("First dates come with a *measuring* tape.", "party", "night", "medium", [H("mira", "left", "kai", "stare", "angry"), H("kai", "right", "mira", "shrug", "smug", hair=1)], on="mira"),
   N("Nana has a buzz cut. She says she used to be a pro *wrestler*.", "room", "day", "close", [H("nana", "center", "cam", "talk", "smug")], on="nana"),
   N("Nobody has ever checked.", "room", "day", "medium", [H("nana", "center", "cam", "shrug", "smug")], on="nana"),
   N("And Mayor Hale's hair touches the *floor*. He says it's genetics.", "square", "day", "full", [H("boss", "center", "cam", "wave", "happy", hair=5)], on="boss"),
   N("[sad] My name is Dex. My hair is down to my *knees*.", "room", "day", "full", [H("dex", "center", "cam", "idle", "sad", hair=4)], on="dex"),
   N("[angry] And I have never told a lie in my *life*.", "room", "day", "close", [H("dex", "center", "cam", "talk", "angry", hair=4)], on="dex"),
   N("Nobody believes me.", "class", "day", "wide", [H("mira", "left", "dex", "laugh"), H("dex", "center", "cam", "stare", "sad", hair=4), H("kai", "right", "dex", "laugh")], sfx="crickets"),
   N("On Friday, it's *Hair Day*. Shortest hair becomes class president.", "square", "day", "wide", [H("boss", "center", "cam", "talk", "happy", hair=5)], push=0.2),
   N("Kai Hale has won six years in a *row*.", "class", "day", "close", [H("kai", "center", "cam", "stare", "smug")], on="kai", push=0.3),
   N("His hair is *perfect*. His dad is the mayor.", "street", "day", "ots", [H("kai", "right", "dex", "idle", "smug"), H("dex", "left", "kai", "stare", "angry", hair=4)], on="kai", frm="dex"),
   N("Monday, I shaved it all off. It grew back by *lunch*.", "room", "day", "close", [H("dex", "center", "cam", "facepalm", hair=4)], on="dex", sfx="whoosh"),
   N("Tuesday, Kai told me my shoes were *untied*.", "street", "day", "medium", [H("kai", "right", "dex", "point", "smug"), H("dex", "left", "kai", "idle", "neutral", hair=4)], on="kai", sfx="whoosh"),
   N("They weren't. But *my* hair grew an inch.", "street", "day", "close", [H("dex", "left", "cam", "shock", grow=[4, 4.6])], on="dex", sfx="ding"),
   N("Wednesday, Nana told me she once punched a *bear*.", "room", "day", "medium", [H("nana", "center", "dex", "talk", "smug"), H("dex", "left", "nana", "idle", "happy", hair=4.6)], on="nana", sfx="whoosh"),
   N("I believed her. *Another* inch.", "room", "day", "close", [H("dex", "left", "cam", "shock", grow=[4.6, 5.2])], on="dex"),
   N("That's when I *got* it.", "room", "night", "close", [H("dex", "center", "cam", "stare", "blank", hair=5.2)], on="dex", push=0.4, sfx="riser"),
   N("The rule never said your hair grows when *you* lie.", "room", "night", "low", [H("dex", "center", "cam", "point", "smug", hair=5.2)], on="dex", fx="flash", sfx="hit"),
   N("It grows on whoever *believes* it.", "room", "night", "close", [H("dex", "center", "cam", "idle", "smug", hair=5.2)], on="dex", push=0.3, sfx="sting"),
   N("Mayor Hale believes *everyone*.", "square", "day", "full", [H("boss", "center", "cam", "shrug", "happy", hair=5)], on="boss"),
   N("Nana believes *nobody*.", "room", "day", "close", [H("nana", "center", "cam", "stare", "smug")], on="nana"),
   N("[excited] Friday. Hair Day. The whole town was in the *square*.", "square", "day", "wide",
     [H("mira", "farleft", "cam"), H("gus", "left", "cam"), H("boss", "center", "cam", "idle", "happy", hair=5), H("nana", "right", "cam")], sfx="whoosh"),
   N("Kai stepped up. Perfect hair. Big smile.", "square", "day", "medium", [H("kai", "center", "cam", "wave", "smug")], on="kai"),
   N("So I said, Kai, there's a talent scout here, and he *loves* your hair.", "square", "day", "ots",
     [H("dex", "left", "kai", "talk", "smug", hair=5.2), H("kai", "right", "dex", "idle", "happy")], on="kai", frm="dex"),
   N("", "square", "day", "close", [H("kai", "center", "cam", "stare", "happy")], on="kai", push=0.4, hold=1.0, sfx="riser"),
   N("[shouting] He *believed* me.", "square", "day", "low", [H("kai", "center", "cam", "shock", "shock", grow=[0, 7])], on="kai", fx="flash", sfx="hit", shake=0.8),
   N("His hair hit the floor. Then it hit the *mayor*.", "square", "day", "wide", [H("kai", "center", "cam", "scared", hair=7), H("boss", "right", "kai", "shock", hair=5)], sfx="boom"),
   N("I'm class president now.", "class", "day", "medium", [H("dex", "center", "cam", "wave", "happy", hair=5.2)], on="dex", sfx="ding"),
   N("[whisper] Kai is still growing. He believed me when I said it would *stop*.", "street", "dusk", "full",
     [H("kai", "center", "cam", "cry", hair=9)], on="kai", push=0.3, hold=1.0),
  ]},
]
