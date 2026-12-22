---
project: Logbook
status: 0.5.0 built, awaiting my test
owner: PathToFluent
type: Python script with a browser page
created: 2026-11-26
updated: 2026-12-20
---

# PathToFluent Logbook

## 1. Goal
I want one place that records the time I spend with a language (shows, Pimsleur and Assimil lessons, podcasts, reading, conversation) next to my card numbers from Waypoint. A show, course or book goes in with its episodes, lessons or chapters, and I tick them off one at a time. "Working" means ticking a lesson takes a few seconds, time put into a lesson I have not finished still counts that day, each item shows how far through I am, I can see my hours and known words add up, and the data sits in a plain file that my tutor agent can read.

## 2. How I'll use it
1. I start a course or a show. I add it with its title and how many lessons or episodes it has. For a show I can have the episodes filled in from TMDB.
2. I finish a lesson or an episode. I open Logbook, find the item, type the minutes against the next part and press Done.
3. If I stop part-way through a lesson, I type the minutes and press Log. The time counts today and the lesson stays open. When I finish it I press Done with the rest of the time.
4. For a one-off, such as a single video, a podcast episode or a conversation, I use Quick log at the top.
5. Card numbers appear by themselves. Waypoint writes them each time it reconciles; I never type them.
6. I switch language at the top of the page. Each language has its own log.
7. My tutor agent can read the summary file to see my week and what I have in progress.

## 3. Rules

**Shows, courses and books**
1. An item is something with parts to work through: a show with episodes, a course with lessons or days, a book with chapters. It has a title, a type, its parts, and an optional link and note.
2. Types are: show, course, book, podcast, reading, conversation, other.
2a. When I add an item I say how many parts it has and what one is called, and Logbook names them "Lesson 1" to "Lesson 30". If I don't say, a show or podcast has episodes, a course has lessons, a book or reading has chapters, a conversation has sessions, anything else has parts. Or I type the names myself, one per line.
2b. An item has between 1 and 500 parts. No two parts of one item share a name, and no two items share the same title and type. Capital letters are ignored when comparing.
2c. I can change an item's title, type, link and note, and the parts still to do: rename them, remove them, or add more. Ticked parts are always kept. A part that has time logged against it cannot be removed from the list until that time is removed.
2d. Adding more parts carries the numbering on from the last one: after "Lesson 5" comes "Lesson 6", after "S01E08" comes "S01E09".
2e. I can delete an item. Deleting asks first; if time is logged against it, the question says how much, and that time comes off my totals.

**Logging time against a part**
3. Done ticks a part: it records the minutes and the date, and marks the part finished on that date. Log records the minutes and the date and leaves the part open.
3a. The date defaults to today. I can set any past date. A future date is refused.
4. Minutes must be between 1 and 1,440. Done may be pressed with the minutes left empty when time is already logged against the part; it then only ticks it.
4a. Each stretch of time counts toward the totals on its own date. A part's time is the sum of its stretches.
4b. I can change the minutes or date of any stretch, or remove it. Removing asks first.
4c. Unticking a part keeps the time logged against it and asks first. Time can also be added to a part that is already ticked.
4d. Parts can be ticked in any order. The page offers the first unticked one as "next".
4e. The minutes box starts with the length written at the end of the part's name, such as "(52 min)", less whatever is already logged. With no length in the name it starts with the time I put into the part I ticked most recently, or empty if this part already has time.

**Finishing**
5. Each language has its own log file and its own totals, streak and milestones. The page shows one language at a time, with a switch at the top, and opens in the one used last. Languages are added in Settings.
5a. An item is not started, in progress, or finished. It is in progress once any time is logged against it or a part is ticked.
5b. Ticking the last part finishes the item, dated the day of its latest part. I can also mark it finished by hand while parts remain; the page asks first.
5c. I can reopen a finished item. Unticking a part of a finished item reopens it, and so does adding more parts to one that was complete. Logging more time against a finished item leaves it finished.
5d. Finished items are hidden behind a "Show finished" switch. Nothing else is ever hidden.

**Quick log**
6. A one-off has a title, a type, minutes, a date, and an optional note and link. It is not on the list of shows, courses and books and has no parts. I can edit or delete any one-off; deleting asks first.
7. Two one-offs with the same title, date and minutes are allowed, but Logbook asks "log it again?" before saving the second.
7a. A Clear button empties What, Minutes, Note and Link without saving anything.
7b. A Look up button asks for the duration directly, and always says what happened or why not.
8. Titles I have used before are offered as I type. If I type the title of something on my list, the page says so and points me to it.

**Finding a show or a book**
9. When adding an item I can type a show's name and press Find show. Logbook lists up to five matching shows from TMDB; choosing one fills in the title, the type and every episode, season by season, named like "S01E02 Its title (52 min)". Specials are left out. This needs my TMDB key.
9a. Find audiobook does the same from Audible's public catalogue, by title or by Audible link, with no key.
9b. Nothing is saved until I press Save, and I can change the list first. If a lookup fails, a short note says why and the form stays as I left it.

**Durations from a link or a title**
10a. If I paste a YouTube link, Logbook fills in the title and duration from the public page. No login is used.
10b. If I type a show and episode in Quick log ("El crimen de Pazos S01E02"), Logbook looks up the episode's running time in TMDB, using the same free key as Scout. This is optional and off until I add a key.
10e. If I paste an Apple Podcasts episode link, Logbook fills in the title (the show's name, then the episode's), the length and the type from Apple's public catalogue. No login and no key.
10c. If a lookup fails or there is no internet, the form stays as I left it and I type the duration myself. A lookup never blocks saving.
10d. Logbook never signs in to anything and never reads my browser's logins. A Netflix link is kept on the entry as a link only.

**Card numbers**
11. Logbook reads card numbers from a stats file that Waypoint writes. It never opens Anki and never reads my collection.
12. The stats file holds one line per day and language: date, known words, words being learned, known sentences, cards studied so far, cards ready, cards waiting. A second reconcile on the same day replaces that day's line.
12a. If the stats file is damaged, Logbook says so in the Cards section and carries on with time only. The log is not affected.
12b. A line dated after today is ignored. If Waypoint hasn't run lately, the newest line is shown with its date.
13. If the stats file is missing, Logbook works as normal and shows time only.
14. Logbook never writes to the stats file, and Waypoint never writes to the log. Either tool works without the other.
14a. Time spent on Anki reviews is not counted as hours. Card numbers are shown beside the hours, not added to them.

**Totals**
15. The page shows hours for this week, this month and all time, in total and by type. Time logged against parts and one-offs both count, each on its own date.
15a. Each item shows how many of its parts are ticked, its own total time, and a progress bar. Items in progress are listed first, most recently worked on at the top.
15b. A History list shows everything logged, newest first.
16. A week runs Monday to Sunday.
17. The page shows known words today and the change over the last 7 and 30 days, when the stats file has those days.
18. A streak is the number of days in a row, ending today or yesterday, with any time logged.

**Milestones**
19. Milestones are: total hours at 10, 25, 50, 100, then every 100; known words at 100, 250, 500, 1,000, then every 500; each show, course or book I finish.
20. A milestone is recorded once, dated the day it was first passed. Taking time off later does not remove an hours milestone by itself.
20a. Reopening an item removes its finished milestone. I can remove an hours milestone myself only when my hours are back below it. A known-words milestone can't be removed.
20b. The page shows how far I am from the next hours and known-words milestones.

**The hand-off**
21. After every change, and whenever the page loads, Logbook brings that language's summary file up to date: this week's and last week's totals and entries, this month's and all-time totals, the streak, card numbers, items in progress with how far through each is, items not started, items finished in the last 30 days, how far to the next milestones, every milestone, and the milestones that are new since the summary was last used for a post.
21a. "Last used" is a small marker file. Running `python3 logbook.py --mark-used --folder <folder>` sets it to now. Until it exists, every milestone counts as new.
21b. `python3 logbook.py --summary --folder <folder>` brings the summary up to date without opening the page, so a scheduled job can refresh it first.
22. Logbook does not write posts and does not talk to X. Drafting belongs to the agent; posting needs my approval each time.
23. The summary holds only what I typed and the numbers. No file paths, no account names, no links.

**Safety of the data**
24. The log is one plain file I can open, read and back up myself.
25. Before each save, Logbook keeps the previous version as a backup copy. It keeps the last 10.
26. If the log file can't be read, Logbook stops and says so. It never starts a fresh log over a broken one.

## 4. Examples

| # | Given | Expected |
|---|-------|----------|
| 1 | I type "Pimsleur Spanish L1 Lesson 5", type course, 30 min | Entry saved for today. Week and all-time totals rise by 30 minutes. |
| 2 | The next day I open Logbook | A one-tap button offers "Pimsleur Spanish L1 Lesson 6", course, 30 min. |
| 3 | I log "El crimen de Pazos S01E01", show, 52 min | Saved. Next time the button offers "El crimen de Pazos S01E02", show, 52 min. |
| 4 | I enter a duration of 0, or leave it blank | Refused with a plain message. Nothing saved. |
| 5 | I log the same title, date and duration twice | Logbook asks "log it again?". Yes saves a second entry; no saves nothing. |
| 6 | The Waypoint stats file does not exist | The page shows time totals, and "No card numbers yet" where the word counts would be. |
| 7 | Waypoint reconciles three times in one day | The stats file has one line for that day, holding the last numbers. |
| 8 | My all-time total goes from 99 h 40 min to 100 h 10 min | A "100 hours" milestone is recorded with today's date and appears in the summary. |
| 9 | I then delete a 60-minute entry, taking me back under 100 hours | The total drops. The milestone stays recorded and is not announced a second time when I pass 100 again. |
| 10 | I log on Mon, Tue, Wed, skip Thu, log Fri | On Friday the streak is 1. |
| 11 | I set the date to tomorrow | Refused. |
| 12 | The log file is damaged | Logbook shows an error naming the file and the newest backup. It saves nothing until I fix or restore it. |
| 13 | I paste a YouTube link while online | Title and duration fill in. I can change either before saving. |
| 14 | I paste a YouTube link with no internet | Nothing fills in, a short note says the lookup failed, and I can still type and save. |
| 15 | I switch the page to French and log a lesson | It goes into the French log. Spanish totals, streak and milestones do not change. |
| 16 | I add the course "Pimsleur French 1" with 30 parts | It appears as not started, 0 of 30, with "Lesson 1" to "Lesson 30". No totals change. |
| 17 | I type 20 against Lesson 1 and press Log | The course shows 0 of 30 and 20 min. Today's total rises by 20. Lesson 1 is still open and shows 20 min so far. |
| 18 | Two days later I type 15 against Lesson 1 and press Done | Lesson 1 is ticked with 35 min. The 20 stays on the first day and the 15 counts on the second. Lesson 2 is offered next. |
| 19 | I press Done on a lesson with time logged and the minutes left empty | It is ticked. No time is added. |
| 20 | I untick a lesson | It is open again and keeps its time. A finished course is in progress again and its milestone is removed. |
| 21 | I open a log written by 0.4.1 holding "Pimsleur Level 1 Lesson 4", "Salvador S01E01" and a YouTube video | A course "Pimsleur Level 1" with "Lesson 4" ticked, a show "Salvador" with "S01E01" ticked, and the video as a single entry. All-time minutes are unchanged. The old file is in `backups/` as `logbook-es-before-0.5.0.json`. |
| 22 | I find the show "Lupin" and choose it | The title, the type and every episode fill in, each ending with its length. Nothing is saved until I press Save. |

## 5. Not doing
- No posting to X or anywhere else. No accounts, no passwords, no keys.
- No reading of Anki's collection or database.
- No timers or automatic tracking of what I watch. I log it myself.
- No signing in to Netflix or any other service, and no reading of my browser's logins.
- No Netflix history import in the first version.
- No logging from my phone for now. Everything is done on my Mac.
- No counting of Anki review time.
- No charts in the first version. Numbers first.

## 6. Inputs and outputs
- **Reads:** `logbook-es.json` (one file per language: items with their parts and the time logged against each, one-offs, milestones); `waypoint_stats.json` (written by Waypoint, optional).
- **Writes:** `logbook-es.json`; `logbook_summary-es.json` (for the agent); `logbook_summary_used-es.json` (the "last used" marker, only when asked); `backups/logbook-es-<date-time>.json`; `backups/logbook-es-before-0.5.0.json` (once, when an older log is brought forward).
- **Folder:** one data folder that I choose the first time I run it and can change in settings. Nothing is hard-coded. I'll start with my existing hand-off folder.
- **Settings I can change:** data folder; where the Waypoint stats file is; languages; the type list; TMDB key (optional); link lookups on or off; the milestone steps; the day the week starts.
- **Needed from Waypoint:** a small change so each reconcile writes that day's line to `waypoint_stats.json` in a folder I choose (off by default).

## 7. Where it runs
- My Mac, and anything else with Python 3.9 or newer. Standard library only, nothing to install.
- One file, `logbook.py`. Running it opens the page in my browser, the same way Trailblazer does.
- Works with no internet. Only the optional link and title lookups need it.

## 8. Decisions made

| Decision | Why |
|----------|-----|
| Its own tool, not part of Waypoint | It tracks time, not cards. Each tool stays small and works alone. |
| Named Logbook | Logging is what it does daily; milestones come out of it. |
| Card numbers arrive through a file Waypoint writes | Keeps Logbook out of Anki and keeps both tools standalone. |
| Plain JSON file, not a database | I can read it, back it up, and an agent can read it with no extra tools. |
| The agent drafts, I approve, then it posts | It's my public voice. |
| Weekly post plus milestone posts | Daily numbers are dull; weekly ones mean something. |
| Milestones are never un-recorded | Avoids announcing the same one twice. |
| Browser page, like Trailblazer | Same look and habits; nothing new to learn. |
| Settings (the folder choice) live in `~/.pathtofluent/logbook-settings.json` | Keeps my personal path out of the tool's own folder and out of the repo. |
| A missing duration is refused by Logbook itself, not by the browser | One plain message for every bad duration. |
| "Same title" for the log-it-again question ignores capital letters | "lesson 5" and "Lesson 5" are the same session. |
| Tapping a "Next up" button fills the form; I still press Add | Episode lengths vary, so I get to see the duration before it is saved. |
| An entry with a link never produces a "next one" | A YouTube video called "Easy Spanish 301" has no predictable 302. |
| The TMDB key is kept in the settings file in my home folder and never sent to the page | It stays out of the data folder, the log and the repo. |
| Lookups only ever fetch addresses Logbook builds itself, on youtube.com and themoviedb.org | A pasted link can't make Logbook fetch anything else. |
| "Cards studied" is the running total of cards studied at least once, not a per-day count | Waypoint already has it for free, and the difference between two days gives the daily figure. |
| The stats file is looked for in the data folder unless I point Settings somewhere else | One folder to think about by default. |
| The summary carries last week as well as this week | A draft written on Monday morning still has a full week to talk about. |
| On first use, every milestone already passed is recorded and counts as new | The agent drafting a post should mention only the highest of each kind. |
| The draft reaches me as a phone notification in the scheduled task's own chat, and I approve by replying there | No extra app or inbox to check. |
| After I approve, the agent posts through Chrome on my Mac and then writes the "last used" marker itself | The scheduled job can't run `logbook.py`, which lives outside the folder it is allowed to see. |
| Time stamps on milestones and the marker are UTC | The job's clock and my Mac's clock are in different zones. |
| The weekly job runs Sundays at 5:47pm my local time | A few minutes off the hour avoids busy scheduling slots; my assistant moves the zone when I travel. |
| One log per language | Keeps each language's numbers clean and separate. |
| Anki review time is not counted | The card numbers already show that work. |
| Mac only for now | Simpler; phone logging can come later. |
| Durations come from public pages and TMDB, never from my logins | A local script can't safely use my browser's sign-ins, and shouldn't. |
| The show, course or book is the thing I track, with its parts as a checklist under it (20 December 2026) | That is how I think about study: this course, lesson by lesson. Typing a full title for every session, and the Next up buttons that went with it, are gone. |
| Time logged without ticking sits on the lesson, as dated stretches, not on the course as a whole | I chose this on 20 December 2026. A lesson done over two days shows both days. |
| A show works like a course, with its episodes as parts | I chose this on 20 December 2026. |
| French is added beside Spanish, not in place of it | I chose this on 20 December 2026. The Spanish log stays and can be switched to. |
| Unticking keeps the time; time is removed stretch by stretch | The tick says the part is finished, the stretches say when I worked. Mixing the two lost time by accident. |
| Done with the minutes empty is allowed only when the part already has time | A part with no time at all is nearly always a slip. |
| A part with time against it can't be dropped from the list | Editing the list of parts must never take time off my totals silently. |
| Changing an item's title does not finish it, even if every part is ticked | A course brought forward from an older log has only the lessons I logged; it is not finished. |
| Bringing an older log forward: an episode number or a word such as "Lesson" before the number names a part; a show's bare number does not; an entry with a link stays single; only shows, courses, books, podcasts and reading are grouped | "Blade Runner 2049" is a film, "Pimsleur Level 1 Lesson 4" is a lesson, and a YouTube video has no next one. |
| The older file is kept under a name the ten-backup tidy never touches | It is the only copy in the old shape. |
| The summary file keeps every key it had and its `format` 1 | Anything that already reads it keeps working. |
| Episodes from TMDB are named "S01E02 Title (52 min)"; a title that is only "Episode 2" is left out | The season and number sort and stay unique; the length fills the minutes box. |
| The page remembers the language used last | I open it and it is where I left it. |
| Weekly draft reaches me Sunday 6pm local time; the approved post goes out Monday 9am US Eastern | The week closes Sunday; Monday morning is a reasonable first slot. Revisit after two months of X analytics. |

## 9. Open questions
- [ ] Me: keep an eye on how often TMDB has the running time for the shows I watch.
- [ ] Claude: check what Netflix's viewing-history download contains today (for a later stage).

## 10. Build stages
- [x] **Stage 1:** `logbook.py` with the quick-add form, the entry list, edit and delete, totals, backups. Time only.
- [x] **Stage 2:** Fast entry: remembered titles, next-in-series suggestions, one-tap buttons, YouTube link and TMDB lookups.
- [x] **Stage 3:** Waypoint writes `waypoint_stats.json`; Logbook shows card numbers and their change.
- [x] **Stage 4:** Milestones and `logbook_summary.json`.
- [x] **Stage 5:** The tutor agent's weekly routine: read the summary, draft a post, send it to me for approval.
- [x] **Stage 6:** Version 0.5.0. Shows, courses and books as checklists; Log and Done on each part; older logs brought forward; languages added in Settings; shows from TMDB, audiobooks from Audible, podcast links.
- [ ] **Later:** charts; Netflix history import; logging from my phone; Trailblazer adds an entry suggestion for each episode it builds.

## 11. How to check it works
- Stage 1: run `python3 logbook.py`, add the entries from examples 1, 3 and 4, and compare the totals by hand. Open `logbook-es.json` and confirm the entries are readable. Add one more entry and confirm a file appears in `backups/`.
- Stage 2: examples 2, 3, 5, 13 and 14.
- Stage 3: reconcile in Anki, then reload Logbook and compare the known-word count with Waypoint's "Show numbers".
- Stage 4: examples 8 and 9, using a test log with made-up hours.
- The rules about totals, streaks, series and milestones will have automated tests. The browser page and the Anki side can only be checked on my Mac.

## 12. Instructions for Claude
- Read this whole file before writing anything.
- Build only the next unchecked stage, then stop and tell me what to test.
- If a rule is unclear or two rules conflict, ask me before building. For small details not covered here, decide, and record the choice under "Decisions made".
- Check the examples in section 4 against the code and tell me which pass.
- Tell me plainly what you could not test.
- Original code only. AGPL-3.0, like the other tools.
- Nothing private in the repo: no names, no personal paths, no chat links, no keys.
- When done, update: status, the stage checkboxes, "Decisions made", and the log.

## 13. Log
- 2026-12-20: 0.5.0 built. Shows, courses and books are checklists; Log records time against a part without ticking it; older logs are brought forward and the old file kept. 39 tests pass. Checked in a browser on a copy of my Spanish log: the six entries came through as one course, one show and four single entries with the same 6 h 55 min; added a course, pressed Log then Done, changed and removed a stretch, unticked, continued the migrated course from Lesson 5, added French and switched back. Not yet run by me. Not tried: Find show against TMDB itself (stand-in answers only), Find audiobook and the podcast link on the page, my real data folder, a phone. The weekly post job and the X account were closed on 29 November 2026; rules 21a and 22 are kept for the record.
- 2026-11-26: Stage 5 set up: a scheduled task drafts the weekly post on Sundays, sends two versions for approval, posts the approved one and writes the marker. Logbook 0.4.1 (UTC stamps). The first real run is the test; nothing about the routine has run yet.
- 2026-11-26: Stage 4 built, version 0.4.0: milestones (hours, known words, finished shows and courses), the Milestones section, `logbook_summary-es.json`, the last-used marker, and the `--summary` / `--mark-used` commands. 39 tests pass (adds examples 8 and 9). Page checked in a headless browser. Not yet run on my Mac. Next: stage 5, the weekly draft routine.
- 2026-11-26: Stage 3 built. Logbook 0.3.0 shows a Cards section from `waypoint_stats.json`; Waypoint 0.7.0 writes that file when a "Daily numbers folder" is chosen. 30 Logbook tests and 6 new Waypoint tests pass, including one that reads a file written by Waypoint's own code (examples 6 and 7). Page checked in a headless browser. Waypoint's new setting and the write at reconcile are untested inside Anki. Real lookups confirmed working by me on my Mac.
- 2026-11-26: 0.2.1 after first Mac test. YouTube lookup had failed with "no connection" and the episode lookup showed nothing. Added: certificate fallback and real failure reasons, a Look up button, a Clear button, 1x02 titles. 24 tests pass. Real lookups still unconfirmed.
- 2026-11-26: Stage 2 built, version 0.2.0: Next up buttons, remembered titles, YouTube link and TMDB episode lookups, Settings dialog. 22 automated tests pass (adds examples 2, 3, 13, 14). Page checked in a headless browser with stand-in answers for YouTube and TMDB. The real YouTube and TMDB lookups have NOT been tried: my build machine can't reach either site. Next: my test of both lookups, then stage 3.
- 2026-11-26: Stage 1 built as `logbook.py` 0.1.0. 14 automated tests pass (examples 1, 4, 5, 10, 11, 12, 15 and the totals, backup, edit and delete rules). Page checked in a headless browser: add, duplicate question, edit, delete, folder picker. Not yet run on a Mac. Next: my test, then stage 2.
- 2026-11-26: Open questions answered: hand-off folder (selectable), Mac only, no Anki time, one log per language, weekly draft Sunday evening, durations from YouTube links and TMDB.
- 2026-11-26: Idea shaped in chat and spec written. Nothing built. Next: my review, answers to the open questions, then stage 1.
