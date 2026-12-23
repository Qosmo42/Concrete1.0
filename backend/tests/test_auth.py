from concurrent.futures import ThreadPoolExecutor
from conftest import Api
from shared import auth
from shared.s3_store import Store, encode
import pytest


def test_login(api):
    api.call("POST", "auth/signup", api.creds, 409)
    api.call("POST", "auth/login", api.creds | dict(password="wrong"), 401)
    assert api.call("POST", "auth/login", api.creds)["user"] == api.user
    Api().register("two@example.invalid")
    s = Store()
    rows = s.rows(auth.USERS)
    assert rows[0]["salt"] != rows[1]["salt"] and rows[0]["password_hash"] != rows[1]["password_hash"]
    assert not {"salt", "password_hash"} & api.user.keys()
    s.update(auth.USERS, lambda rows: [r | dict(status="DISABLED") for r in rows])
    api.call("GET", "me", expect=401)


def test_concurrent():
    def create(i):
        try:
            auth.account(
                Store(),
                dict(email=" A@b.in " if i % 2 else "a@b.in", display_name="A", password="practice 123"),
                True,
                "one",
            )
            return 201
        except auth.Problem as e:
            return e.code

    with ThreadPoolExecutor(4) as pool:
        assert sorted(pool.map(create, range(4))) == [201, 409, 409, 409]


@pytest.mark.parametrize("case", ["bad", "alg", "missing", "exp", "type", "future"])
def test_jwt(api, case):
    a, b, c = api.token.split(".")
    claims = auth.json.loads(auth.un64(b))
    if case == "alg":
        a = auth.b64(encode(dict(alg="none", typ="JWT")))
    if case == "missing":
        del claims["exp"]
    if case == "exp":
        claims.update(iat=1, exp=86401)
    if case == "future":
        claims.update(iat=4000000000, exp=4000086400)
    if case == "type":
        claims["exp"] = "bad"
    raw = a + "." + auth.b64(encode(claims))
    api.token = raw + "." + ("bad" if case == "bad" else auth.sign(raw))
    api.call("GET", "me", expect=401)
