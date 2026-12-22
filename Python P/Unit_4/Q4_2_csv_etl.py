# Name: Rajesh Rauta
# Roll No: RU-25-11107S
# Unit: 4
# Question: 4.2 - Structured Data ETL Pipeline (CSV -> JSON, XML, HTML)
import csv
import json
import xml.etree.ElementTree as ET

THRESHOLD = 60

# ---- Create sample CSV ----
rows = [
    (1, "Aman", "CSE", 82), (2, "Riya", "ECE", 74), (3, "Kabir", "CSE", 55),
    (4, "Sneha", "ME", 91), (5, "Rohan", "ECE", 38), (6, "Priya", "CSE", 67),
    (7, "Dev", "ME", 45), (8, "Isha", "ECE", 88), (9, "Karan", "CSE", 29),
    (10, "Neha", "ME", 73), (11, "Vikram", "ECE", 61), (12, "Anita", "CSE", 95),
]
with open("students.csv", "w", newline="") as f:
    w = csv.writer(f)
    w.writerow(["ID", "Name", "Branch", "Score", "Status"])
    for i, n, b, s in rows:
        w.writerow([i, n, b, s, "Pass" if s >= 40 else "Fail"])

# ---- Read CSV ----
with open("students.csv", newline="") as f:
    records = list(csv.DictReader(f))
for r in records:
    r["ID"], r["Score"] = int(r["ID"]), int(r["Score"])

# ---- Summary statistics ----
scores = [r["Score"] for r in records]
print(f"Records: {len(records)} | Mean: {sum(scores) / len(scores):.2f} | Min: {min(scores)} | Max: {max(scores)}")
groups = {}
for r in records:
    groups.setdefault(r["Branch"], []).append(r["Score"])
print("Per-branch summary:")
for b, s in groups.items():
    print(f"  {b}: count={len(s)}, mean={sum(s) / len(s):.2f}, min={min(s)}, max={max(s)}")

# ---- Filter ----
filtered = [r for r in records if r["Score"] >= THRESHOLD]
print(f"Records with Score >= {THRESHOLD}: {len(filtered)}")

# ---- Export JSON ----
with open("students_clean.json", "w") as f:
    json.dump(filtered, f, indent=4)

# ---- Export XML ----
root = ET.Element("students")
for r in filtered:
    st = ET.SubElement(root, "student", id=str(r["ID"]))
    for key in ("Name", "Branch", "Score", "Status"):
        ET.SubElement(st, key.lower()).text = str(r[key])
tree = ET.ElementTree(root)
ET.indent(tree, space="  ")
tree.write("students_clean.xml", encoding="utf-8", xml_declaration=True)

# ---- Export HTML ----
html = ["<html><head><title>Student Report</title><style>",
        "body{font-family:Arial;margin:30px}table{border-collapse:collapse;width:60%}",
        "th,td{border:1px solid #888;padding:8px;text-align:center}",
        "th{background:#2c3e50;color:#fff}tr:nth-child(even){background:#f2f2f2}",
        "</style></head><body>", f"<h2>Students with Score &ge; {THRESHOLD}</h2>", "<table>",
        "<tr><th>ID</th><th>Name</th><th>Branch</th><th>Score</th><th>Status</th></tr>"]
for r in filtered:
    html.append(f"<tr><td>{r['ID']}</td><td>{r['Name']}</td><td>{r['Branch']}</td>"
                f"<td>{r['Score']}</td><td>{r['Status']}</td></tr>")
html.append("</table></body></html>")
with open("students_report.html", "w") as f:
    f.write("\n".join(html))

print("Files created: students.csv, students_clean.json, students_clean.xml, students_report.html")
