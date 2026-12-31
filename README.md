# Discord Widget Clips

Put your own video or animated GIF in the Clips widget on your Discord profile. Discord itself only offers clips it recorded in a game. Videos can be up to an hour long.

> **You need the Clips widget on your account.** Some Discord users don't have it. Open your profile and press Add widget: if there is no clips gallery in the list, this tool can't turn it on. [See where the widget is](#where-to-find-the-widget).

<p align="center">
  <img src="docs/demo.gif" width="660" alt="A looping GIF playing in the Clips widget of a Discord profile">
</p>

Works on Windows with the regular Discord app. You don't need Vencord, BetterDiscord or any other client mod.

## Where to find the widget

Open your own Discord profile. The first tab shows your widgets, and the clips gallery is one of them. If it isn't there yet, press Add widget.

<p align="center">
  <img src="docs/widget-on-profile.gif" width="720" alt="A Discord profile with the Clips widget on the right side, personal details blurred">
</p>

To add a clip, press the + button in the corner of the widget.

## Download

Get `DiscordWidgetClips.exe` from the [latest release](https://github.com/Dekasiy/discord-widget-clips/releases/latest). It is a single file with nothing to install.

The exe is not code-signed, so Windows may say it protected your PC. Click More info, then Run anyway. GitHub builds the file from the code in this repository, and you can read the [build log](https://github.com/Dekasiy/discord-widget-clips/actions).

## Make a clip

1. Check that your profile has the Clips widget and that Discord has a Settings > Clips page. The Save to line in the app must show the same folder as that page. If it doesn't, press Change.
2. Drop a video or GIF into the window and press Make clip.
3. Quit Discord completely (tray icon > Quit Discord) and open it again.
4. Go to your profile, open the Clips widget and press the add button. The new clip is in the list.

By default the clip has no visible title and is tagged with a game called Exit, which has no icon on Discord. Discord does not offer clips without a game, so a small "Exit" caption may remain. Don't clear the title field in the widget, or the game name becomes large. You can pick another game or type a title before making the clip.

The app takes the whole video, up to one hour. To use only a part, set where it starts and how long it is. GIFs are looped and can be up to two minutes long. The widget plays clips without sound.

A video that is already in the right format is copied without quality loss, which takes seconds. Other videos are converted. That can take several minutes for a long one and uses about half of your processor, so you can keep playing meanwhile.

## Common questions

### I don't have the Clips widget. Can I get it?

Not with this tool. Discord decides which accounts have the widget. Update Discord and check again later.

### Do I need Nitro?

The tool doesn't check for Nitro or unlock anything. If you can add clips to the widget, you can use it.

### How long can a clip be?

Discord doesn't publish a limit for the widget. In a test on one account with paid Nitro (the full plan, not Basic), a clip of 59 minutes 50 seconds (368 MB) uploaded and a friend could play it from the profile. Your account may have a different limit, and Discord can change it. We haven't tested accounts with Nitro Basic or without Nitro.

The app keeps clips over two minutes under about 370 MB, so a long HD video gets a smaller picture: about 480p for a full hour. Choose a shorter part if you want it sharper.

### Discord shows an error after I add a long clip

Reopen your profile before you try again. In our test Discord showed an error, but the clip had uploaded and was in the widget. If it isn't there, try a shorter part.

### I have never recorded a clip in Discord

You can still use the app. In a test, a clip made without any earlier clips showed up in the widget's list. If the app can't find your clips folder, choose the one shown in Discord under Settings > Clips. If that folder doesn't exist yet, record one short clip in any game.

### My video is not in the list

Quit Discord from the tray icon, since closing the window leaves it running. The widget first suggests only three clips, so open the full list with the add button.

### A clip recorded by Discord is missing from the widget

This happens when you recorded the whole screen instead of a game window, so the file has no game tag. Drop the clip from your `Discord Clips` folder into the app to add one. The video itself stays the same. If the title field is empty, the clip's title is hidden too.

Undo tag changes puts the old tags back. They are kept next to your clips folder, in `Discord Clips - tag backup`. Quit Discord before using it.

## Run it as a script

Download the code with the green Code button, then install Python and ffmpeg:

```powershell
winget install Python.Python.3.12
```

```powershell
winget install Gyan.FFmpeg
```

Drag a video onto `Drop video here.bat`. `Choose game and title.bat` asks for the game and title, and `Restore original tags.bat` undoes tag changes. `python app.py` opens the window. Don't drop files with `&` in the name on the .bat files: Windows may run the rest of the name as a command. Rename such a file first or use the app.

## How it works

Discord stores a small block of data at the end of every clip: date, participants, title and game ID. The widget only lists clips that have a game ID. This tool writes that block into the file, along with your Discord user ID, which it reads from clips you already have. If it can't tell which ID is yours, it leaves the ID out. The game list is built into the app and updated with each release. The app does not modify Discord, log in to your account or send anything over the network.

## Before you use it

This is an unofficial project with no connection to Discord. Discord may block this method or remove a clip, and nobody can guarantee how it treats accounts that use it. Other people can see the clips in your widget, so use your own videos and check that they don't show private chats or someone else's face.

## License

The code in this repository is under the [MIT license](LICENSE). The exe also includes FFmpeg and other programs, each under its own license. They are listed in [THIRD-PARTY.txt](THIRD-PARTY.txt).
