import pandas as pd

file_path = "data/raw/household_power_consumption.txt"

df = pd.read_csv(
    file_path,
    sep=";",
    nrows=5
)

print(df)
print("\nColumns:")
print(df.columns.tolist())

print("\nDataset loaded successfully!")