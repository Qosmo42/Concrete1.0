"""Deterministic CV text/PDF/DOCX extraction, matching, and local readability audit."""
from __future__ import annotations

import re
import unicodedata
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

from pypdf import PdfReader
from pypdf.errors import FileNotDecryptedError, PdfReadError

from vagaxcore.core.query_catalog import SkillMatcher, resume_vocabulary

_MAX_DOCX_XML_BYTES = 10 * 1024 * 1024
_EMAIL_RE = re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.-]+\b")
_URL_TOKEN_RE = re.compile(r"(?:https?://)?[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?:/[^\s,;)>\]]*)?")
_METRIC_RE = re.compile(r"\b\d+(?:[.,]\d+)?\s*(?:%|mil|k\b|x\b|dias?|meses|anos?|usuarios?|clientes?|projetos?|requisicoes|req/s)", re.I)


def _extract_cv_hosts(cv_text: str) -> set[str]:
    """Parse candidate domain hostnames from URL/domain tokens inside CV text."""
    hosts: set[str] = set()
    for token in _URL_TOKEN_RE.findall(cv_text or ""):
        probe = token if "://" in token else f"https://{token}"
        try:
            host = (urlsplit(probe).hostname or "").lower().removeprefix("www.")
        except ValueError:
            continue
        if host:
            hosts.add(host)
    return hosts


def _has_host(hosts: set[str], domain: str) -> bool:
    return any(h == domain or h.endswith("." + domain) for h in hosts)


def _fold(text: str) -> str:
    folded = unicodedata.normalize("NFKD", str(text or "")).encode("ascii", "ignore").decode("ascii")
    return " ".join(folded.lower().split())


def _local_tag(tag: str) -> str:
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag


class _NoDoctype(ET.TreeBuilder):
    """Tree builder that refuses documents carrying a DOCTYPE."""

    def doctype(self, name: str, pubid: str | None, system: str | None) -> None:
        raise ValueError("Arquivo .docx rejeitado por conter declarações XML não permitidas.")


def _extract_docx_data(path: Path) -> tuple[str, bool, bool]:
    """Extract paragraph text plus table/textbox indicators from a ``.docx`` file."""
    try:
        with zipfile.ZipFile(path, "r") as zf:
            try:
                info = zf.getinfo("word/document.xml")
            except KeyError as exc:
                raise ValueError("Arquivo .docx inválido: conteúdo principal ausente.") from exc
            if info.file_size > _MAX_DOCX_XML_BYTES:
                raise ValueError("Arquivo .docx excede o limite seguro de leitura.")
            raw_xml = zf.read(info)
    except zipfile.BadZipFile as exc:
        raise ValueError("Arquivo .docx inválido ou corrompido. Salve novamente pelo Word ou LibreOffice.") from exc

    if len(raw_xml) > _MAX_DOCX_XML_BYTES:
        raise ValueError("Arquivo .docx excede o limite seguro de leitura.")

    try:
        # _NoDoctype refuses the declarations entity expansion depends on, in any encoding.
        root = ET.fromstring(raw_xml, parser=ET.XMLParser(target=_NoDoctype()))  # noqa: S314
    except ET.ParseError as exc:
        raise ValueError("Conteúdo XML do .docx inválido ou corrompido.") from exc

    has_tables = False
    has_textboxes = False
    collected: list[list[str]] = []
    stack: list[tuple[ET.Element, list[str] | None]] = [(root, None)]
    while stack:
        elem, current = stack.pop()
        tag = _local_tag(elem.tag)
        if tag in ("Fallback", "pPr"):
            # Fallback repeats the same text box for old Word versions; pPr only holds settings.
            continue
        if tag == "tbl":
            has_tables = True
        elif tag == "txbxContent":
            has_textboxes = True
        elif tag == "p":
            current = []
            collected.append(current)
        elif current is not None:
            if tag == "t":
                current.append(elem.text or "")
            elif tag == "tab":
                current.append(" ")
            elif tag in ("br", "cr"):
                current.append("\n")
        stack.extend((child, current) for child in reversed(elem))

    paragraphs = [line for line in ("".join(parts).strip() for parts in collected) if line]
    return "\n".join(paragraphs).strip(), has_tables, has_textboxes


def extract_cv_text(path: Path) -> str:
    """Extract plain text from a ``.pdf``, ``.docx``, ``.txt``, or ``.md`` resume file."""
    target = Path(path)
    if not target.exists():
        raise FileNotFoundError(f"CV file not found: {target}")
    suffix = target.suffix.lower()
    if suffix == ".pdf":
        try:
            reader = PdfReader(str(target))
            pages = [page.extract_text() or "" for page in reader.pages]
        except FileNotDecryptedError as exc:
            raise ValueError("PDF protegido por senha. Exporte uma cópia sem senha para importar.") from exc
        except PdfReadError as exc:
            raise ValueError("PDF inválido ou corrompido. Exporte novamente o currículo.") from exc
        text = "\n".join(pages).strip()
    elif suffix == ".docx":
        text, _has_tables, _has_textboxes = _extract_docx_data(target)
    elif suffix in (".txt", ".md", ".markdown"):
        text = target.read_text(encoding="utf-8", errors="replace").strip()
    else:
        raise ValueError(f"Formato de currículo não suportado: {suffix!r}. Use .pdf, .docx, .txt ou .md.")
    if not text:
        raise ValueError(
            "Nenhum texto extraível no currículo. O VagaXcore não possui OCR; "
            "para PDF digitalizado ou imagem, aplique OCR localmente e revise o texto, "
            "ou forneça um PDF com texto, DOCX, TXT ou Markdown não vazio."
        )
    return text


def _count_term(text_folded: str, term: str) -> int:
    needle = _fold(term)
    if not needle:
        return 0
    pattern = rf"(?<![a-z0-9]){re.escape(needle)}(?![a-z0-9])"
    return len(re.findall(pattern, text_folded))


def match_cv_against_pack(cv_text: str, pack: dict[str, Any]) -> dict[str, Any]:
    """Match CV text deterministically against pack keywords, synonyms, and tracks."""
    folded = _fold(cv_text)
    if not folded:
        return {
            "skills": [],
            "detected_tracks": [],
            "concepts": {},
            "detected_level": "junior",
        }

    # Build canonical term mapping from synonyms.
    canonical_map: dict[str, str] = {}
    groups: dict[str, list[str]] = {}
    for group in pack.get("synonyms") or []:
        if not group:
            continue
        canonical = str(group[0]).strip()
        groups[canonical] = [str(term).strip() for term in group if str(term).strip()]
        for term in groups[canonical]:
            canonical_map[_fold(term)] = canonical

    # Record only skills the CV names; umbrella skills are derived when scoring.
    matcher = SkillMatcher(pack)
    skill_scores: dict[str, int] = {}
    for kw in resume_vocabulary(pack):
        canonical = canonical_map.get(_fold(kw), kw)
        variants = groups.get(canonical, [kw])
        hits = sum(matcher.count(folded, v) for v in variants)
        if hits > 0:
            skill_scores[canonical] = max(skill_scores.get(canonical, 0), hits)

    skills = [
        term
        for term, _ in sorted(skill_scores.items(), key=lambda item: (-item[1], item[0].casefold()))
    ]

    # Score tracks by signal hits.
    track_scores: list[tuple[str, int]] = []
    for track in pack.get("tracks") or []:
        key = str(track.get("key") or "").strip()
        signals = track.get("signals") or []
        hits = sum(_count_term(folded, str(sig)) for sig in signals)
        if key and hits > 0:
            track_scores.append((key, hits))
    track_scores.sort(key=lambda item: (-item[1], item[0]))
    detected_tracks = [key for key, _ in track_scores[:4]]

    # Build lightweight semantic concept evidence entries for top tracks.
    concepts: dict[str, dict[str, Any]] = {}
    lines = [line.strip() for line in cv_text.splitlines() if line.strip()]
    for skill in skills[:6]:
        folded_skill = _fold(skill)
        snippet = next(
            (line[:180] for line in lines if _count_term(_fold(line), skill) > 0),
            f"Mencionado no currículo: {skill}.",
        )
        concept_key = re.sub(r"[^a-z0-9]+", "_", folded_skill).strip("_")
        if concept_key:
            aliases = list(dict.fromkeys([skill.lower(), *[v.lower() for v in groups.get(skill, [])[:3]]]))
            concepts[concept_key] = {
                "aliases": aliases,
                "evidence": [
                    {
                        "source": "CV importado",
                        "text": snippet,
                        "confidence": 0.85,
                    }
                ],
            }

    # Heuristic level detection.
    internship_hints = ("estagio", "estagiario", "graduando", "cursando", "semestre", "bacharelado")
    senior_hints = ("senior", "tech lead", "staff engineer", "principal engineer")
    has_intern_hint = any(_count_term(folded, hint) > 0 for hint in internship_hints)
    has_senior_hint = any(_count_term(folded, hint) > 0 for hint in senior_hints)
    detected_level = "internship" if (has_intern_hint and not has_senior_hint) else "junior"

    return {
        "skills": skills,
        "detected_tracks": detected_tracks,
        "concepts": concepts,
        "detected_level": detected_level,
    }


def audit_cv_readability(
    cv_text: str,
    *,
    pack: dict[str, Any] | None = None,
    file_format: str = "",
    has_tables: bool = False,
    has_textboxes: bool = False,
) -> dict[str, Any]:
    """Run a transparent local readability checklist (not an ATS simulator)."""
    folded = _fold(cv_text)
    words = re.findall(r"\S+", cv_text or "")
    word_count = len(words)
    non_empty_lines = [line.strip() for line in (cv_text or "").splitlines() if line.strip()]
    fmt = file_format.lower().lstrip(".")
    pack_name = str((pack or {}).get("name") or "").strip().lower()

    checks: list[dict[str, str]] = []

    # 1. Text extraction
    if word_count >= 80:
        checks.append({
            "key": "text_extraction",
            "status": "ok",
            "label": "Texto selecionável",
            "detail": f"{word_count} palavras extraídas localmente.",
        })
    else:
        checks.append({
            "key": "text_extraction",
            "status": "warn",
            "label": "Pouco texto extraído",
            "detail": (
                f"Apenas {word_count} palavra(s) lida(s). Se o arquivo foi exportado do Canva "
                "ou escaneado como imagem, reexporte com texto selecionável."
            ),
        })

    # 2. Core sections
    section_hits = []
    if any(k in folded for k in ("experiencia", "experience", "historico profissional", "projetos", "projects")):
        section_hits.append("experiência/projetos")
    if any(k in folded for k in ("formacao", "educacao", "education", "graduacao", "bacharelado", "curso")):
        section_hits.append("formação")
    if any(k in folded for k in ("competencia", "habilidade", "skills", "tecnologia", "ferramenta")):
        section_hits.append("competências")

    if len(section_hits) >= 2:
        checks.append({
            "key": "sections",
            "status": "ok",
            "label": "Estrutura de seções",
            "detail": f"Seções identificadas: {', '.join(section_hits)}.",
        })
    else:
        checks.append({
            "key": "sections",
            "status": "warn",
            "label": "Estrutura de seções",
            "detail": "Inclua cabeçalhos simples como Experiência, Formação e Competências para facilitar a leitura.",
        })

    # 3. Contact & portfolio/repo links
    hosts = _extract_cv_hosts(cv_text or "")
    has_email = bool(_EMAIL_RE.search(cv_text or ""))
    has_linkedin = _has_host(hosts, "linkedin.com")
    has_portfolio_word = bool(re.search(r"\bportfolio\b", folded))
    is_design = pack_name == "design-br"
    if is_design:
        has_work_link = (
            _has_host(hosts, "behance.net")
            or _has_host(hosts, "dribbble.com")
            or _has_host(hosts, "figma.com")
            or has_portfolio_word
        )
        work_label = "portfólio (Behance, Dribbble ou site)"
    else:
        has_work_link = (
            _has_host(hosts, "github.com")
            or _has_host(hosts, "gitlab.com")
            or _has_host(hosts, "behance.net")
            or has_portfolio_word
        )
        work_label = "GitHub, GitLab ou portfólio"

    if has_email and (has_linkedin or has_work_link):
        found_items = [
            label
            for flag, label in ((has_email, "e-mail"), (has_linkedin, "LinkedIn"), (has_work_link, work_label))
            if flag
        ]
        checks.append({
            "key": "contact_links",
            "status": "ok",
            "label": "Contato e links",
            "detail": f"Encontrado no texto: {', '.join(found_items)}.",
        })
    else:
        missing = []
        if not has_email:
            missing.append("e-mail")
        if not has_linkedin:
            missing.append("LinkedIn")
        if not has_work_link:
            missing.append(work_label)
        checks.append({
            "key": "contact_links",
            "status": "warn",
            "label": "Contato e links",
            "detail": f"Considere incluir no corpo do texto (fora de cabeçalho/rodapé): {', '.join(missing)}.",
        })

    # 4. Formatting risks (tables, textboxes, fragmented multi-column PDF)
    short_lines = sum(1 for line in non_empty_lines if len(line.split()) <= 2)
    fragmented_pdf = fmt == "pdf" and len(non_empty_lines) >= 15 and (short_lines / len(non_empty_lines)) > 0.45
    if has_tables or has_textboxes or fragmented_pdf:
        reasons = []
        if has_tables:
            reasons.append("tabelas no .docx")
        if has_textboxes:
            reasons.append("caixas de texto no .docx")
        if fragmented_pdf:
            reasons.append("muitas linhas curtas (possível layout em colunas no PDF)")
        checks.append({
            "key": "formatting",
            "status": "warn",
            "label": "Atenção à formatação",
            "detail": (
                f"Detectado: {', '.join(reasons)}. Coluna única sem tabelas ou caixas de texto "
                "costuma ser lida com mais fidelidade por sistemas ATS."
            ),
        })
    else:
        checks.append({
            "key": "formatting",
            "status": "ok",
            "label": "Formatação linear",
            "detail": "Sem sinais fortes de tabelas, caixas de texto ou colunas fragmentadas.",
        })

    # 5. Concrete evidence / measurable outcomes
    if _METRIC_RE.search(folded):
        checks.append({
            "key": "concrete_evidence",
            "status": "ok",
            "label": "Evidências concretas",
            "detail": "O texto contém números, prazos ou resultados mensuráveis.",
        })
    else:
        checks.append({
            "key": "concrete_evidence",
            "status": "warn",
            "label": "Evidências concretas",
            "detail": "Quando for verdade na sua experiência, cite resultados concretos (ex.: número de projetos, prazos ou impacto).",
        })

    ok_count = sum(1 for item in checks if item["status"] == "ok")
    return {
        "checks": checks,
        "ok_count": ok_count,
        "total_count": len(checks),
        "word_count": word_count,
        "has_tables": has_tables,
        "has_textboxes": has_textboxes,
    }


def inspect_cv_file(path: Path, pack: dict[str, Any]) -> dict[str, Any]:
    """Extract text, match pack skills, and run the local readability audit."""
    target = Path(path)
    suffix = target.suffix.lower()
    has_tables = False
    has_textboxes = False
    if suffix == ".docx":
        text, has_tables, has_textboxes = _extract_docx_data(target)
        if not text:
            raise ValueError(
                "Nenhum texto extraível no arquivo .docx. Verifique se o conteúdo não está em imagens."
            )
    else:
        text = extract_cv_text(target)

    match = match_cv_against_pack(text, pack)
    audit = audit_cv_readability(
        text,
        pack=pack,
        file_format=suffix,
        has_tables=has_tables,
        has_textboxes=has_textboxes,
    )
    return {"text": text, "match": match, "audit": audit}
