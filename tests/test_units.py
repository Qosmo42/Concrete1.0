import os as _os
ROOT = _os.path.dirname(_os.path.dirname(_os.path.abspath(__file__)))
import importlib.machinery, importlib.util, json, os, sys, datetime as dt
loader = importlib.machinery.SourceFileLoader("scrub", os.path.join(ROOT, "overlay/usr/local/bin/scrub"))
spec = importlib.util.spec_from_loader("scrub", loader); m = importlib.util.module_from_spec(spec); loader.exec_module(m)

# --- hdparm -I security parsing against real-format output samples
SAMPLE = """
/dev/sda:

ATA device, with non-removable media
\tModel Number:       Samsung SSD 860 EVO 500GB
\tSerial Number:      S3Z2NB0K123456A
Security: 
\tMaster password revision code = 65534
\t\tsupported
\tnot\tenabled
\tnot\tlocked
\tnot\tfrozen
\tnot\texpired: security count
\t\tsupported: enhanced erase
\t2min for SECURITY ERASE UNIT. 2min for ENHANCED SECURITY ERASE UNIT.
Logical Unit WWN Device Identifier: 5002538e40123456
"""
r = m.parse_hdparm_security(SAMPLE)
assert r["supported"] and r["enhanced"] and r["enabled"] is False and r["locked"] is False and r["frozen"] is False, r
assert r["erase_min"] == 2 and r["enh_erase_min"] == 2, r
FROZEN = SAMPLE.replace("\tnot\tfrozen", "\t\tfrozen")
assert m.parse_hdparm_security(FROZEN)["frozen"] is True
ENABLED = SAMPLE.replace("\tnot\tenabled", "\t\tenabled").replace("\tnot\tlocked", "\t\tlocked")
e = m.parse_hdparm_security(ENABLED); assert e["enabled"] and e["locked"]
assert m.parse_hdparm_security("no security here")["present"] is False
print("hdparm parse OK")

# --- NVMe LBAF index
assert m.nvme_lbaf_index({"flbas": 0}) == 0 and m.nvme_lbaf_index({"flbas": 3}) == 3
assert m.nvme_lbaf_index({"flbas": 0x23}) == 3 + 16 and m.nvme_lbaf_index({"flbas": "0x1"}) == 1
print("lbaf OK")

# --- make inference
for model, fam, vid, want in [("Samsung SSD 860 EVO 500GB", "", 0, "Samsung"), ("CT500MX500SSD1", "", 0, "Crucial"),
                              ("KINGSTON SA400S37240G", "", 0, "Kingston"), ("WDC WDS500G2B0A", "", 0, "Western Digital"),
                              ("SAMSUNG MZVLB512HBJQ-000L7", "", 0x144d, "Samsung"), ("INTEL SSDPEKKW512G8", "", 0x8086, "Intel"),
                              ("XYZ-1234", "", 0, "Not reported"), ("XYZ", "SanDisk based SSDs", 0, "SanDisk")]:
    got = m.infer_make(model, fam, vid); assert want in got, (model, got); print("  make:", model, "->", got)
print("make OK")
