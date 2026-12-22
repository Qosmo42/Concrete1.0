"""Optional structured prediction. This never executes booking tools."""

import json


def openai_booking(model: str, key: str):
    if not key:
        raise ValueError("Set OPENAI_API_KEY in your environment.")
    try:
        import requests
    except ImportError as exc:
        raise ValueError(
            'Install the providers extra with pip install ".[providers]".'
        ) from exc

    def replay(transcript):
        payload = {
            "model": model,
            "store": False,
            "messages": [
                {
                    "role": "system",
                    "content": "Extract the final requested day of the month for a single appointment. Honor corrections. Return null for day if unclear.",
                },
                {"role": "user", "content": transcript},
            ],
            "response_format": {
                "type": "json_schema",
                "json_schema": {
                    "name": "appointment",
                    "strict": True,
                    "schema": {
                        "type": "object",
                        "properties": {"day": {"type": ["integer", "null"]}},
                        "required": ["day"],
                        "additionalProperties": False,
                    },
                },
            },
        }
        try:
            response = requests.post(
                "https://api.openai.com/v1/chat/completions",
                headers={"Authorization": "Bearer " + key},
                json=payload,
                timeout=45,
                allow_redirects=False,
            )
        except requests.RequestException as exc:
            raise ValueError("OpenAI request failed. Check your connection.") from exc
        if response.status_code != 200:
            raise ValueError(
                f"OpenAI returned HTTP {response.status_code}. Check model access and quota."
            )
        try:
            choice = response.json()["choices"][0]
            if choice["finish_reason"] != "stop" or choice["message"].get("refusal"):
                raise ValueError("OpenAI response incomplete or refused.")
            state = json.loads(choice["message"]["content"])
            if set(state) != {"day"} or (
                state["day"] is not None and type(state["day"]) is not int
            ):
                raise ValueError("Invalid day prediction.")
            return state
        except (KeyError, IndexError, TypeError, json.JSONDecodeError) as exc:
            raise ValueError("Invalid OpenAI response.") from exc

    return replay
