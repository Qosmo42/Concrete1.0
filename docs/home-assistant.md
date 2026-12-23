# Dustbunny for Home Assistant

Dustbunny plans the cleaning at home and shares it out. This integration runs the whole app inside Home Assistant: an item in the sidebar for everyone in the household, plus to-do lists, sensors and a calendar for your dashboards and automations. It works without internet and stores everything in Home Assistant itself.

It needs Home Assistant 2026.10.4 or newer.

## Install

1. Copy the folder `custom_components/dustbunny` to `custom_components` in your Home Assistant configuration folder. With the Samba share app that is `\\homeassistant.local\config\custom_components`. Create `custom_components` if it isn't there.
2. Restart Home Assistant.
3. Go to Settings, Devices & services, Add integration, and choose **Dustbunny**.
4. Enter these two settings:

| Setting | What it does |
|---|---|
| Name of your home | Shown in the app, and the name of the device. |
| Who cleans here? | People from Home Assistant. They start as adults. Those with a user account open the app as themselves. |

The [README](../README.md#first-setup) shows the first setup step by step, with screenshots.

The first time you open Dustbunny, it shows the areas you set up in Home Assistant, by floor. Pick the ones you want to keep clean, and which chores to start with:

- **Minimal** is chosen for you. It has only the essentials, all on Saturdays: the toilets every week, the bathroom every month, and big jobs such as the oven, the fridge and the windows every 3 or 6 months, spread over different Saturdays. It assumes a robot vacuum does the floors, and that you tidy and dust as you go. Rooms without such a chore are not ticked. Chores for the home as a whole go in a room called *Whole house*.
- **Full** gives each room a few common chores that fit, going by its name or icon, such as dusting, vacuuming and wiping the counters.

You can change every chore later. In the next step you set how much effort you have for each day. Everyone starts with 6 on Saturday and 1 on the other days. That suits the minimal chores, as long as someone keeps time on Saturdays. The full set needs more: the app says how much, and *Give me enough time* sets it for you. Areas you skip are offered again under Rooms, Add room. Without any areas you get a list of common rooms.

To update, replace the folder and restart. Your data is stored elsewhere, so it stays.

## Who can do what

- Everyone with a Home Assistant account who is in the household gets their own list and points.
- **Adults** change rooms, tasks, people and settings. **Children** see and finish their own chores, and you can have their work wait for approval.
- A child without an account uses your device: Settings, People, *Use as ...*. A PIN keeps them out of your profile.
- Other accounts see nothing. A Home Assistant administrator can add themselves.

## What you get

| For | Entities |
|---|---|
| The home | Cleanliness, chores left today, chores due, chores to approve, a calendar with the schedule, a vacation switch, and an event for each chore |
| Each room | Cleanliness and chores due |
| Each person | A to-do list for today, points this week and streak |

Names, and the entity ids made from them, follow the language of Home Assistant. A room made from an area is placed in that area. Other rooms go to the area with the same name, if there is one.

**Language.** The app follows the language in your Home Assistant profile, and messages on phones follow the language of Home Assistant itself. Dutch and English are included; other languages get English. The suggested chores are saved in the language you add them in.

**Once.** For a job that needs doing just once, choose *One-time task* in a room under Add tasks. Pick a day, and it is planned for that day, even if that is a day off. Or leave the day open, and it goes on the list on the first day with room for it. Once done it is gone from the room the next day. It stays in the history, and removing it there brings it back. It earns points, but doesn't count for how clean a room is.

**How often.** Any other task comes back some days after it was last done, or on a fixed day: a weekday (every Saturday, every 2 weeks on Monday) or a day of the month (the first Saturday, or the last Friday every 3 months). Under *Next time* you pick when a fixed day starts. Doing it a few days early or late doesn't shift the rhythm. A fixed day is planned even if that day is already full, but never for someone who has the day off. If you miss it, it goes on the list as soon as there is room, and otherwise on the same weekday a week later. On vacation it moves to the same weekday after you are back.

**Skipping and catching up.** *Skip today* takes a chore off today's list for the rest of the day; *Plan today again* under Settings brings it back. Did you do something earlier but forget to tick it off? Pick the day under *Done on*. If it isn't due again yet, it leaves today's list, and the days in between don't count as missed.

**Looking ahead.** Under Today you can browse a year ahead, by week or by month. The calendar in Home Assistant shows the same year. Today's list is fixed, and the days after it are a forecast: fixed days stay where they are, but other chores and who does them can still shift.

**Reminders** go to the Home Assistant companion app. Set a daily time under Settings in Dustbunny, or a time for one chore. Notifications for a single chore have a Done button, and those about a child's work an Approve button.

## Actions

**`dustbunny.complete_task`** marks a task as done. If it was already done that day, nothing happens, so a robot vacuum may run twice.

| Field | |
|---|---|
| `task` | Required. The name of the task. |
| `room` | Needed when several rooms have a task with this name. |
| `person` | Who did it: a name, or a person such as `person.anna`. Without it, you do if you run the action yourself. From an automation the chore is done, but nobody gets points. |
| `date` | The day it was done. Today if you leave it out. |

**`dustbunny.start_vacation`** freezes the bars and streaks. Its target is the vacation switch.

| Field | |
|---|---|
| `start` | First day. Today if you leave it out. |
| `end` | The day you are back. Without it, vacation lasts until you turn the switch off. |

## Examples

Replace the entity ids with your own.

The robot finished, so the floor is done:

```yaml
triggers:
  - trigger: state
    entity_id: vacuum.robot
    from: cleaning
    to: returning
actions:
  - action: dustbunny.complete_task
    data:
      task: Vacuum the floor
      room: Living room
```

Say it out loud when someone finishes a chore:

```yaml
triggers:
  - trigger: state
    entity_id: event.home_chore
    not_from: unavailable
conditions:
  - condition: state
    entity_id: event.home_chore
    attribute: event_type
    state: completed
actions:
  - action: tts.speak
    target:
      entity_id: tts.google_translate_en_com
    data:
      media_player_entity_id: media_player.kitchen
      message: >-
        {{ state_attr('event.home_chore', 'person') or 'The robot' }} finished
        {{ state_attr('event.home_chore', 'task') }}.
```

Other ideas: a to-do list card on the wall tablet, a light that turns red when the kitchen drops below 40%, or no game console until the chores for today are at zero.

## How it updates

Nothing is polled. Entities and open apps change the moment a chore does. Once a minute Dustbunny checks for reminders, and after midnight it plans the new day.

## Limits

- Renaming an area in Home Assistant doesn't rename the room in Dustbunny, or the other way around.
- You can add the integration once. Several homes fit in it: add them in the app, under Settings.
- Reminders need the companion app, linked to the account of that person.
- To-do lists can only tick chores on and off. Add and change tasks in the app.
- The leaderboard is only in the app.

## If something is wrong

| | |
|---|---|
| Dustbunny isn't in the list of integrations | Check that `custom_components/dustbunny/manifest.json` exists, without an extra folder in between. Restart, then refresh the browser. |
| "You're not in a home here yet" | An adult adds you under Settings, People, and picks your account there. |
| No reminders | Check that notifications for the companion app are on, that the person is linked to the right account, and that a time is set. |
| Forgot the PIN | Open Dustbunny on a device that isn't showing the child's profile, and remove the PIN under Settings, People. |
| Something else | Download diagnostics on the page of the integration. Names and PINs are left out. |

## Backup and removal

The data is in Home Assistant's own storage (`.storage/dustbunny`) and part of every Home Assistant backup.

To remove it, go to Settings, Devices & services, Dustbunny, and choose Delete in the menu. **This also deletes all rooms, tasks and history.** Then delete the folder `custom_components/dustbunny` and restart.

## For developers

The logic is in `household.py` and `logic.py`, without any Home Assistant code. `panel.py` and `websocket_api.py` serve the app in `frontend/`. The texts of the app are in English in the code, with the Dutch ones in `frontend/nl.js`. `quality_scale.yaml` tracks the integration quality scale rules. The README says how to run the tests.
