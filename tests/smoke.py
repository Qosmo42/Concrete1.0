"""Запуск внутри API-контейнера. Нужен работающий стек."""

import os
from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from io import BytesIO
from uuid import uuid4

import httpx
from pypdf import PdfWriter

client = httpx.Client(base_url="http://127.0.0.1:8000", timeout=30)


def check(method, path, status=200, **kwargs):
    r = client.request(method, path, **kwargs)
    assert r.status_code == status, (method, path, r.status_code, r.text[:300])
    assert r.headers["x-request-id"]
    if status >= 400:
        assert r.json()["error"]["request_id"] == r.headers["x-request-id"]
    if r.content and "application/json" in r.headers.get("content-type", ""):
        return r.json()
    return r.content


assert b"Swagger" in check("GET", "/docs")
assert "/records/{id}/pdf" in check("GET", "/openapi.json")["paths"]
check("GET", "/doctors", 401)
check("GET", "/unknown", 404)
credentials = {"email": f"{uuid4().hex}@example.com", "password": uuid4().hex}
check("POST", "/auth/register", 201, json=credentials)
check("POST", "/auth/register", 409, json=credentials)
check("POST", "/auth/login", 401, json=dict(credentials, password="wrong-pass"))
tokens = check("POST", "/auth/login", json=credentials)
refresh = {"refresh_token": tokens["refresh_token"]}
client.headers["Authorization"] = "Bearer " + tokens["refresh_token"]
check("GET", "/auth/me", 401)
new = check("POST", "/auth/refresh", json=refresh)
check("POST", "/auth/refresh", 401, json=refresh)
client.headers["Authorization"] = "Bearer " + new["access_token"]
assert check("GET", "/auth/me")["email"] == credentials["email"]
print("OK docs, errors, JWT, refresh")


def create(path, data):
    obj = check("POST", path, 201, json=data)
    item = f"{path}/{obj['id']}"
    assert check("GET", item) == obj
    assert check("PUT", item, json=data) == obj
    return obj["id"]


doctor = {"name": "Test Doctor", "specialty": "ENT"}
d = create("/doctors", doctor)
p = create(
    "/patients",
    {"name": "Test Patient", "phone": "+70000000000", "birth_date": "1995-01-01"},
)
day = (date.today() + timedelta(days=2)).isoformat()
visit = {"doctor_id": d, "patient_id": p, "starts_at": day + "T10:00:00"}
for start in [day + "T10:15:00", day + "T18:00:00", "2020-01-01T10:00:00"]:
    check("POST", "/appointments", 422, json=dict(visit, starts_at=start))
with ThreadPoolExecutor(2) as pool:
    responses = list(
        pool.map(lambda _: client.post("/appointments", json=visit), range(2))
    )
assert sorted(r.status_code for r in responses) == [201, 409], responses
a = next(r.json()["id"] for r in responses if r.status_code == 201)
check("PUT", f"/doctors/{d}", 409, json=dict(doctor, work_start="11:00"))
check("DELETE", f"/patients/{p}", 409)
assert check("GET", f"/appointments?doctor_id={d}&limit=1")[0]["id"] == a
assert check("GET", f"/appointments?doctor_id={d}&offset=1") == []
assert check("GET", f"/appointments/{a}")["patient_id"] == p
check("PUT", f"/appointments/{a}", json=dict(visit, starts_at=day + "T11:30:00"))
other = create("/doctors", dict(doctor, name="Second Doctor"))
second = dict(visit, doctor_id=other, starts_at=day + "T11:30:00")
check("POST", "/appointments", 409, json=second)
check("PUT", f"/appointments/{a}", json=dict(visit, starts_at=day + "T11:30:00"))
slot = day + "T17:30:00"
with ThreadPoolExecutor(2) as pool:
    simultaneous = list(
        pool.map(
            lambda doc: client.post(
                "/appointments", json=dict(visit, doctor_id=doc, starts_at=slot)
            ),
            [d, other],
        )
    )
assert sorted(r.status_code for r in simultaneous) == [201, 409]
extra = next(r.json()["id"] for r in simultaneous if r.status_code == 201)
check("PUT", f"/appointments/{extra}", 409, json=second)
check("DELETE", f"/appointments/{extra}", 204)
check("DELETE", f"/doctors/{other}", 204)
print("OK concurrent booking for doctor and patient, schedule, filters, FK")
m = create(
    "/records",
    {
        "patient_id": p,
        "diagnosis": "Test",
        "treatment": "Test",
        "recorded_on": date.today().isoformat(),
    },
)
assert check("GET", f"/patients/{p}/history")[0]["id"] == m
record = {
    "patient_id": p,
    "diagnosis": "Test",
    "treatment": "Test",
    "recorded_on": "1995-01-01",
}
for invalid in ["1994-12-31", day]:
    data = dict(record, recorded_on=invalid)
    check("POST", "/records", 422, json=data)
    check("PUT", f"/records/{m}", 422, json=data)
check("PUT", f"/records/{m}", json=record)
patient = {"name": "Test Patient", "phone": "+70000000000", "birth_date": "1995-01-02"}
check("PUT", f"/patients/{p}", 409, json=patient)
check("POST", "/patients", 422, json=dict(patient, birth_date=day))
print("OK medical record and birth date boundaries")
pdf = f"/records/{m}/pdf"
check("GET", pdf, 404)
check("POST", pdf, 422, files={"file": ("a.pdf", b"fake", "application/pdf")})
writer = PdfWriter()
writer.add_blank_page(width=100, height=100)
buf = BytesIO()
writer.write(buf)
for i in range(2):
    check("POST", pdf, files={"file": ("test.pdf", buf.getvalue(), "application/pdf")})
    assert check("GET", pdf) == buf.getvalue()
print("OK history, PDF validation, MinIO upload/replace/download")
for path in [f"/records/{m}", f"/appointments/{a}", f"/patients/{p}", f"/doctors/{d}"]:
    check("DELETE", path, 204)
    check("GET", path, 404)
print("OK CRUD")
if os.getenv("LIVE_FDA"):
    assert check("GET", "/drugs?name=ibuprofen&limit=1")[0]["name"]
    print("OK openFDA")
