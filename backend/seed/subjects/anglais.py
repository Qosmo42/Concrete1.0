"""English — 2BAC (all streams), starter library: thematic units, language and writing.

Lessons are written in English with French notes where useful. Original texts and examples only:
no passage is copied from a textbook or a past exam.
"""
SUBJECT = "anglais"
SOURCE_REF = ("Usual 2BAC English syllabus organisation in Morocco (thematic units, language, functions, writing). "
              "Indicative structure, to be checked by the English teacher.")

UNITS = [
    dict(slug="en-u1-themes", title="Thematic units", title_ar="الوحدات الموضوعاتية", chapters=[
        dict(
            slug="en-c1-education", title="Formal, informal and non-formal education", title_ar="التعليم النظامي وغير النظامي",
            lessons=[dict(
                slug="en-l1-education", title="Education: vocabulary, ideas and debate",
                summary="""Formal education happens in schools with a curriculum and certificates; informal education is learning
from daily life; non-formal education is organised learning outside the school system (clubs, NGOs, training).
Key debate topics: school dropout, distance learning, lifelong learning.""",
                content="""
### 1. Key distinctions
| Type | Where / how | Example |
|---|---|---|
| **Formal** | schools, universities; curriculum, exams, diplomas | the Baccalaureate |
| **Non-formal** | organised but outside school; flexible | literacy classes, a coding club |
| **Informal** | everyday life, no plan | learning to cook from a parent |

### 2. Useful vocabulary
compulsory, curriculum, to drop out (of school), dropout rate, literacy / illiteracy, vocational training,
distance learning, scholarship, tuition fees, lifelong learning, rote learning, critical thinking, to enrol.

### 3. Expressing opinion and arguing
- *In my opinion / From my point of view / I strongly believe that…*
- *On the one hand… on the other hand… / However / Nevertheless / Moreover / Furthermore.*
- *To sum up / All in all / In conclusion.*

### 4. Sample paragraph (original)
> In my opinion, non-formal education deserves more attention. Many teenagers who drop out of school still want to
> learn, but they need flexible programmes. Moreover, short vocational courses can help them find a job. However,
> such programmes should be recognised by employers; otherwise, learners may feel their efforts are wasted.
""",
                key_points=["Formal = school system with diplomas.", "Non-formal = organised, outside school.",
                            "Informal = everyday, unplanned learning.", "Linkers: moreover, however, otherwise, to sum up."],
                mistakes=["'informations' (uncountable: information).", "'to drop out school' → to drop out OF school."],
            )],
            qcm=[
                ("Learning to fix a bike by watching your uncle is:", ["formal education", "non-formal education", "informal education", "vocational training"], [2],
                 "No plan, no institution: informal."),
                ("Choose the correct sentence:", ["He dropped out school.", "He dropped out of school.", "He dropped school out.", "He dropped off school."], [1],
                 "Phrasal verb: drop out of."),
            ],
            vf=[("'Information' is an uncountable noun in English.", True, "We say 'a piece of information', never 'informations'.")],
            exercises=[dict(
                slug="en-ex1-education", title="Writing: should distance learning replace classrooms?", kind="application", difficulty=2, duration=30,
                statement="""
Write a short argumentative paragraph (120–150 words): *Should online courses replace traditional classrooms?*
Use at least four linking words and give one example.
""",
                correction="""
**What a good answer contains (model plan, not the only correct answer):**
1. **Topic sentence** stating a clear position, e.g. *Online courses should complement, not replace, classrooms.*
2. **Argument 1 + example**: flexibility (students in rural areas, recorded lessons).
3. **Argument 2 / concession**: *However*, lack of social interaction, need for discipline, unequal internet access.
4. **Conclusion**: *To sum up*, a blended approach.
Check: correct linkers (*moreover, however, for instance, to sum up*), present simple for general truths,
modal verbs for recommendations (*should, could*).
""")],
            terms=[("Lifelong learning", "التعلم مدى الحياة", "Continuing to learn throughout one's life, beyond school.",
                    "Apprendre à tout âge.")],
        ),
        dict(
            slug="en-c2-sustainable", title="Sustainable development", title_ar="التنمية المستدامة",
            lessons=[dict(
                slug="en-l2-sustainable", title="Sustainable development: vocabulary and functions",
                summary="""Sustainable development meets present needs without compromising the ability of future generations to
meet theirs. Useful language: cause and effect, suggestions and recommendations.""",
                content="""
### 1. Definition
Development that *meets the needs of the present without compromising the ability of future generations to meet
their own needs* (the widely quoted definition from the 1987 UN "Brundtland" report).

### 2. Vocabulary
renewable energy, fossil fuels, carbon footprint, greenhouse gases, global warming, deforestation, recycling,
water scarcity, drought, biodiversity, to raise awareness, to reduce / reuse / recycle.

### 3. Function: cause and effect
*because (of) / due to / as a result / therefore / consequently / lead to / result in.*
> *Deforestation leads to soil erosion.* · *Due to the drought, crops failed.*

### 4. Function: suggestions
*Why don't we…? / How about + V-ing? / Let's… / You'd better… / I suggest (that) we + base verb.*
""",
                key_points=["Brundtland definition of sustainable development.", "Cause: because of, due to + noun.",
                            "Effect: as a result, therefore, lead to.", "Suggest that + subject + base verb."],
                mistakes=["'because of' + clause (use 'because' + clause).", "'I suggest to go' → I suggest going / that we go."],
            )],
            qcm=[("Complete: '___ the drought, water prices went up.'", ["Because", "Due to", "Therefore", "So that"], [1], "Due to + noun phrase.")],
            vf=[("'How about using public transport?' is a suggestion.", True, "How about + V-ing.")],
            exercises=[],
            terms=[("Carbon footprint", "البصمة الكربونية", "Total greenhouse gases caused by a person, product or activity.",
                    "Votre « empreinte » en CO₂.")],
        ),
        dict(
            slug="en-c3-women", title="Women and power", title_ar="المرأة والسلطة",
            lessons=[dict(
                slug="en-l3-women", title="Gender equality: vocabulary, expressing opinion",
                summary="""This unit discusses women's participation in politics, education and the economy. Useful
language: agreeing and disagreeing, comparing, expressing opinion with nuance.""",
                content="""
### 1. Vocabulary
gender equality, empowerment, discrimination, glass ceiling, stereotype, to be underrepresented, decision-making,
equal pay, maternity leave, NGO, to campaign for.

### 2. Agreeing / disagreeing
- Agree: *I couldn't agree more. / That's exactly what I think.*
- Partly agree: *I see your point, but… / That may be true; however…*
- Disagree: *I'm afraid I disagree. / I don't think that's right.*

### 3. Comparing
*as + adj + as* / *more … than* / *the most …* / *fewer women than men hold…*
""",
                key_points=["Glass ceiling = invisible barrier to promotion.", "Nuanced disagreement: I see your point, but…",
                            "Fewer + countable / less + uncountable."],
                mistakes=["'less women' → fewer women.", "'I am agree' → I agree."],
            )],
            qcm=[("Choose the correct form:", ["I am agree with you.", "I agree with you.", "I agreeing with you.", "I am agreed you."], [1], "Agree is a verb.")],
            vf=[],
            exercises=[],
            terms=[("Empowerment", "التمكين", "Giving people the power and confidence to control their lives and decisions.",
                    "Donner aux personnes les moyens d'agir.")],
        ),
        dict(
            slug="en-c4-science", title="Advances in science and technology", title_ar="تقدم العلوم والتكنولوجيا",
            lessons=[dict(
                slug="en-l4-science", title="Science and technology: vocabulary, passive voice in context",
                summary="""Technology changes medicine, communication and work. Scientific texts often use the passive voice to
focus on the action rather than the doer.""",
                content="""
### 1. Vocabulary
breakthrough, invention, discovery, artificial intelligence, genetic engineering, cloning, vaccine, device,
to invent / to discover, cutting-edge, side effects, ethical issues, privacy.

### 2. Passive voice in scientific writing
*be* + past participle. *Penicillin was discovered in 1928.* · *New vaccines are being developed.*
The agent (*by…*) is added only if it matters.

### 3. Expressing purpose and possibility
*so as to / in order to / so that* · *may / might / could* for possibility.
""",
                key_points=["Discover (find what exists) vs invent (create something new).", "Passive: be + past participle.",
                            "Purpose: in order to + base verb."],
                mistakes=["'The telephone was discovered by Bell' → invented.", "Forgetting 'be' in the passive."],
            )],
            qcm=[("'Antibiotics ___ in hospitals every day.'", ["use", "are used", "are using", "used"], [1], "Present simple passive.")],
            vf=[("'Invent' and 'discover' always mean the same thing.", False, "We discover what exists; we invent what is new.")],
            exercises=[],
            terms=[("Breakthrough", "اختراق علمي", "An important discovery or development that helps solve a problem.",
                    "Une avancée majeure.")],
        ),
        dict(
            slug="en-c5-brain-drain", title="Brain drain and international organisations", title_ar="هجرة الأدمغة والمنظمات الدولية",
            lessons=[dict(
                slug="en-l5-brain-drain", title="Brain drain: causes, consequences, solutions",
                summary="""Brain drain is the emigration of highly qualified people. Discuss push and pull factors, consequences
for the home country and possible solutions, using cause/effect and conditional sentences.""",
                content="""
### 1. Key ideas
- **Push factors**: unemployment, low salaries, lack of research funding.
- **Pull factors**: better pay, working conditions, career opportunities.
- **Consequences**: loss of skills and investment for the home country; remittances and networks can partly compensate.
- **Solutions**: research funding, incentives to return, cooperation with the diaspora.

### 2. Vocabulary
to emigrate / immigrate, skilled workers, qualifications, incentives, to retain talent, diaspora, remittances.

### 3. International organisations (vocabulary)
member states, headquarters, to found / to be founded, humanitarian aid, peacekeeping, non-governmental.
""",
                key_points=["Push vs pull factors.", "Emigrate FROM, immigrate TO.", "Solutions: incentives, funding, diaspora links."],
                mistakes=["Confusing emigrate and immigrate.", "'skilled workers' not 'skillful workers' (in this sense)."],
            )],
            qcm=[("Low salaries at home are a ___ factor of brain drain.", ["pull", "push", "neutral", "legal"], [1], "They push people to leave.")],
            vf=[],
            exercises=[],
            terms=[("Brain drain", "هجرة الأدمغة", "The emigration of highly educated or skilled people from their country.",
                    "La fuite des cerveaux.")],
        ),
    ]),
    dict(slug="en-u2-language", title="Language: grammar for the Bac", title_ar="اللغة: القواعد", chapters=[
        dict(
            slug="en-c6-tenses-passive", title="Tenses and the passive voice", title_ar="الأزمنة والمبني للمجهول",
            lessons=[dict(
                slug="en-l6-tenses", title="Tense review and passive transformations",
                summary="""Choose tenses by time and aspect: simple (fact/habit), continuous (in progress), perfect (link to another
time). Passive = be (in the right tense) + past participle.""",
                content="""
### 1. Tense map
| | Simple | Continuous | Perfect |
|---|---|---|---|
| Present | I work | I am working | I have worked |
| Past | I worked | I was working | I had worked |
| Future | I will work | I will be working | I will have worked |

- **Present perfect**: past action with a present result or an unfinished period (*since, for, already, yet, ever*).
- **Past simple**: finished time (*yesterday, in 2010, ago*).

### 2. Passive voice
| Active | Passive |
|---|---|
| They **build** houses. | Houses **are built**. |
| They **built** a school. | A school **was built**. |
| They **have built** a road. | A road **has been built**. |
| They **will build** a bridge. | A bridge **will be built**. |
| They **can build** it. | It **can be built**. |
""",
                key_points=["Present perfect: since/for/already/yet.", "Past simple: finished time (ago, last…).",
                            "Passive: be (same tense) + past participle."],
                mistakes=["'I have seen him yesterday' → I saw him yesterday.", "'It was build' → It was built."],
            )],
            qcm=[
                ("'She ___ in Rabat since 2020.'", ["lives", "lived", "has lived", "is living"], [2], "Since + present perfect."),
                ("Passive of 'They will open a new library':", ["A new library will opened.", "A new library will be opened.",
                  "A new library is opened.", "A new library will have open."], [1], "will be + past participle."),
                ("'I ___ him two days ago.'", ["have met", "met", "meet", "had met"], [1], "'ago' = finished time → past simple."),
            ],
            vf=[("'I have finished my homework yesterday' is correct.", False, "With 'yesterday', use the past simple.")],
            exercises=[dict(
                slug="en-ex6-passive", title="Active to passive", kind="application", difficulty=1, duration=10,
                statement="""
Put into the passive:
1. People speak English all over the world.
2. The teacher has corrected the tests.
3. They were repairing the road last week.
4. You must wear a helmet.
""",
                correction="""
1. English **is spoken** all over the world.
2. The tests **have been corrected** (by the teacher).
3. The road **was being repaired** last week.
4. A helmet **must be worn**.
""")],
            terms=[("Past participle", "اسم المفعول", "Verb form used in perfect tenses and the passive (worked, written, built).",
                    "La 3e colonne des verbes irréguliers.")],
        ),
        dict(
            slug="en-c7-conditionals", title="Conditionals, wishes and regrets", title_ar="الجمل الشرطية والتمني والندم",
            lessons=[dict(
                slug="en-l7-conditionals", title="If-clauses (types 0–3), wish / if only",
                summary="""Type 1 = real future, type 2 = unreal present, type 3 = unreal past. 'Wish' + past simple for the
present, + past perfect for the past.""",
                content="""
### 1. Conditionals
| Type | If-clause | Main clause | Use |
|---|---|---|---|
| 0 | present | present | general truth |
| 1 | present | will + V | possible future |
| 2 | past simple | would + V | unreal present / future |
| 3 | past perfect | would have + p.p. | unreal past |

> *If I had studied, I would have passed.* (type 3) · *If I were you, I would apologise.* (type 2)

### 2. Wishes and regrets
- Present: *I wish / If only I **had** more time.*
- Past: *I wish I **had listened**.* (regret)
- Complaint about others: *I wish you **would** stop.*

### 3. Unless = if … not
*Unless you hurry, you will miss the bus.*
""",
                key_points=["Type 2: if + past, would + V.", "Type 3: if + past perfect, would have + p.p.",
                            "Wish + past perfect = regret.", "Unless = if not."],
                mistakes=["'If I would have known' → If I had known.", "'I wish I can' → I wish I could."],
            )],
            qcm=[
                ("'If I ___ rich, I would travel around the world.'", ["am", "was/were", "will be", "had been"], [1], "Type 2."),
                ("'If she had left earlier, she ___ the train.'", ["would catch", "will catch", "would have caught", "caught"], [2], "Type 3."),
            ],
            vf=[("'Unless you study, you will fail' means 'If you don't study, you will fail'.", True, "Unless = if not.")],
            exercises=[],
            terms=[("Conditional", "الجملة الشرطية", "Sentence with an if-clause expressing a condition and its result.",
                    "La phrase « si… alors… ».")],
        ),
        dict(
            slug="en-c8-reported", title="Reported speech, relative clauses and linking words", title_ar="الكلام المنقول، جمل الوصل وأدوات الربط",
            lessons=[dict(
                slug="en-l8-reported", title="Reported speech, who/which/whose/where, linkers",
                summary="""In reported speech, tenses usually move one step back after a past reporting verb. Relative pronouns
connect clauses (who for people, which for things, whose for possession, where for places).""",
                content="""
### 1. Reported speech (after a past reporting verb)
present → past · present perfect → past perfect · will → would · can → could · *now → then, today → that day,
tomorrow → the next day, here → there*.
> *"I am tired," she said.* → *She said (that) she was tired.*
Questions: *He asked me where I lived.* (no inversion, no 'do'). Orders: *She told me to sit down.*

### 2. Relative clauses
who (people), which (things), that (both, defining only), whose (possession), where (place), when (time).
Non-defining clauses are between commas and never use *that*.

### 3. Linking words
- Contrast: although, even though, however, whereas, despite / in spite of + noun or V-ing.
- Addition: moreover, furthermore, in addition. · Result: therefore, consequently.
""",
                key_points=["Backshift after past reporting verb.", "Reported questions: no inversion.",
                            "Whose = possession.", "Despite + noun/V-ing; although + clause."],
                mistakes=["'He asked me where did I live' → where I lived.", "'Despite it was raining' → Despite the rain / Although it was raining."],
            )],
            qcm=[
                ("'Where do you live?' he asked. → He asked me where ___.", ["do I live", "I lived", "did I live", "I live"], [1], "No inversion + backshift."),
                ("'This is the student ___ father is a doctor.'", ["who", "which", "whose", "whom"], [2], "Possession."),
            ],
            vf=[("'Despite' is followed by a full clause (subject + verb).", False, "Despite + noun / V-ing.")],
            exercises=[],
            terms=[("Reported speech", "الكلام المنقول", "Reporting what someone said without quoting their exact words.",
                    "Le discours indirect.")],
        ),
    ]),
    dict(slug="en-u3-writing", title="Writing and reading skills", title_ar="مهارات الكتابة والقراءة", chapters=[
        dict(
            slug="en-c9-writing", title="Writing for the Bac: email, letter, essay", title_ar="الكتابة: البريد، الرسالة، المقال",
            lessons=[dict(
                slug="en-l9-writing", title="Planning and writing an argumentative essay and a formal email",
                summary="""A good Bac writing task is planned: understand the prompt, brainstorm, outline (introduction, two or
three body paragraphs, conclusion), then write and check grammar, linkers and spelling.""",
                content="""
### 1. Process
1. Read the prompt: type (email, letter, article, essay), audience, purpose, word limit.
2. Brainstorm ideas, choose 2–3 strong ones.
3. Outline, then write; keep one idea per paragraph.
4. Revise: tenses, subject–verb agreement, articles, punctuation, linkers.

### 2. Argumentative essay
- **Introduction**: hook + background + thesis (your position).
- **Body**: topic sentence → explanation → example; one paragraph for a counter-argument (*Admittedly… However…*).
- **Conclusion**: restate the thesis, final thought or recommendation.

### 3. Formal email / letter
*Dear Sir or Madam, / Dear Mr X,* — state the purpose in the first lines — details — request —
*I look forward to hearing from you.* — *Yours faithfully* (name unknown) / *Yours sincerely* (name known).
Avoid contractions and slang in formal writing.
""",
                key_points=["Plan before writing.", "Thesis in the introduction.", "Yours faithfully (unknown name) / sincerely (known name).",
                            "One idea per paragraph."],
                mistakes=["Writing without a clear thesis.", "Using contractions (don't, can't) in a formal letter."],
            )],
            qcm=[("A formal letter that begins 'Dear Sir or Madam' ends with:", ["Yours sincerely", "Yours faithfully", "Best wishes", "Love"], [1],
                  "Name unknown → faithfully.")],
            vf=[("An argumentative essay should state the writer's position in the introduction.", True, "That is the thesis statement.")],
            exercises=[],
            terms=[("Thesis statement", "الأطروحة", "The sentence that states the main position defended in an essay.",
                    "La phrase qui annonce votre point de vue.")],
        ),
    ]),
]
