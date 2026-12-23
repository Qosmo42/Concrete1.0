import base64, hmac, hashlib, secrets, time, json, os, re
from .config import uid, now, require, Problem, local, root, ident
from .s3_store import encode, digest

USERS = "app/auth/users.csv"


def init_local():
    require(local())
    p = root() / "local-secret"
    p.parent.mkdir(parents=True, exist_ok=True)
    if not p.exists():
        with p.open("x") as f:
            f.write(secrets.token_urlsafe(48))
        p.chmod(0o600)


def secret():
    value = (root() / "local-secret").read_text() if local() else os.environ["JWT_SECRET"]
    if len(value.strip()) < 32:
        raise RuntimeError("Secret configuration")
    return value.encode()


def b64(data):
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def un64(text):
    if not re.fullmatch("[A-Za-z0-9_-]+", text):
        raise ValueError()
    value = base64.urlsafe_b64decode(text + "=" * (-len(text) % 4))
    if b64(value) != text:
        raise ValueError()
    return value


def sign(message, purpose="jwt"):
    return b64(
        hmac.digest(
            secret(), (purpose + "." if purpose != "jwt" else "").encode() + message.encode(), "sha256"
        )
    )


def issue(u):
    t = int(time.time())
    raw = (
        b64(encode(dict(alg="HS256", typ="JWT"))) + "." + b64(encode(dict(sub=u, iat=t, exp=t + 86400)))
    )
    return raw + "." + sign(raw)


def subject(token):
    try:
        assert_token = isinstance(token, str) and len(token) < 1500
        if not assert_token:
            raise ValueError
        a, b, c = token.split(".")
        if not hmac.compare_digest(sign(a + "." + b), c) or json.loads(un64(a)) != {
            "alg": "HS256",
            "typ": "JWT",
        }:
            raise ValueError
        p = json.loads(un64(b))
        i = p["iat"]
        e = p["exp"]
        if type(i) != int or type(e) != int or e - i != 86400 or not i <= time.time() < e:
            raise ValueError
        return ident(p["sub"])
    except (ValueError, AttributeError, TypeError, KeyError, Problem):
        raise Problem("Sign in again", 401) from None


def throttle(s, name, value, seconds, maximum):
    key = "temporary/limits/" + digest((name + "/" + value).encode()) + ".json"
    t = time.time()

    def add(old):
        active = [x for x in old or [] if x > t - seconds]
        require(len(active) < maximum, "Please wait before retrying", 429)
        return active + [t]

    s.update(key, add)


def public(row):
    return {k: row[k] for k in ["user_id", "display_name", "email", "created_at", "status"]}


def authorize(s, header):
    require(header.startswith("Bearer "), "Sign in required", 401)
    u = subject(header[7:])
    row = next((x for x in s.rows(USERS) if x["user_id"] == u and x["status"] == "ACTIVE"), None)
    require(row, "Sign in again", 401)
    return public(row)


def derive(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), bytes.fromhex(salt), 200000).hex()


def account(s, data, signup, ip):
    require(set(data) <= {"email", "password", "display_name"})
    email = data.get("email", "")
    password = data.get("password", "")
    require(isinstance(email, str) and isinstance(password, str) and len(password) <= 256)
    email = email.strip().lower()
    require(
        len(email) <= 254 and re.fullmatch(r"[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}", email),
        "Check your email",
    )
    throttle(s, "signup" if signup else "login", ip, 300, 15 if signup else 40)
    if signup:
        name = data.get("display_name", "")
        require(
            isinstance(name, str)
            and 1 <= len(name.strip()) <= 80
            and name.isprintable()
            and len(password) >= 10,
            "Use a name and at least ten password characters",
        )
        salt = secrets.token_hex(24)
        row = dict(
            user_id=uid(),
            email=email,
            display_name=name.strip(),
            salt=salt,
            password_hash=derive(password, salt),
            created_at=now(),
            updated_at=now(),
            status="ACTIVE",
        )

        def add(rows):
            require(not any(x["email"] == email for x in rows), "Email already registered", 409)
            return rows + [row]

        s.update(USERS, add)
    else:
        throttle(s, "attempt", email, 300, 12)
        row = next((x for x in s.rows(USERS) if x["email"] == email), {})
        valid = hmac.compare_digest(
            derive(password, row.get("salt", "00" * 24)), row.get("password_hash", "0" * 64)
        )
        require(valid and row.get("status") == "ACTIVE", "Invalid credentials", 401)
    return dict(token=issue(row["user_id"]), user=public(row))
