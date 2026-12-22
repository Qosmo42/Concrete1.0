# Name: Rajesh Rauta
# Roll No: RU-25-11107S
# Unit: 4
# Question: 4.3 - NumPy Numerical Weather/Sales Matrix Analyzer
import numpy as np

rng = np.random.default_rng(42)
flat = rng.uniform(100, 500, 120).round(1)          # 1D array of 120 values
data = flat.reshape(30, 4).copy()                  # 30 days x 4 stores (copy: NaNs below do not touch flat)
weekly = flat.reshape(3, 10, 4)                     # 3 blocks x 10 days x 4 stores
print("Shape:", flat.shape, "->", data.shape, "and", weekly.shape)

# Inject a few invalid values (NaN) to demonstrate cleaning
data[[3, 12, 25], [0, 2, 1]] = np.nan

print("\n--- Statistics (ignoring NaN) ---")
print("Store-wise sum :", np.nansum(data, axis=0).round(1))
print("Store-wise mean:", np.nanmean(data, axis=0).round(2))
print("Store-wise std :", np.nanstd(data, axis=0).round(2))
print("Day-wise sum (first 5):", np.nansum(data, axis=1)[:5].round(1))
print("Best day per store (argmax):", np.nanargmax(data, axis=0))
print("Best store per day (first 5):", np.array([np.nanargmax(r) for r in data[:5]]))

print("\n--- Slicing ---")
print("Block 2, store 3:", weekly[1, :, 2])
print("First 5 days, stores 1-2:\n", data[:5, :2])

# Replace invalid values with masked medians (per store)
masked = np.ma.masked_invalid(data)
medians = np.ma.median(masked, axis=0).data
clean = np.where(np.isnan(data), medians, data)
print("\nInvalid values replaced:", int(np.isnan(data).sum()), "| medians used:", medians.round(2))

# Boolean indexing: outliers above 90th percentile
p90 = np.percentile(clean, 90)
outliers = clean[clean > p90]
print(f"\n90th percentile = {p90:.2f} | outliers ({outliers.size}):", np.sort(outliers))

# Broadcasting
share = clean / clean.sum(axis=1, keepdims=True) * 100   # (30,4) / (30,1)
tax = np.array([1.05, 1.12, 1.18, 1.05])                 # (4,) applied to every row
with_tax = clean * tax
print("\nPercentage share on day 1:", share[0].round(2), "(sum =", share[0].sum().round(2), ")")
print("Day 1 after store-wise tax:", with_tax[0].round(2))
