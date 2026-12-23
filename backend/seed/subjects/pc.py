r"""Physique-Chimie — 2BAC, starter library. Formulas in LaTeX ($…$).

Branch tags: chapters that are usually taught only in the Sciences Physiques and Sciences Mathématiques
streams are tagged "pc,sm-a,sm-b". This mapping is a starting point to be checked by the subject's
professor (editable in the administration).
"""
SUBJECT = "pc"
SOURCE_REF = ("Progression usuelle du programme de physique-chimie de 2BAC (Maroc). Structure indicative, "
              "à vérifier par le professeur de la matière.")

PC_SM = "pc,sm-a,sm-b"

UNITS = [
    dict(slug="pc-u1-ondes", title="Ondes", title_ar="الموجات", chapters=[
        dict(
            slug="pc-c1-ondes-mecaniques", title="Ondes mécaniques progressives", title_ar="الموجات الميكانيكية المتوالية",
            lessons=[dict(
                slug="pc-l1-ondes-mecaniques", title="Propagation, célérité, retard, ondes périodiques",
                title_ar="الانتشار، سرعة الانتشار، التأخر الزمني، الموجات الدورية",
                summary=r"""Une onde mécanique est la propagation d'une perturbation dans un milieu matériel, sans transport de
matière mais avec transport d'énergie. Sa célérité $v=\dfrac{d}{\tau}$ ; pour une onde périodique,
$\lambda=vT=\dfrac vN$.""",
                content=r"""
### 1. Définitions
- **Onde mécanique** : propagation d'une perturbation dans un milieu **matériel** (pas dans le vide).
- **Transversale** : déformation perpendiculaire à la direction de propagation (corde) ;
  **longitudinale** : parallèle (son dans l'air, ressort).
- Pas de transport de matière, mais transport d'**énergie**.

### 2. Célérité et retard temporel
$v=\dfrac{d}{\tau}$ (m·s⁻¹) où $\tau$ est le retard entre deux points distants de $d$.
Un point $M$ reproduit le mouvement de la source $S$ avec un retard $\tau=\dfrac{SM}{v}$ : $y_M(t)=y_S(t-\tau)$.

### 3. Ondes progressives périodiques
- Période $T$ (s), fréquence $N=\dfrac1T$ (Hz), **longueur d'onde** $\lambda=vT=\dfrac vN$ (m).
- Deux points distants de $k\lambda$ vibrent **en phase** ; de $(2k+1)\dfrac\lambda2$ : **en opposition de phase**.

### 4. Diffraction et dispersion
- **Diffraction** : notable quand l'ouverture $a$ est du même ordre ou plus petite que $\lambda$ ; la fréquence est conservée.
- Milieu **dispersif** : la célérité dépend de la fréquence (ex. ondes à la surface de l'eau).
""",
                key_points=["v = d/τ ; y_M(t) = y_S(t − τ).", "λ = vT = v/N.", "En phase : distance kλ.",
                            "Diffraction si a ≤ λ (même ordre)."],
                mistakes=["Croire que l'onde transporte la matière.", "Confondre période temporelle T et période spatiale λ."],
            )],
            qcm=[
                (r"Une onde de fréquence 50 Hz se propage à 10 m·s⁻¹. Sa longueur d'onde vaut :", ["0,2 m", "5 m", "500 m", "0,5 m"], [0], "λ = v/N = 10/50."),
                ("Le son dans l'air est une onde :", ["transversale", "longitudinale", "électromagnétique", "qui se propage dans le vide"], [1],
                 "Compression-dilatation parallèle à la propagation."),
            ],
            vf=[("Une onde mécanique peut se propager dans le vide.", False, "Il faut un milieu matériel."),
                ("Lors de la diffraction, la fréquence de l'onde est conservée.", True, "Seule la direction de propagation change.")],
            exercises=[dict(
                slug="pc-ex1-ondes", title="Célérité et retard sur une corde", difficulty=1, duration=15,
                statement=r"""
Une perturbation créée en $S$ à $t=0$ atteint le point $M$ ($SM=1{,}2$ m) à $t=0{,}4$ s.
1. Calculer la célérité $v$.
2. La source vibre ensuite avec $N=5$ Hz. Calculer $\lambda$.
3. Comparer les mouvements de $S$ et de $M$.
""",
                correction=r"""
1. $v=\dfrac{SM}{\tau}=\dfrac{1{,}2}{0{,}4}=3$ m·s⁻¹.
2. $\lambda=\dfrac vN=\dfrac35=0{,}6$ m.
3. $\dfrac{SM}{\lambda}=\dfrac{1{,}2}{0{,}6}=2$ : $SM=2\lambda$, $S$ et $M$ vibrent **en phase**.
""")],
            terms=[("Longueur d'onde", "طول الموجة", "Distance parcourue par l'onde pendant une période : λ = vT.",
                    "La « taille » d'un motif de l'onde qui se répète.")],
        ),
        dict(
            slug="pc-c2-lumiere", title="Propagation des ondes lumineuses", title_ar="انتشار الموجات الضوئية",
            lessons=[dict(
                slug="pc-l2-lumiere", title="Diffraction de la lumière, dispersion, indice", title_ar="حيود الضوء، التبدد، معامل الانكسار",
                summary=r"""La lumière est une onde électromagnétique qui se propage aussi dans le vide ($c\approx3\times10^8$ m·s⁻¹).
La diffraction par une fente de largeur $a$ donne un écart angulaire $\theta=\dfrac\lambda a$ ; un prisme disperse la
lumière blanche car l'indice dépend de la fréquence.""",
                content=r"""
### 1. Nature ondulatoire
Onde électromagnétique ; dans le vide $c=3{,}00\times10^8$ m·s⁻¹ ; $\lambda_0=\dfrac cN$.
Lumière visible : environ 400 nm (violet) à 800 nm (rouge).

### 2. Diffraction
Par une fente (ou un fil) de largeur $a$ : écart angulaire $\theta\approx\dfrac{\lambda}{a}$ (rad).
Sur un écran à distance $D$, largeur de la tache centrale $L=2D\tan\theta\approx\dfrac{2\lambda D}{a}$.

### 3. Milieu transparent et dispersion
Indice : $n=\dfrac cv$ ; dans le milieu, $\lambda=\dfrac{\lambda_0}{n}$ (la fréquence ne change pas).
Le prisme est dispersif : $n$ dépend de la fréquence, chaque radiation est déviée différemment.
""",
                key_points=["θ = λ/a.", "L ≈ 2λD/a.", "n = c/v ; λ = λ₀/n.", "La fréquence ne change pas d'un milieu à l'autre."],
                mistakes=["Changer la fréquence lors d'un changement de milieu.", "Oublier de convertir les nm en m."],
            )],
            qcm=[(r"Un laser ($\lambda=600$ nm) éclaire une fente de $a=0{,}1$ mm. $\theta$ vaut :", ["6 × 10⁻³ rad", "6 × 10⁻⁶ rad", "0,6 rad", "6 rad"], [0],
                  "600×10⁻⁹ / 1×10⁻⁴ = 6×10⁻³ rad.")],
            vf=[("La lumière peut se propager dans le vide.", True, "C'est une onde électromagnétique.")],
            exercises=[],
            terms=[("Diffraction", "الحيود", "Étalement d'une onde qui rencontre une ouverture ou un obstacle de taille comparable à λ.",
                    "L'onde « contourne » les bords.")],
        ),
    ]),
    dict(slug="pc-u2-nucleaire", title="Transformations nucléaires", title_ar="التحولات النووية", chapters=[
        dict(
            slug="pc-c3-radioactivite", title="Décroissance radioactive", title_ar="التناقص الإشعاعي",
            lessons=[dict(
                slug="pc-l3-radioactivite", title="Radioactivité α, β⁻, β⁺, γ et loi de décroissance",
                title_ar="النشاط الإشعاعي ألفا، بيتا، غاما وقانون التناقص",
                summary=r"""Un noyau instable se désintègre spontanément. La loi de décroissance $N(t)=N_0e^{-\lambda t}$ fait
intervenir la constante radioactive $\lambda$ ; la demi-vie $t_{1/2}=\dfrac{\ln2}{\lambda}$ ; l'activité $a=\lambda N$.""",
                content=r"""
### 1. Noyau et radioactivité
Noyau $^{A}_{Z}X$ : $Z$ protons, $N=A-Z$ neutrons. Lois de **Soddy** : conservation du nombre de charge $Z$ et
du nombre de nucléons $A$.
- **α** : émission de $^4_2\mathrm{He}$ ; **β⁻** : émission d'un électron $^{\ 0}_{-1}e$ (un neutron devient proton) ;
  **β⁺** : émission d'un positon $^0_{1}e$ ; **γ** : désexcitation du noyau fils.

### 2. Loi de décroissance
$N(t)=N_0e^{-\lambda t}$ ; $\lambda$ en s⁻¹ ; constante de temps $\tau=\dfrac1\lambda$.
**Demi-vie** : $t_{1/2}=\dfrac{\ln2}{\lambda}$ (au bout de $n$ demi-vies, il reste $\dfrac{N_0}{2^n}$).

### 3. Activité
$a(t)=-\dfrac{dN}{dt}=\lambda N(t)=a_0e^{-\lambda t}$, en becquerels (Bq = désintégration/s).

### 4. Datation
$t=\dfrac{1}{\lambda}\ln\dfrac{a_0}{a}=\dfrac{t_{1/2}}{\ln 2}\ln\dfrac{a_0}{a}$ (ex. carbone 14).
""",
                key_points=["N(t) = N₀e^(−λt).", "t½ = ln2/λ.", "a = λN (Bq).", "Soddy : conservation de A et Z."],
                mistakes=["Confondre λ (constante radioactive) avec la longueur d'onde.", "Oublier de convertir t½ en secondes pour calculer a."],
            )],
            qcm=[
                ("Au bout de 3 demi-vies, la fraction de noyaux restants est :", ["1/3", "1/6", "1/8", "1/9"], [2], "(1/2)³ = 1/8."),
                (r"Dans une désintégration β⁻, le noyau fils a :", ["Z + 1 et même A", "Z − 1 et même A", "Z − 2 et A − 4", "même Z et A"], [0],
                 "Un neutron se transforme en proton."),
            ],
            vf=[("L'activité d'un échantillon radioactif diminue au cours du temps.", True, "a = λN et N diminue.")],
            exercises=[dict(
                slug="pc-ex3-datation", title="Datation au carbone 14", difficulty=2, duration=20,
                statement=r"""
La demi-vie du carbone 14 est $t_{1/2}=5730$ ans. Un échantillon ancien a une activité égale à 25 % de celle
d'un échantillon vivant identique. Déterminer son âge.
""",
                correction=r"""
$\dfrac{a}{a_0}=0{,}25=\dfrac14=\left(\dfrac12\right)^2$ : il s'est écoulé **2 demi-vies**, soit $t=2\times5730=11\,460$ ans.
(Par le calcul : $t=\dfrac{t_{1/2}}{\ln2}\ln\dfrac{a_0}{a}=\dfrac{5730}{\ln 2}\ln4=11\,460$ ans.)
""")],
            terms=[("Demi-vie", "عمر النصف", "Durée au bout de laquelle la moitié des noyaux initiaux s'est désintégrée.",
                    "Toutes les t½, la quantité est divisée par deux.")],
        ),
        dict(
            slug="pc-c4-masse-energie", title="Noyaux, masse et énergie", title_ar="النوى، الكتلة والطاقة",
            lessons=[dict(
                slug="pc-l4-masse-energie", title="Défaut de masse, énergie de liaison, fission et fusion",
                title_ar="النقص الكتلي، طاقة الربط، الانشطار والاندماج",
                summary=r"""La masse d'un noyau est inférieure à la somme des masses de ses nucléons : ce défaut de masse
correspond à l'énergie de liaison $E_\ell=\Delta m\,c^2$. Fission et fusion libèrent de l'énergie car elles mènent à
des noyaux plus stables.""",
                content=r"""
### 1. Équivalence masse-énergie
$E=mc^2$. Unités : $1\ \mathrm{u}=1{,}66054\times10^{-27}$ kg ; $1\ \mathrm{u}\cdot c^2\approx931{,}5$ MeV ;
$1\ \mathrm{MeV}=1{,}602\times10^{-13}$ J.

### 2. Défaut de masse et énergie de liaison
$\Delta m=Zm_p+(A-Z)m_n-m(^A_ZX)>0$ ; $E_\ell=\Delta m\,c^2$.
Énergie de liaison **par nucléon** $\dfrac{E_\ell}{A}$ : plus elle est grande, plus le noyau est stable (courbe d'Aston).

### 3. Bilan énergétique d'une réaction
$\Delta E=(m_{\text{produits}}-m_{\text{réactifs}})c^2$ ; si $\Delta E<0$ l'énergie libérée est $|\Delta E|$.
- **Fission** : un noyau lourd se scinde (ex. uranium 235 + neutron).
- **Fusion** : deux noyaux légers s'unissent (ex. deutérium + tritium).
""",
                key_points=["E_ℓ = Δm c².", "E_ℓ/A grand ⇒ noyau stable.", "ΔE = (m_produits − m_réactifs)c².",
                            "Fission : noyaux lourds ; fusion : noyaux légers."],
                mistakes=["Inverser l'ordre dans Δm (il doit être positif).", "Mélanger MeV et J sans conversion."],
            )],
            qcm=[("Le noyau le plus stable est celui qui a :", ["la plus grande masse", "la plus grande énergie de liaison par nucléon",
                  "le plus grand Z", "le plus petit A"], [1], "Courbe d'Aston.")],
            vf=[("La masse d'un noyau est égale à la somme des masses de ses nucléons isolés.", False, "Elle est inférieure (défaut de masse).")],
            exercises=[],
            terms=[("Énergie de liaison", "طاقة الربط", "Énergie qu'il faut fournir à un noyau au repos pour le dissocier en nucléons isolés.",
                    "La « colle » du noyau, mesurée en énergie.")],
        ),
    ]),
    dict(slug="pc-u3-electricite", title="Électricité", title_ar="الكهرباء", chapters=[
        dict(
            slug="pc-c5-rc", title="Dipôle RC", title_ar="ثنائي القطب RC",
            lessons=[dict(
                slug="pc-l5-rc", title="Charge et décharge d'un condensateur", title_ar="شحن وتفريغ مكثف",
                summary=r"""Un condensateur de capacité $C$ porte une charge $q=Cu_C$. En série avec $R$ sous un échelon de tension
$E$, $u_C(t)=E(1-e^{-t/\tau})$ avec $\tau=RC$. L'énergie stockée vaut $\tfrac12Cu_C^2$.""",
                content=r"""
### 1. Condensateur
$q=C\,u_C$ (C en farads) ; $i=\dfrac{dq}{dt}=C\dfrac{du_C}{dt}$ (convention récepteur).

### 2. Charge (échelon $E$)
Loi des tensions : $RC\dfrac{du_C}{dt}+u_C=E$. Solution avec $u_C(0)=0$ :
$u_C(t)=E\left(1-e^{-t/\tau}\right)$, $\tau=RC$ (s). À $t=\tau$ : $u_C\approx0{,}63E$ ; à $5\tau$ : charge quasi complète.
$i(t)=\dfrac ERe^{-t/\tau}$.

### 3. Décharge
$RC\dfrac{du_C}{dt}+u_C=0$ ⇒ $u_C(t)=Ee^{-t/\tau}$ ; à $t=\tau$ : $u_C\approx0{,}37E$.

### 4. Détermination graphique de $\tau$
Tangente à l'origine de $u_C(t)$ : elle coupe l'asymptote $u_C=E$ à $t=\tau$.

### 5. Énergie
$\mathcal E_e=\dfrac12Cu_C^2=\dfrac{q^2}{2C}$.
""",
                key_points=["τ = RC.", "Charge : u_C = E(1 − e^(−t/τ)).", "Décharge : u_C = E e^(−t/τ).", "E_e = ½ C u_C²."],
                mistakes=["Oublier que la tension aux bornes d'un condensateur est continue.", "Utiliser des µF sans conversion."],
            )],
            qcm=[
                (r"$R=10$ kΩ, $C=100$ µF : $\tau$ vaut :", ["1 s", "0,1 s", "10 s", "1 ms"], [0], "10⁴ × 10⁻⁴ = 1 s."),
                ("À t = τ lors de la charge, u_C vaut environ :", ["37 % de E", "50 % de E", "63 % de E", "100 % de E"], [2], "1 − e⁻¹ ≈ 0,63."),
            ],
            vf=[("En régime permanent de charge, le courant dans un circuit RC est nul.", True, "du_C/dt = 0 donc i = 0.")],
            exercises=[dict(
                slug="pc-ex5-rc", title="Exploitation d'une courbe de charge", difficulty=2, duration=20,
                statement=r"""
Un condensateur ($C$ inconnue) se charge à travers $R=2$ kΩ sous $E=6$ V. La tangente à l'origine de $u_C(t)$ coupe
la droite $u_C=6$ V à $t=4$ ms.
1. Déterminer $\tau$ puis $C$.
2. Calculer l'énergie stockée en fin de charge.
""",
                correction=r"""
1. $\tau=4$ ms ; $C=\dfrac\tau R=\dfrac{4\times10^{-3}}{2\times10^3}=2\times10^{-6}$ F $=2$ µF.
2. $\mathcal E_e=\tfrac12CE^2=\tfrac12\times2\times10^{-6}\times36=3{,}6\times10^{-5}$ J.
""")],
            terms=[("Constante de temps", "ثابتة الزمن", "τ = RC : durée caractéristique de la charge ou décharge.",
                    "Plus τ est grand, plus le condensateur se charge lentement.")],
        ),
        dict(
            slug="pc-c6-rl", title="Dipôle RL", title_ar="ثنائي القطب RL",
            lessons=[dict(
                slug="pc-l6-rl", title="Établissement et rupture du courant dans une bobine", title_ar="إقامة وانعدام التيار في وشيعة",
                summary=r"""Une bobine d'inductance $L$ s'oppose aux variations du courant : $u_L=ri+L\dfrac{di}{dt}$. Le courant
s'établit selon $i(t)=I_0(1-e^{-t/\tau})$ avec $\tau=\dfrac LR$ ; l'énergie stockée vaut $\tfrac12Li^2$.""",
                content=r"""
### 1. Bobine
$u_L=ri+L\dfrac{di}{dt}$ ($L$ en henrys). Le courant dans une bobine est **continu** (pas de saut).

### 2. Établissement du courant (échelon $E$, résistance totale $R$)
$\dfrac LR\dfrac{di}{dt}+i=\dfrac ER$ ⇒ $i(t)=I_0\left(1-e^{-t/\tau}\right)$, $I_0=\dfrac ER$, $\tau=\dfrac LR$.

### 3. Rupture
$i(t)=I_0e^{-t/\tau}$.

### 4. Énergie
$\mathcal E_m=\dfrac12Li^2$.
""",
                key_points=["τ = L/R.", "i(t) = I₀(1 − e^(−t/τ)).", "E_m = ½ L i².", "Le courant dans une bobine est continu."],
                mistakes=["Oublier la résistance interne r de la bobine dans R.", "Penser que u_L = 0 en régime permanent si r ≠ 0."],
            )],
            qcm=[(r"$L=0{,}5$ H, $R=50$ Ω : $\tau$ vaut :", ["10 ms", "25 s", "0,1 s", "100 s"], [0], "0,5/50 = 0,01 s.")],
            vf=[("Une bobine retarde l'établissement du courant.", True, "Elle s'oppose aux variations de i.")],
            exercises=[],
            terms=[("Inductance", "معامل التحريض", "Grandeur L (en H) caractérisant une bobine : u = L di/dt.",
                    "Une sorte d'« inertie » du courant.")],
        ),
        dict(
            slug="pc-c7-rlc", title="Oscillations libres d'un circuit RLC série", title_ar="التذبذبات الحرة في دارة RLC متوالية",
            lessons=[dict(
                slug="pc-l7-rlc", title="Régimes, période propre, échanges d'énergie", title_ar="الأنظمة، الدور الخاص، تبادل الطاقة",
                summary=r"""Un condensateur chargé qui se décharge dans une bobine produit des oscillations. Sans résistance, elles
sont sinusoïdales de période propre $T_0=2\pi\sqrt{LC}$ ; la résistance les amortit (régime pseudo-périodique,
puis apériodique).""",
                content=r"""
### 1. Circuit LC idéal
$\dfrac{d^2q}{dt^2}+\dfrac{1}{LC}q=0$ ⇒ $q(t)=Q_m\cos\left(\dfrac{2\pi}{T_0}t+\varphi\right)$, $T_0=2\pi\sqrt{LC}$.

### 2. Énergie
$\mathcal E=\dfrac{q^2}{2C}+\dfrac12Li^2$ : constante sans résistance (échange entre condensateur et bobine).
Avec $R$ : $\dfrac{d\mathcal E}{dt}=-Ri^2<0$ (pertes par effet Joule).

### 3. Régimes amortis
- **Pseudo-périodique** ($R$ faible) : oscillations d'amplitude décroissante, pseudo-période $T\approx T_0$.
- **Apériodique** ($R$ grande) : retour à zéro sans oscillation.

### 4. Entretien des oscillations
Un générateur à résistance négative ($u=R_0i$ avec $R_0=R$) compense les pertes : oscillations sinusoïdales.
""",
                key_points=["T₀ = 2π√(LC).", "E = q²/2C + ½Li².", "R dissipe l'énergie : dE/dt = −Ri².", "Pseudo-période ≈ T₀."],
                mistakes=["Écrire T₀ = 2πLC (racine oubliée).", "Penser que l'énergie totale se conserve quand R ≠ 0."],
            )],
            qcm=[("Si on quadruple C, la période propre T₀ est :", ["multipliée par 4", "multipliée par 2", "divisée par 2", "inchangée"], [1],
                  "T₀ ∝ √C.")],
            vf=[("Dans un circuit RLC, la résistance provoque l'amortissement des oscillations.", True, "Effet Joule.")],
            exercises=[],
            terms=[("Période propre", "الدور الخاص", "T₀ = 2π√(LC) : période des oscillations libres non amorties.",
                    "Le « rythme naturel » du circuit LC.")],
        ),
        dict(
            slug="pc-c8-modulation", title="Ondes électromagnétiques et modulation d'amplitude", title_ar="الموجات الكهرمغنطيسية وتضمين الوسع",
            branches=PC_SM,
            lessons=[dict(
                slug="pc-l8-modulation", title="Modulation et démodulation d'amplitude", title_ar="تضمين وإزالة تضمين الوسع",
                summary=r"""Pour transmettre un signal basse fréquence, on module l'amplitude d'une porteuse haute fréquence :
$u_s(t)=k[U_0+s(t)]\cos(2\pi F_pt)$. Une bonne modulation exige $F_p\gg f_s$ et un taux $m<1$.""",
                content=r"""
### 1. Principe
Signal modulant $s(t)=S_m\cos(2\pi f_st)$ (basse fréquence) ; porteuse $p(t)=P_m\cos(2\pi F_pt)$ (haute fréquence).
Multiplieur : $u_s(t)=k\,[U_0+s(t)]\,P_m\cos(2\pi F_pt)$.

### 2. Taux de modulation
$m=\dfrac{S_m}{U_0}=\dfrac{U_{max}-U_{min}}{U_{max}+U_{min}}$. **Bonne modulation** : $m<1$ et $F_p\gg f_s$
(sinon surmodulation).

### 3. Démodulation
Détecteur d'enveloppe (diode + circuit $RC$ parallèle) avec $\dfrac{1}{F_p}\ll RC<\dfrac1{f_s}$, puis élimination de
la composante continue (filtre passe-haut).
""",
                key_points=["m = S_m/U₀ < 1.", "F_p ≫ f_s.", "Détection d'enveloppe : 1/F_p ≪ RC < 1/f_s."],
                mistakes=["Inverser les conditions sur RC.", "Confondre surmodulation et bonne modulation."],
            )],
            qcm=[("Une bonne modulation d'amplitude exige :", ["m > 1", "m < 1", "F_p < f_s", "U₀ = 0"], [1], "Sinon surmodulation.")],
            vf=[],
            exercises=[],
            terms=[("Porteuse", "الموجة الحاملة", "Onde haute fréquence dont on module l'amplitude pour transporter un signal.",
                    "Le « véhicule » du message.")],
        ),
    ]),
    dict(slug="pc-u4-mecanique", title="Mécanique", title_ar="الميكانيك", chapters=[
        dict(
            slug="pc-c9-newton", title="Lois de Newton", title_ar="قوانين نيوتن",
            lessons=[dict(
                slug="pc-l9-newton", title="Vecteurs cinématiques et deuxième loi de Newton", title_ar="المتجهات الحركية والقانون الثاني لنيوتن",
                summary=r"""Dans un référentiel galiléen, $\sum\vec F_{ext}=m\vec a_G$. Les vecteurs position, vitesse et accélération
se déduisent par dérivation ; dans la base de Frenet, $a_T=\dfrac{dv}{dt}$ et $a_N=\dfrac{v^2}{\rho}$.""",
                content=r"""
### 1. Cinématique
$\vec v=\dfrac{d\overrightarrow{OG}}{dt}$ ; $\vec a=\dfrac{d\vec v}{dt}$.
Base de Frenet : $\vec a=\dfrac{dv}{dt}\vec u+\dfrac{v^2}{\rho}\vec n$.
- Rectiligne uniforme : $\vec a=\vec 0$ ; uniformément varié : $\vec a$ constant colinéaire à $\vec v$.
- Circulaire uniforme : $a=\dfrac{v^2}{R}$, dirigée vers le centre.

### 2. Les trois lois
1. **Principe d'inertie** : $\sum\vec F=\vec0\iff\vec v_G$ constant (référentiel galiléen).
2. **Deuxième loi** : $\sum\vec F_{ext}=m\vec a_G$.
3. **Actions réciproques** : $\vec F_{A/B}=-\vec F_{B/A}$.

### 3. Méthode
Système → référentiel → bilan des forces → 2ᵉ loi → projection sur des axes → équations horaires.

### 4. Plan incliné sans frottement
$a=g\sin\alpha$ ; avec frottement $f$ : $a=g\sin\alpha-\dfrac fm$.
""",
                key_points=["ΣF = m a_G.", "a_N = v²/ρ.", "Méthode : système, référentiel, forces, projection.", "Plan incliné : a = g sin α."],
                mistakes=["Oublier une force (réaction du support).", "Projeter sur des axes sans les définir."],
            )],
            qcm=[("Un mobile en mouvement circulaire uniforme a une accélération :", ["nulle", "tangentielle", "centripète", "parallèle à la vitesse"], [2],
                  "a = v²/R vers le centre.")],
            vf=[("Si la somme des forces est nulle, le centre d'inertie est immobile ou en mouvement rectiligne uniforme.", True, "Principe d'inertie.")],
            exercises=[dict(
                slug="pc-ex9-plan-incline", title="Solide sur un plan incliné", difficulty=2, duration=20,
                statement=r"""
Un solide de masse $m=0{,}5$ kg glisse sans frottement sur un plan incliné d'angle $\alpha=30°$, lâché sans vitesse
initiale. On prend $g=10$ m·s⁻².
1. Faire le bilan des forces et déterminer l'accélération.
2. Calculer la vitesse après un parcours de $2$ m.
""",
                correction=r"""
1. Forces : poids $\vec P$ et réaction normale $\vec R$. Projection sur l'axe du plan (vers le bas) :
   $mg\sin\alpha=ma$ ⇒ $a=g\sin\alpha=10\times0{,}5=5$ m·s⁻².
2. Mouvement uniformément accéléré : $v^2=2ad=2\times5\times2=20$ ⇒ $v=2\sqrt5\approx4{,}47$ m·s⁻¹.
""")],
            terms=[("Référentiel galiléen", "مرجع غاليلي", "Référentiel dans lequel le principe d'inertie est vérifié.",
                    "Le terrestre l'est en bonne approximation pour des expériences courtes.")],
        ),
        dict(
            slug="pc-c10-chute", title="Chute verticale et mouvements plans", title_ar="السقوط الرأسي والحركات المستوية",
            lessons=[dict(
                slug="pc-l10-chute", title="Chute libre, frottements fluides, projectile", title_ar="السقوط الحر، الاحتكاك المائع، المقذوف",
                summary=r"""En chute libre $\vec a=\vec g$. Avec frottements fluides $f=kv$ ou $kv^2$, la vitesse tend vers une vitesse
limite. Un projectile lancé avec $\vec v_0$ décrit une parabole.""",
                content=r"""
### 1. Chute libre verticale
$\vec a=\vec g$ ; $v=gt+v_0$ ; $z=\tfrac12gt^2+v_0t+z_0$ (axe vers le bas).

### 2. Chute avec frottements fluides
Poussée d'Archimède $F_A=\rho_f Vg$ ; frottement $f=kv^n$.
$\dfrac{dv}{dt}=A-Bv^n$ ; **vitesse limite** quand $\dfrac{dv}{dt}=0$ : $v_\ell=\left(\dfrac AB\right)^{1/n}$.
**Méthode d'Euler** : $v_{i+1}=v_i+a_i\Delta t$, $a_i=A-Bv_i^n$.

### 3. Projectile dans le champ de pesanteur
$\vec v_0$ faisant l'angle $\alpha$ avec l'horizontale :
$x=v_0\cos\alpha\,t$ ; $z=-\tfrac12gt^2+v_0\sin\alpha\,t$.
Trajectoire : $z=-\dfrac{g}{2v_0^2\cos^2\alpha}x^2+x\tan\alpha$ (parabole).
Flèche : $z_{max}=\dfrac{v_0^2\sin^2\alpha}{2g}$ ; portée : $\dfrac{v_0^2\sin2\alpha}{g}$.

### 4. Particule chargée dans un champ électrique uniforme
$\vec F=q\vec E$ ⇒ $\vec a=\dfrac{q\vec E}{m}$ : mouvement analogue au projectile.
""",
                key_points=["Chute libre : a = g.", "Vitesse limite : dv/dt = 0.", "Euler : v_{i+1} = v_i + a_i Δt.",
                            "Projectile : trajectoire parabolique, portée v₀² sin2α / g."],
                mistakes=["Oublier la poussée d'Archimède dans un liquide.", "Se tromper de signe selon l'orientation de l'axe."],
            )],
            qcm=[("La portée d'un projectile (sol horizontal) est maximale pour α =", ["30°", "45°", "60°", "90°"], [1], "sin 2α maximal.")],
            vf=[("En chute libre, la masse du corps n'influence pas son mouvement.", True, "a = g pour tous les corps.")],
            exercises=[],
            terms=[("Vitesse limite", "السرعة الحدية", "Vitesse constante atteinte quand les frottements compensent le poids (et Archimède).",
                    "Le parachutiste finit par tomber à vitesse constante.")],
        ),
        dict(
            slug="pc-c11-satellites", title="Satellites et planètes", title_ar="الأقمار الاصطناعية والكواكب",
            lessons=[dict(
                slug="pc-l11-satellites", title="Gravitation, mouvement circulaire, lois de Kepler", title_ar="التجاذب، الحركة الدائرية، قوانين كبلر",
                summary=r"""Un satellite en orbite circulaire de rayon $r$ autour d'un astre de masse $M$ a une vitesse
$v=\sqrt{\dfrac{GM}{r}}$ et une période $T=2\pi\sqrt{\dfrac{r^3}{GM}}$, conforme à la 3ᵉ loi de Kepler $\dfrac{T^2}{r^3}=\dfrac{4\pi^2}{GM}$.""",
                content=r"""
### 1. Loi de gravitation universelle
$F=G\dfrac{mM}{r^2}$, $G=6{,}67\times10^{-11}$ SI.

### 2. Orbite circulaire
2ᵉ loi de Newton dans le référentiel géocentrique : $G\dfrac{mM}{r^2}=m\dfrac{v^2}{r}$ ⇒ mouvement **uniforme**,
$v=\sqrt{\dfrac{GM}{r}}$, $T=\dfrac{2\pi r}{v}=2\pi\sqrt{\dfrac{r^3}{GM}}$.

### 3. Lois de Kepler
1. Orbites elliptiques, l'astre attracteur à un foyer.
2. Loi des aires : aires égales balayées en des durées égales.
3. $\dfrac{T^2}{a^3}=\text{constante}$ (pour un même astre attracteur).

### 4. Satellite géostationnaire
Orbite équatoriale, sens de rotation de la Terre, période égale à celle de la rotation de la Terre sur elle-même
(environ 23 h 56 min), altitude d'environ 36 000 km.
""",
                key_points=["v = √(GM/r).", "T² / r³ = 4π² / GM.", "Mouvement circulaire uniforme.", "Géostationnaire : T = période de rotation terrestre."],
                mistakes=["Utiliser l'altitude h au lieu du rayon r = R_T + h.", "Croire que v dépend de la masse du satellite."],
            )],
            qcm=[("La vitesse d'un satellite en orbite circulaire dépend :", ["de sa masse", "du rayon de l'orbite", "de sa forme", "de sa couleur"], [1],
                  "v = √(GM/r).")],
            vf=[("Plus un satellite est loin, plus sa période est grande.", True, "T ∝ r^(3/2).")],
            exercises=[],
            terms=[("Troisième loi de Kepler", "القانون الثالث لكبلر", "T²/a³ est le même pour tous les corps tournant autour du même astre.",
                    "Les satellites lointains mettent beaucoup plus de temps à faire un tour.")],
        ),
        dict(
            slug="pc-c12-oscillateurs", title="Systèmes oscillants mécaniques", title_ar="المتذبذبات الميكانيكية",
            lessons=[dict(
                slug="pc-l12-oscillateurs", title="Pendule élastique, pendule pesant, énergie", title_ar="النواس المرن، النواس الوازن، الطاقة",
                summary=r"""Le pendule élastique horizontal sans frottement obéit à $\ddot x+\dfrac km x=0$ : oscillations
sinusoïdales de période $T_0=2\pi\sqrt{\dfrac mk}$. Son énergie mécanique $\tfrac12mv^2+\tfrac12kx^2$ est conservée.""",
                content=r"""
### 1. Pendule élastique horizontal
$\ddot x+\dfrac km x=0$ ⇒ $x(t)=X_m\cos\left(\dfrac{2\pi}{T_0}t+\varphi\right)$, $T_0=2\pi\sqrt{\dfrac mk}$.

### 2. Pendule simple (petites oscillations)
$\ddot\theta+\dfrac g\ell\theta=0$ ⇒ $T_0=2\pi\sqrt{\dfrac\ell g}$.

### 3. Énergie
$E_m=E_c+E_{pe}=\tfrac12mv^2+\tfrac12kx^2=\tfrac12kX_m^2$ (sans frottement). Avec frottements : amortissement.

### 4. Résonance
Un oscillateur excité à une fréquence proche de sa fréquence propre oscille avec une grande amplitude.
""",
                key_points=["T₀ = 2π√(m/k).", "Pendule simple : T₀ = 2π√(ℓ/g).", "E_m = ½kX_m² conservée sans frottement."],
                mistakes=["Inverser m et k sous la racine.", "Utiliser des degrés au lieu de radians pour θ."],
            )],
            qcm=[("Si on quadruple la masse d'un pendule élastique, T₀ est :", ["×4", "×2", "÷2", "inchangée"], [1], "T₀ ∝ √m.")],
            vf=[("La période d'un pendule simple (petites oscillations) ne dépend pas de la masse.", True, "T₀ = 2π√(ℓ/g).")],
            exercises=[],
            terms=[("Résonance", "الرنين", "Grande amplitude d'oscillation quand l'excitation a une fréquence proche de la fréquence propre.",
                    "Pousser une balançoire au bon rythme.")],
        ),
    ]),
    dict(slug="pc-u5-chimie", title="Chimie", title_ar="الكيمياء", chapters=[
        dict(
            slug="pc-c13-cinetique", title="Transformations lentes et suivi temporel", title_ar="التحولات البطيئة والتتبع الزمني",
            lessons=[dict(
                slug="pc-l13-cinetique", title="Avancement, vitesse volumique, temps de demi-réaction", title_ar="التقدم، السرعة الحجمية، زمن نصف التفاعل",
                summary=r"""On suit une transformation par l'avancement $x(t)$. La vitesse volumique $v=\dfrac1V\dfrac{dx}{dt}$
diminue au cours du temps ; le temps de demi-réaction $t_{1/2}$ est atteint quand $x=\dfrac{x_f}{2}$. Température et
concentrations sont des facteurs cinétiques.""",
                content=r"""
### 1. Transformations rapides et lentes
Rapide : achevée instantanément à notre échelle ; lente : dure de quelques secondes à plusieurs heures.

### 2. Suivi temporel
Méthodes : dosage de prélèvements (après **trempe**), mesure de pression, de conductance, d'absorbance.
Tableau d'avancement → relation entre la grandeur mesurée et $x(t)$.

### 3. Vitesse volumique
$v(t)=\dfrac1V\dfrac{dx}{dt}$ (mol·L⁻¹·s⁻¹) : coefficient directeur de la tangente à $x(t)$, divisé par $V$.

### 4. Temps de demi-réaction
$t_{1/2}$ : durée pour que $x=\dfrac{x_f}2$. Lu sur la courbe $x(t)$.

### 5. Facteurs cinétiques
La vitesse augmente avec la **température** et la **concentration** des réactifs ; un **catalyseur** accélère
sans modifier l'état final.
""",
                key_points=["v = (1/V) dx/dt.", "t½ : x = x_f / 2.", "Facteurs cinétiques : T, concentrations, catalyseur."],
                mistakes=["Confondre t½ et la moitié de la durée totale.", "Oublier de diviser par V pour la vitesse volumique."],
            )],
            qcm=[("Un catalyseur :", ["modifie l'état final", "accélère la réaction", "est consommé", "diminue la température"], [1],
                  "Il est régénéré et ne change pas l'état final.")],
            vf=[("La vitesse volumique d'une réaction diminue généralement au cours du temps.", True, "Les réactifs s'épuisent.")],
            exercises=[],
            terms=[("Temps de demi-réaction", "زمن نصف التفاعل", "Durée au bout de laquelle l'avancement atteint la moitié de sa valeur finale.",
                    "Repère pour comparer la rapidité de deux réactions.")],
        ),
        dict(
            slug="pc-c14-equilibre", title="Transformations non totales, acides et bases", title_ar="التحولات غير الكلية، الأحماض والقواعد",
            lessons=[dict(
                slug="pc-l14-equilibre", title="Quotient de réaction, constante d'équilibre, pH, Ka", title_ar="خارج التفاعل، ثابتة التوازن، pH و Ka",
                summary=r"""Une transformation non totale aboutit à un équilibre où le quotient de réaction vaut la constante
$K$. Pour un couple acide/base, $K_A=\dfrac{[A^-][H_3O^+]}{[AH]}$ et $\mathrm{pH}=\mathrm{p}K_A+\log\dfrac{[A^-]}{[AH]}$.""",
                content=r"""
### 1. Taux d'avancement final
$\tau=\dfrac{x_f}{x_{max}}$ ; $\tau<1$ : transformation non totale.

### 2. Quotient de réaction et équilibre
Pour $aA+bB\rightleftharpoons cC+dD$ (espèces dissoutes) : $Q_r=\dfrac{[C]^c[D]^d}{[A]^a[B]^b}$ (on n'écrit ni l'eau
solvant ni les solides). À l'équilibre : $Q_{r,eq}=K$ (ne dépend que de la température).
Critère d'évolution : si $Q_r<K$, sens direct ; si $Q_r>K$, sens inverse.

### 3. Acides et bases
$\mathrm{pH}=-\log[H_3O^+]$ ; produit ionique de l'eau $K_e=[H_3O^+][HO^-]=10^{-14}$ à 25 °C.
$K_A=\dfrac{[A^-]_{eq}[H_3O^+]_{eq}}{[AH]_{eq}}$ ; $\mathrm{p}K_A=-\log K_A$.
$\mathrm{pH}=\mathrm{p}K_A+\log\dfrac{[A^-]}{[AH]}$ : diagramme de prédominance (AH si pH < pK_A).

### 4. Dosage acido-basique
À l'équivalence : $C_aV_a=C_bV_{bE}$. Repérage : méthode des tangentes, dérivée, indicateur coloré dont la zone de
virage contient le pH à l'équivalence.
""",
                key_points=["τ = x_f / x_max.", "À l'équilibre Q_r = K.", "pH = pK_A + log([A⁻]/[AH]).", "Équivalence : C_aV_a = C_bV_bE."],
                mistakes=["Inclure l'eau dans Q_r.", "Inverser A⁻ et AH dans la relation pH/pK_A."],
            )],
            qcm=[
                ("Une solution a [H₃O⁺] = 10⁻³ mol/L. Son pH vaut :", ["3", "−3", "11", "10⁻³"], [0], "pH = −log 10⁻³ = 3."),
                ("Si pH > pK_A, l'espèce prédominante est :", ["l'acide AH", "la base A⁻", "les deux à égalité", "l'eau"], [1], "log([A⁻]/[AH]) > 0."),
            ],
            vf=[("La constante d'équilibre K dépend des concentrations initiales.", False, "Elle ne dépend que de la température.")],
            exercises=[dict(
                slug="pc-ex14-ph", title="Taux d'avancement d'un acide faible", difficulty=2, duration=20,
                statement=r"""
Une solution d'acide éthanoïque de concentration $C=1{,}0\times10^{-2}$ mol·L⁻¹ a un pH de $3{,}4$.
1. Calculer $[H_3O^+]$.
2. Calculer le taux d'avancement final $\tau$ de la réaction avec l'eau. Conclure.
""",
                correction=r"""
1. $[H_3O^+]=10^{-3{,}4}\approx4{,}0\times10^{-4}$ mol·L⁻¹.
2. $\tau=\dfrac{x_f}{x_{max}}=\dfrac{[H_3O^+]V}{CV}=\dfrac{4{,}0\times10^{-4}}{1{,}0\times10^{-2}}=0{,}04$, soit 4 % :
   transformation très limitée (acide faible).
""")],
            terms=[("Constante d'acidité", "ثابتة الحمضية", "K_A = [A⁻][H₃O⁺]/[AH] à l'équilibre pour le couple AH/A⁻.",
                    "Plus K_A est grand (pK_A petit), plus l'acide est fort.")],
        ),
        dict(
            slug="pc-c15-piles", title="Piles et électrolyse", title_ar="الأعمدة والتحليل الكهربائي",
            lessons=[dict(
                slug="pc-l15-piles", title="Fonctionnement d'une pile, quantité d'électricité, électrolyse", title_ar="اشتغال عمود، كمية الكهرباء، التحليل الكهربائي",
                summary=r"""Une pile convertit de l'énergie chimique en énergie électrique par une réaction d'oxydoréduction
spontanée : oxydation à l'anode (pôle −), réduction à la cathode (pôle +). L'électrolyse est une transformation
forcée. Quantité d'électricité : $Q=I\Delta t=n(e^-)F$.""",
                content=r"""
### 1. Pile
Deux demi-piles reliées par un **pont salin**. Évolution spontanée selon le critère $Q_r<K$.
- **Anode** (pôle −) : **oxydation** ; **cathode** (pôle +) : **réduction**.
- Les électrons circulent dans le circuit extérieur de l'anode vers la cathode.

### 2. Quantité d'électricité
$Q=I\,\Delta t=n(e^-)\,F$, $F\approx9{,}65\times10^4$ C·mol⁻¹. Permet de relier la durée de fonctionnement à
l'avancement.

### 3. Électrolyse
Un générateur impose le sens du courant : transformation **forcée** (sens inverse du sens spontané). À l'anode
(reliée au + du générateur) : oxydation ; à la cathode : réduction. Applications : recharge d'un accumulateur,
dépôt métallique, purification.
""",
                key_points=["Anode : oxydation ; cathode : réduction.", "Q = IΔt = n(e⁻)F.", "Électrolyse : transformation forcée."],
                mistakes=["Associer anode et pôle + pour une pile (c'est le pôle −).", "Oublier le facteur stœchiométrique des électrons."],
            )],
            qcm=[("Dans une pile, l'oxydation a lieu :", ["à la cathode", "à l'anode", "dans le pont salin", "dans le fil"], [1], "Anode = oxydation.")],
            vf=[("L'électrolyse est une transformation spontanée.", False, "Elle est forcée par un générateur.")],
            exercises=[],
            terms=[("Pont salin", "القنطرة الملحية", "Liaison ionique entre deux demi-piles qui assure la neutralité électrique.",
                    "Il « ferme » le circuit côté solutions.")],
        ),
        dict(
            slug="pc-c16-esterification", title="Estérification et hydrolyse", title_ar="الأسترة والحلمأة", branches=PC_SM,
            lessons=[dict(
                slug="pc-l16-esterification", title="Réactions d'estérification-hydrolyse et contrôle", title_ar="تفاعلات الأسترة والحلمأة والتحكم فيها",
                summary=r"""Un acide carboxylique et un alcool forment un ester et de l'eau. La réaction est lente et limitée
(environ 67 % pour un mélange équimolaire avec un alcool primaire). On l'accélère par chauffage et catalyseur, et on
améliore le rendement avec un réactif en excès ou en éliminant un produit.""",
                content=r"""
### 1. Équation
$\mathrm{R{-}COOH}+\mathrm{R'{-}OH}\rightleftharpoons\mathrm{R{-}COO{-}R'}+\mathrm{H_2O}$ (estérification ⇄ hydrolyse).

### 2. Caractéristiques
Lente et **limitée** ; même état d'équilibre atteint dans les deux sens. Mélange équimolaire acide + alcool
primaire : rendement d'environ 67 % ($K=4$).

### 3. Contrôle
- **Vitesse** : chauffage, catalyseur (ions $H^+$, par ex. acide sulfurique).
- **Rendement** : excès d'un réactif, élimination de l'eau ou de l'ester (distillation), ou utilisation d'un
  **anhydride d'acide** (réaction rapide et totale).
- **Saponification** : hydrolyse basique d'un ester, totale (fabrication des savons).
""",
                key_points=["Estérification : lente et limitée.", "Catalyseur : vitesse ; excès/élimination : rendement.",
                            "Anhydride : réaction totale.", "Saponification : hydrolyse basique totale."],
                mistakes=["Croire qu'un catalyseur améliore le rendement.", "Oublier l'eau parmi les produits."],
            )],
            qcm=[("Pour augmenter le rendement d'une estérification, on peut :", ["ajouter un catalyseur", "mettre un réactif en excès",
                  "éliminer l'eau formée", "diminuer la température"], [1, 2], "Le catalyseur n'agit que sur la vitesse.")],
            vf=[("La saponification est une transformation totale.", True, "Hydrolyse basique d'un ester.")],
            exercises=[],
            terms=[("Ester", "إستر", "Composé de formule R−COO−R' obtenu à partir d'un acide carboxylique et d'un alcool.",
                    "Souvent responsable des odeurs de fruits.")],
        ),
    ]),
]
