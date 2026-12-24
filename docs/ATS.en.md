# What Is an ATS? Evidence, Research, and Real-World Platforms

[Leia em Português](ATS.md) · [Back to README](../README.en.md)

Before evaluating openings or refining your resume, it helps to understand the software that usually sits between your application and a human recruiter.

## 1. Plain-language definition

**ATS** stands for ***Applicant Tracking System***. It is the software HR departments and recruiting teams use to publish openings, receive applications, extract text from resumes, run knockout questions, filter profiles by criteria or keywords, and track candidates across hiring stages.

### Fact vs. common myth

- **Fact:** when a single posting draws hundreds or thousands of applicants, employers rely on an ATS to turn PDFs and forms into a searchable database, apply filters (such as location, seniority, languages, and tools), and sort applications by relevance.
- **Fact:** resumes without selectable text (scanned PDFs or images), complex multi-column layouts, nested tables, or terminology far removed from the posting's vocabulary can parse poorly, making strong profiles harder to surface in internal recruiter searches.
- **Common myth:** not every ATS works as an autonomous "rejection bot" silently discarding resumes below a secret score. In practice, many systems primarily **store, filter, and rank** applicants for human recruiters to search. The real bottleneck happens when rigid filters, poorly calibrated knockout questions, or opaque ranking algorithms bury qualified candidates at the bottom of the queue.

---

## 2. What verified studies, audits, and meta-analyses show

The first table lists only **peer-reviewed** work and says whether each figure was checked against the full published text. The second lists opinion surveys run by companies and work not yet peer-reviewed: context, not evidence. The website and the README use only the first.

| Source and type | Year | Verified findings | Reference |
| --- | --- | --- | --- |
| **Moritz, Pomrehn, Steinmetz & Wehner** (*Human Resource Management Review*, **meta-analysis**) | 2026 | Meta-analysis of **53 studies** (**73 samples**, **24,578 participants**, and **365 effect sizes**, published 2019 to 2025) comparing algorithmic and human decisions in HR, across selection, careers, and performance management. Algorithmic decisions are associated with lower perceived justice (including procedural justice), fairness, and trust, and with lower organizational attractiveness and job pursuit intention. Effects are small (correlations of 0.12 to 0.21), come mostly from experimental scenarios, and did not appear among HR managers. Checked against the full text. | [DOI: 10.1016/j.hrmr.2026.101135](https://doi.org/10.1016/j.hrmr.2026.101135) |
| **Wilson & Caliskan** (University of Washington, *AAAI/ACM AIES*, empirical audit) | 2024 | Across more than **3 million resume-to-job comparisons** using three open-weight text embedding models, across 9 occupations, White-associated names were favored in **85.1%** of cases, with pronounced intersectional disadvantages for Black males. An erratum the authors posted on arXiv in August 2026 states that the gender-only results were inverted, so they are not shown here; the race and intersectional results were replicated. Read in full. | [DOI: 10.1609/aies.v7i1.31748](https://doi.org/10.1609/aies.v7i1.31748) |
| **Wilson, Sim, Gueorguieva & Caliskan** (University of Washington, *AAAI/ACM AIES*, 2025, peer-reviewed experiment) | 2025 | **528 people** screened resumes with and without suggestions from a simulated AI. Without AI, or with AI that had no racial preference, they selected all groups at equal rates. With biased AI, they followed its preference up to **90%** of the time, and even those who found the suggestions poor or unimportant could be influenced. Read in full. | [DOI: 10.1609/aies.v8i3.36749](https://doi.org/10.1609/aies.v8i3.36749) |
| **Wilson, Sim, Gueorguieva, Chatterjee & Caliskan** (*ACM FAccT*, reanalysis of the 2025 experiment) | 2026 | Reanalyzes resume viewing time from the **same experiment with 528 participants**, not an independent sample. After filtering, it analyzes **6,417 resume observations** (pp. 5696–5697). The largest reported contrast was **55.6% longer viewing without AI recommendations than with neutral recommendations** (ratio 1.556; 95% CI: 1.425–1.70; p. 5701). The no-AI condition always came first; practice with the task may explain part of the difference, preventing attribution to AI alone (Appendix I, pp. 5724–5725). These are experimental scenarios in the United States, not real hiring decisions. Published version read in full. | [DOI: 10.1145/3805689.3812381](https://doi.org/10.1145/3805689.3812381) |
| **Hunkenschroer & Luetge** (*Journal of Business Ethics*, **systematic review**) | 2022 | Systematic review of **51 articles**, published across 40 journals in law, management, organizational psychology, and computing (the search also included practitioner-oriented pieces), on the ethics of AI in recruiting and selection. Maps opportunities, risks (bias, lack of transparency and explainability), and ways to reduce those risks. Checked against the full text. | [DOI: 10.1007/s10551-022-05049-6](https://doi.org/10.1007/s10551-022-05049-6) |
| **Köchling & Wehner** (*Business Research*, **systematic review**) | 2020 | Covers **36 articles from 2014 to 2020** on discrimination and fairness in algorithmic recruitment, selection, and employee development (p. 795; methods and selection, pp. 804–808). Most papers are non-empirical; this is not a meta-analysis and does not estimate an overall ATS rejection rate. Discusses how biased historical or unrepresentative data can reproduce discrimination and recommends transparency, data quality controls, and human auditing (pp. 836–840). Published version read in full. | [DOI: 10.1007/s40685-020-00134-w](https://doi.org/10.1007/s40685-020-00134-w) |
| **Raghavan, Barocas, Kleinberg & Levy** (*ACM FAT\*/FAccT*, vendor audit) | 2020 | Reviews what **18 vendors** of algorithmic pre-employment assessments disclosed in April 2019. Their websites generally did not make clear whether or how the models were validated. Also discusses how de-biasing techniques interact with U.S. anti-discrimination law. Read in full. | [arXiv:1906.09208](https://arxiv.org/abs/1906.09208) |

### Opinion surveys and work without peer review

Company surveys often have conflicts of interest and closed methods. Preprints and working papers have not been reviewed yet. Use these figures with care.

| Source and type | Year | Verified findings | Reference |
| --- | --- | --- | --- |
| **Xu, Li & Jiang** (1- and 2-page abstracts reviewed at *ACM EAAMO* and *AAAI/ACM AIES*, 2025; the full paper, with methods and tables, is a preprint) | 2025 | Language models preferred resumes they had written themselves. In simulations of **24 occupations**, applicants who used the same model as the evaluator were **23% to 60%** more likely to be shortlisted than equally qualified people with human-written resumes. | [EAAMO](https://doi.org/10.1145/3757887.3767676), [AIES](https://doi.org/10.1609/aies.v8i3.36755), [arXiv:2509.00462](https://arxiv.org/abs/2509.00462) |
| **Harvard Business School & Accenture** (same study as the row below, adoption data) | 2021 | **63%** of the employers surveyed in the United States, the United Kingdom, and Germany use a recruiting management system (**75%** in the United States and **69%** among companies with more than 1,000 workers). Among those, more than **90%** use it to filter or rank candidates. | [Harvard Business School (Item 60682)](https://www.hbs.edu/faculty/publications/60682) |
| **Harvard Business School & Accenture** (Fuller, Raman, Sage-Gavin & Hines, *Hidden Workers: Untapped Talent*) | 2021 | **88% of employers** agree that automated screening tools vet out qualified high-skills candidates, and **94%** agree on the same failure for middle-skills candidates, because resumes do not match the exact criteria or keywords in the job description. | [Harvard Business School (Item 60682)](https://www.hbs.edu/faculty/publications/60682) |
| **Galdin & Silbert** (labor platform data and simulated model, preprint) | 2025 | When application text stops signaling ability, the **top 20%** of workers are hired **19% less often** and the bottom 20% are hired **14% more often**. | [arXiv:2511.08785](https://arxiv.org/abs/2511.08785) |
| **Gao, Jiang & Yan** (audit of 14 language models, preprint) | 2026 | With **24,024 pairs** of profiles per model, identical except for the name, only the 2023 model favored White-associated names (**2.12 percentage points**). Models released from 2024 on showed no gap or favored Black-associated names (up to **3.01 points**). This contrasts with Wilson & Caliskan: bias depends on the model and the method. | [arXiv:2606.28978](https://arxiv.org/abs/2606.28978) |
| **Pagan, Ebling, Ionescu & Hannák** (cover letter audit, preprint) | 2026 | Across **414,000 evaluations**, with 11 writer and 9 evaluator models, self-preference was weak and went in both directions when the letter was read alone. The larger effect was a disadvantage for letters from small, locally hosted models. This partly contrasts with Xu, Li & Jiang. | [arXiv:2610.41866](https://arxiv.org/abs/2610.41866) |
| **Jabarian & Henkel** (voice agents, field experiment, working paper) | 2026 | Across about **70,000 applications** for customer service jobs in the Philippines, people interviewed by an AI agent were **12%** more likely to get an offer. Human recruiters reviewed the interviews and decided. | [arXiv:2607.28222](https://arxiv.org/abs/2607.28222) |
| **Aka, Palikot, Ansari & Yazdani** (AI interview, two experiments, preprint) | 2026 | For junior technical roles, candidates shortlisted with AI interview information passed the final human interview more often (**17.5 to 20 percentage points**, with wide margins of error). **75%** of invited candidates did not complete the AI interview. Two authors are affiliated with the platform micro1. | [arXiv:2507.08029](https://arxiv.org/abs/2507.08029) |
| **Greenhouse** (opinion survey by a company that sells AI interviews) | 2026 | Among **1,200 job seekers** in the United States, **63%** had been interviewed by an AI, **70%** were not clearly told beforehand, and **38%** had left a hiring process because of it. | [Greenhouse](https://www.greenhouse.com/newsroom/63-of-job-seekers-have-faced-an-ai-interview-most-havent-had-a-good-one-yet) |
| **Robert Half** (opinion survey by a recruiting company, Brazil) | 2026 | **74%** of hiring decision makers say applications made with AI increased the time needed to fill a job. | [Robert Half](https://www.roberthalf.com/br/pt/sobre-robert-half/imprensa/candidaturasgeradas) (in Portuguese) |
| **Michael Page**, *Talent Trends* (opinion survey by a recruiting company) | 2026 | **73%** of Brazilian candidates use AI to adapt their resumes and **55%** of managers use it in recruiting. Figures read in the press, not in the original report. | [InfoMoney](https://www.infomoney.com.br/carreira/todo-mundo-usa-ia-no-curriculo-e-o-rh-ja-nao-sabe-quem-e-quem/) (in Portuguese) |

---

## 3. Platforms operating as ATS today

You have probably applied through an ATS without noticing: click "Apply" on a job board and watch the URL move to one of these recruiting portals.

### Widely used in Brazil

| Platform | Typical usage profile | VagaXcore support |
| --- | --- | --- |
| **[Gupy](https://www.gupy.io)** | Dominant across mid-size and large enterprises in Brazil (also absorbed Kenoby). Uses structured forms, assessments, and relevance sorting for recruiters. | Direct public collection (portal API, no login). |
| **[Sólides](https://solides.com.br/)** | Widely adopted by Brazilian SMBs; combines job management with behavioral profiling. | Direct public collection via official candidate MCP (no login). |
| **[Quickin](https://www.quickin.io/)** | Used by recruiting agencies, lean hiring teams, and tech companies for screening and active sourcing. | Incremental public collection via sitemap and JSON-LD (no login). |

### Common across global and remote tech employers

| Platform | Where you typically encounter it |
| --- | --- |
| **[Workday](https://www.workday.com)** | Large multinationals and Fortune 500 enterprises. |
| **[Greenhouse](https://www.greenhouse.com)** | Growth-stage tech companies, startups, and global teams. |
| **[Lever](https://www.lever.co)** | Engineering, product, and international startup hiring teams. |
| **[Ashby](https://www.ashbyhq.com)** | Modern tech startups and remote-first companies. |
| **[SmartRecruiters](https://www.smartrecruiters.com)** | Mid-market and enterprise teams operating across regions. |
| **[iCIMS](https://www.icims.com)** | High-volume corporate hiring (retail, industrial, enterprise services). |
| **[Oracle Recruiting](https://www.oracle.com/human-capital-management/recruiting/)** (including legacy Taleo) | Large legacy corporations and global groups. |
| **SAP SuccessFactors** | Multinationals running on the SAP ecosystem. |

*(Note: platforms like LinkedIn, Indeed, Glassdoor, Catho, ProgramaThor, Trampos.co, and MeuHome act primarily as job boards or aggregators that frequently redirect applications into one of the ATS platforms above.)*

---

## 4. Where VagaXcore stands

**VagaXcore** is **not** an official simulator of proprietary ATS algorithms and **not** a punitive score for candidates.

Its local **Fit score (0 to 100)** flips the lens into **transparent job-for-candidate triage**, running strictly on your own machine to show openly:

1. Which technical requirements in a posting are backed by real evidence in your resume, and which ones are genuine gaps.
2. Whether the seniority, track, and work model (remote, hybrid, or on-site) match what you actually want.
3. Which skills appear most often across your target market, helping guide honest study without keyword stuffing or mass auto-apply spam.

---

## 5. Practical formatting checklist (Canva, Word, and Gupy)

If you maintain a visual resume (especially in **Design**, built with **Canva**, Figma, or Illustrator), keep a clean selectable-text copy specifically for ATS applications:

- **Use single-column selectable text:** export a text-based `.pdf` or plain `.docx`. Avoid image-only or flattened PDFs.
- **Avoid tables, text boxes, and skill bars:** automated parsers frequently scramble reading order across two-column layouts, floating icons, or star/bar meters (e.g., 4/5 stars in Figma).
- **Place contact details and links in the main body:** keep email, LinkedIn, and portfolio (Behance, Dribbble, website) or GitHub links in the document body rather than hidden headers or footers.
- **Mirror acronyms and full names (when truthful):** for example, `IAM (Identity and Access Management)` or `UX/UI (User Experience / User Interface)`.
- **Complete structured form fields on Gupy and similar portals:** attaching a PDF does not replace filling out experience, education, and skills inside the ATS form.
- **Run VagaXcore's local readability checklist:** when importing a `.pdf`, `.docx`, `.txt`, or `.md` file on **`/configurar`**, the app runs a deterministic local check (selectable text, sections, contact links, table/textbox warnings, and concrete evidence) without uploading your resume anywhere.
