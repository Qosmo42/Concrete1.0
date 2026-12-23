
"""Главный модуль проекта AirplanesProject."""

from src.api import AeroplanesAPI
from src.config import COUNTRIES
from src.database import (
    create_tables,
    save_country,
    save_aeroplanes,
)
from src.db_manager import DBManager


def collect_data():
    """Получает данные о странах и самолетах и сохраняет их в PostgreSQL."""
    api = AeroplanesAPI()

    try:
        create_tables()

        for country in COUNTRIES:
            print(f"\nПолучение данных: {country}")

            country_data = api.get_country_data(country)
            coordinates = country_data["coordinates"]
            geometry = country_data["geometry"]

            country_id = save_country(country, coordinates)

            print("Координаты и геометрия страны обновлены.")

            states = api.get_aeroplanes(coordinates)
            filtered_states = api.filter_aeroplanes_by_geometry(
                states,
                geometry,
            )

            saved_count = save_aeroplanes(filtered_states, country_id)

            print(f"Получено самолетов по прямоугольнику: {len(states)}")
            print(f"После проверки границ страны: {len(filtered_states)}")
            print(f"Сохранено записей: {saved_count}")

    finally:
        api.close()


def show_database_statistics():
    """Выводит результаты работы методов DBManager."""
    with DBManager() as manager:
        print("\n" + "=" * 50)
        print("КОЛИЧЕСТВО САМОЛЕТОВ ПО СТРАНАМ")
        print("=" * 50)

        for item in manager.get_countries_and_aeroplanes_count():
            print(dict(item))

        print("\nСРЕДНЯЯ СКОРОСТЬ")
        print(manager.get_avg_speed(), "м/с")

        print("\nСАМОЛЕТЫ СО СКОРОСТЬЮ ВЫШЕ СРЕДНЕЙ")
        for plane in manager.get_aeroplanes_with_higher_speed():
            print(dict(plane))

        print("\nПОИСК ПО ПОЗЫВНОМУ ACA")
        for plane in manager.get_aeroplanes_with_keyword("ACA"):
            print(dict(plane))

        print("\nОБЩЕЕ КОЛИЧЕСТВО САМОЛЕТОВ")
        print(len(manager.get_all_aeroplanes()))


def main():
    """Запускает сбор данных и анализ базы данных."""
    collect_data()
    show_database_statistics()


if __name__ == "__main__":
    main()
