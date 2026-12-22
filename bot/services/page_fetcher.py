import httpx
import trafilatura

from bot.utils.url_validator import InvalidURLError, validate_url

MAX_SIZE = 2 * 1024 * 1024  # 2 МБ
TIMEOUT = 15  # секунд
MAX_REDIRECTS = 5
HEADERS = HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/124.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml",
    "Accept-Language": "ru,en;q=0.8",
}


class FetchError(Exception):
    """Не удалось загрузить или разобрать страницу."""


async def _download(url: str) -> str:
    async with httpx.AsyncClient(timeout=TIMEOUT, headers=HEADERS) as client:
        for _ in range(MAX_REDIRECTS + 1):
            await validate_url(url)  # проверяем КАЖДЫЙ адрес в цепочке
            async with client.stream("GET", url) as response:
                if response.is_redirect:
                    location = response.headers.get("location")
                    if not location:
                        raise FetchError("Некорректный редирект.")
                    url = str(response.url.join(location))
                    continue

                if response.status_code != 200:
                    if response.status_code in (401, 403):
                        raise FetchError("Сайт не пускает ботов (доступ запрещён).")
                if response.status_code == 404:
                    raise FetchError("Страница не найдена (404).")
                    raise FetchError(f"Сайт ответил с ошибкой {response.status_code}.")

                data = b""
                async for chunk in response.aiter_bytes():
                    data += chunk
                    if len(data) > MAX_SIZE:
                        raise FetchError("Страница слишком большая.")
                return data.decode(response.encoding or "utf-8", errors="replace")
    raise FetchError("Слишком много перенаправлений.")


async def fetch_article(url: str) -> dict:
    try:
        html = await _download(url)
    except InvalidURLError as error:
        raise FetchError(str(error))
    except httpx.TimeoutException:
        raise FetchError("Сайт слишком долго отвечает.")
    except httpx.HTTPError:
        raise FetchError("Не удалось загрузить страницу.")

    text = trafilatura.extract(html)
    if not text:
        raise FetchError("Не удалось найти на странице основной текст.")

    metadata = trafilatura.extract_metadata(html)
    title = (metadata.title if metadata and metadata.title else url)

    return {"title": title, "text": text}
