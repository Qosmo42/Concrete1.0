# 🤖 Plantilla de Bot de Discord (Python + discord.py)

Plantilla gratuita y modular para un **bot de Discord con comandos de prefijo y slash commands desde el mismo código** (hybrid commands).
*English version: [discord-bot-template-python](https://github.com/qwzx6/discord-bot-template-python)*

![Python](https://img.shields.io/badge/python-%3E%3D3.10-blue)
![discord.py](https://img.shields.io/badge/discord.py-2.x-blue)
![License](https://img.shields.io/badge/license-MIT-lightgrey)

## ✨ Características
- Un solo comando funciona con prefijo (`!ping`) **y** como slash (`/ping`)
- Sistema de cogs: cada archivo de `cogs/` se carga automáticamente
- Slash commands sincronizados solos al iniciar (sin script de deploy)
- Prefijo configurable desde `.env`
- Comando `help` propio que lista tus comandos
- Licencia MIT: úsalo y modifícalo libremente

## 🛠 Instalación

```bash
git clone https://github.com/qwzx6/plantilla-bot-discord-python.git
cd plantilla-bot-discord-python
python -m venv venv
source venv/bin/activate      # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

Copia `.env.example` a `.env` y complétalo:

```env
TOKEN=TU_TOKEN_DE_DISCORD
PREFIX=!
GUILD_ID=            # opcional: slash commands al instante en tu servidor
```

Inicia el bot:

```bash
python bot.py
```

> ⚠️ En el [Developer Portal](https://discord.com/developers/applications) → Bot,
> activa **Message Content Intent**, o el bot no leerá los comandos con prefijo.
> Al invitar el bot, marca los scopes `bot` y `applications.commands`.
>
> Sin `GUILD_ID`, los slash commands son globales y pueden tardar hasta 1 hora en aparecer.

## 📜 Comandos incluidos

| Prefijo | Slash | Descripción |
|---|---|---|
| `!help` | `/help` | Lista de comandos |
| `!ping` | `/ping` | Pong! y latencia |
| `!say <texto>` | `/say texto:` | El bot repite tu mensaje |
| `!avatar [@usuario]` | `/avatar` | Muestra un avatar |
| `!userinfo [@usuario]` | `/userinfo` | Info de un usuario |

## ➕ Crear un comando

Crea `cogs/hola.py`:

```python
from discord.ext import commands


class Hola(commands.Cog):
    def __init__(self, bot: commands.Bot):
        self.bot = bot

    @commands.hybrid_command(name="hola", description="Te saluda")
    async def hola(self, ctx: commands.Context):
        await ctx.send(f"Hola, {ctx.author.display_name}!")


async def setup(bot: commands.Bot):
    await bot.add_cog(Hola(bot))
```

Reinicia el bot y ya funciona como `!hola` y `/hola`.

## 🤝 Contribuir
Los PR son bienvenidos. Si te sirvió, dale una ⭐
