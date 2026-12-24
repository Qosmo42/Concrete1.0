"""Evidence-based work-model detection shared across job sources.

Returns ``""`` when no text states the work model. Never defaults to ``remoto``.
"""
from __future__ import annotations

import re
from typing import Any

_MODE = re.compile(
    r"\b(?:(?P<P>presencial(?:mente)?|on[- ]?site|in[- ]person)"
    r"|(?P<H>h[ií]brid[oa]|hybrid)"
    r"|(?P<R>remot[oa]|remotamente|remote|home[- ]?office|teletrabalho|anywhere))\b",
    re.I,
)
_LABELS = {"P": "presencial", "H": "hibrido", "R": "remoto"}

_WORK = r"(?:trabalho|atua[cç][aã]o|contrata[cç][aã]o|contrato|vaga|jornada)"
_TAIL = r"[^.;!?]{0,60}$"
_LABEL_BEFORE = re.compile(
    rf"\b(?:(?:modalidade|modelo|regime|formato|local|tipo|forma|esquema|sistema) (?:(?:e|de|do|da|local|modelo) ){{1,3}}{_WORK}"
    r"|modalidade contratual|contrato|contrata[cç][aã]o|work(?:ing)? (?:model|arrangement|mode)|workplace(?: type)?|job type)"
    rf"\b{_TAIL}"
    r"|\b(?:modalidade|modelo|regime|formato|localiza[cç][aã]o|location|local|hor[aá]rio|atua[cç][aã]o)"
    r"(?: (?:é|ser[aá]|de|100 ?%|totalmente))?\s*[:|(–-]?\s*(?:100 ?% ?)?$",
    re.I,
)
_NOUN_BEFORE = re.compile(
    r"\b(?:trabalh(?:o|ar|e)|atua[cç][aã]o|atuar|vaga|posi[cç][aã]o|jornada|clt|pj|efetivo|100 ?%|fully|totalmente)"
    r"(?: (?:é|ser[aá]|de forma|em formato|no formato|em regime|de|no modelo|em modelo))?[\s:|,/()–-]{1,4}"
    r"(?:100 ?% ?|totalmente )?$",
    re.I,
)
_NOUN_AFTER = re.compile(r"^[\s/-]{1,3}(?:role|position|job|work)\b", re.I)
_UF = "AC|AL|AM|AP|BA|CE|DF|ES|GO|MA|MG|MS|MT|PA|PB|PE|PI|PR|RJ|RN|RO|RR|RS|SC|SE|SP|TO"
_PLACE_BEFORE = re.compile(rf"(?:\b(?:{_UF})|\bBrasil)\s*[|(–-]\s*$|\bLI-$")
_SEGMENT_BEFORE = re.compile(r"(?:^|[\n|])(?:[^\w\n|]|\d)*$")
_SEGMENT_AFTER = re.compile(r"^\s*(?:$|[\n|])")

_NEGATED_BEFORE = re.compile(
    r"\b(?:n[aã]o|nem|sem|incompat[ií]ve(?:l|is)|exceto|not|without|eventual(?:mente)?|possibilidade|possibilitando|op[cç][oõ]es)\b"
    r"[^.;!?\n]{0,60}$|\bno $",
    re.I,
)
_NEGATED_AFTER = re.compile(r"^\s*(?:[:?(-]\s*)?(?:n[aã]o\b|eventual|opcional)", re.I)
_PT_NO = re.compile(r"\bno $", re.I)
_OTHER_SUBJECT = re.compile(
    r"\b(?:entrevistas?|etapas?|processos? seletivos?|din[aâ]micas?|treinamentos?|cursos?|aulas?|gradua[cç][aã]o|ensino|"
    r"reuni(?:[aã]o|[oõ]es)|atendimentos?|atender|suporte|assist[eê]ncia|monitoramento|sensoriamento|acesso|controle|"
    r"eventos?|eleg[ií]ve(?:l|is)|m[aã]es|pais|aux[ií]lio|ajuda de custo|interview|training|sensing|"
    r"energia|ve[ií]culos?|usinas?|sistemas? (?=$)|ambientes?|equipes?)"
    r"\b[^.;!?|\n]{0,45}$",
    re.I,
)
_PARTIAL_AFTER = re.compile(
    r"^[^.;\n]{0,45}?(?:\bsemana(?:l|lmente)\b|\b[1-4] ?(?:x|vez(?:es)?|dias?)\b|\bnos primeiros\b|\bpara treinamento\b|\bna primeira\b)",
    re.I,
)
_ALTERNATIVE_BEFORE = re.compile(
    r"\b(?:ou|or)\s+(?:(?:em|de|no|na) (?:forma|formato|modelo|modalidade) )?$",
    re.I,
)
_BETWEEN = re.compile(
    r"\A\s*(?:\([^)]{0,25}\)\s*)?(?:,|/|\bou\b|\bor\b)\s*(?:(?:ou|or) )?(?:(?:em|de|no|na) (?:forma|formato|modelo|modalidade) )?",
    re.I,
)

# Each pattern also accepts an unfinished link or tag, which ``_replace_closed`` puts back. Without
# that, a posting full of "<" or "[" is read again to the end from every one of them.
_MARKDOWN_LINK = re.compile(r"!?\[[^\]]*(?:\](?:\([^)]*(?P<closed>\))?)?)?")
_BLOCK_TAG = re.compile(r"<(?:/?(?:p|li|ul|ol|div|h\d|tr)\b[^>]*|br\s*/?)(?P<closed>>)?", re.I)
_ANY_TAG = re.compile(r"<(?:[^>]+(?P<closed>>)?)?")

AUTOMATIC_REMOTE_SOURCES = frozenset({"Indeed BR", "Glassdoor", "Catho"})


def _replace_closed(pattern: re.Pattern[str], replacement: str, text: str) -> str:
    return pattern.sub(lambda match: replacement if match["closed"] else match[0], text)


def detect_modality(text: str) -> str:
    """Detect work model in a short label. Hybrid takes precedence over remote/on-site."""
    cleaned = re.sub(r"\s+", " ", text or "")
    found: set[str] = set()
    for match in _MODE.finditer(cleaned):
        before = cleaned[max(0, match.start() - 80) : match.start()]
        after = cleaned[match.end() : match.end() + 30]
        if _NEGATED_BEFORE.search(before) and not _PT_NO.search(before):
            continue
        if _NEGATED_AFTER.search(after) or _OTHER_SUBJECT.search(before):
            continue
        if match.lastgroup:
            found.add(match.lastgroup)
    return next((_LABELS[kind] for kind in "HPR" if kind in found), "")


def modality_from_description(text: str) -> str:
    """Extract work model from posting body text, or ``""`` when absent/ambiguous."""
    cleaned = _replace_closed(_MARKDOWN_LINK, " ", text or "")
    cleaned = _replace_closed(_BLOCK_TAG, "\n", cleaned)
    cleaned = _replace_closed(_ANY_TAG, "", cleaned).replace("&nbsp;", " ")
    cleaned = re.sub(r"[*_#\\\u200b\ufeff]+", "", cleaned)
    cleaned = re.sub(r"[ \t\r\xa0]+", " ", cleaned)
    found: set[str] = set()
    matches = list(_MODE.finditer(cleaned))
    for index, match in enumerate(matches):
        kind = match.lastgroup
        if not kind:
            continue
        before = cleaned[max(0, match.start() - 110) : match.start()]
        after = cleaned[match.end() : match.end() + 60]
        if _NEGATED_BEFORE.search(before) and not _PT_NO.search(before):
            continue
        if _NEGATED_AFTER.search(after) or _OTHER_SUBJECT.search(before):
            continue
        previous = matches[index - 1] if index else None
        if (
            previous
            and previous.lastgroup == "H"
            and kind != "H"
            and not re.search(r"[.;\n]", cleaned[previous.end() : match.start()])
        ):
            continue
        if kind == "P" and _PARTIAL_AFTER.search(after):
            continue
        flat = re.sub(r"\s+", " ", before)
        segment = bool(_SEGMENT_BEFORE.search(before) and _SEGMENT_AFTER.search(after))
        if not (
            segment
            or _LABEL_BEFORE.search(flat)
            or _NOUN_BEFORE.search(flat)
            or _PLACE_BEFORE.search(flat)
            or _NOUN_AFTER.search(after)
        ):
            continue
        following = matches[index + 1] if index + 1 < len(matches) else None
        if following and following.lastgroup != kind:
            between = cleaned[match.end() : following.start()]
            if _BETWEEN.fullmatch(between):
                return ""
            if kind == "R" and following.lastgroup == "H" and not between.strip():
                found.add("H")
                continue
        if _ALTERNATIVE_BEFORE.search(before):
            continue
        found.add(kind)
    if found == {"P", "H"}:
        return "hibrido"
    return _LABELS[found.pop()] if len(found) == 1 else ""


def fill_modality(job: dict[str, Any]) -> dict[str, Any]:
    """Settle a job's modality by evidence without fabricating values."""
    stated = str(job.get("modality_stated", job.get("modality")) or "").strip()
    body = modality_from_description(str(job.get("description") or ""))
    modality = stated
    if job.get("modality_employer"):
        modality = str(job["modality_employer"])
    elif not stated:
        modality = body or detect_modality(str(job.get("title") or ""))
    elif (
        body in ("presencial", "hibrido")
        and job.get("source") in AUTOMATIC_REMOTE_SOURCES
        and detect_modality(stated) == "remoto"
    ):
        modality = body
    elif (
        body in ("remoto", "hibrido")
        and job.get("source") in ("Catho", "Sólides")
        and detect_modality(stated) == "presencial"
    ):
        modality = body

    result = {k: v for k, v in job.items() if k not in ("modality_stated", "modality_from_text")}
    result["modality"] = modality
    if modality != stated:
        result.update(modality_stated=stated, modality_from_text=True)
    return result
