"""Inspect sharing metadata and publish revision-safe Word review copies."""

import shutil
from pathlib import Path
from zipfile import ZipFile

from .artifacts import RevisionConflict, output
from .document import objects, revision
from .native import compare_documents, finish_review
from .wordml import load_doc


def sharing_inventory(path: Path):
    """Report risk indicators without copying field values or external targets."""
    version = revision(path)
    doc = load_doc(path)
    core = doc.core_properties
    fields = (
        "author",
        "last_modified_by",
        "title",
        "subject",
        "keywords",
        "comments",
        "category",
        "identifier",
    )
    with ZipFile(path) as archive:
        parts = [n.casefold() for n in archive.namelist()]
    result = dict(
        revision=version,
        properties=[name for name in fields if getattr(core, name)],
        review=objects(doc),
        external_links=sum(rel.is_external for rel in doc.part.package.iter_rels()),
        hidden_runs=len(doc._element.xpath(".//w:r[w:rPr/w:vanish]")),
        custom_metadata="docprops/custom.xml" in parts,
        custom_xml=sum(name.startswith("customxml/") and name.endswith(".xml") for name in parts),
        embeddings=sum(name.startswith("word/embeddings/") for name in parts),
    )
    if revision(path) != version:
        raise RevisionConflict("Document changed during inspection")
    return result


def compare_word(path: Path, baseline: Path, dest: Path, author: str):
    if not author.strip():
        raise ValueError("Provide a revision author")
    a, b = revision(path), revision(baseline)
    load_doc(path)
    load_doc(baseline)
    with output(dest, ".docx") as candidate:
        compare_documents(baseline, path, candidate, author)
        inventory = objects(load_doc(candidate))
        if revision(path) != a or revision(baseline) != b:
            raise RevisionConflict("Input changed during comparison")
    return dict(
        document=str(dest),
        revision=revision(dest),
        source_revision=a,
        baseline_revision=b,
        objects=inventory,
    )


def resolve_word(
    path: Path, dest: Path, expected: str, decision: str, remove_comments: bool, *, preview=True
):
    if decision not in {"keep", "accept", "reject"} or (decision == "keep" and not remove_comments):
        raise ValueError("Choose a revision decision or comment removal")
    if revision(path) != expected:
        raise RevisionConflict("Document changed. Inspect it again.")
    before = objects(load_doc(path))
    result = dict(
        source_revision=expected,
        decision=decision,
        remove_comments=remove_comments,
        objects_before=before,
        preview=preview,
    )
    if not preview:
        with output(dest, ".docx") as candidate:
            shutil.copyfile(path, candidate)
            finish_review(candidate, decision, remove_comments)
            result["objects_after"] = objects(load_doc(candidate))
            if revision(path) != expected:
                raise RevisionConflict("Source changed during review")
        result.update(document=str(dest), revision=revision(dest))
    return result
