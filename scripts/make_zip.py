"""Build clean code.zip with the implementation and reports, excluding inputs/runtime state."""
from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
CODE=Path(__file__).resolve().parents[1]; DEST=CODE.parent/"code.zip"
EXCLUDED={".venv",".cache","__pycache__",".pytest_cache","node_modules","dataset","data","traces","agent-trace","agent_trace","pilot_traces"}
EXCLUDED_FILES={".env","responses.sqlite","pilot_output.csv","sample_predictions.csv","tuning_predictions.csv","tuning_predictions_v3.csv","heldout_predictions.csv","constraint_extractions.json","tuning_diff.md","heldout_diff.md"}
def main():
    with ZipFile(DEST,"w",ZIP_DEFLATED) as z:
        for p in CODE.rglob("*"):
            if p.is_file() and not any(part in EXCLUDED for part in p.relative_to(CODE).parts) and p.name not in EXCLUDED_FILES and not p.name.startswith("evidence_refs_diff_") and not p.suffix==".pyc":
                z.write(p,p.relative_to(CODE).as_posix())
    print(f"Created {DEST}")
if __name__=="__main__": main()
