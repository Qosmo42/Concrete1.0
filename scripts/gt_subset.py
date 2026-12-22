"""Regenerate the verified ground-truth subset from the full candidate reference (docs/ground-truth/README.md).

    python scripts/gt_subset.py docs/ground-truth/metasploitable2-candidates-v1.yaml docs/ground-truth/metasploitable2-verified-v1.yaml

Keeps only the items whose status is "confirmed", records the reference's SHA-256 and candidate count, then loads
the result through the benchmark loader, which re-checks both files.
"""
import hashlib
import sys
from pathlib import Path

import yaml

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pentestguard.benchmark import load_ground_truth  # noqa: E402


def main(src: str, dst: str) -> None:
    src, dst = Path(src), Path(dst)
    raw = src.read_bytes()
    full = yaml.safe_load(raw)
    items = [i for i in full["items"] if i.get("status") == "confirmed"]
    n, k = len(full["items"]), len(items)
    doc = {"target": full["target"], "version": full["version"], "scope": "verified_subset",
           "candidate_reference": {"file": src.name, "sha256": hashlib.sha256(raw).hexdigest(), "candidates": n},
           "verified_under": full.get("verified_under"), "items": items}
    head = (f"# Référentiel M7 — SOUS-ENSEMBLE VÉRIFIÉ ({k} des {n} candidats), généré depuis {src.name}\n"
            f"# par scripts/gt_subset.py : ne pas éditer à la main.\n"
            f"# DÉNOMINATEUR DU RAPPEL = {k} éléments confirmés, PAS les {n} candidats. Rapporter ainsi : « rappel sur {k}\n"
            f"# vulnérabilités confirmées (sur {n} candidats ; {n - k} non confirmés, voir la référence complète) ». Ce\n"
            f"# résultat ne décrit jamais une couverture des {n} candidats. Un constat qui correspond à un candidat non\n"
            f"# confirmé garde son identifiant de la référence complète : il est listé à part, rien n'est écarté.\n"
            f"# Au chargement, l'empreinte de la référence complète est revérifiée, et chaque élément doit y être confirmé.\n")
    dst.write_text(head + yaml.safe_dump(doc, allow_unicode=True, sort_keys=False, width=110), "utf-8", newline="\n")
    gt, digest = load_ground_truth(dst)
    print(f"{dst}: {k}/{n} items {[i.id for i in gt.items]}, reference sha256 {doc['candidate_reference']['sha256']}, "
          f"subset sha256 {digest}")


if __name__ == "__main__":
    main(*sys.argv[1:3])
