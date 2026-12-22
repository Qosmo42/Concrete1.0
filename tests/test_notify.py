import httpx

from app.masking import mask
from app.notify import Notifier


def test_send_posts_neutral_body(settings):
    seen = {}

    def handler(req: httpx.Request):
        seen["url"] = str(req.url)
        seen["headers"] = dict(req.headers)
        seen["body"] = req.content.decode()
        return httpx.Response(200)

    n = Notifier(settings, transport=httpx.MockTransport(handler))
    assert n.send("approval", 14, "Needs your approval") is True
    assert seen["url"] == "https://ntfy.sh/t0pic"
    assert seen["headers"]["title"] == "Needs your approval"
    assert seen["headers"]["click"] == f"{settings.public_base_url}/tasks/14"
    assert seen["body"] == "Task #14"


def test_send_swallows_errors_and_empty_topic(settings):
    def boom(req):
        raise httpx.ConnectError("down")

    assert Notifier(settings, transport=httpx.MockTransport(boom)).send("done", 1, "x") is False
    quiet = Notifier(settings.__class__(data_dir=settings.data_dir, config_dir=settings.config_dir))
    assert quiet.send("done", 1, "x") is False


def test_mask():
    assert mask("1985-06-15") == "••••••6-15"
    assert mask("AB12") == "AB12"
    assert mask("") == ""
