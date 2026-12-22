# Contributing to BoliDiff

## Add a language example

1. Start with [the Hinglish example](src/bolidiff/cases/hinglish.json). Write an original, synthetic request with an initial choice and a natural correction.
2. Pin the correction and any essential context. Describe its meaning in English in the pull request. Do not include actual call data.
3. Keep the day example compatible with the demo by using numerals and no other numbers. For a new domain, provide an isolated adapter and an expected JSON outcome.
4. Add a test for the case, including the outcome after reduction. If you add a bundled demo language, update the CLI choices and README.

## Development

Create a virtual environment with Python 3.10 or newer. From the repository root, run

```sh
python -m pip install -e . ruff
python -m unittest discover -s tests -v
ruff check .
ruff format --check .
```

The test suite runs offline. Provider tests mock HTTP. Use a loopback sandbox with no external side effects for new integrations.

Small, focused pull requests are welcome. Include a synthetic before-and-after example for changes that affect the reducer. Confirm that the expected state and all pinned phrases survive. Review staged files for private data before pushing.

Contributions are licensed under the repository’s [MIT license](LICENSE).

## Website

GitHub Pages serves the static site from `docs/` on `main`. Preview it with `python -m http.server 8000 --bind 127.0.0.1 --directory docs` and open http://127.0.0.1:8000/. No bundler or API credentials are required.

The layout takes inspiration from [Saasnoir on Framer](https://www.framer.com/marketplace/templates/saasnoir/). The website runs entirely from this repository. Check both color themes on desktop and mobile when changing the interface.

Keep the examples in `docs/assets/examples.js` in sync with the corresponding Python cases. Run `node --test tests/playground.test.cjs` with Node.js 20 or newer to check the browser reducer and fixtures. The bundled fonts and icons retain their own licenses under `docs/assets/`.

The example in `docs/assets/appointment.mp3` is synthetic speech generated locally from the English fixture with [Kokoro](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX). The waveform peaks and phrase boundaries in `player.js` correspond to that file. If you change the sample, update all three together. Do not add recordings of real callers.
