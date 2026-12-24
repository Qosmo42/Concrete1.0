# PS5 14.00 crash recovery — what to do

If the PS5 crashes, freezes, or boots into **Safe Mode** after using the
jailbreak, the console is not dead. You can restore it yourself by reinstalling
the official **PS5 14.00 Recovery PUP** from a USB drive.

> **Data loss warning:** reinstalling the system software erases all user data
> on the console — saves, screenshots, captures, installed games, accounts, and
> homebrew. This is a known risk of the current jailbreak. The final version
> will remove this risk or reduce it to a minor concern.

## What you need

- A USB drive formatted **FAT32** or **exFAT**.
- The official **PS5 14.00 Recovery PUP** (not the smaller standard update PUP).

Download it from the MidnightChannel archive:

**https://archive.midnightchannel.net/SonyPS/Firmware/download/7ec8dd8a6f518370422844d2c9d670316774d3dc9d52d78a676a3452ff63c556/PS5REC_CRC%5BCA672690%5D_PS5UPDATE.PUP**

The file downloads as `PS5REC_CRC[CA672690]_PS5UPDATE.PUP`.

| Check | Value |
|---|---|
| Size | `1,418,082,816` bytes (about 1.32 GiB / 1.42 GB) |
| SHA-256 | `7ec8dd8a6f518370422844d2c9d670316774d3dc9d52d78a676a3452ff63c556` |

Make sure you download the **Recovery PUP** above. The standard 14.00 Update
PUP is smaller (`1,260,600,832` bytes, SHA-256 `1eb4b184…`) and is not the
recovery image.

## Put it on a USB drive

1. Format the USB drive as **FAT32** or **exFAT**.
2. Create the folder `PS5`, and inside it create the folder `UPDATE`.
3. Copy the downloaded file to `PS5/UPDATE/` and rename it exactly to
   **`PS5UPDATE.PUP`**.

The final path on the USB drive must be:

```text
PS5/UPDATE/PS5UPDATE.PUP
```

4. Verify the file hash before using it:

   ```sh
   # Linux
   sha256sum /path/to/USB/PS5/UPDATE/PS5UPDATE.PUP

   # macOS
   shasum -a 256 /path/to/USB/PS5/UPDATE/PS5UPDATE.PUP
   ```

   ```powershell
   # Windows PowerShell
   Get-FileHash E:\PS5\UPDATE\PS5UPDATE.PUP -Algorithm SHA256
   ```

   The result must match
   `7ec8dd8a6f518370422844d2c9d670316774d3dc9d52d78a676a3452ff63c556`.

5. Safely eject the USB drive.

> A Ventoy exFAT stick also works: adding `PS5/UPDATE/PS5UPDATE.PUP` does not
> disturb existing Ventoy ISOs on the drive.

## Restore the console

1. Turn the PS5 off and plug the USB drive into it.
2. Boot into **Safe Mode**: press and hold the power button on the console
   until you hear the second beep (about 7 seconds), then release it. Connect a
   controller with a USB cable and press the PS button.
3. Select **Reset PS5 (Reinstall System Software)**.
   - If the console crashed with `CE-100016-8`, the other Safe Mode options may
     be greyed out and this is the only available choice.
   - If other options such as **Clear Cache**, **Rebuild Database**, or
     **Repair Console Storage** are available, you can try them first. If the
     console still does not boot normally, use **Reset PS5 (Reinstall System
     Software)**.
4. Follow the on-screen instructions. The PS5 installs firmware 14.00 from the
   USB drive and reboots into initial setup.
5. Set up the console again. It is now on clean, stock **PS5 14.00**, and you
   can jailbreak again from [Quick start](../README.md#quick-start) in the
   README.

## What this means

- The console is not permanently damaged or "fried".
- Reinstalling returns it to clean stock **14.00** firmware.
- All console data is erased during the reinstall.
- You will need to reinstall games/apps/homebrew and re-run the jailbreak after
  setup.
