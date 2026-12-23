import json

import pytest

import score_ai_batch
from app.ai_ml_training import train_logistic_baseline
from test_ai_ml_training import fixture


def _patch_model_loader(monkeypatch):
    model = train_logistic_baseline(fixture())
    monkeypatch.setattr(score_ai_batch, "load_model_artifact_file", lambda _path: model)


def test_cli_emits_aggregate_json_only(tmp_path, monkeypatch, capsys):
    _patch_model_loader(monkeypatch)
    model_path = tmp_path / "model.json"
    model_path.write_text("placeholder", encoding="utf-8")
    input_path = tmp_path / "batch.jsonl"
    input_path.write_text(
        json.dumps({
            "deviation_score": 0.2,
            "corroborating_signal_count": 2,
            "repeated_observations": 3,
            "baseline_sample_count": 20,
        }) + "\n",
        encoding="utf-8",
    )

    assert score_ai_batch.main(["--model", str(model_path), "--input", str(input_path)]) == 0
    output = json.loads(capsys.readouterr().out)
    assert output["sample_count"] == 1
    assert output["operationally_validated"] is False
    assert "interpretation" in output
    assert "sample_id" not in output
    assert "individual_scores" not in output


@pytest.mark.parametrize(
    "line",
    [
        '{"deviation_score":0.2,"deviation_score":0.3}',
        '{"deviation_score":NaN}',
        '{"deviation_score":0.2,"unexpected":"value"}',
    ],
)
def test_cli_rejects_duplicate_nonfinite_and_extra_fields(
    tmp_path, monkeypatch, capsys, line
):
    _patch_model_loader(monkeypatch)
    model_path = tmp_path / "model.json"
    model_path.write_text("placeholder", encoding="utf-8")
    input_path = tmp_path / "batch.jsonl"
    input_path.write_text(line + "\n", encoding="utf-8")

    assert score_ai_batch.main(["--model", str(model_path), "--input", str(input_path)]) == 2
    assert "stopped safely" in capsys.readouterr().err


def test_cli_rejects_input_over_size_limit(tmp_path, monkeypatch, capsys):
    _patch_model_loader(monkeypatch)
    model_path = tmp_path / "model.json"
    model_path.write_text("placeholder", encoding="utf-8")
    input_path = tmp_path / "batch.jsonl"
    input_path.write_bytes(b" " * (score_ai_batch.MAX_INPUT_BYTES + 1))

    assert score_ai_batch.main(["--model", str(model_path), "--input", str(input_path)]) == 2
    assert "5 MiB" in capsys.readouterr().err


def test_cli_rejects_non_finite_threshold(tmp_path, monkeypatch, capsys):
    _patch_model_loader(monkeypatch)
    model_path = tmp_path / "model.json"
    model_path.write_text("placeholder", encoding="utf-8")
    input_path = tmp_path / "batch.jsonl"
    input_path.write_text(
        json.dumps({
            "deviation_score": 0.2,
            "corroborating_signal_count": 2,
            "repeated_observations": 3,
            "baseline_sample_count": 20,
        }) + "\n",
        encoding="utf-8",
    )

    assert score_ai_batch.main([
        "--model", str(model_path), "--input", str(input_path), "--threshold", "nan"
    ]) == 2
    assert "stopped safely" in capsys.readouterr().err


def test_cli_rejects_empty_batch(tmp_path, monkeypatch, capsys):
    _patch_model_loader(monkeypatch)
    model_path = tmp_path / "model.json"
    model_path.write_text("placeholder", encoding="utf-8")
    input_path = tmp_path / "batch.jsonl"
    input_path.write_text("\n\n", encoding="utf-8")

    assert score_ai_batch.main(["--model", str(model_path), "--input", str(input_path)]) == 2
    assert "at least one metadata row" in capsys.readouterr().err

def test_loader_rejects_malformed_json_line(tmp_path):
    input_path = tmp_path / "malformed.jsonl"
    input_path.write_text("{not-json}\n", encoding="utf-8")

    with pytest.raises(ValueError, match="invalid metadata JSON on line 1"):
        list(score_ai_batch._load_rows(input_path))


def test_loader_enforces_configured_line_limit(tmp_path, monkeypatch):
    monkeypatch.setattr(score_ai_batch, "MAX_ROWS", 1)
    input_path = tmp_path / "over-limit.jsonl"
    valid_row = {
        "deviation_score": 0.2,
        "corroborating_signal_count": 2,
        "repeated_observations": 3,
        "baseline_sample_count": 20,
    }
    input_path.write_text(json.dumps(valid_row) + "\nnot-json\n", encoding="utf-8")

    with pytest.raises(ValueError, match="input exceeds the 1-line limit"):
        list(score_ai_batch._load_rows(input_path))

def test_loader_counts_blank_lines_toward_file_line_limit(tmp_path, monkeypatch):
    monkeypatch.setattr(score_ai_batch, "MAX_ROWS", 1)
    input_path = tmp_path / "blank-lines.jsonl"
    input_path.write_text("\n\n", encoding="utf-8")

    with pytest.raises(ValueError, match="input exceeds the 1-line limit"):
        list(score_ai_batch._load_rows(input_path))

def test_cli_rejects_invalid_utf8_input(tmp_path, monkeypatch, capsys):
    _patch_model_loader(monkeypatch)
    model_path = tmp_path / "model.json"
    model_path.write_text("placeholder", encoding="utf-8")
    input_path = tmp_path / "invalid-utf8.jsonl"
    input_path.write_bytes(b"\\xff\\xfe\\xfa")

    assert score_ai_batch.main(["--model", str(model_path), "--input", str(input_path)]) == 2
    assert "stopped safely" in capsys.readouterr().err
