import pandas as pd
import numpy as np
import time

url = "https://raw.githubusercontent.com/mwaskom/seaborn-data/master/titanic.csv"
df = pd.read_csv(url)
print("ORIGINAL DATA")
print(df.head())
print("\nDataset Shape:")
print(df.shape)
print("\nData Types:")
print(df.dtypes)
print("\nMissing Values:")
print(df.isnull().sum())
print("\nDuplicate Rows:")
print(df.duplicated().sum())
df = df.drop_duplicates()
df["age"] = pd.to_numeric(df["age"], errors="coerce")
df["fare"] = pd.to_numeric(df["fare"], errors="coerce")
df["age"] = df["age"].fillna(df["age"].median())
df["fare"] = df["fare"].fillna(df["fare"].median())
df["embarked"] = df["embarked"].fillna(df["embarked"].mode()[0])
df = df[["survived", "pclass", "sex", "age", "fare", "embarked"]].copy()
print("\nCLEANED DATA")
print(df.head())
print("\nMissing Values After Cleaning:")
print(df.isnull().sum())
filtered = df[df["age"] > 30]
print("\nPassengers Older Than 30:")
print(filtered.head())
sorted_data = df.sort_values(by="fare", ascending=False)

print("\nHighest Fares:")
print(sorted_data.head())

summary = df.groupby("pclass").agg(
    passenger_count=("survived", "count"),
    average_age=("age", "mean"),
    average_fare=("fare", "mean"),
    survival_rate=("survived", "mean")
)

print("\nCLASS-WISE SUMMARY")
print(summary.round(2))

# 9. NumPy vectorised calculation
fares = df["fare"].to_numpy()

start = time.perf_counter()
numpy_result = fares * 1.10
numpy_time = time.perf_counter() - start

fare_list = fares.tolist()

start = time.perf_counter()
loop_result = []
for fare in fare_list:
    loop_result.append(fare * 1.10)
loop_time = time.perf_counter() - start
print("\nPERFORMANCE COMPARISON")
print("NumPy time:", numpy_time, "seconds")
print("Python loop time:", loop_time, "seconds")
print("Results match:", np.allclose(numpy_result, loop_result))

df.to_csv("cleaned_titanic.csv", index=False)
summary.to_csv("class_summary.csv")

print("\nFiles saved successfully!")
