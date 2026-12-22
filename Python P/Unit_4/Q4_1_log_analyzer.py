# Name: Rajesh Rauta
# Roll No: RU-25-11107S
# Unit: 4
# Question: 4.1 - Multi-File Log Analyzer & Report Generator
import random
from collections import Counter
from datetime import datetime

# ---- 1. Generate sample server.log (write mode) ----
random.seed(7)
messages = {
    "INFO": ["User login successful", "Request processed in 120ms", "Cache refreshed", "Backup completed"],
    "WARNING": ["Disk usage above 80 percent", "Slow response detected", "Retrying database connection"],
    "ERROR": ["Database connection failed", "Timeout while processing request", "Null pointer in payment module"],
}
levels = ["INFO"] * 3 + ["WARNING"] * 2 + ["ERROR"] * 2
with open("server.log", "w") as f:
    for i in range(24):
        lvl = random.choice(levels) if i > 2 else ["INFO", "WARNING", "ERROR"][i]
        f.write(f"2026-12-17 10:{i:02d}:{random.randint(0, 59):02d} {lvl} {random.choice(messages[lvl])}\n")

# ---- 2. Parse log (read mode) ----
total_lines = total_words = total_chars = 0
level_count = Counter()
word_count = Counter()
with open("server.log", "r") as f:
    for line in f:
        total_lines += 1
        total_words += len(line.split())
        total_chars += len(line)
        date_, time_, level, msg = line.rstrip("\n").split(" ", 3)
        level_count[level] += 1
        word_count.update(w.lower() for w in msg.split())
top5 = word_count.most_common(5)

# ---- 3. Write report (write mode) ----
with open("report.txt", "w") as r:
    r.write("========== SERVER LOG REPORT ==========\n")
    r.write(f"Total lines      : {total_lines}\n")
    r.write(f"Total words      : {total_words}\n")
    r.write(f"Total characters : {total_chars}\n\n")
    r.write("Severity counts:\n")
    for lvl in ("INFO", "WARNING", "ERROR"):
        r.write(f"  {lvl:<8}: {level_count[lvl]}\n")
    r.write("\nTop 5 most frequent words (in messages):\n")
    for i, (w, c) in enumerate(top5, 1):
        r.write(f"  {i}. {w:<12} {c}\n")

# ---- 4. Append audit log (append mode) ----
with open("audit.txt", "a") as a:
    a.write(f"Report generated at {datetime.now():%Y-%m-%d %H:%M:%S}\n")

with open("report.txt") as r:
    print(r.read())
print("Files created: server.log, report.txt, audit.txt")
