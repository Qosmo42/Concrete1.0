"""Skill extraction and job-match scoring.

How it works (no external AI API is used):
1. A curated dictionary maps each canonical skill to its category and
   common aliases (e.g. "js" -> "JavaScript", "postgres" -> "PostgreSQL").
2. Resume text and job-description text are normalised and scanned for
   those skills using word-boundary regular expressions, so "Java" does
   not match inside "JavaScript" and "C" does not match every letter c.
3. The match score is: matched job skills / total job skills * 100.
4. Suggestions are generated from the missing skills, grouped by
   category, plus general resume advice based on the score band.
"""

import re

# canonical skill -> (category, [aliases including the canonical name])
SKILL_DICTIONARY = {
    # Programming languages
    "Python": ("Languages", ["python"]),
    "Java": ("Languages", ["java"]),
    "C": ("Languages", ["c language", "c programming"]),
    "C++": ("Languages", ["c++", "cpp"]),
    "C#": ("Languages", ["c#", "csharp"]),
    "JavaScript": ("Languages", ["javascript", "js", "ecmascript"]),
    "TypeScript": ("Languages", ["typescript", "ts"]),
    "PHP": ("Languages", ["php"]),
    "Ruby": ("Languages", ["ruby"]),
    "Go": ("Languages", ["golang"]),
    "Kotlin": ("Languages", ["kotlin"]),
    "Swift": ("Languages", ["swift"]),
    "R": ("Languages", ["r programming"]),
    # Web / front-end
    "HTML": ("Web", ["html", "html5"]),
    "CSS": ("Web", ["css", "css3"]),
    "React": ("Web", ["react", "react.js", "reactjs"]),
    "Angular": ("Web", ["angular", "angularjs"]),
    "Vue.js": ("Web", ["vue", "vue.js", "vuejs"]),
    "Bootstrap": ("Web", ["bootstrap"]),
    "Tailwind CSS": ("Web", ["tailwind", "tailwind css"]),
    "jQuery": ("Web", ["jquery"]),
    "Responsive Design": ("Web", ["responsive design", "responsive web design"]),
    "REST APIs": ("Web", ["rest api", "rest apis", "restful", "api integration", "apis"]),
    "AJAX": ("Web", ["ajax"]),
    "WordPress": ("Web", ["wordpress"]),
    # Frameworks / back-end
    "Django": ("Frameworks", ["django"]),
    "Flask": ("Frameworks", ["flask"]),
    "Node.js": ("Frameworks", ["node.js", "nodejs", "node"]),
    "Express.js": ("Frameworks", ["express", "express.js", "expressjs"]),
    "Spring Boot": ("Frameworks", ["spring boot", "spring"]),
    "Laravel": ("Frameworks", ["laravel"]),
    ".NET": ("Frameworks", [".net", "dotnet", "asp.net"]),
    "FastAPI": ("Frameworks", ["fastapi"]),
    # Databases
    "SQL": ("Databases", ["sql"]),
    "MySQL": ("Databases", ["mysql"]),
    "PostgreSQL": ("Databases", ["postgresql", "postgres"]),
    "MongoDB": ("Databases", ["mongodb", "mongo"]),
    "SQLite": ("Databases", ["sqlite"]),
    "Redis": ("Databases", ["redis"]),
    "Firebase": ("Databases", ["firebase"]),
    # Data / analytics
    "Microsoft Excel": ("Data", ["excel", "ms excel", "microsoft excel"]),
    "Power BI": ("Data", ["power bi", "powerbi"]),
    "Tableau": ("Data", ["tableau"]),
    "Pandas": ("Data", ["pandas"]),
    "NumPy": ("Data", ["numpy"]),
    "Data Analysis": ("Data", ["data analysis", "data analytics"]),
    "Machine Learning": ("Data", ["machine learning", "ml models"]),
    "Statistics": ("Data", ["statistics", "statistical analysis"]),
    # Tools / platforms
    "Git": ("Tools", ["git"]),
    "GitHub": ("Tools", ["github"]),
    "VS Code": ("Tools", ["vs code", "visual studio code"]),
    "Docker": ("Tools", ["docker"]),
    "Linux": ("Tools", ["linux"]),
    "AWS": ("Tools", ["aws", "amazon web services"]),
    "Azure": ("Tools", ["azure", "microsoft azure"]),
    "Postman": ("Tools", ["postman"]),
    "Figma": ("Tools", ["figma"]),
    "Agile": ("Tools", ["agile", "scrum"]),
    "Unit Testing": ("Tools", ["unit testing", "unit tests", "pytest", "jest"]),
    "CI/CD": ("Tools", ["ci/cd", "continuous integration", "continuous deployment"]),
}


def _pattern_for(alias):
    """Word-boundary regex for an alias, safe for symbols like C++ or .NET."""
    escaped = re.escape(alias)
    # \b does not work next to symbols such as + # . so use lookarounds
    # that only reject letters/digits glued to the alias.
    return re.compile(r"(?<![a-z0-9])" + escaped + r"(?![a-z0-9])")


_COMPILED = {
    skill: (category, [_pattern_for(alias) for alias in aliases])
    for skill, (category, aliases) in SKILL_DICTIONARY.items()
}


def extract_skills(text):
    """Return the set of canonical skills mentioned in `text`."""
    if not text:
        return set()
    # Collapse line breaks/tabs so multi-word skills split across lines
    # in a PDF ("responsive\ndesign") still match.
    normalised = re.sub(r"\s+", " ", text.lower())
    found = set()
    for skill, (_category, patterns) in _COMPILED.items():
        if any(pattern.search(normalised) for pattern in patterns):
            found.add(skill)
    return found


def skill_category(skill):
    return SKILL_DICTIONARY.get(skill, ("Other", []))[0]


def analyse(resume_text, job_description):
    """Compare a resume against a job description.

    Returns a dict with score (0-100), matched, missing and extra skill
    lists (sorted), and a list of concrete improvement suggestions.
    """
    resume_skills = extract_skills(resume_text)
    job_skills = extract_skills(job_description)

    matched = sorted(resume_skills & job_skills)
    missing = sorted(job_skills - resume_skills)
    extra = sorted(resume_skills - job_skills)

    if job_skills:
        score = round(len(matched) / len(job_skills) * 100)
    else:
        score = 0

    suggestions = _build_suggestions(score, missing, resume_text, job_skills)
    return {
        "score": score,
        "matched": matched,
        "missing": missing,
        "extra": extra,
        "resume_skills": sorted(resume_skills),
        "job_skills": sorted(job_skills),
        "suggestions": suggestions,
    }


def _build_suggestions(score, missing, resume_text, job_skills):
    suggestions = []

    if not job_skills:
        suggestions.append(
            "No recognisable skills were found in the job description. "
            "Paste the full job description, including its skills/requirements section."
        )
        return suggestions

    # One suggestion per missing-skill category, naming the skills.
    by_category = {}
    for skill in missing:
        by_category.setdefault(skill_category(skill), []).append(skill)
    for category in sorted(by_category):
        skills = ", ".join(by_category[category])
        suggestions.append(
            f"Add {category} skills the job asks for: {skills}. "
            "Only add a skill if you genuinely know it — build a small "
            "project or complete a tutorial first, then mention it in "
            "your skills section and project bullets."
        )

    if score >= 80:
        suggestions.append(
            "Strong match. Tailor your summary to this role and make sure "
            "the matched skills also appear inside your project/experience "
            "bullets, not only in the skills list — recruiters and ATS "
            "tools look for skills used in context."
        )
    elif score >= 50:
        suggestions.append(
            "Decent match. Close the gap by learning the missing skills "
            "above, and reorder your skills section so the matched skills "
            "for this job appear first."
        )
    else:
        suggestions.append(
            "Low match for this role right now. Either upskill in the "
            "missing areas before applying, or target roles closer to "
            "your current skill set so your score is higher."
        )

    words = len((resume_text or "").split())
    if words < 150:
        suggestions.append(
            "Your resume text looks short. Add project bullets that "
            "describe what you built, which technologies you used, and "
            "the result — aim for 3 bullets per project."
        )
    if "github" not in (resume_text or "").lower():
        suggestions.append(
            "Add your GitHub profile link to the resume header so "
            "recruiters can verify your projects."
        )
    if "linkedin" not in (resume_text or "").lower():
        suggestions.append(
            "Add your LinkedIn profile link to the resume header."
        )
    return suggestions
