"""Optional ASGI integration tests with a host-owned participant identity."""

import asyncio
import unittest
from unittest.mock import patch

from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from starlette.authentication import AuthCredentials, BaseUser

from pilot import routes
from pilot.__main__ import ORIGIN, build_app
from pilot.staging import install

ORIGIN_TEST = "https://study.example.test"
BASE = "/keyprint/"
HEADERS = {"Origin": ORIGIN_TEST, "X-Keyprint": "pilot-v1"}
TRACE = {"gaps": [145] * 10, "holds": [82] * 11, "condition": "baseline", "step": 0}


class Volunteer(BaseUser):
    def __init__(self, name):
        self.name = name

    @property
    def identity(self):
        return self.name

    @property
    def is_authenticated(self):
        return True


class ServerTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.owner = "subject-A"
        self.scope = ["keyprint:trial"]
        app = FastAPI()

        @app.middleware("http")
        async def fake_host(request, call_next):
            if self.owner:
                request.scope["user"] = Volunteer(self.owner)
                request.scope["auth"] = AuthCredentials(self.scope)
            return await call_next(request)

        install(app, origin=ORIGIN_TEST)
        self.client = AsyncClient(transport=ASGITransport(app=app), base_url=ORIGIN_TEST)
        self.addAsyncCleanup(self.client.aclose)

    async def start(self):
        r = await self.client.post(BASE + "start", headers=HEADERS, json={"consent": True})
        self.assertEqual(r.status_code, 201)
        self.assertEqual(r.headers["cache-control"], "no-store")
        return {**HEADERS, "X-Keyprint-Trial": r.json()["token"]}

    async def test_site_principal_required_for_every_route(self):
        self.owner = None
        for path in ("", "trial.js", "base.css"):
            self.assertEqual((await self.client.get(BASE + path)).status_code, 403)
        self.owner = "registered"
        self.scope = []
        r = await self.client.post(BASE + "start", headers=HEADERS, json={"consent": True})
        self.assertEqual(r.status_code, 403)

    async def test_trial_is_bound_to_owner_and_deletable(self):
        headers = await self.start()
        self.owner = "subject-B"
        for path, body in (("sample", TRACE), ("end", {})):
            r = await self.client.post(BASE + path, headers=headers, json=body)
            self.assertEqual(r.status_code, 404)
        self.owner = "subject-A"
        r = await self.client.post(BASE + "end", headers=headers, json={})
        self.assertEqual(r.json(), {"deleted": True})
        r = await self.client.post(BASE + "sample", headers=headers, json=TRACE)
        self.assertEqual(r.status_code, 404)

    async def test_loopback_and_document_headers(self):
        async with AsyncClient(transport=ASGITransport(app=build_app()), base_url=ORIGIN) as local:
            response = await local.get(BASE)
            self.assertEqual(response.status_code, 200)
            self.assertIn("frame-ancestors 'none'", response.headers["content-security-policy"])
            self.assertEqual((await local.get(BASE + "routes.py")).status_code, 404)
            self.assertEqual(
                (await local.get(BASE, headers={"Host": "other.test"})).status_code, 403
            )

    async def test_consent_and_browser_origin(self):
        for payload in ({"consent": False}, {}, {"consent": 1}, {"consent": True, "user": 4}):
            r = await self.client.post(BASE + "start", json=payload, headers=HEADERS)
            self.assertEqual(r.status_code, 400)
        for headers in ({}, {"Origin": ORIGIN_TEST}, {**HEADERS, "Origin": "https://other.test"}):
            r = await self.client.post(BASE + "start", json={"consent": True}, headers=headers)
            self.assertEqual(r.status_code, 403)

    async def test_duplicate_submission_is_counted_once(self):
        headers = await self.start()

        async def submit():
            return await self.client.post(BASE + "sample", json=TRACE, headers=headers)

        pair = await asyncio.gather(submit(), submit())
        self.assertEqual(sorted(r.status_code for r in pair), [200, 409])
        next_step = await self.client.post(
            BASE + "sample", json={**TRACE, "step": 1}, headers=headers
        )
        self.assertEqual(next_step.json()["enrolled"], 2)

    async def test_size_format_and_private_errors(self):
        headers = await self.start()
        path = BASE + "sample"
        r = await self.client.post(path, content="test", headers=headers)
        self.assertEqual(r.status_code, 415)
        headers["Content-Type"] = "application/json"
        for body, expected in (
            ('{"extra":"private-data"}', 400),
            ('{"step":0,"step":1}', 400),
            ("[" * 1020 + "]" * 1020, 400),
            (" " * 2049, 413),
        ):
            r = await self.client.post(path, content=body, headers=headers)
            self.assertEqual(r.status_code, expected)
            self.assertNotIn("private-data", r.text)
        r = await self.client.post(path, json=TRACE, headers=headers)
        self.assertEqual(r.json()["step"], 1)

    async def test_idle_expiration(self):
        with patch.object(routes, "LIFETIME", 0.01):
            headers = await self.start()
        await asyncio.sleep(0.05)
        r = await self.client.post(BASE + "sample", json=TRACE, headers=headers)
        self.assertEqual(r.status_code, 404)

    async def test_bounded_sessions(self):
        with patch.object(routes, "MAX_TRIALS", 1):
            headers = await self.start()
            r = await self.client.post(BASE + "start", json={"consent": True}, headers=HEADERS)
            self.assertEqual(r.status_code, 429)
            await self.client.post(BASE + "end", json={}, headers=headers)
            await self.start()

    async def test_require_canonical_origin(self):
        for url in (
            "http://remote.test",
            "https://a.test/",
            "https://test@host",
            "https://h/p",
            "https://h:443",
            "https://h:",
        ):
            with self.assertRaises(ValueError):
                install(FastAPI(), origin=url)
