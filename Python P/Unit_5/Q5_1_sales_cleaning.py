# Name: Rajesh Rauta
# Roll No: RU-25-11107
# Unit: 5
# Question: 5.1 - End-to-End Sales Data Cleaning & Aggregation
import numpy as np
import pandas as pd

nan = np.nan
df = pd.DataFrame({
    "Order_ID": [f"ORD{n}" for n in range(101, 116)],
    "Date": pd.date_range("2026-11-01", periods=15, freq="2D"),
    "Region": ["North", "South", "East", "West", "North", nan, "East", "South", "West", "North",
               "East", "South", "North", "West", "East"],
    "Category": ["Electronics", "Clothing", "Grocery", "Electronics", "Clothing", "Grocery", nan, "Electronics",
                 "Clothing", "Grocery", "Electronics", nan, "Clothing", "Grocery", "Electronics"],
    "Product": ["Phone", "Jeans", "Rice", "Laptop", "Shirt", "Oil", "Tablet", "Mouse", "Jacket", "Sugar",
                "Camera", "Dress", "Shoes", "Flour", "Speaker"],
    "Units_Sold": [5, 10, 50, 2, 15, nan, 4, 25, 6, 40, 3, 8, nan, 35, 7],
    "Unit_Price": [20000, 1500, 60, 55000, 800, 150, nan, 500, 3000, 45, 30000, 2000, 2500, nan, 4000],
})
df = pd.concat([df, df.iloc[[2, 7]]], ignore_index=True)       # add 2 duplicate rows
print("Raw shape:", df.shape, "| duplicates:", df.duplicated().sum())
print("Missing values:\n", df.isna().sum()[lambda s: s > 0])

# ---- Cleaning ----
df = df.drop_duplicates().reset_index(drop=True)
for col in ("Units_Sold", "Unit_Price"):
    df[col] = df[col].fillna(df[col].median())                  # median for numeric
for col in ("Region", "Category"):
    df[col] = df[col].fillna(df[col].mode()[0])                 # mode for categorical
print("\nAfter cleaning:", df.shape, "| missing:", int(df.isna().sum().sum()))

# ---- Series arithmetic with index alignment ----
df = df.set_index("Order_ID")
df["Total_Sales"] = df["Units_Sold"] * df["Unit_Price"]         # aligned on Order_ID index

# ---- loc / iloc ----
print("\nNorth region sales (loc):\n", df.loc[df["Region"] == "North", ["Product", "Total_Sales"]])
print("\nOrder ORD105 (loc):\n", df.loc["ORD105"])
print("\nFirst 3 rows, first 4 columns (iloc):\n", df.iloc[:3, :4])

# ---- Grouped summaries ----
for key in ("Region", "Category"):
    print(f"\nSales by {key}:\n", df.groupby(key)["Total_Sales"].agg(["sum", "mean", "count"]).round(2))
print("\nDescribe:\n", df.describe().round(2))
