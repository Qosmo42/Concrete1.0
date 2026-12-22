"""python3 count.py PATH_TO_UD > matches.csv"""
import csv
import sys
from pathlib import Path

if len(sys.argv) != 2:
    raise SystemExit("Использование: python3 count.py каталог_UD")
paths = [Path(sys.argv[1]) / f"orv_birchbark-ud-{part}.conllu" for part in ("dev", "test", "train")]
for path in paths:
    if not path.is_file() or not path.stat().st_size:
        raise SystemExit(f"Нет файла или он пуст: {path}")

writer = csv.writer(sys.stdout, lineterminator="\n")
writer.writerow(["split", "sent_id", "imperatives", "mi", "mi_restored"])
for path in paths:
    for block in path.read_text(encoding="utf8").split("\n\n"):
        lines = block.splitlines()
        words = [line.split("\t") for line in lines if line.split("\t")[0].isdigit()]
        hits = sum(w[2] == "прислати" and "Mood=Imp" in w[5].split("|") for w in words)
        if hits:
            sid = next(line[12:] for line in lines if line.startswith("# sent_id = "))
            forms = {w[1] for w in words}
            restored = {form.replace("[", "").replace("]", "") for form in forms}
            writer.writerow([path.stem.split("-")[-1], sid, hits, int("ми" in forms), int("ми" in restored)])
