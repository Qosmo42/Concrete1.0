"""v13 philosophy reference data: methodologies, a default marking grid, philosophers, concepts.

Rules followed (see the v13 report):
- Methodology templates follow the structure requested by the platform owner (Moroccan 2BAC practice).
- Philosophers: only widely taught, well-established positions, written as PARAPHRASES. No quotation
  is stored: verbatim quotations must be entered by a teacher with their exact source (PhiloText).
- Every row is stored with reviewed=False, origin="seed": the interface shows « à vérifier par un
  professeur » until a teacher validates it. Admins can edit or delete any row.
- INSERT-ONLY and idempotent: a table that already has rows is never touched.
"""
import json

from ..extensions import db
from ..models import Philosopher, PhiloConcept, PhiloMethod, PhiloRubric

# --------------------------------------------------------------------------- methodologies
def _s(title_ar, guidance_ar, title_fr=""):
    return {"title_ar": title_ar, "title_fr": title_fr, "guidance_ar": guidance_ar}


METHODS = [
    dict(question_type="text", name_ar="منهجية تحليل النص الفلسفي", name_fr="Analyse d'un texte philosophique",
         description_ar="يُعتمد عندما يكون الموضوع نصا فلسفيا متبوعا بمطلب: حلل النص وناقشه.",
         cues=["حلل النص", "حلّل النص", "النص", "ناقشه", "texte", "analysez le texte"],
         steps=[
             _s("المقدمة", "حدّد المجزوءة والمفهوم، ضع النص داخل إطاره الإشكالي، صُغ الإشكال، واطرح الأسئلة الموجهة للتحليل والمناقشة.", "Introduction"),
             _s("العرض (التحليل)", "حدّد أطروحة النص، اشرح المفاهيم الأساسية، حلّل العلاقات بين المفاهيم، استخرج البنية الحجاجية واشرح الأساليب الحجاجية، ثم أبرز قيمة الأطروحة وحدودها.", "Analyse"),
             _s("المناقشة", "قدّم مواقف فلسفية مؤيدة ثم مواقف معارضة أو مختلفة، قارن بينها وناقش قوة الأطروحة وحدودها.", "Discussion"),
             _s("الخاتمة (التركيب)", "ركّب نتائج التحليل والمناقشة، قدّم خلاصة فلسفية، وأجب عن الإشكال المطروح في المقدمة.", "Synthèse"),
         ]),
    dict(question_type="quote", name_ar="منهجية تحليل القولة الفلسفية", name_fr="Analyse d'une citation",
         description_ar="يُعتمد عندما يكون الموضوع قولة قصيرة متبوعة بسؤال: أوضح مضمون القولة وبيّن أطروحتها...",
         cues=["القولة", "قولة", "أوضح مضمون", "citation"],
         steps=[
             _s("تأطير القولة", "حدّد المجزوءة والمفهوم الذي تندرج ضمنه القولة، ومهّد للإشكال انطلاقا من مفارقة أو سياق.", "Cadrage"),
             _s("تحديد المفاهيم الأساسية", "استخرج المفاهيم المركزية في القولة وحدّد دلالتها في سياقها.", "Concepts"),
             _s("استخراج الأطروحة", "عبّر عن أطروحة القولة بأسلوبك دون نسخها حرفيا.", "Thèse"),
             _s("صياغة الإشكال", "حوّل التوتر الذي تثيره القولة إلى أسئلة إشكالية مترابطة.", "Problématique"),
             _s("تحليل العلاقات المفاهيمية", "بيّن كيف ترتبط المفاهيم فيما بينها لتبني الأطروحة.", "Relations conceptuelles"),
             _s("بناء الحجاج", "أعد بناء الحجج الممكنة التي تدعم الأطروحة مع أمثلة.", "Argumentation"),
             _s("المناقشة", "ناقش الأطروحة بمواقف فلسفية أخرى مؤيدة ومعارضة مع ذكر أصحابها بدقة.", "Discussion"),
             _s("التركيب والاستنتاج", "استخلص موقفا مركبا يجيب عن الإشكال.", "Synthèse"),
         ]),
    dict(question_type="problematic", name_ar="منهجية السؤال الإشكالي المفتوح", name_fr="Question problématique ouverte",
         description_ar="يُعتمد عندما يكون الموضوع سؤالا فلسفيا مفتوحا (هل...؟ إلى أي حد...؟).",
         cues=["هل", "إلى أي حد", "إلى أيّ حدّ", "est-ce que", "peut-on", "dans quelle mesure"],
         steps=[
             _s("فهم صيغة السؤال", "حلّل صيغة السؤال: أداة الاستفهام، ما تفترضه من أجوبة ممكنة (نعم/لا، إلى حد ما).", "Comprendre la formulation"),
             _s("تحديد المفاهيم", "حدّد المفاهيم الواردة في السؤال وعرّفها تعريفا أوليا.", "Définir les concepts"),
             _s("تحديد العلاقة الإشكالية", "بيّن العلاقة بين المفاهيم وما تحمله من توتر أو مفارقة.", "Relation problématique"),
             _s("صياغة الإشكال", "صُغ الإشكال في أسئلة مترابطة تنطلق من السؤال المطروح.", "Problématique"),
             _s("تحليل الأطروحات الممكنة", "حلّل الأطروحة التي يفترضها السؤال ومسلماتها.", "Thèses possibles"),
             _s("الحجج والأمثلة", "دعّم التحليل بحجج وأمثلة واضحة.", "Arguments et exemples"),
             _s("مناقشة المواقف الفلسفية", "ناقش بمواقف فلسفية مختلفة مع نسبة كل موقف لصاحبه بدقة.", "Discussion"),
             _s("تركيب الإجابة", "قدّم خلاصة مركبة تجيب عن السؤال وتبيّن رأيك المعلل.", "Synthèse"),
         ]),
    dict(question_type="conceptual", name_ar="السؤال المفاهيمي", name_fr="Question conceptuelle",
         description_ar="سؤال يطلب تعريف مفهوم أو التمييز بين مفهومين (ما المقصود بـ...؟ عرّف...).",
         cues=["ما المقصود", "عرّف", "عرف", "حدد دلالة", "ما الفرق بين", "définissez", "qu'est-ce que"],
         steps=[
             _s("التعريف المتداول", "ابدأ بالدلالة المتداولة للمفهوم.", "Sens courant"),
             _s("الدلالة الفلسفية", "قدّم الدلالة الفلسفية واذكر إن أمكن الفيلسوف الذي حدّدها بهذا المعنى.", "Sens philosophique"),
             _s("العلاقات والتمييزات", "ميّز المفهوم عن المفاهيم القريبة منه وبيّن علاقته بها.", "Distinctions"),
             _s("مثال", "وضّح بمثال مناسب.", "Exemple"),
         ]),
    dict(question_type="knowledge", name_ar="السؤال المعرفي", name_fr="Question de connaissance",
         description_ar="سؤال يطلب استحضار موقف أو أطروحة فيلسوف (اعرض موقف...، ما تصور...؟).",
         cues=["اعرض موقف", "ما تصور", "ما موقف", "بيّن موقف", "exposez la position"],
         steps=[
             _s("تحديد الإطار", "حدّد المفهوم والإشكال الذي يندرج فيه الموقف المطلوب.", "Cadre"),
             _s("عرض الأطروحة", "اعرض أطروحة الفيلسوف بأمانة ودون نسب أفكار ليست له.", "Thèse de l'auteur"),
             _s("الحجج", "اذكر الحجج التي يعتمدها مع أمثلة.", "Arguments"),
             _s("التمييز بين الموقف والتأويل", "ميّز بين ما قاله الفيلسوف فعلا وبين تأويلك الخاص.", "Position vs interprétation"),
         ]),
    dict(question_type="discussion", name_ar="سؤال المناقشة", name_fr="Question de discussion",
         description_ar="سؤال يطلب مناقشة أطروحة أو تقييمها (ناقش...، ما قيمة...، ما حدود...).",
         cues=["ناقش", "ما قيمة", "ما حدود", "discutez", "évaluez"],
         steps=[
             _s("استحضار الأطروحة", "ذكّر بالأطروحة المراد مناقشتها باختصار.", "Rappel de la thèse"),
             _s("قيمة الأطروحة", "بيّن ما تضيفه الأطروحة وقوتها الحجاجية.", "Intérêt"),
             _s("حدود الأطروحة", "بيّن حدودها ومسلماتها القابلة للنقد.", "Limites"),
             _s("مواقف مقابلة", "قدّم مواقف فلسفية مؤيدة ومعارضة مع نسبتها لأصحابها بدقة.", "Positions opposées"),
             _s("خلاصة المناقشة", "اختم بموقف مركب ومعلل.", "Conclusion"),
         ]),
    dict(question_type="synthesis", name_ar="السؤال التركيبي", name_fr="Question de synthèse",
         description_ar="سؤال يطلب استخلاص خلاصة أو تركيب نتائج تحليل (ركّب...، استخلص...).",
         cues=["ركب", "ركّب", "استخلص", "تركيب", "synthétisez", "concluez"],
         steps=[
             _s("استحضار الإشكال", "ذكّر بالإشكال الأساسي.", "Rappel du problème"),
             _s("حصيلة التحليل والمناقشة", "اجمع نتائج التحليل والمناقشة في فقرة متماسكة.", "Bilan"),
             _s("الموقف الشخصي المعلل", "قدّم رأيا شخصيا معللا ومنسجما مع ما سبق.", "Position personnelle argumentée"),
         ]),
]

# Default marking grid. Commonly used structure for the national exam; check it against the
# official reference framework in force before relying on it (reviewed=False).
DEFAULT_RUBRIC = dict(
    name="شبكة التصحيح الافتراضية (الفهم، التحليل، المناقشة، التركيب، الجوانب الشكلية)",
    note="بنية شائعة لتقويم الإنشاء الفلسفي في الامتحان الوطني. يجب التحقق منها من طرف أستاذ الفلسفة ومقارنتها بالإطار المرجعي الرسمي الساري قبل اعتمادها. العلامة المقترحة من الذكاء الاصطناعي ليست علامة رسمية.",
    criteria=[
        {"key": "comprehension", "label_ar": "الفهم", "label_fr": "Compréhension", "points": 4,
         "guidance_ar": "تأطير الموضوع، تحديد المفهوم، صياغة الإشكال والأسئلة."},
        {"key": "analysis", "label_ar": "التحليل", "label_fr": "Analyse", "points": 5,
         "guidance_ar": "تحديد الأطروحة، شرح المفاهيم وعلاقاتها، الحجاج والأمثلة."},
        {"key": "discussion", "label_ar": "المناقشة", "label_fr": "Discussion", "points": 5,
         "guidance_ar": "قيمة الأطروحة وحدودها، مواقف فلسفية منسوبة بدقة."},
        {"key": "synthesis", "label_ar": "التركيب", "label_fr": "Synthèse", "points": 3,
         "guidance_ar": "خلاصة تجيب عن الإشكال وموقف معلل."},
        {"key": "form", "label_ar": "الجوانب الشكلية", "label_fr": "Forme", "points": 3,
         "guidance_ar": "تماسك العرض، سلامة اللغة، وضوح الكتابة."},
    ],
)

# --------------------------------------------------------------------------- philosophers
def _p(concept, module, position_ar, position_fr=""):
    return {"concept": concept, "module_ar": module, "position_ar": position_ar, "position_fr": position_fr}


H, K, P, M = "الوضع البشري", "المعرفة", "السياسة", "الأخلاق"

PHILOSOPHERS = [
    ("descartes", "روني ديكارت", "René Descartes", "1596–1650", "فيلسوف فرنسي، من رواد العقلانية الحديثة.",
     [_p("الشخص", H, "يؤسس هوية الشخص على الفكر/الوعي: الذات تدرك نفسها بوصفها ذاتا مفكرة.", "L'identité repose sur la pensée."),
      _p("الحقيقة", K, "البداهة العقلية (الوضوح والتميز) معيار الحقيقة.", "L'évidence rationnelle, critère du vrai.")],
     "الفكر، الوعي، البداهة، الشك المنهجي", "Méditations métaphysiques\nDiscours de la méthode"),
    ("locke", "جون لوك", "John Locke", "1632–1704", "فيلسوف إنجليزي تجريبي.",
     [_p("الشخص", H, "هوية الشخص قائمة على الشعور (الوعي) والذاكرة التي تربط الحاضر بالماضي.", "Identité = conscience et mémoire.")],
     "الشعور، الذاكرة، الهوية الشخصية", "Essai sur l'entendement humain"),
    ("hume", "ديفيد هيوم", "David Hume", "1711–1776", "فيلسوف اسكتلندي تجريبي.",
     [_p("الشخص", H, "ينتقد فكرة هوية ثابتة: ما نسميه الأنا مجموعة إدراكات حسية متعاقبة.", "Le moi, faisceau de perceptions.")],
     "الإدراكات الحسية، الأنا، التجربة", "Traité de la nature humaine"),
    ("kant", "إيمانويل كانط", "Emmanuel Kant", "1724–1804", "فيلسوف ألماني، صاحب الفلسفة النقدية.",
     [_p("الشخص", H, "الشخص كائن عاقل غاية في ذاته، له كرامة لا ثمن، فلا يعامل كمجرد وسيلة.", "Fin en soi, dignité."),
      _p("الواجب", M, "الواجب الأخلاقي أمر مطلق مصدره العقل، والفعل الأخلاقي هو ما يتم احتراما للواجب.", "Impératif catégorique.")],
     "الكرامة، الغاية، الأمر المطلق، الإرادة الطيبة", "Fondements de la métaphysique des mœurs\nCritique de la raison pratique"),
    ("sartre", "جون بول سارتر", "Jean-Paul Sartre", "1905–1980", "فيلسوف وأديب فرنسي، من أبرز ممثلي الوجودية.",
     [_p("الشخص", H, "الوجود يسبق الماهية: الإنسان مشروع يصنع ذاته بحرية ويتحمل مسؤولية اختياراته.", "L'existence précède l'essence."),
      _p("الغير", H, "الغير وسيط ضروري بيني وبين ذاتي، فنظرته تكشف لي جوانب من وجودي (مثال الخجل).", "Autrui médiateur."),
      _p("الحرية", M, "الإنسان محكوم عليه بأن يكون حرا: لا يستطيع التنصل من حريته ومسؤوليته.", "Condamné à être libre.")],
     "المشروع، الحرية، المسؤولية، الوجود", "L'existentialisme est un humanisme\nL'Être et le Néant"),
    ("hegel", "فريدريك هيغل", "G. W. F. Hegel", "1770–1831", "فيلسوف ألماني، صاحب الجدل المثالي.",
     [_p("الغير", H, "الوعي بالذات يمر عبر اعتراف الغير، وتوضح ذلك جدلية السيد والعبد.", "Dialectique du maître et de l'esclave."),
      _p("التاريخ", H, "التاريخ مسار عقلاني يتحقق فيه الروح والعقل تدريجيا.", "La raison dans l'histoire."),
      _p("الدولة", P, "الدولة تجسيد للعقل والحياة الأخلاقية الجماعية.", "L'État, réalisation de la raison.")],
     "الاعتراف، الجدل، الروح، العقل", "Phénoménologie de l'esprit\nPrincipes de la philosophie du droit\nLa raison dans l'histoire"),
    ("marx", "كارل ماركس", "Karl Marx", "1818–1883", "فيلسوف واقتصادي ألماني، صاحب المادية التاريخية.",
     [_p("التاريخ", H, "الصراع الطبقي محرك التاريخ، والناس يصنعون تاريخهم في ظروف موروثة لم يختاروها.", "Lutte des classes."),
      _p("الدولة", P, "الدولة أداة في يد الطبقة المسيطرة اقتصاديا.", "L'État, instrument de la classe dominante.")],
     "الصراع الطبقي، المادية التاريخية، البنية التحتية", "Manifeste du Parti communiste\nLe 18 Brumaire de Louis Bonaparte"),
    ("spinoza", "باروخ سبينوزا", "Baruch Spinoza", "1632–1677", "فيلسوف هولندي عقلاني.",
     [_p("الشخص", H, "يعتقد الناس أنهم أحرار لأنهم واعون بأفعالهم وجاهلون بالأسباب التي تحددها.", "Illusion du libre arbitre."),
      _p("الحرية", M, "الحرية الحقيقية هي معرفة الضرورة والعيش وفق العقل.", "Liberté et nécessité."),
      _p("الدولة", P, "غاية الدولة تحرير الأفراد من الخوف وضمان حريتهم.", "La fin de l'État est la liberté.")],
     "الضرورة، الحرية، العقل", "Éthique\nTraité théologico-politique"),
    ("hobbes", "توماس هوبز", "Thomas Hobbes", "1588–1679", "فيلسوف إنجليزي، من منظري العقد الاجتماعي.",
     [_p("الدولة", P, "في حالة الطبيعة تسود حرب الكل ضد الكل، فيتعاقد الأفراد لإقامة سلطة قوية تضمن الأمن.", "État de nature et contrat."),
      _p("الحق والعدالة", P, "الحق الطبيعي هو حرية كل فرد في استعمال قوته لحفظ حياته.", "Droit naturel.")],
     "حالة الطبيعة، التعاقد، السيادة", "Léviathan"),
    ("rousseau", "جون جاك روسو", "Jean-Jacques Rousseau", "1712–1778", "فيلسوف سويسري-فرنسي، من منظري العقد الاجتماعي.",
     [_p("الحق والعدالة", P, "القوة لا تؤسس حقا؛ الحق يقوم على التعاقد والإرادة العامة.", "La force ne fait pas droit."),
      _p("الدولة", P, "مشروعية الدولة تستمد من الإرادة العامة.", "Volonté générale.")],
     "الإرادة العامة، التعاقد، الحق المدني", "Du contrat social"),
    ("machiavelli", "نيكولا ماكيافيلي", "Nicolas Machiavel", "1469–1527", "مفكر سياسي إيطالي.",
     [_p("الدولة", P, "على الحاكم أن يجمع بين القوة والمكر (صورة الأسد والثعلب) للحفاظ على الدولة.", "Le lion et le renard.")],
     "القوة، المكر، الأمير", "Le Prince"),
    ("weber", "ماكس فيبر", "Max Weber", "1864–1920", "عالم اجتماع ألماني.",
     [_p("العنف", P, "الدولة هي الجهة التي تحتكر الاستعمال المشروع للعنف المادي داخل مجال ترابي معين.", "Monopole de la violence légitime.")],
     "المشروعية، العنف المشروع، الدولة", "Le savant et le politique"),
    ("ibn-khaldun", "عبد الرحمن ابن خلدون", "Ibn Khaldoun", "1332–1406", "مؤرخ ومفكر عربي، صاحب المقدمة.",
     [_p("الدولة", P, "العصبية أساس قيام الدولة، والدولة تمر بأطوار من النشأة إلى الانحلال.", "L'asabiyya fonde l'État."),
      _p("التاريخ", H, "التاريخ في ظاهره إخبار وفي باطنه نظر وتحقيق، فيجب نقد الأخبار.", "Critique des récits historiques.")],
     "العصبية، العمران، أطوار الدولة", "Al-Muqaddima"),
    ("aristotle", "أرسطو", "Aristote", "384–322 ق.م", "فيلسوف يوناني.",
     [_p("السعادة", M, "السعادة هي الخير الأسمى، وهي نشاط للنفس وفق الفضيلة.", "Le bonheur, bien suprême."),
      _p("الأخلاق", M, "الفضيلة وسط بين رذيلتين: إفراط وتفريط.", "Juste milieu.")],
     "الخير الأسمى، الفضيلة، الوسط", "Éthique à Nicomaque"),
    ("epicurus", "أبيقور", "Épicure", "341–270 ق.م", "فيلسوف يوناني.",
     [_p("السعادة", M, "اللذة بداية الحياة السعيدة وغايتها، بمعنى غياب ألم الجسد واضطراب النفس، مع الاعتدال في الرغبات.", "Ataraxie et aponie.")],
     "اللذة، الطمأنينة، الاعتدال", "Lettre à Ménécée"),
    ("freud", "سيغموند فرويد", "Sigmund Freud", "1856–1939", "طبيب نمساوي، مؤسس التحليل النفسي.",
     [_p("الشخص", H, "جزء كبير من الحياة النفسية لاشعوري، فالأنا ليس سيد نفسه بالكامل.", "L'inconscient.")],
     "اللاشعور، الهو، الأنا، الأنا الأعلى", "Introduction à la psychanalyse"),
    ("merleau-ponty", "موريس ميرلوبونتي", "Maurice Merleau-Ponty", "1908–1961", "فيلسوف فرنسي فينومينولوجي.",
     [_p("الغير", H, "معرفة الغير ممكنة عبر التواصل والحوار والتجربة المشتركة.", "Communication avec autrui.")],
     "الجسد، الإدراك، التواصل", "Phénoménologie de la perception"),
    ("bachelard", "غاستون باشلار", "Gaston Bachelard", "1884–1962", "فيلسوف علم فرنسي.",
     [_p("النظرية والتجربة", K, "المعرفة العلمية تُبنى بالقطيعة مع المعرفة العامية وتجاوز العوائق الإبستمولوجية.", "Obstacle épistémologique."),
      _p("الحقيقة", K, "الحقيقة العلمية تُبنى عبر تصحيح الأخطاء السابقة.", "Vérité et rectification des erreurs.")],
     "العائق الإبستمولوجي، القطيعة، العقلانية التطبيقية", "La formation de l'esprit scientifique"),
    ("popper", "كارل بوبر", "Karl Popper", "1902–1994", "فيلسوف علم نمساوي-بريطاني.",
     [_p("النظرية والتجربة", K, "معيار علمية النظرية هو قابليتها للتكذيب بالتجربة.", "Falsifiabilité.")],
     "القابلية للتكذيب، الاختبار", "La logique de la découverte scientifique"),
    ("claude-bernard", "كلود برنار", "Claude Bernard", "1813–1878", "عالم فيزيولوجيا فرنسي.",
     [_p("النظرية والتجربة", K, "المنهج التجريبي: ملاحظة، فرضية، تجربة، ثم استنتاج؛ والتجربة هي الحكم على الفرضية.", "Méthode expérimentale.")],
     "الملاحظة، الفرضية، التجربة", "Introduction à l'étude de la médecine expérimentale"),
    ("einstein", "ألبرت آينشتاين", "Albert Einstein", "1879–1955", "فيزيائي ألماني الأصل.",
     [_p("النظرية والتجربة", K, "المفاهيم والنظريات العلمية إبداعات حرة للعقل، والتجربة تختبرها.", "Concepts, libres créations de l'esprit.")],
     "العقل، البناء النظري", "L'évolution des idées en physique (avec L. Infeld)"),
    ("nietzsche", "فريدريك نيتشه", "Friedrich Nietzsche", "1844–1900", "فيلسوف ألماني.",
     [_p("الحقيقة", K, "ينتقد التصور التقليدي للحقيقة: ما نسميه حقائق اصطلاحات لغوية ونافعة نسينا طابعها الوهمي.", "Critique de la vérité.")],
     "الوهم، اللغة، الاستعارة", "Vérité et mensonge au sens extra-moral"),
    ("heidegger", "مارتن هايدغر", "Martin Heidegger", "1889–1976", "فيلسوف ألماني.",
     [_p("الحقيقة", K, "الحقيقة انكشاف ولاتحجب للموجود، وماهيتها الحرية.", "Vérité comme dévoilement.")],
     "الانكشاف، الوجود، الحرية", "De l'essence de la vérité"),
    ("rawls", "جون رولز", "John Rawls", "1921–2002", "فيلسوف سياسي أمريكي.",
     [_p("الحق والعدالة", P, "العدالة إنصاف: مبادئها تُختار من وراء حجاب الجهل (مبدأ الحرية ومبدأ الاختلاف).", "Justice comme équité.")],
     "الإنصاف، حجاب الجهل، مبدأ الاختلاف", "Théorie de la justice"),
    ("dilthey", "فيلهلم ديلتاي", "Wilhelm Dilthey", "1833–1911", "فيلسوف ألماني.",
     [_p("مسألة العلمية في العلوم الإنسانية", K, "نفسر الطبيعة ونفهم الحياة النفسية: العلوم الإنسانية تعتمد الفهم لا التفسير السببي وحده.", "Expliquer / comprendre.")],
     "الفهم، التفسير، علوم الروح", "Introduction aux sciences de l'esprit"),
    ("leibniz", "غوتفريد لايبنيز", "G. W. Leibniz", "1646–1716", "فيلسوف ورياضي ألماني.",
     [_p("الحقيقة", K, "يميز بين حقائق العقل (ضرورية) وحقائق الواقع (عرضية).", "Vérités de raison / de fait.")],
     "حقائق العقل، حقائق الواقع، مبدأ السبب الكافي", "Monadologie"),
]

CONCEPTS = [
    ("الشخص", "la personne", H, "الكائن الإنساني بوصفه ذاتا واعية ومسؤولة، حاملة لقيمة أخلاقية وحقوق."),
    ("الهوية الشخصية", "l'identité personnelle", H, "ما يجعل الشخص هو نفسه رغم التغيرات عبر الزمن."),
    ("الوعي", "la conscience", H, "إدراك الذات لنفسها ولأفعالها وللعالم."),
    ("اللاشعور", "l'inconscient", H, "جانب من الحياة النفسية لا يدركه الشخص مباشرة ويؤثر في سلوكه (التحليل النفسي)."),
    ("الكرامة", "la dignité", H, "القيمة المطلقة للشخص التي تجعله غاية لا وسيلة."),
    ("الغير", "autrui", H, "الآخر من الناس بوصفه ذاتا مثلي ومختلفة عني في الآن نفسه."),
    ("التاريخ", "l'histoire", H, "مجموع الأحداث الإنسانية الماضية، والمعرفة التي تدرسها."),
    ("المعرفة التاريخية", "la connaissance historique", H, "معرفة الماضي الإنساني انطلاقا من الوثائق والآثار."),
    ("النظرية", "la théorie", K, "نسق من المفاهيم والقوانين يفسر مجموعة من الظواهر."),
    ("التجربة", "l'expérience", K, "معطى حسي أو اختبار منظم لفرضية في العلم (التجريب)."),
    ("التجريب", "l'expérimentation", K, "إنتاج ظاهرة في شروط مضبوطة لاختبار فرضية."),
    ("العقلانية العلمية", "la rationalité scientifique", K, "النشاط العقلي المنظم الذي يبني المعرفة العلمية."),
    ("العلوم الإنسانية", "les sciences humaines", K, "العلوم التي تدرس الإنسان وسلوكه وإنتاجاته."),
    ("التفسير", "l'explication", K, "رد الظاهرة إلى أسبابها أو قوانينها."),
    ("الفهم", "la compréhension", K, "إدراك معنى الظاهرة الإنسانية ودلالتها من الداخل."),
    ("الحقيقة", "la vérité", K, "مطابقة الفكر للواقع أو انسجام الفكر مع ذاته، حسب التصورات."),
    ("الرأي", "l'opinion", K, "حكم غير مؤسس على برهان كاف."),
    ("الدولة", "l'État", P, "مؤسسة سياسية ذات سيادة تمارس السلطة على شعب داخل مجال ترابي."),
    ("السلطة", "le pouvoir", P, "القدرة على التأثير في الغير وتوجيه سلوكه."),
    ("المشروعية", "la légitimité", P, "ما يجعل السلطة مقبولة ومبررة."),
    ("العنف", "la violence", P, "استعمال القوة لإلحاق الأذى أو للإكراه."),
    ("الحق", "le droit", P, "ما يحق للفرد المطالبة به، ومجموع القواعد التي تنظم العلاقات بين الناس."),
    ("العدالة", "la justice", P, "مبدأ يقتضي إعطاء كل ذي حق حقه، ومؤسسة تطبق القانون."),
    ("الإنصاف", "l'équité", P, "تطبيق العدالة مع مراعاة خصوصية الحالات."),
    ("الواجب", "le devoir", M, "إلزام أخلاقي أو اجتماعي يفرض على الإنسان فعلا أو تركا."),
    ("السعادة", "le bonheur", M, "حالة رضا دائم وكامل، تختلف تصوراتها بين اللذة والفضيلة."),
    ("الحرية", "la liberté", M, "قدرة الإنسان على الاختيار والفعل دون إكراه."),
    ("الحتمية", "le déterminisme", M, "القول بأن كل ظاهرة محددة بأسباب ضرورية."),
    ("الإرادة", "la volonté", M, "القدرة على اتخاذ القرار والفعل عن وعي."),
    ("الأطروحة", "la thèse", "منهجية", "الفكرة الأساسية التي يدافع عنها صاحب النص أو القولة."),
    ("الإشكال", "la problématique", "منهجية", "صياغة الصعوبة الفلسفية التي يطرحها الموضوع في أسئلة مترابطة."),
    ("الحجاج", "l'argumentation", "منهجية", "مجموع الحجج والأساليب التي تُستعمل للإقناع بأطروحة."),
    ("المفارقة", "le paradoxe", "منهجية", "تعارض ظاهري بين فكرتين يثير التفكير."),
    ("المناقشة", "la discussion", "منهجية", "تقييم الأطروحة ببيان قيمتها وحدودها ومقارنتها بمواقف أخرى."),
    ("التركيب", "la synthèse", "منهجية", "خلاصة تجمع نتائج التحليل والمناقشة وتجيب عن الإشكال."),
]


def seed_philosophy() -> dict:
    created = {}
    if PhiloMethod.query.count() == 0:
        for m in METHODS:
            db.session.add(PhiloMethod(question_type=m["question_type"], name_ar=m["name_ar"], name_fr=m["name_fr"],
                                       description_ar=m["description_ar"], steps_json=json.dumps(m["steps"], ensure_ascii=False),
                                       cues_json=json.dumps(m["cues"], ensure_ascii=False), reviewed=False))
        created["methods"] = len(METHODS)
    if PhiloRubric.query.count() == 0:
        db.session.add(PhiloRubric(name=DEFAULT_RUBRIC["name"], note=DEFAULT_RUBRIC["note"], is_default=True,
                                   criteria_json=json.dumps(DEFAULT_RUBRIC["criteria"], ensure_ascii=False)))
        created["rubrics"] = 1
    if Philosopher.query.count() == 0:
        for slug, ar, fr, era, bio, positions, concepts, sources in PHILOSOPHERS:
            db.session.add(Philosopher(slug=slug, name_ar=ar, name_fr=fr, era=era, bio_ar=bio,
                                       positions_json=json.dumps(positions, ensure_ascii=False),
                                       concepts=concepts.replace("، ", ","), sources=sources, origin="seed", reviewed=False))
        created["philosophers"] = len(PHILOSOPHERS)
    if PhiloConcept.query.count() == 0:
        for ar, fr, module, definition in CONCEPTS:
            db.session.add(PhiloConcept(term_ar=ar, term_fr=fr, module_ar=module, definition_ar=definition, origin="seed"))
        created["concepts"] = len(CONCEPTS)
    db.session.flush()
    return created
