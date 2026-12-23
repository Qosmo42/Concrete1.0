"""Unité 3 — Transfert de l'information génétique au cours de la reproduction sexuée ; génétique humaine (≈19 %)."""

UNIT = dict(
    slug="u3-reproduction-sexuee", domain="biologie", weight=19,
    title="Transfert de l'information génétique au cours de la reproduction sexuée – Génétique humaine",
    title_ar="نقل الخبر الوراثي عبر التوالد الجنسي – الوراثة البشرية",
    chapters=[
        dict(
            slug="c6-meiose-fecondation",
            title="Rôle de la méiose et de la fécondation dans la stabilité du caryotype et la diversité",
            title_ar="دور الانقسام الاختزالي والإخصاب في استقرار الخريطة الصبغية وتنوع الأفراد",
            lessons=[
                dict(
                    slug="l10-meiose-brassage",
                    title="La méiose et les brassages chromosomiques",
                    title_ar="الانقسام الاختزالي والتخليط الصبغي",
                    summary="""La méiose comprend deux divisions successives qui transforment une cellule diploïde (2n)
en quatre cellules haploïdes (n). Elle crée de la diversité par brassage intrachromosomique (crossing-over
en prophase I) et interchromosomique (répartition aléatoire des homologues en anaphase I).""",
                    content="""
### 1. Deux divisions après une seule réplication
- **Méiose I (réductionnelle)** : 2n chromosomes à 2 chromatides → 2 cellules à n chromosomes à 2 chromatides.
  - Prophase I : les homologues s'apparient en **bivalents (tétrades)** ; des **chiasmas** apparaissent.
  - Métaphase I : les bivalents s'alignent de part et d'autre de la plaque équatoriale.
  - Anaphase I : les **chromosomes homologues** se séparent.
- **Méiose II (équationnelle)** : comme une mitose, les **chromatides sœurs** se séparent → 4 cellules à n
  chromosomes à 1 chromatide.

Quantité d'ADN : 2Q (après la phase S) → Q (fin méiose I) → Q/2 (gamètes).

### 2. Le brassage interchromosomique
En anaphase I, chaque paire d'homologues se répartit **au hasard** et indépendamment des autres.
Pour n paires : **2ⁿ** combinaisons de gamètes (2²³ ≈ 8,4 millions chez l'Homme).

### 3. Le brassage intrachromosomique
En prophase I, les chromatides des homologues échangent des segments (**crossing-over**) au niveau des
chiasmas. Il en résulte de nouvelles combinaisons d'allèles **sur un même chromosome** (chromatides
recombinées).

### 4. Méiose et mitose
| | Mitose | Méiose |
|---|---|---|
| Divisions | 1 | 2 |
| Cellules obtenues | 2 identiques, 2n | 4 différentes, n |
| Appariement des homologues | non | oui (prophase I) |
| Rôle | croissance, renouvellement | formation des gamètes, diversité |
""",
                    key_points=[
                        "Méiose I réductionnelle (séparation des homologues), méiose II équationnelle (séparation des chromatides).",
                        "Crossing-over en prophase I → brassage intrachromosomique.",
                        "Répartition aléatoire en anaphase I → brassage interchromosomique (2ⁿ combinaisons).",
                        "2n → n : la méiose divise par deux le nombre de chromosomes.",
                    ],
                    mistakes=[
                        "Confondre anaphase I (homologues) et anaphase II (chromatides).",
                        "Situer le crossing-over en métaphase : il a lieu en prophase I.",
                    ],
                    ar="""الانقسام الاختزالي انقسامان متتاليان يحولان خلية ثنائية الصيغة الصبغية 2n إلى أربع خلايا أحادية
الصيغة n. خلال الطور التمهيدي I يحدث العبور (crossing-over) بين الصبغيات المتماثلة فيتم تخليط ضمصبغي، وخلال الطور
الانفصالي I تتوزع الصبغيات المتماثلة عشوائيا فيتم تخليط بيصبغي ينتج 2ⁿ نوعا من الأمشاج.""",
                    darija="""Méiose hiya jouj divisions: l'oula kat9ssem les homologues (2n → n), o tania kat9ssem
chromatides. F prophase I kaywe9e3 crossing-over (tbadol d tsawer bin homologues), o f anaphase I kol
paire katmchi l jiha b zhar: hadchi li kaykhalli kol gamète mkhtalef. 3and l'insan 2²³ combinaisons!""",
                ),
                dict(
                    slug="l11-fecondation-cycles",
                    title="La fécondation et les cycles de développement",
                    title_ar="الإخصاب ودورات النمو",
                    summary="""La fécondation unit deux gamètes haploïdes et rétablit la diploïdie. Elle amplifie la
diversité par la rencontre au hasard des gamètes. L'alternance méiose / fécondation définit le cycle de
développement (haplophasique, diplophasique ou haplodiplophasique).""",
                    content="""
### 1. La fécondation
- Fusion d'un gamète mâle (n) et d'un gamète femelle (n) puis **caryogamie** (fusion des noyaux) → zygote **2n**.
- Elle rétablit le nombre de chromosomes de l'espèce : **méiose + fécondation = stabilité du caryotype**.
- La rencontre aléatoire des gamètes multiplie la diversité : (2ⁿ)² combinaisons au minimum.

### 2. Les cycles de développement
- **Diplophasique** (Homme, animaux) : seuls les gamètes sont haploïdes ; méiose juste avant la fécondation.
- **Haplophasique** (ex. : Sordaria, champignon) : seul le zygote est diploïde ; méiose juste après la fécondation.
- **Haplodiplophasique** (ex. : fougères, polypode) : alternance d'une phase haploïde développée
  (prothalle) et d'une phase diploïde développée (plante feuillée).

### 3. Exploiter un cycle
Pour situer la méiose et la fécondation sur un cycle : la fécondation fait passer de n à 2n ; la méiose de
2n à n. La phase dominante (qui forme l'organisme visible) donne le nom du cycle.
""",
                    key_points=[
                        "Fécondation : n + n → 2n (zygote).",
                        "Méiose et fécondation assurent la stabilité du caryotype d'une génération à l'autre.",
                        "Diversité : brassages de la méiose + rencontre aléatoire des gamètes.",
                        "Cycles : diplophasique, haplophasique, haplodiplophasique.",
                    ],
                    mistakes=[
                        "Oublier la caryogamie : la fécondation n'est complète qu'après fusion des noyaux.",
                        "Dire que le cycle de l'Homme est haplodiplophasique : il est diplophasique.",
                    ],
                    ar="""الإخصاب هو اندماج مشيج ذكري (n) ومشيج أنثوي (n) لتكوين بيضة (2n)، فيحافظ مع الانقسام الاختزالي على
ثبات عدد الصبغيات عبر الأجيال. اللقاء العشوائي للأمشاج يزيد من التنوع. تختلف دورات النمو حسب موقع الانقسام
الاختزالي والإخصاب: دورة ثنائية الصيغة (الإنسان)، أحادية الصيغة (الصورداريا) وأحادية ثنائية الصيغة (السرخس).""",
                    darija="""Fécondation hiya gamète dkar (n) + gamète ntya (n) = zygote (2n). Méiose kat9ssem
o fécondation katjme3: hakka kayb9a 3adad chromosomes tabet. O 7it gamètes kayt9ablo b zhar, kol wld
kaykoun mkhtalef. L'insan cycle dyalo diplophasique: ghir gamètes li haploïdes.""",
                ),
            ],
            qcm=[
                ("Le crossing-over a lieu pendant :", ["La prophase I", "La métaphase I", "L'anaphase II", "L'interphase"], [0], "Au niveau des chiasmas entre homologues appariés."),
                ("Combien de types de gamètes peut produire un individu avec n = 3 paires de chromosomes (sans crossing-over) ?", ["3", "6", "8", "9"], [2], "2³ = 8."),
                ("L'anaphase I sépare :", ["Les chromatides sœurs", "Les chromosomes homologues", "Les centrioles", "Les nucléoles"], [1], "C'est pourquoi la méiose I est réductionnelle."),
                ("La fécondation :", ["Rétablit la diploïdie", "Réduit le nombre de chromosomes", "Augmente la diversité génétique", "Se déroule pendant la méiose"], [0, 2],
                 "n + n → 2n, et la rencontre des gamètes est aléatoire."),
                ("Dans un cycle haplophasique :", ["Seuls les gamètes sont haploïdes", "Seul le zygote est diploïde",
                  "Les deux phases sont développées", "Il n'y a pas de méiose"], [1], "La méiose suit immédiatement la fécondation."),
            ],
            vf=[
                ("La méiose produit 4 cellules génétiquement identiques.", False, "Les brassages les rendent différentes."),
                ("Les gamètes humains contiennent 23 chromosomes.", True, "n = 23."),
                ("La méiose II ressemble à une mitose.", True, "Elle sépare les chromatides sœurs."),
            ],
            exercises=[dict(
                slug="ex-c6-meiose-adn", title="Quantité d'ADN et chromosomes au cours de la méiose", kind="bac", difficulty=2, duration=20,
                statement="""
Chez un animal de formule chromosomique 2n = 4, on suit la quantité d'ADN par cellule depuis l'interphase
jusqu'à la formation des gamètes : Q = 4 u.a. en G1.

1. Indiquez la quantité d'ADN : en fin de phase S, en fin de méiose I, dans un gamète.
2. Faites un schéma (ou décrivez) une cellule en métaphase I et une cellule en anaphase II.
3. La cellule est hétérozygote pour deux gènes A/a et B/b situés sur deux paires de chromosomes
   différentes. Donnez les types de gamètes et leurs proportions, et nommez le brassage concerné.
""",
                correction="""
1. Fin de phase S : **8 u.a.** (2Q) ; fin de méiose I : **4 u.a.** (Q) ; gamète : **2 u.a.** (Q/2).
2. **Métaphase I** : 2 bivalents (paires d'homologues à 2 chromatides) alignés de part et d'autre de la
   plaque équatoriale. **Anaphase II** : dans chacune des 2 cellules (n = 2), les chromatides sœurs des 2
   chromosomes migrent vers les pôles opposés.
3. Gamètes : **AB, Ab, aB, ab**, chacun **25 %**. Les deux paires se répartissent indépendamment en
   anaphase I : c'est le **brassage interchromosomique**.
""")],
            terms=[
                ("Méiose", "الانقسام الاختزالي", "Succession de deux divisions qui produit 4 cellules haploïdes à partir d'une cellule diploïde.", "La division qui fabrique les gamètes."),
                ("Crossing-over", "العبور", "Échange de segments entre chromatides de chromosomes homologues en prophase I.", "Les homologues « s'échangent des morceaux »."),
                ("Haploïde", "أحادي الصيغة الصبغية", "Cellule ne contenant qu'un exemplaire de chaque chromosome (n).", "Un seul jeu de chromosomes."),
                ("Diploïde", "ثنائي الصيغة الصبغية", "Cellule contenant des paires de chromosomes homologues (2n).", "Deux jeux : un du père, un de la mère."),
                ("Fécondation", "الإخصاب", "Union de deux gamètes haploïdes, suivie de la fusion de leurs noyaux, formant un zygote diploïde.", "n + n = 2n."),
            ],
        ),
        dict(
            slug="c7-lois-statistiques",
            title="Lois statistiques de la transmission des caractères héréditaires chez les diploïdes",
            title_ar="القوانين الإحصائية لانتقال الصفات الوراثية عند ثنائيات الصيغة الصبغية",
            lessons=[
                dict(
                    slug="l12-monohybridisme",
                    title="Le monohybridisme",
                    title_ar="الهجونة الأحادية",
                    summary="""L'étude d'un seul caractère (monohybridisme) montre les lois de Mendel : uniformité de la
F1 et ségrégation des allèles en F2. Selon la relation entre allèles, on obtient 3/4 – 1/4 (dominance),
1/4 – 1/2 – 1/4 (codominance) ou 2/3 – 1/3 (allèle létal). Un gène porté par X donne des résultats
différents selon le sens du croisement.""",
                    content="""
### 1. Vocabulaire et écriture
- **Lignée pure** : individus homozygotes. **Génotype** (allèles) / **phénotype** (caractère visible).
- Notation : allèle dominant en majuscule (A), récessif en minuscule (a) ; codominance : A1, A2 ou R, B.
- Toujours écrire : phénotypes des parents → génotypes → gamètes → échiquier de croisement → résultats.

### 2. Dominance complète
- P : [A] AA × [a] aa → F1 100 % [A] Aa (**1ʳᵉ loi : uniformité de la F1**).
- F1 × F1 → F2 : **3/4 [A] + 1/4 [a]** (**2ᵉ loi : pureté des gamètes / ségrégation**).
- **Croisement test** (F1 × homozygote récessif) : **1/2 [A] + 1/2 [a]**, révèle les gamètes de la F1.

### 3. Codominance (ou dominance incomplète)
F1 de phénotype intermédiaire ; F2 : **1/4 – 1/2 – 1/4** (ex. : belle-de-nuit rouge × blanche → F1 rose).

### 4. Gène létal
Si l'homozygote pour un allèle meurt (souris jaunes), le croisement de deux hétérozygotes donne
**2/3 – 1/3** au lieu de 3/4 – 1/4.

### 5. Gène lié au sexe (porté par X)
- Les **croisements réciproques** donnent des résultats différents, et la répartition des phénotypes
  dépend du sexe.
- Ex. drosophile : femelle aux yeux rouges X^R X^R × mâle aux yeux blancs X^r Y → F1 toute aux yeux rouges ;
  le croisement réciproque (X^r X^r × X^R Y) → femelles rouges, mâles blancs.
""",
                    key_points=[
                        "Uniformité de la F1 si les parents sont de lignées pures.",
                        "F2 : 3/4 – 1/4 (dominance), 1/4 – 1/2 – 1/4 (codominance), 2/3 – 1/3 (létal).",
                        "Croisement test : 1/2 – 1/2 si l'individu testé est hétérozygote.",
                        "Croisements réciproques différents → gène porté par le chromosome X.",
                    ],
                    mistakes=[
                        "Oublier d'écrire les gamètes avant l'échiquier.",
                        "Conclure à la dominance sans justifier par la F1.",
                        "Écrire un allèle sur le chromosome Y pour un gène lié à X.",
                    ],
                    ar="""في الهجونة الأحادية ندرس صفة واحدة. إذا كان الأبوان من سلالتين نقيتين يكون الجيل الأول متجانسا
(القانون الأول لماندل)، وفي الجيل الثاني تنفصل الحليلات فنحصل على 3/4 و 1/4 في حالة السيادة التامة، أو 1/4 و 1/2
و 1/4 في حالة تساوي السيادة، أو 2/3 و 1/3 في حالة حليل مميت. إذا اختلفت نتائج التزاوجين العكسيين فالمورثة مرتبطة
بالصبغي X.""",
                    darija="""Monohybridisme: ndrsso caractère wa7ed. Ila lparents purs, F1 kamla b7al b7al.
F2: 3/4 - 1/4 ila kayn dominance, 1/4 - 1/2 - 1/4 ila codominance, o 2/3 - 1/3 ila kayn allèle létal.
Ila croisement o l3aks dyalo 3taw natayej mkhtalfin: gène 3la X. Dima kteb gamètes 9bel l'échiquier!""",
                ),
                dict(
                    slug="l13-dihybridisme",
                    title="Le dihybridisme : gènes indépendants et gènes liés",
                    title_ar="الهجونة الثنائية: مورثات مستقلة ومورثات مرتبطة",
                    summary="""En étudiant deux caractères, le croisement test permet de savoir si les gènes sont
indépendants (4 phénotypes équiprobables, 25 % chacun) ou liés (phénotypes parentaux majoritaires,
recombinés minoritaires dus au crossing-over). La fréquence des recombinés mesure la distance entre gènes.""",
                    content="""
### 1. Gènes indépendants (sur deux paires de chromosomes différentes)
- F1 AaBb produit 4 types de gamètes équiprobables : AB, Ab, aB, ab (25 % chacun) → brassage interchromosomique.
- F1 × F1 → F2 : **9/16 – 3/16 – 3/16 – 1/16** (avec dominance pour les deux gènes).
- Croisement test : **4 phénotypes à 25 %** (1:1:1:1).

### 2. Gènes liés (sur la même paire de chromosomes)
- **Liaison absolue** (pas de crossing-over, ex. drosophile mâle) : croisement test → 2 phénotypes
  parentaux à 50 %.
- **Liaison partielle** : croisement test → 4 phénotypes, dont **2 parentaux majoritaires (> 50 % au
  total)** et **2 recombinés minoritaires (< 50 %)**, issus du crossing-over en prophase I.
- Écriture : (AB/ab) ou A B // a b pour montrer que les allèles sont sur le même chromosome.

### 3. Carte factorielle
- **Fréquence de recombinaison** = (nombre de recombinés / total) × 100.
- **1 % de recombinés = 1 centimorgan (cM)**. Plus deux gènes sont éloignés, plus le crossing-over entre
  eux est fréquent.
- Avec trois gènes, on place sur la carte le gène dont les distances s'additionnent :
  si d(A-B) = 10 cM, d(B-C) = 8 cM et d(A-C) = 18 cM, alors l'ordre est A – B – C.

### 4. Méthode d'analyse
1. Monohybridisme pour chaque caractère (dominance).
2. Croisement test : 1:1:1:1 → indépendants ; parentaux ≫ recombinés → liés.
3. Interpréter par un échiquier (gamètes de la F1 avec leurs pourcentages).
""",
                    key_points=[
                        "Indépendants : croisement test 25 % × 4 ; F2 9/3/3/1.",
                        "Liés : parentaux > 50 %, recombinés < 50 % (crossing-over).",
                        "Distance (cM) = % de recombinés.",
                        "Les distances s'additionnent sur la carte factorielle.",
                    ],
                    mistakes=[
                        "Confondre les phénotypes parentaux (ceux des parents de la F1) et recombinés.",
                        "Calculer la distance avec la F2 au lieu du croisement test.",
                    ],
                    ar="""في الهجونة الثنائية ندرس صفتين. يمكن التزاوج الاختباري من معرفة هل المورثتان مستقلتان (أربعة
مظاهر خارجية بنسبة 25 % لكل منها) أم مرتبطتان (مظاهر أبوية بنسبة كبيرة ومظاهر جديدة التركيب بنسبة صغيرة ناتجة عن
العبور). نسبة المظاهر جديدة التركيب تعبر عن المسافة بين المورثتين بالسنتيمورغان، مما يسمح بإنجاز الخريطة العاملية.""",
                    darija="""Dihybridisme: jouj caractères. Croisement test kaygoul lik: ila 4 phénotypes kol wa7ed
25% → gènes indépendants. Ila jouj ktar (parentaux) o jouj 9lal (recombinés) → gènes liés, o recombinés
jaw mn crossing-over. % dyal recombinés = distance b cM. Hakka kansaybo carte factorielle.""",
                ),
            ],
            qcm=[
                ("Le croisement d'une F1 hétérozygote (Aa) avec un homozygote récessif donne :", ["3/4 – 1/4", "1/2 – 1/2", "100 % dominant", "1/4 – 1/2 – 1/4"], [1], "C'est le croisement test."),
                ("Une F2 de proportions 1/4 – 1/2 – 1/4 indique :", ["Une dominance complète", "Une codominance", "Un gène létal", "Des gènes liés"], [1], "Les hétérozygotes ont un phénotype propre."),
                ("Une F2 de proportions 2/3 – 1/3 suggère :", ["Un gène lié au sexe", "Un allèle létal à l'état homozygote", "Une codominance", "Une mutation"], [1], "Un quart des descendants (homozygotes) meurt."),
                ("Le croisement test d'un dihybride donne 42 % – 42 % – 8 % – 8 %. On conclut :", [
                  "Gènes indépendants", "Gènes liés avec crossing-over", "Distance de 16 cM", "Distance de 8 cM"], [1, 2],
                 "Recombinés = 8 + 8 = 16 % → 16 cM."),
                ("Des croisements réciproques donnant des résultats différents indiquent :", ["Un gène autosomal", "Un gène porté par X", "Une codominance", "Un gène létal"], [1], "La transmission dépend du sexe."),
            ],
            vf=[
                ("Deux gènes indépendants donnent en F2 la proportion 9/16 – 3/16 – 3/16 – 1/16.", True, "Avec dominance pour chaque gène."),
                ("Les phénotypes recombinés sont toujours majoritaires.", False, "Ils sont minoritaires (< 50 %)."),
                ("1 % de recombinaison correspond à 1 centimorgan.", True, "Définition de l'unité de la carte factorielle."),
            ],
            exercises=[dict(
                slug="ex-c7-drosophile", title="Drosophile : corps et ailes", kind="bac", difficulty=3, duration=35,
                statement="""
On croise deux lignées pures de drosophiles : corps gris et ailes longues × corps noir et ailes vestigiales.
La F1 est 100 % corps gris et ailes longues.

On réalise un croisement entre une femelle F1 et un mâle corps noir, ailes vestigiales. On obtient :
- gris, longues : 415
- noir, vestigiales : 405
- gris, vestigiales : 92
- noir, longues : 88

1. Que déduisez-vous de la F1 ? Proposez des symboles pour les allèles.
2. Nommez le croisement réalisé et justifiez son intérêt.
3. Les deux gènes sont-ils indépendants ou liés ? Justifiez.
4. Interprétez les résultats par un échiquier et calculez la distance entre les deux gènes.
""",
                correction="""
1. F1 uniforme → les parents sont de lignées pures (homozygotes) ; « gris » domine « noir » et « longues »
   domine « vestigiales ». Symboles : G (gris) > g (noir) ; L (longues) > l (vestigiales).
2. C'est un **croisement test** : le mâle double récessif ne fournit que des gamètes (g l), donc les
   phénotypes des descendants reflètent directement les gamètes de la femelle F1.
3. Les 4 phénotypes ne sont pas équiprobables : parentaux (415 + 405 = 820, soit **82 %**) ≫ recombinés
   (92 + 88 = 180, soit **18 %**) → les gènes sont **liés** (même chromosome) avec crossing-over chez la femelle.
4. Femelle F1 : (G L / g l) → gamètes G L (41 %), g l (41 %), G l (9 %), g L (9 %). Mâle : g l (100 %).
   Descendants : [G L] 41 %, [g l] 41 %, [G l] 9 %, [g L] 9 %, conforme aux résultats.
   Distance = 180 / 1000 × 100 = **18 cM**.
""")],
            terms=[
                ("Homozygote", "متماثل الاقتران", "Individu possédant deux allèles identiques d'un gène.", "Les deux copies du gène sont pareilles."),
                ("Hétérozygote", "مختلف الاقتران", "Individu possédant deux allèles différents d'un gène.", "Deux copies différentes du gène."),
                ("Croisement test", "التزاوج الاختباري", "Croisement d'un individu avec un homozygote récessif pour connaître ses gamètes.", "Le test qui « dévoile » les gamètes."),
                ("Codominance", "تساوي السيادة", "Les deux allèles s'expriment chez l'hétérozygote, qui a un phénotype propre.", "Aucun allèle ne gagne."),
                ("Carte factorielle", "الخريطة العاملية", "Représentation de l'ordre et des distances (en cM) des gènes sur un chromosome.", "Une carte routière des gènes."),
            ],
        ),
        dict(
            slug="c8-genetique-humaine",
            title="Génétique humaine",
            title_ar="الوراثة البشرية",
            lessons=[
                dict(
                    slug="l14-arbres-genealogiques",
                    title="Transmission des maladies héréditaires : arbres généalogiques",
                    title_ar="انتقال الأمراض الوراثية: شجرة النسب",
                    summary="""Chez l'Homme, on étudie l'hérédité par l'analyse d'arbres généalogiques. On détermine si
l'allèle responsable est dominant ou récessif, puis s'il est porté par un autosome ou par le chromosome X.""",
                    content="""
### 1. Lire un arbre généalogique
Carré = homme, cercle = femme ; symbole plein = atteint ; générations en chiffres romains.

### 2. Dominant ou récessif ?
- **Récessif** : deux parents sains ont un enfant atteint → les parents sont hétérozygotes (porteurs).
- **Dominant** : tout atteint a au moins un parent atteint ; deux parents atteints peuvent avoir un
  enfant sain (preuve de dominance).

### 3. Autosomal ou lié à X ?
- **Lié à X récessif** (hémophilie, daltonisme) : surtout des garçons atteints ; un garçon atteint a une
  mère porteuse ; une **fille atteinte a forcément un père atteint**. Si une fille atteinte a un père
  sain, le gène n'est pas lié à X récessif → **autosomal**.
- **Lié à X dominant** (rachitisme vitamino-résistant) : un **père atteint transmet à toutes ses filles**
  et à aucun fils.
- Le gène ne peut pas être porté par Y si des femmes sont atteintes.

### 4. Exemples à connaître
| Maladie | Transmission |
|---|---|
| Albinisme, mucoviscidose, phénylcétonurie | autosomale récessive |
| Polydactylie, chorée de Huntington | autosomale dominante |
| Hémophilie, daltonisme, myopathie de Duchenne | liée à X récessive |

### 5. Calcul de risque
Ex. : deux parents hétérozygotes Aa (maladie récessive) → risque d'enfant atteint = 1/4. Le risque se
calcule en multipliant les probabilités (probabilité que chaque parent soit porteur × probabilité de
transmission).
""",
                    key_points=[
                        "Parents sains + enfant atteint → allèle récessif.",
                        "Fille atteinte de père sain → pas lié à X récessif (autosomal).",
                        "Père atteint → toutes ses filles atteintes : lié à X dominant.",
                        "Risque = produit des probabilités.",
                    ],
                    mistakes=[
                        "Conclure « lié à X » juste parce qu'il y a plus de garçons atteints : il faut une preuve.",
                        "Oublier que le père transmet son X à ses filles et son Y à ses fils.",
                    ],
                    ar="""ندرس انتقال الأمراض الوراثية عند الإنسان بتحليل شجرة النسب. إذا أنجب أبوان سليمان طفلا مصابا فالحليل
متنحٍّ. إذا كانت بنت مصابة من أب سليم فالمورثة غير مرتبطة بالصبغي X (في حالة التنحي) أي محمولة على صبغي لاجنسي.
أمثلة: المهق (لاجنسي متنحٍّ)، الناعور وعمى الألوان (مرتبطان بـ X ومتنحيان).""",
                    darija="""F l'insan kanst3mlo arbre généalogique. Ila jouj waldin sa7in jabo wld mrid → allèle
récessif. Ila bent mrida o bbaha sa7i7 → machi 3la X, donc autosomal. Ila bb mrid o kol bnato mridin →
X dominant. Hémophilie o daltonisme: X récessif, katban ktar f drari.""",
                ),
                dict(
                    slug="l15-anomalies-chromosomiques",
                    title="Anomalies chromosomiques et diagnostic prénatal",
                    title_ar="الشذوذات الصبغية والتشخيص قبل الولادة",
                    summary="""Une erreur de répartition des chromosomes pendant la méiose (non-disjonction) donne des
gamètes anormaux et des anomalies du nombre de chromosomes, comme la trisomie 21. Le caryotype et le
diagnostic prénatal permettent de les détecter.""",
                    content="""
### 1. Le caryotype humain
46 chromosomes : 22 paires d'autosomes + 1 paire de chromosomes sexuels (XX chez la femme, XY chez l'homme).

### 2. Anomalies du nombre
| Syndrome | Formule | Remarque |
|---|---|---|
| Trisomie 21 (syndrome de Down) | 47, +21 | risque augmentant avec l'âge maternel |
| Syndrome de Turner | 45, X0 | femme, stérile |
| Syndrome de Klinefelter | 47, XXY | homme, souvent stérile |

### 3. Origine : la non-disjonction
- En **anaphase I** : les deux homologues migrent vers le même pôle.
- En **anaphase II** : les deux chromatides sœurs migrent vers le même pôle.
On obtient des gamètes à n + 1 et à n − 1 ; la fécondation d'un gamète n + 1 par un gamète normal donne
un zygote trisomique (2n + 1).

### 4. Anomalies de structure
Délétion, duplication, inversion, translocation (ex. : trisomie 21 par translocation).

### 5. Diagnostic prénatal
Prélèvement de cellules fœtales (**amniocentèse**, **choriocentèse** / biopsie du trophoblaste) puis
caryotype ou analyse de l'ADN. Il pose des questions éthiques et se fait dans un cadre médical.
""",
                    key_points=[
                        "Caryotype humain : 2n = 46 (44 autosomes + XX ou XY).",
                        "Trisomie 21 : 47 chromosomes.",
                        "Non-disjonction en anaphase I ou II → gamètes n + 1 / n − 1.",
                        "Diagnostic prénatal : amniocentèse, choriocentèse, caryotype.",
                    ],
                    mistakes=[
                        "Dire que la trisomie 21 est héréditaire dans la plupart des cas : elle résulte surtout d'un accident de méiose.",
                        "Confondre Turner (45, X0) et Klinefelter (47, XXY).",
                    ],
                    ar="""يتكون الخريطة الصبغية للإنسان من 46 صبغيا. قد يحدث خلل في توزيع الصبغيات أثناء الانقسام الاختزالي
(عدم الانفصال) فتتكون أمشاج غير عادية، وبعد الإخصاب يظهر شذوذ في عدد الصبغيات مثل التثلث الصبغي 21 (47 صبغيا)،
ومتلازمة تورنر (45، X0) ومتلازمة كلاينفلتر (47، XXY). يسمح التشخيص قبل الولادة بالكشف عنها.""",
                    darija="""L'insan 3ando 46 chromosome. Ila f méiose chi paire ma tfar9atch (non-disjonction),
kaykhrej gamète fih chromosome zayed wla na9es. Trisomie 21 = 47 chromosome. Turner = X0 (bent), Klinefelter
= XXY (wld). Amniocentèse katkhllina nchoufo caryotype dyal l'bébé 9bel ma yzdad.""",
                ),
            ],
            qcm=[
                ("Deux parents sains ont un enfant atteint. L'allèle responsable est :", ["Dominant", "Récessif", "Codominant", "Porté par Y"], [1], "Les parents sont porteurs sains (hétérozygotes)."),
                ("Une fille atteinte d'une maladie récessive a un père sain. On conclut que le gène est :", ["Lié à X", "Autosomal", "Lié à Y", "Létal"], [1],
                 "Si le gène était lié à X, le père transmettrait son X normal dominant."),
                ("La trisomie 21 correspond à la formule :", ["45, X0", "47, +21", "47, XXY", "46, XY"], [1], "Trois chromosomes 21."),
                ("Une non-disjonction en anaphase I peut produire des gamètes :", ["à n + 1", "à n − 1", "toujours normaux", "à 2n + 2"], [0, 1], "Les deux homologues partent dans la même cellule."),
                ("Quelles maladies sont liées au chromosome X ?", ["Hémophilie", "Daltonisme", "Albinisme", "Mucoviscidose"], [0, 1], "Albinisme et mucoviscidose sont autosomales récessives."),
            ],
            vf=[
                ("Un père transmet son chromosome X à tous ses fils.", False, "Il transmet son X à ses filles et son Y à ses fils."),
                ("Le syndrome de Turner touche des femmes de formule 45, X0.", True, "Il manque un chromosome X."),
                ("Deux parents hétérozygotes pour une maladie récessive ont un risque de 1/4 d'avoir un enfant atteint.", True, "Aa × Aa → 1/4 aa."),
            ],
            exercises=[dict(
                slug="ex-c8-pedigree", title="Analyse d'un arbre généalogique", kind="bac", difficulty=2, duration=25,
                statement="""
Dans une famille touchée par une maladie héréditaire rare :
- génération I : I-1 (homme sain) et I-2 (femme saine) ;
- génération II : II-1 (fille atteinte), II-2 (garçon sain), II-3 (garçon atteint).

1. L'allèle responsable est-il dominant ou récessif ? Justifiez.
2. Le gène peut-il être porté par le chromosome X ? Justifiez.
3. Écrivez les génotypes de I-1, I-2 et II-1.
4. II-2 épouse une femme non apparentée, porteuse saine. Calculez le risque que leur premier enfant soit atteint.
""",
                correction="""
1. Les parents I-1 et I-2 sont sains et ont des enfants atteints : l'allèle est **récessif** (noté m ;
   allèle normal N).
2. Si le gène était lié à X (récessif), la fille atteinte II-1 serait X^m X^m et aurait reçu X^m de son
   père I-1, qui serait donc atteint. Or I-1 est sain : le gène est **autosomal**.
3. I-1 : **N//m** ; I-2 : **N//m** ; II-1 : **m//m**.
4. II-2 est sain, issu de N//m × N//m : la probabilité qu'il soit porteur est **2/3**. Sa femme est porteuse
   (probabilité 1). Risque = 2/3 × 1/2 (II-2 transmet m) × 1/2 (la mère transmet m) = **1/6**.
""")],
            terms=[
                ("Arbre généalogique", "شجرة النسب", "Représentation des membres d'une famille et de leurs phénotypes sur plusieurs générations.", "L'arbre de famille du généticien."),
                ("Caryotype", "الخريطة الصبغية", "Photographie des chromosomes d'une cellule, classés par paires.", "L'inventaire des chromosomes."),
                ("Non-disjonction", "عدم الانفصال", "Défaut de séparation des homologues ou des chromatides pendant la méiose.", "Deux chromosomes partent du même côté par erreur."),
                ("Trisomie 21", "التثلث الصبغي 21", "Anomalie chromosomique : trois chromosomes 21 (47 chromosomes).", "Un chromosome 21 en trop."),
            ],
        ),
    ],
)
