# Add a desktop (native) feature

The desktop app starts with **no plugins** and only the `core:default` permission: the web code
can't touch files, run programs or open URLs. Add native abilities one at a time, as narrowly as
possible. Anything you allow can be used by any script that runs in the window, including an
injected one if an XSS bug ever slipped through.

## Add a plugin

Example: let the app open links in the user's browser.

```bash
npm run tauri add opener
```

This installs the Rust and JavaScript packages, registers the plugin in `src-tauri/src/lib.rs`,
and adds a permission to `src-tauri/capabilities/default.json`. **Replace** the broad permission
it adds with a scoped one:

```json
{
  "permissions": [
    "core:default",
    {
      "identifier": "opener:allow-open-url",
      "allow": [{ "url": "https://*" }]
    }
  ]
}
```

Each plugin's page on https://v2.tauri.app/plugin/ lists its permissions and scopes.

## Common plugins and how to scope them

| Plugin      | Typical use              | Scope it to                                                   |
| ----------- | ------------------------ | ------------------------------------------------------------- |
| `opener`    | Open links, files        | `https://` URLs only                                          |
| `dialog`    | Open / save file pickers | Only the commands you call (`allow-open`, `allow-save`)       |
| `fs`        | Read / write files       | One folder, e.g. `$APPDATA/*`; never `$HOME/**`               |
| `deep-link` | OAuth callbacks          | Your one scheme                                               |
| `updater`   | Auto-update              | Signed updates only (the default)                             |
| `shell`     | Run programs             | Avoid. If unavoidable, one fixed program with fixed arguments |

## Your own Rust commands

```rust
#[tauri::command]
fn word_count(text: String) -> Result<usize, String> {
    if text.len() > 1_000_000 {
        return Err("Text too long".into());
    }
    Ok(text.split_whitespace().count())
}
```

Register it in `lib.rs` with `.invoke_handler(tauri::generate_handler![word_count])`. Treat
every argument as untrusted input: check sizes and values, never build shell commands or file
paths from it.

Then run `npm run desktop`, test, and keep `cargo clippy` clean (CI runs it with warnings as
errors).

## Detecting the desktop app

```ts
import { isTauri } from '@/lib/platform'

if (isTauri()) {
  const { openUrl } = await import('@tauri-apps/plugin-opener')
  await openUrl(url)
} else {
  window.open(url, '_blank', 'noopener,noreferrer')
}
```

Import plugins dynamically like this so the web build never loads them.
