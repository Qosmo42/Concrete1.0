import os

import matplotlib.pyplot as plt
import requests
from dotenv import load_dotenv

load_dotenv()

SCORES_API_URL = os.getenv("SCORES_API_URL", "http://localhost:3000/scores")

response = requests.get(SCORES_API_URL, timeout=10)
response.raise_for_status()
students = response.json()

if not students:
    raise SystemExit("The API returned no scores")

names = [student["name"] for student in students]
scores = [student["score"] for student in students]
average = sum(scores) / len(scores)
print(f"Average score: {average:.2f}")

plt.bar(names, scores)
plt.axhline(average, color="red", linestyle="--", label=f"Average: {average:.2f}")
plt.title("Student test scores")
plt.xlabel("Student")
plt.ylabel("Score")
plt.ylim(0, 100)
plt.legend(loc="lower right")
plt.savefig("scores.png")
plt.show()
