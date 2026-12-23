"""Unité 5 — Immunologie (≈17 %)."""

UNIT = dict(
    slug="u5-immunologie", domain="biologie", weight=17,
    title="Immunologie",
    title_ar="علم المناعة",
    chapters=[
        dict(
            slug="c12-soi-non-soi",
            title="Le soi et le non-soi",
            title_ar="الذات واللاذات",
            lessons=[dict(
                slug="l19-soi-non-soi",
                title="Les marqueurs du soi : CMH et groupes sanguins",
                title_ar="مؤشرات الذات: CMH والفصائل الدموية",
                summary="""Le soi est l'ensemble des molécules propres à un individu, reconnues comme siennes par son
système immunitaire : surtout les molécules du CMH (HLA chez l'Homme) et les marqueurs des groupes
sanguins. Tout ce qui est étranger et déclenche une réponse immunitaire est le non-soi (antigène).""",
                content="""
### 1. Le soi
- Les molécules du **CMH** (complexe majeur d'histocompatibilité), appelé **HLA** chez l'Homme, sont des
  glycoprotéines membranaires codées par plusieurs gènes très polymorphes (chromosome 6) : deux personnes
  non apparentées ont presque toujours des HLA différents.
  - **CMH I** : sur presque toutes les cellules nucléées.
  - **CMH II** : surtout sur les cellules présentatrices d'antigène (macrophages, lymphocytes B,
    cellules dendritiques).
- Les marqueurs des **groupes sanguins** (système ABO, Rhésus) sur les hématies.

### 2. Le système ABO
| Groupe | Antigène sur les hématies | Anticorps dans le plasma |
|---|---|---|
| A | A | anti-B |
| B | B | anti-A |
| AB | A et B | aucun |
| O | aucun | anti-A et anti-B |

Les allèles A et B sont codominants et dominants sur O. Une transfusion incompatible provoque une
**agglutination** des hématies du donneur par les anticorps du receveur.

### 3. Le non-soi
Un **antigène** est toute molécule reconnue comme étrangère, capable de déclencher une réponse
immunitaire : microbes (bactéries, virus), cellules greffées, cellules du soi modifiées (infectées,
cancéreuses). La partie précise reconnue est le **déterminant antigénique** (épitope).

### 4. Les acteurs du système immunitaire
- Organes lymphoïdes **centraux** (moelle osseuse rouge, thymus) : production et maturation des lymphocytes.
- Organes lymphoïdes **périphériques** (ganglions, rate, amygdales) : lieu des réponses immunitaires.
- Cellules : granulocytes et macrophages (phagocytes), lymphocytes B et T (LT4, LT8).
""",
                key_points=[
                    "Soi = CMH (HLA) + marqueurs des groupes sanguins.",
                    "CMH I sur toutes les cellules nucléées ; CMH II sur les cellules présentatrices.",
                    "ABO : antigènes sur les hématies, anticorps naturels dans le plasma.",
                    "Antigène = non-soi capable de déclencher une réponse immunitaire.",
                ],
                mistakes=[
                    "Dire que les hématies portent le CMH : les hématies humaines, sans noyau, n'expriment pas le CMH I.",
                    "Croire qu'une personne du groupe O peut recevoir du sang A : ses anti-A agglutineraient les hématies.",
                ],
                ar="""الذات هي مجموع الجزيئات الخاصة بالفرد التي يتعرف عليها جهازه المناعي، وأهمها جزيئات CMH (HLA عند
الإنسان) ومؤشرات الفصائل الدموية. اللاذات أو المستضد هو كل جزيئة غريبة قادرة على إثارة استجابة مناعية، مثل
الميكروبات والخلايا المطعمة والخلايا المصابة أو السرطانية.""",
                darija="""Soi howa dakchi li dyalk: CMH (HLA) li 3la cellules dyalk o les groupes sanguins.
Non-soi (antigène) howa ay 7aja gharība li katkhalli système immunitaire ytharrek: microbes, greffe,
cellule cancéreuse. Groupe O ma y9derch yakhod sang A 7it 3ando anti-A.""",
            )],
            qcm=[
                ("Le CMH de classe I est présent :", ["Sur presque toutes les cellules nucléées", "Uniquement sur les macrophages",
                  "Sur les hématies humaines", "Dans le plasma"], [0], "Les hématies humaines n'ont pas de noyau et n'expriment pas le CMH I."),
                ("Une personne du groupe B possède :", ["L'antigène B et des anti-A", "L'antigène A et des anti-B", "Aucun antigène", "Des anti-A et anti-B"], [0], "Voir le tableau ABO."),
                ("Un antigène est :", ["Une molécule étrangère reconnue par le système immunitaire", "Toujours une bactérie",
                  "Une molécule du soi normale", "Un anticorps"], [0], "Il peut être une molécule, une cellule, un virus…"),
                ("Quels sont des organes lymphoïdes centraux ?", ["Moelle osseuse", "Thymus", "Ganglion lymphatique", "Rate"], [0, 1], "Ganglions et rate sont périphériques."),
            ],
            vf=[
                ("Les gènes HLA sont très polymorphes.", True, "D'où la difficulté de trouver un donneur compatible."),
                ("Le groupe AB possède des anticorps anti-A et anti-B.", False, "Il n'en possède aucun."),
                ("Une cellule cancéreuse peut être reconnue comme non-soi.", True, "C'est un soi modifié."),
            ],
            exercises=[],
            terms=[
                ("CMH", "المركب الرئيسي للتلاؤم النسيجي", "Ensemble de glycoprotéines membranaires propres à chaque individu (HLA chez l'Homme), marqueurs du soi.", "La carte d'identité des cellules."),
                ("Antigène", "المستضد", "Molécule ou élément étranger capable de déclencher une réponse immunitaire spécifique.", "L'intrus reconnu par l'immunité."),
                ("Agglutination", "الارتصاص", "Regroupement d'hématies (ou de bactéries) reliées entre elles par des anticorps.", "Les cellules se collent en paquets."),
            ],
        ),
        dict(
            slug="c13-moyens-defense",
            title="Les moyens de défense de l'organisme",
            title_ar="وسائل دفاع الجسم",
            lessons=[
                dict(
                    slug="l20-reponse-non-specifique",
                    title="La réponse immunitaire non spécifique",
                    title_ar="الاستجابة المناعية غير النوعية",
                    summary="""La première ligne de défense est innée et rapide : barrières naturelles, réaction
inflammatoire et phagocytose. Elle agit de la même façon quel que soit l'antigène.""",
                    content="""
### 1. Les barrières naturelles
Peau (kératine, sébum, flore), muqueuses (mucus, cils), sécrétions (larmes et salive contenant du
**lysozyme**, acidité gastrique).

### 2. La réaction inflammatoire
Après une effraction (blessure), signes : **rougeur, chaleur, gonflement (œdème), douleur**.
- Les cellules lésées et les mastocytes libèrent des médiateurs chimiques (histamine…).
- **Vasodilatation** et augmentation de la perméabilité des capillaires.
- **Diapédèse** : les leucocytes traversent la paroi des capillaires et gagnent le foyer infectieux.

### 3. La phagocytose
Réalisée par les granulocytes (polynucléaires) et les macrophages :
1. **Adhésion** du phagocyte au microbe ;
2. **Ingestion** (émission de pseudopodes, formation d'une vésicule de phagocytose) ;
3. **Digestion** par les enzymes des lysosomes ;
4. **Rejet** des déchets (exocytose).
Le macrophage peut ensuite **présenter** des fragments de l'antigène associés à son CMH II : il fait le
lien avec la réponse spécifique.

### 4. Le complément
Ensemble de protéines plasmatiques qui, activées, facilitent la phagocytose et peuvent percer la
membrane des bactéries.
""",
                    key_points=[
                        "Réponse innée, rapide, non spécifique.",
                        "Inflammation : rougeur, chaleur, gonflement, douleur ; diapédèse.",
                        "Phagocytose : adhésion, ingestion, digestion, rejet.",
                        "Le macrophage est aussi une cellule présentatrice d'antigène.",
                    ],
                    mistakes=[
                        "Classer la phagocytose uniquement dans l'immunité spécifique : elle est d'abord non spécifique.",
                        "Oublier l'étape d'adhésion dans la phagocytose.",
                    ],
                    ar="""الاستجابة غير النوعية فطرية وسريعة وتعمل بنفس الطريقة ضد كل المستضدات. تشمل الحواجز الطبيعية
(الجلد والمخاطيات)، والتفاعل الالتهابي (احمرار، حرارة، انتفاخ، ألم) مع انسلال الكريات البيضاء، والبلعمة التي
تمر بأربع مراحل: الالتصاق، الابتلاع، الهضم ثم الطرح.""",
                    darija="""L'défense l'oula katkhdem dghya o m3a ga3 l'microbes: jild o mucus, inflammation (7mar,
s5ana, ntfakh, l7rīq), o phagocytose: macrophage kaytle99 b microbe, kayblo3o, kayhdmo o kaylo7 dakchi li
b9a. Macrophage 3ad kayweri l'antigène l lymphocytes.""",
                ),
                dict(
                    slug="l21-reponse-humorale",
                    title="La réponse immunitaire spécifique à médiation humorale",
                    title_ar="الاستجابة المناعية النوعية ذات وساطة خلطية",
                    summary="""Les lymphocytes B reconnaissent l'antigène, se multiplient et se différencient en
plasmocytes qui sécrètent des anticorps spécifiques. Les anticorps neutralisent l'antigène en formant des
complexes immuns, ensuite éliminés par phagocytose.""",
                    content="""
### 1. Mise en évidence
Le transfert de **sérum** d'un animal immunisé protège un animal non immunisé contre le même antigène :
l'immunité est portée par des molécules du sérum, les **anticorps** (immunoglobulines).

### 2. Structure des anticorps
Molécule en forme de **Y** : 2 chaînes lourdes + 2 chaînes légères reliées par des ponts disulfure.
- **Régions variables** (extrémités des bras) : forment 2 **sites de fixation** de l'antigène, spécifiques.
- **Région constante** : se fixe sur les récepteurs des phagocytes.

### 3. Les étapes
1. **Sélection clonale** : seuls les LB dont les récepteurs membranaires (anticorps membranaires)
   reconnaissent l'antigène sont sélectionnés.
2. **Activation et amplification clonale** : multiplication, stimulée par les **interleukines** des LT4.
3. **Différenciation** en **plasmocytes** (riches en réticulum endoplasmique granuleux, sécrètent des
   anticorps circulants) et en **LB mémoire**.
4. **Phase effectrice** : formation de **complexes immuns** antigène-anticorps qui neutralisent
   l'antigène, puis élimination par **phagocytose** (facilitée par le complément).

### 4. Efficacité
La réponse humorale est efficace contre les antigènes **extracellulaires** (bactéries, toxines, virus
circulants). Elle ne peut pas atteindre les virus cachés dans les cellules.
""",
                    key_points=[
                        "LB → plasmocytes sécréteurs d'anticorps + LB mémoire.",
                        "Anticorps : Y, 2 chaînes lourdes + 2 légères, 2 sites de fixation spécifiques.",
                        "Complexe immun → neutralisation puis phagocytose.",
                        "Efficace contre les antigènes extracellulaires.",
                    ],
                    mistakes=[
                        "Dire que les anticorps détruisent eux-mêmes les microbes : ils les neutralisent, la destruction se fait par phagocytose ou complément.",
                        "Oublier le rôle des LT4 (interleukines) dans l'activation des LB.",
                    ],
                    ar="""تتعرف اللمفاويات B على المستضد بواسطة مستقبلاتها الغشائية، فتتكاثر بتحفيز من الأنترلوكينات التي
تفرزها اللمفاويات T4، ثم تتمايز إلى خلايا بلازمية تفرز مضادات أجسام نوعية وإلى لمفاويات B ذاكرة. ترتبط مضادات
الأجسام بالمستضد مكونة مركبات مناعية تبطل مفعوله، ثم يتم التخلص منها بالبلعمة.""",
                    darija="""LB kay3rf l'antigène, kaytkather (b interleukines dyal LT4), o kaywli plasmocyte li
kaysayb anticorps. Anticorps b7al Y, kayched f l'antigène o kaydir complexe immun, o macrophage kayklo.
Hadchi mzyan didd bactéries o toxines li f dem, walakin machi virus li dakhl cellule.""",
                ),
                dict(
                    slug="l22-reponse-cellulaire",
                    title="La réponse à médiation cellulaire et la coopération cellulaire",
                    title_ar="الاستجابة ذات وساطة خلوية والتعاون الخلوي",
                    summary="""Les lymphocytes T8 activés deviennent des lymphocytes T cytotoxiques qui détruisent les
cellules infectées ou étrangères. Les lymphocytes T4, activés par une cellule présentatrice d'antigène,
coordonnent toute la réponse spécifique grâce aux interleukines.""",
                    content="""
### 1. Mise en évidence
Le transfert de **lymphocytes T** (et non de sérum) d'un animal immunisé protège contre certains
antigènes intracellulaires (bacille de Koch, virus) et explique le rejet des greffes.

### 2. Rôle des LT4 (lymphocytes T auxiliaires)
- Une **cellule présentatrice d'antigène** (macrophage, cellule dendritique) présente un peptide
  antigénique associé au **CMH II**. Le LT4 le reconnaît par son récepteur (TCR) : **double reconnaissance**.
- Le LT4 activé se multiplie et se différencie en **LTh** qui sécrètent des **interleukines** (IL-2…).
- Les interleukines stimulent la multiplication des LB, des LT8 et des LT4 eux-mêmes.

### 3. Rôle des LT8
- Le LT8 reconnaît un peptide étranger associé au **CMH I** à la surface d'une cellule infectée.
- Activé (avec l'aide de l'IL-2), il se multiplie et devient **LTc** (cytotoxique) + LT8 mémoire.
- Le LTc se fixe sur la cellule cible et libère de la **perforine** qui forme des pores dans sa membrane :
  la cellule cible est **lysée**.

### 4. La mémoire immunitaire
La **réponse secondaire** (deuxième contact) est plus **rapide**, plus **intense** et plus **durable**
grâce aux lymphocytes mémoire : c'est la base de la vaccination.

### 5. Schéma de synthèse
CPA (CMH II + antigène) → LT4 → interleukines → { LB → plasmocytes → anticorps } et
{ LT8 → LTc → lyse des cellules infectées }.
""",
                    key_points=[
                        "LT4 : chef d'orchestre, active LB et LT8 par les interleukines.",
                        "LT8 → LTc : détruit les cellules infectées par la perforine.",
                        "Double reconnaissance : peptide + CMH (CMH II pour LT4, CMH I pour LT8).",
                        "Réponse secondaire plus rapide et plus forte (cellules mémoire).",
                    ],
                    mistakes=[
                        "Inverser CMH I et CMH II pour LT8 et LT4.",
                        "Dire que les LTc sécrètent des anticorps.",
                    ],
                    ar="""تتعرف اللمفاويات T4 على المستضد المقدم مرتبطا بـ CMH II من طرف خلية عارضة، فتفرز الأنترلوكينات التي
تنشط اللمفاويات B و T8. تتعرف اللمفاويات T8 على الخلايا المصابة (مستضد + CMH I) فتتحول إلى لمفاويات T سامة
تفرز البرفورين وتحلل الخلية الهدف. تكون الاستجابة الثانوية أسرع وأقوى بفضل خلايا الذاكرة.""",
                    darija="""LT4 howa chef: macrophage kayweri lih l'antigène m3a CMH II, o howa kaysayb
interleukines li kaytchar7o LB o LT8. LT8 kaywli LTc o kayqtel cellules li fihom virus b perforine (kaydir
lihom t9ob). F tani merra, réponse katkoun dghya o 9wiya 7it kaynin cellules mémoire.""",
                ),
            ],
            qcm=[
                ("Les anticorps sont sécrétés par :", ["Les LT8", "Les plasmocytes", "Les macrophages", "Les LT4"], [1], "Les plasmocytes sont issus des LB."),
                ("La phagocytose comprend dans l'ordre :", ["Ingestion, adhésion, digestion, rejet", "Adhésion, ingestion, digestion, rejet",
                  "Digestion, adhésion, ingestion, rejet", "Adhésion, digestion, ingestion, rejet"], [1], "Ordre classique."),
                ("Le LTc détruit la cellule infectée grâce à :", ["Des anticorps", "La perforine", "L'histamine", "Le lysozyme"], [1], "La perforine forme des pores dans la membrane."),
                ("Les LT4 reconnaissent l'antigène présenté avec :", ["Le CMH I", "Le CMH II", "Le groupe sanguin", "Un anticorps circulant"], [1], "Présenté par une cellule présentatrice d'antigène."),
                ("La réponse secondaire est :", ["Plus lente", "Plus rapide", "Plus intense", "Due aux cellules mémoire"], [1, 2, 3], "Base de la vaccination."),
            ],
            vf=[
                ("La réponse humorale est efficace contre les virus cachés dans les cellules.", False, "Ce sont les LTc qui éliminent les cellules infectées."),
                ("Une molécule d'anticorps possède deux sites de fixation de l'antigène.", True, "Un à l'extrémité de chaque bras du Y."),
                ("Les interleukines sont sécrétées par les LT4 activés.", True, "Elles stimulent LB, LT8 et LT4."),
            ],
            exercises=[dict(
                slug="ex-c13-transferts", title="Expériences de transfert chez la souris", kind="bac", difficulty=2, duration=25,
                statement="""
On immunise une souris A contre un virus V. Quinze jours plus tard, on prélève son sérum et ses
lymphocytes T. On utilise des souris B, C et D de même lignée (même CMH), non immunisées :
- souris B : reçoit le sérum de A, puis le virus V → elle meurt ;
- souris C : reçoit les LT de A, puis le virus V → elle survit ;
- souris D : reçoit les LT de A, puis un virus W différent → elle meurt.

1. Que montrent les résultats des souris B et C sur le type d'immunité impliqué ?
2. Que montre le résultat de la souris D ?
3. Pourquoi utilise-t-on des souris de même lignée ?
4. Expliquez comment les LT transférés protègent la souris C.
""",
                correction="""
1. Le sérum (anticorps) ne protège pas (B), les LT protègent (C) : la protection contre le virus V est une
   **immunité à médiation cellulaire**.
2. Les LT de A ne protègent pas contre W : la réponse est **spécifique** de l'antigène V.
3. Des souris de même lignée ont le **même CMH** : les cellules transférées ne sont pas rejetées et les
   LT peuvent reconnaître les cellules infectées (peptide viral + CMH I identique).
4. Les LT8 mémoire de A reconnaissent les cellules infectées par V (peptide viral + CMH I), se multiplient
   (aidés par les interleukines des LT4) et se différencient en **LTc**, qui lysent les cellules infectées
   grâce à la **perforine** : le virus ne peut plus se multiplier.
""")],
            terms=[
                ("Phagocytose", "البلعمة", "Capture et digestion d'un élément étranger par un phagocyte (macrophage, granulocyte).", "La cellule « mange » le microbe."),
                ("Anticorps", "مضاد الأجسام", "Immunoglobuline en Y, sécrétée par les plasmocytes, qui se lie spécifiquement à un antigène.", "Une pince qui attrape un antigène précis."),
                ("Plasmocyte", "الخلية البلازمية", "Cellule issue d'un LB activé, spécialisée dans la sécrétion d'anticorps.", "L'usine à anticorps."),
                ("Lymphocyte T cytotoxique", "اللمفاوية T السامة", "LT8 activé qui détruit les cellules infectées par la perforine.", "Le tueur de cellules infectées."),
                ("Interleukine", "الأنترلوكين", "Messager chimique sécrété par les LT4 qui stimule la multiplication des lymphocytes.", "Le signal « au travail ! » des LT4."),
                ("Complexe immun", "المركب المناعي", "Association d'un antigène et d'anticorps spécifiques, ensuite éliminée par phagocytose.", "L'antigène emballé par les anticorps."),
            ],
        ),
        dict(
            slug="c14-dysfonctionnements-aide",
            title="Dysfonctionnements du système immunitaire et aide au système immunitaire",
            title_ar="اختلالات الجهاز المناعي ووسائل مساعدته",
            lessons=[
                dict(
                    slug="l23-sida-allergie",
                    title="Le SIDA et l'allergie",
                    title_ar="السيدا والحساسية",
                    summary="""Le VIH détruit progressivement les LT4, ce qui désorganise toute la réponse immunitaire
et conduit au SIDA. L'allergie est au contraire une réponse excessive à un antigène inoffensif (allergène),
due aux IgE et aux mastocytes.""",
                    content="""
### 1. Le VIH et le SIDA
- Le **VIH** est un **rétrovirus** : son génome est de l'ARN, copié en ADN par la **transcriptase inverse**,
  puis intégré dans l'ADN de la cellule hôte.
- Il infecte les cellules portant la molécule **CD4** : surtout les **LT4** (et les macrophages).
- Évolution :
  1. **Primo-infection** : forte multiplication virale, production d'anticorps anti-VIH (séropositivité) ;
  2. **Phase asymptomatique** (plusieurs années) : le virus se multiplie, les LT4 diminuent lentement ;
  3. **Phase SIDA** : LT4 < 200/mm³ → **maladies opportunistes** (tuberculose, pneumonies, cancers).
- Sans LT4, plus d'interleukines : ni les LB ni les LT8 ne sont activés → **immunodéficience acquise**.
- Transmission : sexuelle, sanguine, mère-enfant. Prévention : préservatif, matériel stérile, dépistage.
  Les traitements antirétroviraux freinent la multiplication du virus mais ne l'éliminent pas.

### 2. L'allergie (hypersensibilité immédiate)
1. **Sensibilisation** (premier contact) : l'allergène (pollen, acariens…) induit la production
   d'anticorps **IgE** qui se fixent sur les **mastocytes**. Aucun symptôme.
2. **Réaction allergique** (contacts suivants) : l'allergène se fixe sur les IgE des mastocytes, qui
   libèrent brutalement de l'**histamine** → éternuements, larmoiement, asthme, urticaire, voire choc
   anaphylactique.
Traitement : antihistaminiques, désensibilisation, éviction de l'allergène.
""",
                    key_points=[
                        "VIH = rétrovirus (ARN, transcriptase inverse) qui détruit les LT4 (CD4).",
                        "Phases : primo-infection, asymptomatique, SIDA (maladies opportunistes).",
                        "Allergie : sensibilisation (IgE sur mastocytes) puis libération d'histamine.",
                        "L'allergie est une réponse excessive, le SIDA une déficience.",
                    ],
                    mistakes=[
                        "Dire qu'on meurt du VIH directement : on meurt des maladies opportunistes.",
                        "Croire que l'allergie apparaît dès le premier contact : il faut une sensibilisation préalable.",
                    ],
                    ar="""فيروس VIH فيروس قهقري يستهدف اللمفاويات T4 ويدمرها تدريجيا، فتختل الاستجابة المناعية كلها ويظهر
السيدا مع أمراض انتهازية. أما الحساسية فهي استجابة مفرطة ضد مستضد غير ضار (مثير الحساسية): عند الاتصال الأول
تتكون مضادات أجسام IgE تتثبت على الخلايا البدينة، وعند الاتصال الموالي تحرر هذه الخلايا الهيستامين.""",
                    darija="""VIH kayhjem 3la LT4, o bla LT4 ma b9a 7ta wa7ed y3ti l'ordre: système immunitaire kaytl7.
F la fin (SIDA) l'insan kaymred b ay microbe sghir (maladies opportunistes). Allergie hiya l3aks: système
kayrd b zyada 3la 7aja ma dayra walo (pollen). L'merra l'oula IgE kayt9ado, o mn b3d histamine katkhrej.""",
                ),
                dict(
                    slug="l24-vaccination-serotherapie",
                    title="Aide au système immunitaire : vaccination, sérothérapie, greffes",
                    title_ar="مساعدة الجهاز المناعي: التلقيح، الاستمصال، الطعوم",
                    summary="""La vaccination est préventive : elle déclenche une réponse primaire et crée une mémoire
durable. La sérothérapie est curative : elle apporte des anticorps tout faits, avec une protection
immédiate mais temporaire. La greffe de moelle osseuse remplace un système immunitaire déficient.""",
                    content="""
### 1. La vaccination
- On injecte un antigène rendu inoffensif (microbe tué ou atténué, toxine transformée en **anatoxine**,
  fragment).
- Le système immunitaire produit une réponse primaire et des **cellules mémoire**.
- Lors d'un contact avec le vrai microbe : **réponse secondaire** rapide et intense.
- Immunité **active**, **préventive**, **durable** (rappels), mais qui s'installe lentement.

### 2. La sérothérapie
- On injecte un **sérum** contenant des **anticorps** spécifiques produits par un autre organisme
  (ex. : sérum antitétanique, antivenimeux).
- Immunité **passive**, **curative**, **immédiate** mais **transitoire** (les anticorps sont dégradés ;
  pas de mémoire).

### 3. Comparaison
| | Vaccination | Sérothérapie |
|---|---|---|
| Injection | antigène atténué | anticorps |
| Immunité | active | passive |
| Délai | lent (jours/semaines) | immédiat |
| Durée | longue (mémoire) | courte |
| Rôle | préventif | curatif |

### 4. Greffes et compatibilité
- Une greffe est rejetée si le CMH du donneur diffère de celui du receveur (réponse surtout cellulaire).
- On cherche un donneur **HLA compatible** (souvent dans la fratrie) et on utilise des
  **immunosuppresseurs**.
- La **greffe de moelle osseuse** permet de reconstituer le système immunitaire (déficits immunitaires,
  leucémies).
""",
                    key_points=[
                        "Vaccination : active, préventive, durable (mémoire).",
                        "Sérothérapie : passive, curative, immédiate, transitoire.",
                        "Rejet de greffe : incompatibilité HLA.",
                        "Greffe de moelle : reconstitue les cellules immunitaires.",
                    ],
                    mistakes=[
                        "Inverser les caractéristiques de la vaccination et de la sérothérapie.",
                        "Dire que la sérothérapie crée une mémoire immunitaire.",
                    ],
                    ar="""التلقيح وسيلة وقائية تعتمد على حقن مستضد غير ضار فيتكون رد فعل أولي وخلايا ذاكرة، والمناعة الناتجة
نشيطة ودائمة. الاستمصال وسيلة علاجية تعتمد على حقن مضادات أجسام جاهزة، والمناعة الناتجة منقولة وفورية لكنها
مؤقتة. تتطلب الطعوم توافق نظام HLA بين المعطي والمستقبل.""",
                    darija="""Vaccin: kat3ti l'jism antigène ma dayrch drar, o howa kaytallem o kaykhalli mémoire
(prévention, kaydom). Sérum: kat3tih anticorps wajdin (traitement dghya), walakin kaymchiw b zerba o ma
kaykhalliw 7tta mémoire. F greffe khass HLA ykoun mtaba9.""",
                ),
            ],
            qcm=[
                ("Les principales cellules cibles du VIH sont :", ["Les hématies", "Les LT4", "Les LB", "Les plaquettes"], [1], "Cellules portant le CD4."),
                ("Le VIH est un rétrovirus car :", ["Son génome est de l'ADN", "Il copie son ARN en ADN grâce à la transcriptase inverse",
                  "Il infecte les bactéries", "Il n'a pas d'enveloppe"], [1], "D'où le nom « rétro »."),
                ("Lors de l'allergie, l'histamine est libérée par :", ["Les plasmocytes", "Les mastocytes", "Les LT8", "Les hématies"], [1], "Après fixation de l'allergène sur les IgE."),
                ("La sérothérapie :", ["Est préventive et durable", "Apporte des anticorps tout faits", "Est immédiate", "Crée des cellules mémoire"], [1, 2], "Immunité passive et transitoire."),
                ("Une anatoxine est :", ["Une toxine rendue inoffensive mais encore antigénique", "Un anticorps", "Un antibiotique", "Un sérum"], [0], "Utilisée dans les vaccins (tétanos, diphtérie)."),
            ],
            vf=[
                ("La vaccination procure une immunité passive.", False, "Elle est active : l'organisme produit lui-même sa réponse."),
                ("Les malades du SIDA meurent souvent de maladies opportunistes.", True, "Le système immunitaire ne les combat plus."),
                ("L'allergie se déclenche dès le premier contact avec l'allergène.", False, "Le premier contact ne fait que sensibiliser."),
            ],
            exercises=[dict(
                slug="ex-c14-vih", title="Évolution de l'infection par le VIH", kind="bac", difficulty=2, duration=25,
                statement="""
On suit chez une personne infectée par le VIH, pendant 10 ans et sans traitement :
- la charge virale (quantité de virus dans le sang) : très élevée les premières semaines, puis faible et
  stable pendant environ 8 ans, puis à nouveau très élevée ;
- le nombre de LT4 : 1000/mm³ au départ, chute modérée au début, diminution lente pendant 8 ans, puis
  moins de 200/mm³ ;
- les anticorps anti-VIH : apparaissent après quelques semaines et restent élevés.

1. Délimitez les trois phases de l'infection.
2. Expliquez pourquoi la charge virale diminue après les premières semaines.
3. Expliquez pourquoi, en fin d'évolution, le malade est victime de nombreuses infections.
""",
                correction="""
1. **Primo-infection** (premières semaines : charge virale élevée) ; **phase asymptomatique** (≈ 8 ans :
   charge virale faible, LT4 diminuent lentement) ; **phase SIDA** (LT4 < 200/mm³, charge virale élevée).
2. Le système immunitaire réagit : production d'anticorps anti-VIH (neutralisation des virus circulants)
   et de LTc qui détruisent les cellules infectées. La charge virale baisse sans devenir nulle.
3. Le VIH détruit progressivement les LT4. Sans LT4, il n'y a plus assez d'interleukines pour activer les
   LB et les LT8 : la réponse spécifique s'effondre. Des microbes normalement sans danger provoquent alors
   des **maladies opportunistes**.
""")],
            terms=[
                ("VIH", "فيروس فقدان المناعة البشري", "Rétrovirus qui infecte les LT4 et provoque le SIDA.", "Le virus qui attaque le chef de l'immunité."),
                ("Allergène", "مثير الحساسية", "Antigène normalement inoffensif qui déclenche une réaction allergique chez une personne sensibilisée.", "Ce qui fait éternuer l'allergique."),
                ("Vaccination", "التلقيح", "Injection d'un antigène inoffensif pour créer une mémoire immunitaire durable.", "Un entraînement de l'immunité."),
                ("Sérothérapie", "الاستمصال", "Injection d'anticorps spécifiques pour une protection immédiate et temporaire.", "On prête des anticorps tout prêts."),
            ],
        ),
    ],
)
