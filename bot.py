import discord
from discord.ext import commands
import json
import os
import asyncio
import time
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler

with open("config/config.json") as f:
    config = json.load(f)

TOKEN = config["token"]
PREFIX = config["prefix"]

intents = discord.Intents.all()

async def get_prefix(bot, message):
    if not message.guild:
        return PREFIX
    try:
        with open("data/prefixes.json") as f:
            data = json.load(f)
    except:
        return PREFIX
    guild_prefixes = data.get(str(message.guild.id), [])
    return [PREFIX] + guild_prefixes

bot = commands.Bot(
    command_prefix=get_prefix,
    intents=intents,
    help_command=None
)

bot.config = config

loaded_cogs = {}
event_cooldown = {}


def normalize(path: str):
    return os.path.abspath(path)


def path_to_module(path: str):
    relative = os.path.relpath(path, start=".")
    relative = relative.replace("\\", "/")
    module = relative[:-3].replace("/", ".")
    return module


async def load_all_cogs():
    if not os.path.exists("cogs"):
        return

    for root, dirs, files in os.walk("cogs"):
        for file in files:
            if not file.endswith(".py"):
                continue

            path = normalize(os.path.join(root, file))
            module = path_to_module(path)

            try:
                await bot.load_extension(module)
                loaded_cogs[path] = module
                print(f"Loaded {module}")
                await asyncio.sleep(0.5)
            except commands.ExtensionAlreadyLoaded:
                pass
            except Exception as e:
                print(f"Failed to load {module}: {e}")


class CogWatcher(FileSystemEventHandler):
    def __init__(self, bot):
        self.bot = bot

    def cooldown(self, path):
        now = time.time()
        last = event_cooldown.get(path, 0)
        if now - last < 1:
            return True
        event_cooldown[path] = now
        return False

    def on_created(self, event):
        if event.is_directory or not event.src_path.endswith(".py"):
            return

        path = normalize(event.src_path)
        if self.cooldown(path):
            return

        module = path_to_module(path)

        async def task():
            try:
                if path in loaded_cogs:
                    await bot.reload_extension(module)
                    print(f"Reloaded {module}")
                else:
                    await bot.load_extension(module)
                    loaded_cogs[path] = module
                    print(f"Loaded {module}")
                await asyncio.sleep(0.5)
                await bot.tree.sync()
            except Exception as e:
                print(f"Load error {module}: {e}")

        asyncio.run_coroutine_threadsafe(task(), bot.loop)

    def on_modified(self, event):
        if event.is_directory or not event.src_path.endswith(".py"):
            return

        path = normalize(event.src_path)
        if self.cooldown(path):
            return

        module = loaded_cogs.get(path)
        if not module:
            return

        async def task():
            try:
                await bot.reload_extension(module)
                print(f"Reloaded {module}")
                await asyncio.sleep(0.5)
                await bot.tree.sync()
            except Exception as e:
                print(f"Reload error {module}: {e}")

        asyncio.run_coroutine_threadsafe(task(), bot.loop)

    def on_deleted(self, event):
        if event.is_directory or not event.src_path.endswith(".py"):
            return

        path = normalize(event.src_path)
        module = loaded_cogs.get(path)
        if not module:
            return

        async def task():
            try:
                await bot.unload_extension(module)
                print(f"Unloaded {module}")
                await asyncio.sleep(0.5)
                await bot.tree.sync()
            except Exception as e:
                print(f"Unload error {module}: {e}")

        asyncio.run_coroutine_threadsafe(task(), bot.loop)
        loaded_cogs.pop(path, None)


def start_watcher():
    event_handler = CogWatcher(bot)
    observer = Observer()
    observer.schedule(event_handler, "cogs", recursive=True)
    observer.start()
    return observer


@bot.event
async def setup_hook():
    os.makedirs("data", exist_ok=True)
    if not os.path.exists("data/prefixes.json"):
        with open("data/prefixes.json", "w") as f:
            json.dump({}, f, indent=4)

    await load_all_cogs()
    start_watcher()


@bot.event
async def on_ready():
    try:
        synced = await bot.tree.sync()
        print(f"Slash commands synced: {len(synced)}")
    except Exception as e:
        print(f"Slash sync error: {e}")
    print(f"Logged in as {bot.user}")
    print("Bot is ready")


@bot.event
async def on_command_error(ctx, error):
    if isinstance(error, commands.CommandNotFound):
        return


bot.run(TOKEN)