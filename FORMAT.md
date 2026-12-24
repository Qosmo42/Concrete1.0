# Click Recorder: how to write a recording

You are writing a recording for the **Click Recorder** browser extension. The user imports the file
(Click Recorder → Profiles → Import) and presses Play. Replay finds elements by their **visible text**,
waits up to 8 seconds for menus and dialogs to appear, and keeps going across page loads.

## The file

Save this as a `.json` file:

```json
{
  "name": "Delete first chat",
  "settings": { "repeat": 1, "speed": 1 },
  "steps": [
    { "action": "goto",  "url": "https://example.com/chats" },
    { "action": "click", "text": "More options", "wait": 1500 },
    { "action": "click", "text": "Delete" },
    { "action": "click", "text": "Yes, delete", "tag": "button" }
  ]
}
```

## Steps

Every step has an `action` and an optional `wait`: milliseconds to pause **before** the step
(default 800, or 0 for `goto`).

| action     | needs                  | does |
|------------|------------------------|------|
| `goto`     | `url` (http or https)  | Opens the page. Skipped if the tab is already there. |
| `click`    | `text` or `selector`   | Clicks it. |
| `dblclick` | `text` or `selector`   | Double-clicks it. |
| `right`    | `text` or `selector`   | Right-clicks it (opens a context menu). |
| `type`     | `text` or `selector`, and `value` | Puts `value` in a text box or dropdown. For a text box, `text` is its placeholder, label (aria-label) or name. |

To pick the element:
- `text`: the exact visible words on the button or link (case and extra spaces don't matter). Icon-only buttons
  (⋯, 🗑, ✕) have no words: use their tooltip / aria-label instead (for example "More options", "Delete").
- `tag` (optional): narrows the text search, for example `"button"`, `"a"`, `"input"`.
- `selector` (optional): a CSS selector. Use it only when there's no text, or the text appears several times.
  When `text` is given too, the selector is tried first and the text is the fallback.

## Settings (all optional)

| key         | meaning |
|-------------|---------|
| `repeat`    | how many times to run all steps; 0 = forever (default 1) |
| `speed`     | 2 = twice as fast, 0.5 = half speed |
| `interval`  | ms between every step, ignoring each step's `wait` (0 = use waits) |
| `jitter`    | ± % random change on each wait, to look human |
| `countdown` | seconds to count down before starting |
| `limit`     | stop after this many seconds (0 = never) |

## Tips
- Start with a `goto`, so the recording works from any tab.
- Give a longer `wait` (1500–3000) after a step that loads a new page or opens something slow.
- A step that opens a menu or dialog doesn't need a wait for it: the next step waits for its element.
- Passwords are never stored. Leave login steps out and have the user log in first.
