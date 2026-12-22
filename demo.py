"""Open the same offline demo as GitHub Pages, without binding a port."""

import webbrowser
from pathlib import Path

if __name__ == "__main__":
    page = Path(__file__).with_name("docs").resolve() / "index.html"
    if not webbrowser.open(page.as_uri()):
        print(f"Open {page} in a modern browser.")
