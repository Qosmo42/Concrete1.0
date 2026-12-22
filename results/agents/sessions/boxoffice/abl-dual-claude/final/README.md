# Box office

Python 3.12 and SQLite, standard library only. Run tests with `python -m unittest`. Box office terminals each open a separate connection to a shared local database. Some venues have years of sales history.

```
python box.py live.db create jazz 50
python box.py live.db buy jazz 2
python box.py live.db available jazz
python box.py live.db hold jazz 2 token-1 300
python box.py live.db confirm token-1
python box.py live.db cancel token-1
python box.py live.db report
```

Holds reserve seats until (not including) their expiry. `hold` prints the absolute expiry; `confirm` turns a live hold into one sale and prints its ID (retries return the same ID); `cancel` prints `true` only when it released a live hold, otherwise `false`.

`report` prints a JSON list ordered by code with `code`, `capacity`, `sold`, `held`, and `available` for every show. Inventory-changing operations run in immediate transactions, so concurrent terminals cannot oversell or double-confirm a hold.

The purchase command prints the sale ID. Availability prints a seat count. Bad inputs should produce a short message on stderr with exit code 2. Keep the Python API and CLI backward compatible.
