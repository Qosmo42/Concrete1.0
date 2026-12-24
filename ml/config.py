"""Central configuration for the ML pipeline (no Django dependency)."""
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
ARTIFACT_DIR = BASE_DIR / "artifacts"
MODEL_DIR = ARTIFACT_DIR / "models"

RANDOM_STATE = 42

# ---- Data cleaning -------------------------------------------------------
# Stock codes that are not merchandise (postage, fees, manual adjustments ...).
NON_PRODUCT_CODES = {
    "POST", "DOT", "M", "C2", "D", "S", "BANK CHARGES", "AMAZONFEE",
    "CRUK", "PADS", "B", "CARRIAGE",
}
NON_PRODUCT_PREFIXES = ("GIFT_", "TEST")

# Accepted column-name synonyms -> canonical names
COLUMN_SYNONYMS = {
    "invoiceno": "InvoiceNo", "invoice": "InvoiceNo", "invoice_no": "InvoiceNo",
    "stockcode": "StockCode", "stock_code": "StockCode",
    "description": "Description",
    "quantity": "Quantity", "qty": "Quantity",
    "invoicedate": "InvoiceDate", "invoice_date": "InvoiceDate",
    "unitprice": "UnitPrice", "unit_price": "UnitPrice", "price": "UnitPrice",
    "customerid": "CustomerID", "customer_id": "CustomerID", "customer id": "CustomerID",
    "country": "Country",
}
REQUIRED_COLUMNS = ["InvoiceNo", "StockCode", "Quantity", "InvoiceDate", "UnitPrice"]

# ---- Forecasting ---------------------------------------------------------
TRAIN_FRAC = 0.70
VAL_FRAC = 0.15           # test = remainder (chronological, never shuffled)
LSTM_WINDOW = 14
LEVEL_WINDOW = 12         # trailing trading days used as the "level" normaliser
BACKTEST_HORIZON = 14     # recursive multi-step back-test horizon (trading days)
FORECAST_LAGS = [1, 2, 3, 6, 12]
ROLL_WINDOWS = [3, 6, 24]

# ---- Customer revenue prediction ----------------------------------------
CUSTOMER_HORIZON_DAYS = 90
CUSTOMER_CUTOFF_STEP_DAYS = 30
CUSTOMER_MIN_HISTORY_DAYS = 30

# ---- Segmentation / anomalies -------------------------------------------
KMEANS_K_RANGE = range(2, 9)
KMEANS_PREFERRED_RANGE = range(3, 8)   # interpretable numbers of segments
DAILY_ANOMALY_CONTAMINATION = 0.04
INVOICE_ANOMALY_CONTAMINATION = 0.005
