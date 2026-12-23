r"""Mathématiques — 2BAC (Sciences expérimentales et Sciences mathématiques), starter library.

Formulas use LaTeX between $…$ (rendered by KaTeX in the app). Arithmetic and algebraic
structures are tagged for the Sciences Mathématiques branches only.
"""
SUBJECT = "math"
SOURCE_REF = ("Progression usuelle du programme de mathématiques de 2BAC (Maroc). Structure indicative, "
              "à vérifier par le professeur de la matière.")

SM = "sm-a,sm-b"

UNITS = [
    dict(slug="m-u1-analyse", title="Analyse", title_ar="التحليل", chapters=[
        dict(
            slug="m-c1-limites-continuite", title="Limites et continuité", title_ar="النهايات والاتصال",
            lessons=[dict(
                slug="m-l1-limites-continuite", title="Continuité, TVI et fonction réciproque",
                title_ar="الاتصال ومبرهنة القيم الوسيطة والدالة العكسية",
                summary=r"""Une fonction est continue en $a$ si $\lim_{x\to a} f(x)=f(a)$. Sur un intervalle, une fonction
continue vérifie le théorème des valeurs intermédiaires ; si de plus elle est strictement monotone, elle réalise
une bijection et admet une fonction réciproque continue.""",
                content=r"""
### 1. Continuité
- $f$ est **continue en $a$** si $\lim\limits_{x\to a} f(x) = f(a)$.
- Les polynômes, fonctions rationnelles (sur leur domaine), $\sqrt{x}$, $\sin$, $\cos$ sont continues sur leur domaine.
- Somme, produit, quotient (dénominateur non nul) et composée de fonctions continues sont continues.

### 2. Limites usuelles et formes indéterminées
- Formes indéterminées : $\infty-\infty$, $0\times\infty$, $\dfrac{0}{0}$, $\dfrac{\infty}{\infty}$.
- En $\pm\infty$, un polynôme a la limite de son terme de plus haut degré ; une fraction rationnelle, celle du
  quotient des termes de plus haut degré.
- $\lim\limits_{x\to 0}\dfrac{\sin x}{x}=1$ ; $\lim\limits_{x\to 0}\dfrac{1-\cos x}{x^2}=\dfrac12$.

### 3. Théorème des valeurs intermédiaires (TVI)
Si $f$ est continue sur $[a,b]$, alors pour tout $k$ compris entre $f(a)$ et $f(b)$, l'équation $f(x)=k$
admet **au moins** une solution dans $[a,b]$.

**Corollaire** : si $f$ est continue et **strictement monotone** sur $[a,b]$ et $f(a)\cdot f(b)<0$, l'équation
$f(x)=0$ admet une **unique** solution $\alpha\in\,]a,b[$. On l'encadre par **dichotomie**.

### 4. Fonction réciproque
Si $f$ est continue et strictement monotone sur un intervalle $I$, alors $f$ est une bijection de $I$ sur
$J=f(I)$. Sa réciproque $f^{-1}$ est continue, de même monotonie, et sa courbe est symétrique de celle de $f$
par rapport à la droite $y=x$.

**Exemple** : la fonction racine $n$-ième $x\mapsto \sqrt[n]{x}$ est la réciproque de $x\mapsto x^n$ sur $[0,+\infty[$.
""",
                key_points=[r"Continuité en a : lim f(x) = f(a) quand x → a.",
                            "TVI : continue sur [a,b] ⇒ toute valeur entre f(a) et f(b) est atteinte.",
                            "Continue + strictement monotone + f(a)f(b) < 0 ⇒ solution unique α.",
                            "Fonction réciproque : courbes symétriques par rapport à y = x."],
                mistakes=["Oublier l'hypothèse « strictement monotone » pour conclure à l'unicité.",
                          "Appliquer le TVI à une fonction non continue sur l'intervalle."],
            )],
            qcm=[
                (r"Si $f$ est continue sur $[0,1]$ avec $f(0)=-2$ et $f(1)=3$, alors :",
                 [r"$f$ s'annule au moins une fois sur $[0,1]$", r"$f$ s'annule exactement une fois",
                  r"$f$ est croissante", r"$f$ ne s'annule pas"], [0], "TVI : 0 est entre −2 et 3. L'unicité demanderait la stricte monotonie."),
                (r"$\lim_{x\to+\infty}\dfrac{2x^2-x}{x^2+3}$ vaut :", ["0", "2", r"$+\infty$", "−1"], [1],
                 "Quotient des termes de plus haut degré : 2x²/x² = 2."),
                (r"$\lim_{x\to 0}\dfrac{\sin 3x}{x}$ vaut :", ["1", "3", "0", "1/3"], [1], "sin(3x)/x = 3 · sin(3x)/(3x) → 3."),
            ],
            vf=[("Une fonction continue et strictement croissante sur un intervalle admet une fonction réciproque continue.", True,
                 "C'est le théorème de la bijection."),
                ("La courbe de f⁻¹ est symétrique de celle de f par rapport à l'axe des abscisses.", False,
                 "La symétrie se fait par rapport à la droite y = x.")],
            exercises=[dict(
                slug="m-ex1-tvi", title="Existence et encadrement d'une solution", difficulty=2, duration=20,
                statement=r"""
Soit $f(x)=x^3+x-1$ définie sur $\mathbb{R}$.

1. Étudier le sens de variation de $f$.
2. Montrer que l'équation $f(x)=0$ admet une unique solution $\alpha$ dans $]0,1[$.
3. Donner un encadrement de $\alpha$ d'amplitude $0{,}25$.
""",
                correction=r"""
1. $f'(x)=3x^2+1>0$ : $f$ est strictement croissante sur $\mathbb{R}$.
2. $f$ est continue (polynôme) et strictement croissante sur $[0,1]$, $f(0)=-1<0$ et $f(1)=1>0$ : d'après le
   corollaire du TVI, $f(x)=0$ admet une unique solution $\alpha\in\,]0,1[$.
3. $f(0{,}5)=0{,}125+0{,}5-1=-0{,}375<0$ donc $\alpha\in\,]0{,}5\,;1[$ ;
   $f(0{,}75)=0{,}421875+0{,}75-1=0{,}171875>0$ donc $\alpha\in\,]0{,}5\,;0{,}75[$.
""")],
            terms=[("Continuité", "الاتصال", "f est continue en a si la limite de f en a est égale à f(a).",
                    "La courbe se trace « sans lever le crayon » autour de a."),
                   ("Théorème des valeurs intermédiaires", "مبرهنة القيم الوسيطة",
                    "Une fonction continue sur [a,b] prend toutes les valeurs comprises entre f(a) et f(b).",
                    "Pour passer de −2 à 3 sans saut, on passe forcément par 0.")],
        ),
        dict(
            slug="m-c2-derivation", title="Dérivation et étude des fonctions", title_ar="الاشتقاق ودراسة الدوال",
            lessons=[dict(
                slug="m-l2-derivation", title="Dérivée, variations, convexité et branches infinies",
                title_ar="المشتقة، التغيرات، التقعر والفروع اللانهائية",
                summary=r"""Le signe de $f'$ donne les variations de $f$ ; le signe de $f''$ donne la concavité et les points
d'inflexion. L'étude complète d'une fonction se termine par les asymptotes, branches paraboliques et le tracé.""",
                content=r"""
### 1. Nombre dérivé et tangente
$f$ est dérivable en $a$ si $\lim\limits_{h\to 0}\dfrac{f(a+h)-f(a)}{h}=f'(a)$ existe (finie).
Tangente en $a$ : $\;y=f'(a)(x-a)+f(a)$.

### 2. Dérivées usuelles et opérations
| $f(x)$ | $f'(x)$ |
|---|---|
| $x^n$ | $nx^{n-1}$ |
| $\sqrt{x}$ | $\dfrac{1}{2\sqrt{x}}$ |
| $\dfrac{1}{x}$ | $-\dfrac{1}{x^2}$ |
| $\sin x$ / $\cos x$ | $\cos x$ / $-\sin x$ |

$(uv)'=u'v+uv'$ ; $\left(\dfrac{u}{v}\right)'=\dfrac{u'v-uv'}{v^2}$ ; $(u\circ v)'=v'\times(u'\circ v)$ ;
$(u^n)'=nu'u^{n-1}$ ; $(\sqrt{u})'=\dfrac{u'}{2\sqrt{u}}$.

### 3. Variations et extremums
- $f'\ge 0$ sur $I$ ⇒ $f$ croissante ; $f'\le 0$ ⇒ décroissante.
- Si $f'$ s'annule en $a$ **en changeant de signe**, $f(a)$ est un extremum local.

### 4. Convexité
- $f''\ge 0$ : courbe **convexe** (au-dessus de ses tangentes) ; $f''\le 0$ : **concave**.
- Point d'inflexion : $f''$ s'annule en changeant de signe (la courbe traverse sa tangente).

### 5. Branches infinies
- $\lim\limits_{x\to a}f(x)=\pm\infty$ : asymptote verticale $x=a$.
- $\lim\limits_{x\to\pm\infty}f(x)=b$ : asymptote horizontale $y=b$.
- $\lim\limits_{x\to\pm\infty}[f(x)-(ax+b)]=0$ : asymptote oblique $y=ax+b$.
- Si $\lim\dfrac{f(x)}{x}=\pm\infty$ : branche parabolique de direction $(Oy)$ ; si $=0$ : direction $(Ox)$.
""",
                key_points=["Tangente : y = f'(a)(x − a) + f(a).",
                            "Signe de f' ⇒ variations ; signe de f'' ⇒ convexité.",
                            "Point d'inflexion : f'' change de signe.",
                            "Asymptote oblique : f(x) − (ax + b) → 0."],
                mistakes=["Conclure à un extremum dès que f'(a) = 0 sans changement de signe (ex. x³ en 0).",
                          "Oublier la dérivée intérieure dans (u∘v)'."],
            )],
            qcm=[
                (r"La dérivée de $f(x)=\sqrt{x^2+1}$ est :", [r"$\dfrac{1}{2\sqrt{x^2+1}}$", r"$\dfrac{x}{\sqrt{x^2+1}}$",
                  r"$2x\sqrt{x^2+1}$", r"$\dfrac{2x}{\sqrt{x^2+1}}$"], [1], "(√u)' = u'/(2√u) = 2x/(2√(x²+1))."),
                (r"Si $f''(x)<0$ sur $I$, la courbe de $f$ est :", ["convexe", "concave", "croissante", "décroissante"], [1],
                 "f'' ≤ 0 : concave (en dessous de ses tangentes)."),
                (r"L'équation de la tangente à $y=x^2$ en $x=1$ est :", ["y = 2x − 1", "y = 2x + 1", "y = x", "y = 2x"], [0],
                 "f'(1) = 2, f(1) = 1 : y = 2(x − 1) + 1 = 2x − 1."),
            ],
            vf=[("Si f'(a) = 0, alors f admet un extremum en a.", False, "Contre-exemple : f(x) = x³ en 0."),
                ("Une fonction dérivable en a est continue en a.", True, "La dérivabilité implique la continuité (la réciproque est fausse).")],
            exercises=[dict(
                slug="m-ex2-etude", title="Étude d'une fonction rationnelle", difficulty=2, duration=30,
                statement=r"""
Soit $f(x)=\dfrac{x^2+1}{x}$ définie sur $]0,+\infty[$.

1. Calculer $\lim\limits_{x\to 0^+}f(x)$ et $\lim\limits_{x\to+\infty}f(x)$.
2. Montrer que la droite $(D): y=x$ est asymptote à la courbe en $+\infty$ et étudier leur position relative.
3. Calculer $f'(x)$ et dresser le tableau de variations.
""",
                correction=r"""
1. $f(x)=x+\dfrac1x$. En $0^+$ : $\dfrac1x\to+\infty$ donc $f(x)\to+\infty$ (asymptote verticale $x=0$).
   En $+\infty$ : $f(x)\to+\infty$.
2. $f(x)-x=\dfrac1x\to 0$ en $+\infty$ : $(D)$ est asymptote oblique. Comme $\dfrac1x>0$, la courbe est
   **au-dessus** de $(D)$ sur $]0,+\infty[$.
3. $f'(x)=1-\dfrac{1}{x^2}=\dfrac{x^2-1}{x^2}$, du signe de $x^2-1$ : négative sur $]0,1[$, positive sur
   $]1,+\infty[$. $f$ décroît sur $]0,1]$, croît sur $[1,+\infty[$ ; minimum $f(1)=2$.
""")],
            terms=[("Point d'inflexion", "نقطة انعطاف", "Point où la courbe change de concavité (f'' s'annule en changeant de signe).",
                    "La courbe « traverse » sa tangente."),
                   ("Asymptote oblique", "مقارب مائل", "Droite y = ax + b telle que f(x) − (ax + b) tend vers 0 à l'infini.",
                    "Loin, la courbe se confond presque avec cette droite.")],
        ),
        dict(
            slug="m-c3-suites", title="Suites numériques", title_ar="المتتاليات العددية",
            lessons=[dict(
                slug="m-l3-suites", title="Suites arithmétiques, géométriques, convergence",
                title_ar="المتتاليات الحسابية والهندسية والتقارب",
                summary=r"""Une suite arithmétique ajoute une raison $r$, une suite géométrique multiplie par une raison $q$.
Une suite croissante et majorée converge ; $q^n\to 0$ si $|q|<1$. Les suites $u_{n+1}=f(u_n)$ s'étudient par
récurrence et passage à la limite.""",
                content=r"""
### 1. Suites de référence
| | Arithmétique | Géométrique |
|---|---|---|
| Définition | $u_{n+1}=u_n+r$ | $u_{n+1}=q\,u_n$ |
| Terme général | $u_n=u_p+(n-p)r$ | $u_n=u_p\,q^{\,n-p}$ |
| Somme | $\dfrac{(\text{nb de termes})(\text{1er}+\text{dernier})}{2}$ | $u_p\dfrac{1-q^{\,n-p+1}}{1-q}$ ($q\neq1$) |

### 2. Raisonnement par récurrence
Pour montrer $P(n)$ pour tout $n\ge n_0$ : **initialisation** ($P(n_0)$ vraie) puis **hérédité**
($P(n)\Rightarrow P(n+1)$).

### 3. Convergence
- Toute suite **croissante et majorée** (ou décroissante et minorée) **converge**.
- $\lim q^n=0$ si $-1<q<1$ ; $=+\infty$ si $q>1$ ; pas de limite si $q\le -1$.
- Théorème des gendarmes : $v_n\le u_n\le w_n$ et $v_n,w_n\to\ell$ ⇒ $u_n\to\ell$.

### 4. Suites $u_{n+1}=f(u_n)$
Si $f$ est **continue** et $(u_n)$ converge vers $\ell$ (avec les $u_n$ dans un intervalle stable par $f$), alors
$\ell$ vérifie **$f(\ell)=\ell$**.

### 5. Suites adjacentes
$(u_n)$ croissante, $(v_n)$ décroissante et $v_n-u_n\to 0$ : elles convergent vers la même limite.
""",
                key_points=["Arithmétique : u_n = u_0 + nr ; géométrique : u_n = u_0 qⁿ.",
                            "Croissante + majorée ⇒ convergente.",
                            "qⁿ → 0 si |q| < 1.",
                            "Limite d'une suite récurrente : solution de f(ℓ) = ℓ (f continue)."],
                mistakes=["Confondre « majorée » et « convergente vers ce majorant ».",
                          "Compter mal le nombre de termes d'une somme (de u_p à u_n : n − p + 1 termes)."],
            )],
            qcm=[
                ("La suite $u_n=3\\times 0{,}5^n$ :", ["converge vers 0", "converge vers 3", "diverge vers +∞", "n'a pas de limite"], [0],
                 "|0,5| < 1 donc 0,5ⁿ → 0."),
                ("Une suite croissante et majorée :", ["converge", "diverge vers +∞", "est constante", "est géométrique"], [0],
                 "Théorème de la limite monotone."),
                ("La somme $1+2+\\dots+100$ vaut :", ["5000", "5050", "10100", "4950"], [1], "100 × (1 + 100) / 2 = 5050."),
            ],
            vf=[("Une suite majorée est toujours convergente.", False, "Exemple : (−1)ⁿ est majorée mais n'a pas de limite."),
                ("Si q = 1,02 et u_0 > 0, la suite géométrique tend vers +∞.", True, "q > 1 et u_0 > 0.")],
            exercises=[dict(
                slug="m-ex3-recurrente", title="Suite récurrente et suite auxiliaire", difficulty=2, duration=30,
                statement=r"""
Soit $(u_n)$ définie par $u_0=0$ et $u_{n+1}=\dfrac12u_n+2$.

1. Montrer par récurrence que $u_n<4$ pour tout $n$.
2. On pose $v_n=u_n-4$. Montrer que $(v_n)$ est géométrique.
3. En déduire $u_n$ en fonction de $n$ et $\lim u_n$.
""",
                correction=r"""
1. Initialisation : $u_0=0<4$. Hérédité : si $u_n<4$ alors $\dfrac12u_n+2<2+2=4$, donc $u_{n+1}<4$.
2. $v_{n+1}=u_{n+1}-4=\dfrac12u_n-2=\dfrac12(u_n-4)=\dfrac12v_n$ : géométrique de raison $\dfrac12$, $v_0=-4$.
3. $v_n=-4\left(\dfrac12\right)^n$ donc $u_n=4-4\left(\dfrac12\right)^n$. Comme $\left(\dfrac12\right)^n\to0$, $\lim u_n=4$.
""")],
            terms=[("Raisonnement par récurrence", "الاستدلال بالترجع",
                    "Preuve en deux étapes : initialisation puis hérédité P(n) ⇒ P(n+1).",
                    "Comme des dominos : le premier tombe, et chacun fait tomber le suivant.")],
        ),
        dict(
            slug="m-c4-logarithme", title="Fonction logarithme népérien", title_ar="الدالة اللوغاريتمية النيبيرية",
            lessons=[dict(
                slug="m-l4-ln", title="La fonction ln : définition, propriétés, limites",
                title_ar="الدالة ln: التعريف والخاصيات والنهايات",
                summary=r"""$\ln$ est la primitive de $x\mapsto \dfrac1x$ sur $]0,+\infty[$ qui s'annule en 1. Elle transforme
les produits en sommes, est strictement croissante, et $\ln x\to+\infty$ moins vite que toute puissance de $x$.""",
                content=r"""
### 1. Définition
$\ln$ est définie sur $]0,+\infty[$, dérivable, avec $\ln'(x)=\dfrac1x$ et $\ln 1=0$. On note $e$ le réel tel
que $\ln e=1$ ($e\approx 2{,}718$).

### 2. Propriétés algébriques ($a,b>0$, $n\in\mathbb{Z}$)
$\ln(ab)=\ln a+\ln b$ ; $\ln\dfrac ab=\ln a-\ln b$ ; $\ln a^n=n\ln a$ ; $\ln\sqrt a=\dfrac12\ln a$.

### 3. Variations et signe
$\ln$ est strictement croissante ; $\ln x<0$ sur $]0,1[$, $\ln x>0$ sur $]1,+\infty[$.
$\ln a=\ln b\iff a=b$ ; $\ln a<\ln b\iff a<b$.

### 4. Limites de référence
$\lim\limits_{x\to+\infty}\ln x=+\infty$ ; $\lim\limits_{x\to0^+}\ln x=-\infty$ ;
$\lim\limits_{x\to+\infty}\dfrac{\ln x}{x}=0$ ; $\lim\limits_{x\to0^+}x\ln x=0$ ; $\lim\limits_{x\to0}\dfrac{\ln(1+x)}{x}=1$.

### 5. Dérivée de $\ln u$
Si $u>0$ et dérivable : $(\ln u)'=\dfrac{u'}{u}$. Si $u$ ne s'annule pas : $(\ln|u|)'=\dfrac{u'}{u}$.

### 6. Logarithme décimal
$\log x=\dfrac{\ln x}{\ln 10}$, donc $\log 10^n=n$ (utilisé en chimie : $\mathrm{pH}=-\log[\mathrm{H_3O^+}]$).
""",
                key_points=["ln(ab) = ln a + ln b ; ln(aⁿ) = n ln a.", "ln' (x) = 1/x ; (ln u)' = u'/u.",
                            "ln x / x → 0 en +∞ ; x ln x → 0 en 0⁺.", "ln x < 0 sur ]0,1[, > 0 sur ]1,+∞[."],
                mistakes=["Écrire ln(a + b) = ln a + ln b (faux).", "Oublier la condition d'existence (argument > 0)."],
            )],
            qcm=[
                (r"$\ln(8)$ est égal à :", [r"$3\ln 2$", r"$8\ln 1$", r"$\ln 2+\ln 4+\ln 1$", r"$2\ln 3$"], [0, 2], "8 = 2³ = 2 × 4 × 1."),
                (r"La dérivée de $\ln(x^2+1)$ est :", [r"$\dfrac{1}{x^2+1}$", r"$\dfrac{2x}{x^2+1}$", r"$2x\ln x$", r"$\dfrac{2}{x}$"], [1], "(ln u)' = u'/u."),
                (r"$\lim_{x\to+\infty}\dfrac{\ln x}{x}$ vaut :", ["0", "1", "+∞", "e"], [0], "Croissance comparée."),
            ],
            vf=[("ln(a + b) = ln a + ln b pour tous a, b > 0.", False, "C'est ln(ab) = ln a + ln b."),
                ("L'équation ln x = 2 a pour solution x = e².", True, "ln est bijective et ln(e²) = 2.")],
            exercises=[dict(
                slug="m-ex4-ln", title="Équations et inéquations avec ln", difficulty=1, duration=15,
                statement=r"""
Résoudre dans $\mathbb{R}$ :
1. $\ln(2x-1)=0$
2. $\ln x+\ln(x-1)=\ln 6$
3. $\ln(x+3)<\ln(2x)$
""",
                correction=r"""
1. Condition $x>\tfrac12$. $\ln(2x-1)=0\iff 2x-1=1\iff x=1$ (convient). $S=\{1\}$.
2. Condition $x>1$. $\ln(x(x-1))=\ln 6\iff x^2-x-6=0\iff x=3$ ou $x=-2$. Seul $3>1$ : $S=\{3\}$.
3. Condition $x>0$. $\ln$ croissante : $x+3<2x\iff x>3$. $S=]3,+\infty[$.
""")],
            terms=[("Logarithme népérien", "اللوغاريتم النيبيري", "Fonction définie sur ]0,+∞[, de dérivée 1/x, nulle en 1.",
                    "Elle transforme les multiplications en additions.")],
        ),
        dict(
            slug="m-c5-exponentielle", title="Fonction exponentielle", title_ar="الدالة الأسية",
            lessons=[dict(
                slug="m-l5-exp", title="La fonction exp : propriétés et limites", title_ar="الدالة الأسية: الخاصيات والنهايات",
                summary=r"""$\exp$ est la réciproque de $\ln$ : $e^x=y\iff x=\ln y$ ($y>0$). Elle est égale à sa dérivée,
strictement positive, transforme les sommes en produits et l'emporte sur toute puissance de $x$ en $+\infty$.""",
                content=r"""
### 1. Définition
$\exp:\mathbb{R}\to]0,+\infty[$ est la réciproque de $\ln$. On note $e^x$. Pour tout $x$ : $e^x>0$, $\ln(e^x)=x$ ;
pour $y>0$ : $e^{\ln y}=y$.

### 2. Propriétés
$e^{a+b}=e^ae^b$ ; $e^{-a}=\dfrac1{e^a}$ ; $e^{a-b}=\dfrac{e^a}{e^b}$ ; $(e^a)^n=e^{na}$ ; $e^0=1$.

### 3. Dérivée
$(e^x)'=e^x$ ; $(e^{u})'=u'e^{u}$. $\exp$ est strictement croissante et convexe.

### 4. Limites de référence
$\lim\limits_{x\to+\infty}e^x=+\infty$ ; $\lim\limits_{x\to-\infty}e^x=0$ ;
$\lim\limits_{x\to+\infty}\dfrac{e^x}{x}=+\infty$ ; $\lim\limits_{x\to-\infty}xe^x=0$ ; $\lim\limits_{x\to0}\dfrac{e^x-1}{x}=1$.

### 5. Exponentielle de base $a$
Pour $a>0$ : $a^x=e^{x\ln a}$.
""",
                key_points=["e^(a+b) = e^a · e^b ; e^x > 0.", "(e^u)' = u' e^u.", "e^x / x → +∞ ; x e^x → 0 en −∞.",
                            "e^x = y ⇔ x = ln y (y > 0)."],
                mistakes=["Écrire e^(a+b) = e^a + e^b.", "Chercher une solution à e^x = −2 (impossible : e^x > 0)."],
            )],
            qcm=[
                (r"$e^{2\ln 3}$ vaut :", ["6", "9", "ln 9", "2e³"], [1], "e^(ln 9) = 9."),
                (r"La dérivée de $e^{x^2}$ est :", [r"$e^{x^2}$", r"$2xe^{x^2}$", r"$x^2e^{x^2-1}$", r"$2e^{x}$"], [1], "(e^u)' = u'e^u."),
                (r"L'équation $e^{x}=-1$ :", ["a pour solution 0", "a pour solution ln(−1)", "n'a pas de solution", "a deux solutions"], [2],
                 "e^x > 0 pour tout x."),
            ],
            vf=[("La fonction exp est convexe sur ℝ.", True, "(e^x)'' = e^x > 0."),
                ("lim x e^x quand x → −∞ vaut −∞.", False, "Croissance comparée : la limite est 0.")],
            exercises=[dict(
                slug="m-ex5-exp", title="Étude de f(x) = (x − 1)eˣ", difficulty=2, duration=25,
                statement=r"""
Soit $f(x)=(x-1)e^x$ sur $\mathbb{R}$.
1. Calculer les limites de $f$ en $-\infty$ et $+\infty$.
2. Calculer $f'(x)$ et dresser le tableau de variations.
3. Résoudre $f(x)=0$.
""",
                correction=r"""
1. En $-\infty$ : $f(x)=xe^x-e^x\to 0-0=0$ (asymptote horizontale $y=0$). En $+\infty$ : $f(x)\to+\infty$.
2. $f'(x)=e^x+(x-1)e^x=xe^x$, du signe de $x$. $f$ décroît sur $]-\infty,0]$, croît sur $[0,+\infty[$ ;
   minimum $f(0)=-1$.
3. $e^x>0$ donc $f(x)=0\iff x=1$.
""")],
            terms=[("Fonction exponentielle", "الدالة الأسية", "Réciproque de ln ; égale à sa dérivée, e^0 = 1.",
                    "Elle transforme les additions en multiplications.")],
        ),
        dict(
            slug="m-c6-equations-diff", title="Équations différentielles", title_ar="المعادلات التفاضلية",
            lessons=[dict(
                slug="m-l6-equadiff", title="y' = ay + b et y'' + ay' + by = 0", title_ar="المعادلات y' = ay + b و y'' + ay' + by = 0",
                summary=r"""Les solutions de $y'=ay+b$ ($a\ne0$) sont $y=Ce^{ax}-\dfrac ba$. Pour $y''+ay'+by=0$, on résout
l'équation caractéristique $r^2+ar+b=0$ ; la forme des solutions dépend du signe du discriminant.""",
                content=r"""
### 1. Équation $y'=ay+b$ ($a\neq0$)
Solutions : $y(x)=Ce^{ax}-\dfrac{b}{a}$, $C\in\mathbb{R}$. Une condition initiale $y(x_0)=y_0$ fixe $C$ (solution unique).

### 2. Équation $y''+ay'+by=0$
Équation caractéristique : $r^2+ar+b=0$, discriminant $\Delta=a^2-4b$.
- $\Delta>0$ (racines $r_1\neq r_2$) : $y=\alpha e^{r_1x}+\beta e^{r_2x}$.
- $\Delta=0$ (racine double $r$) : $y=(\alpha x+\beta)e^{rx}$.
- $\Delta<0$ (racines $p\pm iq$) : $y=e^{px}(\alpha\cos qx+\beta\sin qx)$.

**Cas $y''+\omega^2y=0$** : $y=\alpha\cos\omega x+\beta\sin\omega x$ (oscillateurs en physique).

### 3. Lien avec la physique
Charge d'un condensateur ($RC\,\dfrac{du_C}{dt}+u_C=E$), désintégration radioactive ($\dfrac{dN}{dt}=-\lambda N$),
oscillations libres non amorties ($\ddot x+\omega_0^2x=0$).
""",
                key_points=["y' = ay + b : y = Ce^(ax) − b/a.", "Équation caractéristique r² + ar + b = 0.",
                            "Δ < 0 : y = e^(px)(α cos qx + β sin qx).", "y'' + ω²y = 0 : solutions sinusoïdales."],
                mistakes=["Oublier le terme constant −b/a.", "Confondre les cas Δ = 0 et Δ < 0."],
            )],
            qcm=[
                ("Les solutions de $y'=2y$ sont :", [r"$Ce^{2x}$", r"$Ce^{x/2}$", r"$2e^{x}+C$", r"$Cx^2$"], [0], "a = 2, b = 0."),
                ("Les solutions de $y''+4y=0$ sont :", [r"$\alpha e^{2x}+\beta e^{-2x}$", r"$\alpha\cos 2x+\beta\sin 2x$",
                  r"$(\alpha x+\beta)e^{2x}$", r"$\alpha\cos 4x+\beta\sin 4x$"], [1], "r² + 4 = 0 ⇒ r = ±2i."),
            ],
            vf=[("La solution de y' = −y avec y(0) = 3 est y = 3e^(−x).", True, "C = 3."),],
            exercises=[dict(
                slug="m-ex6-equadiff", title="Équation du second ordre avec conditions initiales", difficulty=2, duration=20,
                statement=r"""
Résoudre $y''-3y'+2y=0$ puis trouver la solution vérifiant $y(0)=1$ et $y'(0)=0$.
""",
                correction=r"""
$r^2-3r+2=0$ : $r_1=1$, $r_2=2$. Solutions : $y=\alpha e^x+\beta e^{2x}$.
$y(0)=\alpha+\beta=1$ et $y'(0)=\alpha+2\beta=0$ ⇒ $\beta=-1$, $\alpha=2$. Solution : $y=2e^x-e^{2x}$.
""")],
            terms=[("Équation caractéristique", "المعادلة المميزة", "Équation r² + ar + b = 0 associée à y'' + ay' + by = 0.",
                    "Ses racines donnent la forme des solutions.")],
        ),
        dict(
            slug="m-c7-integrales", title="Calcul intégral", title_ar="الحساب التكاملي",
            lessons=[dict(
                slug="m-l7-integrales", title="Primitives, intégrales, intégration par parties, aires",
                title_ar="الدوال الأصلية، التكاملات، المكاملة بالأجزاء، المساحات",
                summary=r"""Si $F$ est une primitive de $f$ continue sur $[a,b]$, alors $\int_a^bf(x)\,dx=F(b)-F(a)$.
L'intégrale est linéaire, respecte l'ordre, et mesure une aire algébrique. L'intégration par parties
s'écrit $\int_a^b uv'=[uv]_a^b-\int_a^b u'v$.""",
                content=r"""
### 1. Primitives usuelles
| $f$ | une primitive $F$ |
|---|---|
| $x^n$ ($n\neq-1$) | $\dfrac{x^{n+1}}{n+1}$ |
| $\dfrac1x$ | $\ln|x|$ |
| $e^{ax}$ | $\dfrac1ae^{ax}$ |
| $u'u^n$ | $\dfrac{u^{n+1}}{n+1}$ |
| $\dfrac{u'}{u}$ | $\ln|u|$ |
| $u'e^u$ | $e^u$ |

### 2. Intégrale
$\displaystyle\int_a^b f(x)\,dx=\big[F(x)\big]_a^b=F(b)-F(a)$.
Propriétés : linéarité, relation de Chasles, positivité ($f\ge0$ et $a\le b$ ⇒ $\int_a^bf\ge0$).

### 3. Valeur moyenne
$\mu=\dfrac{1}{b-a}\displaystyle\int_a^bf(x)\,dx$.

### 4. Intégration par parties
$\displaystyle\int_a^b u(x)v'(x)\,dx=\big[u(x)v(x)\big]_a^b-\int_a^b u'(x)v(x)\,dx$.
**Exemple** : $\int_1^e\ln x\,dx$ avec $u=\ln x$, $v'=1$ : $=[x\ln x]_1^e-\int_1^e1\,dx=e-(e-1)=1$.

### 5. Aires
Aire entre la courbe de $f$ et l'axe $(Ox)$ sur $[a,b]$ : $\displaystyle\int_a^b|f(x)|\,dx$ (en unités d'aire).
Entre deux courbes : $\displaystyle\int_a^b|f(x)-g(x)|\,dx$.
""",
                key_points=["∫ₐᵇ f = F(b) − F(a).", "IPP : ∫uv' = [uv] − ∫u'v.", "Aire = ∫|f| (en u.a.).",
                            "Primitive de u'/u : ln|u|."],
                mistakes=["Oublier la valeur absolue pour une aire quand f change de signe.",
                          "Oublier de multiplier par l'unité d'aire (ex. 2 cm × 2 cm = 4 cm²)."],
            )],
            qcm=[
                (r"$\int_0^1 2x\,dx$ vaut :", ["1", "2", "1/2", "0"], [0], "[x²]₀¹ = 1."),
                (r"Une primitive de $\dfrac{2x}{x^2+1}$ est :", [r"$\ln(x^2+1)$", r"$\dfrac{1}{x^2+1}$", r"$2\ln x$", r"$x^2\ln x$"], [0], "Forme u'/u."),
                (r"$\int_0^{1} e^{x}\,dx$ vaut :", ["e", "e − 1", "1", "1 − e"], [1], "[eˣ]₀¹ = e − 1."),
            ],
            vf=[("Si f ≥ 0 sur [a, b] avec a ≤ b, alors ∫ₐᵇ f ≥ 0.", True, "Positivité de l'intégrale.")],
            exercises=[dict(
                slug="m-ex7-ipp", title="Intégration par parties", difficulty=2, duration=20,
                statement=r"""Calculer $I=\displaystyle\int_0^1 xe^{x}\,dx$.""",
                correction=r"""
On pose $u=x$, $v'=e^x$ ⇒ $u'=1$, $v=e^x$.
$I=[xe^x]_0^1-\int_0^1e^x\,dx=e-(e-1)=1$.
""")],
            terms=[("Primitive", "دالة أصلية", "F est une primitive de f si F' = f.", "C'est « l'opération inverse » de la dérivation.")],
        ),
    ]),
    dict(slug="m-u2-algebre-geometrie", title="Algèbre, géométrie et probabilités", title_ar="الجبر والهندسة والاحتمالات", chapters=[
        dict(
            slug="m-c8-complexes", title="Nombres complexes", title_ar="الأعداد العقدية",
            lessons=[dict(
                slug="m-l8-complexes", title="Formes algébrique, trigonométrique, exponentielle et géométrie",
                title_ar="الشكل الجبري والمثلثي والأسي والهندسة",
                summary=r"""Un complexe s'écrit $z=a+ib$ ($i^2=-1$) ou $z=re^{i\theta}$ avec $r=|z|$ et $\theta=\arg z$.
Le module et l'argument se multiplient/s'additionnent dans un produit ; les complexes traduisent les
transformations du plan (translation, homothétie, rotation).""",
                content=r"""
### 1. Forme algébrique
$z=a+ib$, $a=\mathrm{Re}(z)$, $b=\mathrm{Im}(z)$. Conjugué : $\bar z=a-ib$ ; $z\bar z=a^2+b^2$.

### 2. Module et argument
$|z|=\sqrt{a^2+b^2}$ ; $\arg z=\theta\;[2\pi]$ avec $\cos\theta=\dfrac a{|z|}$, $\sin\theta=\dfrac b{|z|}$.
Forme trigonométrique : $z=r(\cos\theta+i\sin\theta)=re^{i\theta}$.
$|zz'|=|z||z'|$, $\arg(zz')=\arg z+\arg z'$ ; **Moivre** : $(e^{i\theta})^n=e^{in\theta}$.
**Euler** : $\cos\theta=\dfrac{e^{i\theta}+e^{-i\theta}}2$, $\sin\theta=\dfrac{e^{i\theta}-e^{-i\theta}}{2i}$.

### 3. Équation du second degré à coefficients réels
$az^2+bz+c=0$, $\Delta=b^2-4ac$. Si $\Delta<0$ : $z=\dfrac{-b\pm i\sqrt{-\Delta}}{2a}$ (conjuguées).

### 4. Géométrie
- $AB=|z_B-z_A|$ ; $(\vec u,\overrightarrow{AB})=\arg(z_B-z_A)$.
- $\arg\dfrac{z_C-z_A}{z_B-z_A}=(\overrightarrow{AB},\overrightarrow{AC})$ : alignement si ce quotient est réel, angle droit
  s'il est imaginaire pur.
- Translation : $z'=z+b$ ; homothétie de centre $\Omega$, rapport $k$ : $z'-\omega=k(z-\omega)$ ;
  rotation de centre $\Omega$, angle $\theta$ : $z'-\omega=e^{i\theta}(z-\omega)$.
""",
                key_points=["|z|² = z z̄.", "arg(zz') = arg z + arg z' [2π].", "Rotation : z' − ω = e^(iθ)(z − ω).",
                            "Δ < 0 : deux racines complexes conjuguées."],
                mistakes=["Oublier le modulo 2π des arguments.", "Calculer l'argument sans regarder le signe de a et b."],
            )],
            qcm=[
                (r"Le module de $3+4i$ est :", ["7", "5", "25", "1"], [1], "√(9 + 16) = 5."),
                (r"Un argument de $1+i$ est :", [r"$\pi/4$", r"$\pi/2$", r"$\pi$", r"$-\pi/4$"], [0], "cos θ = sin θ = √2/2."),
                (r"Les solutions de $z^2+1=0$ sont :", ["1 et −1", "i et −i", "pas de solution", "i seulement"], [1], "z² = −1 = i²."),
            ],
            vf=[("Si (z_C − z_A)/(z_B − z_A) est réel, alors A, B, C sont alignés.", True, "L'angle (AB, AC) vaut 0 ou π.")],
            exercises=[dict(
                slug="m-ex8-complexes", title="Rotation et forme exponentielle", difficulty=2, duration=25,
                statement=r"""
Soit $a=1+i\sqrt3$.
1. Écrire $a$ sous forme exponentielle.
2. Calculer $a^3$.
3. Donner l'écriture complexe de la rotation $R$ de centre $O$ et d'angle $\dfrac{\pi}{2}$, puis l'image de $A(a)$.
""",
                correction=r"""
1. $|a|=\sqrt{1+3}=2$, $\cos\theta=\tfrac12$, $\sin\theta=\tfrac{\sqrt3}2$ ⇒ $\theta=\tfrac\pi3$ : $a=2e^{i\pi/3}$.
2. $a^3=8e^{i\pi}=-8$.
3. $z'=e^{i\pi/2}z=iz$. Image de $A$ : $ia=i-\sqrt3=-\sqrt3+i$.
""")],
            terms=[("Module", "معيار", "|z| = √(a² + b²) : distance de l'origine au point d'affixe z.", "La « longueur » du complexe."),
                   ("Argument", "عمدة", "Mesure de l'angle (u, OM) où M a pour affixe z, définie à 2π près.", "La « direction » du complexe.")],
        ),
        dict(
            slug="m-c9-espace", title="Géométrie dans l'espace", title_ar="الهندسة الفضائية",
            lessons=[dict(
                slug="m-l9-espace", title="Produit scalaire, produit vectoriel, plans et sphères",
                title_ar="الجداء السلمي والمتجهي، المستويات والفلكات",
                summary=r"""Dans un repère orthonormé, un plan a une équation $ax+by+cz+d=0$ de vecteur normal $\vec n(a,b,c)$.
Le produit vectoriel donne un vecteur normal à deux vecteurs ; la distance d'un point à un plan permet
d'étudier la position d'une sphère et d'un plan.""",
                content=r"""
### 1. Produit scalaire
$\vec u\cdot\vec v=xx'+yy'+zz'$ ; $\vec u\perp\vec v\iff\vec u\cdot\vec v=0$ ; $\|\vec u\|=\sqrt{x^2+y^2+z^2}$.

### 2. Produit vectoriel
$\vec u\wedge\vec v=\begin{pmatrix}yz'-zy'\\ zx'-xz'\\ xy'-yx'\end{pmatrix}$ : orthogonal à $\vec u$ et $\vec v$ ;
$\|\vec u\wedge\vec v\|$ = aire du parallélogramme. Aire du triangle $ABC$ : $\tfrac12\|\overrightarrow{AB}\wedge\overrightarrow{AC}\|$.

### 3. Plans et droites
- Plan de vecteur normal $\vec n(a,b,c)$ : $ax+by+cz+d=0$.
- Plan $(ABC)$ : $\vec n=\overrightarrow{AB}\wedge\overrightarrow{AC}$.
- Droite : représentation paramétrique $\{x=x_A+\alpha t;\ y=y_A+\beta t;\ z=z_A+\gamma t\}$.

### 4. Distance d'un point à un plan
$d(M,\mathcal P)=\dfrac{|ax_M+by_M+cz_M+d|}{\sqrt{a^2+b^2+c^2}}$.

### 5. Sphère
Sphère de centre $\Omega(a,b,c)$, rayon $R$ : $(x-a)^2+(y-b)^2+(z-c)^2=R^2$.
Position avec un plan : $d<R$ ⇒ intersection = cercle de rayon $\sqrt{R^2-d^2}$ ; $d=R$ ⇒ plan tangent ; $d>R$ ⇒ vide.
""",
                key_points=["Plan : ax + by + cz + d = 0, normal n(a,b,c).", "n de (ABC) = AB ∧ AC.",
                            "d(M,P) = |ax+by+cz+d| / √(a²+b²+c²).", "Sphère/plan : comparer d et R."],
                mistakes=["Se tromper de signe dans la 2e composante du produit vectoriel.", "Oublier la valeur absolue dans la distance."],
            )],
            qcm=[
                (r"Un vecteur normal au plan $2x-y+3z-5=0$ est :", ["(2, −1, 3)", "(2, 1, 3)", "(−5, 0, 0)", "(1, 2, 0)"], [0], "Coefficients de x, y, z."),
                (r"La distance de $O$ au plan $x+2y+2z-6=0$ est :", ["6", "2", "3", "1"], [1], "|−6| / √(1+4+4) = 6/3 = 2."),
            ],
            vf=[("Le produit vectoriel de deux vecteurs colinéaires est nul.", True, "L'aire du parallélogramme est nulle.")],
            exercises=[],
            terms=[("Produit vectoriel", "الجداء المتجهي", "Vecteur u ∧ v orthogonal à u et v, de norme égale à l'aire du parallélogramme.",
                    "Il donne directement un vecteur normal à un plan.")],
        ),
        dict(
            slug="m-c10-probabilites", title="Dénombrement et probabilités", title_ar="التعداد والاحتمالات",
            lessons=[dict(
                slug="m-l10-probabilites", title="Dénombrement, probabilités conditionnelles, loi binomiale",
                title_ar="التعداد، الاحتمال الشرطي، القانون الحداني",
                summary=r"""On compte avec les arrangements et combinaisons ; $P_B(A)=\dfrac{P(A\cap B)}{P(B)}$ ; la loi binomiale
$\mathcal B(n,p)$ compte les succès dans $n$ épreuves indépendantes : $P(X=k)=\binom nk p^k(1-p)^{n-k}$.""",
                content=r"""
### 1. Dénombrement
- Tirages successifs **avec remise** de $p$ parmi $n$ : $n^p$.
- **Sans remise** (ordre compte) : $A_n^p=\dfrac{n!}{(n-p)!}$.
- **Simultanés** (ordre ne compte pas) : $C_n^p=\binom np=\dfrac{n!}{p!(n-p)!}$.

### 2. Probabilités
Équiprobabilité : $P(A)=\dfrac{\mathrm{card}\,A}{\mathrm{card}\,\Omega}$ ; $P(\bar A)=1-P(A)$ ;
$P(A\cup B)=P(A)+P(B)-P(A\cap B)$.

### 3. Conditionnement et indépendance
$P_B(A)=\dfrac{P(A\cap B)}{P(B)}$ ; formule des probabilités totales :
$P(A)=P(B)P_B(A)+P(\bar B)P_{\bar B}(A)$. $A$ et $B$ indépendants $\iff P(A\cap B)=P(A)P(B)$.

### 4. Variable aléatoire
$E(X)=\sum x_iP(X=x_i)$ ; $V(X)=E(X^2)-E(X)^2$ ; $\sigma(X)=\sqrt{V(X)}$.

### 5. Loi binomiale $\mathcal B(n,p)$
$P(X=k)=\binom nk p^k(1-p)^{n-k}$ ; $E(X)=np$ ; $V(X)=np(1-p)$.
""",
                key_points=["Combinaisons : C(n,p) = n! / (p!(n−p)!).", "P_B(A) = P(A∩B)/P(B).",
                            "Probabilités totales avec un arbre.", "Binomiale : E = np, V = np(1−p)."],
                mistakes=["Utiliser C(n,p) quand l'ordre compte.", "Confondre P_B(A) et P(A∩B)."],
            )],
            qcm=[
                (r"$\binom{5}{2}$ vaut :", ["10", "20", "5", "25"], [0], "5!/(2!3!) = 10."),
                (r"Si $X\sim\mathcal B(10;0{,}3)$, $E(X)$ vaut :", ["3", "0,3", "2,1", "7"], [0], "np = 3."),
                ("On lance deux fois une pièce équilibrée. P(au moins un pile) =", ["1/4", "1/2", "3/4", "1"], [2], "1 − P(face, face) = 1 − 1/4."),
            ],
            vf=[("Si A et B sont indépendants, P(A∩B) = P(A)·P(B).", True, "C'est la définition.")],
            exercises=[dict(
                slug="m-ex10-urne", title="Urne et loi binomiale", difficulty=2, duration=25,
                statement=r"""
Une urne contient 3 boules rouges et 2 vertes. On tire simultanément 2 boules.
1. Calculer la probabilité d'obtenir 2 boules rouges.
2. On répète cette expérience 4 fois (en remettant les boules). Soit $X$ le nombre de fois où l'on obtient 2 rouges.
   Donner la loi de $X$ et calculer $P(X=1)$.
""",
                correction=r"""
1. $\mathrm{card}\,\Omega=\binom52=10$ ; $\binom32=3$ cas favorables : $p=\dfrac{3}{10}$.
2. Épreuves identiques et indépendantes : $X\sim\mathcal B(4;0{,}3)$.
   $P(X=1)=\binom41(0{,}3)(0{,}7)^3=4\times0{,}3\times0{,}343=0{,}4116$.
""")],
            terms=[("Loi binomiale", "القانون الحداني", "Loi du nombre de succès dans n épreuves de Bernoulli identiques et indépendantes.",
                    "Combien de fois on « gagne » en jouant n fois au même jeu.")],
        ),
    ]),
    dict(slug="m-u3-specialite-sm", title="Spécialité Sciences Mathématiques", title_ar="تخصص العلوم الرياضية", branches=SM, chapters=[
        dict(
            slug="m-c11-arithmetique", title="Arithmétique dans ℤ", title_ar="الحسابيات في ℤ", branches=SM,
            lessons=[dict(
                slug="m-l11-arithmetique", title="Divisibilité, congruences, PGCD, Bézout, Gauss",
                title_ar="القسمة، الموافقة، القاسم المشترك الأكبر، بوزو، غوص",
                summary=r"""La division euclidienne, les congruences modulo $n$, l'algorithme d'Euclide, le théorème de Bézout
et le lemme de Gauss sont les outils de base pour résoudre des équations dans $\mathbb Z$.""",
                content=r"""
### 1. Division euclidienne
Pour $a\in\mathbb Z$, $b\in\mathbb N^*$ : il existe un unique couple $(q,r)$ avec $a=bq+r$ et $0\le r<b$.

### 2. Congruences
$a\equiv b\,[n]\iff n\mid a-b$. Compatibles avec $+$, $\times$ et les puissances.

### 3. PGCD et algorithme d'Euclide
$\mathrm{pgcd}(a,b)=\mathrm{pgcd}(b,r)$ : le dernier reste non nul est le PGCD.

### 4. Bézout et Gauss
- **Bézout** : $a\wedge b=1\iff\exists(u,v)\in\mathbb Z^2,\ au+bv=1$.
- **Gauss** : si $a\mid bc$ et $a\wedge b=1$, alors $a\mid c$.

### 5. Nombres premiers et petit théorème de Fermat
Tout entier $\ge2$ se décompose de façon unique en produit de nombres premiers.
**Fermat** : si $p$ est premier et $p\nmid a$, alors $a^{p-1}\equiv1\,[p]$.

### 6. Équation $ax+by=c$
Solvable si et seulement si $\mathrm{pgcd}(a,b)\mid c$ ; on trouve une solution particulière, puis on utilise Gauss.
""",
                key_points=["a ≡ b [n] ⇔ n | (a − b).", "Bézout : a ∧ b = 1 ⇔ au + bv = 1.", "Gauss : a | bc et a ∧ b = 1 ⇒ a | c.",
                            "Fermat : a^(p−1) ≡ 1 [p] si p premier ne divise pas a."],
                mistakes=["Appliquer Gauss sans vérifier a ∧ b = 1.", "Diviser une congruence sans précaution."],
            )],
            qcm=[
                (r"$2^{10}$ modulo 11 vaut :", ["0", "1", "2", "10"], [1], "Fermat : 11 premier, 2¹⁰ ≡ 1 [11]."),
                (r"$\mathrm{pgcd}(84, 36)$ vaut :", ["6", "12", "18", "4"], [1], "84 = 2×36 + 12 ; 36 = 3×12."),
            ],
            vf=[("L'équation 6x + 9y = 4 a des solutions entières.", False, "pgcd(6, 9) = 3 ne divise pas 4.")],
            exercises=[],
            terms=[("Congruence", "الموافقة بترديد", "a ≡ b [n] si n divise a − b.", "a et b ont le même reste dans la division par n.")],
        ),
        dict(
            slug="m-c12-structures", title="Structures algébriques", title_ar="البنيات الجبرية", branches=SM,
            lessons=[dict(
                slug="m-l12-structures", title="Lois de composition, groupes, anneaux, corps",
                title_ar="قوانين التركيب الداخلية، الزمر، الحلقات، الأجسام",
                summary=r"""Une loi de composition interne peut être associative, commutative, admettre un élément neutre et des
symétriques. Un groupe réunit associativité, neutre et symétriques ; un anneau a deux lois, un corps en plus
l'inversibilité des éléments non nuls.""",
                content=r"""
### 1. Loi de composition interne (LCI)
$*$ sur $E$ : $\forall a,b\in E,\ a*b\in E$. Propriétés : associativité, commutativité, élément neutre $e$,
symétrique $a'$ ($a*a'=a'*a=e$).

### 2. Groupe $(G,*)$
LCI associative, avec neutre, tout élément symétrisable. **Sous-groupe** : $H\neq\emptyset$ et
$\forall a,b\in H,\ a*b'\in H$.
**Morphisme** : $f(a*b)=f(a)\top f(b)$ ; l'image d'un groupe par un morphisme est un groupe.

### 3. Anneau et corps
$(A,+,\times)$ anneau : $(A,+)$ groupe commutatif, $\times$ associative et distributive sur $+$.
Corps : anneau commutatif unitaire où tout élément non nul est inversible ($\mathbb Q$, $\mathbb R$, $\mathbb C$).

### 4. Espaces vectoriels (aperçu)
$(E,+,\cdot)$ sur $\mathbb R$ ; famille libre, génératrice, base ; dimension.
""",
                key_points=["Groupe : associativité + neutre + symétriques.", "Sous-groupe : a * b' ∈ H.",
                            "Corps : anneau commutatif où tout non-nul est inversible."],
                mistakes=["Oublier de vérifier que la loi est interne.", "Confondre neutre à droite et neutre tout court (loi non commutative)."],
            )],
            qcm=[("$(\\mathbb Z,+)$ est :", ["un groupe commutatif", "un corps", "un groupe non commutatif", "pas un groupe"], [0],
                  "Addition associative, commutative, neutre 0, opposés.")],
            vf=[("(ℤ, +, ×) est un corps.", False, "2 n'a pas d'inverse dans ℤ.")],
            exercises=[],
            terms=[("Groupe", "زمرة", "Ensemble muni d'une loi associative, avec neutre, où chaque élément a un symétrique.",
                    "Un cadre où l'on peut toujours « annuler » une opération.")],
        ),
    ]),
]
