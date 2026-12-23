"""v10 — exercices supplémentaires (unités 4 à 6), 3 par chapitre, avec correction détaillée.

Exercices d'entraînement « type BAC » rédigés par IA : ni sujets ni corrigés officiels.
"""

EXERCISES = {
    # ------------------------------------------------------------------ U4 — génétique des populations
    "c9-hardy-weinberg": [
        dict(slug="ex10-c9-frequences", title="Calculer les fréquences alléliques", kind="application", difficulty=1, duration=15,
             statement="""
Dans une population de 1 000 individus, on compte : 360 AA, 480 Aa, 160 aa.

1. Calculez les fréquences des génotypes.
2. Calculez les fréquences p (allèle A) et q (allèle a).
3. Calculez les fréquences attendues selon la loi de Hardy-Weinberg. La population est-elle en équilibre ?
""",
             correction="""
1. f(AA) = 0,36 ; f(Aa) = 0,48 ; f(aa) = 0,16.
2. p = f(AA) + f(Aa)/2 = 0,36 + 0,24 = **0,6** ; q = 1 − p = **0,4** (vérification : 0,16 + 0,24 = 0,4).
3. Attendu : p² = 0,36 ; 2pq = 0,48 ; q² = 0,16 → identique à l'observé : la population **est en équilibre**.
"""),
        dict(slug="ex10-c9-porteurs", title="Maladie récessive : estimer les porteurs sains", kind="application", difficulty=2, duration=15,
             statement="""
Une maladie autosomique récessive touche 1 naissance sur 10 000 dans une population supposée en équilibre de
Hardy-Weinberg.

1. Calculez q puis p.
2. Calculez la fréquence des hétérozygotes et exprimez-la sous la forme « 1 personne sur … ».
3. Pourquoi les porteurs sains sont-ils beaucoup plus nombreux que les malades ?
""",
             correction="""
1. q² = 1/10 000 → **q = 0,01** ; **p = 0,99**.
2. 2pq = 2 × 0,99 × 0,01 = **0,0198**, soit environ **1 personne sur 50**.
3. L'allèle rare se trouve surtout **chez les hétérozygotes**, qui ne l'expriment pas : 0,0198 contre 0,0001 de
   malades, soit environ 200 porteurs pour 1 malade.
"""),
        dict(slug="ex10-c9-khi2", title="Test du χ² : la population est-elle en équilibre ?", kind="bac", difficulty=3, duration=30,
             statement="""
Dans un échantillon de 400 individus : AA = 140 ; Aa = 180 ; aa = 80.
Seuil : pour 1 degré de liberté et un risque de 5 %, χ² théorique = 3,84.

1. Calculez p et q.
2. Calculez les effectifs théoriques selon Hardy-Weinberg.
3. Calculez le χ² et concluez.
""",
             correction="""
1. p = (2 × 140 + 180) / 800 = 460/800 = **0,575** ; q = **0,425**.
2. AA : 400 × 0,575² = **132,25** ; Aa : 400 × 2 × 0,575 × 0,425 = **195,5** ; aa : 400 × 0,425² = **72,25**.
3. χ² = (140 − 132,25)²/132,25 + (180 − 195,5)²/195,5 + (80 − 72,25)²/72,25
   = 0,454 + 1,229 + 0,831 ≈ **2,51**.
   ddl = 3 classes − 1 − 1 paramètre estimé = 1. 2,51 < 3,84 : les écarts ne sont pas significatifs, on accepte
   l'hypothèse : la population **est en équilibre** de Hardy-Weinberg (au risque de 5 %).
"""),
    ],
    "c10-facteurs-variation": [
        dict(slug="ex10-c10-derive", title="Dérive génétique : petites et grandes populations", kind="graphique", difficulty=2, duration=20,
             statement="""
On simule l'évolution de la fréquence d'un allèle neutre (p₀ = 0,5) pendant 50 générations :
- 5 populations de 20 individus : après 50 générations, l'allèle est fixé (p = 1) dans 2 populations, perdu
  (p = 0) dans 2, et à p = 0,7 dans la dernière ;
- 5 populations de 2 000 individus : p reste entre 0,45 et 0,55 dans toutes.

1. Comparez les résultats des deux tailles de population.
2. Nommez le phénomène et expliquez-le.
3. Pourquoi ce phénomène diminue-t-il la diversité génétique ?
""",
             correction="""
1. Dans les petites populations, p varie **fortement et au hasard** (jusqu'à la fixation ou la perte) ; dans les
   grandes, p reste presque constant.
2. C'est la **dérive génétique** : les gamètes qui forment la génération suivante sont un **échantillon aléatoire** ;
   plus l'échantillon est petit, plus les fréquences s'écartent par hasard de celles des parents.
3. Elle mène à la **fixation** d'un allèle et à la **disparition** des autres : la population devient homozygote
   pour ce gène, indépendamment de tout avantage sélectif.
"""),
        dict(slug="ex10-c10-selection", title="Sélection contre un allèle létal récessif", kind="application", difficulty=3, duration=20,
             statement="""
Les individus aa meurent avant de se reproduire. Dans ce cas, la fréquence de a après n générations est
qₙ = q₀ / (1 + n·q₀).

1. Avec q₀ = 0,5, calculez q après 1, 2 et 10 générations.
2. Combien de générations faut-il pour que q passe de 0,5 à 0,01 ?
3. Pourquoi la sélection n'élimine-t-elle jamais complètement l'allèle a ?
""",
             correction="""
1. q₁ = 0,5/1,5 ≈ **0,333** ; q₂ = 0,5/2 = **0,25** ; q₁₀ = 0,5/6 ≈ **0,083**.
2. 0,01 = 0,5/(1 + 0,5n) → 1 + 0,5n = 50 → **n = 98 générations**.
3. Quand a devient rare, il se trouve presque uniquement **chez les hétérozygotes** Aa, qui ne sont pas éliminés :
   la sélection devient de plus en plus lente.
"""),
        dict(slug="ex10-c10-phalene", title="La phalène du bouleau et la pollution", kind="document", difficulty=2, duration=25,
             statement="""
Près de Manchester, la forme sombre (carbonaria) de la phalène du bouleau (*Biston betularia*) représentait environ
1 % de la population vers 1848 et environ 98 % vers 1895. Les troncs, autrefois couverts de lichens clairs, étaient
noircis par la suie. Après les lois sur l'air propre (années 1950-1960), la forme sombre est redevenue rare.
Des lâchers-recaptures montrent que les oiseaux capturent surtout les papillons les plus visibles sur les troncs.

1. Décrivez l'évolution de la fréquence de la forme sombre.
2. Expliquez cette évolution par le mécanisme de la sélection naturelle.
3. La pollution a-t-elle provoqué l'apparition de l'allèle « sombre » ? Justifiez.
""",
             correction="""
1. Forte **augmentation** pendant l'industrialisation (1 % → 98 % en ~50 ans), puis **diminution** après la baisse
   de la pollution.
2. Sur des troncs noircis, les papillons sombres sont moins vus par les oiseaux, survivent et se reproduisent plus :
   l'allèle sombre est transmis à plus de descendants et sa fréquence augmente (**sélection naturelle** par
   prédation). Quand les troncs redeviennent clairs, l'avantage s'inverse.
3. Non : l'allèle existait déjà (1 % en 1848), il est apparu par **mutation**, au hasard. Le milieu ne crée pas
   les variations, il **trie** celles qui existent.
"""),
    ],
    "c11-espece": [
        dict(slug="ex10-c11-mulet", title="Cheval, âne et mulet : le critère d'interfécondité", kind="document", difficulty=2, duration=20,
             statement="""
Le croisement d'une jument (2n = 64) et d'un âne (2n = 62) donne un mulet, viable mais stérile.

1. Calculez le nombre de chromosomes du mulet.
2. Expliquez sa stérilité en vous appuyant sur le déroulement de la méiose.
3. Le cheval et l'âne appartiennent-ils à la même espèce ? Justifiez à l'aide d'une définition de l'espèce.
""",
             correction="""
1. Gamète de la jument : n = 32 ; gamète de l'âne : n = 31 → mulet : **2n = 63**.
2. Les chromosomes du cheval et de l'âne ne sont pas tous homologues et leur nombre est impair : en **prophase I**,
   ils ne peuvent pas s'apparier correctement, la méiose échoue et produit peu ou pas de gamètes viables.
3. **Non** : une espèce est un ensemble d'individus qui peuvent se reproduire entre eux et donner une
   **descendance fertile**. Le mulet est stérile : cheval et âne sont deux espèces différentes.
"""),
        dict(slug="ex10-c11-isolements", title="Classer les mécanismes d'isolement reproductif", kind="application", difficulty=2, duration=15,
             statement="""
Classez chaque situation en isolement **prézygotique** ou **postzygotique**, et nommez le type d'isolement :
a. Deux espèces de grenouilles se reproduisent l'une en mars, l'autre en juin.
b. Les chants nuptiaux de deux espèces d'oiseaux proches sont différents.
c. Les pièces génitales de deux espèces d'insectes sont incompatibles.
d. Les hybrides de deux espèces de coton meurent avant d'atteindre l'âge adulte.
e. Le mulet est stérile.
""",
             correction="""
a. Prézygotique — isolement **temporel** (saisonnier).
b. Prézygotique — isolement **comportemental** (éthologique).
c. Prézygotique — isolement **mécanique**.
d. Postzygotique — **non-viabilité** des hybrides.
e. Postzygotique — **stérilité** des hybrides.
"""),
        dict(slug="ex10-c11-speciation", title="Spéciation géographique : les écureuils du Grand Canyon", kind="document", difficulty=2, duration=20,
             statement="""
Deux populations d'écureuils vivent de part et d'autre du Grand Canyon (États-Unis). Le canyon, profond et aride,
empêche tout passage. Les deux populations sont très semblables, mais diffèrent par la couleur du ventre et de la
queue. On pense qu'elles descendent d'une même population ancestrale.

1. Quel événement a séparé les deux populations ?
2. Expliquez comment les différences ont pu apparaître et s'accumuler.
3. Que faudrait-il vérifier pour affirmer qu'il s'agit de deux espèces ?
""",
             correction="""
1. Une **barrière géographique** (le creusement du canyon) a coupé la population ancestrale en deux : c'est
   l'**isolement géographique**.
2. Sans échanges de gènes, chaque population évolue séparément : **mutations** différentes, **dérive génétique**
   et **sélection naturelle** propres à chaque milieu → les pools génétiques divergent (spéciation allopatrique).
3. Il faut vérifier l'**isolement reproductif** : si on les met en contact, peuvent-elles encore se croiser et
   donner une descendance fertile ? Si non, ce sont deux espèces.
"""),
    ],
    # ------------------------------------------------------------------ U5 — immunologie
    "c12-soi-non-soi": [
        dict(slug="ex10-c12-transfusion", title="Groupes sanguins ABO et transfusion", kind="application", difficulty=1, duration=15,
             statement="""
1. Complétez : pour chaque groupe (A, B, AB, O), indiquez les antigènes portés par les hématies et les anticorps
   présents dans le plasma.
2. Une personne de groupe B peut-elle recevoir du sang A ? du sang O ? Justifiez.
3. Pourquoi dit-on que O⁻ est « donneur universel » et AB⁺ « receveur universel » ?
""",
             correction="""
1. A : antigène A, anticorps anti-B. B : antigène B, anticorps anti-A. AB : antigènes A et B, aucun anticorps.
   O : aucun antigène, anticorps anti-A et anti-B.
2. B reçoit A : **non**, ses anti-A agglutineraient les hématies A. B reçoit O : **oui**, les hématies O ne portent
   ni A ni B.
3. Les hématies **O⁻** ne portent ni A, ni B, ni D (Rhésus) : aucune agglutination chez le receveur.
   **AB⁺** n'a ni anti-A, ni anti-B, et étant Rh⁺ il ne fabrique pas d'anti-D : il peut recevoir de tous les
   groupes (en pratique, on transfuse en priorité du sang isogroupe).
"""),
        dict(slug="ex10-c12-greffes", title="Greffes de peau chez la souris", kind="document", difficulty=2, duration=20,
             statement="""
| Greffe | Résultat |
|---|---|
| Souris A reçoit sa propre peau | acceptée |
| Souris A reçoit la peau d'une souris A' de la même lignée pure | acceptée |
| Souris A reçoit la peau d'une souris B (autre lignée) | rejetée en 10 jours |
| Même souris A, 2ᵉ greffe de peau B un mois après | rejetée en 6 jours |

1. Pourquoi la greffe A' est-elle acceptée ?
2. Quelles molécules sont responsables du rejet de la greffe B ?
3. Expliquez le rejet plus rapide de la 2ᵉ greffe.
""",
             correction="""
1. Les souris d'une lignée pure sont génétiquement identiques : elles ont les **mêmes molécules du CMH**
   (marqueurs du soi). La greffe est reconnue comme du **soi**.
2. Les **molécules du CMH** (HLA chez l'humain) de la lignée B sont différentes : le greffon est reconnu comme du
   **non-soi**.
3. La 1ʳᵉ greffe a créé des **lymphocytes mémoire** spécifiques des antigènes B : la 2ᵉ réponse est plus rapide et
   plus forte (**mémoire immunitaire**).
"""),
        dict(slug="ex10-c12-rhesus", title="Incompatibilité Rhésus mère-enfant", kind="application", difficulty=2, duration=15,
             statement="""
Une femme Rh⁻ attend son deuxième enfant, Rh⁺ comme le premier. Lors du premier accouchement, des hématies du bébé
sont passées dans le sang de la mère.

1. Quelle réaction a eu lieu chez la mère après le premier accouchement ?
2. Quel risque court le deuxième enfant ? Expliquez.
3. Quelle prévention propose-t-on après le premier accouchement ?
""",
             correction="""
1. Les hématies Rh⁺ portent l'antigène D, étranger pour la mère : elle a fabriqué des **anticorps anti-D** et des
   cellules mémoire (immunisation).
2. Les anti-D (IgG) **traversent le placenta** et détruisent les hématies du 2ᵉ fœtus Rh⁺ : anémie, ictère
   (**maladie hémolytique du nouveau-né**).
3. Injecter à la mère, dans les 72 h après l'accouchement, des **anticorps anti-D** : ils détruisent les hématies
   fœtales avant que son système immunitaire ne réagisse, ce qui empêche l'immunisation.
"""),
    ],
    "c13-moyens-defense": [
        dict(slug="ex10-c13-reponses", title="Réponse primaire et réponse secondaire", kind="graphique", difficulty=1, duration=20,
             statement="""
On injecte un antigène à un lapin au jour 0, puis le même antigène au jour 30. Concentration d'anticorps
(unités arbitraires) :
- jours 0 à 5 : 0 ; maximum de 10 vers le jour 14 ; retour à 2 au jour 30 ;
- après la 2ᵉ injection : anticorps dès le jour 32, maximum de 100 vers le jour 37.

1. Comparez les deux réponses (délai, intensité).
2. Expliquez la différence.
3. Montrez que ce graphique explique le principe de la vaccination et des rappels.
""",
             correction="""
1. Réponse secondaire : **plus rapide** (2 jours de délai contre ~5), **plus intense** (×10) et plus durable.
2. La 1ʳᵉ injection a produit, en plus des plasmocytes, des **lymphocytes B (et T) mémoire** spécifiques et
   nombreux. Au 2ᵉ contact, ils se multiplient et se différencient très vite.
3. Le **vaccin** (antigène rendu inoffensif) provoque une réponse primaire et forme des cellules mémoire ; en cas
   d'infection réelle, la réponse secondaire élimine le microbe avant la maladie. Les **rappels** augmentent et
   prolongent cette mémoire.
"""),
        dict(slug="ex10-c13-cooperation", title="Coopération entre lymphocytes B et T", kind="document", difficulty=3, duration=25,
             statement="""
Des souris sont irradiées (plus de lymphocytes), puis reçoivent des lymphocytes d'une souris de la même lignée et
un antigène (hématies de mouton, HM). On mesure la production d'anticorps anti-HM :

| Souris irradiée + | Anticorps anti-HM |
|---|---|
| HM seul | non |
| LB + HM | non |
| LT + HM | non |
| LB + LT + HM | oui |

1. Quelles cellules produisent les anticorps ? Justifiez.
2. Que montre le dernier résultat ?
3. Quel type de LT intervient, et comment ?
""",
             correction="""
1. Les anticorps viennent des **LB** (différenciés en **plasmocytes**), mais les LB seuls ne suffisent pas.
2. La production d'anticorps exige une **coopération** entre LB et LT.
3. Les **LT4 (auxiliaires, CD4)** reconnaissent l'antigène présenté par le CMH II, s'activent et sécrètent des
   **interleukines** (dont l'IL-2) qui stimulent la multiplication et la différenciation des LB sélectionnés en
   plasmocytes.
"""),
        dict(slug="ex10-c13-ltc", title="Les LTc reconnaissent l'antigène et le CMH", kind="document", difficulty=3, duration=25,
             statement="""
Des LTc sont prélevés chez une souris de lignée A infectée par le virus X. On les met en présence de cellules
cibles marquées au chrome radioactif (sa libération indique la lyse) :

| Cellules cibles | Lyse |
|---|---|
| lignée A infectées par X | oui |
| lignée A infectées par Y | non |
| lignée A non infectées | non |
| lignée B infectées par X | non |

1. Que montrent les lignes 1 et 2 ?
2. Que montre la ligne 4 ?
3. Concluez sur la reconnaissance des cellules cibles par les LTc et expliquez la lyse.
""",
             correction="""
1. Les LTc ne détruisent que les cellules infectées par **X** : leur action est **spécifique** de l'antigène.
2. Des cellules infectées par X mais d'une autre lignée (CMH différent) ne sont pas détruites : le LTc doit aussi
   reconnaître le **CMH du soi**.
3. **Double reconnaissance** : le récepteur du LTc (TCR) reconnaît un peptide viral **présenté par une molécule du
   CMH I** du soi. Le LTc libère alors de la **perforine** (pores dans la membrane) et des enzymes (granzymes) qui
   provoquent la mort de la cellule infectée.
"""),
    ],
    "c14-dysfonctionnements-aide": [
        dict(slug="ex10-c14-vih", title="Évolution de l'infection par le VIH", kind="graphique", difficulty=2, duration=25,
             statement="""
Chez une personne infectée non traitée :
- semaines 0 à 12 : la charge virale monte très haut puis redescend ; LT4 de 1 000 à 600 /mm³ ; apparition
  d'anticorps anti-VIH (séropositivité) ;
- années 1 à 8 : charge virale faible mais en hausse lente ; LT4 qui diminuent lentement jusqu'à 200 /mm³ ;
- au-delà : charge virale très élevée ; LT4 < 200 /mm³ ; infections opportunistes (tuberculose, pneumonie…).

1. Nommez les trois phases.
2. Pourquoi la baisse des LT4 affaiblit-elle toute l'immunité adaptative ?
3. Expliquez l'apparition des maladies opportunistes.
""",
             correction="""
1. **Primo-infection** ; phase **asymptomatique** (séropositif sans symptômes) ; phase **SIDA**.
2. Le VIH infecte et détruit les **LT4**, qui sont au centre de la réponse : sans leurs interleukines, ni les LB
   (anticorps) ni les LT8 (LTc) ne sont activés correctement.
3. Sous 200 LT4/mm³, l'organisme ne contrôle plus des microbes habituellement **inoffensifs** pour une personne en
   bonne santé : ils provoquent des maladies graves (**infections opportunistes**).
"""),
        dict(slug="ex10-c14-allergie", title="Mécanisme de l'allergie au pollen", kind="document", difficulty=2, duration=20,
             statement="""
Au premier contact avec le pollen, une personne n'a aucun symptôme, mais elle produit des IgE qui se fixent sur des
mastocytes. Au contact suivant : éternuements, yeux qui coulent, gonflement des muqueuses dans les minutes qui suivent.
Les mastocytes libèrent alors de l'histamine.

1. Comment appelle-t-on le premier contact ?
2. Expliquez la réaction au deuxième contact.
3. Pourquoi les antihistaminiques soulagent-ils les symptômes ?
""",
             correction="""
1. La **sensibilisation** : production d'**IgE** spécifiques de l'allergène, qui se fixent sur les mastocytes.
2. L'allergène se lie aux IgE fixées sur les mastocytes, ce qui provoque leur **dégranulation** : libération
   d'**histamine** (vasodilatation, perméabilité des vaisseaux, sécrétions) → symptômes rapides
   (**hypersensibilité immédiate**).
3. Ils **bloquent les récepteurs de l'histamine** : l'histamine libérée n'agit plus sur les cellules cibles.
"""),
        dict(slug="ex10-c14-serotherapie", title="Vaccination ou sérothérapie ?", kind="application", difficulty=2, duration=15,
             statement="""
Un ouvrier non vacciné se blesse profondément avec un outil rouillé. On craint le tétanos.

1. Comparez vaccination et sérothérapie (contenu injecté, délai d'action, durée de protection, type d'immunité).
2. Que faut-il injecter à cet ouvrier tout de suite ? Justifiez.
3. Pourquoi lui proposer aussi un vaccin ?
""",
             correction="""
1. **Vaccin** : antigène inoffensif (anatoxine) → réponse de l'organisme lui-même, action **lente** (semaines),
   protection **durable** (mémoire) : immunité **active**. **Sérum** : anticorps déjà fabriqués → action
   **immédiate**, protection **courte** (quelques semaines), sans mémoire : immunité **passive**.
2. Le **sérum antitétanique** (anticorps) : il neutralise tout de suite la toxine, alors qu'un vaccin agirait trop tard.
3. Le **vaccin** construit une protection durable pour l'avenir (avec des rappels). Les deux peuvent être injectés
   le même jour à des endroits différents.
"""),
    ],
    # ------------------------------------------------------------------ U6 — géologie
    "c15-chaines-recentes": [
        dict(slug="ex10-c15-benioff", title="Foyers sismiques et plan de Wadati-Benioff", kind="graphique", difficulty=2, duration=25,
             statement="""
Sous les Andes, on relève la profondeur des foyers sismiques en fonction de leur distance à la fosse océanique :

| Distance à la fosse (km) | 0 | 100 | 200 | 300 | 400 |
|---|---|---|---|---|---|
| Profondeur (km) | 10 | 70 | 130 | 190 | 250 |

1. Tracez le graphique (profondeur vers le bas) et décrivez la répartition des foyers.
2. Calculez l'angle approximatif du plan formé par les foyers.
3. Interprétez ce plan. Quel type de limite de plaques est-ce ?
""",
             correction="""
1. Les foyers sont alignés sur un **plan incliné** qui s'enfonce sous le continent : plus on s'éloigne de la fosse,
   plus ils sont profonds.
2. Pente = (250 − 10)/400 = 0,6 → angle ≈ arctan(0,6) ≈ **31°**.
3. C'est le **plan de Wadati-Benioff** : il marque la lithosphère océanique (plaque Nazca) qui plonge sous la plaque
   sud-américaine. Limite **convergente** avec **subduction** ; les séismes naissent des frottements et des
   cassures dans la plaque plongeante, froide et rigide.
"""),
        dict(slug="ex10-c15-ophiolites", title="Les ophiolites : un ancien océan dans une chaîne", kind="document", difficulty=2, duration=20,
             statement="""
Dans certaines chaînes de montagnes (Alpes, Oman), on trouve, de bas en haut, la série suivante :
péridotites → gabbros → filons de dolérite (basalte) verticaux → basaltes en coussins (pillow-lavas) → radiolarites
(sédiments marins profonds).

1. À quoi correspond cette série ? Justifiez par la comparaison avec la structure d'une lithosphère océanique.
2. Que signifie la présence de basaltes en coussins et de radiolarites ?
3. Comment ces roches ont-elles pu se retrouver dans une chaîne de montagnes ?
""",
             correction="""
1. C'est un **complexe ophiolitique** : un fragment de **lithosphère océanique** (manteau péridotitique, croûte
   gabbroïque et basaltique, couverture sédimentaire), avec le même ordre que sous les océans actuels.
2. Les **pillow-lavas** se forment quand la lave se refroidit **sous l'eau** ; les **radiolarites** sont des
   sédiments de **mer profonde**. Un océan existait donc à cet endroit.
3. Lors de la fermeture de l'océan, un morceau de lithosphère océanique a été **charrié sur le continent**
   (**obduction**), puis intégré dans la chaîne au moment de la **collision**.
"""),
        dict(slug="ex10-c15-collision", title="Indices de raccourcissement dans une chaîne de collision", kind="schema", difficulty=2, duration=20,
             statement="""
Observations dans l'Himalaya :
- couches plissées et failles inverses ;
- grandes nappes de charriage, où des terrains anciens reposent sur des terrains plus récents ;
- épaisseur de la croûte continentale d'environ 70 km sous la chaîne (contre 30 à 35 km ailleurs).

1. Pour chaque observation, dites ce qu'elle indique.
2. Dessinez schématiquement une faille inverse et un pli, en indiquant le sens des contraintes.
3. Expliquez l'épaississement de la croûte et la formation de la racine crustale.
""",
             correction="""
1. Plis et failles inverses : **compression** et **raccourcissement**. Nappes de charriage (superposition anormale) :
   grands déplacements horizontaux, empilement d'écailles. Croûte de 70 km : **épaississement crustal**.
2. Faille inverse : le compartiment supérieur **monte** le long du plan de faille, contraintes **convergentes** ;
   pli : couches courbées sous l'effet de forces horizontales opposées.
3. Après la subduction de l'océan, les deux continents (Inde et Asie), trop légers pour s'enfoncer, entrent en
   **collision** : la croûte se raccourcit, se plisse, s'empile en écailles et s'épaissit, en surface (relief) et
   en profondeur (**racine crustale**, qui équilibre le relief).
"""),
    ],
    "c16-metamorphisme": [
        dict(slug="ex10-c16-al2sio5", title="Andalousite, disthène, sillimanite : lire un diagramme P-T", kind="graphique", difficulty=2, duration=25,
             statement="""
Les trois minéraux de formule Al₂SiO₅ sont stables dans trois domaines de pression (P) et de température (T) qui se
rencontrent en un point triple (environ 500 °C et 0,4 GPa) :
- andalousite : basses pressions ;
- disthène (kyanite) : hautes pressions ;
- sillimanite : hautes températures.

1. Pourquoi dit-on que ces minéraux sont des polymorphes ?
2. Une roche contient du disthène. Dans quel contexte géodynamique s'est-elle probablement formée ?
3. Dans une autre roche, l'andalousite est remplacée par de la sillimanite. Quel changement de conditions cela
   indique-t-il ?
4. Pourquoi ces minéraux sont-ils utiles aux géologues ?
""",
             correction="""
1. Ils ont la **même composition chimique** (Al₂SiO₅) mais des **structures cristallines différentes**, chacune
   stable dans un domaine P-T.
2. Disthène = **forte pression** pour une température modérée : enfouissement profond, en zone de **subduction**
   ou dans une chaîne de **collision**.
3. Passage andalousite → sillimanite : **augmentation de la température** (à pression faible ou moyenne), par
   exemple près d'une intrusion de magma.
4. Ce sont des **minéraux indicateurs** : ils permettent de reconstituer les conditions P-T subies par la roche,
   donc son histoire.
"""),
        dict(slug="ex10-c16-aureole", title="Métamorphisme de contact autour d'un granite", kind="document", difficulty=2, duration=20,
             statement="""
Autour d'un massif de granite, des argiles sont transformées en roches dures (cornéennes) sur une bande de quelques
centaines de mètres. En s'éloignant du granite, on trouve successivement : sillimanite, puis andalousite, puis des
schistes tachetés, puis des argiles non transformées.

1. Comment appelle-t-on cette bande de roches transformées ?
2. Quel facteur du métamorphisme varie ici ? Justifiez par la succession des minéraux.
3. Comparez ce métamorphisme avec le métamorphisme des zones de subduction.
""",
             correction="""
1. Une **auréole de métamorphisme de contact**.
2. La **température** : maximale au contact du magma chaud (sillimanite, minéral de haute température), elle
   diminue en s'éloignant (andalousite, puis schistes peu transformés). La pression est faible (faible profondeur).
3. Contact : **haute T, basse P**, sur une zone **étroite** autour de l'intrusion. Subduction : **haute P, basse
   T** (gradient géothermique faible), sur de **grandes étendues** (schistes bleus, éclogites).
"""),
        dict(slug="ex10-c16-subduction", title="Des schistes bleus aux éclogites", kind="application", difficulty=3, duration=20,
             statement="""
Dans une chaîne, on trouve des métagabbros d'origine océanique :
- roche A : glaucophane (amphibole bleue) + plagioclase ;
- roche B : grenat + jadéite/omphacite (pyroxène), sans plagioclase (faciès éclogite).

1. Classez A et B selon la profondeur atteinte. Justifiez.
2. Quel est le gradient géothermique de ce contexte (fort ou faible) ? Expliquez-le.
3. Pourquoi ces transformations s'accompagnent-elles d'une perte d'eau, et quelle est sa conséquence pour le
   manteau situé au-dessus ?
""",
             correction="""
1. A (**schistes bleus**) puis B (**éclogites**) : la disparition du plagioclase et l'apparition de grenat et de
   jadéite indiquent une **pression plus forte**, donc une profondeur plus grande pour B.
2. **Gradient faible** : la plaque océanique froide plonge vite, la pression augmente beaucoup plus vite que la
   température (HP-BT).
3. Les minéraux hydratés (amphiboles…) sont remplacés par des minéraux **anhydres** : l'eau libérée monte dans le
   **manteau** au-dessus de la plaque, abaisse sa température de fusion et provoque une **fusion partielle** →
   magmatisme des zones de subduction (andésites, granitoïdes).
"""),
    ],
    "c17-granitisation": [
        dict(slug="ex10-c17-anatexie", title="Fusion partielle de la croûte : lire un diagramme", kind="graphique", difficulty=2, duration=20,
             statement="""
Un diagramme P-T montre :
- le solidus du granite **hydraté** : environ 650-700 °C, presque vertical entre 0,3 et 1 GPa ;
- le solidus du granite **sec** : environ 950 °C à 0,5 GPa ;
- un géotherme de croûte épaissie (chaîne de collision) qui atteint 700 °C vers 0,8 GPa (environ 30 km).

1. Définissez le solidus.
2. La croûte épaissie peut-elle fondre partiellement ? Dans quelles conditions ?
3. Quel est le rôle de l'eau ?
""",
             correction="""
1. Le **solidus** est la courbe au-delà de laquelle une roche commence à fondre (début de **fusion partielle**).
2. Le géotherme atteint ~700 °C à 0,8 GPa : il **dépasse le solidus du granite hydraté** (650-700 °C) mais pas celui
   du granite sec (950 °C). La croûte peut donc fondre partiellement **si elle contient de l'eau** : c'est
   l'**anatexie**.
3. L'eau **abaisse la température de fusion** des roches de près de 300 °C.
"""),
        dict(slug="ex10-c17-migmatites", title="Les migmatites : roches à moitié fondues", kind="document", difficulty=2, duration=20,
             statement="""
Une migmatite montre des bandes claires (quartz + feldspaths, structure grenue de granite) et des bandes sombres
(biotite, minéraux ferromagnésiens, foliation de gneiss).

1. À quoi correspondent les parties claires et les parties sombres ?
2. Pourquoi la migmatite est-elle une roche de transition entre le métamorphisme et le magmatisme ?
3. Placez dans l'ordre : granite d'anatexie, gneiss, migmatite, micaschiste. Justifiez.
""",
             correction="""
1. Parties claires (**leucosome**) : **liquide de fusion** cristallisé, de composition granitique (quartz,
   feldspaths, qui fondent en premier). Parties sombres (**mélanosome**) : **résidu** non fondu, riche en minéraux
   ferromagnésiens.
2. Elle montre à la fois des structures **métamorphiques** (foliation) et des parties **magmatiques** (fondues) :
   c'est le stade où la roche métamorphique **commence à fondre**.
3. **Micaschiste → gneiss → migmatite → granite d'anatexie** : augmentation du métamorphisme (température), jusqu'à
   la fusion partielle puis au regroupement du liquide en massif granitique.
"""),
        dict(slug="ex10-c17-types-granite", title="Granite d'anatexie ou granite intrusif ?", kind="document", difficulty=3, duration=20,
             statement="""
Massif 1 : passage progressif vers des migmatites puis des gneiss ; pas de limite nette ; pas d'auréole de contact.
Massif 2 : contact net et franc avec des schistes peu métamorphiques ; auréole de contact (cornéennes, andalousite)
dans l'encaissant ; enclaves de roches encaissantes dans le granite.

1. Identifiez le type de chaque massif. Justifiez.
2. Expliquez l'origine du massif 2 (d'où vient son magma ?).
3. Pourquoi le massif 2 provoque-t-il un métamorphisme de contact, et pas le massif 1 ?
""",
             correction="""
1. Massif 1 : **granite d'anatexie** (autochtone), formé sur place par fusion de la croûte, d'où le passage
   progressif aux migmatites. Massif 2 : **granite intrusif** (allochtone), mis en place dans des roches plus froides.
2. Le magma du massif 2 vient de la **fusion partielle en profondeur** (anatexie) ; moins dense, il est **monté**
   et s'est mis en place plus haut dans la croûte, en arrachant des enclaves.
3. Le magma intrusif, **plus chaud que l'encaissant**, l'a chauffé (métamorphisme de contact, haute T et basse P).
   Le granite d'anatexie se forme dans des roches **déjà à la même température**, sans contraste thermique.
"""),
    ],
}
