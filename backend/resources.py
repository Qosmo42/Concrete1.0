"""Which interactive resources exist for each programme chapter.

Interactive resources (3D models, animations, diagrams, virtual labs) live in the frontend;
this registry tells the backend which ones belong to which chapter, so the chapter page and
the resource map can show what exists and, honestly, what is still missing.
Keys are chapter slugs from backend/seed. Values are frontend ids (see frontend/src/three/lab/models.js and frontend/src/visuals/registry.js).
"""

RESOURCE_TYPES = ("models", "animations", "diagrams", "labs")

CHAPTER_RESOURCES = {
    "c1-liberation-energie": {"models": ["cell", "mito"], "diagrams": ["mitochondrie"], "labs": ["respiration"]},
    "c2-muscle": {"models": ["sarcomere"], "diagrams": ["sarcomere"]},
    "c3-notion-information-genetique": {"models": ["dna"], "animations": ["replication"], "diagrams": ["adn"]},
    "c4-expression-information-genetique": {"models": ["synthesis"], "animations": ["traduction"]},
    "c5-genie-genetique": {},
    "c6-meiose-fecondation": {"models": ["meiosis"], "animations": ["meiose"]},
    "c7-lois-statistiques": {"labs": ["croisements"]},
    "c8-genetique-humaine": {},
    "c9-hardy-weinberg": {"labs": ["populations"]},
    "c10-facteurs-variation": {"labs": ["populations"]},
    "c11-espece": {},
    "c12-soi-non-soi": {},
    "c13-moyens-defense": {"models": ["immunity"], "animations": ["phagocytose"], "diagrams": ["anticorps"]},
    "c14-dysfonctionnements-aide": {},
    "c15-chaines-recentes": {"models": ["subduction"], "animations": ["subduction"], "diagrams": ["subduction"]},
    "c16-metamorphisme": {},
    "c17-granitisation": {},
}


def resources_for(slug: str | None) -> dict:
    found = CHAPTER_RESOURCES.get(slug or "", {})
    return {t: list(found.get(t, [])) for t in RESOURCE_TYPES}


# Illustrated course PDFs published by other sites, linked (never copied): their pages say
# "Tous droits réservés" and state no reuse licence, so the app only opens them on the source site.
# Every URL below was checked on the AlloSchool 2BAC SVT BIOF course page (Dec 2026).
_ALLOSCHOOL = "https://www.alloschool.com/element/"
EXTERNAL_SOURCE = {"name": "AlloSchool", "url": "https://www.alloschool.com/course/sciences-de-la-vie-et-de-la-terre-svt-2eme-bac-sciences-de-la-vie-et-de-la-terre-biof"}

EXTERNAL_COURSES = {
    "c1-liberation-energie": [("Libération de l'énergie – Cours 1", 48428), ("Cours 2", 48429), ("Cours 3", 77869)],
    "c2-muscle": [("Rôle du muscle strié squelettique – Cours 1", 48433), ("Cours 2", 48434), ("Cours 3", 77871)],
    "c3-notion-information-genetique": [("Notion de l'information génétique – Cours 1", 48437), ("Cours 2", 65665), ("Cours 3", 65669), ("Cours 4", 77879)],
    "c4-expression-information-genetique": [("Expression de l'information génétique – Cours 1", 48438), ("Cours 2", 65675), ("Cours 3", 65677)],
    "c6-meiose-fecondation": [("Transmission par la reproduction sexuée – Cours 1", 95186), ("Cours 2", 95187), ("Cours 3", 95188)],
    "c7-lois-statistiques": [("Lois statistiques de la transmission – Cours 1", 95196), ("Cours 2", 95197), ("Cours 3", 95198)],
    "c8-genetique-humaine": [("La génétique humaine – Cours", 95244)],
    "c9-hardy-weinberg": [("Génétique des populations – Cours 1", 48444), ("Cours 2", 65695)],
    "c10-facteurs-variation": [("Génétique des populations – Cours 1", 48444), ("Cours 2", 65695)],
    "c11-espece": [("Génétique des populations – Cours 1", 48444), ("Cours 2", 65695)],
    "c12-soi-non-soi": [("Notions du soi et du non-soi – Cours", 48446), ("L'immunologie – Cours complet", 48447)],
    "c13-moyens-defense": [("Moyens de défense du soi – Cours", 48448), ("L'immunologie – Cours complet", 48447)],
    "c14-dysfonctionnements-aide": [("Dysfonctionnements du système immunitaire – Cours", 65698), ("Moyens d'aide du système immunitaire – Cours", 65699)],
    "c15-chaines-recentes": [("Les chaînes de montagnes récentes – Cours", 65700), ("Géologie – Cours complet", 48449)],
    "c16-metamorphisme": [("Le métamorphisme – Cours", 48451)],
    "c17-granitisation": [("La granitisation – Cours", 48452)],
}


def external_courses_for(slug: str | None) -> list[dict]:
    return [{"title": title, "url": f"{_ALLOSCHOOL}{element}", "source": EXTERNAL_SOURCE["name"]}
            for title, element in EXTERNAL_COURSES.get(slug or "", [])]


# Exercises and activity sheets shown on each LESSON page, next to the chapter's courses above.
# Same rule: linked, never copied. Each element was opened on AlloSchool (Dec 2026): free download,
# title and chapter as written here. Génie génétique has no free AlloSchool course, so it links to
# the PDF published by its author on dyrassa.com.
EXTERNAL_EXTRAS = {
    "c1-liberation-energie": [("Exercices d'examens nationaux", _ALLOSCHOOL + "48557", "AlloSchool")],
    "c2-muscle": [("Activités", _ALLOSCHOOL + "48435", "AlloSchool"),
                  ("Exercices non corrigés", _ALLOSCHOOL + "77875", "AlloSchool")],
    "c3-notion-information-genetique": [("Exercices non corrigés", _ALLOSCHOOL + "77883", "AlloSchool")],
    "c4-expression-information-genetique": [("Activités", _ALLOSCHOOL + "65673", "AlloSchool")],
    "c5-genie-genetique": [("Le génie génétique : principes et techniques – Cours PDF (Pr. Az-Eddine El Masoudi)",
                            "https://dyrassa.com/wp-content/uploads/2022/08/Le-genie-genetique-ses-principes-et-ses-techniques-PDF-1.pdf",
                            "Dyrassa")],
    "c6-meiose-fecondation": [("Exercices non corrigés", _ALLOSCHOOL + "95195", "AlloSchool")],
    "c7-lois-statistiques": [("Activités", _ALLOSCHOOL + "95213", "AlloSchool")],
    "c9-hardy-weinberg": [("Génétique des populations – Exercices", _ALLOSCHOOL + "48445", "AlloSchool")],
    "c10-facteurs-variation": [("Génétique des populations – Exercices", _ALLOSCHOOL + "48445", "AlloSchool")],
    "c11-espece": [("Génétique des populations – Exercices", _ALLOSCHOOL + "48445", "AlloSchool")],
}


def lesson_documents_for(chapter_slug: str | None) -> list[dict]:
    """Documents for a lesson page: its chapter's courses, then exercises / activities."""
    docs = [dict(c, kind="cours") for c in external_courses_for(chapter_slug)]
    docs += [{"title": t, "url": u, "source": s, "kind": "exercices" if "xercice" in t else "cours" if "Cours" in t else "activites"}
             for t, u, s in EXTERNAL_EXTRAS.get(chapter_slug or "", [])]
    return docs
