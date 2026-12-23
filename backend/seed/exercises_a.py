"""v10 — exercices supplémentaires (unités 1 à 3), 3 par chapitre, avec correction détaillée.

Exercices d'entraînement « type BAC » rédigés par IA à partir du programme : ce ne sont PAS des
sujets ni des corrigés officiels. Ils sont enregistrés origin="ai_draft", verified=False.
"""

EXERCISES = {
    # ------------------------------------------------------------------ U1 — énergie
    "c1-liberation-energie": [
        dict(slug="ex10-c1-levure-o2", title="Levures : consommation de dioxygène et mitochondries", kind="graphique", difficulty=1, duration=20,
             statement="""
On place une suspension de levures dans un bioréacteur et on mesure la concentration du milieu en O₂ (mg·L⁻¹) :
- de t = 0 à 2 min : 8 mg·L⁻¹, stable ;
- à t = 2 min, on ajoute du glucose : la concentration diminue régulièrement jusqu'à 2 mg·L⁻¹ à t = 8 min ;
- à t = 8 min, on ajoute du cyanure (inhibiteur de la chaîne respiratoire) : la concentration reste à 2 mg·L⁻¹.

1. Décrivez l'évolution de la concentration en O₂.
2. Expliquez l'effet de l'ajout de glucose.
3. Expliquez l'effet du cyanure et déduisez le lieu de la consommation de O₂ dans la cellule.
""",
             correction="""
1. Avant le glucose : O₂ stable (pas de consommation notable). Après le glucose : baisse régulière de 8 à 2 mg·L⁻¹
   en 6 min, soit 1 mg·L⁻¹·min⁻¹. Après le cyanure : plus aucune baisse.
2. Le glucose est le métabolite oxydé par la **respiration cellulaire** : C₆H₁₂O₆ + 6 O₂ → 6 CO₂ + 6 H₂O + énergie.
   Les levures consomment donc du O₂ en présence de glucose.
3. Le cyanure bloque la **chaîne respiratoire** située dans la **membrane interne des mitochondries** :
   l'O₂, accepteur final des électrons, n'est plus réduit en H₂O. La consommation de O₂ a donc lieu
   **dans la mitochondrie**, au niveau de la chaîne respiratoire.
"""),
        dict(slug="ex10-c1-rendement", title="Rendement énergétique : respiration et fermentation", kind="application", difficulty=2, duration=15,
             statement="""
Données : l'oxydation complète d'une mole de glucose libère 2 860 kJ ; l'hydrolyse d'une mole d'ATP libère 30,5 kJ.
La respiration produit 38 ATP par glucose ; la fermentation alcoolique en produit 2.

1. Calculez le rendement énergétique de la respiration puis celui de la fermentation.
2. Sous quelle forme est perdue l'énergie non convertie en ATP ?
3. Expliquez pourquoi la fermentation a un rendement aussi faible.
""",
             correction="""
1. Respiration : 38 × 30,5 = 1 159 kJ → rendement = 1 159 / 2 860 × 100 ≈ **40,5 %**.
   Fermentation : 2 × 30,5 = 61 kJ → 61 / 2 860 × 100 ≈ **2,1 %**.
2. Le reste est dissipé sous forme de **chaleur** (et, pour la fermentation, reste surtout dans l'éthanol).
3. La fermentation s'arrête après la **glycolyse** (2 ATP) : le pyruvate est réduit en éthanol + CO₂ sans passer
   par le cycle de Krebs ni la chaîne respiratoire. L'éthanol est une molécule encore riche en énergie :
   l'oxydation du glucose est **incomplète**.
"""),
        dict(slug="ex10-c1-fractions", title="Fractionnement des mitochondries", kind="document", difficulty=3, duration=25,
             statement="""
On sépare les constituants de mitochondries et on teste chaque fraction :

| Fraction | Substances ajoutées | Résultats |
|---|---|---|
| Matrice seule | pyruvate | dégagement de CO₂, production de NADH,H⁺ ; pas de consommation de O₂ |
| Vésicules de membrane interne (sphères pédonculées vers l'extérieur) | NADH,H⁺ + O₂ + ADP + Pi | consommation de O₂, production d'ATP |
| Même vésicules, sphères pédonculées détachées | NADH,H⁺ + O₂ + ADP + Pi | consommation de O₂, pas d'ATP |

1. Que montre l'expérience sur la matrice ?
2. Quel rôle joue la membrane interne ?
3. Quel est le rôle des sphères pédonculées (ATP synthases) ?
4. Construisez un schéma bilan de la respiration dans la mitochondrie.
""",
             correction="""
1. Dans la matrice, le pyruvate est **décarboxylé et oxydé** (formation d'acétyl-CoA puis **cycle de Krebs**) :
   CO₂ libéré et transporteurs réduits (NADH,H⁺, FADH₂) formés ; ces réactions ne consomment pas O₂.
2. La membrane interne porte la **chaîne respiratoire** : elle réoxyde NADH,H⁺ en NAD⁺ et transfère les électrons
   jusqu'au O₂ (réduit en H₂O). Ce transfert pompe des H⁺ vers l'espace intermembranaire.
3. Sans sphères pédonculées, O₂ est consommé mais l'ATP n'est plus produit : les **ATP synthases** utilisent
   le retour des H⁺ (gradient de protons) pour **phosphoryler l'ADP en ATP** (phosphorylation oxydative).
4. Schéma attendu : glycolyse (hyaloplasme) → pyruvate → matrice (Krebs : CO₂ + NADH,H⁺ + FADH₂) →
   membrane interne (chaîne respiratoire, O₂ → H₂O, pompage de H⁺) → ATP synthase (ADP + Pi → ATP).
"""),
    ],
    "c2-muscle": [
        dict(slug="ex10-c2-phosphocreatine", title="ATP et phosphocréatine pendant la contraction", kind="graphique", difficulty=2, duration=20,
             statement="""
On fait contracter un muscle isolé de grenouille et on dose l'ATP et la phosphocréatine (PC), en µmol·g⁻¹ :

| | Repos | Après 20 contractions |
|---|---|---|
| Muscle normal : ATP | 1,25 | 1,25 |
| Muscle normal : PC | 4,0 | 2,6 |
| Muscle traité au DNFB (bloque la créatine kinase) : ATP | 1,25 | 0,85 |
| Muscle traité au DNFB : PC | 4,0 | 4,0 |

1. Comparez l'évolution de l'ATP et de la PC dans le muscle normal.
2. Que montrent les résultats du muscle traité au DNFB ?
3. Écrivez la réaction qui explique ces résultats et précisez son intérêt.
""",
             correction="""
1. Muscle normal : l'ATP reste constant (1,25) alors que la PC baisse (4,0 → 2,6).
2. Si la créatine kinase est bloquée, la PC n'est plus utilisée et l'ATP diminue (1,25 → 0,85) :
   la contraction **consomme de l'ATP**, et c'est la PC qui le **régénère** dans le muscle normal.
3. **PC + ADP → C (créatine) + ATP** (créatine kinase). C'est une voie **rapide** et **anaérobie** qui maintient
   la concentration d'ATP pendant les premières secondes d'un effort, avant que la respiration et la
   fermentation lactique ne prennent le relais.
"""),
        dict(slug="ex10-c2-sarcomere", title="Mesures sur un sarcomère", kind="schema", difficulty=2, duration=20,
             statement="""
Des électronographies donnent, pour un même sarcomère :
- au repos : longueur du sarcomère 2,4 µm, bande sombre A 1,6 µm, zone H 0,6 µm ;
- contracté : longueur 2,0 µm, bande A 1,6 µm, zone H 0,2 µm.

1. Calculez la longueur de chaque demi-bande claire I au repos et après contraction.
2. Quelles structures gardent une longueur constante ? Lesquelles raccourcissent ?
3. Montrez que ces mesures s'expliquent par le glissement des filaments, et non par leur raccourcissement.
4. Dessinez un sarcomère au repos puis contracté (stries Z, actine, myosine, bandes A et I, zone H).
""",
             correction="""
1. Bande I totale = sarcomère − bande A. Repos : 2,4 − 1,6 = 0,8 µm, soit **0,4 µm par demi-bande**.
   Contracté : 2,0 − 1,6 = 0,4 µm, soit **0,2 µm par demi-bande**.
2. **Constante** : la bande A (longueur des filaments de myosine). **Raccourcissent** : le sarcomère,
   les bandes I et la zone H.
3. La bande A étant constante, la myosine ne raccourcit pas ; la bande I et la zone H diminuent de la même
   quantité totale (0,4 µm) : les filaments d'**actine glissent** entre les filaments de myosine vers le centre
   du sarcomère, ce qui rapproche les stries Z.
4. Schéma : stries Z aux extrémités, actine fixée aux stries Z, myosine au centre (bande A), zone H = myosine
   seule ; à la contraction, chevauchement accru actine-myosine.
"""),
        dict(slug="ex10-c2-calcium", title="Rôle du calcium et de l'ATP dans la contraction", kind="document", difficulty=3, duration=25,
             statement="""
On utilise des fibres musculaires « pelées » (sans membrane) placées dans différents milieux :

| Milieu | Résultat |
|---|---|
| ATP sans Ca²⁺ | fibre relâchée |
| ATP + Ca²⁺ | contraction |
| Ca²⁺ sans ATP | fibre bloquée contractée (rigidité) |

1. Déduisez le rôle du Ca²⁺.
2. Déduisez le rôle de l'ATP, en expliquant la rigidité observée sans ATP.
3. D'où vient le Ca²⁺ dans une fibre intacte, et qu'est-ce qui déclenche sa libération ?
""",
             correction="""
1. Sans Ca²⁺, pas de contraction même avec de l'ATP : le Ca²⁺ est **nécessaire au déclenchement**. Il se fixe
   sur la troponine, ce qui déplace la tropomyosine et **libère les sites de fixation de la myosine sur l'actine**.
2. L'ATP fournit l'énergie du **pivotement des têtes de myosine** et permet surtout leur **détachement** de l'actine.
   Sans ATP, les têtes restent liées à l'actine : la fibre reste bloquée (comme la rigidité cadavérique).
3. Le Ca²⁺ est stocké dans le **réticulum sarcoplasmique**. Il est libéré quand un **potentiel d'action**
   musculaire (déclenché par le message nerveux à la plaque motrice) se propage le long de la membrane et des
   tubules T ; il est ensuite repompé activement (avec consommation d'ATP), ce qui permet le relâchement.
"""),
    ],
    # ------------------------------------------------------------------ U2 — information génétique
    "c3-notion-information-genetique": [
        dict(slug="ex10-c3-avery", title="Griffith et Avery : la nature du principe transformant", kind="document", difficulty=2, duration=25,
             statement="""
Pneumocoques : souche S (capsulée, mortelle) et souche R (non capsulée, inoffensive).

Griffith (1928) : souris + S tués par la chaleur → survit ; souris + R vivants → survit ;
souris + R vivants + S tués → **meurt**, et on retrouve des S vivants dans son sang.

Avery (1944) : on ajoute à des R vivants un extrait de S tués traité par différentes enzymes :

| Extrait traité par | Bactéries S obtenues ? |
|---|---|
| rien | oui |
| protéase | oui |
| ribonucléase (détruit l'ARN) | oui |
| désoxyribonucléase (détruit l'ADN) | non |

1. Interprétez l'expérience de Griffith.
2. Déduisez des résultats d'Avery la nature du « principe transformant ».
3. Pourquoi la transformation est-elle héréditaire (les descendants des bactéries transformées sont S) ?
""",
             correction="""
1. Les S tués ne sont pas mortels seuls, mais ils ont **transmis aux R vivants** une substance qui les a
   transformés en S capsulés : c'est la **transformation bactérienne**.
2. Seule la destruction de l'**ADN** empêche la transformation : le principe transformant est l'**ADN**, qui
   est donc le support de l'information génétique (ici l'information « fabriquer une capsule »).
3. L'ADN intégré fait partie du matériel génétique de la bactérie : il est **répliqué** et transmis à chaque
   division, d'où un caractère stable et héréditaire.
"""),
        dict(slug="ex10-c3-chargaff", title="Composition de l'ADN et brin complémentaire", kind="application", difficulty=1, duration=10,
             statement="""
1. Un ADN contient 30 % d'adénine. Calculez les pourcentages de T, G et C. Justifiez.
2. Écrivez le brin complémentaire de : 5' A T G C C G T A 3'.
3. Calculez le rapport (A+G)/(T+C) pour cet ADN. Que remarquez-vous ?
""",
             correction="""
1. Complémentarité A–T et G–C : **T = A = 30 %** ; G + C = 100 − 60 = 40 %, donc **G = C = 20 %**.
2. Brin complémentaire (antiparallèle) : **3' T A C G G C A T 5'**.
3. (A+G)/(T+C) = (30+20)/(30+20) = **1** : dans un ADN double brin, purines = pyrimidines (règle de Chargaff),
   conséquence de l'appariement d'une base purique avec une base pyrimidique.
"""),
        dict(slug="ex10-c3-meselson", title="Meselson et Stahl : prévoir la 3ᵉ génération", kind="graphique", difficulty=2, duration=20,
             statement="""
Des bactéries cultivées longtemps sur ¹⁵N (azote lourd) sont transférées sur ¹⁴N. On centrifuge leur ADN :
- génération 0 : une seule bande « lourde » ;
- génération 1 : une seule bande « intermédiaire » ;
- génération 2 : 50 % intermédiaire, 50 % « légère ».

1. Expliquez le résultat de la génération 1 et montrez qu'il exclut la réplication conservative.
2. Expliquez la génération 2.
3. Prévoyez, en justifiant, le résultat de la génération 3.
""",
             correction="""
1. Une bande intermédiaire unique = chaque molécule contient un brin ¹⁵N (ancien) et un brin ¹⁴N (nouveau).
   Une réplication **conservative** aurait donné deux bandes (lourde + légère) : elle est exclue. La réplication est
   **semi-conservative**.
2. Chaque molécule hybride donne une hybride (brin ¹⁵N + nouveau ¹⁴N) et une légère (brin ¹⁴N + nouveau ¹⁴N) :
   2 hybrides + 2 légères sur 4 → 50/50.
3. Génération 3 : les 2 hybrides donnent 2 hybrides + 2 légères ; les 2 légères donnent 4 légères →
   **2 intermédiaires / 8 = 25 %** et **6 légères / 8 = 75 %**.
"""),
    ],
    "c4-expression-information-genetique": [
        dict(slug="ex10-c4-traduction", title="De la séquence du gène à la protéine", kind="application", difficulty=2, duration=20,
             statement="""
Brin non transcrit (brin codant) d'un fragment de gène : 5' ATG GGA TTC AAA TGA 3'.
Extrait du code génétique : AUG = Met (début) ; GGA = Gly ; UUC = Phe ; UUA = Leu ; AAA = Lys ; UGA = stop.

1. Écrivez la séquence du brin transcrit, puis celle de l'ARNm.
2. Donnez la séquence des acides aminés.
3. Mutation 1 : TTC devient TTA. Conséquence ?
4. Mutation 2 : délétion du premier G de GGA. Expliquez pourquoi ses conséquences sont plus graves.
""",
             correction="""
1. Brin transcrit : 3' TAC CCT AAG TTT ACT 5'. ARNm (même séquence que le brin codant, U à la place de T) :
   **5' AUG GGA UUC AAA UGA 3'**.
2. **Met – Gly – Phe – Lys** (UGA = arrêt).
3. UUC → UUA : Phe remplacée par **Leu** (mutation faux-sens) : la protéine change d'un acide aminé, ce qui peut
   modifier sa forme et sa fonction.
4. Une délétion d'un nucléotide **décale le cadre de lecture** : tous les codons suivants changent
   (AUG GAU UCA AAU GA…) : la protéine est entièrement différente après la mutation, souvent non fonctionnelle.
"""),
        dict(slug="ex10-c4-drepanocytose", title="Drépanocytose : du gène au phénotype", kind="document", difficulty=2, duration=25,
             statement="""
Document 1 : chez un sujet sain, le 6ᵉ acide aminé de la chaîne β de l'hémoglobine est l'acide glutamique (Glu) ;
chez un drépanocytaire, c'est la valine (Val).
Document 2 : codon 6 de l'allèle normal (brin codant) : GAG ; de l'allèle malade : GTG.
Document 3 : à faible pression de O₂, l'hémoglobine S (HbS) forme des fibres ; les hématies prennent une forme de
faucille, se bloquent dans les capillaires et sont détruites (anémie).

1. Identifiez le type de mutation.
2. Montrez la relation gène → protéine → caractère à trois niveaux (moléculaire, cellulaire, organisme).
3. Les hétérozygotes ont-ils des symptômes ? Expliquez (on admet que les deux allèles s'expriment).
""",
             correction="""
1. **Substitution** A → T dans le codon 6 (GAG → GTG), soit GAG → GUG sur l'ARNm : Glu → Val (faux-sens).
2. Moléculaire : HbS de séquence modifiée, qui polymérise à faible O₂. Cellulaire : hématies en faucille,
   rigides. Organisme : anémie, crises douloureuses, obstruction des vaisseaux. Un changement du gène modifie la
   protéine, donc le phénotype.
3. Chez l'hétérozygote, les deux allèles sont exprimés (**codominance au niveau moléculaire** : HbA + HbS). Il est
   en général sans symptôme, sauf en cas de forte baisse de O₂ (altitude, effort intense).
"""),
        dict(slug="ex10-c4-uracile", title="Où l'ARN est-il synthétisé ? (marquage à l'uracile)", kind="document", difficulty=2, duration=20,
             statement="""
On cultive des cellules 15 min avec de l'uracile radioactif (base propre à l'ARN), puis dans un milieu sans
radioactivité (« chasse »). Autoradiographies :
- après 15 min de marquage : radioactivité dans le **noyau** ;
- après 30 min de chasse : radioactivité dans le noyau et le cytoplasme ;
- après 90 min de chasse : radioactivité surtout dans le **cytoplasme**.

1. Pourquoi utilise-t-on l'uracile et pas la thymine ?
2. Interprétez les résultats.
3. Expliquez pourquoi un intermédiaire entre l'ADN et les protéines est nécessaire chez les eucaryotes.
""",
             correction="""
1. L'uracile est incorporé seulement dans l'**ARN** (la thymine marquerait l'ADN).
2. L'ARN est **synthétisé dans le noyau** (transcription), puis **migre vers le cytoplasme** par les pores nucléaires.
3. L'ADN reste dans le noyau, alors que les protéines sont fabriquées dans le cytoplasme par les ribosomes :
   l'**ARN messager** est une copie mobile de l'information d'un gène qui va être **traduite** dans le cytoplasme.
"""),
    ],
    "c5-genie-genetique": [
        dict(slug="ex10-c5-restriction", title="Enzymes de restriction : compter les fragments", kind="application", difficulty=2, duration=20,
             statement="""
L'enzyme EcoRI coupe l'ADN au site GAATTC. Un fragment d'ADN **linéaire** de 1 000 paires de bases (pb) possède
deux sites EcoRI, situés à 300 pb et à 700 pb de son extrémité gauche.

1. Combien de fragments obtient-on, et de quelles tailles ?
2. Combien de bandes verra-t-on après électrophorèse ? Justifiez.
3. Même question pour un **plasmide circulaire** de 1 000 pb portant deux sites EcoRI distants de 400 pb.
4. Pourquoi les extrémités produites par EcoRI sont-elles utiles en génie génétique ?
""",
             correction="""
1. Deux coupures sur un ADN linéaire → **3 fragments** : 300 pb, 400 pb et 300 pb.
2. **2 bandes** : 400 pb (plus près du départ) et 300 pb (bande plus intense, deux fragments de même taille, qui
   migre plus loin car plus petite).
3. Deux coupures sur un ADN circulaire → **2 fragments** : 400 pb et 600 pb, donc 2 bandes.
4. EcoRI donne des **extrémités cohésives** (simple brin complémentaires) : un gène et un plasmide coupés par la
   même enzyme peuvent s'apparier, puis être soudés par la **ligase** → ADN recombiné.
"""),
        dict(slug="ex10-c5-insuline", title="Fabriquer de l'insuline humaine par des bactéries", kind="document", difficulty=2, duration=25,
             statement="""
Étapes (dans le désordre) :
A. Culture des bactéries sur un milieu contenant de l'ampicilline.
B. Coupure du plasmide et de l'ADN portant le gène de l'insuline par la même enzyme de restriction.
C. Introduction des plasmides dans des bactéries (transformation).
D. Liaison du gène et du plasmide par la ligase.
E. Extraction et purification de l'insuline produite.

Le plasmide porte un gène de résistance à l'ampicilline.

1. Remettez les étapes dans l'ordre.
2. Quel est le rôle du gène de résistance à l'ampicilline ?
3. Pourquoi une bactérie peut-elle fabriquer une protéine humaine ?
4. Citez un avantage de cette méthode par rapport à l'extraction d'insuline de pancréas d'animaux.
""",
             correction="""
1. **B → D → C → A → E**.
2. Seules les bactéries ayant reçu le plasmide survivent sur ampicilline : c'est un **gène marqueur de sélection**.
3. Le **code génétique est universel** : la bactérie transcrit et traduit le gène humain en la même séquence
   d'acides aminés (on utilise un gène sans introns, obtenu à partir de l'ARNm).
4. Production en grande quantité, peu coûteuse, et insuline **identique à l'insuline humaine** (moins de
   réactions immunitaires qu'avec l'insuline de porc ou de bœuf).
"""),
        dict(slug="ex10-c5-empreintes", title="Empreintes génétiques : test de paternité", kind="graphique", difficulty=2, duration=20,
             statement="""
On compare les bandes (fragments d'ADN) de quatre personnes après électrophorèse. Un « x » = bande présente.

| Bande | Mère | Enfant | Père présumé 1 | Père présumé 2 |
|---|---|---|---|---|
| 1 | x | x | | |
| 2 | | x | x | |
| 3 | x | | | x |
| 4 | | x | x | x |
| 5 | x | x | | |
| 6 | | x | x | |

1. Rappelez l'origine des bandes d'un enfant.
2. Identifiez les bandes que l'enfant a reçues de son père.
3. Lequel des deux hommes peut être le père ? Justifiez.
""",
             correction="""
1. Chaque bande de l'enfant provient soit de sa **mère**, soit de son **père biologique**.
2. Bandes de l'enfant : 1, 2, 4, 5, 6. Bandes maternelles : 1 et 5. Les bandes **2, 4 et 6** viennent donc du père
   (la bande 4 pourrait venir de l'un ou l'autre père présumé, mais pas de la mère).
3. Le père présumé 1 possède 2, 4 et 6 : **il peut être le père**. Le père présumé 2 n'a pas les bandes 2 et 6 :
   **il est exclu**.
"""),
    ],
    # ------------------------------------------------------------------ U3 — reproduction et génétique
    "c6-meiose-fecondation": [
        dict(slug="ex10-c6-adn-meiose", title="Quantité d'ADN pendant la méiose et la fécondation", kind="graphique", difficulty=2, duration=20,
             statement="""
On suit la quantité d'ADN (unités arbitraires) par cellule dans la lignée germinale puis après fécondation :
- phase 1 : 2Q ; phase 2 : augmentation de 2Q à 4Q ; phase 3 : 4Q ;
- t1 : chute à 2Q ; phase 4 : 2Q ; t2 : chute à Q ; phase 5 : Q ;
- t3 : passage brutal à 2Q.

1. Nommez les phases 1 à 5 et les événements t1, t2 et t3.
2. À quel moment le nombre de chromosomes est-il divisé par deux ? Justifiez.
3. Quel est le rôle de la méiose et de la fécondation dans la stabilité du caryotype ?
""",
             correction="""
1. Phase 1 : G1 (2Q) ; phase 2 : **phase S** (réplication) ; phase 3 : G2 et début de méiose ; t1 : fin de la
   **division I** (réductionnelle) ; phase 4 : cellules de 2Q, n chromosomes à 2 chromatides ; t2 : fin de la
   **division II** (équationnelle) ; phase 5 : gamètes (Q, n chromosomes à 1 chromatide) ; t3 : **fécondation**
   (fusion des noyaux → zygote 2Q, 2n).
2. Pendant la **division I** (t1) : les chromosomes homologues se séparent ; on passe de 2n à n.
3. La méiose fait passer de 2n à n, la fécondation rétablit 2n : le nombre de chromosomes reste **constant**
   d'une génération à l'autre.
"""),
        dict(slug="ex10-c6-combinaisons", title="Diversité des gamètes : calculer les combinaisons", kind="application", difficulty=2, duration=15,
             statement="""
1. La drosophile a 2n = 8. Combien de types de gamètes différents peut-elle produire par le seul brassage
   interchromosomique ?
2. Même question pour l'espèce humaine (2n = 46).
3. Combien de zygotes différents un couple humain peut-il produire (sans tenir compte du crossing-over) ?
4. Pourquoi le nombre réel est-il encore plus grand ?
""",
             correction="""
1. n = 4 paires → 2⁴ = **16** types de gamètes.
2. n = 23 → 2²³ ≈ **8,4 millions** (8 388 608) types de gamètes.
3. (2²³)² = 2⁴⁶ ≈ **7 × 10¹³** combinaisons de zygotes.
4. Le **brassage intrachromosomique** (crossing-over en prophase I) crée de nouvelles combinaisons d'allèles
   sur un même chromosome, ce qui multiplie encore la diversité.
"""),
        dict(slug="ex10-c6-anaphases", title="Reconnaître mitose, anaphase I et anaphase II", kind="schema", difficulty=2, duration=15,
             statement="""
Trois cellules d'une espèce à 2n = 4 sont observées en anaphase :
- Cellule A : chaque pôle reçoit 2 chromosomes à 2 chromatides, un seul chromosome de chaque paire.
- Cellule B : chaque pôle reçoit 4 chromosomes à 1 chromatide, deux de chaque paire.
- Cellule C : chaque pôle reçoit 2 chromosomes à 1 chromatide, non homologues.

1. Identifiez chaque cellule (anaphase de mitose, anaphase I, anaphase II). Justifiez.
2. Dessinez la cellule A en distinguant les chromosomes homologues par deux couleurs.
""",
             correction="""
1. **A = anaphase I** : séparation des **chromosomes homologues**, encore à 2 chromatides (2 par pôle, un de chaque
   paire). **B = anaphase de mitose** : séparation des chromatides sœurs, chaque pôle reçoit 2n = 4 chromosomes à
   1 chromatide. **C = anaphase II** : séparation des chromatides dans une cellule déjà haploïde (n = 2).
2. Schéma : fuseau, deux lots de 2 chromosomes en V (2 chromatides chacun), avec un chromosome de chaque couleur
   par pôle.
"""),
    ],
    "c7-lois-statistiques": [
        dict(slug="ex10-c7-codominance", title="Belle-de-nuit : monohybridisme sans dominance", kind="bac", difficulty=1, duration=20,
             statement="""
On croise deux lignées pures de Belle-de-nuit : fleurs rouges × fleurs blanches. Tous les F1 ont des fleurs roses.
Les F1 croisés entre eux donnent : 52 rouges, 101 roses, 49 blanches.

1. Que déduisez-vous du croisement P × P ?
2. Interprétez F2 par un échiquier de croisement (symboles : R et B).
3. Quel croisement réaliser pour obtenir uniquement des fleurs roses ?
""",
             correction="""
1. F1 homogène (1ʳᵉ loi de Mendel) et de phénotype intermédiaire : **pas de dominance** (codominance /
   dominance incomplète) entre R et B ; un seul gène est en jeu.
2. F1 : R//B → gamètes R (1/2) et B (1/2). Échiquier : R//R (1/4, rouge), R//B (1/2, rose), B//B (1/4, blanche).
   Observé 52/101/49 ≈ **1/4 – 1/2 – 1/4**, conforme.
3. Croiser une lignée **rouge (R//R) × blanche (B//B)** : 100 % R//B, roses.
"""),
        dict(slug="ex10-c7-dihybridisme", title="Pois : deux gènes indépendants (test-cross)", kind="bac", difficulty=2, duration=25,
             statement="""
Lignées pures : graines jaunes lisses × graines vertes ridées → F1 : 100 % jaunes lisses.
On croise un F1 avec une plante vertes ridées et on obtient :
jaunes lisses 102 ; vertes ridées 98 ; jaunes ridées 101 ; vertes lisses 99.

1. Indiquez les allèles dominants.
2. Comment appelle-t-on le second croisement ? Quel est son intérêt ?
3. Interprétez les résultats (gènes liés ou indépendants ?) avec un échiquier.
""",
             correction="""
1. F1 jaunes lisses : **jaune (J) > vert (v)** et **lisse (L) > ridé (r)**.
2. C'est un **test-cross** (croisement avec le double récessif) : les phénotypes obtenus reflètent directement les
   gamètes produits par le F1.
3. Quatre phénotypes en proportions égales (≈ 25 % chacun) : le F1 produit 4 types de gamètes équiprobables
   (JL, Jr, vL, vr). Les deux gènes sont **indépendants** (sur deux paires de chromosomes différentes), séparés
   par le **brassage interchromosomique**. Échiquier : 4 gamètes du F1 × gamète vr du parent récessif.
"""),
        dict(slug="ex10-c7-liaison", title="Drosophile : gènes liés et carte factorielle", kind="bac", difficulty=3, duration=30,
             statement="""
Lignées pures : corps gris ailes longues × corps noir ailes vestigiales → F1 : gris longues.
Test-cross : femelle F1 × mâle noir vestigial. Résultats sur 1 000 descendants :
gris longues 415 ; noirs vestigiaux 415 ; gris vestigiaux 85 ; noirs longues 85.

1. Montrez que les deux gènes sont liés.
2. Expliquez l'apparition des phénotypes recombinés.
3. Calculez la distance entre les deux gènes et tracez la carte factorielle.
""",
             correction="""
1. Les 4 phénotypes ne sont **pas équiprobables** : les phénotypes parentaux (83 %) dominent largement. Les gènes
   sont **liés** (sur le même chromosome).
2. Pendant la prophase I chez la femelle F1, des **crossing-over** entre chromatides homologues échangent des
   segments : la femelle produit, en plus des gamètes parentaux, des **gamètes recombinés** (gris-vestigial et
   noir-long) en faible proportion → **brassage intrachromosomique**. Le mâle noir vestigial ne fournit que des
   allèles récessifs, d'où des phénotypes qui reflètent les gamètes de la femelle.
3. Recombinés = (85 + 85)/1 000 = **17 %** → distance = **17 cM** (centimorgans). Carte : gène couleur du
   corps ——17 cM—— gène longueur des ailes.
"""),
    ],
    "c8-genetique-humaine": [
        dict(slug="ex10-c8-albinisme", title="Arbre généalogique : l'albinisme", kind="bac", difficulty=2, duration=25,
             statement="""
Dans une famille, deux parents de pigmentation normale (II-1, homme, et II-2, femme) ont trois enfants :
III-1 (garçon normal), III-2 (fille albinos) et III-3 (fille normale). Aucun ascendant connu n'était albinos.

1. L'allèle de l'albinisme est-il dominant ou récessif ? Justifiez.
2. Le gène est-il porté par un autosome ou par le chromosome X ? Justifiez.
3. Donnez les génotypes de II-1, II-2 et III-2.
4. Quelle est la probabilité que III-3 soit hétérozygote ?
""",
             correction="""
1. Des parents sains ont un enfant atteint : ils portent l'allèle sans l'exprimer → allèle **récessif** (a).
2. Si le gène était sur X, une fille atteinte (Xᵃ Xᵃ) aurait un père atteint (Xᵃ Y) ; or II-1 est sain → gène
   **autosomal**.
3. II-1 : **A//a** ; II-2 : **A//a** ; III-2 : **a//a**.
4. III-3 est saine : parmi les génotypes possibles A//A (1/4), A//a (1/2), donc probabilité d'être hétérozygote =
   (1/2)/(3/4) = **2/3**.
"""),
        dict(slug="ex10-c8-hemophilie", title="Hémophilie : un gène porté par le chromosome X", kind="application", difficulty=2, duration=20,
             statement="""
L'hémophilie A est due à un allèle récessif h porté par le chromosome X. Une femme conductrice (non malade) a des
enfants avec un homme non hémophile.

1. Écrivez les génotypes des parents.
2. Établissez l'échiquier de croisement.
3. Quelle est la probabilité d'avoir : un fils hémophile ? une fille hémophile ? une fille conductrice ?
4. Pourquoi cette maladie touche-t-elle surtout les garçons ?
""",
             correction="""
1. Mère : **Xᴴ Xʰ** ; père : **Xᴴ Y**.
2. Gamètes mère : Xᴴ, Xʰ ; père : Xᴴ, Y → Xᴴ Xᴴ, Xᴴ Xʰ, Xᴴ Y, Xʰ Y (1/4 chacun).
3. Parmi les fils : **1/2 hémophiles** (1/4 de tous les enfants). Filles hémophiles : **0** (elles reçoivent Xᴴ du
   père). Parmi les filles : **1/2 conductrices**.
4. Un garçon n'a qu'un chromosome X : un seul allèle h suffit (**hémizygote**). Une fille doit recevoir deux
   allèles h, ce qui exige un père hémophile.
"""),
        dict(slug="ex10-c8-trisomie", title="Trisomie 21 : origine d'une anomalie chromosomique", kind="document", difficulty=2, duration=20,
             statement="""
Le caryotype d'un enfant montre 47 chromosomes, dont trois chromosomes 21. L'analyse de marqueurs d'ADN indique
que deux des trois chromosomes 21 viennent de la mère et sont **différents** (homologues distincts).

1. Écrivez la formule chromosomique de l'enfant.
2. Expliquez, à l'aide de schémas simples, comment un gamète peut contenir deux chromosomes 21.
3. Lors de quelle division de méiose maternelle l'anomalie a-t-elle probablement eu lieu ici ? Justifiez.
""",
             correction="""
1. **47, XX, +21** ou 47, XY, +21 (selon le sexe).
2. Une **non-disjonction** : les deux chromosomes 21 ne se séparent pas et migrent vers le même pôle. Le gamète
   reçoit 24 chromosomes (deux chromosomes 21) ; fécondé par un gamète normal (23), il donne un zygote à 47.
3. Les deux chromosomes maternels sont des **homologues différents** : ce sont les homologues qui ne se sont pas
   séparés, donc la non-disjonction a eu lieu en **anaphase I**. (En anaphase II, ce seraient deux chromatides
   sœurs, donc deux copies identiques, sauf crossing-over.)
"""),
    ],
}
