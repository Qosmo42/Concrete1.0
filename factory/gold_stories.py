"""Hand-written episodes: the quality bar for the writers' room (used as examples) and the first posts in the backlog."""


def A(id, spot="center", face="cam", act="idle", expr=None, enter=None):
    a = {"id": id, "spot": spot, "face": face, "act": act}
    if expr: a["expr"] = expr
    if enter: a["enter"] = enter
    return a


def S(who, line, set, cam, actors, sfx="", hold=0, on="", frm="", push=0, shake=0):
    return {"who": who, "line": line, "set": set, "sfx": sfx, "hold": hold,
            "cam": {"type": cam, "on": on, "from": frm, "push": push, "shake": shake}, "actors": actors}


N = "narrator"

GOLD = [
 {"title": "you too", "caption": "never say it back", "hashtags": ["inthistown", "funny", "storytime", "animation"],
  "shots": [
   S(N, 'In this town, if you accidentally say "you too" to a waiter, they get a wish.', "street", "wide",
     [A("dex", "left", "right"), A("kai", "right", "left")], push=0.2),
   S("kai", "Enjoy your food.", "street", "close", [A("kai", "right", "dex", "talk", "happy"), A("dex", "left", "kai")], on="kai"),
   S("dex", "You too.", "street", "close", [A("dex", "left", "kai", "talk", "happy"), A("kai", "right", "dex")], on="dex"),
   S("", "", "street", "close", [A("kai", "right", "cam", "stare", "smug")], sfx="ding", hold=1.0, on="kai", push=0.3),
   S(N, "Kai wished for Dex's car.", "street", "medium", [A("dex", "left", "cam", "shock")], on="dex"),
   S(N, "Dex panicked and said it twice more.", "street", "medium", [A("dex", "left", "kai", "talk", "shock"), A("kai", "right", "dex", "stare", "smug")], on="dex"),
   S(N, "By dessert, Kai owned his car, his apartment, and his grandma.", "room", "wide",
     [A("kai", "left", "cam", "idle", "smug"), A("nana", "right", "kai", "idle", "happy")], push=0.2),
   S("nana", "He calls more than you.", "room", "close", [A("nana", "right", "cam", "talk", "smug")], on="nana"),
   S(N, "Then Kai got cocky and ate at Nana's diner.", "street", "wide", [A("kai", "left", "nana", "walk", enter="left"), A("nana", "right", "kai")]),
   S("nana", "Enjoy your meal, sweetie.", "street", "ots", [A("nana", "right", "kai", "talk", "happy"), A("kai", "left", "nana")], on="nana", frm="kai"),
   S("kai", "You too.", "street", "close", [A("kai", "left", "nana", "talk", "happy"), A("nana", "right", "kai")], on="kai"),
   S("", "", "street", "low", [A("nana", "right", "cam", "stare", "smug")], sfx="boom", hold=1.2, on="nana", shake=0.6),
   S(N, "Nana now owns everything. Dex still has to call her.", "room", "medium", [A("dex", "center", "cam", "facepalm")], on="dex"),
  ]},
 {"title": "last one to laugh", "caption": "the duck one. it's always the duck one", "hashtags": ["inthistown", "funny", "storytime"],
  "shots": [
   S(N, "In this town, whoever laughs last at a joke pays for everyone's dinner.", "street", "wide",
     [A("dex", "farleft", "cam", "walk", enter="left"), A("mira", "left"), A("gus", "center"), A("kai", "right")], push=0.25),
   S(N, "Gus told a joke so bad a streetlight turned off.", "street", "medium", [A("gus", "center", "cam", "talk", "happy")], on="gus"),
   S(N, "Mira laughed before he finished.", "street", "close", [A("mira", "left", "gus", "laugh")], on="mira"),
   S(N, "Kai laughed before he started.", "street", "close", [A("kai", "right", "gus", "laugh")], on="kai"),
   S(N, "Dex was still thinking.", "street", "close", [A("dex", "farleft", "cam", "stare", "blank")], on="dex", push=0.35),
   S("", "", "street", "ots", [A("dex", "farleft", "mira"), A("mira", "left", "dex", "stare", "smug"), A("gus", "center", "dex", "stare", "smug"),
                               A("kai", "right", "dex", "stare", "smug")], sfx="crickets", hold=1.4, on="mira", frm="dex"),
   S("dex", "Wait. Was the duck the doctor?", "street", "close", [A("dex", "farleft", "cam", "talk", "neutral")], on="dex"),
   S(N, "Dex has paid for dinner every night for eleven years.", "room", "medium", [A("dex", "center", "cam", "cry")], on="dex", push=0.2),
   S(N, "Gus has never finished the joke. There is no ending.", "street", "low", [A("gus", "center", "cam", "stare", "smug")], sfx="boom", on="gus", shake=0.5),
  ]},
 {"title": "left on read", "caption": "seen 7:02am", "hashtags": ["inthistown", "funny", "storytime", "relatable"],
  "shots": [
   S(N, "In this town, if you leave someone on read, you have to live with them for a week.", "street", "wide",
     [A("mira", "left", "cam"), A("gus", "right", "cam")], push=0.2),
   S(N, "Mira left Gus on read. On purpose.", "street", "close", [A("mira", "left", "cam", "idle", "smug")], on="mira"),
   S(N, "Gus moved in at seven a.m. with one suitcase and a fish.", "room", "wide", [A("gus", "center", "cam", "walk", "happy", enter="right"), A("mira", "left", "gus", "shock")]),
   S("gus", "Morning, roommate.", "room", "close", [A("gus", "center", "mira", "wave", "happy")], on="gus"),
   S(N, "Mira texted back instantly.", "room", "medium", [A("mira", "left", "cam", "talk", "shock")], on="mira"),
   S(N, "Too late. Gus left her on read.", "room", "low", [A("gus", "center", "cam", "stare", "smug"), A("mira", "left", "gus", "shock")], sfx="boom", on="gus", shake=0.6),
   S(N, "That was nine years ago.", "street", "wide", [A("mira", "left", "gus"), A("gus", "right", "mira")], sfx="whoosh"),
   S(N, "They have never replied to each other since. They have three kids.", "room", "medium",
     [A("mira", "left", "cam", "stare", "blank"), A("gus", "right", "cam", "idle", "happy")], on="mira"),
   S(N, "The fish runs the house.", "room", "close", [A("gus", "right", "cam", "shrug")], on="gus"),
  ]},
 {"title": "same", "caption": "be careful what you relate to", "hashtags": ["inthistown", "funny", "storytime"],
  "shots": [
   S(N, 'In this town, if you say "same" and it isn\'t true, it becomes true.', "class", "wide", [A("mira", "left", "dex"), A("dex", "right", "mira")], push=0.2),
   S("mira", "I broke my leg.", "class", "close", [A("mira", "left", "dex", "talk", "sad")], on="mira"),
   S("dex", "Same.", "class", "close", [A("dex", "right", "mira", "talk", "neutral")], on="dex"),
   S("", "", "class", "medium", [A("dex", "right", "cam", "fall")], sfx="boom", hold=1.0, on="dex"),
   S(N, "Dex has said same four hundred times this year.", "class", "medium", [A("dex", "right", "cam", "stare", "blank")], on="dex", push=0.2),
   S(N, "He has a twin, a fear of geese, and an ex-wife in Ohio.", "class", "close", [A("dex", "right", "cam", "shrug")], on="dex"),
   S("mira", "I just got promoted.", "class", "ots", [A("mira", "left", "dex", "talk", "happy"), A("dex", "right", "mira")], on="mira", frm="dex"),
   S("", "", "class", "close", [A("dex", "right", "cam", "stare", "smug")], hold=1.0, on="dex", push=0.3),
   S("dex", "Same.", "class", "low", [A("dex", "right", "cam", "talk", "smug")], sfx="ding", on="dex"),
   S(N, "Dex is now Mira's boss. He doesn't know where they work.", "class", "wide", [A("dex", "center", "cam", "idle", "happy"), A("mira", "left", "dex", "stare", "angry")]),
  ]},
 {"title": "snooze", "caption": "one more minute they said", "hashtags": ["inthistown", "funny", "storytime"],
  "shots": [
   S(N, "In this town, every time you hit snooze, a stranger gets to sleep in your bed.", "room", "wide", [A("dex", "center", "cam", "idle", "blank")], push=0.2),
   S(N, "Dex hit snooze nine times.", "room", "close", [A("dex", "center", "cam", "stare", "blank")], on="dex"),
   S(N, "He woke up next to Gus.", "room", "medium", [A("dex", "left", "gus", "shock"), A("gus", "right", "dex", "wave", "happy")], sfx="scratch", on="dex"),
   S("gus", "Morning.", "room", "close", [A("gus", "right", "dex", "talk", "happy")], on="gus"),
   S(N, "And Nana. And his boss.", "room", "wide", [A("dex", "left", "cam", "shock"), A("nana", "center", "dex", "idle", "happy"), A("boss", "right", "dex", "stare", "angry")]),
   S("boss", "You're late.", "room", "low", [A("boss", "right", "dex", "talk", "angry")], on="boss"),
   S(N, "Dex hasn't slept since.", "street", "close", [A("dex", "center", "cam", "stare", "blank")], sfx="whoosh", on="dex", push=0.3),
   S(N, "Gus now snoozes on purpose. He has met four thousand people.", "street", "medium", [A("gus", "center", "cam", "wave", "happy")], on="gus"),
   S(N, "He is the mayor.", "street", "low", [A("gus", "center", "cam", "stare", "smug")], sfx="boom", on="gus", shake=0.5),
  ]},
 {"title": "copy the dancer", "caption": "kai pls", "hashtags": ["inthistown", "funny", "storytime", "dance"],
  "shots": [
   S(N, "In this town, if you start dancing, everyone within a mile has to copy you.", "party", "wide",
     [A("mira", "left", "cam", "dance"), A("dex", "center", "cam", "dance"), A("gus", "right", "cam", "dance")], push=0.2),
   S(N, "Kai has not moved a muscle since 2016.", "party", "close", [A("kai", "center", "cam", "stare", "blank")], on="kai", push=0.3),
   S("dex", "Bro. Just one step.", "party", "ots", [A("dex", "left", "kai", "talk"), A("kai", "center", "cam", "stare", "blank")], on="kai", frm="dex"),
   S(N, "Then Kai sneezed.", "party", "close", [A("kai", "center", "cam", "shock")], sfx="boom", on="kai", shake=0.8),
   S("", "", "party", "wide", [A("mira", "left", "cam", "shock"), A("dex", "center", "cam", "shock"), A("gus", "right", "cam", "shock")], hold=1.0),
   S(N, "Forty thousand people sneezed. Some of them were driving.", "street", "wide", [A("nana", "left", "cam", "shock"), A("boss", "right", "cam", "shock")], sfx="whoosh"),
   S(N, "The sneeze is now the national anthem.", "class", "medium", [A("boss", "center", "cam", "shock")], on="boss"),
   S(N, "Kai has been asked to never feel anything again.", "party", "close", [A("kai", "center", "cam", "stare", "sad")], on="kai", push=0.3),
  ]},
]


def as_text(st):
    return "\n".join(f"{'N' if x['who'] == 'narrator' else x['who']}: {x['line'] or '(silent beat)'}" for x in st["shots"])
