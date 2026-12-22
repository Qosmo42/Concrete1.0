import asyncio
import ipaddress
from urllib.parse import urlparse


class InvalidURLError(Exception):
	"""Ссылка некорректна или небезопасна."""


async def validate_url(url: str) -> str:
	url = url.strip()
	parsed = urlparse(url)

	if parsed.scheme not in ("http", "https"):
		raise InvalidURLError("Ссылка должна начинаться с http:// или https://")

	if not parsed.hostname:
		raise InvalidURLError("В ссылке не найден адрес сайта.")

	loop = asyncio.get_running_loop()
	try:
		infos = await loop.getaddrinfo(parsed.hostname, None)
	except OSError:
		raise InvalidURLError("Не удалось найти такой сайт.")

	for info in infos:
		ip = ipaddress.ip_address(info[4][0])
		if (
			ip.is_private
			or ip.is_loopback
			or ip.is_link_local
			or ip.is_reserved
			or ip.is_multicast
			or ip.is_unspecified
		):
			raise InvalidURLError("Эта ссылка ведёт во внутреннюю сеть, её нельзя открывать.")

	return url
