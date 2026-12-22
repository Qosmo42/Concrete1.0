import httpx

from app.config import Settings


class MagnitudeConnectorError(RuntimeError):
    pass


async def fetch_data(query: str, settings: Settings) -> dict:
    if not settings.magnitude_configured:
        raise MagnitudeConnectorError("The Magnitude REST connector is not configured.")

    base_url = settings.magnitude_base_url.rstrip("/")
    endpoint = settings.magnitude_endpoint.strip()
    url = f"{base_url}/{endpoint.lstrip('/')}" if endpoint else base_url
    headers = {"Authorization": f"Bearer {settings.magnitude_api_token}"} if settings.magnitude_api_token else {}

    try:
        async with httpx.AsyncClient(timeout=settings.magnitude_timeout_seconds) as client:
            response = await client.post(url, json={"query": query}, headers=headers)
            response.raise_for_status()
    except httpx.HTTPError as error:
        raise MagnitudeConnectorError(f"Magnitude request failed: {error}") from error

    try:
        data = response.json()
    except ValueError:
        data = {"result": response.text}

    return data if isinstance(data, dict) else {"result": data}
