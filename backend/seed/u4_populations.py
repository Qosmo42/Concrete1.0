"""Unité 4 — Génétique des populations (≈11 %)."""

UNIT = dict(
    slug="u4-genetique-populations", domain="biologie", weight=11,
    title="Génétique des populations",
    title_ar="علم وراثة الساكنة",
    chapters=[
        dict(
            slug="c9-hardy-weinberg",
            title="Critères d'équilibre d'une population : la loi de Hardy-Weinberg",
            title_ar="معايير توازن الساكنة: قانون هاردي-واينبرغ",
            lessons=[dict(
                slug="l16-hardy-weinberg",
                title="Fréquences alléliques et loi de Hardy-Weinberg",
                title_ar="الترددات الحليلية وقانون هاردي-واينبرغ",
                summary="""Une population est caractérisée par ses fréquences alléliques et génotypiques. Dans une
population théorique idéale, ces fréquences restent constantes d'une génération à l'autre : c'est
l'équilibre de Hardy-Weinberg, où f(AA) = p², f(Aa) = 2pq, f(aa) = q².""",
                content="""
### 1. Population et pool génétique
Une **population** est un ensemble d'individus de la même espèce, vivant au même endroit et se
reproduisant entre eux. Son **pool génétique** est l'ensemble des allèles qu'elle possède.

### 2. Calculer les fréquences (gène à deux allèles A et a, N individus)
- Fréquences génotypiques : f(AA) = n(AA)/N, f(Aa) = n(Aa)/N, f(aa) = n(aa)/N.
- Fréquences alléliques :
  **p = f(A) = f(AA) + ½ f(Aa)** et **q = f(a) = f(aa) + ½ f(Aa)**, avec **p + q = 1**.
- Ce calcul direct n'est possible que si les trois génotypes sont distinguables (codominance).

### 3. La loi de Hardy-Weinberg
Dans une population idéale :
- effectif très grand, **panmixie** (croisements au hasard) ;
- pas de **mutation**, pas de **sélection**, pas de **migration** ;
- générations non chevauchantes.

Alors les fréquences restent stables et : **(p + q)² = p² + 2pq + q² = 1**,
soit f(AA) = p², f(Aa) = 2pq, f(aa) = q².

### 4. Utilisations
- **Cas de dominance** : on ne distingue pas AA et Aa, donc on part de f(aa) = q² → **q = √f(aa)**,
  puis p = 1 − q et la fréquence des hétérozygotes 2pq (porteurs sains).
- **Tester l'équilibre** : calculer les effectifs théoriques (p²N, 2pqN, q²N) et les comparer aux
  effectifs observés (test du χ² : si χ² calculé < χ² théorique, la population est en équilibre).
- **Gène lié à X** : chez les mâles (XY), la fréquence d'un phénotype récessif est directement q ;
  chez les femelles elle vaut q².
""",
                key_points=[
                    "p + q = 1 ; p = f(AA) + ½ f(Aa).",
                    "Équilibre : p², 2pq, q² (conditions : grand effectif, panmixie, pas de mutation, sélection ni migration).",
                    "Dominance : q = √f(aa).",
                    "Gène lié à X : fréquence chez les mâles = q.",
                ],
                mistakes=[
                    "Calculer p = √f(AA) dans une population dont on ne sait pas si elle est en équilibre.",
                    "Utiliser 2pq pour la fréquence de l'allèle a au lieu de celle des hétérozygotes.",
                ],
                ar="""تتميز الساكنة بتردداتها الحليلية (p و q مع p + q = 1) والمورثية. في ساكنة مثالية (عدد كبير، تزاوج
عشوائي، غياب الطفرات والانتقاء والهجرة) تبقى الترددات ثابتة عبر الأجيال: هذا هو توازن هاردي-واينبرغ حيث
f(AA) = p² و f(Aa) = 2pq و f(aa) = q². في حالة السيادة نحسب q = √f(aa).""",
                darija="""Population 3andha fréquences: p dyal A o q dyal a, o p + q = 1. Ila population kbira,
kayzawjo b zhar, o ma kaynach mutation, sélection wla migration → fréquences kayb9aw tabtin: AA = p²,
Aa = 2pq, aa = q². F dominance, kanbdaw b q = √(aa).""",
            )],
            qcm=[
                ("Dans une population de 100 individus : 36 AA, 48 Aa, 16 aa. La fréquence de A est :", ["0,36", "0,6", "0,4", "0,48"], [1], "p = 0,36 + 0,48/2 = 0,60."),
                ("Une maladie récessive touche 1 personne sur 10 000 dans une population en équilibre. q vaut :", ["0,0001", "0,01", "0,1", "0,02"], [1], "q = √0,0001 = 0,01."),
                ("Parmi ces conditions, lesquelles sont nécessaires à l'équilibre de Hardy-Weinberg ?", ["Panmixie", "Population de grand effectif",
                  "Sélection naturelle forte", "Absence de migration"], [0, 1, 3], "La sélection modifie les fréquences."),
                ("Si p = 0,7, la fréquence attendue des hétérozygotes est :", ["0,21", "0,42", "0,49", "0,09"], [1], "2pq = 2 × 0,7 × 0,3 = 0,42."),
                ("Pour un gène lié à X, la fréquence des mâles présentant le phénotype récessif est :", ["q²", "q", "2pq", "p"], [1], "Les mâles n'ont qu'un X."),
            ],
            vf=[
                ("Dans une population en équilibre, p + q = 1.", True, "Pour un gène à deux allèles, c'est toujours vrai."),
                ("La panmixie signifie que les individus choisissent leur partenaire selon leur phénotype.", False, "Panmixie = croisements au hasard."),
                ("Le test du χ² permet de vérifier si une population est en équilibre de Hardy-Weinberg.", True, "On compare effectifs observés et théoriques."),
            ],
            exercises=[dict(
                slug="ex-c9-hw-groupes", title="Groupes sanguins MN : équilibre d'une population", kind="bac", difficulty=2, duration=25,
                statement="""
Le système sanguin MN est contrôlé par un gène à deux allèles codominants M et N. Dans un échantillon de
1000 personnes, on compte : 298 [M], 489 [MN], 213 [N].

1. Calculez les fréquences génotypiques et alléliques.
2. Calculez les effectifs théoriques attendus si la population est en équilibre de Hardy-Weinberg.
3. Le χ² calculé vaut environ 0,22 ; le χ² théorique (1 ddl, risque 5 %) vaut 3,84. Concluez.
""",
                correction="""
1. f(MM) = 0,298 ; f(MN) = 0,489 ; f(NN) = 0,213.
   p = f(M) = 0,298 + 0,489/2 = **0,5425** ; q = f(N) = 0,213 + 0,489/2 = **0,4575** (p + q = 1).
2. Effectifs théoriques : MM = p² × 1000 ≈ **294** ; MN = 2pq × 1000 ≈ **496** ; NN = q² × 1000 ≈ **209**.
3. χ² calculé (≈ 0,22) < 3,84 : l'écart entre observé et théorique n'est pas significatif ; la population
   est **en équilibre de Hardy-Weinberg** pour ce gène.
""")],
            terms=[
                ("Pool génétique", "الحوض الجيني", "Ensemble des allèles de tous les individus d'une population.", "Le « réservoir » d'allèles de la population."),
                ("Fréquence allélique", "التردد الحليلي", "Proportion d'un allèle parmi tous les allèles du gène dans une population.", "La part d'un allèle dans le réservoir."),
                ("Panmixie", "التزاوج العشوائي", "Situation où les croisements se font au hasard entre les individus.", "On se marie au hasard (génétiquement)."),
                ("Loi de Hardy-Weinberg", "قانون هاردي-واينبرغ", "Dans une population idéale, fréquences alléliques et génotypiques constantes : p², 2pq, q².", "Rien ne change si rien ne perturbe."),
            ],
        ),
        dict(
            slug="c10-facteurs-variation",
            title="Facteurs de variation de la diversité génétique des populations",
            title_ar="عوامل تغير التنوع الوراثي للساكنات",
            lessons=[dict(
                slug="l17-mutation-selection-derive",
                title="Mutation, sélection naturelle, dérive génétique et migration",
                title_ar="الطفرة، الانتقاء الطبيعي، الانحراف الوراثي والهجرة",
                summary="""Les populations réelles évoluent : les mutations créent de nouveaux allèles, la sélection
naturelle favorise les allèles avantageux, la dérive génétique modifie les fréquences au hasard dans les
petites populations, et les migrations échangent des allèles entre populations.""",
                content="""
### 1. Les mutations
Seule source de **nouveaux allèles**. Leur fréquence est faible, mais elles enrichissent le pool génétique
et fournissent la matière première de l'évolution.

### 2. La sélection naturelle
Les individus porteurs d'allèles qui augmentent la survie ou la reproduction dans un milieu donné laissent
plus de descendants : la fréquence de ces allèles **augmente**.
- **Phalène du bouleau** (Biston betularia) : en Angleterre industrielle, les troncs noircis par la
  pollution ont favorisé la forme sombre (carbonaria), moins visible pour les oiseaux.
- **Drépanocytose et paludisme** : en zone d'endémie palustre, les hétérozygotes (HbA/HbS) résistent mieux
  au paludisme → maintien d'une fréquence élevée de l'allèle S.
- Résistance des bactéries aux antibiotiques, des insectes aux insecticides.

### 3. La dérive génétique
Variation **aléatoire** des fréquences alléliques d'une génération à l'autre, due à l'échantillonnage des
gamètes. Elle est forte dans les **petites populations** et peut conduire à la fixation ou à la perte d'un
allèle (effet fondateur, goulot d'étranglement).

### 4. La migration (flux génique)
Les échanges d'individus entre populations introduisent ou retirent des allèles, et tendent à
**rapprocher** les compositions génétiques des populations.

### 5. Bilan
| Facteur | Effet |
|---|---|
| Mutation | crée de la diversité |
| Sélection | orientée par le milieu |
| Dérive | aléatoire, forte si petit effectif |
| Migration | homogénéise les populations |
""",
                key_points=[
                    "Mutation = seule source de nouveaux allèles.",
                    "Sélection naturelle : effet orienté par le milieu.",
                    "Dérive génétique : effet aléatoire, important dans les petites populations.",
                    "Migration : échange d'allèles entre populations.",
                ],
                mistakes=[
                    "Dire que le milieu « provoque » les mutations utiles : il sélectionne des mutations déjà présentes.",
                    "Confondre dérive (hasard) et sélection (avantage).",
                ],
                ar="""في الساكنات الحقيقية تتغير الترددات الحليلية بفعل عدة عوامل: الطفرات التي تنتج حليلات جديدة،
والانتقاء الطبيعي الذي يرفع تردد الحليلات المفيدة في وسط معين (مثل فراشة السندر)، والانحراف الوراثي الذي يغير
الترددات بشكل عشوائي خاصة في الساكنات الصغيرة، والهجرة التي تنقل الحليلات بين الساكنات.""",
                darija="""F l7a9i9a, populations katbddel: mutation katjib allèles jdad, sélection naturelle
katkhalli li 3ando avantage ykther (phalène l'k7la f l'pollution), dérive katbddel b zhar khasatan f
population sghira, o migration katdkhel o tkhrej allèles.""",
            )],
            qcm=[
                ("Quel facteur est la seule source de nouveaux allèles ?", ["La sélection", "La dérive", "La mutation", "La migration"], [2], "Les autres modifient les fréquences d'allèles existants."),
                ("La dérive génétique est particulièrement importante :", ["Dans les grandes populations", "Dans les petites populations",
                  "Uniquement chez les bactéries", "Quand la sélection est forte"], [1], "Plus l'effectif est faible, plus l'échantillonnage pèse."),
                ("L'augmentation de la forme sombre de la phalène dans les zones industrielles illustre :", ["La dérive", "La sélection naturelle", "La migration", "La panmixie"], [1],
                 "Les oiseaux prédateurs repèrent moins la forme sombre sur les troncs noircis."),
                ("La migration entre deux populations tend à :", ["Les différencier", "Rapprocher leurs fréquences alléliques", "Créer des mutations", "Supprimer la dérive"], [1], "Flux génique."),
                ("Le maintien de l'allèle de la drépanocytose en Afrique s'explique par :", ["L'avantage des hétérozygotes face au paludisme",
                  "Une mutation très fréquente", "L'absence de sélection", "La panmixie"], [0], "Sélection en faveur des hétérozygotes."),
            ],
            vf=[
                ("La sélection naturelle crée de nouveaux allèles.", False, "Elle trie des allèles existants."),
                ("Un effet fondateur est un cas de dérive génétique.", True, "Une petite population fondatrice n'emporte qu'une partie des allèles."),
                ("Les mutations sont orientées par les besoins de l'organisme.", False, "Elles sont aléatoires."),
            ],
            exercises=[dict(
                slug="ex-c10-phalene", title="La phalène du bouleau", kind="bac", difficulty=2, duration=20,
                statement="""
Près de Manchester, la fréquence de la forme sombre (carbonaria) de la phalène du bouleau est passée de
moins de 1 % en 1848 à environ 98 % en 1895. Après les lois anti-pollution (1960), la forme claire est
redevenue majoritaire. L'allèle « sombre » (C) est dominant sur l'allèle « clair » (c).

1. Proposez une explication à l'augmentation de la forme sombre entre 1848 et 1895.
2. En 1895, 2 % des papillons sont clairs. En supposant l'équilibre, calculez la fréquence de l'allèle c.
3. Expliquez l'évolution observée après 1960.
""",
                correction="""
1. La pollution a noirci les troncs (disparition des lichens clairs). Les papillons sombres sont moins vus
   par les oiseaux prédateurs : ils survivent et se reproduisent davantage. L'allèle C augmente : c'est la
   **sélection naturelle**, le milieu favorisant un allèle préexistant (apparu par mutation).
2. f([c]) = f(cc) = q² = 0,02 → q = √0,02 ≈ **0,14** ; p ≈ 0,86.
3. La pollution diminue, les troncs s'éclaircissent : la forme claire redevient avantagée, la sélection
   s'inverse et la fréquence de c augmente à nouveau.
""")],
            terms=[
                ("Sélection naturelle", "الانتقاء الطبيعي", "Survie et reproduction différentielles des individus selon leurs caractères, dans un milieu donné.", "Le milieu « trie » les individus."),
                ("Dérive génétique", "الانحراف الوراثي", "Variation aléatoire des fréquences alléliques, importante dans les petites populations.", "Le hasard change les fréquences."),
                ("Flux génique", "الانسياب الجيني", "Transfert d'allèles d'une population à une autre par migration.", "Les allèles voyagent avec les individus."),
            ],
        ),
        dict(
            slug="c11-espece",
            title="Notion d'espèce et spéciation",
            title_ar="مفهوم النوع وظهور الأنواع",
            lessons=[dict(
                slug="l18-espece-speciation",
                title="Critères de définition de l'espèce et formation de nouvelles espèces",
                title_ar="معايير تحديد النوع وتشكل أنواع جديدة",
                summary="""Une espèce regroupe des individus qui se ressemblent et qui peuvent se reproduire entre eux en
donnant une descendance fertile. Une nouvelle espèce apparaît quand des populations sont isolées et
accumulent des différences jusqu'à ne plus pouvoir se croiser (spéciation).""",
                content="""
### 1. Les critères de l'espèce
- **Critère morphologique** (ressemblance) : utile mais insuffisant (dimorphisme sexuel, races de chiens
  très différentes mais même espèce ; espèces jumelles très semblables).
- **Critère d'interfécondité** : les individus d'une même espèce se croisent et donnent une
  **descendance fertile**. Ex. : âne × jument → mulet ; cheval × ânesse → bardot ; ces hybrides sont stériles :
  le cheval et l'âne sont deux espèces distinctes.
- Critères complémentaires : génétiques (caryotype, séquences d'ADN), écologiques, comportementaux.

### 2. La spéciation
1. Une population est séparée en sous-populations (**isolement géographique** : montagne, mer, fleuve…).
2. Chaque sous-population évolue indépendamment (mutations, sélection, dérive) : les pools génétiques
   divergent.
3. Un **isolement reproducteur** apparaît (différences de période de reproduction, de comportement
   nuptial, incompatibilité des gamètes, hybrides stériles).
4. Même si les populations se retrouvent, elles ne se croisent plus : ce sont deux espèces.

### 3. Exemples
Pinsons des Galápagos, salamandres Ensatina en Californie (espèces en anneau).
""",
                key_points=[
                    "Espèce = ressemblance + interfécondité avec descendance fertile.",
                    "Le critère morphologique seul est insuffisant.",
                    "Spéciation : isolement géographique → divergence génétique → isolement reproducteur.",
                    "Hybride stérile (mulet) → parents d'espèces différentes.",
                ],
                mistakes=[
                    "Dire que deux individus qui se croisent sont forcément de la même espèce : il faut une descendance FERTILE.",
                    "Croire que la spéciation est instantanée : elle s'étale en général sur de nombreuses générations.",
                ],
                ar="""يضم النوع أفرادا متشابهين قادرين على التزاوج فيما بينهم وإعطاء خلف خصب. المعيار المورفولوجي وحده غير
كاف. يظهر نوع جديد عندما تنعزل ساكنات جغرافيا فتتراكم بينها اختلافات وراثية حتى يظهر عزل تكاثري يمنع التزاوج.""",
                darija="""Espèce: wa7ed lgroupe kaytchabho o kaytzawjo o wladhom ywlldo (fertiles). Hmar o 3awd
kayjibo bghal walakin bghal ma kaywlldch: donc espèces mkhtalfin. Espèce jdida katban mni population
kat9ssem (jbel, b7ar...), o kol jiha katbddel 7tta ma b9awch y9dro ytzawjo.""",
            )],
            qcm=[
                ("Deux individus appartiennent à la même espèce s'ils :", ["Se ressemblent", "Donnent une descendance fertile", "Vivent au même endroit", "Ont la même couleur"], [1], "Critère d'interfécondité."),
                ("Le mulet, hybride stérile de l'âne et de la jument, montre que :", ["L'âne et le cheval sont de la même espèce",
                  "L'âne et le cheval sont deux espèces différentes", "Le critère morphologique suffit", "La spéciation est impossible"], [1], "La descendance n'est pas fertile."),
                ("La première étape d'une spéciation géographique est souvent :", ["Un isolement reproducteur", "Un isolement géographique", "Une hybridation", "Une panmixie"], [1], "Une barrière sépare la population."),
                ("Quels facteurs font diverger deux populations isolées ?", ["Mutations", "Sélection naturelle", "Dérive génétique", "Flux génique entre elles"], [0, 1, 2],
                 "Le flux génique, au contraire, les rapproche."),
            ],
            vf=[
                ("Le critère morphologique suffit toujours à définir une espèce.", False, "Il existe des espèces jumelles et un dimorphisme sexuel."),
                ("L'isolement reproducteur empêche le flux génique entre deux populations.", True, "C'est la condition d'une nouvelle espèce."),
            ],
            exercises=[],
            terms=[
                ("Espèce", "النوع", "Ensemble d'individus semblables, interféconds, dont la descendance est fertile.", "Ceux qui peuvent avoir ensemble des petits fertiles."),
                ("Spéciation", "ظهور الأنواع", "Processus d'apparition de nouvelles espèces à partir d'une espèce ancestrale.", "La naissance d'une nouvelle espèce."),
                ("Isolement reproducteur", "العزل التكاثري", "Ensemble des barrières qui empêchent deux populations de se croiser.", "Ils ne peuvent plus se reproduire ensemble."),
            ],
        ),
    ],
)
