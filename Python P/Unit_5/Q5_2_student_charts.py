# Name: Rajesh Rauta
# Roll No: RU-25-11107
# Unit: 5
# Question: 5.2 - Multi-Chart Student Performance Report
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd

rng = np.random.default_rng(1)
subjects = ["Maths", "Physics", "Chemistry", "English", "Computer"]
df = pd.DataFrame(rng.integers(30, 100, size=(24, 5)), columns=subjects)
df.insert(0, "Student", [f"Student_{i:02d}" for i in range(1, 25)])

df["Total"] = df[subjects].sum(axis=1)
df["Percentage"] = df["Total"] / (len(subjects) * 100) * 100
df["Grade"] = pd.cut(df["Percentage"], bins=[0, 40, 50, 60, 75, 101],
                     labels=["F", "D", "C", "B", "A"], right=False)
avg = df[subjects].mean()
print(df.head(), "\n\nSubject averages:\n", avg.round(2))
grade_counts = df["Grade"].value_counts()
grade_counts = grade_counts[grade_counts > 0]
print("\nGrade distribution:\n", grade_counts)

# (a) Bar chart
fig, ax = plt.subplots(figsize=(8, 5))
colors = ["#e74c3c", "#3498db", "#2ecc71", "#f39c12", "#9b59b6"]
for s, c in zip(subjects, colors):
    bar = ax.bar(s, avg[s], color=c, label=s)
    ax.bar_label(bar, fmt="%.1f", padding=3)
ax.set_title("Average Marks per Subject")
ax.set_xlabel("Subject")
ax.set_ylabel("Average Marks")
ax.set_ylim(0, 100)
ax.grid(axis="y", linestyle="--", alpha=0.6)
ax.legend()
fig.savefig("bar_chart.png", dpi=300, bbox_inches="tight")
plt.close(fig)

# (b) Pie chart with exploded top slice
fig, ax = plt.subplots(figsize=(6, 6))
explode = [0.1 if v == grade_counts.max() else 0 for v in grade_counts]
ax.pie(grade_counts, labels=grade_counts.index, autopct="%1.1f%%", explode=explode,
       startangle=90, shadow=True)
ax.set_title("Grade Distribution")
ax.legend(title="Grade", loc="upper left", bbox_to_anchor=(1, 1))
fig.savefig("pie_chart.png", dpi=300, bbox_inches="tight")
plt.close(fig)

# (c) Histogram
fig, ax = plt.subplots(figsize=(8, 5))
ax.hist(df["Percentage"], bins=8, color="#1abc9c", edgecolor="black", label="Students")
ax.axvline(df["Percentage"].mean(), color="red", linestyle="--", label=f"Mean = {df['Percentage'].mean():.1f}%")
ax.set_title("Distribution of Overall Percentages")
ax.set_xlabel("Percentage")
ax.set_ylabel("Number of Students")
ax.grid(alpha=0.5, linestyle=":")
ax.legend()
fig.savefig("histogram.png", dpi=300, bbox_inches="tight")
plt.close(fig)

print("\nSaved: bar_chart.png, pie_chart.png, histogram.png")
