"""Unité 2 — Nature de l'information génétique et mécanisme de son expression ; génie génétique (≈19 %)."""

UNIT = dict(
    slug="u2-information-genetique", domain="biologie", weight=19,
    title="Nature de l'information génétique et mécanisme de son expression – Génie génétique",
    title_ar="طبيعة الخبر الوراثي وآلية تعبيره – الهندسة الوراثية",
    chapters=[
        dict(
            slug="c3-notion-information-genetique",
            title="Notion de l'information génétique",
            title_ar="مفهوم الخبر الوراثي",
            lessons=[
                dict(
                    slug="l5-adn-support",
                    title="Localisation et nature chimique de l'information génétique",
                    title_ar="تموضع الخبر الوراثي وطبيعته الكيميائية",
                    summary="""L'information génétique est localisée dans le noyau et portée par l'ADN, comme le
montrent la transgenèse et les expériences de transformation bactérienne. L'ADN est une double hélice de
nucléotides dont les bases sont complémentaires (A-T, C-G).""",
                    content="""
### 1. Le noyau contient l'information génétique
Les expériences de **mérotomie** (acétabulaire, amibe) et de **transfert de noyau** montrent que la partie
qui garde le noyau régénère un organisme complet et que les caractères de l'organisme obtenu sont ceux du
donneur du noyau.

### 2. L'ADN est le support de l'information génétique
- **Griffith (1928)** : des pneumocoques R (non virulents) vivants mélangés à des pneumocoques S
  (virulents) tués par la chaleur deviennent S : c'est la **transformation bactérienne**.
- **Avery (1944)** : la transformation n'a lieu qu'avec l'extrait d'**ADN** des bactéries S ; elle est
  supprimée par l'ADNase, mais pas par les protéases ni les ARNases.

### 3. Structure de l'ADN
- Polymère de **nucléotides** : phosphate + désoxyribose + base azotée (A, T, C, G).
- Deux brins **antiparallèles** enroulés en **double hélice** (Watson et Crick, 1953).
- **Complémentarité** des bases : A=T (2 liaisons hydrogène) et C≡G (3 liaisons hydrogène) ; d'où
  A/T = 1 et C/G = 1 (règles de Chargaff).
- L'information est portée par la **séquence** des nucléotides.

### 4. Chromatine et chromosomes
Dans le noyau en interphase, l'ADN associé à des protéines (histones) forme la **chromatine**. Pendant la
division, elle se condense en **chromosomes** visibles. Un chromosome peut avoir une chromatide (après
l'anaphase) ou deux chromatides (après la réplication).
""",
                    key_points=[
                        "Le noyau contient l'information génétique (mérotomie, transfert de noyau).",
                        "Griffith et Avery : l'ADN est la molécule responsable de la transformation bactérienne.",
                        "ADN : double hélice, nucléotides, bases complémentaires A-T et C-G.",
                        "L'information génétique = séquence des nucléotides.",
                    ],
                    mistakes=[
                        "Confondre la conclusion de Griffith (un « principe transformant » existe) et celle d'Avery (ce principe est l'ADN).",
                        "Écrire de l'uracile (U) dans l'ADN : U n'existe que dans l'ARN.",
                    ],
                    ar="""بينت تجارب البتر وزرع النواة أن الخبر الوراثي يتواجد في النواة. وأظهرت تجارب غريفيث ثم أفري أن
جزيئة ADN هي المسؤولة عن التحول البكتيري، أي أنها الدعامة الكيميائية للخبر الوراثي. تتكون جزيئة ADN من سلسلتين
من النيكليوتيدات ملتفتين على شكل لولب مزدوج، مع تكامل القواعد A مع T و C مع G.""",
                    darija="""Tajarib bayno belli l'information génétique kayna f noyau. Griffith chaf belli bactéries R
kaywliw S, o Avery bayyen belli lmas2oul howa ADN machi protéines. ADN fih jouj brins mlwyin (double
hélice), o les bases kaytkemlo: A m3a T, C m3a G. L'information hiya tartib dyal had les bases.""",
                ),
                dict(
                    slug="l6-replication-mitose",
                    title="Réplication de l'ADN et cycle cellulaire",
                    title_ar="مضاعفة ADN والدورة الخلوية",
                    summary="""Avant chaque mitose, l'ADN se réplique pendant la phase S de l'interphase selon un mode
semi-conservatif. La mitose répartit ensuite de façon égale les chromosomes entre deux cellules filles
génétiquement identiques.""",
                    content="""
### 1. Le cycle cellulaire
Interphase (**G1** → **S** → **G2**) puis **mitose**. La quantité d'ADN par noyau passe de **Q** à **2Q**
pendant la phase S, puis revient à Q à la fin de la mitose (télophase / cytodiérèse).

### 2. La réplication semi-conservative
- **Meselson et Stahl** (azote lourd ¹⁵N puis léger ¹⁴N) : après une génération, tout l'ADN est
  hybride (densité intermédiaire) ; après deux générations, 50 % hybride + 50 % léger. Chaque nouvelle
  molécule contient donc **un brin ancien et un brin nouveau**.
- L'**ADN polymérase** synthétise le nouveau brin en respectant la complémentarité des bases.
- La réplication démarre en de nombreux points (**yeux de réplication**).

### 3. Les phases de la mitose
1. **Prophase** : condensation des chromosomes à 2 chromatides, disparition de l'enveloppe nucléaire,
   formation du fuseau.
2. **Métaphase** : chromosomes alignés sur la plaque équatoriale.
3. **Anaphase** : clivage des centromères, les chromatides sœurs migrent vers les pôles opposés.
4. **Télophase** : décondensation, reformation des noyaux ; puis cytodiérèse.

### 4. Conséquence
La réplication conforme puis la répartition égale des chromatides assurent la **conservation de
l'information génétique** : les deux cellules filles ont le même caryotype et la même information que la
cellule mère.
""",
                    key_points=[
                        "Phase S : réplication, Q → 2Q.",
                        "Réplication semi-conservative (Meselson et Stahl), par l'ADN polymérase.",
                        "Mitose : prophase, métaphase, anaphase, télophase.",
                        "Mitose = reproduction conforme : cellules filles identiques à la cellule mère.",
                    ],
                    mistakes=[
                        "Situer la réplication pendant la mitose : elle a lieu en phase S de l'interphase.",
                        "Dire que l'anaphase de mitose sépare des chromosomes homologues : elle sépare des chromatides sœurs.",
                    ],
                    ar="""خلال المرحلة S من السطور الانقسامي تتضاعف كمية ADN من Q إلى 2Q بطريقة نصف محافظة: كل جزيئة
جديدة تتكون من سلسلة قديمة وسلسلة جديدة (تجربة ميسلسون وستال). بعد ذلك يوزع الانقسام غير المباشر (الأطوار التمهيدي
والاستوائي والانفصالي والنهائي) الصبغيات بالتساوي، فتحصل خليتان مطابقتان وراثيا للخلية الأم.""",
                    darija="""9bel ma tteqsem, l'cellule katnsakh ADN dyalha f phase S (Q twli 2Q). Kol ADN jdid
fih brin 9dim o brin jdid: semi-conservative. Mn b3d mitose kat9essem chromatides bel3dl, donc jouj
cellules bnat kaykono b7al b7al o b7al l'cellule l'om.""",
                ),
            ],
            qcm=[
                ("Les expériences d'Avery ont montré que le principe transformant est :", ["Une protéine", "L'ADN", "L'ARN", "Un lipide"], [1],
                 "Seul l'extrait d'ADN transforme les bactéries R ; l'ADNase supprime l'effet."),
                ("Dans l'ADN, la base complémentaire de la guanine est :", ["Adénine", "Thymine", "Cytosine", "Uracile"], [2], "C≡G, trois liaisons hydrogène."),
                ("La réplication de l'ADN a lieu pendant :", ["La phase G1", "La phase S", "La métaphase", "L'anaphase"], [1], "Q → 2Q pendant la phase S."),
                ("Après 2 générations en milieu ¹⁴N (expérience de Meselson et Stahl), on obtient :", [
                  "100 % d'ADN lourd", "100 % d'ADN hybride", "50 % hybride et 50 % léger", "25 % hybride et 75 % léger"], [2],
                 "C'est le résultat attendu pour une réplication semi-conservative."),
                ("Pendant l'anaphase de la mitose :", ["Les chromatides sœurs se séparent", "Les chromosomes s'alignent à l'équateur",
                  "L'enveloppe nucléaire se reforme", "La quantité d'ADN par cellule double"], [0], "Le centromère se clive et les chromatides migrent."),
            ],
            vf=[
                ("Le rapport (A+T)/(C+G) est égal à 1 dans tout ADN.", False, "Ce sont A/T et C/G qui valent 1 ; (A+T)/(C+G) varie selon les espèces."),
                ("Les deux cellules issues d'une mitose ont la même information génétique.", True, "C'est une reproduction conforme."),
                ("L'ADN polymérase utilise un brin ancien comme modèle.", True, "Chaque brin parental sert de matrice."),
            ],
            exercises=[dict(
                slug="ex-c3-adn-cycle", title="Évolution de la quantité d'ADN au cours du cycle", kind="bac", difficulty=1, duration=20,
                statement="""
On mesure la quantité d'ADN par noyau (en unités arbitraires, u.a.) dans des cellules de racine d'oignon :
- de t0 à t1 : 10 u.a. (stable) ;
- de t1 à t2 : augmentation progressive jusqu'à 20 u.a. ;
- de t2 à t3 : 20 u.a. (stable) ;
- en t3 : chute brutale à 10 u.a.

1. Identifiez les phases du cycle correspondant à chaque intervalle.
2. Expliquez l'augmentation entre t1 et t2 en vous appuyant sur l'expérience de Meselson et Stahl.
3. Expliquez la chute en t3 et dites ce qu'elle garantit pour les cellules filles.
""",
                correction="""
1. t0-t1 : **G1** (Q = 10) ; t1-t2 : **phase S** (réplication) ; t2-t3 : **G2** puis mitose jusqu'à
   l'anaphase (2Q = 20) ; t3 : fin de mitose (télophase + cytodiérèse).
2. L'ADN se réplique : chaque molécule donne deux molécules identiques, chacune formée d'un brin ancien et
   d'un brin néoformé (**réplication semi-conservative**, démontrée par Meselson et Stahl avec ¹⁵N/¹⁴N).
3. En t3 la cellule se divise : chaque cellule fille reçoit une chromatide de chaque chromosome, donc
   Q = 10. Cela garantit que les cellules filles ont la **même quantité et la même information génétique**
   que la cellule mère.
""")],
            terms=[
                ("ADN", "الحمض النووي الريبوزي منقوص الأوكسجين", "Molécule en double hélice formée de nucléotides (A, T, C, G), support de l'information génétique.", "Le livre de recettes de la cellule."),
                ("Nucléotide", "النيكليوتيد", "Unité de l'ADN : un phosphate, un sucre (désoxyribose) et une base azotée.", "Une « lettre » de l'ADN."),
                ("Réplication semi-conservative", "المضاعفة نصف المحافظة", "Mode de duplication de l'ADN où chaque molécule fille garde un brin parental.", "On garde la moitié ancienne, on refait l'autre."),
                ("Chromatide", "الصبيغي", "Chacune des deux copies identiques d'un chromosome après réplication, reliées au centromère.", "Une moitié d'un chromosome en forme de X."),
                ("Transformation bactérienne", "التحول البكتيري", "Acquisition par une bactérie de caractères nouveaux après absorption d'ADN étranger.", "Une bactérie change en « avalant » de l'ADN."),
            ],
        ),
        dict(
            slug="c4-expression-information-genetique",
            title="Expression de l'information génétique",
            title_ar="تعبير الخبر الوراثي",
            lessons=[
                dict(
                    slug="l7-gene-mutation",
                    title="Relation caractère – protéine – gène ; les mutations",
                    title_ar="العلاقة صفة – بروتين – مورثة ؛ الطفرات",
                    summary="""Un caractère dépend d'une protéine, dont la séquence d'acides aminés est déterminée par un
gène (portion d'ADN). Une mutation modifie la séquence du gène et peut changer la protéine, donc le
caractère : exemple de la drépanocytose.""",
                    content="""
### 1. Caractère, protéine, gène
- Un **caractère** (phénotype) résulte de l'activité de **protéines** (enzymes, protéines de structure…).
- Une protéine est une chaîne d'**acides aminés** dont l'ordre est déterminé par un **gène**.
- Un **gène** est une portion d'ADN occupant un **locus** précis sur un chromosome ; ses versions
  différentes sont des **allèles**.

### 2. Exemple : la drépanocytose
- Allèle normal : codon 6 de la β-globine **GAG** → acide glutamique.
- Allèle muté : **GTG** → valine.
- L'hémoglobine S anormale polymérise quand le O₂ manque : les hématies prennent une forme de faucille,
  bouchent les capillaires et sont détruites → anémie.

### 3. Les mutations ponctuelles
| Type | Effet possible |
|---|---|
| Substitution | même acide aminé (mutation silencieuse), autre acide aminé, ou codon stop |
| Addition / délétion d'un nucléotide | **décalage du cadre de lecture** : protéine très modifiée ou tronquée |

Les mutations sont rares, spontanées ou provoquées par des agents mutagènes (UV, rayons X, certains
produits chimiques). Elles sont à l'origine de nouveaux allèles.
""",
                    key_points=[
                        "Gène → protéine → caractère.",
                        "Allèles = versions d'un même gène, au même locus.",
                        "Drépanocytose : substitution GAG → GTG, Glu → Val.",
                        "Addition/délétion → décalage du cadre de lecture.",
                    ],
                    mistakes=[
                        "Dire que toute mutation change la protéine : une substitution peut être silencieuse (code redondant).",
                        "Confondre gène et allèle.",
                    ],
                    ar="""تتحكم البروتينات في ظهور الصفات، ويحدد ترتيب الأحماض الأمينية في البروتين ترتيبُ النيكليوتيدات في
المورثة. الطفرة تغيير في متتالية المورثة قد يؤدي إلى بروتين غير عادي وصفة جديدة، مثل فقر الدم المنجلي حيث يتحول
الرامز GAG إلى GTG فيعوض حمض الكلوتاميك بالفالين.""",
                    darija="""Kol caractère kaytbe3 protéine, o protéine kat2tsna3 3la 7sab gène (tartib dyal
nucléotides). Ila w9e3 tbdil f gène (mutation), protéine t9der tbddel o caractère m3aha. Mital:
drépanocytose, GAG wellat GTG, o hématies welaw b7al mnjel.""",
                ),
                dict(
                    slug="l8-synthese-proteines",
                    title="Synthèse des protéines : transcription et traduction",
                    title_ar="تركيب البروتينات: الاستنساخ والترجمة",
                    summary="""L'information du gène est d'abord copiée en ARN messager dans le noyau (transcription),
puis traduite en protéine dans le cytoplasme par les ribosomes, selon le code génétique (traduction).""",
                    content="""
### 1. L'ARN messager, intermédiaire
L'ADN reste dans le noyau, alors que la synthèse des protéines a lieu dans le cytoplasme. L'**ARNm**
(simple brin, ribose, **uracile** à la place de la thymine) transporte la copie de l'information.

### 2. La transcription (noyau)
- L'**ARN polymérase** ouvre la double hélice et synthétise l'ARNm en lisant le **brin transcrit**
  (brin matrice) : A→U, T→A, C→G, G→C.
- L'ARNm a donc la même séquence que le **brin non transcrit** (codant), avec U au lieu de T.

### 3. Le code génétique
- Un **codon** = 3 nucléotides de l'ARNm → 1 acide aminé ; 64 codons dont 61 codent des acides aminés.
- **AUG** : codon initiateur (méthionine) ; **UAA, UAG, UGA** : codons stop.
- Il est **universel**, **redondant** (plusieurs codons pour un même acide aminé) et **non chevauchant**.

### 4. La traduction (cytoplasme, ribosomes)
1. **Initiation** : le ribosome se fixe sur l'ARNm au codon AUG ; un ARNt porteur de méthionine
   s'apparie par son **anticodon** (UAC).
2. **Élongation** : le ribosome avance codon par codon ; chaque ARNt apporte l'acide aminé correspondant ;
   une liaison peptidique se forme.
3. **Terminaison** : au codon stop, le ribosome se dissocie et le polypeptide est libéré.
Plusieurs ribosomes peuvent traduire le même ARNm en même temps : **polysome**.
""",
                    key_points=[
                        "Transcription (noyau, ARN polymérase) : ADN → ARNm.",
                        "Traduction (cytoplasme, ribosomes, ARNt) : ARNm → protéine.",
                        "Code génétique : codon de 3 nucléotides, universel, redondant ; AUG start, UAA/UAG/UGA stop.",
                        "ARNm = copie du brin non transcrit avec U à la place de T.",
                    ],
                    mistakes=[
                        "Lire les codons sur l'ADN au lieu de l'ARNm dans le tableau du code génétique.",
                        "Oublier que le codon stop ne code aucun acide aminé.",
                        "Écrire T dans un ARN.",
                    ],
                    ar="""يتم تركيب البروتين في مرحلتين: الاستنساخ داخل النواة حيث ينسخ إنزيم ARN بوليميراز السلسلة
المنسوخة من ADN إلى ARNm، ثم الترجمة في السيتوبلازم على مستوى الريبوزومات حيث يترجم كل رامز (ثلاث نيكليوتيدات)
إلى حمض أميني حسب الرمز الوراثي، بمساعدة ARNt، من رامز البداية AUG إلى رامز التوقف.""",
                    darija="""ADN ma kaykhrejch mn noyau, donc kaytnsakh f ARNm (transcription). ARNm kaymchi
l cytoplasme, o ribosome kay9rah 3 b 3 (codons) o kayjib ARNt kol acide aminé (traduction). Kanbdaw
b AUG o kansaliw b codon stop. F ARN kayn U blasst T.""",
                ),
            ],
            qcm=[
                ("La transcription a lieu :", ["Dans le noyau", "Dans le cytoplasme", "Sur les ribosomes", "Dans la mitochondrie seulement"], [0],
                 "Chez les eucaryotes, l'ARNm est synthétisé dans le noyau."),
                ("Si le brin transcrit de l'ADN est TAC GGA, l'ARNm est :", ["ATG CCT", "AUG CCU", "UAC GGA", "TAC GGA"], [1],
                 "Complémentarité avec U à la place de T."),
                ("Le code génétique est dit redondant car :", ["Un codon code plusieurs acides aminés",
                  "Plusieurs codons peuvent coder le même acide aminé", "Il est le même chez tous les êtres vivants",
                  "Les codons se chevauchent"], [1], "Ex. : la leucine est codée par 6 codons."),
                ("Quels codons sont des codons stop ?", ["AUG", "UAA", "UAG", "UGA"], [1, 2, 3], "AUG est le codon initiateur."),
                ("Une délétion d'un nucléotide au début d'un gène entraîne en général :", ["Aucun effet",
                  "Un décalage du cadre de lecture", "Le changement d'un seul acide aminé", "Une duplication du gène"], [1],
                 "Tous les codons suivants sont modifiés."),
            ],
            vf=[
                ("L'ARNm a la même séquence que le brin transcrit, avec U à la place de T.", False, "Il a la séquence du brin NON transcrit (codant)."),
                ("Une mutation par substitution peut être sans effet sur la protéine.", True, "Le code est redondant : mutation silencieuse."),
                ("La drépanocytose résulte du remplacement de l'acide glutamique par la valine.", True, "Codon 6 de la β-globine : GAG → GTG."),
            ],
            exercises=[dict(
                slug="ex-c4-traduction", title="De l'ADN à la protéine : analyse d'une mutation", kind="bac", difficulty=2, duration=25,
                statement="""
Voici un fragment du **brin non transcrit** d'un gène normal et du même fragment chez un allèle muté :

- Allèle normal : `ATG GCA TGG AAA GAG TAA`
- Allèle muté : `ATG GCA TGA AAA GAG TAA`

Extrait du code génétique : AUG = Met ; GCA = Ala ; UGG = Trp ; AAA = Lys ; GAG = Glu ; UAA, UAG, UGA = Stop.

1. Donnez la séquence du brin transcrit et de l'ARNm de l'allèle normal.
2. Déterminez la séquence d'acides aminés codée par chaque allèle.
3. Nommez le type de mutation et expliquez ses conséquences sur la protéine et sur le phénotype.
""",
                correction="""
1. Brin transcrit (complémentaire) : `TAC CGT ACC TTT CTC ATT`.
   ARNm (= brin non transcrit avec U) : `AUG GCA UGG AAA GAG UAA`.
2. Normal : **Met – Ala – Trp – Lys – Glu** (puis stop).
   Muté : ARNm `AUG GCA UGA …` → **Met – Ala** puis stop.
3. Il s'agit d'une **substitution** (G → A au 9ᵉ nucléotide) qui transforme le codon UGG (Trp) en codon
   **stop** UGA. La protéine est **tronquée** (2 acides aminés au lieu de 5 dans ce fragment), donc
   probablement non fonctionnelle : le caractère contrôlé par cette protéine sera modifié.
""")],
            terms=[
                ("Gène", "المورثة", "Portion d'ADN située à un locus précis, qui détermine la séquence d'une protéine.", "Une « recette » pour une protéine."),
                ("Allèle", "الحليل", "Une des versions possibles d'un gène, au même locus.", "Deux variantes de la même recette."),
                ("ARN messager", "ARN الرسول", "Copie simple brin d'un gène, qui transporte l'information du noyau au cytoplasme.", "La photocopie qui sort du noyau."),
                ("Codon", "الرامز", "Triplet de nucléotides de l'ARNm correspondant à un acide aminé ou à un signal stop.", "Un « mot » de 3 lettres."),
                ("Mutation", "الطفرة", "Modification accidentelle et héréditaire de la séquence de l'ADN.", "Une faute de frappe dans l'ADN."),
                ("Traduction", "الترجمة", "Synthèse d'une protéine par les ribosomes à partir de l'ARNm, selon le code génétique.", "Passer de la langue ARN à la langue protéine."),
            ],
        ),
        dict(
            slug="c5-genie-genetique",
            title="Génie génétique",
            title_ar="الهندسة الوراثية",
            lessons=[
                dict(
                    slug="l9-techniques-genie-genetique",
                    title="Techniques et applications du génie génétique",
                    title_ar="تقنيات وتطبيقات الهندسة الوراثية",
                    summary="""Le génie génétique permet d'isoler un gène, de le multiplier et de le transférer dans un
autre organisme grâce aux enzymes de restriction, à la ligase et aux vecteurs (plasmides). Il produit
des protéines utiles (insuline) et des OGM, mais pose des questions éthiques et environnementales.""",
                    content="""
### 1. Les outils
- **Enzymes de restriction** : coupent l'ADN au niveau de séquences précises (sites de restriction),
  souvent palindromiques. Ex. : EcoRI coupe G^AATTC et laisse des **extrémités cohésives**.
- **ADN ligase** : soude deux fragments d'ADN.
- **Vecteurs** : plasmides bactériens (petits ADN circulaires), virus.
- **Transcriptase inverse** : fabrique un ADN complémentaire (ADNc) à partir d'un ARNm (gène sans introns).

### 2. Étapes d'un transfert de gène (ex. : insuline humaine par une bactérie)
1. Isoler le gène (ou l'ADNc) de l'insuline.
2. Couper le gène et le plasmide par la **même enzyme de restriction**.
3. Assembler gène + plasmide avec la **ligase** → plasmide recombiné.
4. Introduire le plasmide dans des bactéries (transformation).
5. **Sélectionner** les bactéries transformées (gène de résistance à un antibiotique porté par le
   plasmide) et les cultiver → production d'insuline.

### 3. Autres techniques
- **PCR** : amplification d'un fragment d'ADN par cycles de dénaturation (≈ 95 °C), hybridation des
  amorces et élongation par une ADN polymérase thermostable ; n cycles → 2ⁿ copies.
- **Électrophorèse** : séparation des fragments d'ADN selon leur taille.
- **Empreinte génétique** : identification des personnes (justice, tests de paternité).

### 4. Applications et limites
Médecine (insuline, hormone de croissance, vaccins, thérapie génique), agriculture (plantes
transgéniques résistantes aux insectes, ex. maïs Bt), diagnostic. Risques : dissémination de gènes,
résistances, questions éthiques.
""",
                    key_points=[
                        "Enzyme de restriction = ciseaux ; ligase = colle ; plasmide = véhicule.",
                        "Même enzyme pour le gène et le plasmide → extrémités cohésives compatibles.",
                        "PCR : multiplication d'un fragment d'ADN (2ⁿ copies).",
                        "Applications : insuline, OGM, empreinte génétique, diagnostic.",
                    ],
                    mistakes=[
                        "Oublier l'étape de sélection des bactéries transformées.",
                        "Croire qu'une bactérie peut toujours exprimer un gène eucaryote avec ses introns : on utilise souvent l'ADNc.",
                    ],
                    ar="""تمكن الهندسة الوراثية من نقل مورثة من كائن إلى آخر. نقطع المورثة والبلاسميد بنفس أنزيم الفصل،
ثم نلصقهما بأنزيم الليكاز، وندخل البلاسميد المعدل في بكتيريا تنتج بعد ذلك البروتين المرغوب مثل الأنسولين.
تستعمل أيضا تقنية PCR لتكثير ADN، والبصمة الوراثية للتعرف على الأشخاص.""",
                    darija="""Génie génétique howa nakhdo gène mn kayen o ndekhloh f kayen akhor. Kan9esso gène
o plasmide b nefs l'enzyme de restriction (m9es), kanlas9ohom b ligase (colle), o kandkhlo plasmide f
bactérie bach tsayb lina protéine b7al insuline. PCR katkather ADN bzaf dyal nosakh.""",
                ),
            ],
            qcm=[
                ("Le rôle de l'ADN ligase est de :", ["Couper l'ADN", "Souder des fragments d'ADN", "Copier l'ARN en ADN", "Séparer les brins"], [1], "La ligase rétablit les liaisons phosphodiester."),
                ("Pourquoi utilise-t-on la même enzyme de restriction pour le gène et le plasmide ?", [
                  "Pour obtenir des extrémités cohésives complémentaires", "Pour tuer les bactéries",
                  "Pour activer la transcription", "Ce n'est pas nécessaire"], [0], "Les extrémités s'apparient avant d'être soudées."),
                ("Après 10 cycles de PCR à partir d'une molécule d'ADN, on obtient environ :", ["20 copies", "100 copies", "1024 copies", "10 copies"], [2], "2¹⁰ = 1024."),
                ("Un plasmide est :", ["Un ADN circulaire bactérien", "Une enzyme", "Un virus", "Un ribosome"], [0], "Il sert de vecteur pour transférer un gène."),
                ("Quelles sont des applications du génie génétique ?", ["Production d'insuline humaine par des bactéries",
                  "Plantes transgéniques résistantes aux insectes", "Empreinte génétique", "Datation des roches"], [0, 1, 2],
                 "La datation relève de la géologie, pas du génie génétique."),
            ],
            vf=[
                ("Une enzyme de restriction coupe l'ADN au hasard.", False, "Elle reconnaît une séquence précise (site de restriction)."),
                ("La transcriptase inverse fabrique de l'ADN à partir d'un ARNm.", True, "On obtient un ADNc, sans introns."),
                ("L'électrophorèse sépare les fragments d'ADN selon leur taille.", True, "Les petits fragments migrent plus loin."),
            ],
            exercises=[dict(
                slug="ex-c5-insuline", title="Production d'insuline par des bactéries", kind="bac", difficulty=2, duration=20,
                statement="""
Pour produire de l'insuline humaine, on dispose : de l'ARNm de l'insuline extrait de cellules du
pancréas, de la transcriptase inverse, de l'enzyme de restriction EcoRI (site G^AATTC), d'une ligase et
de plasmides portant un gène de résistance à l'ampicilline (antibiotique).

1. Expliquez pourquoi on part de l'ARNm et non du gène de l'insuline extrait directement de l'ADN humain.
2. Décrivez, dans l'ordre, les étapes permettant d'obtenir des bactéries productrices d'insuline.
3. Comment sélectionner les bactéries ayant reçu le plasmide ?
""",
                correction="""
1. Le gène humain contient des **introns** que la bactérie ne sait pas éliminer. La transcriptase inverse
   fabrique à partir de l'ARNm mature un **ADNc** sans introns, directement exprimable par la bactérie.
2. (a) ARNm → ADNc par la transcriptase inverse ; (b) coupure de l'ADNc (ou de ses extrémités) et du
   plasmide par **EcoRI** → extrémités cohésives ; (c) assemblage par la **ligase** → plasmide recombiné ;
   (d) introduction dans les bactéries (transformation) ; (e) sélection puis culture des bactéries qui
   produisent l'insuline, ensuite extraite et purifiée.
3. On cultive les bactéries sur un milieu contenant de l'**ampicilline** : seules celles qui possèdent le
   plasmide (gène de résistance) survivent.
""")],
            terms=[
                ("Enzyme de restriction", "أنزيم الفصل", "Enzyme bactérienne qui coupe l'ADN au niveau d'une séquence spécifique.", "Des ciseaux à ADN très précis."),
                ("Plasmide", "البلاسميد", "Petite molécule d'ADN circulaire des bactéries, utilisée comme vecteur.", "Le « camion » qui transporte le gène."),
                ("PCR", "تفاعل البوليميراز المتسلسل", "Technique d'amplification d'un fragment d'ADN par cycles de température.", "Une photocopieuse à ADN."),
                ("OGM", "كائن معدل وراثيا", "Organisme dont le génome a été modifié par génie génétique.", "Un être vivant qui a reçu un gène étranger."),
            ],
        ),
    ],
)
