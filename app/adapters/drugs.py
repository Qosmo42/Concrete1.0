import httpx

from app.exceptions import ClinicError
from app.schemas import Drug


class OpenFDA:
    async def search(self, name, limit, offset):
        query = f'openfda.generic_name:"{name}" OR openfda.brand_name:"{name}"'
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                response = await client.get(
                    "https://api.fda.gov/drug/label.json",
                    params={"search": query, "limit": limit, "skip": offset},
                )
                if response.status_code == 404:
                    return []
                response.raise_for_status()
                results = []
                for row in response.json()["results"]:
                    info = row["openfda"]
                    results.append(
                        Drug(
                            name=info.get("brand_name", [name])[0],
                            generic_name=info.get("generic_name", [None])[0],
                            manufacturer=info.get("manufacturer_name", [None])[0],
                        )
                    )
                return results
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
            raise ClinicError(502, "Сервис openFDA недоступен") from exc
