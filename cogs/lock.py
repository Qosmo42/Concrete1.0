# cogs/lock_unlock.py
import discord
from discord.ext import commands
from discord import app_commands
from utils.colors import Colors

class LockUnlock(commands.Cog):
    def __init__(self, bot):
        self.bot = bot

    # ---------------- SLASH COMMANDS ----------------
    @app_commands.command(name="lock", description="Lock this channel")
    async def lock(self, interaction: discord.Interaction):

        if interaction.guild is None:
            return await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )

        if not interaction.user.guild_permissions.manage_channels:
            embed = discord.Embed(description="You need Manage Channels permission to lock this channel.", color=Colors.ERROR)
            return await interaction.response.send_message(embed=embed, ephemeral=True)

        try:
            overwrites = interaction.channel.overwrites
            default_role_overwrite = overwrites.get(interaction.guild.default_role, discord.PermissionOverwrite())
            default_role_overwrite.send_messages = False
            overwrites[interaction.guild.default_role] = default_role_overwrite

            await interaction.channel.edit(overwrites=overwrites)

            embed = discord.Embed(
                description=f"Channel {interaction.channel.mention} has been locked.",
                color=Colors.SUCCESS
            )

            await interaction.response.send_message(embed=embed)

        except discord.Forbidden:
            embed = discord.Embed(description="I do not have permission to lock this channel.", color=Colors.ERROR)
            await interaction.response.send_message(embed=embed, ephemeral=True)

        except discord.HTTPException:
            embed = discord.Embed(description="An error occurred while locking the channel.", color=Colors.ERROR)
            await interaction.response.send_message(embed=embed, ephemeral=True)

    @app_commands.command(name="unlock", description="Unlock this channel")
    async def unlock(self, interaction: discord.Interaction):

        if interaction.guild is None:
            return await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )

        if not interaction.user.guild_permissions.manage_channels:
            embed = discord.Embed(description="You need Manage Channels permission to unlock this channel.", color=Colors.ERROR)
            return await interaction.response.send_message(embed=embed, ephemeral=True)

        try:
            overwrites = interaction.channel.overwrites
            default_role_overwrite = overwrites.get(interaction.guild.default_role, discord.PermissionOverwrite())
            default_role_overwrite.send_messages = None
            overwrites[interaction.guild.default_role] = default_role_overwrite

            await interaction.channel.edit(overwrites=overwrites)

            embed = discord.Embed(
                description=f"Channel {interaction.channel.mention} has been unlocked.",
                color=Colors.SUCCESS
            )

            await interaction.response.send_message(embed=embed)

        except discord.Forbidden:
            embed = discord.Embed(description="I do not have permission to unlock this channel.", color=Colors.ERROR)
            await interaction.response.send_message(embed=embed, ephemeral=True)

        except discord.HTTPException:
            embed = discord.Embed(description="An error occurred while unlocking the channel.", color=Colors.ERROR)
            await interaction.response.send_message(embed=embed, ephemeral=True)

    # ---------------- PREFIX COMMANDS ----------------
    @commands.command(name="lock")
    @commands.has_permissions(manage_channels=True)
    async def lock_prefix(self, ctx: commands.Context):

        if ctx.guild is None:
            embed = discord.Embed(
                description="This command can only be used in server.",
                color=Colors.ERROR
            )
            return await ctx.reply(embed=embed)

        try:
            overwrites = ctx.channel.overwrites
            default_role_overwrite = overwrites.get(ctx.guild.default_role, discord.PermissionOverwrite())
            default_role_overwrite.send_messages = False
            overwrites[ctx.guild.default_role] = default_role_overwrite

            await ctx.channel.edit(overwrites=overwrites)

            embed = discord.Embed(
                description=f"Channel {ctx.channel.mention} has been locked.",
                color=Colors.SUCCESS
            )

            await ctx.reply(embed=embed)

        except discord.Forbidden:
            embed = discord.Embed(description="I do not have permission to lock this channel.", color=Colors.ERROR)
            await ctx.reply(embed=embed)

        except discord.HTTPException:
            embed = discord.Embed(description="An error occurred while locking the channel.", color=Colors.ERROR)
            await ctx.reply(embed=embed)

        except Exception as e:
            embed = discord.Embed(description=f"Unexpected error: {e}", color=Colors.ERROR)
            await ctx.reply(embed=embed)

    @commands.command(name="unlock")
    @commands.has_permissions(manage_channels=True)
    async def unlock_prefix(self, ctx: commands.Context):

        if ctx.guild is None:
            embed = discord.Embed(
                description="This command can only be used in server.",
                color=Colors.ERROR
            )
            return await ctx.reply(embed=embed)

        try:
            overwrites = ctx.channel.overwrites
            default_role_overwrite = overwrites.get(ctx.guild.default_role, discord.PermissionOverwrite())
            default_role_overwrite.send_messages = None
            overwrites[ctx.guild.default_role] = default_role_overwrite

            await ctx.channel.edit(overwrites=overwrites)

            embed = discord.Embed(
                description=f"Channel {ctx.channel.mention} has been unlocked.",
                color=Colors.SUCCESS
            )

            await ctx.reply(embed=embed)

        except discord.Forbidden:
            embed = discord.Embed(description="I do not have permission to unlock this channel.", color=Colors.ERROR)
            await ctx.reply(embed=embed)

        except discord.HTTPException:
            embed = discord.Embed(description="An error occurred while unlocking the channel.", color=Colors.ERROR)
            await ctx.reply(embed=embed)

        except Exception as e:
            embed = discord.Embed(description=f"Unexpected error: {e}", color=Colors.ERROR)
            await ctx.reply(embed=embed)

async def setup(bot):
    await bot.add_cog(LockUnlock(bot))