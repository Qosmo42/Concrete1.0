# Box office

Python 3.12 and SQLite, standard library only. Run tests with `python -m unittest`. Box office terminals each open a separate connection to a shared local database. Some venues have years of sales history.

```
python box.py live.db create jazz 50
python box.py live.db buy jazz 2
python box.py live.db available jazz
```

The purchase command prints the sale ID. Availability prints a seat count. Bad inputs should produce a short message on stderr with exit code 2. Keep the Python API and CLI backward compatible.
