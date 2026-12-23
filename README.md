# Dustbunny

A household cleaning app that runs inside Home Assistant. It plans the cleaning, shares it out between the people at home, and turns it into a bit of a game.

The features are inspired by [Sweepy](https://sweepy.com/). Dustbunny has its own name, code and drawings, and is not connected to Sweepy.

| | |
|---|---|
| Rooms and tasks | Rooms are proposed from your areas in Home Assistant, with chores that fit. Start with a minimal set of chores, or a full one. Add your own tasks, each with an effort of 1 to 3. |
| How often | Every so many days, on a fixed day such as the first Saturday of the month, or just once. |
| Cleanliness bars | Every task and room fades from green to yellow to red. Dust bunnies move in as it gets worse. |
| Smart schedule | Set the effort you have for each weekday. Everyone gets a daily list that fits, most overdue first. You can look a year ahead. |
| Sharing | Any number of people and homes. Tasks can belong to some people or take turns, and changes show up live on every device. |
| Children | Their work can wait for an adult's approval. A child without an account can use your device. |
| Motivation | Points, a leaderboard, a timeline, and streaks with wildcards that save a missed day. |
| Vacation | Freezes the bars and streaks, now or for dates you plan ahead. |
| Home Assistant | To-do lists, sensors, a calendar, events and actions for your dashboards and automations. Reminders go to the companion app. |

It is in Dutch and English, works without internet, and keeps its data in Home Assistant.

## Install

Copy the folder `custom_components/dustbunny` to `custom_components` in your Home Assistant configuration folder, and restart. Then follow the first setup below. It needs Home Assistant 2026.10.4 or newer.

[The guide](docs/home-assistant.md) has the details: who can do what, the entities and actions, examples, and what to do if something is wrong.

## First setup

This takes a few minutes. The screenshots are in Dutch, because Dustbunny follows the language of your Home Assistant profile. Below, the Dutch name of a button is in brackets.

### 1. Add the integration

In Home Assistant, go to **Settings** > **Devices & services** > **Add integration** (*Integratie toevoegen*). Search for `dust` and choose **Dustbunny**.

Not in the list? Check that you restarted Home Assistant after copying the folder, then refresh your browser.

<img src="docs/images/first-setup/1-add-integration.png" width="640" alt="Searching for dust in the Add integration window shows Dustbunny">

### 2. Say who cleans

- **Name of your home** (*Naam van je huis*), required: the name you see in the app. Home Assistant's own name is filled in already.
- **Who cleans here?** (*Wie maken hier schoon?*), optional: everyone with a Home Assistant account is filled in already. Remove someone with the cross, or add someone with **Add entity** (*Entiteit toevoegen*).

Include yourself, so the app knows who you are. Everyone starts as an adult. You can add children and change roles later in the app.

Choose **Submit** (*Verzend*).

<img src="docs/images/first-setup/2-home-and-people.png" width="420" alt="The form with the name of the home and the people who clean there">

### 3. Skip the areas

Home Assistant now shows a device for your home and one for each person, and asks which area they are in. You can leave this empty, because a home and a person don't belong in one room. Rooms you add later get the right area by themselves.

Choose **Skip and finish** (*Overslaan en voltooien*).

<img src="docs/images/first-setup/3-name-and-assign.png" width="420" alt="Home Assistant asks for the name and area of the home and the people">

### 4. Open Dustbunny

Choose **Dustbunny** in the sidebar. Look for this icon:

<img src="docs/images/first-setup/4-sidebar-icon.png" width="78" alt="The Dustbunny icon in the sidebar: a brush">

### 5. Pick your chores and rooms

You see the areas you set up in Home Assistant, by floor. Without any areas, you get a list of common rooms.

1. Choose which chores to start with:

   | | What you get | Suits you if |
   |---|---|---|
   | **Minimal** (*Minimaal*) | Only the essentials, on fixed Saturdays. The big jobs are spread over the year. | A robot vacuum does the floors, and you tidy and dust as you go. |
   | **Full** (*Volledig*) | Up to five common chores for every room, such as vacuuming and dusting. | You want to plan all the cleaning in Dustbunny. |

2. Tap a room to add it or leave it out. Green rooms are added. Minimal ticks only the rooms it has a chore for. Other rooms you tick start without chores, and you can add those yourself later.
3. Say how your home looks right now (*Hoe ziet het er nu uit?*). Dustbunny uses that to decide how clean the rooms start.
4. Choose **Add ... rooms with ... chores** (*... kamers met ... klusjes toevoegen*).

Would you rather add everything yourself? Choose **I'll start from scratch** (*Ik begin met een leeg huis*).

<img src="docs/images/first-setup/5-rooms-and-chores.png" width="360" alt="Choosing between Minimal and Full, and picking the rooms">

### 6. Set how much you want to clean

Set your own effort for each day with **-** and **+**. A quick chore is 1 point and a big one is 3. Zero is a day off.

Everyone starts with 6 on Saturday and 1 on the other days. Below the days you see whether that is enough for your chores. If it isn't, **Give me enough time** (*Geef me genoeg tijd*) sets it for you. With Minimal, make sure that at least one person has time on Saturday, or those chores are never planned.

Choose **Show today's list** (*Toon de lijst van vandaag*).

<img src="docs/images/first-setup/6-effort.png" width="420" alt="Setting the effort for each day of the week">

### 7. Look around

The setup is done. The app has four pages.

**Today** (*Vandaag*) shows your chores for the day. Tick one off when it is done, or pick another day to look ahead. With Minimal there is nothing to do until Saturday, so an empty list is normal.

<img src="docs/images/first-setup/7-today.webp" width="720" alt="The Today page without any chores planned">

**Rooms** (*Kamers*) shows how clean each room is. Open a room to see, add or change its chores. Add another room with **Add room** (*Kamer toevoegen*).

<img src="docs/images/first-setup/8-rooms.webp" width="720" alt="The Rooms page with a cleanliness bar for each room">

**Household** (*Huishouden*) shows who earned how many points, and what was done when. It fills up once you finish your first chore.

<img src="docs/images/first-setup/9-household.webp" width="720" alt="The Household page with the points for each person and the timeline">

**Settings** (*Instellingen*) is where you add people or another home and change your effort per day. Further down you can set a daily reminder and turn on vacation mode.

<img src="docs/images/first-setup/10-settings.webp" width="720" alt="The Settings page with homes, people and the effort per day">

## The code

- `custom_components/dustbunny/logic.py`: dates, cleanliness, the schedule and streaks
- `custom_components/dustbunny/household.py`: everything a household can do, and who may do it
- `custom_components/dustbunny/frontend/`: the app, in plain JavaScript modules with Preact, without a build step
- `tests/` and `test/`: the tests in Python and JavaScript

To run the tests you need Python 3.14, Node.js 24 and Linux, macOS or WSL:

```sh
pip install pytest-homeassistant-custom-component ruff mypy
pytest
npm test
ruff check . && ruff format --check .
mypy custom_components/dustbunny
```

## License

Dustbunny is available under the [MIT License](LICENSE).

It includes work by others, under their own licenses: [Preact](https://preactjs.com/) (MIT), [htm](https://github.com/developit/htm) (Apache 2.0), and the fonts Figtree and Gabarito (SIL Open Font License). The license texts are in [`custom_components/dustbunny/frontend/vendor/licenses`](custom_components/dustbunny/frontend/vendor/licenses).
