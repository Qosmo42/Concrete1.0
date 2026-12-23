"""Rich PEC Chandigarh 1st-Year CSE official seed corpus for SQLite."""

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any

from database import get_connection, utc_now_iso
from pdf_parser import format_file_size

CORPUS_DIR = Path(__file__).resolve().parent / "pec_corpus"

PEC_CORPUS_FILES: list[tuple[str, str, str]] = [
    ("pec-corpus-es2305", "ES-2305", "ES-2305_IEEE_Master.txt"),
    ("pec-corpus-py2301", "PH-101", "PY-2301_Physics_Master.txt"),
    ("pec-corpus-es2301", "CS-101", "ES-2301_CSE_Master.txt"),
    ("pec-corpus-ma2301", "MA-101", "MA-2301_Maths_Master.txt"),
]

PEC_SYLLABUS_BUNDLE_FILES: list[str] = [
    "PEC_Year1_Sem2_Syllabus.txt",
    "PEC_Year2_CSE_Syllabus.txt",
    "PEC_Year3_CSE_Syllabus.txt",
    "PEC_Year4_CSE_Syllabus.txt",
    "PEC_ECE_Syllabus.txt",
    "PEC_EE_Syllabus.txt",
    "PEC_Mechanical_Syllabus.txt",
    "PEC_Civil_Syllabus.txt",
    "PEC_Aerospace_Syllabus.txt",
    "PEC_Metallurgy_Syllabus.txt",
    "PEC_Production_Syllabus.txt",
]


def _extract_subject_code_from_header(header_line: str) -> str | None:
    """Map an `=== CODE ... ===` syllabus section header to a clean hyphenated PEC subject code."""
    inner = header_line.strip().strip("=").strip()
    upper = inner.upper()
    if upper.startswith("PEC CHANDIGARH OFFICIAL SYLLABUS"):
        return None
    if upper.startswith("SEM 7 & SEM 8 OFFICIAL ELECTIVES"):
        return "AIE-1015"
    match = re.match(r"^([A-Z]{2,4})\s*[- ]\s*(\d{4})\b", upper)
    if match:
        return f"{match.group(1)}-{match.group(2)}"
    return None


def _split_corpus_sections(raw_text: str) -> list[dict[str, Any]]:
    """Split a master corpus text file by `=== ... ===` section headers into numbered pages."""
    normalized = raw_text.replace("\r\n", "\n").strip()
    if not normalized:
        return []

    parts = re.split(r"(?m)^(?==== .+? ===\s*$)", normalized)
    preamble = ""
    sections: list[str] = []

    for part in parts:
        cleaned = part.strip()
        if not cleaned:
            continue
        if cleaned.startswith("==="):
            sections.append(cleaned)
        elif not sections and not preamble:
            preamble = cleaned
        else:
            sections.append(cleaned)

    if not sections:
        return [{"page": 1, "text": normalized}]

    short_course_line = preamble.splitlines()[0].strip() if preamble else ""
    pages: list[dict[str, Any]] = []
    for idx, section in enumerate(sections):
        if idx == 0 and preamble:
            text = f"{preamble}\n\n{section}"
        elif short_course_line:
            text = f"{short_course_line}\n\n{section}"
        else:
            text = section
        pages.append({"page": idx + 1, "text": text})
    return pages


def _load_pec_corpus_documents() -> list[dict[str, Any]]:
    """Load real PEC Chandigarh Sem-1 master corpus files and multi-year syllabus bundles."""
    loaded: list[dict[str, Any]] = []
    for doc_id, subject_code, filename in PEC_CORPUS_FILES:
        file_path = CORPUS_DIR / filename
        if not file_path.is_file():
            continue
        raw_bytes = file_path.read_bytes()
        raw_text = raw_bytes.decode("utf-8", errors="replace")
        pages = _split_corpus_sections(raw_text)
        if not pages:
            continue
        loaded.append(
            {
                "id": doc_id,
                "subject_code": subject_code,
                "filename": filename,
                "file_size": format_file_size(len(raw_bytes)),
                "pages": pages,
            }
        )

    for bundle_name in PEC_SYLLABUS_BUNDLE_FILES:
        file_path = CORPUS_DIR / bundle_name
        if not file_path.is_file():
            continue
        raw_text = file_path.read_text(encoding="utf-8", errors="replace").replace("\r\n", "\n")
        parts = re.split(r"(?m)^(?==== .+? ===\s*$)", raw_text)
        banner_line = ""
        page_counter = 0

        for part in parts:
            cleaned = part.strip()
            if not cleaned or not cleaned.startswith("==="):
                continue
            header_line = cleaned.splitlines()[0].strip()
            if header_line.upper().startswith("=== PEC CHANDIGARH OFFICIAL SYLLABUS"):
                banner_line = header_line.strip("=").strip()
                continue
            subject_code = _extract_subject_code_from_header(header_line)
            if not subject_code:
                continue
            page_counter += 1
            text_body = f"{banner_line}\n\n{cleaned}" if banner_line else cleaned
            raw_bytes = text_body.encode("utf-8")
            slug = re.sub(r"[^a-z0-9]+", "", subject_code.lower())
            loaded.append(
                {
                    "id": f"pec-syllabus-{slug}",
                    "subject_code": subject_code,
                    "filename": bundle_name,
                    "file_size": format_file_size(len(raw_bytes)),
                    "pages": [{"page": page_counter, "text": text_body}],
                }
            )

    return loaded

PEC_OFFICIAL_DOCUMENTS: list[dict[str, Any]] = [
    {
        "id": "pec-ph101-official",
        "subject_code": "PH-101",
        "filename": "PEC_PH101_Official_Notes.pdf",
        "file_size": "3.2 MB",
        "pages": [
            {
                "page": 1,
                "text": (
                    "PH-101 Engineering Physics — Unit 2: Maxwell's Equations & Electrostatics.\n"
                    "Gauss's Law for Electricity states that the total electric flux through any closed surface "
                    "equals Q_enc / eps_0. Differential form: div(E) = rho / eps_0, or div(D) = rho_free where D = eps E.\n"
                    "Gauss's Law for Magnetism states div(B) = 0 (integral form: closed surface integral of B.dA = 0), "
                    "establishing that isolated magnetic monopoles do not exist and magnetic field lines always form closed loops."
                ),
            },
            {
                "page": 2,
                "text": (
                    "Faraday's Law of Electromagnetic Induction:\n"
                    "A time-varying magnetic flux induces an electromotive force opposing the flux change (Lenz's law). "
                    "Integral form: closed line integral of E.dl = -dPhi_B/dt. Differential form: curl(E) = -dB/dt.\n"
                    "Inconsistency of Ampere's Circuital Law: Taking divergence of curl(B) = mu_0 * J yields 0 = mu_0 * div(J), "
                    "which violates the charge continuity equation div(J) + d(rho)/dt = 0 for time-varying fields such as a charging capacitor."
                ),
            },
            {
                "page": 3,
                "text": (
                    "Displacement Current & Ampere-Maxwell Law:\n"
                    "Substituting rho = div(D) into the continuity equation gives div(J_c + dD/dt) = 0. "
                    "Maxwell defined displacement current density J_d = dD/dt = eps_0 * dE/dt (in free space). "
                    "Modified Ampere-Maxwell law: curl(H) = J_c + dD/dt, or curl(B) = mu_0 * (J_c + eps_0 * dE/dt).\n"
                    "Parallel-plate capacitor proof: Inside the gap, J_c = 0, Phi_E = E*A = q/eps_0, therefore "
                    "I_d = eps_0 * d(Phi_E)/dt = dq/dt = I_c. Total current (I_c + I_d) is strictly continuous everywhere."
                ),
            },
            {
                "page": 4,
                "text": (
                    "Electromagnetic Wave Equation in Free Space & Poynting Vector:\n"
                    "In source-free vacuum (rho = 0, J = 0), taking curl of curl(E) = -dB/dt and using "
                    "curl(curl(E)) = grad(div(E)) - laplacian(E) yields laplacian(E) = mu_0 * eps_0 * d^2E/dt^2.\n"
                    "Comparing with standard wave equation gives speed c = 1 / sqrt(mu_0 * eps_0) = 3.0 x 10^8 m/s. "
                    "Transverse nature: k.E = 0, k.B = 0, and E/B = c. Intrinsic impedance eta_0 = sqrt(mu_0/eps_0) = 377 ohm.\n"
                    "Poynting Vector: S = E x H (W/m^2) represents instantaneous electromagnetic power flow per unit area. "
                    "Skin depth in good conductors: delta = 1 / sqrt(pi * f * mu * sigma)."
                ),
            },
            {
                "page": 5,
                "text": (
                    "Lasers & Fiber Optics:\n"
                    "Three optical processes: stimulated absorption, spontaneous emission, and stimulated emission. "
                    "Einstein coefficient ratio: A21 / B21 = 8 * pi * h * nu^3 / c^3. Lasing requires population inversion (N2 > N1) "
                    "achieved via optical or electrical pumping in 3-level (Ruby) or 4-level (He-Ne) systems.\n"
                    "Step-Index Optical Fiber: Total internal reflection occurs when n1 (core) > n2 (cladding). "
                    "Acceptance angle sin(theta_max) = NA = sqrt(n1^2 - n2^2). "
                    "Normalized frequency (V-number): V = (2 * pi * a / lambda) * NA. Single-mode condition: V < 2.405. "
                    "Example: For n1 = 1.48 and n2 = 1.45, NA = sqrt(1.48^2 - 1.45^2) = 0.296."
                ),
            },
            {
                "page": 6,
                "text": (
                    "Quantum Mechanics Basics:\n"
                    "de Broglie matter wavelength: lambda = h / p = h / sqrt(2 * m * E). "
                    "Heisenberg Uncertainty Principle: delta_x * delta_p >= hbar / 2.\n"
                    "Time-independent Schrodinger equation (1D): -(hbar^2 / 2m) * d^2(psi)/dx^2 + V(x)*psi = E*psi. "
                    "Particle in a 1D infinite potential well of width L: normalized eigenfunction psi_n(x) = sqrt(2/L) * sin(n*pi*x/L) "
                    "with quantized energy E_n = n^2 * h^2 / (8 * m * L^2), for n = 1, 2, 3, ..."
                ),
            },
        ],
    },
    {
        "id": "pec-es2305-official",
        "subject_code": "ES-2305",
        "filename": "PEC_ES2305_Official_Notes.pdf",
        "file_size": "2.8 MB",
        "pages": [
            {
                "page": 1,
                "text": (
                    "ES-2305 Basic Electrical & Electronics — Unit 1: KVL, KCL & Nodal/Mesh Analysis.\n"
                    "Kirchhoff's Current Law (KCL): Algebraic sum of currents entering any node equals zero (conservation of charge). "
                    "Kirchhoff's Voltage Law (KVL): Algebraic sum of voltages around any closed loop equals zero (conservation of energy).\n"
                    "Nodal Analysis applies KCL at principal nodes to solve for node voltages (ideal for circuits with current sources). "
                    "Mesh Analysis applies KVL around independent loops to solve for loop currents (use supermesh if a current source is shared)."
                ),
            },
            {
                "page": 2,
                "text": (
                    "Thevenin's Theorem & Maximum Power Transfer:\n"
                    "Any linear bilateral two-terminal network across load terminals A-B can be replaced by an equivalent voltage source V_th "
                    "(open-circuit voltage V_oc across A-B with load removed) in series with equivalent resistance R_th.\n"
                    "Deactivating independent sources: replace voltage sources with SHORT circuits and current sources with OPEN circuits. "
                    "Load current: I_L = V_th / (R_th + R_L). "
                    "Maximum Power Transfer (DC): Occurs when R_L = R_th, yielding P_max = V_th^2 / (4 * R_th) at 50% efficiency."
                ),
            },
            {
                "page": 3,
                "text": (
                    "Norton's Theorem, Source Transformation & Dependent Sources:\n"
                    "Norton replaces the circuit across A-B by an ideal current source I_N (= short-circuit current I_sc from A to B) "
                    "in parallel with R_N = R_th. Conversion: I_N = V_th / R_th. Load current by current divider: I_L = I_N * R_N / (R_N + R_L).\n"
                    "CRITICAL RULE for Dependent Sources: Never turn off dependent sources when computing R_th! "
                    "Either compute R_th = V_oc / I_sc, or deactivate independent sources and attach a 1V test source across A-B so R_th = 1 / I_test."
                ),
            },
            {
                "page": 4,
                "text": (
                    "Superposition Theorem & AC Series RLC Resonance:\n"
                    "Superposition computes branch voltage or current as the algebraic sum of contributions from each independent source acting alone. "
                    "It cannot be applied directly to power because P = I^2 * R is non-linear.\n"
                    "Series RLC Resonance: Occurs when X_L = X_C, giving resonant frequency f_0 = 1 / (2 * pi * sqrt(L * C)). "
                    "At resonance: impedance Z = R (minimum), current is maximum, power factor = 1 (unity). "
                    "Quality factor Q = omega_0 * L / R = f_0 / BW. Example: f_0 = 1 kHz, Q = 25 => Bandwidth BW = 40 Hz."
                ),
            },
            {
                "page": 5,
                "text": (
                    "Diodes, Rectifiers & Transformers:\n"
                    "Silicon p-n junction diode knee voltage ~0.7 V (Germanium ~0.3 V). "
                    "Full-wave bridge rectifier: efficiency = 81.2%, ripple factor gamma = 0.482, PIV = V_m (vs 2*V_m in center-tapped). "
                    "Single-phase transformer EMF equation: E = 4.44 * f * N * Phi_m. "
                    "Maximum transformer efficiency occurs when variable copper loss (I^2 * R) equals constant iron/core loss."
                ),
            },
            {
                "page": 6,
                "text": (
                    "BJT & Ideal Operational Amplifiers (Op-Amps):\n"
                    "BJT currents satisfy I_E = I_B + I_C. Current gains relate as beta = alpha / (1 - alpha). "
                    "Ideal Op-Amp properties: infinite open-loop gain, infinite input impedance (I+ = I- = 0), zero output impedance. "
                    "Under negative feedback, virtual short forces V+ = V-. "
                    "Inverting amplifier gain: A_v = -R_f / R_in. Non-inverting amplifier gain: A_v = 1 + (R_f / R_in)."
                ),
            },
        ],
    },
    {
        "id": "pec-cs101-official",
        "subject_code": "CS-101",
        "filename": "PEC_CS101_Official_Notes.pdf",
        "file_size": "2.1 MB",
        "pages": [
            {
                "page": 1,
                "text": (
                    "CS-101 Programming in C++ — Unit 3: Pointers & Address Arithmetic.\n"
                    "A pointer stores the memory address of another variable. '&x' yields the address of x; '*p' dereferences p. "
                    "Pointer arithmetic scales by sizeof(T): if int* p = 0x100 (4-byte int), then p + 2 points to 0x108.\n"
                    "Prefer 'nullptr' over NULL/0 for type safety. Distinguish 'const int* p' (data constant) from 'int* const p' (pointer constant)."
                ),
            },
            {
                "page": 2,
                "text": (
                    "Dynamic Memory Allocation on the Heap:\n"
                    "Stack memory is automatically reclaimed when a function exits; heap memory persists until explicitly freed. "
                    "Single object: 'int* p = new int(42); delete p; p = nullptr;'. "
                    "Dynamic array: 'int* arr = new int[n]; delete[] arr; arr = nullptr;'.\n"
                    "Pitfalls: Memory leak (losing pointer before delete), dangling pointer (dereferencing freed memory — mitigate with nullptr), "
                    "wild pointer (uninitialized pointer holding garbage address)."
                ),
            },
            {
                "page": 3,
                "text": (
                    "Singly Linked Lists — Operations & Complexity:\n"
                    "Node definition: struct Node { int data; Node* next; Node(int v) : data(v), next(nullptr) {} };\n"
                    "Insert at Head — O(1) time: Node* t = new Node(val); t->next = head; head = t; "
                    "(Always assign t->next BEFORE reassigning head to avoid losing the rest of the list!).\n"
                    "Traversal — O(n) time: while (curr != nullptr) { curr = curr->next; }."
                ),
            },
            {
                "page": 4,
                "text": (
                    "In-Place Reversal of a Singly Linked List:\n"
                    "Use three pointers: Node* prev = nullptr; Node* curr = head; Node* next = nullptr;\n"
                    "Loop: while (curr != nullptr) { next = curr->next; curr->next = prev; prev = curr; curr = next; } return prev;\n"
                    "Complexity: Time O(n), Auxiliary Space O(1). Common exam question: draw before/after pointer arrows clearly."
                ),
            },
            {
                "page": 5,
                "text": (
                    "Constructors, Shallow vs Deep Copy & Rule of Three:\n"
                    "Default copy constructor performs memberwise shallow copy — two objects share the same heap pointer, causing double-free crashes. "
                    "Deep copy constructor 'MyClass(const MyClass& other)' allocates a brand-new heap buffer and copies elements.\n"
                    "Rule of Three: If a class needs a custom destructor to release heap memory, it also needs a custom copy constructor and copy assignment operator."
                ),
            },
            {
                "page": 6,
                "text": (
                    "OOP — Runtime Polymorphism, Virtual Functions & STL Basics:\n"
                    "Marking a base-class method 'virtual' enables dynamic dispatch at runtime via the class's vtable and object's vptr. "
                    "Pure virtual function 'virtual void draw() = 0;' makes a class abstract. Always give polymorphic base classes a virtual destructor.\n"
                    "Templates enable generic code: template <typename T> T add(T a, T b) { return a + b; }. "
                    "std::vector provides O(1) random access and amortized O(1) push_back."
                ),
            },
        ],
    },
    {
        "id": "pec-ma101-official",
        "subject_code": "MA-101",
        "filename": "PEC_MA101_Official_Notes.pdf",
        "file_size": "2.6 MB",
        "pages": [
            {
                "page": 1,
                "text": (
                    "MA-101 Calculus & Linear Algebra — Matrices, Rank & Linear Systems.\n"
                    "Row echelon form reveals rank(A) = number of nonzero rows. "
                    "Rank-Nullity Theorem: rank(A) + nullity(A) = n (number of columns).\n"
                    "Rouche-Capelli Consistency Theorem: Ax = b is consistent iff rank(A) = rank([A|b]). "
                    "Unique solution when rank(A) = rank([A|b]) = n; infinitely many solutions when rank < n."
                ),
            },
            {
                "page": 2,
                "text": (
                    "Eigenvalues & Eigenvectors:\n"
                    "Characteristic equation: det(A - lambda * I) = 0. Nonzero vector v satisfying Av = lambda * v is an eigenvector.\n"
                    "10-second PEC Exam Sanity Checks: Sum of eigenvalues = Trace(A). Product of eigenvalues = det(A).\n"
                    "Key properties: Eigenvalues of A^T match A; eigenvalues of A^-1 are 1/lambda_i; eigenvalues of A^k are lambda_i^k. "
                    "A real symmetric matrix always has real eigenvalues and mutually orthogonal eigenvectors."
                ),
            },
            {
                "page": 3,
                "text": (
                    "Cayley-Hamilton Theorem:\n"
                    "Every square matrix satisfies its own characteristic equation p(lambda) = 0. "
                    "For a 3x3 matrix with lambda^3 - c2*lambda^2 + c1*lambda - c0 = 0, replacing lambda by A yields "
                    "A^3 - c2*A^2 + c1*A - c0*I = 0 (never drop the identity matrix I on the constant term!).\n"
                    "Computing inverse: A^-1 = (A^2 - c2*A + c1*I) / c0 (requires c0 = det(A) != 0). "
                    "Higher powers such as A^4 are found by multiplying through by A and substituting A^3."
                ),
            },
            {
                "page": 4,
                "text": (
                    "Matrix Diagonalization:\n"
                    "An n x n matrix A is diagonalizable iff it has n linearly independent eigenvectors (equivalently, AM = GM for every eigenvalue). "
                    "Form modal matrix P using eigenvectors as columns, then P^-1 * A * P = D = diag(lambda_1, ..., lambda_n). "
                    "For symmetric matrices, orthonormal eigenvectors form orthogonal matrix P where P^T = P^-1, so P^T * A * P = D and A^k = P * D^k * P^T."
                ),
            },
            {
                "page": 5,
                "text": (
                    "Multivariable Calculus — Partial Derivatives, Euler's Theorem & Extrema:\n"
                    "Euler's theorem for homogeneous function f(x, y) of degree n: x * f_x + y * f_y = n * f.\n"
                    "Local extrema of f(x, y): find stationary points where f_x = 0 and f_y = 0. Let r = f_xx, s = f_xy, t = f_yy. "
                    "If rt - s^2 > 0 and r > 0: local minimum. If rt - s^2 > 0 and r < 0: local maximum. "
                    "If rt - s^2 < 0: saddle point. If rt - s^2 = 0: inconclusive."
                ),
            },
            {
                "page": 6,
                "text": (
                    "Vector Calculus — Gradient, Divergence, Curl & Integral Theorems:\n"
                    "Gradient grad(f) points in the direction of steepest ascent. "
                    "Field F is solenoidal if div(F) = 0; irrotational/conservative if curl(F) = 0.\n"
                    "Gauss Divergence Theorem (closed surface S bounding volume V): double_int_S (F.n dS) = triple_int_V (div(F) dV).\n"
                    "Stokes' Theorem (open surface S bounded by closed curve C): line_int_C (F.dr) = double_int_S (curl(F).n dS).\n"
                    "Green's Theorem (2D plane): line_int_C (P dx + Q dy) = double_int_R (dQ/dx - dP/dy) dA."
                ),
            },
        ],
    },
]

DEFAULT_STUDY_BLOCKS: list[dict[str, Any]] = [
    {
        "id": "blk-1",
        "subject_code": "CS-101",
        "title": "Pointers & Dynamic Memory",
        "time_range": "10:00–11:00 AM",
        "duration_mins": 60,
        "block_type": "Revision",
        "status": "completed",
        "completed": 1,
        "impact": "+0.08 CGPA",
    },
    {
        "id": "blk-2",
        "subject_code": "MA-101",
        "title": "Eigenvalues & Cayley-Hamilton PYQs",
        "time_range": "2:00–3:15 PM",
        "duration_mins": 75,
        "block_type": "PYQ Drill",
        "status": "completed",
        "completed": 1,
        "impact": "+0.06 CGPA",
    },
    {
        "id": "blk-3",
        "subject_code": "PH-101",
        "title": "PH-101 Maxwell's Equations",
        "time_range": "5:00–6:00 PM",
        "duration_mins": 60,
        "block_type": "Active Now",
        "status": "active",
        "completed": 0,
        "impact": "+0.10 CGPA",
    },
    {
        "id": "blk-4",
        "subject_code": "ES-2305",
        "title": "Thevenin's & Norton's Theorems",
        "time_range": "7:30–8:30 PM",
        "duration_mins": 60,
        "block_type": "Concept Deep-Dive",
        "status": "upcoming",
        "completed": 0,
        "impact": "+0.12 CGPA",
    },
    {
        "id": "blk-5",
        "subject_code": "PH-101",
        "title": "Laser & Fiber Optics Flashcard Sprint",
        "time_range": "9:30–10:15 PM",
        "duration_mins": 45,
        "block_type": "Flashcards",
        "status": "upcoming",
        "completed": 0,
        "impact": "+0.05 CGPA",
    },
]

DEFAULT_STUDY_ROOMS: list[dict[str, Any]] = [
    {
        "code": "PEC-4821",
        "name": "PH-101 End-Sem Squad",
        "subject_code": "PH-101",
        "shared_pdf_name": "PEC_PH101_Official_Notes.pdf",
        "shared_summary_json": json.dumps(
            {"topic": "Maxwell's Equations & EM Waves", "notes": "Focus on J_d = dD/dt and c = 1/sqrt(mu_0*eps_0)."}
        ),
    },
    {
        "code": "PEC-7319",
        "name": "ES-2305 Circuit Solving",
        "subject_code": "ES-2305",
        "shared_pdf_name": "PEC_ES2305_Official_Notes.pdf",
        "shared_summary_json": json.dumps(
            {"topic": "Thevenin & Norton Equivalents", "notes": "Never turn off dependent sources when computing R_th."}
        ),
    },
]


def seed_if_empty() -> None:
    """Seed PEC official documents, default profile, blocks, PYQs, and rooms once."""
    now = utc_now_iso()
    today_date = now[:10]

    with get_connection() as conn:
        # 1. Profile
        profile_count = conn.execute("SELECT COUNT(*) FROM profiles").fetchone()[0]
        if profile_count == 0:
            conn.execute(
                """
                INSERT INTO profiles (
                    id, name, roll_no, year, branch, target_cgpa, current_cgpa,
                    exam_type, exam_date, daily_hours, streak_days, updated_at
                ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "Parth Sharma",
                    "25103042",
                    "1st Year",
                    "CSE",
                    9.0,
                    7.8,
                    "End-Sem",
                    "2027-01-08",
                    4,
                    6,
                    now,
                ),
            )

        # 2a. Synthetic PEC Official Documents (kept intact as backup context; insert if missing)
        for doc in PEC_OFFICIAL_DOCUMENTS:
            conn.execute(
                """
                INSERT OR IGNORE INTO documents (
                    id, subject_code, filename, source_type, file_size,
                    page_count, pages_json, active, uploaded_at
                ) VALUES (?, ?, ?, 'pec_official', ?, ?, ?, 1, ?)
                """,
                (
                    doc["id"],
                    doc["subject_code"],
                    doc["filename"],
                    doc["file_size"],
                    len(doc["pages"]),
                    json.dumps(doc["pages"], ensure_ascii=False),
                    today_date,
                ),
            )

        # 2b. Real PEC Chandigarh Master Corpus files (upsert safely; never touches personal uploads)
        for doc in _load_pec_corpus_documents():
            pages_json = json.dumps(doc["pages"], ensure_ascii=False)
            existing = conn.execute(
                "SELECT pages_json FROM documents WHERE id = ?",
                (doc["id"],),
            ).fetchone()
            if existing is None:
                conn.execute(
                    """
                    INSERT INTO documents (
                        id, subject_code, filename, source_type, file_size,
                        page_count, pages_json, active, uploaded_at
                    ) VALUES (?, ?, ?, 'pec_official', ?, ?, ?, 1, ?)
                    """,
                    (
                        doc["id"],
                        doc["subject_code"],
                        doc["filename"],
                        doc["file_size"],
                        len(doc["pages"]),
                        pages_json,
                        today_date,
                    ),
                )
            elif existing["pages_json"] != pages_json:
                # Corpus content updated on disk — refresh row and drop stale embeddings for re-indexing
                conn.execute(
                    """
                    UPDATE documents
                    SET subject_code = ?, filename = ?, source_type = 'pec_official',
                        file_size = ?, page_count = ?, pages_json = ?, active = 1, uploaded_at = ?
                    WHERE id = ?
                    """,
                    (
                        doc["subject_code"],
                        doc["filename"],
                        doc["file_size"],
                        len(doc["pages"]),
                        pages_json,
                        today_date,
                        doc["id"],
                    ),
                )
                conn.execute("DELETE FROM page_embeddings WHERE doc_id = ?", (doc["id"],))

        # 3. Initial study blocks
        blocks_count = conn.execute("SELECT COUNT(*) FROM study_blocks").fetchone()[0]
        if blocks_count == 0:
            for blk in DEFAULT_STUDY_BLOCKS:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO study_blocks (
                        id, subject_code, title, time_range, duration_mins,
                        block_type, status, completed, impact
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        blk["id"],
                        blk["subject_code"],
                        blk["title"],
                        blk["time_range"],
                        blk["duration_mins"],
                        blk["block_type"],
                        blk["status"],
                        blk["completed"],
                        blk["impact"],
                    ),
                )

        # 4. Initial solved PYQs
        pyq_count = conn.execute("SELECT COUNT(*) FROM pyq_progress").fetchone()[0]
        if pyq_count == 0:
            for pyq_id, subj in (("ph-pyq-1", "PH-101"), ("cs-pyq-1", "CS-101")):
                conn.execute(
                    """
                    INSERT OR IGNORE INTO pyq_progress (pyq_id, subject_code, solved, solved_at)
                    VALUES (?, ?, 1, ?)
                    """,
                    (pyq_id, subj, now),
                )

        # 5. Initial study rooms
        rooms_count = conn.execute("SELECT COUNT(*) FROM study_rooms").fetchone()[0]
        if rooms_count == 0:
            for room in DEFAULT_STUDY_ROOMS:
                conn.execute(
                    """
                    INSERT OR IGNORE INTO study_rooms (
                        code, name, subject_code, shared_pdf_name, shared_summary_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (
                        room["code"],
                        room["name"],
                        room["subject_code"],
                        room["shared_pdf_name"],
                        room["shared_summary_json"],
                        now,
                    ),
                )

        conn.commit()


def seed_database() -> None:
    """Alias for seed_if_empty()."""
    seed_if_empty()
