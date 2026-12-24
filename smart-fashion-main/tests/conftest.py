import re
import pytest


@pytest.fixture(autouse=True)
def start_from_app_page(page):
    """The site opens with an intro page (/open.html).
    The tests need the main app page, so requests for "/" are served /index.html."""
    page.route(
        re.compile(r"^http://localhost:8080/?$"),
        lambda route: route.continue_(url="http://localhost:8080/index.html"),
    )
