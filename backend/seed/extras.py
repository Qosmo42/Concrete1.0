"""Library batch 2 (master upgrade, phase 2): extra exercises, questions and glossary terms.

Same rules as batch 1: written by an AI assistant, stored with origin="ai_draft",
verified=False, published=True, always shown with the "non vérifié" badge, and loaded
INSERT-ONLY by slug. Numerical data marked "données simplifiées" are illustrative values
chosen for teaching, not measurements from a cited study.

Exercise kinds: bac (problem in BAC style), application (direct use of the course),
graphique (read and interpret a graph or a table of measures), document (analyse documents
or compare situations), schema (complete or annotate a diagram).

Format per chapter slug:
  qcm:   (prompt, choices, correct indices, explanation, difficulty 1..3)
  vf:    (statement, is_true, explanation, difficulty)
  terms: (fr, ar, definition, simple explanation, example, related terms "a, b")
"""

EXTRAS = {
    # ------------------------------------------------------------------ Unité 1
    "c1-liberation-energie": dict(
        qcm=[
            ("Le bilan énergétique de la respiration d'une molécule de glucose est d'environ :",
             ["2 ATP", "36 à 38 ATP", "100 ATP", "4 ATP"], [1],
             "Glycolyse (2) + cycle de Krebs (2) + chaîne respiratoire (≈ 32 à 34) ; les manuels donnent 36 ou 38.", 1),
            ("Le cyanure bloque la chaîne respiratoire. Dans une suspension de mitochondries, il provoque :",
             ["L'arrêt de la consommation d'O₂", "L'arrêt de la synthèse d'ATP mitochondriale",
              "Une augmentation de la consommation d'O₂", "L'arrêt de la glycolyse"], [0, 1],
             "Sans transfert d'électrons vers l'O₂, plus de gradient de protons, donc plus d'ATP synthase active.", 2),
            ("Où se fait la réduction de l'O₂ en H₂O ?",
             ["Matrice, cycle de Krebs", "Membrane interne mitochondriale", "Hyaloplasme", "Membrane externe"], [1],
             "L'O₂ est l'accepteur final des électrons de la chaîne respiratoire, dans la membrane interne.", 2),
        ],
        vf=[("La fermentation lactique produit du CO₂.", False,
             "La fermentation lactique ne produit pas de CO₂ ; c'est la fermentation alcoolique qui en produit.", 1)],
        exercises=[dict(
            slug="ex-c1-mitochondries-o2", title="Consommation d'O₂ par des mitochondries isolées",
            kind="graphique", difficulty=2, duration=25,
            statement="""
On place une suspension de mitochondries isolées dans un milieu oxygéné et on mesure la concentration
d'O₂ du milieu. On ajoute successivement différentes substances (données simplifiées) :

| Temps (min) | 0 | 2 | 4 | 6 | 8 | 10 |
|---|---|---|---|---|---|---|
| Ajout au temps indiqué | — | glucose | pyruvate | — | cyanure | — |
| [O₂] (u.a.) | 100 | 100 | 100 | 80 | 60 | 60 |

1. Tracez (ou décrivez) l'évolution de la concentration d'O₂ en fonction du temps.
2. Pourquoi l'ajout de glucose ne modifie-t-il pas la consommation d'O₂ ?
3. Expliquez la consommation d'O₂ après l'ajout de pyruvate.
4. Interprétez l'effet du cyanure, sachant qu'il bloque le dernier complexe de la chaîne respiratoire.
""",
            correction="""
1. La concentration reste à 100 u.a. de 0 à 4 min, puis diminue régulièrement (≈ 10 u.a./min) de 4 à
   8 min, puis reste constante à 60 u.a. après 8 min.
2. Le glucose n'est pas utilisé par les mitochondries : la **glycolyse** se fait dans le **hyaloplasme**,
   absent de la suspension. Les mitochondries n'utilisent que le **pyruvate**.
3. Le pyruvate entre dans la matrice, est oxydé (décarboxylation oxydative puis **cycle de Krebs**) en
   produisant des transporteurs réduits (NADH,H⁺, FADH₂). Ceux-ci sont réoxydés par la **chaîne
   respiratoire** dont l'accepteur final est l'**O₂**, réduit en H₂O : l'O₂ est consommé.
4. Le cyanure bloque le transfert des électrons vers l'O₂ : l'O₂ n'est plus réduit, sa concentration
   reste constante. Conséquence : plus de gradient de protons, donc plus de synthèse d'ATP par l'ATP synthase.
""")],
        terms=[
            ("ATP synthase", "مركب ATP سنتاز", "Complexe protéique de la membrane interne mitochondriale qui synthétise l'ATP grâce au retour des protons vers la matrice.",
             "La turbine qui fabrique l'ATP.", "Bloquer la chaîne respiratoire supprime le gradient de protons : l'ATP synthase s'arrête.", "Mitochondrie, Chaîne respiratoire"),
            ("Accepteur final d'électrons", "المستقبل النهائي للإلكترونات", "Molécule qui reçoit les électrons en fin de chaîne de transport : l'O₂ dans la respiration, une molécule organique dans la fermentation.",
             "Celui qui récupère les électrons à la fin.", "En respiration, O₂ + 4 e⁻ + 4 H⁺ → 2 H₂O.", "Chaîne respiratoire, Fermentation"),
        ],
    ),
    "c2-muscle": dict(
        qcm=[
            ("Pendant un effort très bref (quelques secondes), la concentration d'ATP musculaire reste stable car :",
             ["La phosphocréatine régénère l'ATP", "Le muscle ne consomme pas d'ATP",
              "La respiration est immédiatement maximale", "L'ATP est importé du sang"], [0],
             "Phosphocréatine + ADP → créatine + ATP, réaction très rapide (créatine kinase).", 2),
            ("Lors de la contraction, quelle longueur ne change pas ?",
             ["Le sarcomère", "La bande A", "La bande I", "La zone H"], [1],
             "La bande A correspond à la longueur des filaments de myosine, constante.", 1),
            ("Le rôle des ions Ca²⁺ dans la contraction est de :",
             ["Démasquer les sites de fixation de la myosine sur l'actine", "Hydrolyser l'ATP",
              "Raccourcir les filaments d'actine", "Transmettre le message nerveux le long du nerf"], [0],
             "Libérés par le réticulum sarcoplasmique, ils permettent la formation des ponts actine-myosine.", 2),
        ],
        vf=[("En l'absence d'ATP, les têtes de myosine restent fixées à l'actine (rigidité).", True,
             "L'ATP est nécessaire pour détacher la tête de myosine : c'est la rigidité cadavérique.", 2)],
        exercises=[dict(
            slug="ex-c2-phosphocreatine", title="ATP et phosphocréatine au cours d'un effort",
            kind="graphique", difficulty=2, duration=20,
            statement="""
On mesure, dans un muscle de grenouille, les quantités d'ATP et de phosphocréatine (PC) avant et après
une série de contractions (données simplifiées, en µmol/g de muscle).

| Situation | ATP avant | ATP après | PC avant | PC après |
|---|---|---|---|---|
| Muscle normal | 1,2 | 1,2 | 3,0 | 1,8 |
| Muscle traité par un inhibiteur de la créatine kinase | 1,2 | 0,8 | 3,0 | 3,0 |

1. Comparez les résultats des deux muscles.
2. Écrivez la réaction catalysée par la créatine kinase.
3. Expliquez pourquoi, dans le muscle normal, la quantité d'ATP ne varie pas alors que le muscle en consomme.
4. Que montre l'expérience avec l'inhibiteur ?
""",
            correction="""
1. Muscle normal : l'ATP reste constant (1,2) et la PC diminue (3,0 → 1,8). Muscle traité : l'ATP
   diminue (1,2 → 0,8) et la PC reste constante.
2. Phosphocréatine + ADP → créatine + ATP (créatine kinase).
3. L'ATP hydrolysé par la contraction (ATP → ADP + Pi) est **immédiatement régénéré** à partir de la
   phosphocréatine : la consommation de PC compense la consommation d'ATP.
4. Si la créatine kinase est bloquée, la PC n'est plus utilisée et l'ATP consommé n'est plus régénéré :
   l'ATP est bien la **source directe** d'énergie de la contraction, et la PC une **réserve** qui sert à
   le régénérer rapidement.
""")],
        terms=[
            ("Créatine kinase", "كرياتين كيناز", "Enzyme qui transfère le phosphate de la phosphocréatine à l'ADP pour reformer de l'ATP.",
             "L'enzyme de la recharge express de l'ATP.", "Bloquée par un inhibiteur, l'ATP du muscle baisse dès les premières contractions.", "Phosphocréatine, ATP"),
            ("Pont actomyosine", "قنطرة أكتين-ميوزين", "Liaison temporaire entre une tête de myosine et un filament d'actine, qui permet le glissement des filaments.",
             "La main de la myosine qui tire sur la corde d'actine.", "Chaque cycle de pont consomme une molécule d'ATP.", "Actine, Myosine, Sarcomère"),
        ],
    ),
    # ------------------------------------------------------------------ Unité 2
    "c3-notion-information-genetique": dict(
        qcm=[
            ("Dans l'expérience de Meselson et Stahl, après une génération en milieu ¹⁴N, l'ADN est :",
             ["100 % lourd", "100 % hybride (intermédiaire)", "50 % lourd et 50 % léger", "100 % léger"], [1],
             "Chaque molécule garde un brin ancien (¹⁵N) et un brin nouveau (¹⁴N).", 2),
            ("Dans l'ADN, si A = 30 %, alors G vaut :", ["30 %", "20 %", "40 %", "70 %"], [1],
             "A = T = 30 %, donc G + C = 40 %, G = C = 20 %.", 1),
            ("La réplication de l'ADN a lieu pendant :", ["La phase G1", "La phase S", "La métaphase", "L'anaphase"], [1],
             "S = synthèse : la quantité d'ADN double.", 1),
        ],
        vf=[("Après la réplication, chaque chromosome est formé de deux chromatides identiques.", True,
             "Les deux chromatides portent des molécules d'ADN identiques.", 1)],
        exercises=[dict(
            slug="ex-c3-meselson-stahl", title="Le mode de réplication de l'ADN (Meselson et Stahl)",
            kind="document", difficulty=2, duration=25,
            statement="""
Des bactéries cultivées longtemps sur un milieu contenant de l'azote lourd ¹⁵N ont un ADN « lourd ».
On les transfère sur un milieu à azote léger ¹⁴N et on analyse leur ADN par centrifugation après
chaque génération. Résultats :

| Génération | ADN lourd | ADN hybride | ADN léger |
|---|---|---|---|
| 0 | 100 % | 0 % | 0 % |
| 1 | 0 % | 100 % | 0 % |
| 2 | 0 % | 50 % | 50 % |
| 3 | 0 % | 25 % | 75 % |

Trois hypothèses sont proposées : réplication **conservative** (la molécule mère reste intacte),
**semi-conservative** (chaque molécule fille garde un brin ancien) et **dispersive**.

1. Quelle hypothèse est éliminée par le résultat de la génération 1 ? Justifiez.
2. Quelle hypothèse est éliminée par le résultat de la génération 2 ? Justifiez.
3. Conclure et représenter par un schéma les molécules d'ADN des générations 1 et 2.
""",
            correction="""
1. Une réplication **conservative** donnerait à la génération 1 : 50 % lourd + 50 % léger. On observe
   100 % hybride : elle est éliminée.
2. Une réplication **dispersive** donnerait des molécules toutes intermédiaires, de plus en plus légères,
   sans jamais d'ADN totalement léger. On observe 50 % hybride et 50 % léger : elle est éliminée.
3. La réplication est **semi-conservative** : chaque molécule fille est formée d'un brin ancien
   (matrice) et d'un brin néoformé.
   - Génération 1 : 2 molécules [¹⁵N | ¹⁴N].
   - Génération 2 : 2 molécules [¹⁵N | ¹⁴N] + 2 molécules [¹⁴N | ¹⁴N].
""")],
        terms=[
            ("Complémentarité des bases", "تكامل القواعد", "Appariement spécifique A–T (2 liaisons hydrogène) et G–C (3 liaisons hydrogène) entre les deux brins de l'ADN.",
             "A va avec T, G va avec C.", "Si un brin est ATGC, le brin complémentaire est TACG.", "ADN, Nucléotide"),
            ("ADN polymérase", "أنزيم ADN بوليميراز", "Enzyme qui synthétise un brin d'ADN en ajoutant des nucléotides complémentaires d'un brin matrice.",
             "La machine qui recopie l'ADN.", "Pendant la phase S, l'ADN polymérase copie chaque brin.", "Réplication semi-conservative"),
        ],
    ),
    "c4-expression-information-genetique": dict(
        qcm=[
            ("Le code génétique est dit redondant car :",
             ["Un acide aminé peut être codé par plusieurs codons", "Un codon code plusieurs acides aminés",
              "Il est différent chez chaque espèce", "Il contient des introns"], [0],
             "Exemple : GGA, GGC, GGG et GGU codent tous la glycine.", 1),
            ("Une substitution qui remplace un codon par un codon stop provoque :",
             ["Une protéine raccourcie", "Une protéine plus longue", "Aucun effet", "Un décalage du cadre de lecture"], [0],
             "La traduction s'arrête prématurément.", 2),
            ("La transcription se déroule :", ["Dans le noyau", "Dans le cytoplasme sur les ribosomes", "Dans la mitochondrie seulement", "Dans le réticulum"], [0],
             "Chez les eucaryotes, l'ARNm est produit dans le noyau puis migre vers le cytoplasme.", 1),
        ],
        vf=[("Une délétion d'un seul nucléotide décale le cadre de lecture.", True,
             "Tous les codons situés après la délétion sont modifiés.", 2)],
        exercises=[dict(
            slug="ex-c4-code-genetique", title="Traduire une séquence et prévoir l'effet de mutations",
            kind="application", difficulty=1, duration=15,
            statement="""
Voici un fragment du **brin non transcrit** d'un gène (lu de gauche à droite) :

`ATG TTC GGA TGG CAC`

Extrait du code génétique : AUG = Met ; UUC = Phe ; GGA = Gly ; GGG = Gly ; UGG = Trp ; UGA = Stop ;
CAC = His.

1. Donnez la séquence de l'ARNm correspondant.
2. Donnez la séquence des acides aminés.
3. Mutation 1 : le 9ᵉ nucléotide A devient G. Quelle est la conséquence ?
4. Mutation 2 : le 12ᵉ nucléotide G devient A. Quelle est la conséquence ?
""",
            correction="""
1. L'ARNm a la même séquence que le brin non transcrit, avec U à la place de T :
   **AUG UUC GGA UGG CAC**.
2. **Met – Phe – Gly – Trp – His**.
3. GGA → GGG : GGG code aussi Gly. La protéine est inchangée : **mutation silencieuse** (redondance du code).
4. UGG → UGA : codon **stop**. La traduction s'arrête après Gly : protéine **Met – Phe – Gly**, raccourcie
   et probablement non fonctionnelle (mutation non-sens).
""")],
        terms=[
            ("Code génétique", "الرمز الوراثي", "Système de correspondance entre les codons de l'ARNm et les acides aminés ; universel et redondant.",
             "Le dictionnaire codon → acide aminé.", "AUG code la méthionine et sert de codon d'initiation.", "Codon, Traduction"),
            ("ARN de transfert", "ARN الناقل", "Petit ARN portant un acide aminé et un anticodon complémentaire d'un codon de l'ARNm.",
             "Le livreur d'acides aminés au ribosome.", "L'ARNt d'anticodon UAC apporte la méthionine au codon AUG.", "Codon, Traduction"),
        ],
    ),
    "c5-genie-genetique": dict(
        qcm=[
            ("Une enzyme de restriction coupe l'ADN :",
             ["Au niveau de séquences spécifiques", "Au hasard", "Seulement l'ARN", "Uniquement au niveau des gènes"], [0],
             "Chaque enzyme reconnaît une courte séquence, souvent palindromique (ex. EcoRI : GAATTC).", 1),
            ("Dans une électrophorèse, les fragments d'ADN les plus courts :",
             ["Migrent le plus loin", "Restent près du puits", "Migrent vers le pôle négatif", "Ne migrent pas"], [0],
             "L'ADN, chargé négativement, migre vers le pôle + ; les petits fragments vont plus vite.", 2),
            ("Le rôle de la ligase est de :", ["Souder des fragments d'ADN", "Couper l'ADN", "Amplifier l'ADN", "Traduire l'ARNm"], [0],
             "Elle relie le gène d'intérêt au plasmide ouvert.", 1),
        ],
        vf=[("La PCR permet d'obtenir des millions de copies d'un fragment d'ADN.", True,
             "Chaque cycle double le nombre de copies : 2ⁿ après n cycles.", 1)],
        exercises=[dict(
            slug="ex-c5-carte-restriction", title="Carte de restriction et électrophorèse",
            kind="schema", difficulty=2, duration=20,
            statement="""
Un fragment d'ADN linéaire de **10 kb** (kilobases) possède deux sites de coupure de l'enzyme EcoRI,
situés à 3 kb et à 7 kb de son extrémité gauche.

1. Représentez le fragment par un trait gradué et placez les sites EcoRI.
2. Quels fragments obtient-on après digestion complète par EcoRI ?
3. Combien de bandes observe-t-on après électrophorèse ? Justifiez.
4. Dessinez le gel attendu, en indiquant le puits, le sens de migration et la place relative des bandes.
""",
            correction="""
1. Trait de 0 à 10 kb, sites à 3 kb et 7 kb.
2. Trois fragments : **3 kb** (0–3), **4 kb** (3–7) et **3 kb** (7–10).
3. **Deux bandes** : les deux fragments de 3 kb ont la même taille et migrent ensemble (la bande de 3 kb
   est plus intense) ; le fragment de 4 kb forme une autre bande.
4. Puits en haut, migration vers le pôle + ; la bande de 4 kb est plus proche du puits, la bande de 3 kb
   plus loin (les petits fragments migrent plus vite).
""")],
        terms=[
            ("Électrophorèse", "الهجرة الكهربائية", "Technique qui sépare des fragments d'ADN selon leur taille dans un gel soumis à un champ électrique.",
             "Une course où les petits fragments vont plus loin.", "Comparer les bandes d'ADN de deux individus (empreinte génétique).", "Enzyme de restriction, PCR"),
            ("Ligase", "أنزيم الليغاز", "Enzyme qui relie deux fragments d'ADN par des liaisons phosphodiester.",
             "La colle de l'ADN.", "Insertion du gène de l'insuline dans un plasmide.", "Plasmide, OGM"),
        ],
    ),
    "c6-meiose-fecondation": dict(
        qcm=[
            ("Chez l'Homme (2n = 46), le brassage interchromosomique seul permet :",
             ["2²³ gamètes différents", "46 gamètes différents", "2 gamètes différents", "23² gamètes différents"], [0],
             "2²³ ≈ 8,4 millions de combinaisons de chromosomes.", 2),
            ("La réduction du nombre de chromosomes se fait pendant :",
             ["La division réductionnelle (méiose I)", "La division équationnelle (méiose II)", "La fécondation", "L'interphase"], [0],
             "En anaphase I, les chromosomes homologues se séparent.", 1),
            ("Le crossing-over se produit en :", ["Prophase I", "Métaphase II", "Anaphase II", "Télophase I"], [0],
             "Entre chromatides de chromosomes homologues appariés (tétrades).", 1),
        ],
        vf=[("La méiose II ressemble à une mitose de cellule haploïde.", True,
             "Les chromatides sœurs se séparent, sans réduction du nombre de chromosomes.", 2)],
        exercises=[dict(
            slug="ex-c6-mitose-meiose", title="Comparer la mitose et la méiose",
            kind="document", difficulty=1, duration=20,
            statement="""
On considère une cellule à **2n = 4** chromosomes.

1. Recopiez et complétez le tableau :

| Critère | Mitose | Méiose |
|---|---|---|
| Nombre de divisions | | |
| Nombre de cellules obtenues | | |
| Nombre de chromosomes des cellules filles | | |
| Appariement des homologues | | |
| Cellules filles identiques entre elles ? | | |

2. Schématisez l'anaphase I et l'anaphase II de la méiose pour cette cellule.
3. Expliquez pourquoi la méiose et la fécondation assurent la stabilité du caryotype d'une génération à l'autre.
""",
            correction="""
1.
| Critère | Mitose | Méiose |
|---|---|---|
| Nombre de divisions | 1 | 2 |
| Nombre de cellules obtenues | 2 | 4 |
| Nombre de chromosomes | 2n = 4 | n = 2 |
| Appariement des homologues | non | oui (prophase I) |
| Cellules identiques ? | oui | non (brassages) |

2. Anaphase I : chaque pôle reçoit **un chromosome de chaque paire**, à deux chromatides (2 chromosomes
   par pôle). Anaphase II : les **chromatides sœurs** se séparent (2 chromosomes à une chromatide par pôle).
3. La méiose divise par deux le nombre de chromosomes (2n → n) et la fécondation le rétablit (n + n = 2n) :
   le nombre de chromosomes de l'espèce reste constant.
""")],
        terms=[
            ("Brassage interchromosomique", "التخليط البيصبغي", "Répartition aléatoire et indépendante des chromosomes homologues de chaque paire lors de l'anaphase I.",
             "Chaque paire se sépare au hasard.", "Pour 2n = 46 : 2²³ combinaisons possibles.", "Méiose, Crossing-over"),
            ("Tétrade", "الرباعي", "Paire de chromosomes homologues appariés en prophase I, formée de quatre chromatides.",
             "Deux chromosomes collés, quatre chromatides.", "C'est au niveau des tétrades que se produit le crossing-over.", "Crossing-over, Méiose"),
        ],
    ),
    "c7-lois-statistiques": dict(
        qcm=[
            ("Un croisement test qui donne 4 phénotypes en proportions égales (25 % chacun) indique :",
             ["Deux gènes indépendants", "Deux gènes liés sans crossing-over", "Un seul gène", "Un gène lié au sexe"], [0],
             "Le F1 dihybride produit 4 types de gamètes équiprobables.", 2),
            ("Le pourcentage de recombinés d'un croisement test est 18 %. La distance entre les deux gènes est :",
             ["18 cM", "82 cM", "9 cM", "36 cM"], [0], "1 % de recombinés = 1 centimorgan.", 1),
            ("En F2 d'un dihybridisme à gènes indépendants (dominance complète), les proportions sont :",
             ["9/16, 3/16, 3/16, 1/16", "1/4, 1/2, 1/4", "3/4, 1/4", "1/16 pour chaque phénotype"], [0], "Rapport classique 9/3/3/1.", 1),
        ],
        vf=[("Plus deux gènes liés sont éloignés, plus le pourcentage de recombinés est élevé.", True,
             "Les crossing-over entre eux sont plus probables.", 2)],
        exercises=[dict(
            slug="ex-c7-genes-lies", title="Gènes liés : calcul d'une distance génétique",
            kind="bac", difficulty=3, duration=30,
            statement="""
Chez la drosophile, on croise une femelle F1 hétérozygote pour deux gènes (couleur du corps b⁺/b,
forme des ailes vg⁺/vg) avec un mâle double récessif [b vg]. On obtient :

| Phénotype | Effectif |
|---|---|
| [b⁺ vg⁺] | 415 |
| [b vg] | 405 |
| [b⁺ vg] | 92 |
| [b vg⁺] | 88 |

1. Comment appelle-t-on ce type de croisement et quel est son intérêt ?
2. Les deux gènes sont-ils indépendants ou liés ? Justifiez.
3. Identifiez les phénotypes parentaux et recombinés, et expliquez l'origine des recombinés.
4. Calculez la distance entre les deux gènes.
5. Établissez l'échiquier de croisement (en écriture chromosomique).
""",
            correction="""
1. **Croisement test** (test-cross) : le parent double récessif ne fournit que des gamètes (b vg) ; les
   phénotypes des descendants reflètent directement les gamètes de la femelle F1.
2. Avec des gènes indépendants on aurait 4 phénotypes à 25 % chacun. Ici deux phénotypes dominent
   (82 %) : les gènes sont **liés** (sur le même chromosome).
3. Parentaux (majoritaires) : [b⁺ vg⁺] et [b vg] = 820. Recombinés (minoritaires) : [b⁺ vg] et
   [b vg⁺] = 180. Les recombinés proviennent de gamètes formés après un **crossing-over** entre les
   deux gènes en prophase I chez la femelle.
4. % recombinés = 180 / 1000 × 100 = **18 %** → distance = **18 cM**.
5. Femelle (b⁺ vg⁺ // b vg) × mâle (b vg // b vg). Gamètes femelles : b⁺ vg⁺ (41 %), b vg (41 %),
   b⁺ vg (9 %), b vg⁺ (9 %) ; gamète mâle : b vg (100 %). Descendants dans les mêmes proportions.
""")],
        terms=[
            ("Centimorgan", "سنتيمورغان", "Unité de distance génétique : 1 cM correspond à 1 % de recombinés.",
             "L'unité de la carte des gènes.", "18 % de recombinés → gènes distants de 18 cM.", "Carte factorielle, Crossing-over"),
            ("Gènes liés", "مورثات مرتبطة", "Gènes situés sur le même chromosome, transmis ensemble sauf en cas de crossing-over.",
             "Des gènes qui voyagent ensemble.", "Test-cross donnant deux phénotypes parentaux majoritaires.", "Carte factorielle, Croisement test"),
        ],
    ),
    "c8-genetique-humaine": dict(
        qcm=[
            ("Une maladie récessive liée à l'X touche surtout :", ["Les garçons", "Les filles", "Les deux sexes de façon égale", "Seulement les adultes"], [0],
             "Un seul allèle muté suffit chez le garçon (XY).", 1),
            ("Deux parents sains ont un enfant atteint d'une maladie autosomique. On conclut que l'allèle est :",
             ["Récessif", "Dominant", "Lié à l'Y", "Codominant"], [0], "Les parents sont hétérozygotes porteurs sains.", 1),
            ("Le risque pour un couple d'hétérozygotes d'avoir un enfant atteint d'une maladie autosomique récessive est :",
             ["1/4", "1/2", "3/4", "1/8"], [0], "Aa × Aa → 1/4 aa.", 1),
        ],
        vf=[("Un père atteint d'une maladie récessive liée à l'X transmet l'allèle à tous ses fils.", False,
             "Il transmet son X à ses filles et son Y à ses fils.", 2)],
        exercises=[dict(
            slug="ex-c8-hemophilie", title="L'hémophilie : calcul de risque",
            kind="application", difficulty=2, duration=20,
            statement="""
L'hémophilie A est due à un allèle récessif **h** porté par le chromosome X. Une femme dont le père
était hémophile épouse un homme non hémophile.

1. Quel est le génotype de cette femme ? Justifiez.
2. Établissez l'échiquier de croisement du couple.
3. Quelle est la probabilité que ce couple ait :
   a. un enfant hémophile ?
   b. un garçon hémophile, sachant que l'enfant est un garçon ?
   c. une fille hémophile ?
""",
            correction="""
1. Son père, hémophile (Xʰ Y), lui a forcément transmis son Xʰ. Elle n'est pas malade, donc elle porte
   un X normal : **Xᴴ Xʰ** (conductrice).
2. Mère Xᴴ Xʰ × père Xᴴ Y. Gamètes : Xᴴ (1/2), Xʰ (1/2) × Xᴴ (1/2), Y (1/2).
   Enfants : Xᴴ Xᴴ (1/4), Xᴴ Xʰ (1/4), Xᴴ Y (1/4), Xʰ Y (1/4).
3. a. **1/4** (seul Xʰ Y est malade). b. **1/2** des garçons. c. **0** : toutes les filles reçoivent le Xᴴ du père.
""")],
        terms=[
            ("Hérédité liée au sexe", "الوراثة المرتبطة بالجنس", "Transmission d'un caractère dont le gène est porté par un chromosome sexuel (le plus souvent X).",
             "Le gène est sur le chromosome X ou Y.", "Hémophilie, daltonisme.", "Arbre généalogique, Caryotype"),
            ("Porteur sain", "حامل سليم", "Individu hétérozygote qui possède un allèle morbide récessif sans être malade.",
             "Il a l'allèle mais pas la maladie.", "Deux porteurs sains de la mucoviscidose ont un risque de 1/4 d'avoir un enfant atteint.", "Hétérozygote"),
        ],
    ),
    # ------------------------------------------------------------------ Unité 4
    "c9-hardy-weinberg": dict(
        qcm=[
            ("Dans une population à l'équilibre, q² = 0,01. La fréquence des hétérozygotes est d'environ :",
             ["0,18", "0,01", "0,99", "0,5"], [0], "q = 0,1 ; p = 0,9 ; 2pq = 0,18.", 2),
            ("Laquelle de ces conditions n'est PAS requise par la loi de Hardy-Weinberg ?",
             ["Une sélection naturelle forte", "Une grande population", "La panmixie", "L'absence de migration"], [0],
             "L'équilibre suppose l'absence de sélection.", 1),
            ("La somme p + q vaut :", ["1", "0,5", "2", "p²"], [0], "Pour un gène à deux allèles.", 1),
        ],
        vf=[("Le test du χ² permet de vérifier si une population est à l'équilibre de Hardy-Weinberg.", True,
             "On compare les effectifs observés et les effectifs théoriques.", 2)],
        exercises=[dict(
            slug="ex-c9-albinisme", title="Fréquence des porteurs sains d'albinisme",
            kind="application", difficulty=2, duration=15,
            statement="""
L'albinisme est dû à un allèle autosomique récessif **a**. Dans une population supposée à l'équilibre
de Hardy-Weinberg, on compte **1 albinos pour 10 000 naissances** (données simplifiées).

1. Calculez la fréquence q de l'allèle a et p de l'allèle A.
2. Calculez la fréquence des hétérozygotes. Exprimez-la sous la forme « 1 personne sur … ».
3. Comparez le nombre de porteurs sains au nombre d'albinos et commentez pour le dépistage.
""",
            correction="""
1. q² = 1/10 000 = 0,0001 → **q = 0,01** ; **p = 1 − q = 0,99**.
2. 2pq = 2 × 0,99 × 0,01 = **0,0198**, soit environ **1 personne sur 50**.
3. Il y a environ 200 fois plus de porteurs sains (0,0198) que d'albinos (0,0001) : la grande majorité
   des allèles a est « cachée » chez les hétérozygotes, qu'on ne peut pas repérer à leur phénotype.
""")],
        terms=[
            ("Fréquence génotypique", "تردد النمط الوراثي", "Proportion d'un génotype dans une population (ex. f(AA)).",
             "La part d'un génotype dans la population.", "À l'équilibre : f(AA) = p², f(Aa) = 2pq, f(aa) = q².", "Fréquence allélique, Loi de Hardy-Weinberg"),
            ("Test du χ²", "اختبار كاي مربع", "Test statistique qui compare des effectifs observés à des effectifs théoriques.",
             "Vérifie si l'écart est dû au hasard.", "χ² calculé < χ² du tableau → l'écart n'est pas significatif.", "Loi de Hardy-Weinberg"),
        ],
    ),
    "c10-facteurs-variation": dict(
        qcm=[
            ("La dérive génétique a un effet plus marqué :", ["Dans les petites populations", "Dans les grandes populations",
              "Uniquement chez les bactéries", "Seulement en présence de sélection"], [0], "Le hasard d'échantillonnage pèse plus quand l'effectif est faible.", 1),
            ("La fréquence élevée de l'allèle de la drépanocytose dans les régions à paludisme s'explique par :",
             ["L'avantage des hétérozygotes face au paludisme", "Les mutations fréquentes dues au paludisme",
              "La dérive génétique seule", "Une migration massive"], [0], "Les hétérozygotes AS résistent mieux au paludisme.", 3),
            ("Les mutations sont :", ["La source de nouveaux allèles", "Toujours avantageuses", "Toujours dirigées par le milieu", "Sans effet sur les populations"], [0],
             "Elles sont aléatoires ; la sélection trie ensuite.", 1),
        ],
        vf=[("La migration entre deux populations tend à rapprocher leurs fréquences alléliques.", True,
             "Le flux génique homogénéise les pools génétiques.", 2)],
        exercises=[dict(
            slug="ex-c10-drepanocytose", title="Drépanocytose et paludisme",
            kind="document", difficulty=3, duration=25,
            statement="""
La drépanocytose est due à un allèle **S** du gène de l'hémoglobine ; l'allèle normal est **A**.
- Les homozygotes SS sont gravement malades et, sans traitement, ont peu de descendants.
- Les hétérozygotes AS ont peu de symptômes et sont **moins atteints par le paludisme** que les AA.
- Fréquence de l'allèle S (données simplifiées) : 0,15 dans une région d'Afrique où le paludisme est
  fréquent ; moins de 0,01 dans une région sans paludisme.

1. Quel facteur devrait faire diminuer la fréquence de S ? Justifiez.
2. Expliquez pourquoi la fréquence de S reste élevée dans la région impaludée.
3. Pourquoi est-elle faible dans la région sans paludisme ?
4. Quel facteur de variation de la diversité génétique ce document illustre-t-il ?
""",
            correction="""
1. La **sélection naturelle** contre les SS : ils ont peu de descendants, donc transmettent peu l'allèle S.
2. Dans la région impaludée, les **hétérozygotes AS** survivent mieux que les AA (résistance au paludisme)
   et que les SS (pas de maladie grave) : ils sont **avantagés** et transmettent l'allèle S, qui se maintient.
3. Sans paludisme, l'avantage des AS disparaît ; seule reste la sélection contre les SS : la fréquence de S
   diminue.
4. La **sélection naturelle**, dont l'effet dépend du **milieu** (avantage de l'hétérozygote).
""")],
        terms=[
            ("Effet fondateur", "تأثير المؤسس", "Forme de dérive génétique : une nouvelle population fondée par peu d'individus n'a qu'une partie de la diversité de la population d'origine.",
             "Quelques fondateurs, peu de diversité.", "Fréquence élevée de certaines maladies génétiques dans des populations isolées.", "Dérive génétique"),
            ("Valeur sélective", "القيمة الانتقائية", "Capacité relative d'un génotype à survivre et à se reproduire dans un milieu donné.",
             "Qui laisse le plus de descendants.", "Les AS ont une meilleure valeur sélective que les AA en zone de paludisme.", "Sélection naturelle"),
        ],
    ),
    "c11-espece": dict(
        qcm=[
            ("Le mulet (cheval × ânesse ou âne × jument) est généralement stérile parce que :",
             ["Ses chromosomes ne peuvent pas s'apparier correctement en méiose", "Il n'a pas de gonades",
              "Il est haploïde", "Il manque de nourriture"], [0], "Il reçoit 32 chromosomes du cheval et 31 de l'âne (63) : appariement impossible.", 2),
            ("La spéciation allopatrique commence par :", ["Une séparation géographique", "Une mutation unique",
              "L'hybridation", "Une migration intense entre populations"], [0], "Les populations isolées évoluent ensuite indépendamment.", 1),
            ("Lesquels sont des mécanismes d'isolement reproducteur ?",
             ["Parades nuptiales différentes", "Périodes de reproduction décalées", "Hybrides stériles", "Même habitat et même période"], [0, 1, 2],
             "Isolements comportemental, temporel et post-zygotique.", 2),
        ],
        vf=[("Deux populations peuvent devenir deux espèces sans aucune barrière géographique.", True,
             "C'est la spéciation sympatrique (ex. décalage des périodes de reproduction).", 3)],
        exercises=[
            dict(slug="ex-c11-hybrides", title="Cheval, âne et mulet : le critère d'interfécondité",
                 kind="document", difficulty=2, duration=20,
                 statement="""
Le cheval possède **2n = 64** chromosomes et l'âne **2n = 62**. Leur croisement donne un hybride, le
mulet (ou le bardot), robuste mais en général **stérile**.

1. Combien de chromosomes le mulet reçoit-il de chacun de ses parents ? Quel est son nombre total ?
2. Expliquez pourquoi la méiose est très perturbée chez le mulet.
3. Le cheval et l'âne appartiennent-ils à la même espèce ? Justifiez avec la définition de l'espèce.
4. De quel type d'isolement reproducteur s'agit-il ?
""",
                 correction="""
1. Gamète de cheval : n = 32 ; gamète d'âne : n = 31. Le mulet possède **63 chromosomes**.
2. Les chromosomes d'origine cheval et d'origine âne ne sont pas homologues deux à deux et leur nombre
   est impair : l'**appariement en prophase I** est impossible ou incorrect, la méiose ne produit pas
   (ou très rarement) de gamètes viables.
3. Non : ils peuvent se croiser mais leur descendance n'est **pas fertile**. Or une espèce est un ensemble
   d'individus **interféconds dont la descendance est fertile**.
4. Un **isolement post-zygotique** (stérilité des hybrides).
"""),
            dict(slug="ex-c11-speciation", title="Deux populations séparées par une barrière",
                 kind="bac", difficulty=3, duration=30,
                 statement="""
(Situation simplifiée à but pédagogique.) Une population de petits rongeurs vivait sur un plateau. La
formation d'un canyon profond l'a séparée en deux populations P1 (rive nord) et P2 (rive sud), sans
échanges entre elles depuis des milliers d'années. Aujourd'hui :
- le milieu de la rive sud est plus sec, et 70 % des individus de P2 ont un pelage clair contre 10 % dans P1 ;
- au laboratoire, des individus de P1 et P2 mis ensemble ne s'accouplent presque jamais, car leurs
  parades nuptiales diffèrent.

1. Quel événement a déclenché la séparation des deux populations ?
2. Proposez une explication à la différence de couleur du pelage, en citant les facteurs de variation.
3. Peut-on parler de deux espèces ? Discutez en utilisant le critère d'interfécondité.
4. Nommez ce mode de spéciation et résumez ses étapes.
""",
                 correction="""
1. Une **barrière géographique** (le canyon) qui empêche le **flux génique** entre P1 et P2.
2. Des **mutations** apparaissent au hasard dans chaque population ; sur la rive sud plus sèche, la
   **sélection naturelle** favorise le pelage clair (meilleur camouflage, par exemple) ; la **dérive
   génétique** a aussi pu modifier les fréquences. Les pools génétiques divergent.
3. Les individus ne s'accouplent presque plus : il existe un **isolement reproducteur comportemental**
   (pré-zygotique). Si cet isolement est complet et persistant, P1 et P2 sont devenues deux espèces ; pour
   conclure de façon certaine, il faudrait vérifier si d'éventuels hybrides sont fertiles.
4. **Spéciation allopatrique** : séparation géographique → évolution indépendante (mutations, sélection,
   dérive) → apparition d'un isolement reproducteur → deux espèces, même si la barrière disparaît.
"""),
        ],
        terms=[
            ("Spéciation allopatrique", "التنوع الأبوي المنفصل جغرافيا", "Formation de nouvelles espèces à partir de populations séparées par une barrière géographique.",
             "Séparées par la géographie, elles deviennent différentes.", "Populations d'une même espèce séparées par un canyon ou un bras de mer.", "Spéciation, Isolement reproducteur"),
            ("Hybride", "الهجين", "Descendant issu du croisement de deux individus d'espèces (ou de variétés) différentes.",
             "Le petit de deux parents différents.", "Le mulet, hybride du cheval et de l'âne, est en général stérile.", "Espèce, Isolement reproducteur"),
        ],
    ),
    # ------------------------------------------------------------------ Unité 5
    "c12-soi-non-soi": dict(
        qcm=[
            ("Un receveur du groupe A peut recevoir des hématies :", ["A", "O", "B", "AB"], [0, 1],
             "Ses anti-B agglutineraient les hématies B et AB.", 2),
            ("Le rejet d'une greffe entre deux individus non apparentés est dû surtout :",
             ["Aux différences de molécules du CMH", "Aux groupes sanguins seulement", "À l'âge du donneur", "Au lysozyme"], [0],
             "Les cellules du greffon portent un CMH reconnu comme non-soi.", 1),
            ("Un rejet plus rapide d'une deuxième greffe du même donneur montre :",
             ["L'existence d'une mémoire immunitaire", "Que le greffon est compatible", "Une réponse non spécifique", "L'absence de lymphocytes"], [0],
             "Réponse secondaire due aux lymphocytes mémoire.", 2),
        ],
        vf=[("Une autogreffe (greffe sur le même individu) n'est pas rejetée.", True,
             "Le greffon porte le même CMH : il est reconnu comme soi.", 1)],
        exercises=[
            dict(slug="ex-c12-transfusion", title="Compatibilités transfusionnelles ABO",
                 kind="application", difficulty=1, duration=15,
                 statement="""
On dispose de poches de sang (hématies) des groupes A, B, AB et O.

1. Recopiez et complétez le tableau des transfusions possibles (« + » possible, « − » impossible) :

| Donneur → / Receveur ↓ | A | B | AB | O |
|---|---|---|---|---|
| A | | | | |
| B | | | | |
| AB | | | | |
| O | | | | |

2. Quel groupe est « donneur universel » ? « receveur universel » ? Justifiez à l'aide des antigènes et
   des anticorps.
3. Expliquez ce qui se passe si l'on transfuse des hématies B à un receveur du groupe A.
""",
                 correction="""
1. (+ = possible)

| Donneur → / Receveur ↓ | A | B | AB | O |
|---|---|---|---|---|
| A | + | − | − | + |
| B | − | + | − | + |
| AB | + | + | + | + |
| O | − | − | − | + |

2. **O** est donneur universel : ses hématies n'ont **aucun antigène** A ou B, donc ne sont agglutinées par
   aucun receveur. **AB** est receveur universel : son plasma n'a **ni anti-A ni anti-B**.
3. Les **anti-B** du plasma du receveur A se fixent sur les antigènes B des hématies transfusées :
   **agglutination** puis destruction de ces hématies (accident transfusionnel).
"""),
            dict(slug="ex-c12-greffes", title="Greffes de peau chez la souris",
                 kind="graphique", difficulty=2, duration=25,
                 statement="""
On réalise des greffes de peau chez des souris de lignées pures (données simplifiées) :

| Expérience | Donneur → receveur | Résultat |
|---|---|---|
| 1 | souris A → la même souris A | greffon accepté |
| 2 | souris A → souris A' (même lignée) | greffon accepté |
| 3 | souris B → souris A (1ʳᵉ greffe) | rejet en 10 jours |
| 4 | souris B → la même souris A (2ᵉ greffe, un mois après) | rejet en 5 jours |
| 5 | souris C → souris A ayant déjà rejeté B | rejet en 10 jours |

1. Comparez les expériences 1, 2 et 3. Quelle molécule explique ces résultats ?
2. Comparez les expériences 3 et 4. Que montrent-elles ?
3. Que montre l'expérience 5 ?
4. Quel type de lymphocytes est principalement responsable du rejet ? Justifiez.
""",
                 correction="""
1. Les greffons portant le **même CMH** que le receveur (même individu ou même lignée pure) sont acceptés ;
   le greffon B, de CMH différent, est rejeté. Le **CMH** est le marqueur du soi reconnu ici.
2. Le deuxième rejet est **plus rapide** (5 j au lieu de 10) : le premier contact a laissé une **mémoire
   immunitaire** (réponse secondaire).
3. Le rejet du greffon C n'est pas accéléré : la mémoire est **spécifique** des antigènes de B.
4. Surtout les **lymphocytes T** (LT8 devenus LTc, aidés par les LT4) : le rejet de greffe est une
   réponse à **médiation cellulaire** — les cellules du greffon sont lysées.
"""),
        ],
        terms=[
            ("Greffe", "الطعم / الزرع", "Transfert d'un tissu ou d'un organe d'un donneur à un receveur ; acceptée seulement si les CMH sont proches.",
             "Remplacer un organe par celui d'un autre.", "Une greffe de rein entre frères et sœurs compatibles HLA.", "CMH, Antigène"),
            ("Système Rhésus", "نظام الريزوس", "Système de groupe sanguin défini par la présence (Rh+) ou l'absence (Rh−) de l'antigène D sur les hématies.",
             "Le + ou le − après le groupe sanguin.", "Une femme Rh− enceinte d'un fœtus Rh+ peut produire des anti-D.", "Agglutination, Antigène"),
        ],
    ),
    "c13-moyens-defense": dict(
        qcm=[
            ("La réponse primaire se caractérise par :", ["Un délai d'apparition des anticorps plus long", "Une production d'anticorps plus faible",
              "L'absence totale d'anticorps", "Une réponse immédiate"], [0, 1], "Comparée à la réponse secondaire.", 2),
            ("La diapédèse est :", ["Le passage des leucocytes du sang vers les tissus", "La division des plasmocytes",
              "La sécrétion d'histamine", "La fixation de l'anticorps"], [0], "Elle a lieu au cours de la réaction inflammatoire.", 1),
            ("Les cellules présentatrices d'antigène présentent les peptides aux LT4 avec :", ["Le CMH II", "Le CMH I", "Les IgE", "La perforine"], [0],
             "Double reconnaissance CMH II + peptide par le TCR du LT4.", 2),
        ],
        vf=[("Un sérum contenant des anticorps peut protéger immédiatement un organisme non immunisé.", True,
             "C'est le principe de la sérothérapie (protection immédiate mais temporaire).", 2)],
        exercises=[dict(
            slug="ex-c13-reponses-primaire-secondaire", title="Réponse primaire et réponse secondaire",
            kind="graphique", difficulty=2, duration=20,
            statement="""
On injecte un antigène X à un lapin au jour 0, puis une deuxième fois au jour 30. On mesure la
concentration d'anticorps anti-X dans le sérum (données simplifiées, en u.a.) :

| Jour | 0 | 5 | 10 | 15 | 20 | 30 | 33 | 36 | 40 | 50 |
|---|---|---|---|---|---|---|---|---|---|---|
| Anticorps anti-X | 0 | 1 | 10 | 20 | 8 | 3 | 60 | 150 | 140 | 90 |

1. Tracez la courbe de la concentration d'anticorps en fonction du temps.
2. Comparez la réponse après la 1ʳᵉ injection et après la 2ᵉ (délai, intensité, durée).
3. Expliquez ces différences.
4. Quelle application médicale repose sur ce phénomène ?
""",
            correction="""
1. Courbe : faible pic vers le jour 15 (20 u.a.), décroissance, puis forte montée rapide après le jour 30,
   pic vers le jour 36 (150 u.a.) et décroissance lente.
2. Réponse **primaire** : délai d'environ 5 à 10 jours, pic faible (20), durée courte. Réponse
   **secondaire** : délai court (2 à 3 jours), pic environ 7 fois plus élevé (150), durée plus longue.
3. Lors du premier contact, quelques LB et LT spécifiques de X sont sélectionnés et produisent, en plus
   des plasmocytes, des **cellules mémoire** plus nombreuses et à longue durée de vie. Au second contact,
   ces cellules mémoire sont activées rapidement et se différencient en très nombreux plasmocytes.
4. La **vaccination** (et les rappels de vaccin), qui provoque une réponse primaire sans maladie et
   prépare une réponse secondaire efficace.
""")],
        terms=[
            ("Cellule présentatrice d'antigène", "الخلية العارضة للمستضد", "Cellule (macrophage, cellule dendritique, LB) qui présente des peptides antigéniques associés au CMH II aux LT4.",
             "Elle montre l'intrus aux lymphocytes T4.", "Le macrophage, après phagocytose, présente des fragments de la bactérie.", "CMH, Phagocytose"),
            ("Mémoire immunitaire", "الذاكرة المناعية", "Capacité du système immunitaire à répondre plus vite et plus fort lors d'un second contact avec le même antigène, grâce aux lymphocytes mémoire.",
             "Le corps se souvient de l'intrus.", "Le rappel d'un vaccin déclenche une réponse secondaire.", "Vaccination"),
        ],
    ),
    "c14-dysfonctionnements-aide": dict(
        qcm=[
            ("La sérothérapie apporte :", ["Des anticorps tout prêts", "Un antigène atténué", "Des lymphocytes mémoire", "Des antibiotiques"], [0],
             "Protection immédiate mais de courte durée.", 1),
            ("Au stade SIDA, le nombre de LT4 est généralement :", ["Inférieur à 200/mm³", "Supérieur à 1000/mm³", "Normal", "Nul dès l'infection"], [0],
             "D'où l'apparition des maladies opportunistes.", 2),
            ("Le premier contact avec un allergène provoque :", ["Une sensibilisation sans symptôme", "Un choc anaphylactique",
              "Une libération massive d'histamine", "La destruction des mastocytes"], [0], "Production d'IgE qui se fixent sur les mastocytes.", 2),
        ],
        vf=[("La vaccination confère une protection immédiate.", False,
             "Elle est différée : il faut le temps de la réponse primaire, mais elle est durable.", 1)],
        exercises=[dict(
            slug="ex-c14-vaccin-serum", title="Vaccination ou sérothérapie ? Le tétanos",
            kind="document", difficulty=2, duration=20,
            statement="""
Le tétanos est dû à une toxine produite par une bactérie qui peut entrer par une plaie souillée.
- Cas 1 : un enfant reçoit le vaccin antitétanique (anatoxine : toxine rendue inoffensive mais qui garde
  ses propriétés antigéniques), puis des rappels.
- Cas 2 : un adulte jamais vacciné se blesse gravement avec un objet souillé ; on lui injecte en urgence
  un sérum antitétanique (anticorps anti-toxine), et on commence aussi sa vaccination.

1. Pour chaque cas, précisez ce qui est injecté et le type de protection obtenu (immédiate/différée,
   durable/temporaire).
2. Pourquoi injecte-t-on un sérum, et non seulement un vaccin, dans le cas 2 ?
3. Pourquoi commence-t-on quand même la vaccination dans le cas 2 ?
4. Résumez dans un tableau comparatif vaccination et sérothérapie.
""",
            correction="""
1. Cas 1 : un **antigène** inoffensif (anatoxine) → réponse immunitaire **active**, protection **différée**
   mais **durable** (cellules mémoire, entretenue par les rappels). Cas 2 : des **anticorps** déjà formés →
   immunité **passive**, protection **immédiate** mais **temporaire** (quelques semaines).
2. La toxine peut agir avant que la réponse primaire au vaccin ait produit assez d'anticorps : il faut une
   protection **immédiate**.
3. Les anticorps injectés sont éliminés en quelques semaines et ne laissent **pas de mémoire** : la
   vaccination prépare une protection durable.
4.
| | Vaccination | Sérothérapie |
|---|---|---|
| Produit injecté | antigène atténué/inactivé | anticorps |
| Type d'immunité | active | passive |
| Délai | différé | immédiat |
| Durée | longue (mémoire) | courte |
| But | prévenir | soigner en urgence |
""")],
        terms=[
            ("Rétrovirus", "الفيروس القهقري", "Virus dont le génome est de l'ARN, copié en ADN par une transcriptase inverse puis intégré dans l'ADN de la cellule hôte.",
             "Un virus à ARN qui s'écrit dans notre ADN.", "Le VIH est un rétrovirus.", "VIH"),
            ("Mastocyte", "الخلية البدينة", "Cellule des tissus riche en granules d'histamine, qui porte des IgE et intervient dans l'allergie.",
             "La cellule qui libère l'histamine.", "Pollen + IgE fixées sur les mastocytes → éternuements.", "Allergène"),
        ],
    ),
    # ------------------------------------------------------------------ Unité 6
    "c15-chaines-recentes": dict(
        qcm=[
            ("Un indice tectonique de raccourcissement est :", ["Un pli", "Une faille inverse", "Une nappe de charriage", "Une faille normale"], [0, 1, 2],
             "La faille normale traduit au contraire une extension.", 2),
            ("Les ophiolites retrouvées dans une chaîne de montagnes témoignent :",
             ["De l'existence d'un ancien océan", "D'un volcanisme de point chaud", "D'une érosion intense", "D'une sédimentation continentale"], [0],
             "Ce sont des fragments de lithosphère océanique.", 1),
            ("Dans une zone de subduction, le plan de Wadati-Benioff correspond à :",
             ["Les foyers des séismes le long de la plaque plongeante", "La dorsale", "La fosse seule", "Le front des nappes"], [0],
             "Les foyers sont de plus en plus profonds en s'éloignant de la fosse.", 2),
        ],
        vf=[("Une chaîne de collision se forme quand deux lithosphères continentales se rencontrent après la fermeture d'un océan.", True,
             "Exemple : l'Himalaya.", 1)],
        exercises=[dict(
            slug="ex-c15-comparer-chaines", title="Comparer trois types de chaînes de montagnes",
            kind="document", difficulty=2, duration=25,
            statement="""
On étudie trois chaînes : les **Andes** (le long de la côte ouest de l'Amérique du Sud), l'**Himalaya**
et le massif d'**Oman** (où des roches de lithosphère océanique reposent sur la croûte continentale).

1. Recopiez et complétez le tableau :

| Critère | Andes | Himalaya | Oman |
|---|---|---|---|
| Type de chaîne | | | |
| Plaques en jeu | | | |
| Indices caractéristiques | | | |

2. Expliquez pourquoi on trouve des ophiolites à la fois dans l'Himalaya et à Oman.
3. Les montagnes du Rif marocain sont souvent citées comme exemple de chaîne liée à la convergence entre
   l'Afrique et l'Europe. Quels indices chercheriez-vous sur le terrain pour le vérifier ?
""",
            correction="""
1.
| Critère | Andes | Himalaya | Oman |
|---|---|---|---|
| Type | subduction | collision | obduction |
| Plaques | océanique (Nazca) sous continentale (Amérique du Sud) | continentale (Inde) contre continentale (Eurasie) | lithosphère océanique charriée sur une marge continentale |
| Indices | fosse, séismes de plus en plus profonds, volcanisme andésitique, granitoïdes | plis, failles inverses, nappes de charriage, croûte épaissie, ophiolites de suture | grande nappe ophiolitique (péridotites, gabbros, basaltes en coussins) sur la croûte continentale |

2. Les ophiolites sont des restes de lithosphère **océanique**. Dans l'Himalaya, elles marquent la
   **suture** de l'ancien océan fermé entre l'Inde et l'Asie ; à Oman, elles ont été **charriées**
   (obduction) sur la marge continentale.
3. Indices de **raccourcissement** (plis, failles inverses, nappes de charriage), roches
   **métamorphiques** de haute pression, éventuelles **ophiolites** ou roches océaniques, et séismes actuels.
""")],
        terms=[
            ("Plan de Wadati-Benioff", "مستوى واداتي-بنيوف", "Surface inclinée, sous une zone de subduction, sur laquelle se répartissent les foyers des séismes le long de la plaque plongeante.",
             "La pente des séismes qui suit la plaque qui plonge.", "Sous les Andes, les foyers vont jusqu'à environ 700 km de profondeur.", "Subduction"),
            ("Suture ophiolitique", "خط الالتحام الأفيوليتي", "Zone d'une chaîne de collision où affleurent des ophiolites, trace de l'océan disparu entre deux continents.",
             "La cicatrice d'un ancien océan.", "La suture du Tsangpo dans l'Himalaya.", "Ophiolite, Obduction"),
        ],
    ),
    "c16-metamorphisme": dict(
        qcm=[
            ("Le disthène (cyanite) indique plutôt :", ["De fortes pressions", "De très faibles pressions et températures", "Une roche magmatique", "Une roche sédimentaire non transformée"], [0],
             "Andalousite (BP), disthène (HP), sillimanite (HT) : trois polymorphes de Al₂SiO₅.", 3),
            ("Le métamorphisme se fait :", ["À l'état solide", "Par fusion complète de la roche", "Uniquement en surface", "Par érosion"], [0],
             "Au-delà de la fusion, on passe à l'anatexie.", 1),
            ("Une séquence argile → schiste → micaschiste → gneiss traduit :", ["Une augmentation de l'intensité du métamorphisme", "Une diminution de la température",
              "Une érosion progressive", "Une sédimentation"], [0], "Le degré de métamorphisme augmente.", 2),
        ],
        vf=[("Le métamorphisme de contact est lié à une forte augmentation de pression.", False,
             "Il est surtout dû à une augmentation de température au contact d'un magma.", 2)],
        exercises=[dict(
            slug="ex-c16-polymorphes", title="Andalousite, disthène, sillimanite : retrouver un gradient",
            kind="schema", difficulty=3, duration=25,
            statement="""
Les minéraux andalousite, disthène et sillimanite ont la même formule (Al₂SiO₅) mais sont stables dans
des domaines de pression (P) et de température (T) différents, séparés par trois courbes qui se
rejoignent au **point triple** (environ 500 °C et 0,4 GPa).
- andalousite : basses pressions ;
- disthène : hautes pressions ;
- sillimanite : hautes températures.

Dans une région, on trouve successivement, en allant du nord au sud, des roches à andalousite puis à
sillimanite, sans disthène.

1. Représentez schématiquement le diagramme P-T avec les trois domaines (axe P vers le bas, axe T vers la droite).
2. Placez le chemin suivi par les roches de cette région.
3. Ce métamorphisme est-il de type haute pression ou haute température ? Dans quel contexte se produit-il ?
4. Quel minéral attendriez-vous dans une zone de subduction ?
""",
            correction="""
1. Le diagramme montre trois domaines autour du point triple : andalousite en haut à gauche (BP, BT),
   disthène en bas (HP), sillimanite à droite (HT).
2. Un chemin qui va du domaine de l'andalousite vers celui de la sillimanite **en restant à basse
   pression** (au-dessus du point triple), donc par augmentation de température.
3. Métamorphisme de **haute température – basse pression**. Il se rencontre au contact d'un magma
   (métamorphisme de contact, auréole autour d'un granite) ou dans une croûte chaude (zone de collision
   épaissie, régions à fort flux de chaleur).
4. Dans une zone de subduction (haute pression, basse température), on attend le **disthène**, ainsi que
   des minéraux comme le glaucophane puis le grenat et la jadéite (éclogite).
""")],
        terms=[
            ("Point triple", "النقطة الثلاثية", "Conditions de pression et température où andalousite, disthène et sillimanite peuvent coexister (≈ 500 °C, 0,4 GPa).",
             "Le carrefour des trois minéraux.", "Sert à repérer le type de métamorphisme d'une région.", "Minéral indicateur"),
            ("Gradient géothermique", "التدرج الحراري الأرضي", "Augmentation de la température avec la profondeur (≈ 30 °C/km en moyenne dans la croûte continentale).",
             "Plus on descend, plus il fait chaud.", "Faible dans les zones de subduction, fort près d'un magma.", "Métamorphisme"),
        ],
    ),
    "c17-granitisation": dict(
        qcm=[
            ("Un granite intrusif se reconnaît à :", ["Des limites nettes et une auréole de métamorphisme de contact", "Un passage progressif aux migmatites",
              "La présence d'ophiolites", "Des fossiles marins"], [0], "Le granite d'anatexie a au contraire des limites floues.", 2),
            ("L'anatexie est :", ["La fusion partielle de roches de la croûte continentale", "La fusion totale du manteau",
              "Le refroidissement rapide d'une lave", "La transformation d'un basalte en éclogite"], [0], "Elle donne d'abord des migmatites.", 1),
            ("Les minéraux principaux du granite sont :", ["Quartz, feldspaths, micas", "Olivine, pyroxène", "Calcite, dolomite", "Glaucophane, grenat"], [0],
             "Roche magmatique grenue de la croûte continentale.", 1),
        ],
        vf=[("La texture grenue du granite indique un refroidissement lent en profondeur.", True,
             "Les cristaux ont le temps de grandir.", 1)],
        exercises=[dict(
            slug="ex-c17-autochtone-intrusif", title="Granite d'anatexie et granite intrusif",
            kind="document", difficulty=2, duration=20,
            statement="""
Deux massifs granitiques G1 et G2 sont décrits sur le terrain :
- **G1** : on passe progressivement, sur plusieurs centaines de mètres, de gneiss à des migmatites puis
  au granite ; les limites sont floues.
- **G2** : le granite a des limites nettes et recoupe des schistes sédimentaires ; au contact, sur
  quelques centaines de mètres, les schistes sont transformés en cornéennes à andalousite.

1. Lequel de ces granites est autochtone (d'anatexie) et lequel est intrusif ? Justifiez.
2. Expliquez la formation du granite G1.
3. Expliquez la présence d'andalousite autour de G2.
4. Montrez que les deux massifs témoignent d'une relation entre granitisation et métamorphisme.
""",
            correction="""
1. **G1** est **autochtone** : passage progressif gneiss → migmatites → granite, il s'est formé sur place.
   **G2** est **intrusif** : limites nettes, il recoupe l'encaissant et a provoqué une **auréole de
   métamorphisme de contact**.
2. Au cours d'un métamorphisme intense (croûte épaissie, température élevée), les roches de la croûte
   (gneiss) subissent une **fusion partielle (anatexie)** : formation de migmatites, puis, si la fusion
   augmente, d'un magma granitique qui cristallise lentement sur place.
3. Le magma de G2, chaud, s'est mis en place dans des schistes froids : la **hausse de température** à basse
   pression a transformé les schistes en cornéennes à **andalousite** (métamorphisme de contact).
4. G1 est le **produit** d'un métamorphisme poussé jusqu'à la fusion ; G2 est la **cause** d'un
   métamorphisme de contact. La granitisation et le métamorphisme sont donc liés, dans le contexte des
   chaînes de montagnes.
""")],
        terms=[
            ("Granite intrusif", "الغرانيت الاقتحامي", "Granite issu d'un magma qui s'est déplacé puis a cristallisé dans un encaissant plus froid, avec des limites nettes.",
             "Un granite venu d'ailleurs qui s'est infiltré.", "Il est entouré d'une auréole de métamorphisme de contact.", "Granite, Auréole de métamorphisme"),
            ("Cornéenne", "الكورنيان", "Roche dure et compacte issue du métamorphisme de contact d'une roche sédimentaire au voisinage d'un granite.",
             "Roche « cuite » par la chaleur du magma.", "Schistes transformés en cornéennes à andalousite autour d'un granite.", "Métamorphisme, Granite intrusif"),
        ],
    ),
}


def counts() -> dict:
    c = EXTRAS.values()
    return {"questions": sum(len(x.get("qcm", [])) + len(x.get("vf", [])) for x in c),
            "exercises": sum(len(x.get("exercises", [])) for x in c),
            "terms": sum(len(x.get("terms", [])) for x in c)}
