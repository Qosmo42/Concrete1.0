import argparse
import logging
from pathlib import Path

from src.config import ROOT
from src.database import initialize
from src.generate_data import generate
from src.pipeline import report, run


def main() -> None:
    parser = argparse.ArgumentParser(description="Indian e-commerce ETL")
    parser.add_argument("command", choices=["generate", "init-db", "run", "report", "all"])
    parser.add_argument("--input", type=Path, default=ROOT / "data/raw")
    for name, default in (("customers", 10000), ("products", 1000), ("orders", 100000), ("seed", 42)):
        parser.add_argument(f"--{name}", type=int, default=default)
    args = parser.parse_args()
    (ROOT / "logs").mkdir(exist_ok=True)
    logging.basicConfig(filename=ROOT / "logs/pipeline.jsonl", level=logging.INFO, format="%(message)s")
    if args.command in {"generate", "all"}:
        generate(args.input, args.customers, args.products, args.orders, args.seed)
    if args.command in {"init-db", "all"}:
        initialize()
    if args.command in {"run", "all"}:
        print(run(args.input))
    if args.command in {"report", "run", "all"}:
        report()


if __name__ == "__main__":
    main()
