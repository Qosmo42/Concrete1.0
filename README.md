# PathToFluent Logbook

Keep a log of the time you spend with a language. Add the show, course or book you are working through, tick off its episodes, lessons or chapters one at a time with the minutes you spent, and see your hours add up by week, by month and in total.

Part of the [PathToFluent](https://github.com/pathtofluent) tools. It works on its own.

## What it does today (0.5.0)

- **Shows, courses and books**: add one with its title and how many parts it has. Logbook lists them as "Lesson 1" to "Lesson 30", "Day 1" to "Day 100", or whatever you call them. You can type the names yourself instead.
- **Done** ticks a part: type the minutes and press Done. The next part is offered straight away, with your usual minutes filled in. If a part's name ends with a length, as in "S01E02 (52 min)", that is filled in instead.
- **Log** records time against a part you have not finished. The time counts on the day you enter, and the part stays open. Done later adds the last of the time and ticks it; leave the minutes empty if there is no more to add.
- Every stretch of time you logged can be changed or removed by itself. Unticking a part keeps its time.
- **Find show**: with a free TMDB key in Settings, type a show's name and Logbook fills in every episode, season by season, with its length.
- **Find audiobook**: type a title or paste an Audible link and the chapters fill in with their lengths. No login and no key.
- Each item shows how far through you are, its total time and a progress bar. Ticking the last part finishes it.
- **Quick log** for one-offs: a single video, a podcast episode, a conversation. Paste a YouTube or Apple Podcasts episode link and the title and length fill in. Type "Show name S01E02" and the length fills in from TMDB, if you have added a key.
- **One log per language**, with a switch at the top of the page. Add a language in Settings. Each has its own totals, streak and milestones.
- **Card numbers** from PathToFluent Waypoint, if you use it: known words and how they changed over 7 and 30 days, words being learned, cards studied, cards waiting. Logbook only reads Waypoint's `waypoint_stats.json`; it never opens Anki.
- **Totals** for this week, this month and all time, by type, plus your streak.
- **Milestones**: hours (10, 25, 50, 100, then every 100), known words (100, 250, 500, 1,000, then every 500), and each show, course or book you finish. Each is recorded once and dated the day you passed it.
- **History**: everything you have logged, newest first.
- One plain file per language (`logbook-es.json`) in a folder you choose. You can read it and back it up yourself.
- A backup of the previous version before every save. The last 10 are kept.
- If the log file is damaged, Logbook stops and tells you. It never writes over it.

### Coming from 0.4

The first time 0.5.0 opens a log written by an earlier version, it is brought forward by itself. "Pimsleur Level 1 Lesson 4" becomes the ticked part "Lesson 4" of a course called "Pimsleur Level 1", and "Salvador S01E01" becomes an episode of the show "Salvador". An entry that names no part, or that has a link, stays a single entry. Minutes, dates, notes and links are kept exactly. The file as it was is saved as `backups/logbook-<language>-before-0.5.0.json` and is never tidied away. The Next up buttons are gone: each item now offers its own next part.

See `SPEC.md` for the rules and what's planned.

## Run it

You need Python 3.9 or newer. There is nothing to install.

```
python3 logbook.py
```

The page opens in your browser. The first time, choose the folder where your log should live. Leave the terminal window open while you use it, and press Quit on the page when you're done.

## The summary file

Logbook keeps `logbook_summary-es.json` up to date beside your log: this week and last week, month and all-time totals, your streak, card numbers, what you have in progress and how far through each is, what you finished lately, milestones, and how far the next ones are. It holds only what you typed and the numbers, so a script or an assistant can turn it into a progress post without touching your log.

```
python3 logbook.py --summary --folder /path/to/your/folder     # refresh it without opening the page
python3 logbook.py --mark-used --folder /path/to/your/folder   # note that it was used; milestones stop counting as new
```

The marker is `logbook_summary_used-es.json`, holding `{"used": "2026-11-29T23:50:00"}` in UTC. A script may write that file itself.

## Privacy

Your log stays on your computer. Logbook has no accounts and only answers requests from your own machine.

The only time it goes online is a lookup you trigger: it fetches the public YouTube page for a link you paste, asks Apple's public catalogue about a podcast episode whose link you paste, asks Audible's public catalogue for a book you name, or asks TMDB about a show you name. Each sends only the title, link code or show number involved; TMDB is also sent your own key. It never signs in to anything and never reads your browser's logins. You can turn lookups off in Settings.

Your folder choice, your languages and your TMDB key (if you add one) are kept in `~/.pathtofluent/logbook-settings.json`.

## Tests

```
python3 tests/test_logbook.py
```

## The PathToFluent tools

| Tool | What it does |
|------|--------------|
| [Trailblazer](https://github.com/pathtofluent/trailblazer) | Turns a video and its subtitles into an Anki deck |
| [Waypoint](https://github.com/pathtofluent/waypoint) | Sorts sentence cards so the next one has exactly one unknown word |
| [Checkpoint](https://github.com/pathtofluent/checkpoint) | A single Complete button for chapter and lesson cards |
| [Scout](https://github.com/pathtofluent/scout) | Finds Netflix titles by country and original language |
| [Logbook](https://github.com/pathtofluent/logbook) | Logs your time with a language and tracks hours, known words and milestones |

## Licence

AGPL-3.0. See `LICENSE`.
