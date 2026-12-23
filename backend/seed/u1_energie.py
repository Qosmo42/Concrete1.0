"""Unité 1 — Consommation de la matière organique et flux d'énergie (≈17 % de l'examen)."""

UNIT = dict(
    slug="u1-energie", domain="biologie", weight=17,
    title="Consommation de la matière organique et flux d'énergie",
    title_ar="استهلاك المادة العضوية وتدفق الطاقة",
    chapters=[
        dict(
            slug="c1-liberation-energie",
            title="Réactions responsables de la libération de l'énergie emmagasinée dans la matière organique",
            title_ar="التفاعلات المسؤولة عن تحرير الطاقة الكامنة في المادة العضوية",
            lessons=[
                dict(
                    slug="l1-glycolyse-respiration",
                    title="Glycolyse et respiration cellulaire",
                    title_ar="انحلال الكليكوز والتنفس الخلوي",
                    summary="""La cellule oxyde le glucose pour produire de l'ATP. La glycolyse (hyaloplasme)
transforme le glucose en 2 pyruvates ; en présence de O₂, le pyruvate est oxydé complètement dans la
mitochondrie (cycle de Krebs puis chaîne respiratoire), ce qui fournit environ 38 ATP par glucose.""",
                    content="""
### 1. L'ATP, monnaie énergétique de la cellule
L'**ATP** (adénosine triphosphate) stocke l'énergie dans ses liaisons phosphate. Son hydrolyse libère
environ 30,5 kJ/mol : ATP + H₂O → ADP + Pi + énergie. La cellule doit donc régénérer en permanence
l'ATP à partir de la dégradation de la matière organique (surtout le glucose).

### 2. La glycolyse (dans le hyaloplasme)
- Elle ne nécessite pas de dioxygène.
- Bilan : glucose + 2 ADP + 2 Pi + 2 NAD⁺ → 2 pyruvates + 2 ATP + 2 NADH,H⁺.
- Le gain net est de **2 ATP** par molécule de glucose.

### 3. La mitochondrie, siège de la respiration
La **mitochondrie** possède une double membrane : la membrane externe, et la membrane interne repliée
en **crêtes**, qui porte la chaîne respiratoire et les ATP synthases (sphères pédonculées). L'intérieur
est la **matrice**, siège du cycle de Krebs.

### 4. Les étapes mitochondriales (en aérobiose)
1. **Décarboxylation oxydative** du pyruvate dans la matrice : pyruvate → acétyl-CoA + CO₂ + NADH,H⁺.
2. **Cycle de Krebs** (matrice) : chaque acétyl-CoA libère 2 CO₂ et produit 3 NADH,H⁺, 1 FADH₂ et 1 ATP.
3. **Chaîne respiratoire** (membrane interne) : les transporteurs réduits (NADH,H⁺, FADH₂) cèdent leurs
   électrons à une chaîne de transporteurs ; l'accepteur final est le **O₂**, réduit en H₂O.
   Le transfert d'électrons pompe des protons H⁺ vers l'espace intermembranaire ; leur retour vers la
   matrice à travers l'ATP synthase produit l'ATP : c'est la **phosphorylation oxydative**.

### 5. Bilan de la respiration
C₆H₁₂O₆ + 6 O₂ → 6 CO₂ + 6 H₂O, avec production d'environ **38 ATP** par glucose
(1 NADH,H⁺ → 3 ATP ; 1 FADH₂ → 2 ATP, selon les valeurs utilisées dans le programme marocain).
Rendement ≈ (38 × 30,5) / 2860 ≈ **40 %** ; le reste est dissipé sous forme de chaleur.
""",
                    key_points=[
                        "Glycolyse : hyaloplasme, sans O₂, 1 glucose → 2 pyruvates + 2 ATP + 2 NADH,H⁺.",
                        "Cycle de Krebs : matrice mitochondriale, libère le CO₂ et produit NADH,H⁺ et FADH₂.",
                        "Chaîne respiratoire : membrane interne, O₂ accepteur final d'électrons, formation de H₂O.",
                        "La phosphorylation oxydative (ATP synthase) fournit la majorité des 38 ATP.",
                    ],
                    mistakes=[
                        "Croire que le CO₂ provient de la chaîne respiratoire : il est libéré lors de la décarboxylation du pyruvate et du cycle de Krebs.",
                        "Placer la glycolyse dans la mitochondrie : elle se déroule dans le hyaloplasme.",
                        "Oublier que le O₂ n'intervient qu'à la fin, comme accepteur final des électrons.",
                    ],
                    ar="""تحتاج الخلية إلى طاقة على شكل ATP. يبدأ هدم الكليكوز في الجبلة الشفافة بانحلال الكليكوز
الذي ينتج جزيئتي حمض البيروفيك و 2 ATP. في وجود الأوكسجين، يدخل البيروفات إلى الميتوكوندري حيث يتم أكسدته
كليا في حلقة كريبس ثم في السلسلة التنفسية على مستوى الغشاء الداخلي. الأوكسجين هو المستقبل النهائي
للإلكترونات، والحصيلة حوالي 38 ATP لكل جزيئة كليكوز.""",
                    darija="""L'cellule katkhdem b ATP bhal "l'flous" dyal l'énergie. Glucose kaybda ytkesser f
hyaloplasme (glycolyse) o kay3tina 2 ATP safi. Ila kan O₂, pyruvate kaydkhol l mitochondrie: Krebs
kaykhrej CO₂ o kay3mer NADH/FADH₂, o chaîne respiratoire f la membrane interne hiya li katsayb ktar
l'ATP. Total ≈ 38 ATP l kol glucose, o O₂ kaywli ma (H₂O) f la fin.""",
                ),
                dict(
                    slug="l2-fermentation",
                    title="La fermentation et comparaison avec la respiration",
                    title_ar="التخمر ومقارنته مع التنفس",
                    summary="""En absence de O₂, certaines cellules régénèrent le NAD⁺ en réduisant le pyruvate :
c'est la fermentation (alcoolique ou lactique). Elle ne produit que 2 ATP par glucose car le produit
final (éthanol, lactate) contient encore beaucoup d'énergie.""",
                    content="""
### 1. Pourquoi fermenter ?
La glycolyse consomme du **NAD⁺**. Sans O₂, la chaîne respiratoire ne fonctionne pas et le NADH,H⁺ ne
peut pas être réoxydé. La fermentation réoxyde le NADH,H⁺ en réduisant le pyruvate, ce qui permet à la
glycolyse de continuer.

### 2. La fermentation alcoolique (levure en anaérobiose)
- Pyruvate → éthanal + **CO₂** (décarboxylation), puis éthanal + NADH,H⁺ → **éthanol** + NAD⁺.
- Bilan : C₆H₁₂O₆ → 2 C₂H₅OH + 2 CO₂ + **2 ATP**.

### 3. La fermentation lactique (muscle en effort intense, bactéries lactiques)
- Pyruvate + NADH,H⁺ → **lactate** (acide lactique) + NAD⁺, sans libération de CO₂.
- Bilan : C₆H₁₂O₆ → 2 CH₃-CHOH-COOH + **2 ATP**.

### 4. Comparaison respiration / fermentation
| | Respiration | Fermentation |
|---|---|---|
| O₂ | nécessaire | non nécessaire |
| Lieu | hyaloplasme + mitochondrie | hyaloplasme seulement |
| Dégradation du glucose | complète (CO₂ + H₂O) | incomplète (éthanol ou lactate) |
| ATP par glucose | ≈ 38 | 2 |
| Rendement | ≈ 40 % | ≈ 2 % |

### 5. Expérience classique
Une suspension de levures placée dans un milieu glucosé : en aérobiose, la consommation de O₂ et le
dégagement de CO₂ sont importants et les levures se multiplient vite ; en anaérobiose, le O₂ n'est plus
consommé, du CO₂ et de l'éthanol apparaissent, et la croissance est faible (peu d'ATP).
""",
                    key_points=[
                        "La fermentation régénère le NAD⁺ nécessaire à la glycolyse en absence de O₂.",
                        "Alcoolique : éthanol + CO₂ ; lactique : lactate sans CO₂.",
                        "2 ATP seulement (ceux de la glycolyse) : dégradation incomplète du glucose.",
                        "Rendement : respiration ≈ 40 %, fermentation ≈ 2 %.",
                    ],
                    mistakes=[
                        "Dire que la fermentation lactique libère du CO₂ : seule la fermentation alcoolique en libère.",
                        "Penser que la fermentation produit des ATP supplémentaires après la glycolyse : elle n'en produit aucun.",
                    ],
                    ar="""في غياب الأوكسجين، تلجأ بعض الخلايا إلى التخمر لإعادة أكسدة NADH,H⁺ إلى NAD⁺ حتى يستمر
انحلال الكليكوز. التخمر الكحولي (الخميرة) ينتج الإيثانول و CO₂، والتخمر اللبني (العضلة، بكتيريا اللبن) ينتج
حمض اللبن. الحصيلة 2 ATP فقط لأن هدم الكليكوز غير كلي، والمردود حوالي 2 % مقابل 40 % للتنفس.""",
                    darija="""Ila ma kanch O₂, l'cellule ma t9derch tkhdem b mitochondrie, donc katdir fermentation
bach t3awed NAD⁺ o tkemmel glycolyse. Levure katdir alcoolique (éthanol + CO₂), l3dala f effort kbir
katdir lactique (lactate, bla CO₂). Ghir 2 ATP, 7it glucose ma tkessarch kamel: l'énergie ba9a f
l'éthanol wla lactate.""",
                ),
            ],
            qcm=[
                ("Où se déroule la glycolyse ?", ["Dans la matrice mitochondriale", "Dans le hyaloplasme",
                  "Sur la membrane interne de la mitochondrie", "Dans le noyau"], [1],
                 "La glycolyse est hyaloplasmique et ne nécessite pas de O₂."),
                ("Quel est le rôle du dioxygène dans la respiration cellulaire ?", [
                  "Il oxyde directement le glucose", "Il est l'accepteur final des électrons de la chaîne respiratoire",
                  "Il est libéré par le cycle de Krebs", "Il est nécessaire à la glycolyse"], [1],
                 "O₂ reçoit les électrons et les protons en fin de chaîne et forme H₂O."),
                ("Quelles molécules sont produites par le cycle de Krebs ?", ["CO₂", "NADH,H⁺ et FADH₂", "O₂", "Éthanol"], [0, 1],
                 "Le cycle de Krebs libère le CO₂ et réduit les transporteurs NAD⁺ et FAD."),
                ("Combien d'ATP la fermentation produit-elle par molécule de glucose ?", ["38", "36", "2", "0"], [2],
                 "Seuls les 2 ATP nets de la glycolyse sont produits."),
                ("Le rendement énergétique de la respiration est d'environ :", ["2 %", "40 %", "75 %", "100 %"], [1],
                 "38 × 30,5 / 2860 ≈ 40 % ; le reste est perdu en chaleur."),
            ],
            vf=[
                ("La fermentation lactique libère du CO₂.", False, "Le pyruvate est réduit directement en lactate, sans décarboxylation."),
                ("Les ATP synthases sont situées sur la membrane interne de la mitochondrie.", True, "Elles forment les sphères pédonculées des crêtes."),
                ("La fermentation dégrade complètement le glucose en CO₂ et H₂O.", False, "La dégradation est incomplète : il reste de l'éthanol ou du lactate."),
            ],
            exercises=[dict(
                slug="ex-c1-levures", title="Levures en aérobiose et en anaérobiose", kind="bac", difficulty=2, duration=25,
                statement="""
On place une suspension de levures dans un milieu glucosé, dans un bioréacteur équipé de sondes à O₂ et
à CO₂. Au temps t = 10 min, on cesse l'apport de dioxygène.

**Résultats :**
- de 0 à 10 min : la concentration de O₂ diminue régulièrement, celle de CO₂ augmente ;
- après 10 min : la concentration de O₂ devient nulle et reste stable ; le CO₂ continue d'augmenter
  plus lentement et de l'éthanol apparaît dans le milieu.

1. Nommez la voie métabolique utilisée par les levures avant 10 min et après 10 min. Justifiez.
2. Écrivez l'équation bilan de chacune de ces voies.
3. Sachant qu'on obtient 38 ATP par glucose dans un cas et 2 ATP dans l'autre, calculez le rendement
   énergétique de chaque voie (énergie du glucose : 2860 kJ/mol ; ATP : 30,5 kJ/mol).
4. Expliquez pourquoi les levures se multiplient beaucoup moins après 10 min.
""",
                correction="""
1. **Avant 10 min** : respiration, car il y a consommation de O₂ et production de CO₂.
   **Après 10 min** : fermentation alcoolique, car il n'y a plus de O₂ et il y a production de CO₂ et d'éthanol.
2. Respiration : C₆H₁₂O₆ + 6 O₂ → 6 CO₂ + 6 H₂O (+ 38 ATP).
   Fermentation alcoolique : C₆H₁₂O₆ → 2 C₂H₅OH + 2 CO₂ (+ 2 ATP).
3. Respiration : (38 × 30,5) / 2860 × 100 ≈ **40,5 %**. Fermentation : (2 × 30,5) / 2860 × 100 ≈ **2,1 %**.
4. La fermentation fournit environ 19 fois moins d'ATP par glucose ; l'énergie disponible pour la
   synthèse de matière et la division cellulaire est donc très réduite : la multiplication ralentit.
""")],
            terms=[
                ("ATP", "أدينوزين ثلاثي الفوسفات", "Molécule qui stocke et transfère l'énergie dans la cellule ; son hydrolyse en ADP + Pi libère environ 30,5 kJ/mol.", "La « monnaie » d'énergie de la cellule."),
                ("Glycolyse", "انحلال الكليكوز", "Dégradation du glucose en 2 pyruvates dans le hyaloplasme, avec un gain net de 2 ATP et 2 NADH,H⁺.", "Première étape de la dégradation du glucose, sans O₂."),
                ("Cycle de Krebs", "حلقة كريبس", "Série de réactions de la matrice mitochondriale qui oxyde l'acétyl-CoA en CO₂ et réduit NAD⁺ et FAD.", "Là où le CO₂ de la respiration est produit."),
                ("Chaîne respiratoire", "السلسلة التنفسية", "Ensemble de transporteurs de la membrane interne mitochondriale qui transfèrent les électrons jusqu'au O₂.", "Elle utilise O₂ et permet de fabriquer beaucoup d'ATP."),
                ("Fermentation", "التخمر", "Dégradation incomplète du glucose en absence de O₂, produisant 2 ATP et un résidu organique (éthanol, lactate).", "La solution sans O₂, peu rentable."),
                ("Mitochondrie", "الميتوكوندري", "Organite à double membrane, siège du cycle de Krebs (matrice) et de la phosphorylation oxydative (crêtes).", "La « centrale énergétique » de la cellule."),
            ],
        ),
        dict(
            slug="c2-muscle",
            title="Rôle du muscle strié squelettique dans la conversion de l'énergie",
            title_ar="دور العضلة الهيكلية المخططة في تحويل الطاقة",
            lessons=[
                dict(
                    slug="l3-structure-contraction",
                    title="Structure du muscle et mécanisme de la contraction",
                    title_ar="بنية العضلة وآلية التقلص",
                    summary="""Le muscle strié est formé de fibres contenant des myofibrilles découpées en sarcomères.
La contraction résulte du glissement des filaments d'actine entre les filaments de myosine, grâce à
l'ATP et aux ions Ca²⁺ libérés par le réticulum sarcoplasmique.""",
                    content="""
### 1. Organisation du muscle
Muscle → faisceaux → **fibres musculaires** (cellules géantes plurinucléées) → **myofibrilles** →
**sarcomères**. Le sarcomère, unité contractile, est délimité par deux **stries Z**.

### 2. Le sarcomère
- **Bande sombre A** : filaments épais de **myosine** (et partie des filaments fins chevauchants).
- **Bande claire I** : filaments fins d'**actine** seuls, coupée par la strie Z.
- **Zone H** : partie centrale de la bande A, sans actine.

Lors de la contraction : le sarcomère raccourcit, la bande I et la zone H diminuent, la **bande A
garde la même longueur**. Les filaments ne raccourcissent pas : ils **glissent** les uns sur les autres.

### 3. Mécanisme moléculaire
1. Le potentiel d'action musculaire provoque la libération de **Ca²⁺** par le réticulum sarcoplasmique.
2. Le Ca²⁺ se fixe sur la troponine, ce qui démasque les sites de fixation de la myosine sur l'actine.
3. Les têtes de myosine (porteuses d'ADP + Pi) se fixent sur l'actine : formation de **complexes
   actomyosine**.
4. Libération de ADP + Pi : la tête pivote et tire le filament d'actine vers le centre du sarcomère.
5. Une nouvelle molécule d'**ATP** se fixe sur la tête : celle-ci se détache de l'actine.
6. L'hydrolyse de l'ATP (activité **ATPase** de la myosine) redresse la tête, prête pour un nouveau cycle.

Quand le Ca²⁺ est repompé dans le réticulum (transport actif, consomme de l'ATP), le muscle se relâche.
Sans ATP, les têtes restent fixées : c'est la **rigidité cadavérique**.
""",
                    key_points=[
                        "Sarcomère = unité contractile entre deux stries Z.",
                        "Contraction : I et H raccourcissent, A reste constante (glissement des filaments).",
                        "Ca²⁺ déclenche la fixation myosine-actine ; ATP permet le détachement et le recyclage des têtes.",
                        "La myosine possède une activité ATPase.",
                    ],
                    mistakes=[
                        "Dire que les filaments d'actine ou de myosine raccourcissent : ils glissent sans changer de longueur.",
                        "Croire que l'ATP sert à la fixation de la myosine sur l'actine : il sert surtout au DÉTACHEMENT et au redressement.",
                        "Affirmer que la bande A raccourcit.",
                    ],
                    ar="""تتكون العضلة الهيكلية من ألياف عضلية تحتوي على لييفات عضلية مقسمة إلى قسيمات عضلية (sarcomères).
أثناء التقلص تنزلق خييطات الأكتين بين خييطات الميوزين فيقصر القسيم العضلي، وتقصر الشريطة الفاتحة I والمنطقة H
بينما تبقى الشريطة القاتمة A ثابتة. يحرر الكالسيوم من الشبكة الساركوبلازمية فيسمح بارتباط رؤوس الميوزين بالأكتين،
ويُستعمل ATP لفك الارتباط وإعادة توجيه الرؤوس.""",
                    darija="""L3dala fiha fibres, o kol fibre fiha myofibrilles mqassmin l sarcomères. F contraction,
actine katzle9 bin myosine: sarcomère kaycher, I o H kaycherro, walakin A kat b9a kifma hiya. Ca²⁺ howa
li kay7el l'blassa bach myosine tchedd f actine, o ATP howa li kaykhalli tête dyal myosine tfekk o
tw9ef men jdid. Bla ATP, l3dala kat b9a msedda (rigidité cadavérique).""",
                ),
                dict(
                    slug="l4-regeneration-atp",
                    title="Régénération de l'ATP et phénomènes énergétiques de la contraction",
                    title_ar="تجديد ATP والظواهر الطاقية المرافقة للتقلص",
                    summary="""La réserve d'ATP du muscle ne dure que quelques secondes. Elle est régénérée par trois
voies : la phosphocréatine (rapide), la fermentation lactique (effort intense) et la respiration (effort
prolongé). La contraction s'accompagne de dégagement de chaleur.""",
                    content="""
### 1. Une réserve d'ATP très faible
La quantité d'ATP dans le muscle reste presque **constante** pendant l'effort, alors qu'il en consomme
beaucoup : l'ATP est donc régénéré aussi vite qu'il est utilisé.

### 2. Les voies de régénération
| Voie | Réaction | Rapidité | Durée |
|---|---|---|---|
| Anaérobie alactique | phosphocréatine + ADP → créatine + ATP | immédiate | quelques secondes |
| Myokinase | 2 ADP → ATP + AMP | immédiate | très courte |
| Anaérobie lactique | fermentation lactique | rapide | ≈ 1-2 min |
| Aérobie | respiration | lente à démarrer | longue durée |

Expérience classique : un muscle traité par un inhibiteur de la glycolyse (acide monoiodoacétique)
peut encore se contracter un moment : la phosphocréatine diminue alors que l'ATP reste stable.

### 3. Les phénomènes thermiques
- **Chaleur initiale** : dégagée pendant la contraction elle-même (hydrolyse de l'ATP, sans besoin
  immédiat de O₂).
- **Chaleur retardée** : dégagée après la contraction, pendant la régénération de l'ATP et des réserves
  (surtout par la respiration) ; elle dépend de la présence de O₂.

### 4. Fibres rapides et lentes
Les fibres de type I (rouges, lentes) sont riches en mitochondries et en myoglobine : elles utilisent la
respiration (endurance). Les fibres de type II (blanches, rapides) utilisent surtout la fermentation
lactique (efforts brefs et intenses).
""",
                    key_points=[
                        "La concentration d'ATP reste stable car il est régénéré en continu.",
                        "Phosphocréatine : voie la plus rapide, mais réserve limitée.",
                        "Effort intense et bref → fermentation lactique ; effort long → respiration.",
                        "Chaleur initiale (contraction) et chaleur retardée (récupération, dépend de O₂).",
                    ],
                    mistakes=[
                        "Conclure que l'ATP n'est pas utilisé parce que sa concentration reste stable.",
                        "Confondre chaleur initiale et chaleur retardée.",
                    ],
                    ar="""مخزون ATP في العضلة ضعيف جدا، لذلك يتم تجديده باستمرار عبر ثلاث طرق: الفوسفوكرياتين (طريق
لاهوائي سريع)، التخمر اللبني (مجهود قوي وقصير) والتنفس (مجهود طويل). يرافق التقلص تحرير حرارة أولية أثناء التقلص
وحرارة متأخرة أثناء الاسترجاع تتطلب الأوكسجين.""",
                    darija="""L3dala ma fihach bzaf d ATP, donc katb9a t3awdo tsaybo: b phosphocréatine (dgheya
walakin chwiya), b fermentation lactique (effort 9wi o 9sir, b7al sprint), o b respiration (effort twil,
b7al marathon). O kayna chaleur initiale f we9t contraction, o chaleur retardée mn b3d f récupération.""",
                ),
            ],
            qcm=[
                ("Lors de la contraction d'un sarcomère :", ["La bande A raccourcit", "La bande I raccourcit",
                  "La zone H raccourcit", "Les filaments de myosine raccourcissent"], [1, 2],
                 "I et H diminuent ; A reste constante car les filaments glissent sans se raccourcir."),
                ("Quel ion déclenche la fixation de la myosine sur l'actine ?", ["Na⁺", "K⁺", "Ca²⁺", "Cl⁻"], [2],
                 "Le Ca²⁺ libéré par le réticulum sarcoplasmique se fixe sur la troponine."),
                ("Le rôle principal de la fixation d'ATP sur la tête de myosine est :", [
                  "La fixation sur l'actine", "Le détachement de la tête de l'actine",
                  "La libération de Ca²⁺", "La synthèse d'actine"], [1],
                 "Sans ATP, les têtes restent fixées (rigidité cadavérique)."),
                ("La voie de régénération de l'ATP la plus rapide est :", ["La respiration", "La fermentation lactique",
                  "La phosphocréatine", "La glycolyse aérobie"], [2], "PC + ADP → C + ATP est quasi immédiate."),
                ("La chaleur retardée :", ["Est dégagée pendant la contraction", "Dépend de la présence de O₂",
                  "Correspond à la régénération des réserves", "N'existe que chez les fibres rapides"], [1, 2],
                 "Elle est dégagée après la contraction, pendant la récupération, surtout par la respiration."),
            ],
            vf=[
                ("Le sarcomère est délimité par deux stries Z.", True, "C'est l'unité contractile de la myofibrille."),
                ("Une concentration d'ATP stable pendant l'effort signifie que l'ATP n'est pas consommé.", False, "Il est consommé et régénéré au même rythme."),
                ("Les fibres lentes sont riches en mitochondries.", True, "Elles fonctionnent surtout en aérobiose (endurance)."),
            ],
            exercises=[dict(
                slug="ex-c2-sarcomere", title="Mesures sur un sarcomère et rôle de l'ATP", kind="bac", difficulty=2, duration=25,
                statement="""
**Document 1.** Mesures (en µm) d'un sarcomère au repos et contracté :

| | Sarcomère | Bande A | Bande I | Zone H |
|---|---|---|---|---|
| Repos | 2,4 | 1,6 | 0,8 | 0,6 |
| Contraction | 2,0 | 1,6 | 0,4 | 0,2 |

**Document 2.** Des fibres musculaires démembranées sont placées dans trois milieux :
- milieu A : ATP + Ca²⁺ → contraction puis relâchement quand le Ca²⁺ est retiré ;
- milieu B : Ca²⁺ sans ATP → les fibres restent rigides et ne se relâchent pas ;
- milieu C : ATP sans Ca²⁺ → pas de contraction.

1. Analysez le document 1 et déduisez le mécanisme de raccourcissement du sarcomère.
2. Exploitez le document 2 pour préciser le rôle de l'ATP et du Ca²⁺.
3. Résumez par un schéma légendé ou un texte les étapes d'un cycle de la tête de myosine.
""",
                correction="""
1. Le sarcomère raccourcit de 0,4 µm ; la bande I diminue de 0,4 µm et la zone H de 0,4 µm, alors que la
   bande A reste constante (1,6 µm). Les filaments de myosine (qui forment la bande A) ne changent pas de
   longueur : le raccourcissement est dû au **glissement des filaments d'actine** vers le centre du sarcomère.
2. Milieu C : sans Ca²⁺, pas de contraction → le **Ca²⁺ est indispensable au déclenchement** (il démasque
   les sites de l'actine). Milieu B : sans ATP, les fibres restent contractées → l'**ATP est nécessaire au
   détachement** des têtes de myosine, donc au relâchement (et au recyclage des têtes).
3. Ca²⁺ fixé sur la troponine → fixation de la tête de myosine (ADP+Pi) sur l'actine → libération ADP+Pi
   et pivotement (glissement) → fixation d'un ATP et détachement → hydrolyse de l'ATP et redressement de la
   tête → nouveau cycle tant qu'il y a du Ca²⁺ et de l'ATP.
""")],
            terms=[
                ("Sarcomère", "القسيم العضلي", "Unité contractile d'une myofibrille, comprise entre deux stries Z.", "Le petit « moteur » qui se raccourcit."),
                ("Actine", "الأكتين", "Protéine des filaments fins du sarcomère, sur laquelle se fixent les têtes de myosine.", "Le filament fin qui glisse."),
                ("Myosine", "الميوزين", "Protéine des filaments épais, dont les têtes à activité ATPase tirent l'actine.", "Le filament épais aux « bras » qui tirent."),
                ("Phosphocréatine", "الفوسفوكرياتين", "Molécule de réserve qui régénère rapidement l'ATP : PC + ADP → C + ATP.", "La batterie de secours du muscle."),
                ("Réticulum sarcoplasmique", "الشبكة الساركوبلازمية", "Réseau membranaire de la fibre musculaire qui stocke et libère les ions Ca²⁺.", "Le réservoir de calcium."),
            ],
        ),
    ],
)
