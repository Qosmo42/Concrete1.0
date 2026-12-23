from html import escape


def certificate(report):
    def value(x):
        return escape(str(round(x, 3) if type(x) == float else x if x is not None else "Not evaluated"))

    pairs = [
        ("Dataset", report["dataset_name"]),
        ("Run ID", report["run_id"]),
        ("UTC", report["created_at"]),
        ("Validation outcome", report["status"]),
        ("Total records", report["row_count"]),
        ("Clean records", report["clean_row_count"]),
        ("Quarantined records", report["quarantined_row_count"]),
        ("Score", report["quality_score"]),
        ("Band", report["band"]),
        *report["dimensions"].items(),
        ("Schema version", report["schema_version"]),
        ("Rule version", report["rule_version"]),
        ("Passed rules", report["rules_passed"]),
        ("Failed rules", report["rules_failed"]),
        ("Potential anomalies", report["anomaly_count"]),
    ]
    rows = "".join(f"<tr><th>{value(k)}</th><td>{value(v)}</td></tr>" for k, v in pairs)
    return (
        """<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'"><title>DataGuard AI · Quality certificate</title><style>body{background:#060714;color:#e5e9ff;font:17px system-ui;margin:6vh auto;max-width:780px;padding:2em;border-top:4px solid #00f5ff}b,td{color:#00f5ff}h1{color:#ff66ed}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:9px;border-bottom:1px solid #36426a;overflow-wrap:anywhere}td{font-family:monospace}@media print{*{background:white!important;color:black!important}}</style><b>DATAGUARD AI</b><h1>Data quality certificate</h1><table>"""
        + rows
        + "</table><p>Educational summary for the selected rules. This is neither accreditation nor a guarantee of error-free data.</p></html>"
    ).encode()
