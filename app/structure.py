"""Document structure and section-focused extraction, including older page chunks."""
import re
from collections import defaultdict

ALIASES={
    "projects":("project","projects","project experience","personal projects","academic projects","selected projects"),
    "experience":("experience","work experience","work history","employment","employment history","professional experience","internship experience","internships"),
    "education":("education","educational background","academic background","academic qualifications","qualifications"),
    "skills":("skills","technical skills","core skills","competencies","technical competencies"),
    "certifications":("certifications","certification","certificates","certifications and achievements","certifications & achievements","achievements","awards"),
    "summary":("summary","professional summary","career summary","profile","about me","objective","career objective"),
    "contact":("contact","contact information","personal details"),
}
_LOOKUP={k:v for v,values in ALIASES.items() for k in values}
_BULLET=re.compile(r"^\s*(?:[-*+]\s+|[•‣◦⁃∙\uf0b7]\s*|\d+[.)]\s+)(.*)$")
_ENUM=re.compile(r"\b(list|enumerate|all|names|titles|items|mention)\b",re.I)

def canonical(text):
    s=re.sub(r"^\s*#{1,6}\s+","",text.strip()).strip(" :\t")
    s=re.sub(r"\s+"," ",s).casefold()
    return _LOOKUP.get(s,s)

def heading(line):
    """Return an explicit top-level heading, not a prose sentence."""
    s=line.strip()
    if not s or len(s)>100 or _BULLET.match(s): return None
    mark=re.match(r"^(#{1,2})\s+(.+?)\s*#*$",s)
    if mark:return mark.group(2).strip()
    if s.startswith("###"): return None  # nested headings remain in the parent section
    cleaned=s.rstrip(":").strip()
    if canonical(cleaned) in ALIASES: return cleaned
    if (cleaned.isupper() or s.endswith(":")) and 1<=len(cleaned.split())<=8 and any(c.isalpha() for c in cleaned) and not re.search(r"[.!?]$",cleaned):
        return cleaned
    return None

def section_spans(text,carry=None):
    """Split text at real heading boundaries while retaining the heading in the source."""
    output=[]; current=carry; lines=[]
    for line in text.splitlines():
        found=heading(line)
        if found:
            if any(s.strip() for s in lines): output.append((current,"\n".join(lines).strip()))
            current=found;lines=[line]
        else: lines.append(line)
    if any(s.strip() for s in lines): output.append((current,"\n".join(lines).strip()))
    return output,current

def section_request(question):
    """Identify section queries, not ordinary questions such as 'project deadline'."""
    q=question.casefold().strip().rstrip("?.!")
    enumeration=bool(_ENUM.search(q)) and not bool(re.search(r"\b(?:which|whose|where|when|how many|contains?|uses?|using|related to|with|only|without)\b",q))
    # Explicit wording works for arbitrary named headings, not only resumes.
    m=re.search(r"\b(?:in|from|under|within|of)\s+(?:the\s+)?([\w &/-]{1,65}?)\s+section\b",q)
    if m: return canonical(m.group(1)),enumeration
    for name in sorted(_LOOKUP,key=len,reverse=True):
        if re.search(r"\b"+re.escape(name)+r"\b",q):
            if re.search(r"\b"+re.escape(name)+r"\s+section\b",q) or (enumeration and (name in ALIASES["projects"] or re.search(r"\b(?:list|all|enumerate)\b",q))):
                return _LOOKUP[name],enumeration
    # "maintenance section" with no preceding preposition.
    m=re.search(r"\b(?:the|about)\s+([\w &/-]{1,50}?)\s+section\b",q)
    return (canonical(m.group(1)),enumeration) if m else (None,False)

def section_lines(rows,target):
    """Return ordered source-backed lines belonging to a named section."""
    out=[]; active=False; previous_doc=None
    for r in rows:
        if previous_doc!=r["document_id"]:
            active=False;previous_doc=r["document_id"]
        location_label=r["location"].split(" · ",1)[-1] if " · " in r["location"] else None
        if location_label is not None: active=canonical(location_label)==target
        for raw in r["text"].splitlines():
            line=raw.strip()
            if not line: continue
            explicit=heading(line)
            # A plain title-case heading is recognizable when it exactly matches the request.
            if explicit is None and canonical(line)==target: explicit=line
            if explicit is not None:
                # Metadata already assigned by the parser; ignore child headings embedded in chunks.
                if canonical(explicit)==target: active=True
                elif location_label is None or canonical(location_label)!=target: active=False
                if canonical(explicit)==target or not active: continue
            if active:
                out.append((r,line))
    return out

def section_items(lines,target):
    """Extract explicit list items or project headings; never invent missing titles."""
    by_doc=defaultdict(list)
    for row,line in lines: by_doc[row["document_id"]].append((row,line))
    result=[]
    for items in by_doc.values():
        # Resume project titles are often plain heading lines followed by bullet descriptions.
        paired=[]
        if target=="projects":
            for i,(row,line) in enumerate(items[:-1]):
                if not _BULLET.match(line) and _BULLET.match(items[i+1][1]) and len(line)<=200 and not line.endswith("."):
                    paired.append((row,line.removeprefix("### ").strip()))
        if paired: result.extend(paired);continue
        bullets=[(row,_BULLET.match(line).group(1).strip()) for row,line in items if _BULLET.match(line)]
        if bullets: result.extend(bullets);continue
        # DOCX list styles and plain lists may not contain literal bullet characters.
        result.extend((row,line.removeprefix("### ").strip()) for row,line in items if 0<len(line)<=200 and not line.endswith("."))
    return result
