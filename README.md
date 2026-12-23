# FrameFinder

A minimal movie discovery app with content-based recommendations, search, genre filters, and a personal watchlist. Built with Python, HTML, CSS, and JavaScript.

## Quick start

You need Python 3.10 or newer and a modern browser. No packages or API key are required.

```bash
git clone https://github.com/rkprem0518-gif/framefinder-movie-recommender.git
cd framefinder-movie-recommender
```

**Windows** — double-click `start.bat`, or run the following in PowerShell.

```powershell
python app.py
```

**macOS / Linux** — run the following in a terminal.

```bash
python3 app.py
```

Open http://127.0.0.1:8000/ in your browser. Keep the terminal open while using the app. Press Ctrl+C to stop it.

## Try it

1. Search for a title such as **Iron Man**.
2. Select **Find similar** on a movie card.
3. Use the bookmark button to save a movie to your watchlist.

The built-in catalog works offline. With internet access, search also uses public Wikidata records. Coverage depends on the available records.

## Optional TMDB integration

For TMDB search and movie posters, request an API Read Access Token from [TMDB](https://www.themoviedb.org/settings/api). Copy `settings.example.json` to `settings.json` and put the token in `tmdb_token`. Restart the app. You can also set the `TMDB_TOKEN` environment variable.

The local settings file is excluded from Git. Each teammate can use their own token.

## How recommendations work

The app ranks candidates by shared genres and, when available, story keywords. Ratings break ties. Public search uses Wikidata to find related films, while TMDB mode retrieves a genre-based candidate pool. The watchlist is stored in the current browser.

## Run tests

```bash
python -m unittest -v
```

On macOS or Linux, use `python3` if needed. Tests cover the local server, search, ranking, fallback behavior, and page IDs.

## Project files

| File | Purpose |
| --- | --- |
| `app.py` | Local server, movie sources, and recommendation ranking |
| `index.html`, `style.css`, `app.js` | Browser interface |
| `test_app.py` | Automated tests |
| `start.bat` | Windows launcher |
| `settings.example.json` | Optional TMDB configuration template |

Public movie data comes from [Wikidata](https://www.wikidata.org/). Optional TMDB data and images come from [TMDB](https://www.themoviedb.org/). This product uses the TMDB API but is not endorsed or certified by TMDB.
