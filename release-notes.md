Download `DiscordWidgetClips.exe` below and run it. You don't need to install anything else.

Your Discord account needs to have the Clips widget. Some users don't have it, and this tool can't turn it on.

1. Drop a video or GIF into the window and press Make clip.
2. Quit Discord from the tray icon and open it again.
3. Add the clip to the Clips widget on your profile.

The file is not code-signed, so Windows may say it protected your PC. Click More info, then Run anyway. If you would rather not run an exe, the same tool works as a script: see the README.

GitHub built this file from the source code in this repository. It includes FFmpeg (GPL v3), listed in `THIRD-PARTY.txt`.

New in 1.1.0:

- Videos can be up to one hour long. Before, everything after two minutes was cut off. In a test on one account, a clip of 59:50 (368 MB) uploaded to the widget and played for a friend. Discord doesn't publish its limit, so your account may differ.
- The app now takes the whole video by default. The new Length field lets you use only a part.
- Videos already in the right format are copied without quality loss, which takes seconds.
- Long videos that are too large are made smaller, to about 350 MB.
