import discord


def hex_color(value: str):
    return discord.Color(int(value.replace("#", ""), 16))


class Colors:

    SUCCESS = hex_color("#00ff00")

    ERROR = hex_color("#ff0000")

    WARNING = hex_color("#faa61a")

    INFO = hex_color("#000000")

    NEUTRAL = hex_color("#99aab5")

    BAN = hex_color("#ff0000")

    KICK = hex_color("#ff4d4d")

    TIMEOUT = hex_color("#ffa500")

    MUTE = hex_color("#ff9900")

    UNMUTE = hex_color("#00cc66")

    UNBAN = hex_color("#2ecc71")

    WARN = hex_color("#ffcc00")

    PURGE = hex_color("#5865f2")

    JOIN = hex_color("#00ff7f")

    LEAVE = hex_color("#ff5555")

    UPDATE = hex_color("#3498db")

    LOG = hex_color("#95a5a6")