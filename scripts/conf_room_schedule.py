#!/usr/bin/env python3
"""Fetch conference room schedule via Graph API getSchedule."""
import json, sys, datetime, urllib.request

TOKEN_FILE = "/config/o365_storage/.O365-token-cache/o365_TADco.token"
ROOM_EMAIL = "conf360@thomasduke.com"

def get_access_token():
    with open(TOKEN_FILE) as f:
        data = json.load(f)
    for key, val in data.get("AccessToken", {}).items():
        return val.get("secret", "")
    return ""

def fetch_schedule(token):
    now = datetime.datetime.now(datetime.UTC)
    end = now + datetime.timedelta(days=2)
    body = json.dumps({
        "schedules": [ROOM_EMAIL],
        "startTime": {"dateTime": now.strftime("%Y-%m-%dT%H:%M:%S"), "timeZone": "America/Detroit"},
        "endTime": {"dateTime": end.strftime("%Y-%m-%dT%H:%M:%S"), "timeZone": "America/Detroit"},
        "availabilityViewInterval": 30
    }).encode()
    req = urllib.request.Request(
        "https://graph.microsoft.com/v1.0/me/calendar/getSchedule",
        data=body,
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
        method="POST"
    )
    resp = urllib.request.urlopen(req, timeout=15)
    return json.loads(resp.read())

try:
    token = get_access_token()
    result = fetch_schedule(token)
    events = []
    for sched in result.get("value", []):
        for item in sched.get("scheduleItems", []):
            events.append({
                "subject": item.get("subject", "Meeting"),
                "start": item.get("start", {}).get("dateTime", ""),
                "end": item.get("end", {}).get("dateTime", ""),
                "status": item.get("status", "busy"),
                "location": item.get("location", ""),
                "isPrivate": item.get("isPrivate", False)
            })
    output = {"status": "ok", "updated": datetime.datetime.now(datetime.UTC).isoformat(), "events": events}
except Exception as e:
    output = {"status": "error", "error": str(e), "events": []}

print(json.dumps(output))
