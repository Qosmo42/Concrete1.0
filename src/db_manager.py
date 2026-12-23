
"""Модуль для получения и анализа данных из PostgreSQL."""


import psycopg2
from psycopg2.extras import RealDictCursor

from src.config import DB_CONFIG


class DBManager:
    """Класс для выполнения запросов к базе данных PostgreSQL."""

    def __init__(self):
        """Создает подключение к базе данных."""
        self.connection = psycopg2.connect(**DB_CONFIG)


    def get_countries_and_aeroplanes_count(self):
        """Возвращает страны и количество самолетов в каждой из них."""
        query = """
            SELECT
                c.name AS country,
                COUNT(a.id) AS aeroplanes_count
            FROM countries c
            LEFT JOIN aeroplanes a ON c.id = a.country_id
            GROUP BY c.id, c.name
            ORDER BY c.name;
        """

        with self.connection.cursor(cursor_factory=RealDictCursor) as cursor:
            cursor.execute(query)
            return cursor.fetchall()

    def get_all_aeroplanes(self):
        """Возвращает список всех воздушных судов."""
        query = """
            SELECT
                a.*,
                c.name AS monitored_country
            FROM aeroplanes a
            JOIN countries c ON a.country_id = c.id
            ORDER BY a.icao24;
        """

        with self.connection.cursor(cursor_factory=RealDictCursor) as cursor:
            cursor.execute(query)
            return cursor.fetchall()

    def get_avg_speed(self):
        """Вычисляет среднюю скорость всех самолетов в метрах в секунду."""
        query = """
            SELECT AVG(velocity) AS average_speed
            FROM aeroplanes
            WHERE velocity IS NOT NULL;
        """

        with self.connection.cursor(cursor_factory=RealDictCursor) as cursor:
            cursor.execute(query)
            result = cursor.fetchone()

            return (
                float(result["average_speed"])
                if result["average_speed"] is not None
                else None
            )

    def get_aeroplanes_with_higher_speed(self):
        """Возвращает самолеты со скоростью выше средней."""
        query = """
            SELECT
                a.*,
                c.name AS monitored_country
            FROM aeroplanes a
            JOIN countries c ON a.country_id = c.id
            WHERE a.velocity > (
                SELECT AVG(velocity)
                FROM aeroplanes
                WHERE velocity IS NOT NULL
            )
            ORDER BY a.velocity DESC;
        """

        with self.connection.cursor(cursor_factory=RealDictCursor) as cursor:
            cursor.execute(query)
            return cursor.fetchall()

    def get_aeroplanes_with_keyword(self, keyword):
        """Ищет самолеты, позывной которых содержит заданные символы."""
        if not keyword or not keyword.strip():
            raise ValueError("Ключевое слово не должно быть пустым.")

        query = """
            SELECT
                a.*,
                c.name AS monitored_country
            FROM aeroplanes a
            JOIN countries c ON a.country_id = c.id
            WHERE a.callsign ILIKE %s
            ORDER BY a.callsign;
        """

        with self.connection.cursor(cursor_factory=RealDictCursor) as cursor:
            cursor.execute(query, (f"%{keyword.strip()}%",))
            return cursor.fetchall()

    def close(self):
        """Закрывает подключение к базе данных."""
        if self.connection and not self.connection.closed:
            self.connection.close()

    def __enter__(self):
        """Поддерживает использование класса через with."""
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        """Закрывает соединение после завершения работы."""
        self.close()
