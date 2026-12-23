
from core.llm_client import generate_response


def test_ollama_connection():
    response = generate_response(
        prompt="به فارسی بگو سلام. فقط یک جمله کوتاه."
    )

    print("\nOllama Response:", response)

    assert isinstance(response, str)
    assert len(response.strip()) > 0


if __name__ == "__main__":
    test_ollama_connection()
    print("\nTest passed successfully!")
