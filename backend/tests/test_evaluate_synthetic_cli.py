import json

from evaluate_synthetic import main


def test_cli_writes_valid_reproducible_json_report(tmp_path, capsys):
    output = tmp_path / "synthetic-evaluation.json"
    args = [
        "--benign-count", "12",
        "--anomalous-count", "12",
        "--seed", "77",
        "--threshold", "0.35",
        "--output", str(output),
    ]

    assert main(args) == 0
    first_bytes = output.read_bytes()
    first = json.loads(first_bytes)
    assert first_bytes.endswith(b"\n")
    assert first["dataset"]["sample_count"] == 24
    assert first["dataset"]["kind"] == "generated_synthetic_only"
    assert first["operationally_validated"] is False
    assert "not_real_world_detection_accuracy" in first["limitations"]

    assert main(args) == 0
    assert output.read_bytes() == first_bytes
    assert "synthetic fixtures only" in capsys.readouterr().out


def test_cli_rejects_invalid_counts_without_creating_report(tmp_path, capsys):
    output = tmp_path / "invalid.json"
    result = main(["--benign-count", "0", "--output", str(output)])

    assert result == 2
    assert not output.exists()
    assert "stopped safely" in capsys.readouterr().err
