# Pathwise: plan (draft for approval)

**Pathwise** · *Every path, before you take it.*
A career-path explorer for Indian students after Class 10/12: interest quiz, a career graph with Plan B paths,
an explainable ML recommender, and (phase 2) a Career Galaxy and grounded AI chat.

---

## 1. Careers (46), grouped by the usual stream

Each career will have: years of study, total cost range (₹), entrance exams, competition level,
starting salary and salary after ~5 years (ranges, sourced), "a day in the job", RIASEC tags, govt/private,
and graph links (requires / leads to / Plan B).

**PCM (Science with Maths)**
1. Software Engineer (B.Tech CSE / BCA)
2. Data Scientist / AI-ML Engineer
3. Cybersecurity Analyst
4. Mechanical Engineer
5. Civil Engineer
6. Electrical / Electronics Engineer
7. Architect (B.Arch)
8. Commercial Pilot
9. Defence Officer (NDA)
10. Merchant Navy Officer
11. Research Scientist (B.Sc/BS → M.Sc → PhD)
12. Game Developer

**PCB (Science with Biology)**
13. Doctor (MBBS)
14. Dentist (BDS)
15. Pharmacist (B.Pharm)
16. Physiotherapist (BPT)
17. Nurse (B.Sc Nursing)
18. Veterinary Doctor (BVSc)
19. Biotechnologist
20. Agricultural Scientist / Agri Officer (B.Sc Agri)
21. Nutritionist / Dietitian
22. Medical Lab Technologist

**Commerce**
23. Chartered Accountant (CA)
24. Company Secretary (CS)
25. Financial Analyst / Investment Banker
26. Actuary
27. Bank Officer (Bank PO)
28. Business Analyst / Manager (BBA → MBA)
29. Digital Marketer
30. Economist

**Arts / Humanities (open to most streams)**
31. Lawyer (BA LLB via CLAT)
32. Civil Services Officer (IAS/IPS via UPSC)
33. State Civil Services (PCS)
34. Journalist / News Media
35. Psychologist / Counsellor
36. School Teacher (B.Ed)
37. Professor / Lecturer (UGC-NET)
38. Social Worker / Development Sector (MSW)

**Design, Media & Creative (any stream)**
39. UX / Graphic Designer (B.Des)
40. Fashion Designer (NIFT)
41. Interior Designer
42. Animator / VFX Artist
43. Film & Content Creator (Mass Communication)
44. Hotel Management / Chef

**Any stream**
45. Police Officer (State police / SI)
46. Fitness Trainer / Sports Coach

### Example Plan B links (graph edges)
- JEE didn't work out → B.Sc/BS (IISER/state universities), BCA → Software Engineer, state engineering colleges, Architecture (NATA), NDA
- NEET didn't work out → BDS, B.Pharm, BPT, B.Sc Nursing, BVSc, Biotechnology, B.Sc Agri
- CA is too long → CS, B.Com + MBA, Financial Analyst, Bank PO
- UPSC didn't work out → State PCS, Bank PO, Teacher/Professor, Policy/Development roles

---

## 2. Quiz (about 2 minutes)

**A. Where are you now?**
1. Class: 10th (choosing a stream) / 11th–12th / 12th passed
2. Stream: PCM / PCB / PCMB / Commerce (with or without Maths) / Arts

**B. Interests: RIASEC (12 quick "Would you enjoy…?" cards; Yes / Maybe / No)**
- Realistic: fixing or building things with your hands · working outdoors or with machines
- Investigative: solving puzzles and figuring out how things work · doing experiments or research
- Artistic: drawing, designing or writing · creating videos, music or performing
- Social: teaching or explaining things to friends · caring for people or animals
- Enterprising: leading a team or convincing people · starting a business or selling
- Conventional: organising numbers and records · work with clear rules where accuracy matters

**C. Real-life constraints**
3. Total budget for studies: under ₹2 lakh / ₹2–5 lakh / ₹5–15 lakh / ₹15 lakh+ (education loan okay?)
4. Years you're willing to study after 12th: 3–4 / 5–6 / 7+
5. Government job: very important / doesn't matter / prefer private
6. Location: stay in Punjab / anywhere in India / open to abroad
7. Tough competitive exams (JEE, NEET, UPSC…): yes, bring it / some / prefer to avoid

**D. Phase 2: "Describe yourself" (free text, Hindi/Punjabi/English)**

---

## 3. Data sources (every number will cite one)
- Official bodies for exams, eligibility and course length: NTA (JEE/NEET/CUET), ICAI, ICSI, UPSC, NCHMCT, NIFT, CLAT consortium
- NIRF institute reports for fees and median placement salaries
- Government pay scales (7th Pay Commission) for government jobs
- Salary aggregators (AmbitionBox, Glassdoor, Naukri) for private-sector ranges, shown as ranges, never single numbers

---

## 4. Phases
| Phase | Scope |
|---|---|
| 1 | Dataset, RIASEC quiz, career graph + Dijkstra (cheapest/fastest path) + BFS (Plan B), hybrid recommender with explainable score breakdown, compare mode, shareable link, tests, live on Vercel |
| 2 | Career Galaxy (embeddings → PCA/UMAP → k-means), salary-growth curves (regression with uncertainty bands), multilingual "describe yourself" matching, grounded AI chat (RAG) via a Vercel serverless function (user's own API key) |
| 3 | Feedback learning (👍/👎 re-weighting, "students like you also explored"), anonymous usage insights page, real-user launch |

## 5. Tech (phase 1)
Same light stack as SchemeSaathi: HTML/CSS/vanilla JS (ES modules), data in JSON, graph + recommender in plain JS,
`node:test` tests, Vercel hosting. Phase 2 adds a Python script that precomputes embeddings/clusters offline
and one serverless function for the AI.
