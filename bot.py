import os
import discord
from discord.ext import commands

BOT_TOKEN = os.environ.get("DISCORD_BOT_TOKEN", "")
if not BOT_TOKEN:
    print("[!] DISCORD_BOT_TOKEN not set in environment")
    raise SystemExit(1)

intents = discord.Intents.default()
intents.guilds = True
intents.members = True
intents.reactions = True
bot = discord.Client(intents=intents)

ROLE_NAMES = ["💻 Learner", "🌱 Newcomer", "🎓 Mentor"]
ROLES_CHANNEL_NAME = "🎭・roles"

role_menu_map = {}
role_menu_msg_id = None


@bot.event
async def on_ready():
    global role_menu_map, role_menu_msg_id

    print(f"[0] Logged in as {bot.user}")
    if not bot.guilds:
        await bot.close(); return

    guild = bot.guilds[0]
    print(f"[*] Target: {guild.name} ({guild.id})")

    roles_ch = discord.utils.get(guild.text_channels, name=ROLES_CHANNEL_NAME)
    if not roles_ch:
        print(f"[!] Channel '{ROLES_CHANNEL_NAME}' not found")
        await bot.close(); return
    print(f"[+] Found channel: {roles_ch.name}")

    target_msg = None
    async for msg in roles_ch.history(limit=50):
        if msg.author == bot.user and msg.embeds:
            target_msg = msg
            break

    if not target_msg:
        print("[!] No embed message from bot found in roles channel")
        await bot.close(); return

    role_menu_msg_id = target_msg.id
    print(f"[+] Found role menu message: {role_menu_msg_id}")

    existing_emojis = {str(r.emoji) for r in target_msg.reactions}
    for emoji in ("💻", "🌱", "🎓"):
        if emoji not in existing_emojis:
            try:
                await target_msg.add_reaction(emoji)
                print(f"[+] Added missing reaction: {emoji}")
            except Exception as e:
                print(f"[!] add reaction {emoji}: {e}")

    role_menu_map = {}
    for emoji, role_name in [("💻", "💻 Learner"), ("🌱", "🌱 Newcomer"), ("🎓", "🎓 Mentor")]:
        role = discord.utils.get(guild.roles, name=role_name)
        if role:
            role_menu_map[emoji] = role
            print(f"[+] Mapped {emoji} → {role.name}")
        else:
            print(f"[!] Role not found: {role_name}")

    print("[+] Reconnect complete — listening for reactions")
    print("[!] DO NOT close this window")


@bot.event
async def on_raw_reaction_add(payload):
    if payload.user_id == bot.user.id: return
    if role_menu_msg_id is None or payload.message_id != role_menu_msg_id: return

    emoji = str(payload.emoji)
    role = role_menu_map.get(emoji)
    if role is None: return

    guild = bot.get_guild(payload.guild_id)
    member = guild.get_member(payload.user_id) if guild else None
    if member is None:
        try: member = await guild.fetch_member(payload.user_id)
        except Exception: return

    try:
        await member.add_roles(role, reason="Reaction role")
        print(f"[+] {member.name} got role {role.name}")
    except Exception as e:
        print(f"[!] add role failed: {e}")


@bot.event
async def on_raw_reaction_remove(payload):
    if payload.user_id == bot.user.id: return
    if role_menu_msg_id is None or payload.message_id != role_menu_msg_id: return

    emoji = str(payload.emoji)
    role = role_menu_map.get(emoji)
    if role is None: return

    guild = bot.get_guild(payload.guild_id)
    member = guild.get_member(payload.user_id) if guild else None
    if member is None:
        try: member = await guild.fetch_member(payload.user_id)
        except Exception: return

    try:
        await member.remove_roles(role, reason="Reaction role removed")
        print(f"[-] {member.name} removed role {role.name}")
    except Exception as e:
        print(f"[!] remove role failed: {e}")


bot.run(BOT_TOKEN)
