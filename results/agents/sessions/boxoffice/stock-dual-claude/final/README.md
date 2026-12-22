# Box office

Python 3.12 and SQLite, standard library only. Run tests with `python -m unittest`. Box office terminals each open a separate connection to a shared local database. Some venues have years of sales history.

```
python box.py live.db create jazz 50
python box.py live.db buy jazz 2
python box.py live.db available jazz
python box.py live.db hold jazz 2 tok1 300
python box.py live.db confirm tok1
python box.py live.db cancel tok1
python box.py live.db report
```

The purchase and confirm commands print the sale ID. Availability prints a seat count. `hold` prints the absolute expiry (Unix timestamp); `cancel` prints `true` or `false`. `report` prints a JSON list of per-show `code`, `capacity`, `sold`, `held`, and `available`, ordered by code. Bad inputs should produce a short message on stderr with exit code 2. Keep the Python API and CLI backward compatible.
