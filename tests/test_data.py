import json

import pytest

from specforge import data as D


def write(tmp_path, name, rows):
    p = tmp_path / name
    p.write_text("\n".join(json.dumps(r, ensure_ascii=False) for r in rows), encoding="utf-8")
    return str(p)


def test_alpaca_with_input(tmp_path):
    p = write(tmp_path, "a.jsonl", [{"instruction": "Classify", "input": "text", "output": "x"}])
    ex, rep = D.prepare_dataset(p)
    assert ex[0]["messages"] == [
        {"role": "user", "content": "Classify\n\ntext"},
        {"role": "assistant", "content": "x"},
    ]
    assert rep.kept == 1


def test_system_prompt_added_once(tmp_path):
    p = write(tmp_path, "a.jsonl", [{"messages": [{"role": "system", "content": "own"},
                                                   {"role": "user", "content": "q"},
                                                   {"role": "assistant", "content": "a"}]},
                                     {"prompt": "q2", "completion": "a2"}])
    ex, _ = D.prepare_dataset(p, system_prompt="global")
    assert ex[0]["messages"][0]["content"] == "own"
    assert ex[1]["messages"][0] == {"role": "system", "content": "global"}


def test_sharegpt(tmp_path):
    p = write(tmp_path, "s.jsonl", [{"conversations": [{"from": "human", "value": "hi"}, {"from": "gpt", "value": "yo"}]}])
    ex, _ = D.prepare_dataset(p)
    assert [m["role"] for m in ex[0]["messages"]] == ["user", "assistant"]


def test_cleaning(tmp_path):
    rows = [{"question": "q", "answer": "a"}] * 3 + [{"question": "q", "answer": ""}, {"foo": 1}]
    ex, rep = D.prepare_dataset(write(tmp_path, "c.jsonl", rows))
    assert rep.kept == 1 and rep.dropped_duplicates == 2 and rep.dropped_empty == 1 and rep.dropped_invalid == 1


def test_csv_and_custom_columns(tmp_path):
    p = tmp_path / "d.csv"
    p.write_text("ticket,label\nhello,greet\n", encoding="utf-8")
    ex, _ = D.prepare_dataset(str(p), prompt_col="ticket", response_col="label")
    assert ex[0]["messages"][1]["content"] == "greet"


def test_text_corpus(tmp_path):
    p = tmp_path / "t.txt"
    p.write_text("para one\n\npara two\n", encoding="utf-8")
    ex, _ = D.prepare_dataset(str(p))
    assert ex == [{"text": "para one"}, {"text": "para two"}]


def test_unrecognized_raises(tmp_path):
    with pytest.raises(D.DataError):
        D.prepare_dataset(write(tmp_path, "x.jsonl", [{"foo": 1}]))


def test_split_never_empty_train():
    ex = [{"text": str(i)} for i in range(5)]
    tr, ev = D.train_eval_split(ex, 0.5)
    assert len(tr) >= 1 and len(ev) >= 1 and len(tr) + len(ev) == 5


def test_examples_dir_parses():
    for f in ["examples/support_tickets.jsonl", "examples/chat_format.jsonl", "examples/qa.csv"]:
        ex, rep = D.prepare_dataset(f)
        assert rep.kept > 0
