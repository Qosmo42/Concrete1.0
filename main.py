"""
Voice assistant entry point -- opens the UI.

Requires Ollama running locally (ollama serve) with the model pulled:
    ollama pull qwen2.5:7b-instruct-q4_K_M
"""
from ui.app import run

if __name__ == "__main__":
    run()
