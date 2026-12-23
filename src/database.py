
"""Модуль для работы с базой данных PostgreSQL."""

import psycopg2
from psycopg2.extras import RealDictCursor, execute_values

from src.config import DB_CONFIG

from contextlib import contextmanager


@contextmanager
def get_connection():
    """Создает, управляет и закрывает подключение к PostgreSQL."""
    connection = psycopg2.connect(**DB_CONFIG)

    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def create_tables():
    """Создает таблицы стран и воздушных судов."""
    queries = [
        """
        CREATE TABLE IF NOT EXISTS countries (
            id SERIAL PRIMARY KEY,
            name VARCHAR(100) UNIQUE NOT NULL,
            lamin DOUBLE PRECISION NOT NULL,
            lamax DOUBLE PRECISION NOT NULL,
            lomin DOUBLE PRECISION NOT NULL,
            lomax DOUBLE PRECISION NOT NULL
        );
        """,
        """
        CREATE TABLE IF NOT EXISTS aeroplanes (
            id SERIAL PRIMARY KEY,
            icao24 VARCHAR(10) NOT NULL,
            callsign VARCHAR(20),
            origin_country VARCHAR(100),
            time_position BIGINT,
            last_contact BIGINT,
            longitude DOUBLE PRECISION,
            latitude DOUBLE PRECISION,
            baro_altitude DOUBLE PRECISION,
            on_ground BOOLEAN,
            velocity DOUBLE PRECISION,
            true_track DOUBLE PRECISION,
            vertical_rate DOUBLE PRECISION,
            geo_altitude DOUBLE PRECISION,
            squawk VARCHAR(10),
            spi BOOLEAN,
            position_source INTEGER,
            category INTEGER,
            country_id INTEGER REFERENCES countries(id),
            UNIQUE (icao24, country_id)
        );
        """,
    ]

    with get_connection() as connection:
        with connection.cursor() as cursor:
            for query in queries:
                cursor.execute(query)


def get_country_by_name(name):
    """Возвращает страну из базы данных по названию."""
    with get_connection() as connection:
        with connection.cursor(cursor_factory=RealDictCursor) as cursor:
            cursor.execute(
                "SELECT * FROM countries WHERE name = %s",
                (name,),
            )
            return cursor.fetchone()


def save_country(name, coordinates):
    """Добавляет страну или обновляет ее географические границы."""
    query = """
        INSERT INTO countries (name, lamin, lamax, lomin, lomax)
        VALUES (%s, %s, %s, %s, %s)
        ON CONFLICT (name)
        DO UPDATE SET
            lamin = EXCLUDED.lamin,
            lamax = EXCLUDED.lamax,
            lomin = EXCLUDED.lomin,
            lomax = EXCLUDED.lomax
        RETURNING id;
    """

    values = (
        name,
        coordinates["lamin"],
        coordinates["lamax"],
        coordinates["lomin"],
        coordinates["lomax"],
    )

    with get_connection() as connection:
        with connection.cursor() as cursor:
            cursor.execute(query, values)
            return cursor.fetchone()[0]


def get_all_countries():
    """Возвращает все страны из базы данных."""
    with get_connection() as connection:
        with connection.cursor(cursor_factory=RealDictCursor) as cursor:
            cursor.execute("SELECT * FROM countries ORDER BY name")
            return cursor.fetchall()


def save_aeroplanes(states, country_id):
    """Сохраняет полученные данные о самолетах в PostgreSQL."""
    if not states:
        return 0

    values = []

    for state in states:
        if not state or len(state) < 17 or not state[0]:
            continue

        values.append((
            state[0],
            state[1].strip() if state[1] else None,
            state[2],
            state[3],
            state[4],
            state[5],
            state[6],
            state[7],
            state[8],
            state[9],
            state[10],
            state[11],
            state[13],
            state[14],
            state[15],
            state[16],
            state[17] if len(state) > 17 else None,
            country_id,
        ))

    if not values:
        return 0

    query = """
        INSERT INTO aeroplanes (
            icao24, callsign, origin_country,
            time_position, last_contact,
            longitude, latitude, baro_altitude,
            on_ground, velocity, true_track,
            vertical_rate, geo_altitude, squawk,
            spi, position_source, category, country_id
        )
        VALUES %s
        ON CONFLICT (icao24, country_id)
        DO UPDATE SET
            callsign = EXCLUDED.callsign,
            origin_country = EXCLUDED.origin_country,
            time_position = EXCLUDED.time_position,
            last_contact = EXCLUDED.last_contact,
            longitude = EXCLUDED.longitude,
            latitude = EXCLUDED.latitude,
            baro_altitude = EXCLUDED.baro_altitude,
            on_ground = EXCLUDED.on_ground,
            velocity = EXCLUDED.velocity,
            true_track = EXCLUDED.true_track,
            vertical_rate = EXCLUDED.vertical_rate,
            geo_altitude = EXCLUDED.geo_altitude,
            squawk = EXCLUDED.squawk,
            spi = EXCLUDED.spi,
            position_source = EXCLUDED.position_source,
            category = EXCLUDED.category;
    """

    with get_connection() as connection:
        with connection.cursor() as cursor:
            execute_values(cursor, query, values)

    return len(values)
