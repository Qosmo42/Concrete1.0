#!/usr/bin/env python3
"""Measure Clover line coverage without imposing an unapproved threshold."""
import json
import sys
import xml.etree.ElementTree as ET

root = ET.parse(sys.argv[1]).getroot()
metrics = root.find("./project/metrics")
if metrics is None:
    sys.exit("Clover project metrics missing")
covered = int(metrics.attrib["coveredstatements"])
total = int(metrics.attrib["statements"])
if total <= 0:
    sys.exit("No coverable statements measured")
result = {"covered_lines": covered, "total_lines": total,
          "line_coverage_percent": round(100 * covered / total, 2),
          "threshold": None, "threshold_status": "PENDING_OPERATOR_APPROVAL"}
with open(sys.argv[2], "w", encoding="utf-8") as output:
    json.dump(result, output, indent=2)
    output.write("\n")
print(json.dumps(result))
