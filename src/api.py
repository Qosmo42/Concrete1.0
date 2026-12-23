
"""Модуль для взаимодействия с Nominatim и OpenSky API."""

import time
from datetime import datetime, timedelta

import requests
from shapely.geometry import Point, shape

from src.config import OPENSKY_CLIENT_ID, OPENSKY_CLIENT_SECRET


class AeroplanesAPI:
    """Класс для получения географических данных и информации о самолетах."""

    NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
    OPENSKY_URL = "https://opensky-network.org/api/states/all"
    TOKEN_URL = (
        "https://auth.opensky-network.org/auth/realms/opensky-network/"
        "protocol/openid-connect/token"
    )

    def __init__(self):
        """Инициализирует HTTP-сессию и данные авторизации."""
        self.session = requests.Session()
        self.session.headers.update({
            "User-Agent": "AirplanesProject/1.0 (educational project)"
        })
        self.token = None
        self.token_expires_at = None
        self.last_nominatim_request = 0

    def get_country_data(self, country):
        """Получает координаты и точную геометрию страны через Nominatim."""
        elapsed = time.monotonic() - self.last_nominatim_request

        if elapsed < 1.1:
            time.sleep(1.1 - elapsed)

        response = self.session.get(
            self.NOMINATIM_URL,
            params={
                "q": country,
                "format": "jsonv2",
                "limit": 1,
                "featureType": "country",
                "polygon_geojson": 1,
            },
            timeout=30,
        )

        self.last_nominatim_request = time.monotonic()
        response.raise_for_status()

        results = response.json()

        if not results:
            raise ValueError(f"Страна не найдена: {country}")

        result = results[0]
        bounding_box = result.get("boundingbox")
        geojson = result.get("geojson")

        if not bounding_box or len(bounding_box) != 4:
            raise ValueError(
                f"Не удалось получить координаты страны: {country}"
            )

        if not geojson:
            raise ValueError(
                f"Не удалось получить геометрию страны: {country}"
            )

        return {
            "coordinates": {
                "lamin": float(bounding_box[0]),
                "lamax": float(bounding_box[1]),
                "lomin": float(bounding_box[2]),
                "lomax": float(bounding_box[3]),
            },
            "geometry": geojson,
        }

    def get_country_coordinates(self, country):
        """Получает прямоугольные координаты страны."""
        return self.get_country_data(country)["coordinates"]

    def filter_aeroplanes_by_geometry(self, states, geojson):
        """Оставляет самолеты, находящиеся внутри геометрии страны."""
        if not geojson:
            raise ValueError("Геометрия страны не передана.")

        country_geometry = shape(geojson)

        if country_geometry.is_empty:
            raise ValueError("Получена пустая геометрия страны.")

        filtered_states = []

        for state in states:
            if not state or len(state) < 7:
                continue

            longitude = state[5]
            latitude = state[6]

            if longitude is None or latitude is None:
                continue

            point = Point(float(longitude), float(latitude))

            if country_geometry.covers(point):
                filtered_states.append(state)

        return filtered_states

    def _get_token(self):
        """Получает или обновляет OAuth2-токен OpenSky."""
        if not OPENSKY_CLIENT_ID or not OPENSKY_CLIENT_SECRET:
            return None

        if (
            self.token
            and self.token_expires_at
            and datetime.now() < self.token_expires_at
        ):
            return self.token

        response = self.session.post(
            self.TOKEN_URL,
            data={
                "grant_type": "client_credentials",
                "client_id": OPENSKY_CLIENT_ID,
                "client_secret": OPENSKY_CLIENT_SECRET,
            },
            timeout=20,
        )
        response.raise_for_status()

        data = response.json()
        self.token = data["access_token"]
        expires_in = int(data.get("expires_in", 1800))

        self.token_expires_at = (
            datetime.now() + timedelta(seconds=expires_in - 60)
        )

        return self.token

    def get_aeroplanes(self, coordinates):
        """Получает самолеты в заданных географических границах."""
        headers = {}

        token = self._get_token()

        if token:
            headers["Authorization"] = f"Bearer {token}"

        params = {
            **coordinates,
            "extended": 1,
        }

        response = self.session.get(
            self.OPENSKY_URL,
            params=params,
            headers=headers,
            timeout=30,
        )

        if response.status_code == 401 and token:
            self.token = None
            self.token_expires_at = None

            headers["Authorization"] = f"Bearer {self._get_token()}"

            response = self.session.get(
                self.OPENSKY_URL,
                params=params,
                headers=headers,
                timeout=30,
            )

        response.raise_for_status()

        data = response.json()

        return data.get("states") or []

    def close(self):
        """Закрывает HTTP-сессию."""
        self.session.close()
