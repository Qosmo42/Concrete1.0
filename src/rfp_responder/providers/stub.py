"""Deterministic offline provider.

The stub does not read the natural-language prompt. It reads the structured
``payload`` that every agent attaches to its request and behaves like a
careful but imperfect extractive model:

* ``plan``: one search query per requirement (the requirement text itself).
* ``draft_section``: picks the evidence sentences that best match each
  requirement, cites the chunk they came from, and infers a stance from
  limitation phrases ("does not currently offer", "planned for").
* ``executive_summary``: lifts one cited statement per section.
* ``judge_support``: a strict lexical entailment check.

On a first draft (revision 0) it deliberately makes the mistakes real models
make, so the lead's critique and revise loop is exercised offline:

* every section gets an uncited marketing sentence;
* every second section cites the wrong chunk for one statement;
* every third section skips its last requirement.

Revisions do not inject flaws, so the loop converges. Everything is a pure
function of the payload, so runs are reproducible.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import time

from ..text import (
    LIMITATION_RE,
    REQUIREMENT_NOISE,
    ROADMAP_RE,
    content_tokens,
    lexical_support,
    sentences,
    tokens,
)
from .base import LLMRequest, LLMResponse, Provider

FLUFF = "Nimbus Compute is the most trusted AI infrastructure provider for regulated industries."
MATCH_THRESHOLD = 0.34
_NEGATIONS = {"not", "no", "never", "cannot", "without"}


class StubProvider(Provider):
    name = "stub"

    def __init__(
        self,
        model: str = "stub-extractive-v1",
        latency_scale: float = 0.0,
        inject_flaws: bool = True,
    ):
        super().__init__(model)
        self.latency_scale = latency_scale
        self.inject_flaws = inject_flaws

    async def complete(self, request: LLMRequest) -> LLMResponse:
        started = time.perf_counter()
        if self.latency_scale > 0:
            digest = hashlib.sha256((request.task + request.user).encode()).digest()
            await asyncio.sleep((0.04 + (digest[0] / 255) * 0.16) * self.latency_scale)
        handler = getattr(self, f"_{request.task}", None)
        if handler is None:
            raise ValueError(f"Stub provider has no handler for task {request.task!r}")
        result = handler(request.payload)
        return self._response(json.dumps(result), started)

    # ------------------------------------------------------------------ tasks

    def _plan(self, payload: dict) -> dict:
        return {
            "sections": [
                {
                    "section_id": s["section_id"],
                    "guidance": "Answer each requirement directly, lead with the compliance "
                    "position, and cite a knowledge-base chunk for every statement.",
                    "queries": {r["id"]: [r["text"]] for r in s["requirements"]},
                }
                for s in payload["sections"]
            ]
        }

    def _draft_section(self, payload: dict) -> dict:
        evidence: dict[str, dict] = payload["evidence"]
        answers = []
        for req in payload["requirements"]:
            answers.append(
                self._answer(req, payload["evidence_by_requirement"].get(req["id"], []), evidence)
            )
        if self.inject_flaws and payload.get("revision", 0) == 0:
            self._inject_flaws(answers, evidence, payload.get("section_index", 0))
        return {"answers": answers}

    def _answer(self, req: dict, chunk_ids: list[str], evidence: dict[str, dict]) -> dict:
        wanted = set(content_tokens(req["text"], REQUIREMENT_NOISE))
        candidates: list[tuple[float, int, int, str, str, set[str]]] = []
        for rank, cid in enumerate(chunk_ids):
            ev = evidence[cid]
            for sent in sentences(ev["text"]):
                hit = wanted & set(content_tokens(sent, REQUIREMENT_NOISE))
                score = len(hit) / len(wanted) if wanted else 0.0
                candidates.append((score, ev["authority"], -rank, sent, cid, hit))
        candidates.sort(key=lambda x: (x[0], x[1], x[2]), reverse=True)
        if not candidates or candidates[0][0] < MATCH_THRESHOLD:
            return {"requirement_id": req["id"], "stance": "no_evidence", "statements": []}

        # Greedy coverage: the best sentence first, then sentences that cover
        # parts of the requirement not yet addressed ("SSO *and* RBAC").
        _, _, _, top, top_cid, covered = candidates[0]
        stance = _stance(top)
        statements = [{"text": top, "citations": [top_cid]}]
        covered = set(covered)
        for score, _, neg_rank, sent, cid, hit in candidates[1:]:
            if len(statements) >= 3 or score < 0.2 or _stance(sent) != stance:
                continue
            if -neg_rank > 1:  # extras only from the requirement's top two chunks
                continue
            new = hit - covered
            # Like a hurried writer, also grab a sentence that echoes a figure
            # quoted in the requirement, even from an older past response.
            enough = len(new) >= 2 or (len(new) == 1 and cid == top_cid)
            if enough or any(c.isdigit() for tok in new for c in tok):
                statements.append({"text": sent, "citations": [cid]})
                covered |= hit
        return {"requirement_id": req["id"], "stance": stance, "statements": statements}

    @staticmethod
    def _inject_flaws(answers: list[dict], evidence: dict[str, dict], section_index: int) -> None:
        answered = [a for a in answers if a["statements"]]
        if answered:
            answered[0]["statements"].append({"text": FLUFF, "citations": []})
        if section_index % 2 == 1:
            for a in answered:
                stmt = a["statements"][0]
                wrong = next(
                    (
                        cid
                        for cid, ev in sorted(evidence.items())
                        if lexical_support(stmt["text"], ev["text"]) < 0.3
                    ),
                    None,
                )
                if wrong and stmt["citations"]:
                    stmt["citations"] = [wrong]
                    break
        if section_index % 3 == 2 and len(answers) > 1:
            answers.pop()

    def _executive_summary(self, payload: dict) -> dict:
        highlights = []
        for section in payload["sections"]:
            for ans in section["answers"]:
                if ans["status"] == "comply" and ans["statements"]:
                    highlights.append(ans["statements"][0])
                    break
        return {"highlights": highlights[:5]}

    def _judge_support(self, payload: dict) -> dict:
        claim, passage = payload["claim"], payload["passage"]
        best = max((lexical_support(claim, s) for s in sentences(passage)), default=0.0)
        best = max(best, lexical_support(claim, passage))
        claim_neg = bool(_NEGATIONS & set(tokens(claim)))
        passage_neg = bool(_NEGATIONS & set(tokens(passage)))
        supported = best >= 0.7 and (passage_neg or not claim_neg)
        return {"supported": supported, "reason": f"lexical support {best:.2f}"}


def _stance(sentence: str) -> str:
    if LIMITATION_RE.search(sentence):
        return "non_comply"
    if ROADMAP_RE.search(sentence):
        return "partial"
    return "comply"
