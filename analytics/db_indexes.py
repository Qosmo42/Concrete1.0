"""Transaction indexes. The shipped db.sqlite3 omits them to keep the ZIP small;
they are (re)created automatically after `migrate` / on first start (IF NOT EXISTS, same names Django uses)."""
from django.db import connection

INDEX_SQL = [
    'CREATE INDEX IF NOT EXISTS "analytics_transaction_invoice_no_cbd1cac7" ON "analytics_transaction" ("invoice_no")',
    'CREATE INDEX IF NOT EXISTS "analytics_transaction_stock_code_cda14281" ON "analytics_transaction" ("stock_code")',
    'CREATE INDEX IF NOT EXISTS "analytics_transaction_date_73639593" ON "analytics_transaction" ("date")',
    'CREATE INDEX IF NOT EXISTS "analytics_transaction_customer_id_fb421f3e" ON "analytics_transaction" ("customer_id")',
    'CREATE INDEX IF NOT EXISTS "analytics_transaction_country_55e2f7e4" ON "analytics_transaction" ("country")',
    'CREATE INDEX IF NOT EXISTS "analytics_t_date_dbd28a_idx" ON "analytics_transaction" ("date", "country")',
]


def ensure_indexes(**kwargs):
    with connection.cursor() as cur:
        cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='analytics_transaction'")
        if not cur.fetchone():
            return
        for sql in INDEX_SQL:
            cur.execute(sql)
