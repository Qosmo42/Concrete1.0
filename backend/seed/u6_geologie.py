"""Unité 6 — Phénomènes géologiques accompagnant la formation des chaînes de montagnes et leur relation avec la tectonique des plaques (≈18 %)."""

UNIT = dict(
    slug="u6-geologie", domain="geologie", weight=18,
    title="Phénomènes géologiques accompagnant la formation des chaînes de montagnes et leur relation avec la tectonique des plaques",
    title_ar="الظواهر الجيولوجية المصاحبة لتكون السلاسل الجبلية وعلاقتها بتكتونية الصفائح",
    chapters=[
        dict(
            slug="c15-chaines-recentes",
            title="Les chaînes de montagnes récentes et leur relation avec la tectonique des plaques",
            title_ar="السلاسل الجبلية الحديثة وعلاقتها بتكتونية الصفائح",
            lessons=[
                dict(
                    slug="l25-subduction-obduction-collision",
                    title="Chaînes de subduction, d'obduction et de collision",
                    title_ar="سلاسل الطمر والحمل والاصطدام",
                    summary="""Les chaînes de montagnes récentes se forment aux frontières convergentes des plaques. On
distingue les chaînes de subduction (Andes), d'obduction (Oman) et de collision (Himalaya, Alpes), chacune
avec des indices géologiques caractéristiques.""",
                    content="""
### 1. Rappel : la tectonique des plaques
La lithosphère est découpée en plaques rigides qui se déplacent sur l'asthénosphère. Aux frontières
**convergentes**, les plaques se rapprochent : c'est là que naissent les chaînes de montagnes récentes.

### 2. Chaîne de subduction (ex. : les Andes)
La lithosphère océanique (plaque de Nazca), plus dense, plonge sous la lithosphère continentale
(plaque sud-américaine). Indices :
- **fosse océanique** profonde le long de la côte ;
- **séismes** dont les foyers sont de plus en plus profonds vers le continent (plan de **Wadati-Benioff**) ;
- **volcanisme** explosif (andésites, magma riche en eau) et plutonisme (granodiorites) ;
- **prisme d'accrétion** (sédiments raclés et plissés) ; anomalies thermiques (flux de chaleur faible au
  niveau de la fosse, fort au niveau de l'arc volcanique) ;
- métamorphisme **haute pression – basse température** de la plaque plongeante.

### 3. Chaîne d'obduction (ex. : Oman)
Un fragment de lithosphère océanique **chevauche** une marge continentale au lieu de plonger. On y trouve
des **ophiolites** : de haut en bas, sédiments marins profonds (radiolarites), **basaltes en coussins**
(pillow-lavas), complexe filonien, **gabbros**, **péridotites** (manteau).

### 4. Chaîne de collision (ex. : Himalaya, Alpes)
Après la disparition de l'océan par subduction, deux lithosphères continentales se rencontrent (Inde et
Asie). La croûte continentale, peu dense, ne plonge pas : elle s'**épaissit** (racine crustale). Indices :
- **plis**, **failles inverses**, **chevauchements** et **nappes de charriage** (raccourcissement) ;
- **ophiolites** témoins de l'ancien océan (suture) ;
- métamorphisme et granitisation.
Au Maroc, le **Rif** est une chaîne alpine liée à la convergence Afrique-Europe.
""",
                    key_points=[
                        "Subduction : plaque océanique dense plonge (fosse, séismes, volcanisme andésitique).",
                        "Obduction : lithosphère océanique charriée sur un continent (ophiolites, Oman).",
                        "Collision : deux continents s'affrontent, épaississement crustal (Himalaya).",
                        "Indices de raccourcissement : plis, failles inverses, chevauchements, nappes.",
                    ],
                    mistakes=[
                        "Confondre obduction (la lithosphère océanique monte sur le continent) et subduction (elle plonge).",
                        "Dire que la croûte continentale plonge facilement dans le manteau : elle est trop peu dense.",
                    ],
                    ar="""تتكون السلاسل الجبلية الحديثة عند الحدود المتقاربة للصفائح. في سلاسل الطمر (الأنديز) تنغرز
الصفيحة المحيطية الكثيفة تحت الصفيحة القارية مع خندق وزلازل وبركانية. في سلاسل الحمل (عمان) تركب قطعة من الغلاف
الصخري المحيطي فوق القارة (الأفيوليت). في سلاسل الاصطدام (الهيمالايا) تلتقي قارتان فتتضاعف سماكة القشرة مع طيات
وفوالق معكوسة وزحزحات.""",
                    darija="""Jbal jdad kaytkawno fin plaques kayt9arbo. Subduction (Andes): plaque océanique
t9ila katghtes ta7t l'continent → fosse, zlazel o volcans. Obduction (Oman): l3aks, 9at3a mn l'océan
katrkeb fo9 l'continent (ophiolites). Collision (Himalaya): jouj continents kaytsadmo, l'croûte katghled
o katban plis o failles inverses.""",
                ),
                dict(
                    slug="l26-deformations-tectoniques",
                    title="Les déformations tectoniques",
                    title_ar="التشوهات التكتونية",
                    summary="""Les roches soumises à des contraintes se déforment de façon souple (plis) ou cassante
(failles). Les plis, failles inverses, chevauchements et nappes de charriage témoignent d'un
raccourcissement (compression) ; les failles normales d'un étirement (distension).""",
                    content="""
### 1. Déformations souples : les plis
- **Anticlinal** : pli convexe vers le haut, les couches les plus anciennes au cœur.
- **Synclinal** : pli concave vers le haut, les couches les plus récentes au cœur.
- Selon le plan axial : pli droit, déjeté, **déversé**, **couché**.
- Les plis traduisent une **compression** (raccourcissement).

### 2. Déformations cassantes : les failles
| Faille | Mouvement | Contrainte |
|---|---|---|
| **Normale** | le compartiment supérieur descend | distension (étirement) |
| **Inverse** | le compartiment supérieur monte | compression (raccourcissement) |
| **Décrochement** | déplacement horizontal | cisaillement |

### 3. Chevauchements et nappes de charriage
- **Chevauchement** : un ensemble de terrains glisse sur un autre le long d'une faille inverse peu inclinée.
- **Nappe de charriage** : ensemble de terrains déplacé sur de grandes distances (plusieurs km à dizaines de
  km) au-dessus d'un autochtone ; l'érosion peut créer une **klippe** (lambeau isolé) ou une **fenêtre**.
- Indice : des terrains **anciens reposant sur des terrains plus récents** (contact anormal).

### 4. Calcul d'un raccourcissement
Raccourcissement = longueur initiale (couche dépliée) − longueur actuelle ; taux = (raccourcissement /
longueur initiale) × 100.
""",
                    key_points=[
                        "Anticlinal : couches anciennes au cœur ; synclinal : couches récentes au cœur.",
                        "Faille normale = distension ; faille inverse = compression.",
                        "Nappe de charriage : terrains anciens sur terrains récents (contact anormal).",
                        "Plis, failles inverses, chevauchements → raccourcissement.",
                    ],
                    mistakes=[
                        "Définir anticlinal et synclinal par leur forme seule sans tenir compte de l'âge des couches.",
                        "Associer faille normale à la compression.",
                    ],
                    ar="""تتشوه الصخور تحت تأثير الإجهادات بشكل مرن (الطيات) أو بشكل انكساري (الفوالق). الطيات والفوالق المعكوسة
والزحزحات وغطاءات الزحف تدل على تقلص ناتج عن ضغط، بينما تدل الفوالق العادية على تمدد. في الطية المحدبة تكون
الطبقات الأقدم في القلب، وفي الطية المقعرة تكون الأحدث في القلب.""",
                    darija="""L'7jar mnin katdghet, imma kattwa (plis) imma kat9a7 (failles). Anticlinal: l9dim f
lwast; synclinal: jdid f lwast. Faille inverse = compression (tadghet), faille normale = distension (tjbed).
Nappe de charriage: 7jar 9dam tl3o fo9 7jar jdad, b mssafa kbira.""",
                ),
            ],
            qcm=[
                ("Le plan de Wadati-Benioff est un indice de :", ["Collision", "Subduction", "Dorsale", "Obduction"], [1], "Foyers sismiques de plus en plus profonds le long de la plaque plongeante."),
                ("Une ophiolite contient, du haut vers le bas :", ["Péridotites, gabbros, basaltes", "Sédiments, basaltes en coussins, gabbros, péridotites",
                  "Granite, gneiss, micaschiste", "Calcaire, argile, sable"], [1], "C'est la succession de la lithosphère océanique."),
                ("Une faille inverse traduit :", ["Une distension", "Une compression", "Un cisaillement", "Une érosion"], [1], "Le compartiment supérieur remonte."),
                ("Dans un anticlinal :", ["Les couches les plus anciennes sont au cœur", "Les couches les plus récentes sont au cœur",
                  "Il n'y a pas de couches", "Les couches sont toujours horizontales"], [0], "Définition stratigraphique."),
                ("Quels indices caractérisent une chaîne de collision ?", ["Nappes de charriage", "Épaississement crustal", "Ophiolites de suture", "Dorsale active"], [0, 1, 2],
                 "Une dorsale est une frontière divergente."),
            ],
            vf=[
                ("Dans l'obduction, la lithosphère océanique plonge sous le continent.", False, "Elle chevauche le continent."),
                ("Un terrain ancien reposant sur un terrain récent peut indiquer une nappe de charriage.", True, "Contact anormal."),
                ("Le volcanisme des zones de subduction est surtout andésitique.", True, "Magma riche en eau, éruptions explosives."),
            ],
            exercises=[dict(
                slug="ex-c15-andes", title="Les Andes : une chaîne de subduction", kind="bac", difficulty=2, duration=25,
                statement="""
Le long de la côte du Pérou et du Chili :
- **Document 1** : une fosse océanique profonde de plus de 7000 m longe la côte.
- **Document 2** : les foyers des séismes sont superficiels près de la fosse et de plus en plus profonds
  (jusqu'à 600 km) vers l'est, sous le continent.
- **Document 3** : la cordillère porte de nombreux volcans explosifs émettant des andésites.
- **Document 4** : le flux géothermique est faible au niveau de la fosse et élevé sous l'arc volcanique.

1. Exploitez les documents 1 et 2 pour montrer qu'une plaque plonge sous une autre. Nommez ces plaques.
2. Reliez le document 3 à ce phénomène.
3. Expliquez l'anomalie thermique du document 4.
4. Faites un schéma légendé d'une coupe de la zone.
""",
                correction="""
1. La fosse marque la zone où la plaque océanique (Nazca) commence à plonger ; la répartition des foyers
   sismiques dessine un plan incliné vers l'est (plan de **Wadati-Benioff**), qui suit la plaque plongeante
   sous la plaque sud-américaine : c'est une **subduction**.
2. En profondeur, la plaque plongeante se déshydrate ; l'eau libérée abaisse le point de fusion de la
   péridotite du manteau sus-jacent, qui fond partiellement : le magma riche en eau remonte et donne un
   volcanisme **andésitique explosif**.
3. La plaque plongeante est froide : le flux est faible au niveau de la fosse. Sous l'arc, la remontée de
   magma apporte de la chaleur : le flux est élevé.
4. Schéma attendu : océan, fosse, plaque océanique plongeante avec foyers sismiques, prisme d'accrétion,
   croûte continentale épaissie, arc volcanique, zone de fusion partielle du manteau, sens des mouvements.
""")],
            terms=[
                ("Subduction", "الطمر", "Plongement d'une lithosphère océanique sous une autre lithosphère au niveau d'une fosse.", "Une plaque passe sous l'autre."),
                ("Obduction", "الحمل", "Charriage d'un fragment de lithosphère océanique sur une marge continentale.", "L'océan monte sur le continent."),
                ("Ophiolite", "الأفيوليت", "Ensemble de roches de lithosphère océanique (péridotites, gabbros, basaltes) retrouvé sur un continent.", "Un morceau de fond océanique sur terre."),
                ("Nappe de charriage", "غطاء الزحف", "Ensemble de terrains déplacé sur une grande distance au-dessus d'autres terrains.", "Une couche de roches qui a « glissé » très loin."),
                ("Faille inverse", "الفالق المعكوس", "Cassure dont le compartiment supérieur remonte, sous l'effet d'une compression.", "Cassure due au serrage."),
            ],
        ),
        dict(
            slug="c16-metamorphisme",
            title="Le métamorphisme et sa relation avec la tectonique des plaques",
            title_ar="التحول وعلاقته بتكتونية الصفائح",
            lessons=[dict(
                slug="l27-metamorphisme",
                title="Le métamorphisme : facteurs, minéraux indicateurs et types",
                title_ar="التحول: العوامل، المعادن المؤشرة والأنواع",
                summary="""Le métamorphisme transforme des roches à l'état solide sous l'effet de la pression et de la
température. Les minéraux indicateurs et les faciès permettent de retrouver les conditions P-T et donc le
contexte : métamorphisme de contact, régional (collision) ou de subduction (HP-BT).""",
                content="""
### 1. Définition
Transformation **à l'état solide** (sans fusion) de la minéralogie et de la structure d'une roche,
sous l'effet de variations de **température**, de **pression** et parfois de fluides.

### 2. Changements de structure
**Schistosité** (feuillets) puis **foliation** (alternance de lits clairs et sombres) dues à la pression
orientée. Exemple d'une série de métamorphisme croissant à partir d'une argile :
argile → **schiste** → **micaschiste** → **gneiss** → (migmatite si début de fusion).

### 3. Minéraux indicateurs
Le silicate d'alumine Al₂SiO₅ existe sous trois formes selon P et T :
- **andalousite** : basse pression ;
- **disthène** (cyanite) : haute pression ;
- **sillimanite** : haute température.
D'autres minéraux (grenat, staurotide, glaucophane, jadéite) précisent le domaine P-T.

### 4. Types de métamorphisme
| Type | Contexte | Conditions |
|---|---|---|
| **De contact** | autour d'une intrusion de granite | T élevée, P faible → **auréole** (cornéennes, schistes tachetés) |
| **Régional (dynamothermique)** | chaînes de collision | P et T élevées sur de grandes surfaces |
| **De subduction** | plaque plongeante | **HP-BT** : schistes verts → **schistes bleus** (glaucophane) → **éclogites** (grenat + jadéite) |

### 5. Intérêt
Le métamorphisme de subduction densifie la plaque plongeante (éclogites), ce qui **favorise son
plongement**. Les roches métamorphiques sont des archives des conditions P-T subies, donc du contexte
tectonique.
""",
                key_points=[
                    "Métamorphisme = transformation à l'état solide (P, T).",
                    "Andalousite (BP), disthène (HP), sillimanite (HT).",
                    "Subduction : HP-BT, schistes bleus puis éclogites.",
                    "Contact : auréole autour d'un granite (HT-BP).",
                ],
                mistakes=[
                    "Dire que le métamorphisme implique une fusion : la fusion partielle relève de l'anatexie.",
                    "Associer le métamorphisme de subduction à une haute température : c'est HP-BT.",
                ],
                ar="""التحول هو تغير البنية والتركيب المعدني لصخرة في الحالة الصلبة تحت تأثير الضغط والحرارة. تسمح المعادن
المؤشرة (الأندالوسيت للضغط المنخفض، الديستين للضغط المرتفع، السيليمانيت للحرارة المرتفعة) بتحديد ظروف التحول.
نميز التحول بالتماس حول الغرانيت، والتحول الإقليمي في مناطق الاصطدام، والتحول في مناطق الطمر (ضغط مرتفع وحرارة
منخفضة).""",
                darija="""Métamorphisme: l'7jra katbddel minéraux dyalha o chkl dyalha w hiya ba9a solide, b
sbab pression o température. Andalousite = pression d3ifa, disthène = pression kbira, sillimanite = s5ana
kbira. F subduction: pression kbira o s5ana 9lila (schistes bleus, éclogites). 7da granite: métamorphisme
de contact.""",
            )],
            qcm=[
                ("Le métamorphisme se déroule :", ["À l'état solide", "Après fusion totale", "Uniquement en surface", "Sans changement de pression"], [0], "Il n'y a pas de fusion."),
                ("Le disthène indique :", ["Une basse pression", "Une haute pression", "Une haute température seulement", "Une roche sédimentaire"], [1], "Polymorphe de haute pression de Al₂SiO₅."),
                ("Le métamorphisme des zones de subduction est de type :", ["HT-BP", "HP-BT", "Contact", "BP-BT"], [1], "La plaque plongeante reste froide alors que la pression augmente."),
                ("Une éclogite contient :", ["Grenat et jadéite", "Quartz et feldspath seulement", "Calcite", "Glaucophane seulement"], [0], "Faciès de très haute pression."),
                ("Dans l'ordre d'un métamorphisme croissant à partir d'une argile :", ["Gneiss, micaschiste, schiste", "Schiste, micaschiste, gneiss",
                  "Micaschiste, schiste, gneiss", "Granite, gneiss, schiste"], [1], "La foliation se développe progressivement."),
            ],
            vf=[
                ("L'auréole de métamorphisme se forme autour d'une intrusion de granite.", True, "Métamorphisme de contact."),
                ("La sillimanite est un minéral de basse température.", False, "Elle indique une haute température."),
                ("Les éclogites favorisent le plongement de la plaque.", True, "Elles sont plus denses que le manteau environnant."),
            ],
            exercises=[dict(
                slug="ex-c16-pt", title="Lecture d'un diagramme pression-température", kind="bac", difficulty=3, duration=25,
                statement="""
On étudie trois roches métamorphiques issues de la même roche de départ :
- roche R1 : contient de l'andalousite ;
- roche R2 : contient du disthène et du grenat ;
- roche R3 : contient de la glaucophane, puis, plus profondément, du grenat et de la jadéite.

Le diagramme P-T montre : andalousite à P < 0,4 GPa ; disthène à P élevée ; sillimanite à T élevée ;
le domaine des schistes bleus (glaucophane) et des éclogites (grenat + jadéite) correspond à
P élevée et T relativement basse.

1. Classez les roches selon la pression subie.
2. Dans quel contexte géodynamique s'est formée R3 ? Justifiez.
3. Expliquez l'importance de ce type de métamorphisme pour le fonctionnement de la subduction.
""",
                correction="""
1. R1 (andalousite) : pression **la plus faible** ; R2 (disthène) : pression **élevée** ; R3 (schistes
   bleus puis éclogites) : pression **très élevée**.
2. R3 indique un gradient **haute pression – basse température** : la roche a été enfouie rapidement en
   restant froide, ce qui caractérise une **zone de subduction** (lithosphère océanique plongeante).
3. La transformation en éclogite rend la lithosphère plongeante **plus dense** que l'asthénosphère : elle
   tire la plaque vers le bas (traction) et **entretient la subduction**. L'eau libérée par ces réactions
   provoque aussi la fusion partielle du manteau (volcanisme).
""")],
            terms=[
                ("Métamorphisme", "التحول", "Transformation à l'état solide des minéraux et de la structure d'une roche sous l'effet de P et T.", "La roche « cuit » et se compresse sans fondre."),
                ("Minéral indicateur", "معدن مؤشر", "Minéral dont la présence renseigne sur les conditions de pression et de température.", "Un thermomètre-baromètre naturel."),
                ("Foliation", "التورق", "Alternance de lits minéraux clairs et sombres dans une roche métamorphique (gneiss).", "La roche est rayée en feuillets."),
                ("Éclogite", "الإكلوجيت", "Roche métamorphique de très haute pression à grenat et jadéite.", "Roche très dense des zones de subduction."),
            ],
        ),
        dict(
            slug="c17-granitisation",
            title="La granitisation et sa relation avec le métamorphisme",
            title_ar="التكرنت وعلاقته بالتحول",
            lessons=[dict(
                slug="l28-granitisation",
                title="Granite d'anatexie et granite intrusif",
                title_ar="غرانيت الانصهار والغرانيت المتداخل",
                summary="""Quand la température augmente encore dans une croûte épaissie, les roches métamorphiques
fondent partiellement (anatexie) : on obtient des migmatites puis un granite d'anatexie. Le magma
granitique peut aussi monter et cristalliser plus haut sous forme de granite intrusif entouré d'une
auréole de métamorphisme de contact.""",
                content="""
### 1. Le granite
Roche magmatique **plutonique** à **texture grenue** (cristaux tous visibles), formée de **quartz**,
**feldspaths** (orthose, plagioclase) et **micas** (biotite, muscovite). Elle cristallise lentement en
profondeur.

### 2. L'anatexie
- Dans une croûte continentale épaissie (collision), la température s'élève : les gneiss commencent à
  **fondre partiellement** (vers 650-700 °C en présence d'eau).
- Les minéraux clairs (quartz, feldspaths) fondent en premier : on obtient des **migmatites**, roches
  mixtes associant des parties fondues (claires) et des parties restées solides (sombres).
- Si la fusion se poursuit, le magma se rassemble et cristallise sur place : **granite d'anatexie**
  (autochtone), aux limites progressives avec les migmatites.

### 3. Le granite intrusif
Le magma, moins dense, **monte** dans la croûte et cristallise plus haut dans des roches plus froides :
**granite intrusif** (allochtone), à **contacts nets** et entouré d'une **auréole de métamorphisme de
contact** (cornéennes, schistes tachetés à andalousite).

### 4. Comparaison
| | Granite d'anatexie | Granite intrusif |
|---|---|---|
| Lieu de formation | sur place (là où la fusion a eu lieu) | plus haut que le lieu de fusion |
| Contact | progressif (migmatites) | net, recoupant |
| Auréole de contact | non | oui |

### 5. Bilan : du métamorphisme à la granitisation
Augmentation de T et P → schiste → micaschiste → gneiss → **migmatite** → **granite d'anatexie**.
Au Maroc, de nombreux massifs granitiques de la chaîne **hercynienne** (ex. : Jebilet, Haut Atlas
occidental) illustrent ces phénomènes.
""",
                key_points=[
                    "Granite : quartz + feldspaths + micas, texture grenue.",
                    "Anatexie = fusion partielle de la croûte → migmatites → granite d'anatexie.",
                    "Granite intrusif : contacts nets + auréole de métamorphisme de contact.",
                    "Continuité : métamorphisme croissant puis granitisation.",
                ],
                mistakes=[
                    "Dire que le granite intrusif est entouré de migmatites : il est entouré d'une auréole de contact.",
                    "Confondre anatexie (fusion partielle) et métamorphisme (état solide).",
                ],
                ar="""عندما ترتفع الحرارة في قشرة قارية سميكة، تنصهر الصخور المتحولة جزئيا (الانصهار الجزئي أو الأناتيكسي)
فتتكون الميغماتيت ثم غرانيت الانصهار في نفس المكان. ويمكن للصهارة الغرانيتية أن تصعد وتتبلور في مستوى أعلى مكونة
غرانيتا متداخلا تحيط به هالة تحول بالتماس.""",
                darija="""Ila s5ana zadt bzaf f croûte ghlida, l'gneiss kaybda ydob chwiya (anatexie) → migmatites
→ granite d'anatexie f nefs l'blassa. Ila magma tl3 l'fo9 o bred tma, kaykoun granite intrusif, o
dayra bih auréole de métamorphisme de contact. Granite = quartz + feldspath + mica.""",
            )],
            qcm=[
                ("Les minéraux principaux du granite sont :", ["Quartz, feldspaths, micas", "Olivine, pyroxène", "Calcite, dolomite", "Grenat, jadéite"], [0], "Roche plutonique acide."),
                ("Une migmatite est :", ["Une roche sédimentaire", "Une roche partiellement fondue", "Un basalte", "Un minéral"], [1], "Témoin d'une anatexie."),
                ("Un granite intrusif se reconnaît à :", ["Des contacts nets avec l'encaissant", "Une auréole de métamorphisme de contact",
                  "Des limites progressives avec des migmatites", "Une texture microlitique"], [0, 1], "Il a cristallisé loin de son lieu de fusion."),
                ("L'anatexie se produit dans :", ["Une croûte continentale épaissie et chaude", "Une dorsale océanique", "Un bassin sédimentaire froid", "Le noyau terrestre"], [0], "Souvent dans les chaînes de collision."),
            ],
            vf=[
                ("La texture grenue indique un refroidissement lent en profondeur.", True, "Les cristaux ont le temps de grandir."),
                ("Le granite d'anatexie est entouré d'une auréole de métamorphisme de contact.", False, "C'est le cas du granite intrusif."),
                ("Dans une migmatite, les minéraux clairs fondent en premier.", True, "Quartz et feldspaths fondent à plus basse température."),
            ],
            exercises=[dict(
                slug="ex-c17-granite", title="Origine d'un massif granitique", kind="bac", difficulty=2, duration=20,
                statement="""
Une coupe géologique montre, d'est en ouest :
- des schistes, puis des micaschistes, puis des gneiss ;
- une zone de roches litées associant des lits clairs à quartz et feldspath et des lits sombres à biotite ;
- un granite dont la limite avec la zone précédente est progressive.

Plus loin, un second granite recoupe des schistes avec un contact net ; autour de lui, sur 1 km, les
schistes sont durcis et tachetés et contiennent de l'andalousite.

1. Nommez la roche de la zone litée et expliquez sa formation.
2. Quel type de granite est le premier ? Justifiez.
3. Quel type de granite est le second ? Expliquez l'origine des schistes tachetés à andalousite.
""",
                correction="""
1. C'est une **migmatite** : la température élevée a provoqué la **fusion partielle** (anatexie) des gneiss ;
   les minéraux clairs (quartz, feldspath) ont fondu et recristallisé en lits clairs, les minéraux sombres
   (biotite) sont restés solides.
2. Le premier est un **granite d'anatexie** : il prolonge la série schiste → micaschiste → gneiss →
   migmatite, avec un contact progressif ; il s'est formé sur place par fusion de la croûte.
3. Le second est un **granite intrusif** : contact net, recoupant l'encaissant. Le magma chaud a
   réchauffé les schistes encaissants à faible profondeur (T élevée, P faible), d'où un **métamorphisme de
   contact** formant une **auréole** de schistes tachetés à andalousite (minéral de basse pression).
""")],
            terms=[
                ("Granite", "الغرانيت", "Roche magmatique plutonique grenue formée de quartz, feldspaths et micas.", "La roche « grenue » des massifs."),
                ("Anatexie", "الانصهار الجزئي", "Fusion partielle des roches de la croûte continentale sous l'effet d'une forte température.", "La croûte commence à fondre."),
                ("Migmatite", "الميغماتيت", "Roche mixte formée de parties fondues et de parties restées solides.", "Une roche « à moitié fondue »."),
                ("Auréole de métamorphisme", "هالة التحول", "Zone de roches transformées par la chaleur autour d'une intrusion magmatique.", "La zone « cuite » autour du granite."),
            ],
        ),
    ],
)
