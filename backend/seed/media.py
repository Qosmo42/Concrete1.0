"""Lesson videos (YouTube links) and lesson documents (links to the original pages), batch 3.

Rules:
  * videos are YouTube links only, played with the official embedded player (youtube-nocookie);
    nothing is downloaded, copied or re-hosted. Every entry names its channel and links back to it;
  * every video below was checked in Dec 2026 with YouTube's public oEmbed endpoint: the id exists,
    the title is the one written here and the channel is the one named here;
  * first choice is the channel of Driss DOTCOM (@driss.dotcom), the teacher the school asked for.
    His channel only has SVT videos for unit 1 (chapter 1) and "L'information génétique", so the
    other lessons use other Moroccan 2BAC SVT BIOF teachers;
  * the loader is INSERT-ONLY: it never edits or deletes a video that exists, and it runs once per
    database (library_version 3), so a video an admin removed is not re-created.
"""
from __future__ import annotations

from datetime import datetime, timezone

from ..extensions import db
from ..models import Lesson, Video, VideoSource

YT = "https://www.youtube.com/"

# key -> (name shown to students, channel url, notes)
SOURCES = {
    "driss": ("Driss DOTCOM", YT + "@driss.dotcom",
              "Chaîne recommandée par l'établissement (site : drissdotcom.com)."),
    "elbrahimi": ("Cours SVT Prof Elbrahimi", YT + "@courssvtprofelbrahimi6308",
                  "Cours 2BAC SVT BIOF complets, programme marocain."),
    "elfiout": ("Pr. ELFIOUT - COURS SVT - 2BAC", YT + "@pr.elfiout-courssvt-2bac996",
                "Cours et résumés 2BAC SVT BIOF, programme marocain."),
    "kezakoo": ("Kezakoo", YT + "@kezakoo1", "Plateforme marocaine de soutien scolaire."),
    "kerbal": ("svt plus kerbal", YT + "@svtpluskerbal", "Cours 2BAC SVT/PC, programme marocain."),
    "domicile": ("Les SVT à domicile", YT + "@lessvtadomicile", "Cours SVT bilingues français / arabe."),
    "ajin9raw": ("AJIN9RAW SVT", YT + "@ajin9rawsvt734", "Cours d'immunologie 2BAC (Hicham SVT)."),
}

# lesson slug -> [(youtube id, exact title on YouTube, source key, note shown under the video)]
DRISS_CH1 = "Partie du cours complet du chapitre 1 (glycolyse, respiration, fermentation)."
DRISS_IG = "Partie du cours complet « L'information génétique » (unité 2)."
LESSON_VIDEOS = {
    "l1-glycolyse-respiration": [
        ("J0ewFaS1EdM", "Consommation de la matière organique et flux d'énergie | 2 BAC | '' Résumé complet '' ملخص شامل", "driss",
         "Résumé complet de l'unité 1."),
        ("KoXqL3xogZI", "🔥🔥 Consommation De La Matière Organique Et Flux d'énergie 🔻 Partie 6 🔻 2 Bac BIOF SVT 🔻1ère chapitre🔻", "driss", DRISS_CH1),
        ("pV3WBt4D1-w", "🔥🔥 Consommation De La Matière Organique Et Flux d'énergie 🔻 Partie 8 🔻 2 Bac BIOF SVT 🔻1ère chapitre🔻", "driss", DRISS_CH1),
        ("cPovgOeJaSo", "Cours SVT 2 Bac Biof: Unité 1 : Consommation de la matière organique et flux d’énergie (partie 1)", "elbrahimi", ""),
    ],
    "l2-fermentation": [
        ("J0ewFaS1EdM", "Consommation de la matière organique et flux d'énergie | 2 BAC | '' Résumé complet '' ملخص شامل", "driss",
         "Résumé complet de l'unité 1 (respiration et fermentation)."),
        ("1JoV45ZxFzw", "SVT 2 BAC BIOF: Comparaison entre la respiration et la fermentation.", "kezakoo", ""),
    ],
    "l3-structure-contraction": [
        ("cwueTBGwey0", "Cours SVT-Bac-Biof: Chapitre 2:Rôle du muscle squelettique strié dans la conversion d'énergie SVT-PC", "elbrahimi", ""),
    ],
    "l4-regeneration-atp": [
        ("IckExzo3VF8", "SVT: La regeneration de l'ATP au niveau du muscle", "kerbal", ""),
        ("cwueTBGwey0", "Cours SVT-Bac-Biof: Chapitre 2:Rôle du muscle squelettique strié dans la conversion d'énergie SVT-PC", "elbrahimi",
         "Cours complet du chapitre 2."),
    ],
    "l5-adn-support": [
        ("79zliACixh4", "L'information Génétique 🔻 Partie 1 🔻 2 Bac (pc/svt) BIOF", "driss", DRISS_IG),
        ("dk7euIW7f5A", "L'information Génétique 🔻 Partie 3 🔻 2 Bac (pc/svt) BIOF", "driss", DRISS_IG),
        ("LrHcmhP8gCY", "L'information Génétique 🔻 Partie 6 🔻 2 Bac (pc/svt) BIOF", "driss", DRISS_IG),
        ("dv1DULMnjj4", "SVT 2 BAC International BIOF : La Localisation de L'information Génétique", "kezakoo", ""),
    ],
    "l6-replication-mitose": [
        ("T1CKB2XfbcE", "Cours SVT - 2Bac-(Biof)Nature de l'information génétique: Mécanisme de La duplication de l'ADN", "elbrahimi", ""),
        ("VCArR2LFYfA", "Cours SVT- Bac- Biof: L'information génétique : Etapes de mitose-cycle cellulaire 2Bac - 1Bac SM", "elbrahimi", ""),
    ],
    "l7-gene-mutation": [
        ("VYTEwfpYUsM", "SVT-Bac-Biof)Information génétique:caractère,gène,allèle- mutation,relation gène–protéine-caractère", "elbrahimi", ""),
    ],
    "l8-synthese-proteines": [
        ("dwX1nxslF4U", "SVT-Bac(Biof)Expression de l'information génétique: du gène à la protéine:transcription- traduction", "elbrahimi", ""),
    ],
    "l9-techniques-genie-genetique": [
        ("4EZUQvwCPEs", "Cours SVT Bac Biof Nature de l'information génétique - le génie génétique (1)", "elbrahimi", ""),
        ("X8FAjxmFOfQ", "Cours SVT Bac Biof génie génétique (2:Production industrielle de l'insuline et plantes résistantes", "elbrahimi", ""),
    ],
    "l10-meiose-brassage": [
        ("ZsBJKhNt-mA", "2BAC - BIOF : UNITE 3 (LOIS STATISTIQUES) 1/3 : MEIOSE ET BRASSAGES CHROMOSOMIQUES", "elfiout", ""),
        ("7J1RIWfTkx8", "SVT-Bac-Biof Transmission de l'information génétique:brassage interchromosomique intrachromosomique", "elbrahimi", ""),
    ],
    "l11-fecondation-cycles": [
        ("LIr5I_f6His", "Cours SVT 2Bac Biof :Transmission de l'information génétique - Cycle de développement/ chromosomique", "elbrahimi", ""),
    ],
    "l12-monohybridisme": [
        ("63gouVFtvzY", "2BAC - BIOF : UNITE 3 (LOIS STATISTIQUES) 2/3 : LES CAS DU MONOHYBRIDISME + APPLICATIONS", "elfiout", ""),
    ],
    "l13-dihybridisme": [
        ("xOWpZJxLFU4", "SVT-Les lois statistiques de la transmission des caractères:dihybridisme : Cas de gènes indépendants", "elbrahimi", ""),
        ("dUW2_9zb188", "SVT-Bac-(Biof) lois statistiques de la transmission des caractères: Dihybridisme : Cas de gènes liés", "elbrahimi", ""),
    ],
    "l14-arbres-genealogiques": [
        ("_O4mE3WN29A", "SVT-Bac-Biof-Génétique humaine:Caryotype-Arbre généalogique-Elécrophorèse- Allèle récessif autosomal", "elbrahimi", ""),
        ("XjMrGRKKF5s", "Cours SVT 2 Bac Biof La génétique humaine (2):maladie dominante autosomique 2Bac SVT et SM – A", "elbrahimi", ""),
    ],
    "l15-anomalies-chromosomiques": [
        ("g-Rs0vvsrQg", "Cours SVT 2 Bac Biof: La génétique humaine (6): Les anomalies chromosomiques ـ Diagnostic prénatal", "elbrahimi", ""),
    ],
    "l16-hardy-weinberg": [
        ("_LchMHAnzfQ", "SVT Biof : La génétique des populations (1): Espèce- calcul des fréquences - Loi Hardy- Weinberg", "elbrahimi", ""),
        ("k4-ml2O92sY", "SVT 2Bac Biof génétique des populations (2); Applications de la loi H-W aux populations naturelles", "elbrahimi", ""),
    ],
    "l17-mutation-selection-derive": [
        ("nN0dhNRoaV4", "SVT Biof génétique des populations (3) facteurs de la variabilité génétique : Les mutations", "elbrahimi", ""),
        ("Zxwf97aK6HQ", "Cours SVT Bac Biof génétique des populations (6) facteurs de variabilité génétique - la migration", "elbrahimi", ""),
    ],
    "l18-espece-speciation": [
        ("_LchMHAnzfQ", "SVT Biof : La génétique des populations (1): Espèce- calcul des fréquences - Loi Hardy- Weinberg", "elbrahimi",
         "Le début de la vidéo traite la notion d'espèce."),
    ],
    "l19-soi-non-soi": [
        ("n0AS8q9rixM", "svt: immunologie: les marqueurs secondaires du soi", "kerbal", ""),
    ],
    "l20-reponse-non-specifique": [
        ("vjsWNJHE97Q", "La réponse immunitaire non spécifique (naturelle) - الإستجابة المناعية غير النوعية", "domicile", ""),
    ],
    "l21-reponse-humorale": [
        ("0a0R6mKxmZg", "Cours SVT BIOF 2Bac- immunologie 4 -réponses immunitaires spécifiques- l'immunocompétence", "elbrahimi", ""),
        ("jhYjsRvqkqY", "svt: immunologie: les etapes de la production des anticorps", "kerbal", ""),
    ],
    "l22-reponse-cellulaire": [
        ("XWhnbYtg85w", "l'IMMUNOLOGIE: les etapes de la reponse immunitaire humorale et cellulaire", "kerbal", ""),
    ],
    "l23-sida-allergie": [
        ("46X0QQLi4bc", "Cours SVT BIOF 2Bac- immunologie 8 dysfonctionnements du système immunitaire - Allergie - SIDA", "elbrahimi", ""),
    ],
    "l24-vaccination-serotherapie": [
        ("mfvcSCQwU8Y", "immunologie :le principe de la vaccination", "kerbal", ""),
        ("-H17SjRzT_8", "Immunologie Partie 6 : La vaccination & Sérothérapie | Hicham Svt", "ajin9raw", ""),
    ],
    "l25-subduction-obduction-collision": [
        ("5VGAHNjoIlw", "2BAC (BIOF) - GEOLOGIE, CHAPITRE 1 : L'orogenèse (résumé)", "elfiout", ""),
        ("8xhMuqMJARU", "SVT 2Bac Biof Les caractéristiques des chaines de montagnes récentes / subduction (3)سلاسل الطمر", "elbrahimi", ""),
        ("-CcIeRLSOfI", "SVT 2Bac biof chaines de montagnes et leur relation avec la tectonique des plaques collision", "elbrahimi", ""),
    ],
    "l26-deformations-tectoniques": [
        ("n0cG4dkl-h4", "SVT 2Bac biof Les déformations tectoniques accompagnants la formation des chaînes de montagnes (7)", "elbrahimi", ""),
    ],
    "l27-metamorphisme": [
        ("vmgcE1Ms5js", "2Bac SVT biof métamorphisme, sa relation avec la tectonique des plaques schiste micaschiste gneiss 8", "elbrahimi", ""),
        ("0uJQxTDSB94", "2BAC (BIOF) - GEOLOGIE, CHAPITRE 2 : Métamorphisme (résumé)", "elfiout", ""),
    ],
    "l28-granitisation": [
        ("J-VDkBWvZq8", "Cours SVT 2Bac biof بالكالوريا دولية La granitisation et sa relation avec le métamorphisme(11)", "elbrahimi", ""),
        ("_uLgFz9nz98", "2BAC (BIOF) - GEOLOGIE, CHAPITRE 3 : Anatexie (résumé)", "elfiout", ""),
    ],
}


def counts() -> dict:
    return {"videos": sum(len(v) for v in LESSON_VIDEOS.values()), "video_lessons": len(LESSON_VIDEOS)}


def _source(key: str) -> VideoSource:
    name, url, notes = SOURCES[key]
    src = VideoSource.query.filter_by(name=name).first()
    if src is None:
        src = VideoSource(name=name, kind="youtube", website=url, default_license="youtube", trusted=True, notes=notes)
        db.session.add(src)
        db.session.flush()
    return src


def load_videos() -> int:
    """Insert the listed videos that are missing. A video counts as present when the same YouTube
    id is already attached to the same lesson (whoever added it). Returns how many were created."""
    created = 0
    now = datetime.now(timezone.utc)
    for slug, rows in LESSON_VIDEOS.items():
        lesson = Lesson.query.filter_by(slug=slug).first()
        if lesson is None:                      # lesson deleted by a professor: respect it
            continue
        start = Video.query.filter_by(lesson_id=lesson.id).count()
        for pos, (yt_id, title, key, note) in enumerate(rows, start=start):
            if Video.query.filter_by(lesson_id=lesson.id, provider="youtube", external_id=yt_id).first():
                continue
            src = _source(key)
            desc = (note + "\n\n" if note else "") + (
                f"Vidéo de la chaîne YouTube « {src.name} », lue avec le lecteur officiel YouTube. "
                "Elle reste la propriété de son auteur ; Ilmova ne la copie pas.")
            db.session.add(Video(title=title[:200], description=desc, lesson_id=lesson.id, chapter_id=lesson.chapter_id,
                                 provider="youtube", external_id=yt_id, author=src.name, source_id=src.id,
                                 source_url=f"https://www.youtube.com/watch?v={yt_id}", license="youtube",
                                 allow_download=False, language="fr", level="2BAC SVT", status="published",
                                 position=pos, published_at=now))
            created += 1
    db.session.flush()
    return created
