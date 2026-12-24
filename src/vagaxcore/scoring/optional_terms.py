"""Tell apart what a posting requires from what it only calls a plus.

Reading is conservative: whatever the posting does not clearly mark as optional stays required.
"""
from __future__ import annotations

import html
import re

_UPPER = "A-ZÀ-ÖØ-Þ"
_LOWER = "a-zß-öø-ÿ"

# Job boards often drop the line breaks: "...clara.Diferenciais:Vivência", "diferencialExperiência".
_MARK_WORD = r"(?:[Dd]iferencia(?:l|is)|DIFERENCIA(?:L|IS)|[Dd]esej[aá]ve(?:l|is)|DESEJ[AÁ]VE(?:L|IS))"
_SECTION_NAME = (
    r"(?:Informações adicionais|Requisitos e qualificações|Responsabilidades e atribuições|"
    r"Descrição da vaga|Etapas do processo|Benefícios|Requisitos|Responsabilidades)"
)
_ITEM_START = (
    r"(?:Experiência|Conhecimentos?|Vivência|Domínio|Noções|Certificaç|Formação|Familiaridade|Habilidade|Capacidade|"
    r"Facilidade|Proficiência|Fluência|Inglês|Graduação|Pós-graduação|Superior|Ensino|Linguagens|Ferramentas|Boa |Bom )"
)
_GLUED = (
    re.compile(rf"(?<=[{_LOWER}{_UPPER}0-9)])(?={_ITEM_START})"),
    re.compile(rf"(?<=[{_LOWER}{_UPPER}0-9).;:])(?= ?- [{_UPPER}])"),
    re.compile(rf"(?<=[.;:!?)])(?=[^\w\s]{{0,3}} ?{_MARK_WORD})"),
    re.compile(rf"(?<=[.;!?])(?=[{_UPPER}]{{4}})"),
    re.compile(rf"({_MARK_WORD})(?=[{_UPPER}][{_LOWER}])"),
    re.compile(rf"(?<=[{_LOWER}])(?=(?:Diferenciais|DIFERENCIAIS|Desejáve(?:l|is)|DESEJÁVEIS)\b)"),
    re.compile(rf"({_SECTION_NAME})(?=[{_UPPER}]|- )"),
    re.compile(rf"(?<=[{_LOWER}.;:!)])(?={_SECTION_NAME})"),
)
# ".NET" and "Node.js" are not the end of a sentence.
_ITEM_END = re.compile(rf"(?<=;)|(?<=[.!?])\s+|(?<=[{_LOWER}{_UPPER}0-9)%][.!?])(?=[{_UPPER}][{_LOWER} ])|\s*[•·●▪]\s*")

_MARK = re.compile(
    r"\bdiferencia(?:l|is)\b|\bdesej[aá]ve(?:l|is)\b|\bnice[ -]to[ -]have\b|\b(?:é|será|is|are) (?:um |a )?plus\b"
    r"|\bn[aã]o (?:é |são |s[aã]o )?(?:obrigat[oó]ri|eliminat[oó]ri)[oa]s?\b",
    re.I,
)
_MARKETING = re.compile(r"\bnossos? (?:\w+ )?diferencia|diferencia(?:l|is) (?:competitiv|exclusiv|no (?:mercado|setor))", re.I)
_REQUIRED = re.compile(r"(?<!não )(?<!não é )(?<!não são )\b(?:obrigat[oó]ri|imprescind[ií]ve|indispens[aá]ve|mandatory)", re.I)

# A heading has only these words besides the mark: "Será considerado um diferencial se você tiver".
_HEADING_WORDS = frozenset(
    "conhecimento conhecimentos requisito requisitos curso cursos certificação certificações competência competências "
    "habilidade habilidades experiência experiências qualificação qualificações itens pontos que te destacam é e ou "
    "são será serão seria consideramos considerado considerada considerados consideradas como um uma grande se você "
    "tiver tenha possuir fortemente mas incrível técnico técnicos técnica técnicas".split()
)
_HEADING_START = re.compile(r"^[^:]{0,90}:")

_OTHER_SECTION = re.compile(
    r"^\W*(?:principais |seus? |suas? |nossos? )?(?:requisitos|qualificaç|responsabilidades|atribuiç|atividades|"
    r"benef[ií]cios|remuneraç|sal[aá]rio|informações|etapas|processo seletivo|sobre\b|quem somos|o que|oferecemos|"
    r"modelo de (?:trabalho|contrataç)|modalidade|regime|contrataç|local\b|hor[aá]rio|jornada|formaç|escolaridade|"
    r"descriç|necess[aá]ri[oa]s?|requirements|responsibilities|benefits|about|what we)[^:.;]{0,50}(?::|$)",
    re.I,
)
_ITEM_WORD = re.compile(r"^\W*(?:conhec|experi|viv[eê]nc|noç|certific|familiar|dom[ií]n|habilid|curso|ferrament)", re.I)


def _plain(text: str) -> str:
    text = re.sub(r"<(?:br\b|/(?:p|div|li|h[1-6])\b)[^<>]*>", "\n", str(text or ""), flags=re.I)
    text = html.unescape(re.sub(r"<[^<>]+>", " ", text)).replace("\xa0", " ")
    text = re.sub(r"[ \t]+", " ", text)
    for pattern in _GLUED:
        text = pattern.sub(lambda match: f"{match[0]}\n", text)
    return text


def _is_mark(text: str) -> bool:
    return bool(_MARK.search(text)) and not _MARKETING.search(text) and not _REQUIRED.search(text)


def _is_heading(text: str) -> bool:
    if len(text) > 91 or not _is_mark(text):
        return False
    return set(re.findall(r"[^\W\d_]+", _MARK.sub(" ", text).lower())) <= _HEADING_WORDS


def _split_item(item: str) -> tuple[str, str]:
    """Split one marked item into its required and optional parts."""
    if _MARK.search(re.sub(r"\([^()]*\)", " ", item)):
        # "Python, sendo Spark um diferencial": only Spark is optional.
        part = re.search(r",\s*(?:sendo|com|e se)\b(?=[^,;]*$)", item, re.I)
        return (item[: part.start()], item[part.start() :]) if part else ("", item)
    required, optional = item, []
    for group in re.findall(r"\([^()]*\)", item):
        if not _is_mark(group):
            continue
        if not _is_heading(group):
            optional.append(group)
            required = required.replace(group, " ", 1)
            continue
        # "Python, SQL e Spark (desejável)": the mark belongs to the last name before it.
        before = required[: required.find(group)]
        start = max((m.end() for m in re.finditer(r"[,(]|\s(?:e|ou|and|or)\s", before)), default=0)
        optional.append(before[start:])
        required = required[:start] + " " + required[len(before) + len(group) :]
    return required, " ".join(optional)


def split_requirements(description: str) -> tuple[str, str]:
    """Return ``(required, optional)`` texts of a posting."""
    required: list[str] = []
    optional: list[str] = []
    in_section = False
    for line in _plain(description).split("\n"):
        line_only = False
        for raw_item in _ITEM_END.split(line):
            item = (raw_item or "").strip()
            if not item:
                continue
            head = _HEADING_START.match(item)
            if _is_heading(item):
                in_section, line_only = True, False
                continue
            if head and _is_heading(head[0]):
                # "Desejável: Docker" speaks for its line; a plural heading opens a list.
                if not in_section:
                    line_only = not re.search(r"(?:is|have)\W*$", head[0], re.I)
                in_section = True
                optional.append(item[head.end() :])
                continue
            if _OTHER_SECTION.match(item) or (
                in_section and item == line.strip() and len(item) <= 50 and item.endswith(":") and not _ITEM_WORD.match(item)
            ):
                in_section = line_only = False
                required.append(item)
            elif _REQUIRED.search(item):
                required.append(item)
            elif in_section:
                optional.append(item)
            elif _is_mark(item):
                needed, extra = _split_item(item)
                required.append(needed)
                optional.append(extra)
            else:
                required.append(item)
        if line_only:
            in_section = False
    return "\n".join(required), "\n".join(optional)
