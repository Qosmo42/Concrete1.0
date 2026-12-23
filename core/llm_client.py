
import requests

from config.settings import OLLAMA_URL, MODEL_NAME


def generate_response(prompt, system_prompt=None):
    """
    Send a request to Ollama and receive the model response.
    """

    messages = []

    if system_prompt:
        messages.append({
            "role": "system",
            "content": system_prompt
        })

    messages.append({
        "role": "user",
        "content": prompt
    })

    payload = {
        "model": MODEL_NAME,
        "messages": messages,
        "stream": False,
        "options": {
            "temperature": 0.2
        }
    }

    response = requests.post(
        f"{OLLAMA_URL}/api/chat",
        json=payload,
        timeout=(10, 300)
    )

    response.raise_for_status()

    result = response.json()

    return result["message"]["content"]
