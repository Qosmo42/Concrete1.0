"""The whole weekly loop: refresh data -> extract -> backtest -> seal new -> score all -> publish -> verify."""
import datetime as dt, sys
from . import bootstrap, extract, fetch, ledger, score, seal, site, validate


def main(skip_fetch=False):
    today = dt.date.today().isoformat()
    bootstrap.mesh()
    bootstrap.rxnorm()
    if not skip_fetch:
        fetch.fetch_studies()
        fetch.fetch_conditions()
    extract.main()
    validate.main()
    seal.main(today)
    score.main()
    site.main()
    print("ledger OK: %d batches, %d hypotheses, head %s" % ledger.verify())


if __name__ == "__main__":
    main(skip_fetch="--skip-fetch" in sys.argv)
