
"""Тесты методов класса DBManager."""

from unittest.mock import MagicMock

import pytest

from src.db_manager import DBManager


@pytest.fixture
def manager(monkeypatch):
    """Создает DBManager с имитацией подключения к PostgreSQL."""
    connection = MagicMock()
    cursor = MagicMock()

    connection.cursor.return_value.__enter__.return_value = cursor

    monkeypatch.setattr(
        "src.db_manager.psycopg2.connect",
        lambda **kwargs: connection,
    )

    db_manager = DBManager()

    return db_manager, connection, cursor


def test_get_countries_and_aeroplanes_count(manager):
    """Проверяет получение стран и количества самолетов."""
    db_manager, _, cursor = manager
    cursor.fetchall.return_value = []

    result = db_manager.get_countries_and_aeroplanes_count()

    assert result == []
    assert cursor.execute.called
    assert "LEFT JOIN" in cursor.execute.call_args[0][0]


def test_get_all_aeroplanes(manager):
    """Проверяет получение всех воздушных судов."""
    db_manager, _, cursor = manager
    cursor.fetchall.return_value = []

    result = db_manager.get_all_aeroplanes()

    assert result == []
    assert cursor.execute.called


def test_get_avg_speed(manager):
    """Проверяет расчет средней скорости."""
    db_manager, _, cursor = manager
    cursor.fetchone.return_value = {"average_speed": 200.5}

    result = db_manager.get_avg_speed()

    assert result == 200.5


def test_get_avg_speed_without_data(manager):
    """Проверяет расчет средней скорости при отсутствии данных."""
    db_manager, _, cursor = manager
    cursor.fetchone.return_value = {"average_speed": None}

    result = db_manager.get_avg_speed()

    assert result is None


def test_get_aeroplanes_with_higher_speed(manager):
    """Проверяет получение самолетов со скоростью выше средней."""
    db_manager, _, cursor = manager
    cursor.fetchall.return_value = []

    result = db_manager.get_aeroplanes_with_higher_speed()

    assert result == []
    assert cursor.execute.called
    assert "AVG" in cursor.execute.call_args[0][0]


def test_get_aeroplanes_with_keyword(manager):
    """Проверяет поиск самолетов по ключевому слову."""
    db_manager, _, cursor = manager
    cursor.fetchall.return_value = []

    result = db_manager.get_aeroplanes_with_keyword("ACA")

    assert result == []
    assert cursor.execute.called
    assert "ILIKE" in cursor.execute.call_args[0][0]
    assert cursor.execute.call_args[0][1] == ("%ACA%",)


def test_get_aeroplanes_with_empty_keyword(manager):
    """Проверяет обработку пустого поискового запроса."""
    db_manager, _, _ = manager

    with pytest.raises(ValueError):
        db_manager.get_aeroplanes_with_keyword("")


def test_close_connection(manager):
    """Проверяет закрытие подключения к базе данных."""
    db_manager, connection, _ = manager

    connection.closed = False
    db_manager.close()

    connection.close.assert_called_once()
