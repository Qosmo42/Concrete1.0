from typing import Optional

import discord
from discord.ext import commands


class General(commands.Cog):
    """Comandos generales"""

    def __init__(self, bot: commands.Bot):
        self.bot = bot

    @commands.hybrid_command(name="help", description="Muestra la lista de comandos")
    async def help(self, ctx: commands.Context):
        prefix = "/" if ctx.interaction else ctx.clean_prefix
        lines = [
            f"`{prefix}{cmd.name}` - {cmd.description or 'Sin descripción'}"
            for cmd in self.bot.commands
        ]
        embed = discord.Embed(title="📖 Comandos", description="\n".join(lines), color=0x5865F2)
        await ctx.send(embed=embed)

    @commands.hybrid_command(name="ping", description="Responde Pong! y muestra la latencia")
    async def ping(self, ctx: commands.Context):
        await ctx.send(f"Pong! 🏓 {round(self.bot.latency * 1000)}ms")

    @commands.hybrid_command(name="say", description="El bot repite tu mensaje")
    async def say(self, ctx: commands.Context, *, texto: str):
        await ctx.send(texto, allowed_mentions=discord.AllowedMentions.none())

    @commands.hybrid_command(name="avatar", description="Muestra tu avatar o el de otro usuario")
    async def avatar(self, ctx: commands.Context, usuario: Optional[discord.User] = None):
        user = usuario or ctx.author
        embed = discord.Embed(title=f"Avatar de {user.display_name}", color=0x5865F2)
        embed.set_image(url=user.display_avatar.with_size(1024).url)
        await ctx.send(embed=embed)

    @commands.hybrid_command(name="userinfo", description="Muestra información de un usuario")
    async def userinfo(self, ctx: commands.Context, usuario: Optional[discord.Member] = None):
        member = usuario or ctx.author
        embed = discord.Embed(title=str(member), color=0x5865F2)
        embed.set_thumbnail(url=member.display_avatar.url)
        embed.add_field(name="ID", value=str(member.id), inline=False)
        embed.add_field(name="Cuenta creada", value=discord.utils.format_dt(member.created_at, "D"), inline=True)
        joined = getattr(member, "joined_at", None)
        embed.add_field(
            name="Se unió al servidor",
            value=discord.utils.format_dt(joined, "D") if joined else "N/A",
            inline=True,
        )
        await ctx.send(embed=embed)


async def setup(bot: commands.Bot):
    await bot.add_cog(General(bot))
