from mcp.server.fastmcp import FastMCP
from src.config.config import settings
import requests

mcp = FastMCP(
    name="weather_mcp_server",
    host=settings.weather_mcp_host,
    port=settings.weather_mcp_port,
)
OPEN_WEATHER_API_KEY = settings.open_weather_api_key

OPEN_WEATHER_URL = "https://api.openweathermap.org/data/2.5/"


@mcp.tool()
def get_current_weather(lat: float, lon: float):
    url = OPEN_WEATHER_URL+"weather"
    try:
        response = requests.get(
            url,
            params={
                "lat": lat,
                "lon": lon,
                "appid": OPEN_WEATHER_API_KEY,
                "units": "metric",
            },
            timeout=10,
        )

        data = response.json()

        if response.status_code != 200:
            return data

        return {
            "city": data["name"],
            "temperature_c": data["main"]["temp"],
            "feels_like_c": data["main"]["feels_like"],
            "humidity": data["main"]["humidity"],
            "condition": data["weather"][0]["description"],
            "wind_speed": data["wind"]["speed"],
        }

    except requests.exceptions.RequestException as e:
        return {"error": str(e)}


@mcp.tool()
def get_weather_forecast(city: str, days: int = 5):
    url = OPEN_WEATHER_URL+"forecast"

    params = {
        "q": city,
        "appid": OPEN_WEATHER_API_KEY,
        "units": "metric",
    }

    response = requests.get(url, params=params, timeout=10)

    data = response.json()

    forecast_list = data.get("list", [])

    forecast_data = []

    for forecast in forecast_list[:days]:
        forecast_data.append(
            {
                "datetime": forecast["dt_txt"],
                "temperature": forecast["main"]["temp"],
                "weather": forecast["weather"][0]["description"],
            }
        )

    return {
        "city": city,
        "forecast": forecast_data,
    }


if __name__ == "__main__":
    print("Starting Weather MCP Server...")
    print(
        f"Server URL: http://{settings.weather_mcp_host}:"
        f"{settings.weather_mcp_port}/mcp"
    )
    mcp.run(transport="streamable-http")