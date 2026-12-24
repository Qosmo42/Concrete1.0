# The experimental window for Windows

The same installer as in the usual Windows zip, but with buttons. It also checks the connection first, and can install the main program, [nbt-aacp ↗](https://github.com/valinet/nbt-aacp), for you.

**It is experimental:** we tried it on Windows 11 against a make-believe NBT, not with a real one, and "Fresh" least of all. The usual way is the menu: [Install](../README.md#windows).

1. Download **`nbt-wireless-v…-windows-experimental.zip`** from [our latest release](https://github.com/aurimelisprojects/nbt-wireless/releases/latest). Right-click it, **"Extract All…"**, and open the new folder.
2. Park. Connect the ENET cable, switch the ignition on, the car's battery well charged.
3. Double-click **`nbt-wireless-window.bat`**. Windows asks because it is not signed: press **Run**.
4. Type the NBT's root password (the one for SSH) and press **Connect**. It tries SSH, looks at what is installed and chooses what fits; you can change it:

   | | |
   |---|---|
   | **Only the patch** | nbt-aacp is installed, and CarPlay or Android Auto works **over the cable** |
   | **Fresh** | nbt-aacp is missing. **A Main program** downloads version 2026.12.14.48 from its author's GitHub and installs it with its own installer. **B Restart the NBT** starts it: leave the ignition on until the red box at the bottom of the car's screen has turned green (2 minutes). Then try CarPlay or Android Auto **over the cable**, and switch "Maintain Bluetooth" off, as in [What you need](../README.md#what-you-need) |

5. When it works over the cable: put the Wi-Fi adapter in its place, then press **1 Check**, **2 Install**, **3 Start**, and when it has worked for a while **4 Enable**.
   Without Enable, nothing comes after a restart of the car.

**No internet in the car?** Press **Download nbt-aacp** at home; that works without the car. The file stays in the folder.

## Something does not work

| What you see | What to do |
|---|---|
| "no connection to the NBT" | Is the ENET cable in, the ignition on, and the NBT's SSH server installed (nbt-aacp's README explains it)? Wait a minute after plugging in. The usual address is `169.254.199.99` |
| "this is not an original NBT" | SSH works, but the head unit is another one. Only the original NBT is supported |
| "the download did not work" | The computer is not on the internet: see above |
| "The window could not be opened", or nothing opens | Files are missing or blocked: delete the folder and unpack the zip again. Or double-click `nbt-wireless.bat` in the same folder: that is the menu |

Everything else: [Troubleshooting](TROUBLESHOOTING.md).
