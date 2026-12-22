import pytest

from backend.app.core.exceptions import AppException
from backend.app.services.analytics import normalize, parse_file, profile, validate_sql


def test_normalize():
    assert normalize(["Sales Total", "Sales-Total", "123", ""]) == [
        "sales_total",
        "sales_total_2",
        "c_123",
        "column",
    ]


def test_profile():
    frame, original = parse_file(b"a,b\n1,x\n1,x\n2,\n", ".csv")
    result = profile(frame, original)
    assert result["rows"] == 3
    assert result["missing"] == 1
    assert result["duplicates"] == 1


@pytest.mark.parametrize(
    "sql",
    [
        "DROP TABLE dataset_1",
        "SELECT * FROM dataset_2",
        "SELECT * FROM read_csv('secret.csv')",
        "SELECT * FROM dataset_1; SELECT 1",
        "SELECT * FROM dataset_1 JOIN dataset_2 ON true",
        "SELECT current_setting('home_directory') FROM dataset_1",
    ],
)
def test_reject(sql):
    with pytest.raises(AppException):
        validate_sql(sql, 1)


def test_select():
    assert "LIMIT 501" in validate_sql("SELECT SUM(revenue) FROM dataset_1", 1)
