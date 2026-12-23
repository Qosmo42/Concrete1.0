# SplitLab browser and API smoke test

Start the app locally using the project README. Install Playwright and Chromium for your platform in this folder if needed:

```sh
npm install --no-save playwright
npx playwright install chromium
BASE_URL=http://127.0.0.1:8000 node browser-smoke.cjs
```

Set CHROMIUM_PATH for an existing Chromium executable and HEADED=1 for a visible window. Set SCREENSHOT_DIR to save a desktop screenshot. The test fixture is fictional and requires no network except for the local app. Third-party URL requests are blocked and fail the test.
