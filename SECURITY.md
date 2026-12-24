# Security

nbt-wireless runs as root on the car's head unit, opens a Wi-Fi access point there, and keeps the password of that network in a
file on the head unit. Please report anything that could let somebody else into the head unit, the Wi-Fi network or a connected
phone, or read that password: for example over the Wi-Fi network, over Bluetooth, through the installer or through the files it
writes.

**Report it privately**, not in a public issue: on the repository's **Security** tab, use **Report a vulnerability**
(<https://github.com/aurimelisprojects/nbt-wireless/security>). Say what you found, which version, and how to see it. Leave out
your car's VIN, Bluetooth addresses and passwords.

This is a hobby project: there is no bounty, and an answer or a fix may take a while. Problems of the host program
([valinet/nbt-aacp](https://github.com/valinet/nbt-aacp)) or of the NBT's own software belong to them.
