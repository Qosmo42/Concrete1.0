"""Reference sector table for the 50 K-means tickers.

NOT part of the original research, which contains no sector data. Sectors follow the
NSE Indices "macro-economic sector / industry" naming used in NIFTY 50 constituent lists
(about 2024). They were transcribed manually for this project. Verify against the
current NSE constituent file before relying on them. A ticker that is not listed here
gets ``None`` (unknown), never a guessed value.
"""
from __future__ import annotations

SOURCE = ("NSE Indices NIFTY 50 constituent industry classification (c. 2024), manually transcribed; "
          "not part of the original research.")

SECTORS: dict[str, str] = {
    "RELIANCE.NS": "Oil, Gas & Consumable Fuels", "HDFCBANK.NS": "Financial Services",
    "ICICIBANK.NS": "Financial Services", "INFY.NS": "Information Technology", "TCS.NS": "Information Technology",
    "HINDUNILVR.NS": "FMCG", "ITC.NS": "FMCG", "SBIN.NS": "Financial Services",
    "BHARTIARTL.NS": "Telecommunication", "KOTAKBANK.NS": "Financial Services", "LT.NS": "Construction",
    "AXISBANK.NS": "Financial Services", "BAJFINANCE.NS": "Financial Services",
    "ASIANPAINT.NS": "Consumer Durables", "MARUTI.NS": "Automobile and Auto Components",
    "HCLTECH.NS": "Information Technology", "SUNPHARMA.NS": "Healthcare", "TITAN.NS": "Consumer Durables",
    "TATAMOTORS.NS": "Automobile and Auto Components", "ULTRACEMCO.NS": "Construction Materials",
    "BAJAJFINSV.NS": "Financial Services", "WIPRO.NS": "Information Technology", "NTPC.NS": "Power",
    "POWERGRID.NS": "Power", "ADANIPORTS.NS": "Services", "JSWSTEEL.NS": "Metals & Mining",
    "TECHM.NS": "Information Technology", "ADANIENT.NS": "Metals & Mining", "TATASTEEL.NS": "Metals & Mining",
    "NESTLEIND.NS": "FMCG", "M&M.NS": "Automobile and Auto Components",
    "ONGC.NS": "Oil, Gas & Consumable Fuels", "GRASIM.NS": "Construction Materials",
    "INDUSINDBK.NS": "Financial Services", "HINDALCO.NS": "Metals & Mining", "CIPLA.NS": "Healthcare",
    "DRREDDY.NS": "Healthcare", "BAJAJ-AUTO.NS": "Automobile and Auto Components",
    "COALINDIA.NS": "Oil, Gas & Consumable Fuels", "EICHERMOT.NS": "Automobile and Auto Components",
    "SBILIFE.NS": "Financial Services", "HDFCLIFE.NS": "Financial Services", "BRITANNIA.NS": "FMCG",
    "TATACONSUM.NS": "FMCG", "APOLLOHOSP.NS": "Healthcare", "HEROMOTOCO.NS": "Automobile and Auto Components",
    "DIVISLAB.NS": "Healthcare", "UPL.NS": "Chemicals", "BPCL.NS": "Oil, Gas & Consumable Fuels",
    "SHREECEM.NS": "Construction Materials",
}


def sector_of(ticker: str) -> str | None:
    return SECTORS.get(ticker)
