"""Philosophie — 2BAC, starter library organised by the four domains (« مجزوءات ») of the programme.

Each lesson gives the problematic, the main philosophical positions with their usual references, and
reading keys. Quotations are paraphrased (no long verbatim citation); positions should be checked
against the textbook used in class.
"""
SUBJECT = "philo"
SOURCE_REF = ("Organisation usuelle du programme de philosophie de 2BAC (Maroc) : la condition humaine, la connaissance, "
              "la politique, la morale. Structure indicative, à vérifier par le professeur de philosophie.")


def _lesson(slug, title, title_ar, summary, content, key_points, mistakes):
    return dict(slug=slug, title=title, title_ar=title_ar, summary=summary, content=content,
                key_points=key_points, mistakes=mistakes)


UNITS = [
    dict(slug="ph-u1-condition", title="La condition humaine", title_ar="الوضع البشري", chapters=[
        dict(
            slug="ph-c1-personne", title="La personne", title_ar="الشخص",
            lessons=[_lesson(
                "ph-l1-personne", "La personne : identité, valeur, liberté", "الشخص: الهوية، القيمة، الحرية",
                """La notion de personne pose trois problèmes : sur quoi repose l'identité personnelle (conscience, mémoire,
volonté) ? D'où vient la valeur de la personne (dignité, fin en soi) ? La personne est-elle libre ou déterminée ?""",
                """
### Problématique
Qu'est-ce qui fait que je reste **le même** malgré les changements ? Pourquoi la personne a-t-elle une **valeur**
absolue ? Est-elle **libre** ou soumise à des déterminismes ?

### Axe 1 — L'identité personnelle
- **Descartes** : le sujet se saisit comme « chose qui pense » ; l'identité repose sur la pensée (le cogito).
- **Locke** : l'identité personnelle repose sur la **conscience** et la **mémoire**, qui relient le présent au passé.
- **Schopenhauer** : l'identité repose sur la **volonté**, plus stable que la mémoire.

### Axe 2 — La valeur de la personne
- **Kant** : la personne, en tant qu'être raisonnable, a une **dignité** et non un prix ; elle doit être traitée
  toujours comme une **fin** et jamais seulement comme un moyen.
- **Gusdorf** : la valeur de la personne se réalise dans l'engagement et la relation aux autres (communauté).

### Axe 3 — Liberté et nécessité
- **Spinoza** : les hommes se croient libres parce qu'ils ignorent les causes qui les déterminent.
- **Sartre** : l'existence précède l'essence ; l'homme est un **projet**, il est « condamné à être libre » et responsable.
- **Mounier** (personnalisme) : la liberté de la personne est une liberté **engagée**, située dans des conditions.

### Pour la dissertation
Thèse / antithèse : liberté absolue (Sartre) vs déterminisme (Spinoza, sciences humaines) → dépassement : une
liberté conditionnée qui se conquiert (Mounier).
""",
                ["Identité : pensée (Descartes), conscience-mémoire (Locke), volonté (Schopenhauer).",
                 "Valeur : dignité, fin en soi (Kant).", "Liberté : déterminisme (Spinoza) vs projet (Sartre) vs liberté engagée (Mounier)."],
                ["Réciter des noms sans expliquer l'argument.", "Confondre « individu » (biologique) et « personne » (morale et juridique)."],
            )],
            qcm=[
                ("Pour Locke, l'identité personnelle repose surtout sur :", ["le corps", "la conscience et la mémoire", "la volonté", "la société"], [1],
                 "La conscience s'étend au passé par la mémoire."),
                ("« La personne a une dignité et non un prix » résume la position de :", ["Spinoza", "Kant", "Sartre", "Locke"], [1],
                 "Kant : fin en soi."),
            ],
            vf=[("Pour Spinoza, l'homme se croit libre parce qu'il ignore les causes qui le déterminent.", True, "Critique de l'illusion du libre arbitre.")],
            exercises=[dict(
                slug="ph-ex1-personne", title="Construire une problématique : la personne est-elle libre ?", kind="application", difficulty=2, duration=30,
                statement="""
Sujet : « La personne est-elle l'auteur de ses choix ? »
1. Dégagez le paradoxe contenu dans le sujet.
2. Formulez une problématique en deux ou trois questions.
3. Proposez un plan dialectique avec une référence par partie.
""",
                correction="""
1. **Paradoxe** : la personne se vit comme sujet qui choisit (conscience, volonté), mais ses choix semblent
   conditionnés (nature, société, inconscient).
2. **Problématique** : La personne choisit-elle librement ou ses choix sont-ils déterminés ? Si elle est déterminée,
   peut-on encore parler de responsabilité ? Quelle liberté reste possible ?
3. **Plan** : I. La personne comme projet libre et responsable (Sartre). II. Les déterminismes qui pèsent sur elle
   (Spinoza ; apports des sciences humaines). III. Une liberté située qui se conquiert par l'engagement (Mounier).
""")],
            terms=[("Personne", "الشخص", "Être doué de conscience, de raison et de volonté, sujet de droits et de devoirs.",
                    "Pas seulement un corps : quelqu'un, avec une valeur morale."),
                   ("Dignité", "الكرامة", "Valeur absolue de la personne, qui interdit de la traiter comme un simple moyen.",
                    "Ce qui n'a pas de prix.")],
        ),
        dict(
            slug="ph-c2-autrui", title="Autrui", title_ar="الغير",
            lessons=[_lesson(
                "ph-l2-autrui", "Autrui : existence, connaissance, relation", "الغير: الوجود، المعرفة، العلاقة",
                """Autrui est l'autre moi, à la fois semblable et différent. Le cours examine trois questions : l'existence
d'autrui est-elle nécessaire à la conscience de soi ? Peut-on connaître autrui ? Quelle relation établir avec lui
(amitié, respect, conflit) ?""",
                """
### Axe 1 — L'existence d'autrui
- **Descartes** : la conscience se saisit seule (cogito) ; autrui n'est pas nécessaire à la certitude de soi.
- **Hegel** : la conscience de soi passe par la **reconnaissance** d'autrui (dialectique du maître et de l'esclave).
- **Sartre** : autrui est le **médiateur** indispensable entre moi et moi-même (exemple de la honte sous le regard).

### Axe 2 — La connaissance d'autrui
- **Sartre** : le regard d'autrui me fige en objet ; connaître autrui risque de le réduire à un objet.
- **Merleau-Ponty** : la connaissance d'autrui est possible par la **communication**, le langage et le corps vécu ;
  le dialogue crée un terrain commun.
- **Malebranche** : je ne connais autrui que par conjecture, en le supposant semblable à moi.

### Axe 3 — La relation avec autrui
- **Aristote** : l'**amitié** vertueuse, fondée sur le bien, est la plus parfaite.
- **Kant** : l'amitié morale unit amour et respect, dans une juste distance.
- **Auguste Comte** : l'altruisme, vivre pour autrui.
- **Kristeva** : l'étranger est aussi en nous ; accepter l'étrangeté d'autrui.
""",
                ["Existence : Descartes (pas nécessaire) vs Hegel, Sartre (nécessaire).", "Connaissance : objectivation (Sartre) vs communication (Merleau-Ponty).",
                 "Relation : amitié (Aristote, Kant), altruisme (Comte)."],
                ["Confondre « autrui » et « les autres » au sens de la foule.", "Présenter Sartre uniquement comme pessimiste sur autrui."],
            )],
            qcm=[("Pour Hegel, la conscience de soi passe par :", ["le doute méthodique", "la reconnaissance d'autrui", "la mémoire", "la solitude"], [1],
                  "Dialectique du maître et de l'esclave.")],
            vf=[("Pour Merleau-Ponty, la communication rend possible la connaissance d'autrui.", True, "Le dialogue crée un monde commun.")],
            exercises=[],
            terms=[("Autrui", "الغير", "L'autre en tant qu'autre moi : semblable (sujet conscient) et différent de moi.",
                    "Pas « les gens » en général, mais l'autre sujet.")],
        ),
    ]),
    dict(slug="ph-u2-connaissance", title="La connaissance", title_ar="المعرفة", chapters=[
        dict(
            slug="ph-c3-theorie-experience", title="Théorie et expérience", title_ar="النظرية والتجربة",
            lessons=[_lesson(
                "ph-l3-theorie-experience", "Théorie et expérience : expérience, rationalité, critères de scientificité",
                "النظرية والتجربة: التجربة، العقلانية، معايير العلمية",
                """Quelle est la place de l'expérience dans la construction des théories scientifiques ? La raison crée-t-elle les
concepts ? Comment juger qu'une théorie est scientifique ?""",
                """
### Axe 1 — L'expérience et l'expérimentation
- **Claude Bernard** : méthode expérimentale : observation → hypothèse → expérimentation → conclusion.
- **René Thom** : l'imagination et la théorie ont un rôle essentiel ; l'expérience seule ne suffit pas.

### Axe 2 — La rationalité scientifique
- **Einstein** : les concepts fondamentaux sont des **libres créations** de l'esprit ; la construction mathématique
  est le principe créateur, l'expérience reste le critère d'utilité.
- **Bachelard** : rationalisme **appliqué** : dialogue entre la raison et l'expérience ; le fait scientifique est construit.

### Axe 3 — Les critères de scientificité
- **Popper** : une théorie est scientifique si elle est **réfutable** (falsifiable) par l'expérience.
- **Duhem** : on ne teste jamais une hypothèse isolée, mais un ensemble théorique.
""",
                ["Claude Bernard : méthode expérimentale.", "Einstein : concepts = créations libres de l'esprit.",
                 "Bachelard : rationalisme appliqué.", "Popper : réfutabilité."],
                ["Confondre expérience (vécu) et expérimentation (provoquée, contrôlée).", "Résumer Popper par « vérifiabilité » (c'est l'inverse)."],
            )],
            qcm=[("Selon Popper, une théorie est scientifique si elle est :", ["vérifiée", "réfutable", "mathématique", "ancienne"], [1],
                  "Critère de falsifiabilité.")],
            vf=[("Pour Bachelard, le fait scientifique est construit par la raison en dialogue avec l'expérience.", True, "Rationalisme appliqué.")],
            exercises=[],
            terms=[("Réfutabilité", "القابلية للتفنيد", "Possibilité qu'une théorie soit démentie par une expérience (Popper).",
                    "Une théorie qui ne peut jamais être fausse n'est pas scientifique.")],
        ),
        dict(
            slug="ph-c4-sciences-humaines", title="Les sciences humaines", title_ar="العلوم الإنسانية",
            lessons=[_lesson(
                "ph-l4-sciences-humaines", "Les sciences humaines : objectivité, explication et compréhension, modèle des sciences de la nature",
                "العلوم الإنسانية: الموضوعية، التفسير والفهم، نموذجية علوم الطبيعة",
                """Peut-on étudier l'homme comme on étudie la nature ? Le problème de l'objectivité (l'homme sujet et objet),
le débat explication/compréhension, et la question du modèle des sciences de la nature.""",
                """
### Axe 1 — L'objectivation des phénomènes humains
- **Durkheim** : traiter les faits sociaux **comme des choses** (méthode objective).
- **Piaget** : difficulté de l'objectivité, car l'homme est à la fois sujet et objet de la connaissance.

### Axe 2 — Expliquer ou comprendre ?
- **Dilthey** : la nature, on l'**explique** ; la vie psychique, on la **comprend**.
- **Max Weber** : la sociologie compréhensive cherche à comprendre le sens de l'action sociale pour l'expliquer.

### Axe 3 — Le modèle des sciences exactes
- Position d'imitation : appliquer méthodes quantitatives et expérimentales.
- **Merleau-Ponty**, **Granger** (sur l'usage des modèles) : spécificité de l'objet humain, nécessité de méthodes propres.
""",
                ["Durkheim : faits sociaux comme des choses.", "Dilthey : expliquer la nature, comprendre l'esprit.",
                 "Weber : sociologie compréhensive."],
                ["Croire que « comprendre » s'oppose à toute scientificité.", "Oublier le problème sujet/objet."],
            )],
            qcm=[("« Traiter les faits sociaux comme des choses » est une règle de :", ["Dilthey", "Durkheim", "Sartre", "Kant"], [1], "Règles de la méthode sociologique.")],
            vf=[],
            exercises=[],
            terms=[("Compréhension", "الفهم", "Saisie du sens qu'un acteur donne à son action (Dilthey, Weber).",
                    "Se mettre à la place de celui qui agit.")],
        ),
        dict(
            slug="ph-c5-verite", title="La vérité", title_ar="الحقيقة",
            lessons=[_lesson(
                "ph-l5-verite", "La vérité : opinion, critères, valeur", "الحقيقة: الرأي، المعايير، القيمة",
                """La vérité s'oppose-t-elle à l'opinion ? Quel est son critère (évidence, cohérence, efficacité) ? Pourquoi
la chercher ?""",
                """
### Axe 1 — Vérité et opinion
- **Platon** (allégorie de la caverne) : l'opinion est une connaissance d'ombres ; la vérité s'atteint par la raison.
- **Bachelard** : l'opinion est le premier **obstacle épistémologique** : « l'opinion pense mal ».
- **Merleau-Ponty** : l'opinion n'est pas pur rejet ; la vérité se construit à partir d'elle.

### Axe 2 — Critères de vérité
- **Descartes** : l'**évidence** (idées claires et distinctes).
- **Spinoza** : la vérité est norme d'elle-même.
- **William James** (pragmatisme) : est vrai ce qui est **utile** et efficace dans l'expérience.

### Axe 3 — Valeur de la vérité
- **Kant** : devoir de véracité, même au détriment de l'intérêt.
- **Nietzsche** : la volonté de vérité interrogée ; les « vérités » comme illusions dont on a oublié qu'elles en sont.
""",
                ["Platon : opinion vs vérité.", "Bachelard : obstacle épistémologique.", "Descartes : évidence ; James : utilité.",
                 "Kant : devoir de véracité."],
                ["Réduire la vérité à l'exactitude d'un fait.", "Oublier que les critères s'opposent (évidence vs utilité)."],
            )],
            qcm=[("Le pragmatisme (W. James) définit le vrai par :", ["l'évidence", "l'utilité", "la tradition", "la majorité"], [1], "Vrai = ce qui marche.")],
            vf=[("Pour Descartes, le critère de vérité est l'évidence.", True, "Idées claires et distinctes.")],
            exercises=[],
            terms=[("Obstacle épistémologique", "عائق إبستمولوجي", "Ce qui, dans la pensée elle-même, freine la connaissance scientifique (Bachelard).",
                    "Ex. : l'opinion, l'expérience première.")],
        ),
    ]),
    dict(slug="ph-u3-politique", title="La politique", title_ar="السياسة", chapters=[
        dict(
            slug="ph-c6-etat", title="L'État", title_ar="الدولة",
            lessons=[_lesson(
                "ph-l6-etat", "L'État : légitimité, finalité, nature du pouvoir", "الدولة: المشروعية، الغاية، طبيعة السلطة",
                """D'où l'État tient-il sa légitimité ? Quelle est sa finalité (sécurité, liberté) ? Le pouvoir politique doit-il
reposer sur la force ou sur le droit ?""",
                """
### Axe 1 — Légitimité de l'État
- **Hobbes** : contrat social pour sortir de l'état de nature (guerre de tous contre tous) ; souverain fort.
- **Rousseau** : la légitimité vient de la **volonté générale**.
- **Max Weber** : trois types de légitimité : traditionnelle, charismatique, légale-rationnelle.

### Axe 2 — Finalité de l'État
- **Spinoza** : la fin de l'État est la **liberté**.
- **Hegel** : l'État est la réalisation de la raison et de la moralité objective.

### Axe 3 — Nature du pouvoir
- **Machiavel** : le prince doit savoir user de la force (lion) et de la ruse (renard).
- **Ibn Khaldoun** : le pouvoir repose sur la **ʿaṣabiyya** (cohésion du groupe) ; il s'accompagne de contrainte.
- **Montesquieu** : séparation des pouvoirs : « le pouvoir arrête le pouvoir ».
- **Foucault** : le pouvoir est diffus, réseau de relations.
""",
                ["Hobbes : contrat et sécurité.", "Spinoza : la fin de l'État est la liberté.", "Weber : trois légitimités.",
                 "Machiavel : force et ruse ; Montesquieu : séparation des pouvoirs."],
                ["Confondre État, gouvernement et nation.", "Présenter Machiavel comme un simple éloge de la cruauté."],
            )],
            qcm=[("Pour Spinoza, la fin de l'État est :", ["la puissance", "la liberté", "la richesse", "la religion"], [1], "Traité théologico-politique.")],
            vf=[("Max Weber distingue trois types de légitimité du pouvoir.", True, "Traditionnelle, charismatique, légale-rationnelle.")],
            exercises=[],
            terms=[("Légitimité", "المشروعية", "Qualité d'un pouvoir reconnu comme juste et accepté.",
                    "Pas seulement légal : accepté comme juste.")],
        ),
        dict(
            slug="ph-c7-violence", title="La violence", title_ar="العنف",
            lessons=[_lesson(
                "ph-l7-violence", "La violence : formes, origines, légitimité", "العنف: أشكاله، أصوله، مشروعيته",
                """La violence est-elle naturelle ou sociale ? Peut-elle être légitime ? Le cours distingue violence physique,
symbolique et structurelle.""",
                """
### Axe 1 — Formes de la violence
- Physique, psychologique ; **violence symbolique** (Bourdieu) : imposée de manière douce et méconnue.

### Axe 2 — Origines
- **Freud** : pulsion d'agressivité inscrite dans l'homme ; la civilisation la canalise.
- **Konrad Lorenz** : agressivité comme instinct.
- Approches sociales : la violence produite par les rapports de domination.

### Axe 3 — Violence et légitimité
- **Max Weber** : l'État revendique le **monopole de la violence physique légitime**.
- **Gandhi** : la **non-violence** comme force morale et politique.
- **Hannah Arendt** : violence et pouvoir s'opposent : la violence apparaît là où le pouvoir se perd.
""",
                ["Violence symbolique (Bourdieu).", "Monopole de la violence légitime (Weber).", "Non-violence (Gandhi).",
                 "Arendt : pouvoir ≠ violence."],
                ["Réduire la violence à sa forme physique.", "Confondre légal et légitime."],
            )],
            qcm=[("« Le monopole de la violence physique légitime » caractérise l'État selon :", ["Freud", "Weber", "Gandhi", "Bourdieu"], [1], "Le savant et le politique.")],
            vf=[],
            exercises=[],
            terms=[("Violence symbolique", "العنف الرمزي", "Domination exercée sans force physique, acceptée par ceux qui la subissent (Bourdieu).",
                    "Une domination qui ne se voit pas.")],
        ),
        dict(
            slug="ph-c8-droit-justice", title="Le droit et la justice", title_ar="الحق والعدالة",
            lessons=[_lesson(
                "ph-l8-droit-justice", "Droit naturel et droit positif, justice et équité", "الحق الطبيعي والحق الوضعي، العدالة والإنصاف",
                """Le droit se fonde-t-il sur la nature ou sur la loi ? La justice est-elle égalité ou équité ?""",
                """
### Axe 1 — Droit naturel et droit positif
- **Hobbes** : le droit naturel est la liberté de chacun d'user de sa puissance pour se conserver.
- **Rousseau** : la force ne fait pas droit ; seul le contrat fonde un droit légitime.
- **Kelsen** (positivisme juridique) : le droit est un système de normes posées.

### Axe 2 — Justice comme fondement du droit
- **Spinoza** : la justice consiste à rendre à chacun ce qui lui revient selon la loi civile.
- **Alain** : le droit est l'égalité.

### Axe 3 — Justice entre égalité et équité
- **Aristote** : l'**équité** corrige la loi trop générale.
- **John Rawls** : principes de justice : libertés égales, et inégalités acceptables seulement si elles profitent
  aux plus défavorisés (principe de différence).
""",
                ["Droit naturel vs droit positif.", "Rousseau : la force ne fait pas droit.", "Aristote : équité.",
                 "Rawls : principe de différence."],
                ["Confondre droit (règle) et justice (valeur).", "Opposer égalité et équité sans nuance."],
            )],
            qcm=[("L'équité, selon Aristote :", ["remplace la loi", "corrige la loi dans les cas particuliers", "est la force", "est l'égalité stricte"], [1],
                  "La loi est générale, l'équité ajuste.")],
            vf=[],
            exercises=[],
            terms=[("Équité", "الإنصاف", "Justice qui tient compte des situations particulières pour corriger la stricte égalité.",
                    "Donner plus à qui a besoin de plus.")],
        ),
    ]),
    dict(slug="ph-u4-morale", title="La morale", title_ar="الأخلاق", chapters=[
        dict(
            slug="ph-c9-devoir", title="Le devoir", title_ar="الواجب",
            lessons=[_lesson(
                "ph-l9-devoir", "Le devoir : contrainte, conscience morale, société", "الواجب: الإكراه، الوعي الأخلاقي، المجتمع",
                """Le devoir est-il une contrainte extérieure ou une obligation que la raison se donne ? Quel rôle jouent la
conscience morale et la société ?""",
                """
### Axe 1 — Devoir et contrainte
- **Kant** : agir **par devoir**, par respect pour la loi morale ; l'**impératif catégorique** :
  agir selon une maxime qu'on puisse vouloir universelle.
- **Nietzsche** : critique de la morale du devoir comme morale de la faiblesse.

### Axe 2 — Conscience morale
- **Rousseau** : la conscience est un **instinct divin**, principe inné de justice.
- **Freud** : la conscience morale vient du **surmoi**, intériorisation des interdits.

### Axe 3 — Devoir et société
- **Durkheim** : la société est la source de la morale et du devoir.
- **Bergson** : morale close (pression sociale) et morale ouverte (appel des grandes figures morales).
""",
                ["Kant : agir par devoir, impératif catégorique.", "Rousseau : conscience innée ; Freud : surmoi.",
                 "Durkheim : origine sociale ; Bergson : morale close/ouverte."],
                ["Confondre agir « conformément au devoir » et « par devoir » (Kant).", "Oublier la dimension sociale."],
            )],
            qcm=[("L'impératif catégorique est une notion de :", ["Kant", "Hume", "Durkheim", "Nietzsche"], [0], "Fondements de la métaphysique des mœurs.")],
            vf=[("Pour Freud, la conscience morale est liée au surmoi.", True, "Intériorisation des interdits parentaux et sociaux.")],
            exercises=[],
            terms=[("Impératif catégorique", "الأمر القطعي", "Commandement moral inconditionnel de la raison (Kant).",
                    "Fais ce que tu pourrais vouloir que tout le monde fasse.")],
        ),
        dict(
            slug="ph-c10-bonheur", title="Le bonheur", title_ar="السعادة",
            lessons=[_lesson(
                "ph-l10-bonheur", "Le bonheur : nature, accès, dimension collective", "السعادة: طبيعتها، سبلها، بعدها الجماعي",
                """Qu'est-ce que le bonheur (plaisir, vertu, satisfaction) ? Dépend-il de nous ? Est-il individuel ou collectif ?""",
                """
### Axe 1 — Représentations du bonheur
- **Épicure** : le bonheur est absence de trouble (**ataraxie**) par la satisfaction des désirs naturels et nécessaires.
- **Aristote** : le bonheur est l'activité de l'âme conforme à la **vertu** ; fin suprême.
- **Kant** : le bonheur est un idéal de l'**imagination**, indéterminé.

### Axe 2 — Le bonheur comme droit et devoir
- **Alain** : être heureux est un devoir envers les autres.

### Axe 3 — Bonheur et autrui
- **John Stuart Mill** (utilitarisme) : le plus grand bonheur du plus grand nombre.
- **Al-Fârâbî** : le bonheur se réalise dans la **cité vertueuse**, par la coopération.
""",
                ["Épicure : ataraxie.", "Aristote : activité conforme à la vertu.", "Kant : idéal de l'imagination.",
                 "Mill : utilitarisme ; Al-Fârâbî : cité vertueuse."],
                ["Réduire Épicure à la recherche de tous les plaisirs.", "Ignorer la dimension collective."],
            )],
            qcm=[("Pour Épicure, le bonheur consiste surtout en :", ["la richesse", "l'ataraxie", "la gloire", "le pouvoir"], [1], "Absence de trouble de l'âme.")],
            vf=[],
            exercises=[],
            terms=[("Ataraxie", "الطمأنينة", "Tranquillité de l'âme, absence de trouble (Épicure, stoïciens).",
                    "La paix intérieure.")],
        ),
        dict(
            slug="ph-c11-liberte", title="La liberté", title_ar="الحرية",
            lessons=[_lesson(
                "ph-l11-liberte", "La liberté : déterminisme, volonté, loi", "الحرية: الحتمية، الإرادة، القانون",
                """Sommes-nous libres ou déterminés ? La liberté est-elle libre arbitre de la volonté ? La loi limite-t-elle ou
garantit-elle la liberté ?""",
                """
### Axe 1 — Liberté et déterminisme
- **Spinoza** : la liberté est la connaissance de la **nécessité**.
- **Sartre** : l'homme est liberté, sans nature préalable.

### Axe 2 — Liberté et volonté
- **Descartes** : la volonté est infinie ; le libre arbitre est la plus haute perfection.
- **Leibniz** : la volonté est inclinée par des raisons sans être nécessitée.

### Axe 3 — Liberté et loi
- **Montesquieu** : la liberté est le droit de faire tout ce que les lois permettent.
- **Rousseau** : l'obéissance à la loi qu'on s'est prescrite est liberté.
- **Hannah Arendt** : la liberté se manifeste dans l'action politique, dans l'espace public.
""",
                ["Spinoza : connaissance de la nécessité.", "Descartes : libre arbitre.", "Montesquieu, Rousseau : liberté par la loi.",
                 "Arendt : liberté politique."],
                ["Définir la liberté comme « faire ce qu'on veut » sans discussion.", "Oublier le lien liberté/loi."],
            )],
            qcm=[("« Obéir à la loi qu'on s'est prescrite est liberté » est une idée de :", ["Rousseau", "Hobbes", "Machiavel", "Freud"], [0],
                  "Du contrat social.")],
            vf=[],
            exercises=[],
            terms=[("Libre arbitre", "الاختيار الحر", "Pouvoir de la volonté de choisir entre des possibles sans y être contrainte.",
                    "Pouvoir choisir autrement.")],
        ),
    ]),
    dict(slug="ph-u5-methodo", title="Méthodologie", title_ar="المنهجية", chapters=[
        dict(
            slug="ph-c12-methodologie", title="Dissertation et analyse de texte", title_ar="الإنشاء الفلسفي وتحليل النص",
            lessons=[_lesson(
                "ph-l12-methodologie", "Réussir l'essai philosophique au Bac (question, citation, texte)", "إنجاز الكتابة الإنشائية الفلسفية",
                """L'épreuve propose un sujet sous forme de question ouverte, de citation ou de texte. La méthode suit
toujours : introduction (problématisation), développement (analyse puis discussion), conclusion (synthèse).""",
                """
### 1. Introduction : problématiser
1. Contexte : situer la notion dans son domaine (ex. la personne → la condition humaine).
2. Paradoxe : tension contenue dans le sujet.
3. **Problématique** : 2–3 questions liées.

### 2. Développement
- **Analyse** : expliquer la thèse (du texte ou de la citation), ses concepts, ses arguments (exemple, comparaison,
  opposition, réfutation).
- **Discussion** : thèses qui confirment, puis qui s'opposent, avec références précises et exemples.

### 3. Conclusion
Synthèse : réponse nuancée à la problématique, éventuellement une ouverture.

### Conseils
Définir les concepts ; une idée par paragraphe ; utiliser des transitions ; les références servent l'argument,
elles ne le remplacent pas.
""",
                ["Introduction = contexte + paradoxe + problématique.", "Analyse puis discussion.", "Conclusion = synthèse nuancée."],
                ["Réciter un cours sans répondre au sujet.", "Problématique trop générale, sans lien avec le sujet."],
            )],
            qcm=[("La problématique se formule :", ["dans la conclusion", "dans l'introduction", "dans la discussion", "à la fin de l'analyse"], [1], "Elle ouvre l'essai.")],
            vf=[("Dans l'essai, les références philosophiques remplacent l'argumentation.", False, "Elles l'appuient.")],
            exercises=[],
            terms=[("Problématique", "الإشكالية", "Ensemble de questions qui organisent la réflexion à partir du paradoxe du sujet.",
                    "Le « vrai problème » posé par le sujet.")],
        ),
    ]),
]
