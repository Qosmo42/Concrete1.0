# Changelog

## Known gaps
- The page has been checked in a desktop browser on a copy of a real log. It is not built for a phone.
- Find show has only been run against stand-in answers, not against TMDB itself.
- Bringing an older log forward guesses the show or course from the title. "Blade Runner 2049" is left alone, but a course called "French 101" would become part "101" of "French". The file as it was is kept, and a part or title can be renamed afterwards.
- A show found on TMDB is capped at 500 episodes.
- The order of parts cannot be changed by dragging. Edit the list of parts still to do instead.
- A podcast lookup reaches only a show's latest hundred or so episodes. An audiobook lookup by title searches Audible's US catalogue; for a book from another country's site, paste its link.

## 0.5.0 - 2026-12-20
Rebuilt around a simpler idea: a show, course or book with its parts as a checklist.

**Your log is brought forward automatically.** The first time 0.5.0 opens a log from 0.4.x, each session whose title names a part ("Lesson 4", "S01E01") becomes a ticked part of its course or show, with its minutes, date and note kept. Everything else stays a single entry. The file as it was is saved as `backups/logbook-<language>-before-0.5.0.json`.

Added
- Shows, courses and books are added with a number of parts and what one is called, or with the names typed one per line.
- Done ticks a part with the minutes spent. Log records time against a part without ticking it, so an unfinished lesson still counts on the day you worked on it.
- Each stretch of time logged against a part can be changed or removed by itself.
- Find show fills in a show's episodes and their lengths from TMDB (your own key). Find audiobook fills in a book's chapters from Audible.
- An Apple Podcasts episode link in Quick log fills in the title and length.
- Languages can be added in Settings, and the page opens in the one used last.
- A History list of everything logged.
- The summary file also lists what is in progress, not started and recently finished, and each entry carries its part. Everything it held before is still there under the same names.

Changed
- The log file's `format` is now 2: `items` with `parts` and their `sessions`, `oneoffs`, `milestones`. The summary file keeps `format` 1.
- Unticking a part keeps its time. Time is taken off by removing the stretch itself.
- An hours milestone can be removed once your hours are back below it. A finished milestone is removed by reopening its item.

Removed
- The Next up buttons and the "Mark a show or course as finished" box. An item offers its own next part and is finished by ticking its last one, or with Mark finished.

## 0.4.1 - 2026-11-26
- Milestone and "last used" time stamps are now in UTC, so a summary marked as used from another machine compares correctly.

## 0.4.0 - 2026-11-26
- Milestones for hours, known words, and shows or courses you mark as finished, with a Milestones section showing how far the next ones are.
- A summary file (`logbook_summary-<language>.json`) kept up to date for scripts and assistants.
- `--summary` and `--mark-used` commands to refresh the summary and note that it was used.

## 0.3.0 - 2026-11-26
- Cards section: known words with their 7- and 30-day change, words being learned, cards studied and cards waiting, read from PathToFluent Waypoint's `waypoint_stats.json`.
- Settings: choose another folder for that file if it isn't in the data folder.
- Without the file, or with a damaged one, Logbook shows time only.

## 0.2.1 - 2026-11-26
- Clear button empties the form.
- Look up button next to Minutes, so a lookup can be asked for directly and always says what happened.
- Secure lookups now try the system's certificates when Python has none of its own (common on macOS), and a failed lookup says why.
- Episode titles can also be written 1x02. Pressing Enter waits for a lookup that is still running.

## 0.2.0 - 2026-11-26
- Next up buttons for the next lesson or episode in a series.
- Remembered titles offered as you type.
- Durations filled in from a YouTube link, or from TMDB for "Show S01E02" titles (optional key).
- Settings dialog: data folder, lookups on or off, TMDB key.

## 0.1.0 - 2026-11-26
- First version: log sessions, see totals by week, month and all time, edit and delete entries.
- One log file per language, a backup before every save, and a damaged log is never overwritten.
