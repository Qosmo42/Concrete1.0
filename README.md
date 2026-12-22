![Keyprint — A baseline and a slower simulated attempt](research/keyprint.svg)

# Keyprint · Keyboard Fingerprint

**Giorgi Inashvili** · Python, JavaScript and FastAPI · Windows and Linux · [ქართული ინსტრუქცია](research/ka.md)

[Live demo](https://giorgi-inashvili.github.io/keyprint/) · [Server field report](https://github.com/Giorgi-Inashvili/keyprint/issues/new?template=server-test.yml) · [Test runs](https://github.com/Giorgi-Inashvili/keyprint/actions/workflows/tests.yml)

What changes when you type the same phrase on a different keyboard?

Keyprint measures the gap between presses and how long each key stays down. In the **New keyboard** simulation a single attempt scores 44% against one reference and 90% against another. Toggle the profile to see which pairs account for the difference. Both numbers describe similarity on one artificial example.

| Try it | What happens |
| --- | --- |
| [Offline app](#run-the-offline-app) | Explore the plots, type eight samples and compare your own attempts. All analysis runs in the browser. |
| [Private server trial](pilot/README.md) | Run Python on your own machine or server. With consent, it scores a public test phrase and returns counts for each condition. |
| [Benchmark](#results-on-human-typing) | See what changed when the same algorithm was tested on later sessions from real typists. |

**Use a test phrase only.** The model misses genuine attempts and sometimes matches a different typist. A match never grants access. Run the experiment separately from authentication.

## Run the offline app

For offline use, extract the whole project folder first. The interface supports English and Georgian. Use a current desktop browser with a physical keyboard for live testing.

| Platform | Start |
| --- | --- |
| Windows | Double-click [START_WINDOWS.bat](START_WINDOWS.bat) |
| Linux desktop | Run `sh START_LINUX.sh` from the project root. The [launcher](START_LINUX.sh) uses xdg-open or GIO. |
| Either OS | Open [docs/index.html](docs/index.html) directly, or run `python demo.py` with Python 3.10+ |

The offline page uses bundled fonts and has no analytics, network API, package dependencies or build step. To create one portable HTML file, run `python tools/standalone.py`.

## Test on your server

**If you run Keyprint on your own server, I'd appreciate a short field report.** Did the second or third attempt on a new keyboard match more often? Did switching back help? Setup problems and unexpected results are just as useful as successful tests.

The [integration guide](pilot/README.md) includes Windows and Linux commands, a private SSH setup, an [authenticated FastAPI adapter](pilot/staging.py) and the [browser client](pilot/web/trial.js). For a quick check, run the following from the project root in an activated Python 3.10+ virtual environment.

```sh
python -m pip install -r pilot/requirements.txt
python -m pilot
```

Open [the private trial](http://127.0.0.1:8765/keyprint/) on the same computer. You can also run `python -m pilot.check` in a second terminal in the same environment. The check uses synthetic data. Keep the standalone process on loopback.

**Share feedback** through **Issues → New issue → Server field report**, or comment on an existing issue about the same setup. The [report form](.github/ISSUE_TEMPLATE/server-test.yml) asks for general environment details and counts. Use **Preview field report** to check the summary before copying it. Nothing posts automatically. Please omit personal data, host details, raw timings and credentials.

## A one-minute offline experiment

1. Select **Tired hands** and switch from **Raw** to **Adjusted**. The typical gap grows by 27.4% in this simulated trace. Switching the chart changes only the view.
2. Open **Adjust timing** and increase the pause at **t → L**. A large interruption can trigger review even with a high average score.
3. Select **New keyboard**, then **Use second profile**. The attempt stays fixed. Only the reference changes.
4. Compare **Different typist** with **Pasted text**. One has a different rhythm. The other has no usable rhythm to score.

### Try your own keyboard

Practice a disposable phrase such as `OrbitLane12`. In **My profile**, type it eight times on a physical keyboard. Release the keys before pressing Enter. Backspace clears the current attempt. Keep the random profile key shown at the end if you want to add a context or move devices.

- **Slower pace** and **Second keyboard** are optional profiles in **Profile settings**. Each takes eight fresh samples. Choose one before verification. Ordinary attempts never change it.
- To move devices, export the encrypted file, transfer the key separately, then import both in the new browser. An import replaces the current session. Keep the file and key private.
- The latest attempt has an outline. Character labels are opt-in for one correct manual attempt. The CSV uses positions and includes sensitive timings. Keep it out of version control.
- Reloading clears the live session. Keyprint cannot recover a lost profile key. The simulator works with touch, but live sampling expects physical key press and release events.

## Results on human typing

The [CMU benchmark](https://www.cs.cmu.edu/~keystroke/) contains 51 typists entering the same phrase across eight sessions. The development split included 24 participants and the evaluation split held out 27. The table shows the fraction of attempts that matched at a fixed threshold. Higher is better in the same-person column. Lower is better in the other-person column.

| Eight enrollment samples | Usable profiles | Same-person matches | Other-person matches |
| --- | ---: | ---: | ---: |
| First eight of session 1 | 25/27 | 399 / 5,000 (7.98%) | 418 / 13,000 (3.22%) |
| Last eight of session 1 | 25/27 | 1,615 / 5,000 (32.30%) | 481 / 13,000 (3.70%) |
| Last eight of session 4 | 26/27 | 2,983 / 5,200 (57.37%) | 294 / 13,520 (2.17%) |

All test attempts come from sessions 5–8. Each row excludes profiles with an invalid enrollment sample. Different rows can exclude different participants. Practice, elapsed time and the choice of participants may all contribute to the difference. The dataset does not isolate fatigue or device changes. Those scenarios are [separate simulations](research/evaluation.md#synthetic-stress-test).

The trade-off matters. In the last row the old interval rule matched **35.48%** of same-person attempts and **0.86%** of other-person attempts. Keyprint catches more genuine attempts and also makes more false matches. A product would need independent verification and a much stronger evaluation.

[Evaluation protocol and counts](research/evaluation.md) · [Model and worked example](research/model.md) · [Security and privacy](SECURITY.md) · [ქართული გზამკვლევი](research/ka.md)

## Code map

| Start here | What to inspect |
| --- | --- |
| [pilot/routes.py](pilot/routes.py) and [pilot/session.py](pilot/session.py) | Participant checks, short-lived trials, fixed enrollment and per-condition counts |
| [capture.js](docs/assets/capture.js) | How input events are paired with presses and releases, including overlaps and paste |
| [rhythm.js](docs/assets/rhythm.js) and [dynamics.py](dynamics.py) | The same scoring rule in the interactive demo and in the offline evaluation |
| [vault.js](docs/assets/vault.js) | Phrase verification, authenticated export and schema checks |
| [app.js](docs/assets/app.js) and [view.js](docs/assets/view.js) | Enrollment state, context selection, chart and evidence table |
| [fingerprint.py](fingerprint.py) | The original gap-only Python API and experimental comparison rules |
| [evaluate_cmu.py](evaluate_cmu.py) and [benchmark.py](benchmark.py) | Real and synthetic experiments |

## Verify locally

Python 3.10+ runs the model and benchmarks with its standard library. Node.js 22+ runs the browser logic tests. The optional UI suite uses Playwright.

```sh
python -m unittest discover -s tests -v
node --test tests/vault.test.js
python tests/parity.py
python benchmark.py
```

The parity check compares both scorers on 6,400 artificial traces and checks the trained template on shared input. [GitHub Actions](.github/workflows/tests.yml) also exercises both the source demo and the standalone build without network access during the browser tests.

```sh
python -m pip install "playwright>=1.50,<2"
python -m playwright install chromium
python tests/browser.py
python tools/standalone.py
python tests/browser.py Keyprint.html
```

The optional server and browser integration suite runs on Windows and Linux in the workflow. After installing Playwright and Chromium, run it locally with the following commands.

```sh
python -m pip install -r pilot/requirements.txt "httpx>=0.27,<1"
python -m unittest discover -s tests -p "pilot_*.py" -v
```

## Publish the offline demo

To publish the demo from a fork, select **Settings → Pages → Deploy from a branch → main → /docs**. See the [GitHub Pages guide](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

[GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/creating-a-github-pages-site) serves the static demo. Run Python on your own server. The footer detects the default project URL on github.io and links to that repository's guide and field report form. On other hosts the button shows setup instructions. Keep [the issue form](.github/ISSUE_TEMPLATE/server-test.yml) on the default branch and enable Issues to receive reports.

## Project notes

Keyprint grew out of a Python/Tkinter prototype called Keyboard Fingerprint. Version 3 moves the interactive layer to the browser so anyone can try it locally. The Python reference remains separately testable.

You're welcome to run and adapt this code for private evaluation on a server you control. Keep the project credit and third-party notices with your test copy. This invitation covers testing only. Contact the author through the project before other uses.

[Data and font credits](THIRD_PARTY.md) · [Changes since v2.1](CHANGELOG.md)
