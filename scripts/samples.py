"""Synthetic examples only."""

from pathlib import Path
import pandas as pd

out = Path("backend/sample_data")
out.mkdir(parents=True, exist_ok=True)
df = pd.DataFrame(
    [
        dict(
            id=i,
            email=f"customer{i}@example.invalid",
            amount=75 + i % 23,
            market=["West", "East", "South"][i % 3],
        )
        for i in range(1, 121)
    ]
)
df.to_csv(out / "sales_clean.csv", index=False)
df.loc[119, "id"] = 1
df.loc[22, "email"] = "missing-domain"
df.loc[38, "amount"] = 900
df.loc[61, "amount"] = -20
df.loc[112, "amount"] = 160
df.to_csv(out / "sales_with_anomalies.csv", index=False)
df["channel"] = "Web"
df.loc[:60, "amount"] += 31
df.to_csv(out / "sales_later.csv", index=False)
df.to_json(out / "orders_sample.jsonl", orient="records", lines=True)
df.to_json(out / "customers_sample.json", orient="records")
df.to_parquet(out / "orders.parquet", index=False, row_group_size=32)
df.to_excel(out / "orders.xlsx", index=False, engine="openpyxl")
