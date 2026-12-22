import os
import pathlib

import discord
from discord.ext import commands
from dotenv import load_dotenv

load_dotenv()

TOKEN = os.getenv("TOKEN")
PREFIX = os.getenv("PREFIX", "!")
GUILD_ID = os.getenv("GUILD_ID")  # Opcional: ID de tu servidor para que los slash commands aparezcan al instante

intents = discord.Intents.default()
intents.message_content = True  # Activa también Message Content Intent en el Developer Portal


class Bot(commands.Bot):
    async def setup_hook(self):
        # Carga automáticamente todos los archivos de la carpeta cogs/
        for file in sorted(pathlib.Path("cogs").glob("*.py")):
            if file.name.startswith("_"):
                continue
            await self.load_extension(f"cogs.{file.stem}")
            print(f"Cargado: {file.stem}")

        # Sincroniza los slash commands con Discord
        if GUILD_ID:
            guild = discord.Object(id=int(GUILD_ID))
            self.tree.copy_global_to(guild=guild)
            await self.tree.sync(guild=guild)
        else:
            await self.tree.sync()

    async def on_ready(self):
        print(f"{self.user} está listo!")

    async def on_command_error(self, ctx, error):
        if isinstance(error, commands.CommandNotFound):
            return
        if isinstance(error, commands.MissingRequiredArgument):
            return await ctx.send(f"Uso: `{ctx.clean_prefix}{ctx.command.qualified_name} {ctx.command.signature}`")
        print(error)
        await ctx.send("Ocurrió un error ejecutando el comando!")


bot = Bot(command_prefix=PREFIX, intents=intents, help_command=None)

if __name__ == "__main__":
    if not TOKEN:
        raise SystemExit("Falta TOKEN en el archivo .env")
    bot.run(TOKEN)
