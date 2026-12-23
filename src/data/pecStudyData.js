export const PEC_STUDY_DATA = {
  'PH-101': {
    code: 'PH-101',
    name: 'Engineering Physics',
    unitLabel: 'Unit 2 • Electromagnetism & Optics',
    explanation: {
      title: "Maxwell's Equations in Free Space & Matter",
      summary:
        "Maxwell unified electricity and magnetism into four coupled differential/integral equations and introduced displacement current to resolve the inconsistency in Ampere's law for time-varying fields.",
      sections: [
        {
          heading: "1. Gauss's Law for Electricity & Magnetism",
          body: 'Electric charges act as sources and sinks of E-fields, while isolated magnetic monopoles do not exist—magnetic field lines always form closed loops.',
          formula: '∇ · E = ρ / ε₀     |     ∇ · B = 0',
          citation: 'PEC_PH101_Notes.pdf • p.14',
        },
        {
          heading: "2. Faraday's Law of Electromagnetic Induction",
          body: 'A time-varying magnetic flux induces a curling electric field that opposes the change producing it (Lenz’s law negative sign).',
          formula: '∇ × E = − ∂B / ∂t     |     ∮ E · dl = − dΦ_B / dt',
          citation: 'PEC_PH101_Notes.pdf • p.16',
        },
        {
          heading: "3. Ampere-Maxwell Law & Displacement Current",
          body: "For a charging parallel-plate capacitor, conduction current stops inside the dielectric gap. Maxwell added displacement current density J_d = ∂D/∂t so total current remains continuous.",
          formula: '∇ × H = J_c + ∂D / ∂t     where  I_d = ε₀ (dΦ_E / dt)',
          citation: 'My_Class_Notes_Unit2.pdf • p.6',
        },
        {
          heading: '4. EM Wave Velocity in Free Space',
          body: 'Taking the curl of Faraday’s and Ampere-Maxwell equations in source-free vacuum (ρ = 0, J = 0) yields the 3D wave equation with speed c.',
          formula: '∇²E = μ₀ε₀ (∂²E / ∂t²)     ⇒     c = 1 / √(μ₀ε₀) ≈ 3 × 10⁸ m/s',
          citation: 'PEC_PH101_Notes.pdf • p.21',
        },
      ],
      examTip:
        'PEC End-Sem tip: Always write BOTH differential and integral forms in Part (a), then explicitly state J_d = ε₀ ∂E/∂t before deriving the continuity equation for full 8/8 marks.',
    },
    pyqs: [
      {
        id: 'ph-pyq-1',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 4,
        frequencyBadge: 'Asked 3x • 4 Marks',
        shortTopic: 'Compton Scattering Wavelength Shift',
        question:
          'Derive the expression for the wavelength shift in Compton scattering in terms of the photon scattering angle θ (with diagram). Evaluate Δλ for θ = 0°, 90°, and 180°.',
        markingScheme: [
          'Draw photon–electron collision diagram and write energy & momentum conservation equations (1.5 marks).',
          'Eliminate recoil electron momentum and energy to obtain Δλ = (h / mₑc)(1 − cos θ) (1.5 marks).',
          'Compute Δλ(0°) = 0, Δλ(90°) = 0.0243 Å, and Δλ(180°) = 0.0485 Å (1 mark).',
        ],
      },
      {
        id: 'ph-pyq-2',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 3,
        frequencyBadge: 'Asked 3x • 3 Marks',
        shortTopic: 'Divergence Theorem (Cylindrical Wedge)',
        question:
          'Evaluate both sides of the divergence theorem for A = 2ρz a_ρ + 3z sin φ a_φ − 4ρ cos φ a_z over the cylindrical wedge 0 < ρ < 2, 0 < φ < 45°, 0 < z < 5.',
        markingScheme: [
          'Compute cylindrical divergence ∇·A = (1/ρ)∂(ρA_ρ)/∂ρ + (1/ρ)∂A_φ/∂φ + ∂A_z/∂z = 4z + (3z/ρ) cos φ (1 mark).',
          'Integrate ∭ (∇·A) ρ dρ dφ dz over the wedge limits (1 mark).',
          'Evaluate closed surface flux ∬ A·dS over all five bounding faces and confirm equality (1 mark).',
        ],
      },
      {
        id: 'ph-pyq-3',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 3,
        frequencyBadge: 'Asked 3x • 3 Marks',
        shortTopic: 'Displacement Current Density',
        question:
          'A circular-cross-section conductor of radius 1.5 mm carries a current i = 5.5 sin(4×10¹⁰ t) A. Calculate the amplitude of the displacement current density J_d if σ = 35 MS/m and εᵣ = 1.',
        markingScheme: [
          'Find area A = πr² = 7.07 × 10⁻⁶ m² and conduction current density J_c = i / A (1 mark).',
          'Use E = J_c / σ and J_d = ε₀εᵣ ∂E/∂t to obtain amplitude ratio |J_d|/|J_c| = ωε / σ (1 mark).',
          'Substitute ω = 4×10¹⁰ rad/s, ε₀ = 8.854×10⁻¹² F/m, σ = 35×10⁶ S/m to get final J_d amplitude (1 mark).',
        ],
      },
      {
        id: 'ph-pyq-4',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 3,
        frequencyBadge: 'PEC Paper • 3 Marks',
        shortTopic: 'Plane Wave Reflection at PEC Plate',
        question:
          'A uniform plane wave in air is given by E_inc = 40 cos(ωt − βz) a_x + 30 sin(ωt − βz) a_y V/m. (a) Find H_inc. (b) If it hits a perfectly conducting plate normal to the z-axis at z = 0, find E_ref and H_ref. (c) Find total E and H for z < 0.',
        markingScheme: [
          'Compute H_inc = (1/η₀)(a_z × E_inc) using η₀ = 120π ≈ 377 Ω (1 mark).',
          'Apply tangential E = 0 at z = 0 to get E_ref = −E_inc(z=0, −βz) and corresponding H_ref (1 mark).',
          'Superpose incident and reflected waves to write total standing-wave E and H fields for z < 0 (1 mark).',
        ],
      },
      {
        id: 'ph-pyq-5',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 2,
        frequencyBadge: 'Asked 2x • 2 Marks',
        shortTopic: '1D Infinite Potential Well Probability',
        question:
          'What is the probability of finding a particle in a 1D infinite potential well of length L in the region between x = L/4 and x = 3L/4 for quantum number n = 1?',
        markingScheme: [
          'Write normalized ground-state wavefunction ψ₁(x) = √(2/L) sin(πx/L) (0.5 marks).',
          'Evaluate P = (2/L) ∫[L/4 → 3L/4] sin²(πx/L) dx using sin²θ = (1 − cos 2θ)/2 (1 mark).',
          'Simplify to P = 1/2 + 1/π ≈ 0.818 (81.8%) (0.5 marks).',
        ],
      },
      {
        id: 'ph-pyq-6',
        year: '2024',
        examType: 'Mid-Sem',
        marks: 3,
        frequencyBadge: 'Asked 3x • 3 Marks',
        shortTopic: 'Dielectric Boundary Conditions',
        question:
          'Two perfect dielectrics have relative permittivities εᵣ₁ = 2 and εᵣ₂ = 8 separated by the plane x − y + 2z = 5 (origin in region 1). If E₁ = 100î + 200ĵ + 50k̂ V/m, find E₂.',
        markingScheme: [
          'Compute unit normal a_n = (î − ĵ + 2k̂) / √6 and decompose E₁ into E₁ₙ and E₁ₜ (1 mark).',
          'Apply E₂ₜ = E₁ₜ and D₂ₙ = D₁ₙ ⇒ E₂ₙ = (εᵣ₁/εᵣ₂) E₁ₙ = (1/4) E₁ₙ (1 mark).',
          'Recombine E₂ = E₂ₜ + E₂ₙ cleanly with units (V/m) (1 mark).',
        ],
      },
      {
        id: 'ph-pyq-7',
        year: '2025',
        examType: 'Mid-Sem',
        marks: 4,
        frequencyBadge: 'Asked 3x • 4 Marks',
        shortTopic: "Stokes' Theorem Verification",
        question:
          "Prove Stokes' theorem for the given vector field along the closed triangular path (1,0,0) → (0,1,2) → (0,1,0) → (1,0,0).",
        markingScheme: [
          'Evaluate line integral ∮ F·dl along all three straight segments of the triangle (2 marks).',
          'Compute ∇×F and the planar normal surface element dS = n dA (1 mark).',
          'Evaluate ∬ (∇×F)·dS and verify both sides match exactly (1 mark).',
        ],
      },
      {
        id: 'ph-pyq-8',
        year: '2025',
        examType: 'Mid-Sem',
        marks: 3,
        frequencyBadge: 'Asked 3x • 3 Marks',
        shortTopic: 'Magnetic Boundary Conditions',
        question:
          'Region 1 (x − y + 2z > 5) has μ₁ = 2μ₀ and Region 2 (x − y + 2z < 5) has μ₂ = 5μ₀. If H₁ = 40î + 20ĵ − 30k̂ A/m, find (a) H₂ₙ, (b) H₂ₜ, and (c) B₂.',
        markingScheme: [
          'Find unit normal a_n = (î − ĵ + 2k̂)/√6 and extract H₁ₙ = (H₁·a_n)a_n and H₁ₜ = H₁ − H₁ₙ (1 mark).',
          'Use B₁ₙ = B₂ₙ ⇒ H₂ₙ = (μ₁/μ₂)H₁ₙ = 0.4 H₁ₙ and H₂ₜ = H₁ₜ (current-free interface) (1 mark).',
          'Compute B₂ = μ₂(H₂ₙ + H₂ₜ) = 5μ₀ H₂ in Tesla (1 mark).',
        ],
      },
    ],
    quiz: [
      {
        question: 'Which Maxwell equation establishes that isolated magnetic monopoles do not exist?',
        options: ['∇ · E = ρ/ε₀', '∇ · B = 0', '∇ × E = −∂B/∂t', '∇ × H = J + ∂D/∂t'],
        correctIndex: 1,
        explanation: 'Zero divergence of B means magnetic flux entering any closed surface equals flux leaving it.',
      },
      {
        question: 'The displacement current density J_d in a dielectric medium is equal to:',
        options: ['ε₀ E', 'μ₀ ∂H/∂t', '∂D/∂t', 'σ E'],
        correctIndex: 2,
        explanation: 'Maxwell added ∂D/∂t (where D = εE) to conduction current J_c to satisfy charge continuity.',
      },
      {
        question: 'For a plane EM wave in vacuum, the ratio |E| / |B| equals:',
        options: ['1 / c', 'c²', 'c', '√(μ₀ε₀)'],
        correctIndex: 2,
        explanation: 'From Faraday’s law on a plane wave, E₀/B₀ = ω/k = c ≈ 3 × 10⁸ m/s.',
      },
      {
        question: 'The SI unit of the Poynting vector S = E × H is:',
        options: ['J/m³', 'W/m²', 'V/m', 'N/C'],
        correctIndex: 1,
        explanation: 'S represents electromagnetic power density (rate of energy transfer per unit area).',
      },
      {
        question: 'Skin depth δ of a good conductor is inversely proportional to:',
        options: ['√f', 'f', '1/f', '√μ₀ only'],
        correctIndex: 0,
        explanation: 'δ = 1 / √(π f μ σ), so higher frequency waves attenuate faster inside conductors.',
      },
    ],
    topicFlashcards: [
      {
        front: 'Differential form of Ampere-Maxwell Law',
        back: '∇ × H = J_c + ∂D/∂t  (resolves inconsistency for time-varying fields)',
        source: 'PEC_PH101_Notes.pdf • p.18',
      },
      {
        front: 'What is Displacement Current (I_d)?',
        back: 'I_d = ε₀ (dΦ_E / dt). Apparent current produced by a changing electric flux across a gap.',
        source: 'My_Class_Notes_Unit2.pdf • p.6',
      },
      {
        front: 'EM Wave Speed in Free Space',
        back: 'c = 1 / √(μ₀ε₀) ≈ 3 × 10⁸ m/s',
        source: 'PEC_PH101_Notes.pdf • p.21',
      },
      {
        front: 'Poynting Vector (S)',
        back: 'S = E × H  (W/m²) — direction and magnitude of EM power flow per unit area.',
        source: 'PEC_PH101_Notes.pdf • p.24',
      },
      {
        front: 'Intrinsic Impedance of Free Space (η₀)',
        back: 'η₀ = √(μ₀ / ε₀) ≈ 377 Ω = 120π Ω',
        source: 'PEC_PH101_Notes.pdf • p.22',
      },
    ],
    chapterFlashcards: [
      { front: "Gauss's Law (Electricity)", back: '∇ · D = ρ  |  ∮ E · dA = Q_enc / ε₀', source: 'p.14' },
      { front: "Gauss's Law (Magnetism)", back: '∇ · B = 0  (no magnetic monopoles)', source: 'p.14' },
      { front: "Faraday's Law", back: '∇ × E = −∂B/∂t  (changing B curls E)', source: 'p.16' },
      { front: 'Ampere-Maxwell Law', back: '∇ × H = J_c + ∂D/∂t', source: 'p.18' },
      { front: 'Continuity Equation', back: '∇ · J + ∂ρ/∂t = 0  (charge conservation)', source: 'p.17' },
      { front: 'Displacement Current Formula', back: 'I_d = ε₀ dΦ_E/dt = ε₀ A dE/dt', source: 'Notes p.6' },
      { front: 'Wave Speed in Free Space', back: 'c = 1 / √(μ₀ε₀) ≈ 3 × 10⁸ m/s', source: 'p.21' },
      { front: 'Wave Speed in Dielectric', back: 'v = 1 / √(με) = c / √(μ_r ε_r)', source: 'p.21' },
      { front: 'Poynting Vector', back: 'S = E × H  (W/m²)', source: 'p.24' },
      { front: 'EM Energy Density (u)', back: 'u = ½ ε₀E² + ½ (B²/μ₀)', source: 'p.25' },
      { front: 'Intrinsic Impedance (η₀)', back: 'η₀ = E₀/H₀ = √(μ₀/ε₀) ≈ 377 Ω', source: 'p.22' },
      { front: 'Skin Depth (δ)', back: 'δ = 1 / √(π f μ σ)', source: 'p.28' },
      { front: 'Boundary Condition: Tangential E', back: 'E₁t = E₂t  (always continuous)', source: 'p.20' },
      { front: 'Boundary Condition: Normal D', back: 'D₁n − D₂n = σ_f  (free surface charge)', source: 'p.20' },
      { front: 'Brewster’s Angle', back: 'tan θ_B = n₂ / n₁  (zero reflected p-polarized wave)', source: 'Optics p.4' },
      { front: 'Numerical Aperture (NA)', back: 'NA = sin θ_max = √(n₁² − n₂²)', source: 'Fiber p.2' },
      { front: 'V-Number (Normalized Frequency)', back: 'V = (2πa / λ) · NA  (single mode if V < 2.405)', source: 'Fiber p.5' },
      { front: 'Population Inversion', back: 'N₂ > N₁ — essential prerequisite for lasing action', source: 'Laser p.3' },
      { front: 'Einstein Coefficient Ratio', back: 'A₂₁ / B₂₁ = 8πhν³ / c³', source: 'Laser p.5' },
      { front: 'de Broglie Wavelength', back: 'λ = h / p = h / √(2mE)', source: 'Quantum p.2' },
    ],
    cheatSheet: {
      title: 'PH-101 Electromagnetism Cheat Sheet',
      formulas: [
        { label: "Gauss's Laws", expr: '∇·D = ρ   |   ∇·B = 0', note: 'Static & dynamic' },
        { label: 'Faraday & Ampere', expr: '∇×E = −∂B/∂t   |   ∇×H = J_c + ∂D/∂t', note: 'Core coupled pair' },
        { label: 'EM Wave Speed', expr: 'c = 1/√(μ₀ε₀) ≈ 3×10⁸ m/s', note: 'Free space' },
        { label: 'Poynting Vector', expr: 'S = E × H  (W/m²)', note: 'Energy flux' },
        { label: 'Skin Depth', expr: 'δ = 1 / √(πfμσ)', note: 'Good conductor' },
        { label: 'Optical Fiber NA', expr: 'NA = √(n₁² − n₂²)', note: 'Step-index' },
      ],
      definitions: [
        'Displacement Current: Time-varying electric flux term ensuring continuity inside capacitors.',
        'Transverse Wave Property: k·E = 0 and k·B = 0 — fields oscillate perpendicular to wave travel.',
      ],
      mistakes: [
        'Dropping the negative sign in Faraday’s law (∇×E = −∂B/∂t).',
        'Mixing up B and H (remember B = μ₀H in free space, not ε₀H).',
        'Forgetting SI units when computing Poynting vector or numerical aperture.',
      ],
    },
  },

  'ES-2305': {
    code: 'ES-2305',
    name: 'Basic Electrical & Electronics',
    unitLabel: 'Unit 1 • DC/AC Networks & Theorems',
    explanation: {
      title: "Thevenin's & Norton's Equivalent Circuits",
      summary:
        'Network theorems collapse complex multi-loop linear bilateral circuits into a single voltage or current source with equivalent resistance across the load terminals A–B.',
      sections: [
        {
          heading: "1. Thevenin's Theorem",
          body: 'Any linear two-terminal network can be replaced by an ideal voltage source V_th (open-circuit voltage across A–B) in series with R_th (resistance seen looking back with independent sources turned off).',
          formula: 'I_L = V_th / (R_th + R_L)     |     P_max = V_th² / (4 R_th)  at R_L = R_th',
          citation: 'PEC_ES2305_Notes.pdf • p.11',
        },
        {
          heading: "2. Norton's Theorem & Source Equivalence",
          body: "Replace the circuit by an ideal current source I_N (short-circuit current from A to B) in parallel with R_N = R_th.",
          formula: 'I_N = V_th / R_th     |     I_L = I_N · [R_N / (R_N + R_L)]',
          citation: 'Prof_Important_Questions.pdf • p.3',
        },
        {
          heading: '3. Handling Dependent Sources',
          body: 'Never deactivate dependent sources! Keep them active and compute R_th = V_oc / I_sc (or apply a 1V test source at A–B with independent sources killed).',
          formula: 'R_th = V_test / I_test   (independent sources = 0)',
          citation: 'PEC_ES2305_Notes.pdf • p.15',
        },
      ],
      examTip:
        'Kill voltage sources by SHORT-circuiting them and current sources by OPEN-circuiting them. Always redraw the circuit before computing R_th so you do not miss parallel branches.',
    },
    pyqs: [
      {
        id: 'es-pyq-1',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 4,
        frequencyBadge: 'Asked 3x • 4 Marks',
        shortTopic: 'Full Adder Circuit & Boolean Equations',
        question:
          'Construct a full adder combinational circuit with a detailed truth table. Also derive the output equations for both the Sum and Carry outputs.',
        markingScheme: [
          'Write complete 8-row truth table for inputs A, B, Cᵢₙ and outputs Sum, Cₒᵤₜ (1.5 marks).',
          'Derive simplified equations: Sum = A ⊕ B ⊕ Cᵢₙ and Cₒᵤₜ = AB + Cᵢₙ(A ⊕ B) (1.5 marks).',
          'Draw clean labeled logic gate implementation using XOR, AND, and OR gates (1 mark).',
        ],
      },
      {
        id: 'es-pyq-2',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 3,
        frequencyBadge: 'PEC Paper • 3 Marks',
        shortTopic: 'JK Flip-Flop Using NAND/NOR Gates',
        question:
          'Design a JK flip-flop utilizing either NAND or NOR gates. Construct a comprehensive truth table organizing the output states for all input combinations.',
        markingScheme: [
          'Draw clocked NAND/NOR gate diagram with feedback from Q and Q̅ to inputs (1.5 marks).',
          'Build complete truth table showing Hold (0,0), Reset (0,1), Set (1,0), and Toggle (1,1) (1 mark).',
          'Write characteristic equation Q(n+1) = JQ̅(n) + K̅Q(n) (0.5 marks).',
        ],
      },
      {
        id: 'es-pyq-3',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 4,
        frequencyBadge: 'PEC Paper • 4 Marks',
        shortTopic: '4:1 MUX & 1:4 DeMUX Implementation',
        question:
          'Implement and explain the working of a 4:1 Multiplexer (MUX) and a 1:4 Demultiplexer (DeMUX) using the required number of select lines.',
        markingScheme: [
          'Identify n = 2 select lines (S₁, S₀) since 2² = 4 channels (0.5 marks).',
          'Write 4:1 MUX output Y = S̅₁S̅₀I₀ + S̅₁S₀I₁ + S₁S̅₀I₂ + S₁S₀I₃ with gate diagram (2 marks).',
          'Write 1:4 DeMUX truth table and equations routing D to Y₀..Y₃ with diagram (1.5 marks).',
        ],
      },
      {
        id: 'es-pyq-4',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 5,
        frequencyBadge: 'PEC Paper • 5 Marks',
        shortTopic: '8086 Microprocessor Architecture',
        question:
          'Explain the architecture and functional diagram of the 8086 microprocessor.',
        markingScheme: [
          'Draw clean BIU (Bus Interface Unit) and EU (Execution Unit) block diagram (2 marks).',
          'Explain instruction queue (6-byte prefetch), segment registers (CS, DS, SS, ES), and IP (1.5 marks).',
          'Explain ALU, general-purpose registers (AX–DX), flags, and 20-bit physical address generation (1.5 marks).',
        ],
      },
      {
        id: 'es-pyq-5',
        year: '2025',
        examType: 'Mid-Sem',
        marks: 5,
        frequencyBadge: 'Asked 3x • 5 Marks',
        shortTopic: 'Op-Amp Integrator Derivation',
        question:
          'Explain and derive the output voltage equation for an op-amp integrator circuit. What is the effect of using a practical op-amp instead of an ideal op-amp?',
        markingScheme: [
          'Draw inverting integrator with input resistor R and feedback capacitor C (1 mark).',
          'Apply virtual ground (V₋ = 0) and KCL: Vᵢₙ/R = −C dVₒᵤₜ/dt ⇒ Vₒᵤₜ = −(1/RC)∫Vᵢₙ dt (2.5 marks).',
          'Explain DC drift/saturation in practical op-amp and mitigation via parallel feedback resistor R_f (1.5 marks).',
        ],
      },
      {
        id: 'es-pyq-6',
        year: '2025',
        examType: 'Mid-Sem',
        marks: 5,
        frequencyBadge: 'Asked 4x • 5 Marks',
        shortTopic: 'BJT vs MOSFET Comparison',
        question:
          'Compare and contrast Bipolar Junction Transistors (BJTs) and MOSFETs, highlighting their key differences in structure, operation, and applications.',
        markingScheme: [
          'Distinguish bipolar (electrons + holes, current-controlled) vs unipolar (voltage-controlled) (2 marks).',
          'Compare input impedance, power consumption, switching speed, and thermal runaway (2 marks).',
          'Note typical applications: analog amplification (BJT) vs digital VLSI/fast switching (MOSFET) (1 mark).',
        ],
      },
      {
        id: 'es-pyq-7',
        year: '2024',
        examType: 'Mid-Sem',
        marks: 3,
        frequencyBadge: 'Asked 3x • 3 Marks',
        shortTopic: 'Series Ge Diode Circuit Analysis',
        question:
          'For a series Ge diode configuration (E = 5 V, R = 1.5 kΩ): (a) Calculate V_D, V_R, and I_D when forward biased. (b) If the diode is reverse biased, calculate V_D, V_R, and I_D.',
        markingScheme: [
          'Forward bias: V_D = 0.3 V (Ge knee voltage), V_R = 5 − 0.3 = 4.7 V (1 mark).',
          'Calculate I_D = V_R / R = 4.7 V / 1.5 kΩ ≈ 3.13 mA (1 mark).',
          'Reverse bias: diode acts open ⇒ I_D = 0 A, V_R = 0 V, V_D = 5 V (1 mark).',
        ],
      },
      {
        id: 'es-pyq-8',
        year: '2025',
        examType: 'Mid-Sem',
        marks: 5,
        frequencyBadge: 'Asked 3x • 5 Marks',
        shortTopic: 'Clipper vs Clamper Circuits',
        question:
          'Highlight the differences between clipper and clamper circuits. Explain how to sketch the output waveform for a given diode–resistor–capacitor network.',
        markingScheme: [
          'Contrast wave-shaping function: clippers remove portions above/below threshold; clampers shift DC level (2 marks).',
          'State components required: clamper needs capacitor + diode + R (RC >> T/2); clipper needs diode + R (1.5 marks).',
          'Outline steady-state charging/discharging steps and labeled waveform sketch (1.5 marks).',
        ],
      },
    ],
    quiz: [
      {
        question: 'When finding R_th, an ideal independent current source is replaced by a(n):',
        options: ['Short circuit', 'Open circuit', '1 Ω resistor', 'Ground node'],
        correctIndex: 1,
        explanation: 'Setting a current source to 0 A means zero current flows — an open circuit.',
      },
      {
        question: 'Maximum power transfer occurs in a DC circuit when:',
        options: ['R_L = 0', 'R_L = R_th / 2', 'R_L = R_th', 'R_L = 2 R_th'],
        correctIndex: 2,
        explanation: 'At R_L = R_th, maximum power P_max = V_th²/(4R_th) is delivered at 50% efficiency.',
      },
      {
        question: 'Superposition Theorem does NOT directly apply to:',
        options: ['Branch voltage', 'Branch current', 'Dissipated power', 'Linear resistors'],
        correctIndex: 2,
        explanation: 'Power varies quadratically with V or I, violating homogeneity and additivity.',
      },
      {
        question: 'At series RLC resonance, the circuit power factor is:',
        options: ['0 lagging', '0.5 leading', '1 (unity)', '0 leading'],
        correctIndex: 2,
        explanation: 'X_L cancels X_C at resonance, leaving pure resistance R with zero phase angle.',
      },
      {
        question: 'The efficiency of a transformer is maximum when:',
        options: ['Copper loss = 2 × Core loss', 'Copper loss = Core loss', 'Power factor = 0', 'Load is zero'],
        correctIndex: 1,
        explanation: 'Variable I²R copper loss equals constant iron (core) loss at peak efficiency.',
      },
    ],
    topicFlashcards: [
      { front: "Thevenin's Load Current", back: 'I_L = V_th / (R_th + R_L)', source: 'ES-2305 p.11' },
      { front: "Norton's Equivalent Current", back: 'I_N = I_sc = V_th / R_th  (parallel with R_N = R_th)', source: 'Notes p.3' },
      { front: 'Max Power Transfer Formula', back: 'P_max = V_th² / (4 R_th) when R_L = R_th (50% efficiency)', source: 'ES-2305 p.14' },
      { front: 'Killing Independent Sources', back: 'Voltage Source → Short  |  Current Source → Open', source: 'ES-2305 p.12' },
      { front: 'Dependent Source Rule', back: 'Never deactivate! Use R_th = V_oc / I_sc or 1V test source.', source: 'ES-2305 p.15' },
    ],
    chapterFlashcards: [
      { front: 'KCL Statement', back: '∑ I_in = ∑ I_out at any node (conservation of charge)', source: 'p.2' },
      { front: 'KVL Statement', back: '∑ V = 0 around any closed loop (conservation of energy)', source: 'p.3' },
      { front: "Thevenin's Theorem", back: 'Linear network → V_th in series with R_th', source: 'p.11' },
      { front: "Norton's Theorem", back: 'Linear network → I_N in parallel with R_N', source: 'p.12' },
      { front: 'Source Transformation', back: 'V_s series R ↔ I_s = V_s/R parallel R', source: 'p.8' },
      { front: 'Max Power Condition (DC)', back: 'R_L = R_th  →  P_max = V_th² / (4 R_th)', source: 'p.14' },
      { front: 'Max Power Condition (AC)', back: 'Z_L = Z_th* (complex conjugate)', source: 'p.22' },
      { front: 'Series Resonance Frequency', back: 'f₀ = 1 / (2π√LC)', source: 'p.24' },
      { front: 'Quality Factor (Q)', back: 'Q = ω₀L / R = f₀ / BW', source: 'p.25' },
      { front: 'RMS Value of Sine Wave', back: 'V_rms = V_m / √2 ≈ 0.707 V_m', source: 'p.19' },
      { front: 'Form Factor (Sine Wave)', back: 'V_rms / V_avg = 1.11', source: 'p.20' },
      { front: '3-Phase Star Connection', back: 'V_L = √3 V_ph  |  I_L = I_ph', source: 'p.28' },
      { front: '3-Phase Delta Connection', back: 'V_L = V_ph  |  I_L = √3 I_ph', source: 'p.29' },
      { front: 'Active Power (3-Phase)', back: 'P = √3 V_L I_L cos φ', source: 'p.30' },
      { front: 'Transformer EMF Equation', back: 'E = 4.44 f N Φ_m', source: 'p.33' },
      { front: 'Max Transformer Efficiency', back: 'Copper loss (I²R) = Core (Iron) loss', source: 'p.36' },
      { front: 'Diode Knee Voltage (Si)', back: '≈ 0.7 V (Ge ≈ 0.3 V)', source: 'Elec p.2' },
      { front: 'Bridge Rectifier Ripple Factor', back: 'γ = 0.482  (efficiency 81.2%)', source: 'Elec p.5' },
      { front: 'BJT Current Gain Relation', back: 'β = α / (1 − α)  |  I_E = I_B + I_C', source: 'Elec p.9' },
      { front: 'Ideal Op-Amp Non-Inverting Gain', back: 'A_v = 1 + (R_f / R_in)', source: 'Elec p.14' },
    ],
    cheatSheet: {
      title: 'ES-2305 Networks & AC Cheat Sheet',
      formulas: [
        { label: "Thevenin's Law", expr: 'I_L = V_th / (R_th + R_L)', note: 'DC linear' },
        { label: 'Max Power', expr: 'P_max = V_th² / (4R_th)', note: '50% efficiency' },
        { label: 'RLC Resonance', expr: 'f₀ = 1 / (2π√LC)', note: 'Z = R, pf = 1' },
        { label: 'Quality Factor', expr: 'Q = f₀/BW = ω₀L/R', note: 'Selectivity' },
        { label: 'Transformer EMF', expr: 'E = 4.44 f N Φ_m', note: 'RMS induced' },
        { label: '3-Phase Power', expr: 'P = √3 V_L I_L cos φ', note: 'Balanced load' },
      ],
      definitions: [
        'Bilateral Network: Characteristics remain unchanged if current direction is reversed.',
        'Virtual Short (Op-Amp): Negative feedback forces V⁺ ≈ V⁻ with zero input current.',
      ],
      mistakes: [
        'Shorting current sources instead of opening them when computing R_th.',
        'Adding powers directly during Superposition Theorem.',
      ],
    },
  },

  'CS-101': {
    code: 'CS-101',
    name: 'Programming in C++',
    unitLabel: 'Unit 3 • Pointers, Memory & OOP',
    explanation: {
      title: 'Pointers, Dynamic Memory & Singly Linked Lists',
      summary:
        'Pointers store raw memory addresses and unlock heap allocation (`new`/`delete`), pass-by-reference efficiency, and dynamic data structures like linked lists.',
      sections: [
        {
          heading: '1. Pointer Basics & Arithmetic',
          body: 'Use `&` (address-of) to get a variable’s address and `*` (dereference) to read/write its value. Incrementing `int* ptr` moves forward by `sizeof(int)` (typically 4 bytes), not 1 byte.',
          formula: 'int x = 10;  int* p = &x;  *p = 25;  // x is now 25',
          citation: 'PEC_CS101_Notes.pdf • p.27',
        },
        {
          heading: '2. Heap Allocation (new / delete)',
          body: 'Stack variables auto-destroy at scope exit; heap memory lives until explicitly freed. Always pair `new[]` with `delete[]` and set dangling pointers to `nullptr`.',
          formula: 'int* arr = new int[n];  /* ... */  delete[] arr;  arr = nullptr;',
          citation: 'PEC_CS101_Notes.pdf • p.31',
        },
        {
          heading: '3. Linked List Node Insertion at Head',
          body: 'Inserting at head takes O(1) time without shifting elements. Point the new node to current `head` BEFORE updating `head` to avoid losing the rest of the list.',
          formula: 'Node* temp = new Node(val);  temp->next = head;  head = temp;',
          citation: 'PEC_CS101_Notes.pdf • p.35',
        },
      ],
      examTip:
        'Dry-run pointer tracing exams by drawing memory boxes with dummy addresses (0x100, 0x104). Professors award full partial credit for clear address diagrams!',
    },
    pyqs: [
      {
        id: 'cs-pyq-1',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 6,
        frequencyBadge: 'Asked 3x • 6 Marks',
        shortTopic: 'Binary Search Trace & Complexity',
        question:
          'Apply binary search step-by-step to find 90 in [19, 25, 35, 40, 65, 70, 85, 90, 100]. Compare the number of comparisons with linear search.',
        markingScheme: [
          'Show low, high, mid indices and array element checked at each iteration (3.5 marks).',
          'Confirm 90 is found at index 7 in far fewer steps than linear scan (8 comparisons) (1.5 marks).',
          'State worst-case complexities: Binary Search O(log n) vs Linear Search O(n) (1 mark).',
        ],
      },
      {
        id: 'cs-pyq-2',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 6,
        frequencyBadge: 'PEC Paper • 6 Marks',
        shortTopic: 'Insertion Sort Step-by-Step Trace',
        question:
          'Trace Insertion Sort step-by-step on [40, 10, 30, 50, 20] in ascending order.',
        markingScheme: [
          'Show key selection, shifts, and array state after each pass i = 1..4 (4 marks).',
          'Final sorted output [10, 20, 30, 40, 50] with correct intermediate states (1 mark).',
          'Note time complexity: O(n) best case, O(n²) worst/average case, O(1) extra space (1 mark).',
        ],
      },
      {
        id: 'cs-pyq-3',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 5,
        frequencyBadge: 'Asked 3x • 5 Marks',
        shortTopic: 'Iterative vs Recursive Power (aᵇ)',
        question:
          'Write iterative and recursive Python solutions to find power aᵇ. Compare the time and space complexity of both approaches.',
        markingScheme: [
          'Write clean iterative loop multiplying accumulator b times (2 marks).',
          'Write recursive function with base case b == 0 returning 1 and step a * power(a, b − 1) (2 marks).',
          'Compare complexities: Time O(b) for both; Space O(1) iterative vs O(b) call-stack recursive (1 mark).',
        ],
      },
      {
        id: 'cs-pyq-4',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 5,
        frequencyBadge: 'PEC Paper • 5 Marks',
        shortTopic: 'Python Class Line (OOP)',
        question:
          'Complete a Python class Line with __init__(self, coor1, coor2), distance(self), and slope(self) methods for coordinate tuples.',
        markingScheme: [
          'Define __init__ storing self.coor1 and self.coor2 tuples (1 mark).',
          'Implement distance(self) using √((x₂ − x₁)² + (y₂ − y₁)²) (2 marks).',
          'Implement slope(self) = (y₂ − y₁)/(x₂ − x₁) with zero-division guard for vertical lines (2 marks).',
        ],
      },
      {
        id: 'cs-pyq-5',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 3,
        frequencyBadge: 'PEC Paper • 3 Marks',
        shortTopic: 'Tkinter pack(), grid(), and place()',
        question:
          'Describe the roles of pack(), grid(), and place() geometry managers in Python Tkinter.',
        markingScheme: [
          'pack(): stacks widgets relative to container sides (top/bottom/left/right) (1 mark).',
          'grid(): arranges widgets in rows and columns (tabular layouts) (1 mark).',
          'place(): positions widgets at explicit (x, y) or relative coordinates; never mix pack & grid in one parent (1 mark).',
        ],
      },
      {
        id: 'cs-pyq-6',
        year: '2025',
        examType: 'Mid-Sem',
        marks: 7,
        frequencyBadge: 'Asked 3x • 7 Marks',
        shortTopic: 'Python Reference vs .copy() & Slicing',
        question:
          'Trace shallow reference assignment (g = f; g[0] = 90) vs .copy() (h = f.copy(); h[0] = 89) and list slicing on the combined list i = a + f.',
        markingScheme: [
          'Explain g = f aliases the same list object, so mutating g[0] mutates f[0] too (2.5 marks).',
          'Explain h = f.copy() creates a separate outer list, leaving f[0] unchanged when h[0] changes (2.5 marks).',
          'Show accurate output values for f, g, h, and sliced segments of i = a + f (2 marks).',
        ],
      },
      {
        id: 'cs-pyq-7',
        year: '2024',
        examType: 'Mid-Sem',
        marks: 3,
        frequencyBadge: 'Asked 3x • 3 Marks',
        shortTopic: 'Bitwise & Precedence Evaluation',
        question:
          'Evaluate the following bitwise expressions for x = 29 and y = 54 in 8-bit binary, showing each step: (i) (x << 2) & (y >> 1), (ii) ((x & y) << 2) ^ (x >> 1).',
        markingScheme: [
          'Convert correctly: x = 00011101 (29), y = 00110110 (54) (1 mark).',
          'Part (i): x << 2 = 01110100 (116), y >> 1 = 00011011 (27) ⇒ AND = 00010000 (16) (1 mark).',
          'Part (ii): (x & y) = 00010100 (20), << 2 = 01010000 (80), x >> 1 = 00001110 (14) ⇒ XOR = 01011110 (94) (1 mark).',
        ],
      },
    ],
    quiz: [
      {
        question: 'If `int* p = 0x100` on a 4-byte int system, what is `p + 2`?',
        options: ['0x102', '0x104', '0x108', '0x200'],
        correctIndex: 2,
        explanation: 'Pointer arithmetic scales by sizeof(T): 0x100 + 2 × 4 = 0x108.',
      },
      {
        question: 'Which operator properly frees memory allocated with `new int[10]`?',
        options: ['free(p)', 'delete p', 'delete[] p', 'p.clear()'],
        correctIndex: 2,
        explanation: 'Array allocations must always be paired with `delete[]` to avoid undefined behavior.',
      },
      {
        question: 'Time complexity to insert a node at the head of a singly linked list is:',
        options: ['O(1)', 'O(log n)', 'O(n)', 'O(n²)'],
        correctIndex: 0,
        explanation: 'Only two pointer assignments are required regardless of list length.',
      },
      {
        question: 'Runtime polymorphism in C++ is achieved using:',
        options: ['Function overloading', 'Operator overloading', 'Virtual functions', 'Templates'],
        correctIndex: 2,
        explanation: 'Virtual functions resolve calls at runtime using the object’s vtable.',
      },
      {
        question: 'A pointer holding the address of already-deallocated heap memory is called a:',
        options: ['Null pointer', 'Void pointer', 'Dangling pointer', 'Wild pointer'],
        correctIndex: 2,
        explanation: 'Always assign `nullptr` after `delete` to avoid dereferencing dangling pointers.',
      },
    ],
    topicFlashcards: [
      { front: 'Pointer Arithmetic Rule', back: 'p + k advances by k × sizeof(*p) bytes', source: 'CS-101 p.27' },
      { front: 'Head Insertion (Linked List)', back: 'temp->next = head; head = temp;  // O(1)', source: 'CS-101 p.35' },
      { front: 'Dangling vs Wild Pointer', back: 'Dangling: freed memory | Wild: uninitialized garbage address', source: 'CS-101 p.32' },
      { front: 'Shallow vs Deep Copy', back: 'Shallow copies pointer address; Deep allocates independent heap copy', source: 'CS-101 p.41' },
      { front: 'Virtual Function Purpose', back: 'Enables runtime polymorphism via vptr/vtable dispatch', source: 'CS-101 p.48' },
    ],
    chapterFlashcards: [
      { front: 'Address-of vs Dereference', back: '&x gives address | *p accesses value at address p', source: 'p.27' },
      { front: 'nullptr Advantage', back: 'Type-safe null pointer literal (preferred over NULL/0)', source: 'p.28' },
      { front: 'new / delete', back: 'Allocates/frees single object on heap and calls ctor/dtor', source: 'p.31' },
      { front: 'new[] / delete[]', back: 'Allocates/frees dynamic array on heap safely', source: 'p.31' },
      { front: 'Pass by Reference', back: 'void f(int& x) avoids copying and mutates caller variable', source: 'p.22' },
      { front: 'const int* vs int* const', back: 'Pointer to const int vs constant pointer to mutable int', source: 'p.29' },
      { front: 'Memory Leak', back: 'Heap block loses all references without being deleted', source: 'p.32' },
      { front: 'Linked List Traversal', back: 'while (curr != nullptr) { curr = curr->next; } // O(n)', source: 'p.34' },
      { front: 'Reverse Linked List (Iterative)', back: '3 pointers: prev, curr, next — O(n) time, O(1) space', source: 'p.37' },
      { front: 'Copy Constructor Signature', back: 'ClassName(const ClassName& other)', source: 'p.40' },
      { front: 'Rule of Three', back: 'If custom dtor needed, write copy ctor & copy assignment too', source: 'p.42' },
      { front: 'Encapsulation', back: 'Bundling data + methods inside class with access control', source: 'p.38' },
      { front: 'Pure Virtual Function', back: 'virtual void draw() = 0;  (makes class abstract)', source: 'p.49' },
      { front: 'Virtual Destructor', back: 'Ensures derived dtor runs when deleted via base pointer', source: 'p.50' },
      { front: 'Friend Function', back: 'Non-member granted access to private/protected members', source: 'p.44' },
      { front: 'Static Data Member', back: 'Single copy shared by all instances of the class', source: 'p.45' },
      { front: 'Function Template', back: 'template<typename T> T add(T a, T b)', source: 'p.53' },
      { front: 'std::vector push_back', back: 'Amortized O(1) insertion at end with dynamic resizing', source: 'STL p.3' },
      { front: 'Recursion Base Case', back: 'Terminating condition preventing stack overflow', source: 'p.19' },
      { front: 'Binary Search Complexity', back: 'O(log n) time on sorted random-access array', source: 'p.15' },
    ],
    cheatSheet: {
      title: 'CS-101 Pointers & OOP Cheat Sheet',
      formulas: [
        { label: 'Pointer Offset', expr: 'addr(p + k) = addr(p) + k × sizeof(T)', note: 'Scaled' },
        { label: 'Heap Array', expr: 'int* a = new int[n]; delete[] a;', note: 'No leak' },
        { label: 'LL Head Insert', expr: 'temp->next = head; head = temp;', note: 'O(1)' },
        { label: 'LL Reverse', expr: 'prev=nullptr; curr=head; ...', note: 'O(n) / O(1)' },
        { label: 'Abstract Class', expr: 'virtual void f() = 0;', note: 'Pure virtual' },
        { label: 'Vector Cost', expr: 'access O(1) | push_back O(1)*', note: 'Amortized' },
      ],
      definitions: [
        'vtable: Compiler-generated lookup table of virtual function addresses per class.',
        'Shallow Copy: Copies pointer bits only — leads to double-free on destruction.',
      ],
      mistakes: [
        'Assigning `head = temp` before `temp->next = head` (drops entire list).',
        'Calling `delete` instead of `delete[]` for dynamic arrays.',
      ],
    },
  },

  'MA-101': {
    code: 'MA-101',
    name: 'Calculus & Linear Algebra',
    unitLabel: 'Unit 2 • Eigenvalues & Vector Calculus',
    explanation: {
      title: 'Eigenvalues, Diagonalization & Cayley-Hamilton',
      summary:
        'Eigenvalues reveal how a matrix stretches space along invariant directions (eigenvectors). Cayley-Hamilton lets you compute high matrix powers and A⁻¹ without tedious row operations.',
      sections: [
        {
          heading: '1. Characteristic Equation & Properties',
          body: 'Solve det(A − λI) = 0 to find eigenvalues λᵢ. Always sanity-check with Trace and Determinant shortcuts immediately after solving!',
          formula: '∑ λᵢ = Trace(A)     |     ∏ λᵢ = det(A)',
          citation: 'PEC_MA101_Notes.pdf • p.19',
        },
        {
          heading: '2. Cayley-Hamilton Theorem',
          body: 'Every square matrix satisfies its own characteristic polynomial p(λ) = 0. Replace λ with A and constant c with cI to solve for A⁻¹ or Aⁿ.',
          formula: 'A³ − c₂A² + c₁A − c₀I = 0   ⇒   A⁻¹ = (A² − c₂A + c₁I) / c₀',
          citation: 'PEC_MA101_Notes.pdf • p.22',
        },
        {
          heading: '3. Diagonalization (A = P D P⁻¹)',
          body: 'An n×n matrix is diagonalizable if it has n linearly independent eigenvectors (placed as columns of P).',
          formula: 'P⁻¹ A P = D = diag(λ₁, λ₂, …, λₙ)   ⇒   Aᵏ = P Dᵏ P⁻¹',
          citation: 'PEC_MA101_Notes.pdf • p.25',
        },
      ],
      examTip:
        'Always verify ∑λ = tr(A) and ∏λ = det(A) in 10 seconds before writing eigenvectors—one sign mistake in the characteristic cubic ruins the entire 10-mark question.',
    },
    pyqs: [
      {
        id: 'ma-pyq-1',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 5,
        frequencyBadge: 'Asked 3x • 5 Marks',
        shortTopic: 'Power Series Radius & Convergence',
        question:
          'Consider the power series ∑(n=1→∞) (3x + 1)ⁿ / (2n + 2): (a) Find its radius and interval of convergence. (b) Identify values of x where it converges (i) absolutely and (ii) conditionally.',
        markingScheme: [
          'Apply Ratio Test: |3x + 1| < 1 ⇒ −2/3 < x < 0, center x₀ = −1/3, radius R = 1/3 (2 marks).',
          'Test endpoint x = 0: ∑ 1/(2n+2) diverges (harmonic); x = −2/3: ∑ (−1)ⁿ/(2n+2) converges (AST) (2 marks).',
          'State absolute convergence on (−2/3, 0) and conditional convergence at x = −2/3 (1 mark).',
        ],
      },
      {
        id: 'ma-pyq-2',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 5,
        frequencyBadge: 'Asked 3x • 5 Marks',
        shortTopic: 'Taylor Polynomials of sin(x) at π/2',
        question:
          'Find the Taylor polynomials of orders 3, 5, and 7 for f(x) = sin(x) centered at x = π/2.',
        markingScheme: [
          'Compute derivatives at x = π/2: f = 1, f′ = 0, f″ = −1, f‴ = 0, f⁽⁴⁾ = 1, f⁽⁶⁾ = −1 (2 marks).',
          'Substitute into ∑ f⁽ᵏ⁾(π/2)(x − π/2)ᵏ / k! (1.5 marks).',
          'Write P₃ = 1 − (x − π/2)²/2!, P₅ = P₃ + (x − π/2)⁴/4!, P₇ = P₅ − (x − π/2)⁶/6! (1.5 marks).',
        ],
      },
      {
        id: 'ma-pyq-3',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 6,
        frequencyBadge: 'PEC Paper • 6 Marks',
        shortTopic: 'Linearization & Error Upper Bound',
        question:
          'Find the linearization L(x, y) of f(x, y) = x² − 3xy + 5 at (2, 1). Find an upper bound for |E(x, y)| over the rectangle R: |x − 2| ≤ 0.1, |y − 1| ≤ 0.1.',
        markingScheme: [
          'Evaluate f(2,1) = 3, f_x(2,1) = 1, f_y(2,1) = −6 ⇒ L(x,y) = x − 6y + 7 (2.5 marks).',
          'Compute second partials: f_xx = 2, f_xy = −3, f_yy = 0 ⇒ max bound M = 3 (1.5 marks).',
          'Apply |E| ≤ (M/2)(|x−2| + |y−1|)² = (3/2)(0.2)² = 0.06 (2 marks).',
        ],
      },
      {
        id: 'ma-pyq-4',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 5,
        frequencyBadge: 'PEC Paper • 5 Marks',
        shortTopic: "Chain Rule & Laplace's Equation",
        question:
          "Show that if f(u, v) satisfies Laplace's equation f_uu + f_vv = 0 with u = (x² − y²)/2 and v = xy, then f also satisfies f_xx + f_yy = 0.",
        markingScheme: [
          'Compute f_x = x f_u + y f_v and f_y = −y f_u + x f_v via chain rule (2 marks).',
          'Differentiate again to find f_xx and f_yy including mixed terms (2 marks).',
          'Add f_xx + f_yy = (x² + y²)(f_uu + f_vv) = 0 and verify cancellation of mixed derivatives (1 mark).',
        ],
      },
      {
        id: 'ma-pyq-5',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 6,
        frequencyBadge: 'Asked 3x • 6 Marks',
        shortTopic: 'Absolute Extrema on Triangular Plate',
        question:
          'Find the absolute maxima and minima of f(x, y) = x² + y² on the closed triangular plate bounded by x = 0, y = 0, and y + 2x = 2 in the first quadrant.',
        markingScheme: [
          'Check interior critical point (0,0) and all three vertices (0,0), (1,0), (0,2) (2 marks).',
          'Minimize f along hypotenuse y = 2 − 2x ⇒ g(x) = 5x² − 8x + 4, critical point x = 4/5, y = 2/5 (2.5 marks).',
          'Compare all values: absolute minimum 0 at (0,0); absolute maximum 4 at (0,2) (1.5 marks).',
        ],
      },
      {
        id: 'ma-pyq-6',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 3,
        frequencyBadge: 'Asked 3x • 3 Marks',
        shortTopic: 'Polar Area: Cardioid & Circle',
        question:
          'Find the area of the region lying inside the cardioid r = 1 + cos θ and outside the circle r = 1.',
        markingScheme: [
          'Find intersections: 1 + cos θ = 1 ⇒ θ = −π/2 to π/2 (1 mark).',
          'Set up A = (1/2) ∫[−π/2 → π/2] ((1 + cos θ)² − 1²) dθ = ∫[0 → π/2] (2 cos θ + cos²θ) dθ (1 mark).',
          'Evaluate cleanly to obtain A = 2 + π/4 (1 mark).',
        ],
      },
      {
        id: 'ma-pyq-7',
        year: 'Dec 2024',
        examType: 'End-Sem',
        marks: 3,
        frequencyBadge: 'PEC Paper • 3 Marks',
        shortTopic: 'Triple Integral Volume (Paraboloids)',
        question:
          'Using triple integration, find the volume of the region D bounded by the paraboloids z = 8 − x² − y² and z = x² + y².',
        markingScheme: [
          'Equate surfaces: 2r² = 8 ⇒ intersection circle r = 2 (0 ≤ r ≤ 2, 0 ≤ θ ≤ 2π) (1 mark).',
          'Set up cylindrical integral V = ∫₀²π ∫₀² ∫[r² → 8−r²] r dz dr dθ (1 mark).',
          'Evaluate to V = 2π ∫₀² (8r − 2r³) dr = 16π (1 mark).',
        ],
      },
      {
        id: 'ma-pyq-8',
        year: '2024',
        examType: 'Mid-Sem',
        marks: 5,
        frequencyBadge: 'Asked 3x • 5 Marks',
        shortTopic: 'Partial Derivatives & Continuity at (0,0)',
        question:
          'Find partial derivatives f_x and f_y of a given piecewise function f(x, y) at (0, 0). What can be said about the continuity of the function at (0, 0)? Justify your answer.',
        markingScheme: [
          'Use limit definitions f_x(0,0) = lim[h→0] (f(h,0) − f(0,0))/h and similarly for f_y(0,0) (2 marks).',
          'Test path-dependence along y = mx to check existence of lim[(x,y)→(0,0)] f(x,y) (2 marks).',
          'Conclude continuity/discontinuity clearly (existence of f_x, f_y alone does not guarantee continuity) (1 mark).',
        ],
      },
    ],
    quiz: [
      {
        question: 'If eigenvalues of a 3×3 matrix are 2, 3, and −1, what is det(A)?',
        options: ['4', '−6', '6', '5'],
        correctIndex: 1,
        explanation: 'Determinant equals the product of eigenvalues: 2 × 3 × (−1) = −6.',
      },
      {
        question: 'Sum of the eigenvalues of matrix A always equals:',
        options: ['det(A)', 'Rank(A)', 'Trace(A)', 'Nullity(A)'],
        correctIndex: 2,
        explanation: '∑λᵢ = sum of main diagonal entries = Trace(A).',
      },
      {
        question: 'If λ is an eigenvalue of invertible matrix A, then an eigenvalue of A⁻¹ is:',
        options: ['−λ', 'λ²', '1 / λ', 'λ'],
        correctIndex: 2,
        explanation: 'From Ax = λx, multiplying by A⁻¹ gives x = λA⁻¹x ⇒ A⁻¹x = (1/λ)x.',
      },
      {
        question: 'Eigenvalues of a real symmetric matrix are always:',
        options: ['Purely imaginary', 'Real', 'Negative', 'Equal to 1'],
        correctIndex: 1,
        explanation: 'Spectral theorem guarantees real eigenvalues and orthogonal eigenvectors.',
      },
      {
        question: 'Stokes’ Theorem relates a closed line integral to a surface integral of:',
        options: ['∇ · F', '∇ f', '∇ × F', '∇² f'],
        correctIndex: 2,
        explanation: '∮_C F·dr = ∬_S (∇ × F)·n dS.',
      },
    ],
    topicFlashcards: [
      { front: 'Trace & Determinant Check', back: '∑λᵢ = Trace(A)   |   ∏λᵢ = det(A)', source: 'MA-101 p.19' },
      { front: 'Cayley-Hamilton Theorem', back: 'Every square matrix satisfies its own characteristic equation.', source: 'MA-101 p.22' },
      { front: 'Eigenvalue of Aᵏ', back: 'If Av = λv, then Aᵏv = λᵏv (same eigenvector v).', source: 'MA-101 p.20' },
      { front: 'Diagonalization Formula', back: 'D = P⁻¹AP  and  Aᵏ = PDᵏP⁻¹', source: 'MA-101 p.25' },
      { front: 'Real Symmetric Property', back: 'All eigenvalues are real; distinct eigenvectors are orthogonal.', source: 'MA-101 p.24' },
    ],
    chapterFlashcards: [
      { front: 'Characteristic Equation', back: 'det(A − λI) = 0', source: 'p.18' },
      { front: 'Trace Property', back: '∑ λᵢ = ∑ a_ii (sum of diagonal entries)', source: 'p.19' },
      { front: 'Determinant Property', back: 'det(A) = ∏ λᵢ', source: 'p.19' },
      { front: 'Cayley-Hamilton', back: 'Matrix A satisfies p(A) = 0', source: 'p.22' },
      { front: 'Eigenvalues of Aᵀ', back: 'Same as eigenvalues of A', source: 'p.20' },
      { front: 'Eigenvalues of A⁻¹', back: '1 / λᵢ  (provided det(A) ≠ 0)', source: 'p.20' },
      { front: 'Rank-Nullity Theorem', back: 'rank(A) + nullity(A) = n (number of columns)', source: 'p.11' },
      { front: 'Consistency (Rouché-Capelli)', back: 'Consistent iff rank(A) = rank([A|b])', source: 'p.13' },
      { front: 'Orthogonal Matrix', back: 'Pᵀ = P⁻¹  and  det(P) = ±1', source: 'p.24' },
      { front: 'Diagonalizable Condition', back: 'n linearly independent eigenvectors exist (AM = GM)', source: 'p.25' },
      { front: 'Gradient (∇f)', back: 'Points in direction of steepest ascent', source: 'Vec p.2' },
      { front: 'Divergence (∇·F)', back: 'Scalar measure of outward flux per unit volume', source: 'Vec p.4' },
      { front: 'Curl (∇×F)', back: 'Vector measure of local rotation; 0 ⇒ irrotational', source: 'Vec p.5' },
      { front: 'Solenoidal Field', back: '∇ · F = 0 everywhere', source: 'Vec p.4' },
      { front: 'Conservative Field', back: '∇ × F = 0 ⇒ F = ∇φ', source: 'Vec p.6' },
      { front: 'Gauss Divergence Theorem', back: '∬_S F·n dS = ∭_V (∇·F) dV', source: 'Vec p.9' },
      { front: 'Stokes’ Theorem', back: '∮_C F·dr = ∬_S (∇×F)·n dS', source: 'Vec p.11' },
      { front: "Green's Theorem (2D)", back: '∮ (P dx + Q dy) = ∬ (∂Q/∂x − ∂P/∂y) dA', source: 'Vec p.8' },
      { front: 'Euler’s Homogeneous Theorem', back: 'x f_x + y f_y = n f', source: 'Calc p.7' },
      { front: 'Local Min Condition (2D)', back: 'rt − s² > 0 and r = f_xx > 0', source: 'Calc p.11' },
    ],
    cheatSheet: {
      title: 'MA-101 Eigenvalues & Vector Calc Sheet',
      formulas: [
        { label: 'Char. Eq.', expr: 'det(A − λI) = 0', note: 'Find λ' },
        { label: 'Sanity Check', expr: '∑λ = tr(A)  |  ∏λ = det(A)', note: '10s check' },
        { label: 'Diagonalize', expr: 'Aᵏ = P Dᵏ P⁻¹', note: 'Modal matrix P' },
        { label: 'Rank-Nullity', expr: 'rank(A) + nullity(A) = n', note: 'Columns n' },
        { label: 'Divergence Thm', expr: '∬ F·n dS = ∭ (∇·F) dV', note: 'Closed S' },
        { label: 'Stokes’ Thm', expr: '∮ F·dr = ∬ (∇×F)·n dS', note: 'Open S' },
      ],
      definitions: [
        'Algebraic vs Geometric Multiplicity: Root multiplicity vs dimension of eigenspace.',
        'Solenoidal / Irrotational: ∇·F = 0 (zero divergence) / ∇×F = 0 (zero curl).',
      ],
      mistakes: [
        'Forgetting to multiply constant term by identity matrix I in Cayley-Hamilton.',
        'Mixing up surface normal orientation when applying Stokes’ theorem.',
      ],
    },
  },
};

export function getStudyPack(subjectCode) {
  return PEC_STUDY_DATA[subjectCode] || PEC_STUDY_DATA['PH-101'];
}

export function generateExplanationForQuery(subjectCode, topic, personalFileNames = []) {
  const pack = getStudyPack(subjectCode);
  const cleanTopic = (topic || '').trim();
  const lower = cleanTopic.toLowerCase();

  // If query closely matches the default hero topic, return curated explanation
  if (
    !cleanTopic ||
    lower === pack.explanation.title.toLowerCase() ||
    lower.includes('maxwell') && subjectCode === 'PH-101' ||
    lower.includes('thevenin') && subjectCode === 'ES-2305' ||
    lower.includes('pointer') && subjectCode === 'CS-101' ||
    lower.includes('eigen') && subjectCode === 'MA-101'
  ) {
    return pack.explanation;
  }

  // Check if query matches one of the PYQs directly
  const matchedPyq = pack.pyqs.find(
    (p) =>
      lower.includes(p.shortTopic.toLowerCase()) ||
      p.shortTopic.toLowerCase().includes(lower) ||
      p.question.toLowerCase().includes(lower.slice(0, Math.min(22, lower.length)))
  );

  const primaryCitation = `PEC_${pack.code.replace('-', '')}_Notes.pdf • p.18`;
  const userCitation =
    personalFileNames.length > 0
      ? `${personalFileNames[0]} • p.4`
      : primaryCitation;

  if (matchedPyq) {
    return {
      title: `Solved PYQ (${matchedPyq.examType} ${matchedPyq.year}): ${matchedPyq.shortTopic}`,
      summary: matchedPyq.question,
      sections: [
        {
          heading: '1. Exam Context & Marking Weight',
          body: `This question is tagged "${matchedPyq.frequencyBadge}" in the PEC Chandigarh archive. Structure your answer in numbered steps to capture every partial mark.`,
          formula: pack.cheatSheet.formulas[0]?.expr || '',
          citation: primaryCitation,
        },
        ...matchedPyq.markingScheme.map((step, i) => ({
          heading: `${i + 2}. Step ${i + 1} Solution`,
          body: step,
          citation: i === 1 ? userCitation : primaryCitation,
        })),
      ],
      examTip:
        'Present final units, box the concluding equation, and draw a labeled schematic/diagram wherever applicable to lock full marks.',
    };
  }

  // Smart structured fallback for any custom user question
  return {
    title: cleanTopic,
    summary: `Synthesized explanation for "${cleanTopic}" scoped to ${pack.code} (${pack.name}) using your active PEC official syllabus pack and uploaded class notes.`,
    sections: [
      {
        heading: '1. Core Concept & Intuition',
        body: `In ${pack.code}, "${cleanTopic}" builds directly on ${pack.unitLabel}. Focus on the underlying physical or logical principle first before memorizing derived cases.`,
        citation: primaryCitation,
      },
      {
        heading: '2. Key Relationship / Formula to Remember',
        body: `Anchor your written derivation with the canonical ${pack.code} relation below, explicitly defining each variable and boundary assumption.`,
        formula: pack.cheatSheet.formulas[0]?.expr || pack.explanation.sections[0]?.formula || '',
        citation: userCitation,
      },
      {
        heading: '3. How PEC Examiners Test This',
        body: `Typical Mid-Sem/End-Sem framing asks for a short definition (2 marks), a step-by-step derivation or code/circuit trace (4–5 marks), and a quick numerical or edge case (1–3 marks).`,
        citation: primaryCitation,
      },
    ],
    examTip: pack.explanation.examTip,
  };
}

/* ==================== 4-Year × 8-Branch PEC Chandigarh Catalog ==================== */
export const PEC_BRANCHES = [
  'CSE',
  'ECE',
  'EE',
  'Mechanical',
  'Civil',
  'Aerospace',
  'Metallurgy',
  'Production',
];

const SUBJECT_PALETTE = ['#C2410C', '#B45309', '#15803D', '#2563EB', '#7C3AED', '#0F766E', '#BE123C', '#4D7C0F'];

function makeCourse(code, name, credits = 4, idx = 0, preloaded = false) {
  return {
    code,
    name,
    credits,
    readiness: 35,
    quizScorePct: 0,
    pyqCoveragePct: 0,
    currentGrade: 'D',
    predictedGrade: 'A-',
    cgpaImpact: 0.25,
    pecPackActive: true,
    pdfCount: preloaded ? 4 : 0,
    pyqYears: preloaded ? 3 : 0,
    color: SUBJECT_PALETTE[idx % SUBJECT_PALETTE.length],
    isCustom: !preloaded,
    hasOfficialCorpus: preloaded,
  };
}

export const YEAR_SEMESTERS = {
  '1st Year': ['Sem 1', 'Sem 2'],
  '2nd Year': ['Sem 3', 'Sem 4'],
  '3rd Year': ['Sem 5', 'Sem 6'],
  '4th Year': ['Sem 7', 'Sem 8'],
};

export function getSemestersForYear(year = '1st Year') {
  return YEAR_SEMESTERS[year] || YEAR_SEMESTERS['1st Year'];
}

export function getDefaultSemesterForYear(year = '1st Year') {
  return getSemestersForYear(year)[0];
}

const CIRCUITAL_Y1_BY_SEM = {
  'Sem 1': [
    ['PH-101', 'Engineering Physics', 4, true],
    ['ES-2305', 'Intro to Electrical & Electronics Engineering (IEEE)', 4, true],
    ['CS-101', 'Computer Programming (Python)', 4, true],
    ['MA-101', 'Calculus', 4, true],
  ],
  'Sem 2': [
    ['CH-101', 'Engineering Chemistry', 4, true],
    ['MA-102', 'Linear Algebra & Differential Equations', 4, true],
    ['ES-2306', 'Solid Mechanics & Engineering Graphics', 4, true],
    ['HS-101', 'Communication Skills & Engineering Ethics', 4, true],
  ],
};

const CORE_Y1_BY_SEM = {
  'Sem 1': [
    ['CH-101', 'Engineering Chemistry', 4, true],
    ['MA-101', 'Calculus', 4, true],
    ['ES-2306', 'Solid Mechanics & Engineering Graphics', 4, true],
    ['ES-2302', 'Engineering Workshop & Manufacturing Practices', 4, true],
  ],
  'Sem 2': [
    ['PH-101', 'Engineering Physics', 4, true],
    ['ES-2305', 'Intro to Electrical & Electronics Engineering (IEEE)', 4, true],
    ['CS-101', 'Computer Programming (Python)', 4, true],
    ['MA-102', 'Linear Algebra & Differential Equations', 4, true],
  ],
};

const BRANCH_SEMESTER_CATALOG = {
  CSE: {
    'Sem 3': [
      ['CSN-3001', 'Data Structures', 4, true],
      ['CSN-3004', 'Object Oriented Programming', 4, true],
      ['AIN-3003', 'Data Science & Machine Learning', 4, true],
      ['AIN-3004', 'Mathematical Foundations of AI', 4, true],
    ],
    'Sem 4': [
      ['AIN-4001', 'Operating Systems', 4, true],
      ['AIN-4003', 'Software Engineering', 4, true],
      ['AIN-4004', 'Modern Database Systems', 4, true],
      ['AIN-4005', 'Artificial Intelligence', 4, true],
    ],
    'Sem 5': [
      ['CSN-5001', 'Theory of Computation', 4, true],
      ['AIN-5002', 'Deep Learning', 4, true],
      ['AIN-5004', 'Computer Networks', 4, true],
      ['AIN-5003', 'Human Machine Interaction', 4, true],
    ],
    'Sem 6': [
      ['AIE-1001', 'Web Technologies', 4, true],
      ['AIE-1004', 'Generative Artificial Intelligence', 4, true],
      ['AIE-1003', 'Principles of Programming Languages', 4, true],
      ['CSN-6002', 'Compiler Design', 4, false],
    ],
    'Sem 7': [
      ['AIE-1008', 'Computer Vision & Image Processing', 4, true],
      ['AIE-1009', 'Natural Language Processing', 4, true],
      ['AIE-1006', 'Software Project Management', 4, true],
      ['AIE-1007', 'Wireless & Mobile Networks', 4, true],
    ],
    'Sem 8': [
      ['AIE-1015', 'Large Language Models', 4, true],
      ['CSP-8001', 'Major Project & Dissertation', 4, false],
      ['CSN-8002', 'Distributed Systems & Cloud Computing', 4, false],
      ['CSN-8003', 'Cybersecurity & Cryptography', 4, false],
    ],
  },
  ECE: {
    'Sem 3': [
      ['ECN-3001', 'Analog Electronic Circuits', 4, true],
      ['ECN-3002', 'Signals & Systems', 4, true],
      ['ECN-3003', 'Digital Electronics & Logic Design', 4, true],
      ['ECN-3004', 'Electromagnetic Field Theory', 4, true],
    ],
    'Sem 4': [
      ['ECN-4001', 'Communication Systems', 4, true],
      ['ECN-4002', 'Microprocessors & Microcontrollers', 4, true],
      ['ECN-4003', 'Analog Integrated Circuits', 4, true],
      ['ECN-4004', 'Probability & Random Processes', 4, true],
    ],
    'Sem 5': [
      ['ECN-5001', 'Digital Signal Processing', 4, true],
      ['ECN-5002', 'VLSI Design', 4, true],
      ['ECN-5003', 'Control Systems Engineering', 4, true],
      ['ECN-5004', 'Antenna & Wave Propagation', 4, true],
    ],
    'Sem 6': [
      ['ECN-6001', 'Digital Communication', 4, true],
      ['ECN-6002', 'Microwave & RF Engineering', 4, true],
      ['ECN-6003', 'Computer Architecture & Organization', 4, true],
      ['ECN-6004', 'Information Theory & Coding', 4, true],
    ],
    'Sem 7': [
      ['ECN-7001', 'Wireless & Optical Communication', 4, true],
      ['ECN-7002', 'Embedded Systems & IoT', 4, true],
      ['ECN-7003', 'Radar & Satellite Engineering', 4, true],
      ['ECN-7004', 'Low-Power CMOS VLSI', 4, true],
    ],
    'Sem 8': [
      ['ECN-8001', '5G & Next-Gen Mobile Networks', 4, true],
      ['ECN-8002', 'ASIC & SoC Verification', 4, true],
      ['ECN-8003', 'Biomedical Signal Processing', 4, true],
      ['ECP-8004', 'Major Project & Industry Seminar', 4, true],
    ],
  },
  EE: {
    'Sem 3': [
      ['EEN-3001', 'Network Analysis & Synthesis', 4, true],
      ['EEN-3002', 'Electrical Machines-I', 4, true],
      ['EEN-3003', 'Analog & Digital Electronics', 4, true],
      ['EEN-3004', 'Electrical Measurements & Instrumentation', 4, true],
    ],
    'Sem 4': [
      ['EEN-4001', 'Signals & Systems for EE', 4, true],
      ['EEN-4002', 'Electromagnetic Fields & Waves', 4, true],
      ['EEN-4003', 'Power Generation & Economics', 4, true],
      ['EEN-4004', 'Microprocessors & Interfacing', 4, true],
    ],
    'Sem 5': [
      ['EEN-5001', 'Power Systems-I', 4, true],
      ['EEN-5002', 'Power Electronics', 4, true],
      ['EEN-5003', 'Control Systems', 4, true],
      ['EEN-5004', 'Electrical Machines-II', 4, true],
    ],
    'Sem 6': [
      ['EEN-6001', 'Power Systems-II', 4, true],
      ['EEN-6002', 'Switchgear & Protection', 4, true],
      ['EEN-6003', 'Digital Signal Processing', 4, true],
      ['EEN-6004', 'Advanced Control Engineering', 4, true],
    ],
    'Sem 7': [
      ['EEN-7001', 'Smart Grids & Renewable Energy', 4, true],
      ['EEN-7002', 'Electric Drives & EV Systems', 4, true],
      ['EEN-7003', 'High Voltage Engineering', 4, true],
      ['EEN-7004', 'Power System Protection', 4, true],
    ],
    'Sem 8': [
      ['EEN-8001', 'Grid Integration & Microgrids', 4, true],
      ['EEN-8002', 'Power Quality & FACTS Devices', 4, true],
      ['EEN-8003', 'Industrial Automation & PLC', 4, true],
      ['EEP-8004', 'Major Project & Dissertation', 4, true],
    ],
  },
  Mechanical: {
    'Sem 3': [
      ['MEN-3001', 'Engineering Thermodynamics', 4, true],
      ['MEN-3002', 'Fluid Mechanics', 4, true],
      ['MEN-3003', 'Strength of Materials-II', 4, true],
      ['MEN-3004', 'Kinematics of Machines', 4, true],
    ],
    'Sem 4': [
      ['MEN-4001', 'Applied Thermodynamics', 4, true],
      ['MEN-4002', 'Material Science & Metallurgy', 4, true],
      ['MEN-4003', 'Fluid Machinery & Turbomachines', 4, true],
      ['MEN-4004', 'Manufacturing Processes', 4, true],
    ],
    'Sem 5': [
      ['MEN-5001', 'Heat & Mass Transfer', 4, true],
      ['MEN-5002', 'Machine Design-I', 4, true],
      ['MEN-5003', 'Manufacturing Technology', 4, true],
      ['MEN-5004', 'Dynamics of Machines', 4, true],
    ],
    'Sem 6': [
      ['MEN-6001', 'Machine Design-II', 4, true],
      ['MEN-6002', 'Mechanical Vibrations', 4, true],
      ['MEN-6003', 'Metrology & Measurements', 4, true],
      ['MEN-6004', 'Operations Research', 4, true],
    ],
    'Sem 7': [
      ['MEN-7001', 'Refrigeration & Air Conditioning', 4, true],
      ['MEN-7002', 'Internal Combustion Engines', 4, true],
      ['MEN-7003', 'Finite Element Analysis', 4, true],
      ['MEN-7004', 'CAD/CAM & Robotics', 4, true],
    ],
    'Sem 8': [
      ['MEN-8001', 'Power Plant Engineering', 4, true],
      ['MEN-8002', 'Additive Manufacturing', 4, true],
      ['MEN-8003', 'Automobile Engineering', 4, true],
      ['MEP-8004', 'Major Project & Dissertation', 4, true],
    ],
  },
  Civil: {
    'Sem 3': [
      ['CEN-3001', 'Structural Analysis-I', 4, true],
      ['CEN-3002', 'Fluid Mechanics & Hydraulics', 4, true],
      ['CEN-3003', 'Surveying & Geomatics', 4, true],
      ['CEN-3004', 'Concrete Technology', 4, true],
    ],
    'Sem 4': [
      ['CEN-4001', 'Structural Analysis-II', 4, true],
      ['CEN-4002', 'Soil Mechanics', 4, true],
      ['CEN-4003', 'Building Materials & Construction', 4, true],
      ['CEN-4004', 'Engineering Geology', 4, true],
    ],
    'Sem 5': [
      ['CEN-5001', 'Design of RC Structures', 4, true],
      ['CEN-5002', 'Geotechnical Engineering', 4, true],
      ['CEN-5003', 'Transportation Engineering', 4, true],
      ['CEN-5004', 'Environmental Engineering', 4, true],
    ],
    'Sem 6': [
      ['CEN-6001', 'Foundation Engineering', 4, true],
      ['CEN-6002', 'Highway & Traffic Engineering', 4, true],
      ['CEN-6003', 'Wastewater Engineering', 4, true],
      ['CEN-6004', 'Irrigation Engineering', 4, true],
    ],
    'Sem 7': [
      ['CEN-7001', 'Design of Steel Structures', 4, true],
      ['CEN-7002', 'Water Resources & Hydrology', 4, true],
      ['CEN-7003', 'Bridge Engineering', 4, true],
      ['CEN-7004', 'Construction Planning & Management', 4, true],
    ],
    'Sem 8': [
      ['CEN-8001', 'Earthquake Engineering', 4, true],
      ['CEN-8002', 'Prestressed Concrete Design', 4, true],
      ['CEN-8003', 'Remote Sensing & GIS', 4, true],
      ['CEP-8004', 'Major Project & Dissertation', 4, true],
    ],
  },
  Aerospace: {
    'Sem 3': [
      ['AEN-3001', 'Aerodynamics-I', 4, true],
      ['AEN-3002', 'Aircraft Structures-I', 4, true],
      ['AEN-3003', 'Thermodynamics & Propulsion Basics', 4, true],
      ['AEN-3004', 'Flight Mechanics-I', 4, true],
    ],
    'Sem 4': [
      ['AEN-4001', 'Aerodynamics-II', 4, true],
      ['AEN-4002', 'Aircraft Materials & Manufacturing', 4, true],
      ['AEN-4003', 'Flight Performance', 4, true],
      ['AEN-4004', 'Instrumentation & Measurements', 4, true],
    ],
    'Sem 5': [
      ['AEN-5001', 'Compressible Flow & Gas Dynamics', 4, true],
      ['AEN-5002', 'Aircraft Propulsion', 4, true],
      ['AEN-5003', 'Aircraft Structures-II', 4, true],
      ['AEN-5004', 'Flight Stability & Control', 4, true],
    ],
    'Sem 6': [
      ['AEN-6001', 'Rocket Propulsion', 4, true],
      ['AEN-6002', 'Aeroelasticity & Vibrations', 4, true],
      ['AEN-6003', 'Heat Transfer for Aerospace', 4, true],
      ['AEN-6004', 'Aircraft Design Fundamentals', 4, true],
    ],
    'Sem 7': [
      ['AEN-7001', 'Spaceflight Mechanics & Orbits', 4, true],
      ['AEN-7002', 'Computational Fluid Dynamics (CFD)', 4, true],
      ['AEN-7003', 'Composite Materials for Aerospace', 4, true],
      ['AEN-7004', 'Avionics & Guidance Systems', 4, true],
    ],
    'Sem 8': [
      ['AEN-8001', 'Hypersonic Aerodynamics', 4, true],
      ['AEN-8002', 'Satellite Systems Engineering', 4, true],
      ['AEN-8003', 'UAV Design & Autonomy', 4, true],
      ['AEP-8004', 'Major Project & Dissertation', 4, true],
    ],
  },
  Metallurgy: {
    'Sem 3': [
      ['MTN-3001', 'Physical Metallurgy', 4, true],
      ['MTN-3002', 'Metallurgical Thermodynamics', 4, true],
      ['MTN-3003', 'Transport Phenomena in Materials', 4, true],
      ['MTN-3004', 'Mechanical Behaviour of Materials', 4, true],
    ],
    'Sem 4': [
      ['MTN-4001', 'Phase Equilibria & Diagrams', 4, true],
      ['MTN-4002', 'Mineral Processing & Beneficiation', 4, true],
      ['MTN-4003', 'Foundry & Casting Technology', 4, true],
      ['MTN-4004', 'Mechanical Testing of Metals', 4, true],
    ],
    'Sem 5': [
      ['MTN-5001', 'Extractive Metallurgy (Iron & Steel)', 4, true],
      ['MTN-5002', 'Phase Transformations & Heat Treatment', 4, true],
      ['MTN-5003', 'Materials Characterization (XRD/SEM/TEM)', 4, true],
      ['MTN-5004', 'Corrosion & Surface Engineering', 4, true],
    ],
    'Sem 6': [
      ['MTN-6001', 'Non-Ferrous Extractive Metallurgy', 4, true],
      ['MTN-6002', 'Metal Forming & Plasticity', 4, true],
      ['MTN-6003', 'Electronic & Magnetic Materials', 4, true],
      ['MTN-6004', 'Polymer & Composite Materials', 4, true],
    ],
    'Sem 7': [
      ['MTN-7001', 'Nanomaterials & Semiconductors', 4, true],
      ['MTN-7002', 'Welding & Joining Technology', 4, true],
      ['MTN-7003', 'Powder Metallurgy & Ceramics', 4, true],
      ['MTN-7004', 'Failure Analysis & Fracture Mechanics', 4, true],
    ],
    'Sem 8': [
      ['MTN-8001', 'Biomaterials & Energy Materials', 4, true],
      ['MTN-8002', 'Computational Materials Science', 4, true],
      ['MTN-8003', 'Non-Destructive Evaluation', 4, true],
      ['MTP-8004', 'Major Project & Dissertation', 4, true],
    ],
  },
  Production: {
    'Sem 3': [
      ['PEN-3001', 'Manufacturing Processes-I', 4, true],
      ['PEN-3002', 'Engineering Metrology & Quality', 4, true],
      ['PEN-3003', 'Mechanics of Solids & Materials', 4, true],
      ['PEN-3004', 'Operations Research-I', 4, true],
    ],
    'Sem 4': [
      ['PEN-4001', 'Manufacturing Processes-II', 4, true],
      ['PEN-4002', 'Work Study & Methods Engineering', 4, true],
      ['PEN-4003', 'Fluid Mechanics & Thermal Systems', 4, true],
      ['PEN-4004', 'Machine Element Design', 4, true],
    ],
    'Sem 5': [
      ['PEN-5001', 'Machining Science & Tool Design', 4, true],
      ['PEN-5002', 'Production Planning & Control', 4, true],
      ['PEN-5003', 'Statistical Quality Control', 4, true],
      ['PEN-5004', 'Supply Chain Management', 4, true],
    ],
    'Sem 6': [
      ['PEN-6001', 'Facilities Planning & Plant Layout', 4, true],
      ['PEN-6002', 'Operations Research-II', 4, true],
      ['PEN-6003', 'Jigs, Fixtures & Die Design', 4, true],
      ['PEN-6004', 'Industrial Engineering & Costing', 4, true],
    ],
    'Sem 7': [
      ['PEN-7001', 'Computer Integrated Manufacturing', 4, true],
      ['PEN-7002', 'Lean Manufacturing & Six Sigma', 4, true],
      ['PEN-7003', 'Industrial Ergonomics', 4, true],
      ['PEN-7004', 'Simulation & Smart Factory Systems', 4, true],
    ],
    'Sem 8': [
      ['PEN-8001', 'Industry 4.0 & Digital Twins', 4, true],
      ['PEN-8002', 'Reliability & Maintenance Engineering', 4, true],
      ['PEN-8003', 'Product Design & Value Engineering', 4, true],
      ['PEP-8004', 'Major Project & Dissertation', 4, true],
    ],
  },
};

export function getRecommendedSubjects(year = '1st Year', branch = 'CSE', semester) {
  const cleanYear = YEAR_SEMESTERS[year] ? year : '1st Year';
  const cleanBranch = PEC_BRANCHES.includes(branch) ? branch : 'CSE';
  const validSems = getSemestersForYear(cleanYear);
  const cleanSem = validSems.includes(semester) ? semester : validSems[0];

  if (cleanYear === '1st Year') {
    const circuital = cleanBranch === 'CSE' || cleanBranch === 'ECE' || cleanBranch === 'EE';
    const bySem = circuital ? CIRCUITAL_Y1_BY_SEM : CORE_Y1_BY_SEM;
    const list = bySem[cleanSem] || bySem['Sem 1'];
    return list.map(([code, name, credits, preloaded], idx) =>
      makeCourse(code, name, credits, idx, preloaded)
    );
  }

  const branchMap = BRANCH_SEMESTER_CATALOG[cleanBranch] || BRANCH_SEMESTER_CATALOG.CSE;
  const list = branchMap[cleanSem] || branchMap[validSems[0]];
  return list.map(([code, name, credits, preloaded], idx) =>
    makeCourse(code, name, credits, idx, preloaded)
  );
}
