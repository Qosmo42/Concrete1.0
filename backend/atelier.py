"""Atelier « analyse de document » : documents (courbes, tableaux) of the 2BAC SVT programme with a
BAC-style answer grid (décrire → interpréter → conclure), expected elements and a model answer.

The data are SIMPLIFIED values written for teaching (shape and orders of magnitude are those of
classic textbook experiments); they are labelled as such in the interface.
"""

DOCS = [
    {
        "id": "levures-respiration-fermentation",
        "chapter_slug": "c1-liberation-energie",
        "title": "Levures en aérobiose et en anaérobiose",
        "intro": "On cultive des levures dans deux milieux identiques contenant 10 mmol de glucose : l’un est aéré (aérobiose), l’autre privé de dioxygène (anaérobiose). Après 24 h on mesure :",
        "figure": {"type": "table", "columns": ["Condition", "Glucose consommé (mmol)", "CO₂ produit (mmol)", "Éthanol produit (mmol)", "Biomasse de levures formée (g)"],
                   "rows": [["Aérobiose", "10", "60", "0", "4,5"], ["Anaérobiose", "10", "20", "20", "0,5"]]},
        "question": "Analysez ces résultats et expliquez la différence de croissance des levures entre les deux conditions.",
        "steps": [
            {"key": "decrire", "label": "Décrire / comparer les résultats", "points": 2, "expected": [
                "Même quantité de glucose consommée (10 mmol) dans les deux cas",
                "Aérobiose : 60 mmol de CO₂, pas d’éthanol",
                "Anaérobiose : 20 mmol de CO₂ et 20 mmol d’éthanol",
                "Biomasse environ 9 fois plus grande en aérobiose (4,5 g contre 0,5 g)"]},
            {"key": "interpreter", "label": "Interpréter avec les connaissances", "points": 2, "expected": [
                "Aérobiose = respiration : C₆H₁₂O₆ + 6 O₂ → 6 CO₂ + 6 H₂O (6 CO₂ par glucose : 60 mmol)",
                "Anaérobiose = fermentation alcoolique : C₆H₁₂O₆ → 2 C₂H₅OH + 2 CO₂ (2 CO₂ et 2 éthanol par glucose)",
                "La respiration (glycolyse + cycle de Krebs + chaîne respiratoire) produit environ 36 à 38 ATP par glucose, la fermentation 2 ATP seulement",
                "L’éthanol garde beaucoup d’énergie : la dégradation du glucose est incomplète"]},
            {"key": "conclure", "label": "Conclure", "points": 1, "expected": [
                "La respiration fournit beaucoup plus d’énergie (ATP) que la fermentation, d’où une croissance bien plus importante en aérobiose"]},
        ],
        "model": "En aérobiose comme en anaérobiose, les levures consomment 10 mmol de glucose. En aérobiose elles produisent 60 mmol de CO₂ sans éthanol ; en anaérobiose 20 mmol de CO₂ et 20 mmol d’éthanol. La biomasse formée est environ 9 fois plus grande en aérobiose.\n\nEn présence d’O₂ les levures respirent : oxydation complète du glucose (6 CO₂ par glucose) qui produit 36 à 38 ATP par glucose. Sans O₂ elles fermentent : dégradation incomplète en éthanol et CO₂ (2 de chaque par glucose) qui ne produit que 2 ATP (glycolyse), l’éthanol gardant une grande partie de l’énergie.\n\nConclusion : le rendement énergétique de la respiration est bien supérieur à celui de la fermentation, ce qui explique la croissance plus forte des levures en aérobiose.",
    },
    {
        "id": "muscle-atp-phosphocreatine",
        "chapter_slug": "c2-muscle",
        "title": "ATP et phosphocréatine au cours d’un effort intense",
        "intro": "On mesure les concentrations d’ATP et de phosphocréatine dans un muscle de la cuisse pendant les 10 premières secondes d’un effort intense (sprint).",
        "figure": {"type": "line", "xLabel": "Temps (s)", "yLabel": "Concentration (mmol/kg)", "xMax": 10, "yMax": 25,
                   "series": [{"name": "Phosphocréatine", "points": [[0, 20], [2, 15], [4, 11], [6, 8], [8, 6], [10, 5]]},
                              {"name": "ATP", "points": [[0, 5], [2, 4.9], [4, 4.8], [6, 4.7], [8, 4.6], [10, 4.5]]}]},
        "question": "Décrivez l’évolution des deux courbes puis expliquez comment le muscle maintient sa concentration en ATP.",
        "steps": [
            {"key": "decrire", "label": "Décrire", "points": 2, "expected": [
                "La phosphocréatine diminue fortement : de 20 à 5 mmol/kg en 10 s",
                "L’ATP reste presque constant : de 5 à 4,5 mmol/kg",
                "Valeurs et unités citées"]},
            {"key": "interpreter", "label": "Interpréter", "points": 2, "expected": [
                "La contraction consomme de l’ATP (hydrolyse ATP → ADP + Pi par la myosine)",
                "L’ATP est régénéré aussitôt à partir de la phosphocréatine : PCr + ADP → créatine + ATP",
                "Réaction catalysée par la créatine kinase, voie rapide et anaérobie"]},
            {"key": "conclure", "label": "Conclure", "points": 1, "expected": [
                "Au début d’un effort intense, la phosphocréatine est la réserve qui régénère l’ATP et maintient sa concentration ; elle s’épuise en quelques secondes"]},
        ],
        "model": "Pendant les 10 premières secondes, la phosphocréatine passe de 20 à 5 mmol/kg alors que l’ATP reste presque stable (de 5 à 4,5 mmol/kg).\n\nLa contraction hydrolyse l’ATP (ATP → ADP + Pi). Le muscle le régénère immédiatement grâce à la phosphocréatine : PCr + ADP → créatine + ATP (créatine kinase), une voie très rapide qui n’utilise pas d’O₂.\n\nConclusion : la phosphocréatine est une réserve d’énergie à mobilisation immédiate qui maintient la concentration d’ATP au début de l’effort, mais elle s’épuise vite ; d’autres voies (glycolyse, respiration) prennent ensuite le relais.",
    },
    {
        "id": "adn-cycle-cellulaire",
        "chapter_slug": "c3-notion-information-genetique",
        "title": "Quantité d’ADN au cours du cycle cellulaire",
        "intro": "On mesure la quantité d’ADN par cellule (en unités arbitraires) dans des cellules en division, pendant un cycle cellulaire de 20 heures.",
        "figure": {"type": "line", "xLabel": "Temps (h)", "yLabel": "Quantité d’ADN par cellule (u.a.)", "xMax": 20, "yMax": 5,
                   "series": [{"name": "ADN", "points": [[0, 2], [6, 2], [8, 2.5], [10, 3], [12, 3.5], [14, 4], [18, 4], [18.6, 4], [19, 2], [20, 2]]}],
                   "markers": [{"x": 6, "label": "6 h"}, {"x": 14, "label": "14 h"}, {"x": 19, "label": "19 h"}]},
        "question": "Analysez la courbe et reliez chaque phase à une étape du cycle cellulaire.",
        "steps": [
            {"key": "decrire", "label": "Décrire", "points": 2, "expected": [
                "De 0 à 6 h, quantité constante : 2 u.a.",
                "De 6 à 14 h, elle double progressivement : de 2 à 4 u.a.",
                "De 14 à environ 18,6 h, constante à 4 u.a.",
                "Chute brutale à 2 u.a. vers 19 h"]},
            {"key": "interpreter", "label": "Interpréter", "points": 2, "expected": [
                "0–6 h : phase G1 (chromosomes à une chromatide)",
                "6–14 h : phase S, réplication semi-conservative de l’ADN",
                "14–18,6 h : phase G2, chromosomes à deux chromatides",
                "Chute : mitose (anaphase, séparation des chromatides puis cytodiérèse), chaque cellule fille reçoit 2 u.a."]},
            {"key": "conclure", "label": "Conclure", "points": 1, "expected": [
                "La réplication (phase S) puis la mitose assurent la transmission d’une information génétique identique aux cellules filles"]},
        ],
        "model": "La quantité d’ADN est constante à 2 u.a. de 0 à 6 h, double progressivement de 6 à 14 h pour atteindre 4 u.a., reste à 4 u.a. jusqu’à environ 18,6 h puis chute brutalement à 2 u.a. vers 19 h.\n\n0–6 h : phase G1. 6–14 h : phase S, réplication semi-conservative de l’ADN : chaque chromosome passe d’une à deux chromatides. 14–18,6 h : phase G2. La chute correspond à la mitose : à l’anaphase les chromatides sœurs se séparent, et après la cytodiérèse chaque cellule fille reçoit 2 u.a.\n\nConclusion : la réplication suivie de la mitose conserve la quantité d’ADN et l’information génétique d’une génération de cellules à la suivante.",
    },
    {
        "id": "immuno-reponse-secondaire",
        "chapter_slug": "c13-moyens-defense",
        "title": "Réponse primaire et réponse secondaire",
        "intro": "On injecte un antigène X à une souris au jour 0 puis une seconde fois au jour 30, et on dose les anticorps anti-X dans son sang.",
        "figure": {"type": "line", "xLabel": "Temps (jours)", "yLabel": "Anticorps anti-X (u.a.)", "xMax": 50, "yMax": 100,
                   "series": [{"name": "Anticorps anti-X", "points": [[0, 0], [5, 1], [8, 6], [12, 10], [18, 6], [25, 3], [30, 2], [32, 20], [35, 80], [40, 90], [50, 70]]}],
                   "markers": [{"x": 0, "label": "1re injection"}, {"x": 30, "label": "2e injection"}]},
        "question": "Comparez les deux réponses et expliquez la différence. Quelle application médicale repose sur ce phénomène ?",
        "steps": [
            {"key": "decrire", "label": "Décrire / comparer", "points": 2, "expected": [
                "Après la 1re injection : délai d’environ 5 jours, pic faible (≈ 10 u.a.) vers le 12e jour, puis baisse",
                "Après la 2e injection : délai très court (2 jours), pic beaucoup plus élevé (≈ 90 u.a.) et durable",
                "La réponse secondaire est plus rapide, plus intense et plus longue"]},
            {"key": "interpreter", "label": "Interpréter", "points": 2, "expected": [
                "1re injection : sélection, prolifération clonale et différenciation des lymphocytes B en plasmocytes (avec l’aide des LT4)",
                "Formation de lymphocytes B (et T) mémoire spécifiques de l’antigène X",
                "2e injection : les cellules mémoire, nombreuses, se différencient rapidement en plasmocytes"]},
            {"key": "conclure", "label": "Conclure / application", "points": 1, "expected": [
                "La mémoire immunitaire explique la réponse secondaire ; c’est le principe de la vaccination (et des rappels)"]},
        ],
        "model": "Après la première injection, les anticorps n’apparaissent qu’après environ 5 jours et atteignent un pic faible (≈ 10 u.a.) vers le 12e jour avant de diminuer. Après la seconde injection, ils apparaissent en 2 jours et atteignent ≈ 90 u.a., en restant élevés plus longtemps.\n\nLors du premier contact, les lymphocytes B spécifiques de X sont sélectionnés, prolifèrent et se différencient en plasmocytes producteurs d’anticorps (avec l’aide des LT4) ; une partie devient des cellules mémoire. Au second contact, ces cellules mémoire, plus nombreuses et plus réactives, produisent rapidement beaucoup de plasmocytes.\n\nConclusion : la réponse secondaire est due à la mémoire immunitaire ; c’est le principe de la vaccination, qui provoque une première réponse sans maladie, et des rappels.",
    },
    {
        "id": "geologie-foyers-sismiques",
        "chapter_slug": "c15-chaines-recentes",
        "title": "Répartition des foyers sismiques près d’une fosse océanique",
        "intro": "Le graphique donne la profondeur des foyers de séismes en fonction de leur distance à une fosse océanique (vers le continent), le long des Andes.",
        "figure": {"type": "line", "xLabel": "Distance à la fosse, vers le continent (km)", "yLabel": "Profondeur des foyers (km)", "xMax": 800, "yMax": 700,
                   "series": [{"name": "Foyers (tendance)", "points": [[0, 10], [100, 60], [200, 120], [300, 200], [400, 280], [500, 380], [600, 480], [700, 600]]}],
                   "note": "Plus la courbe monte, plus le foyer est profond."},
        "question": "Analysez la répartition des foyers et déduisez le phénomène géologique qui se produit dans cette région.",
        "steps": [
            {"key": "decrire", "label": "Décrire", "points": 2, "expected": [
                "Les foyers sont superficiels près de la fosse",
                "Leur profondeur augmente avec la distance à la fosse, côté continent, jusqu’à environ 600 km de profondeur à 700 km",
                "Ils s’alignent sur un plan incliné (plan de Wadati-Benioff)"]},
            {"key": "interpreter", "label": "Interpréter", "points": 2, "expected": [
                "Les séismes se produisent dans une lithosphère rigide qui s’enfonce dans le manteau",
                "La lithosphère océanique, plus dense, plonge sous la lithosphère continentale",
                "Ce plan incliné matérialise la plaque plongeante"]},
            {"key": "conclure", "label": "Conclure", "points": 1, "expected": [
                "C’est une zone de subduction : chaîne de subduction de type andin"]},
        ],
        "model": "Près de la fosse, les foyers sont superficiels ; leur profondeur augmente régulièrement en s’éloignant vers le continent, jusqu’à environ 600 km à 700 km de la fosse. Ils dessinent un plan incliné, le plan de Wadati-Benioff.\n\nLes séismes naissent dans une lithosphère rigide et froide : ce plan correspond à la lithosphère océanique, plus dense, qui s’enfonce dans le manteau sous la lithosphère continentale.\n\nConclusion : la région est une zone de subduction (marge active de type andin) ; c’est l’origine de la chaîne des Andes, avec son volcanisme andésitique.",
    },
]

BY_ID = {d["id"]: d for d in DOCS}


def public(doc: dict, with_answers: bool = False) -> dict:
    data = {k: doc[k] for k in ("id", "chapter_slug", "title", "intro", "figure", "question")}
    data["steps"] = [{k: s[k] for k in ("key", "label", "points")} | ({"expected": s["expected"]} if with_answers else {})
                     for s in doc["steps"]]
    if with_answers:
        data["model"] = doc["model"]
    data["total"] = sum(s["points"] for s in doc["steps"])
    return data
