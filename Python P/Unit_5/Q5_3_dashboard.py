# Name: Rajesh Rauta
# Roll No: RU-25-11107
# Unit: 5
# Question: 5.3 - Executive Business Analytics Dashboard
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.ticker import FuncFormatter

months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
revenue = np.array([120, 135, 150, 145, 170, 185, 175, 190, 210, 220, 240, 260]) * 1000
expenses = np.array([90, 95, 105, 110, 115, 125, 120, 130, 140, 145, 155, 165]) * 1000
profit = revenue - expenses
ad_spend = np.array([8, 9, 11, 10, 13, 15, 14, 16, 18, 19, 21, 23]) * 1000
categories = ["Electronics", "Clothing", "Grocery", "Books", "Toys"]
cat_sales = [520, 340, 410, 150, 220]                      # in thousands
order_values = np.random.default_rng(3).normal(1500, 400, 300).clip(200)

plt.style.use("seaborn-v0_8-whitegrid")
fig, axes = plt.subplots(2, 2, figsize=(14, 10))
k = FuncFormatter(lambda x, _: f"{x / 1000:.0f}K")

ax = axes[0, 0]                                             # (1) Line plot
ax.plot(months, revenue, marker="o", color="#2980b9", label="Revenue")
ax.plot(months, expenses, marker="s", color="#c0392b", label="Expenses")
ax.set_title("Monthly Revenue vs Expenses")
ax.set_xlabel("Month")
ax.set_ylabel("Amount (Rs.)")
ax.yaxis.set_major_formatter(k)
ax.legend()

ax = axes[0, 1]                                             # (2) Scatter plot
sc = ax.scatter(ad_spend, profit, c=range(12), cmap="viridis", s=80, edgecolor="black", label="Month")
ax.set_title("Ad Spend vs Profit")
ax.set_xlabel("Ad Spend (Rs.)")
ax.set_ylabel("Profit (Rs.)")
ax.xaxis.set_major_formatter(k)
ax.yaxis.set_major_formatter(k)
ax.legend(loc="lower right")

ax = axes[1, 0]                                             # (3) Bar chart
bars = ax.bar(categories, cat_sales, color=["#e67e22", "#16a085", "#8e44ad", "#2c3e50", "#d35400"],
              label="Sales (K)")
ax.bar_label(bars, padding=3)
ax.set_ylim(0, 600)
ax.set_title("Category-wise Sales")
ax.set_xlabel("Category")
ax.set_ylabel("Sales (Rs. thousands)")
ax.legend()

ax = axes[1, 1]                                             # (4) Histogram
ax.hist(order_values, bins=15, color="#27ae60", edgecolor="black", label="Orders")
ax.set_title("Order Value Distribution")
ax.set_xlabel("Order Value (Rs.)")
ax.set_ylabel("Frequency")
ax.legend()

fig.suptitle("Executive Business Analytics Dashboard", fontsize=18, fontweight="bold")
fig.tight_layout(rect=[0, 0, 1, 0.96])
fig.savefig("dashboard.png", dpi=200)
print("Saved: dashboard.png")
