"""Deterministic check that rationale numerals are present in decision metrics."""
import re

NUMBER_RE=re.compile(r"(?<![A-Za-z0-9_./-])(?:\$)?-?\d+(?:,\d{3})*(?:\.\d+)?%?(?![A-Za-z0-9_.-])")
DATE_LABEL_RE=re.compile(r"\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\s+\d{1,2}\b",re.I)

def _numbers(value):
    found=[]
    if isinstance(value,bool) or value is None: return found
    if isinstance(value,(int,float)): return [float(value)]
    if isinstance(value,dict):
        for child in value.values(): found.extend(_numbers(child))
    elif isinstance(value,list):
        for child in value: found.extend(_numbers(child))
    return found

def numeric_claim_check(rationale,decision_metrics,tolerance=0.011):
    available=_numbers(decision_metrics); unsupported=[]
    date_spans=[m.span() for m in DATE_LABEL_RE.finditer(rationale or "")]
    for match in NUMBER_RE.finditer(rationale or ""):
        if any(start<=match.start() and match.end()<=end for start,end in date_spans): continue
        token=match.group(0).replace("$","").replace(",","").rstrip("%")
        value=float(token)
        if not any(abs(value-candidate)<=tolerance for candidate in available): unsupported.append(match.group(0))
    return {"supported":not unsupported,"numeric_claims":NUMBER_RE.findall(rationale or ""),"unsupported":unsupported}
