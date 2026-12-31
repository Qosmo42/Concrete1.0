# cogs/hide_unhide.py
import discord
from discord.ext import commands
from discord import app_commands
from utils.colors import Colors

class HideUnhide(commands.Cog):
    def __init__(self, bot):
        self.bot = bot

    @app_commands.command(name="hide", description="Hide this channel from everyone")
    async def hide(self, interaction: discord.Interaction):

        if interaction.guild is None:
            return await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )

        if not interaction.user.guild_permissions.manage_channels:
            embed = discord.Embed(description="You need Manage Channels permission to hide this channel.", color=Colors.ERROR)
            return await interaction.response.send_message(embed=embed, ephemeral=True)

        try:
            overwrites = interaction.channel.overwrites
            default_role_overwrite = overwrites.get(interaction.guild.default_role, discord.PermissionOverwrite())
            default_role_overwrite.view_channel = False
            overwrites[interaction.guild.default_role] = default_role_overwrite

            await interaction.channel.edit(overwrites=overwrites)

            embed = discord.Embed(
                description=f"Channel {interaction.channel.mention} has been hidden.",
                color=Colors.SUCCESS
            )

            await interaction.response.send_message(embed=embed)

        except discord.Forbidden:
            embed = discord.Embed(description="I do not have permission to hide this channel.", color=Colors.ERROR)
            await interaction.response.send_message(embed=embed, ephemeral=True)

        except discord.HTTPException:
            embed = discord.Embed(description="An error occurred while hiding the channel.", color=Colors.ERROR)
            await interaction.response.send_message(embed=embed, ephemeral=True)

    @app_commands.command(name="unhide", description="Unhide this channel")
    async def unhide(self, interaction: discord.Interaction):

        if interaction.guild is None:
            return await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )

        if not interaction.user.guild_permissions.manage_channels:
            embed = discord.Embed(description="You need Manage Channels permission to unhide this channel.", color=Colors.ERROR)
            return await interaction.response.send_message(embed=embed, ephemeral=True)

        try:
            overwrites = interaction.channel.overwrites
            default_role_overwrite = overwrites.get(interaction.guild.default_role, discord.PermissionOverwrite())
            default_role_overwrite.view_channel = None
            overwrites[interaction.guild.default_role] = default_role_overwrite

            await interaction.channel.edit(overwrites=overwrites)

            embed = discord.Embed(
                description=f"Channel {interaction.channel.mention} has been unhidden.",
                color=Colors.SUCCESS
            )

            await interaction.response.send_message(embed=embed)

        except discord.Forbidden:
            embed = discord.Embed(description="I do not have permission to unhide this channel.", color=Colors.ERROR)
            await interaction.response.send_message(embed=embed, ephemeral=True)

        except discord.HTTPException:
            embed = discord.Embed(description="An error occurred while unhiding the channel.", color=Colors.ERROR)
            await interaction.response.send_message(embed=embed, ephemeral=True)

    @commands.command(name="hide")
    @commands.has_permissions(manage_channels=True)
    async def hide_prefix(self, ctx: commands.Context):

        if ctx.guild is None:
            embed = discord.Embed(
                description="This command can only be used in server.",
                color=Colors.ERROR
            )
            return await ctx.reply(embed=embed)

        try:
            overwrites = ctx.channel.overwrites
            default_role_overwrite = overwrites.get(ctx.guild.default_role, discord.PermissionOverwrite())
            default_role_overwrite.view_channel = False
            overwrites[ctx.guild.default_role] = default_role_overwrite

            await ctx.channel.edit(overwrites=overwrites)

            embed = discord.Embed(
                description=f"Channel {ctx.channel.mention} has been hidden.",
                color=Colors.SUCCESS
            )

            await ctx.reply(embed=embed)

        except discord.Forbidden:
            embed = discord.Embed(description="I do not have permission to hide this channel.", color=Colors.ERROR)
            await ctx.reply(embed=embed)

        except discord.HTTPException:
            embed = discord.Embed(description="An error occurred while hiding the channel.", color=Colors.ERROR)
            await ctx.reply(embed=embed)

        except Exception as e:
            embed = discord.Embed(description=f"Unexpected error: {e}", color=Colors.ERROR)
            await ctx.reply(embed=embed)

    @commands.command(name="unhide")
    @commands.has_permissions(manage_channels=True)
    async def unhide_prefix(self, ctx: commands.Context):

        if ctx.guild is None:
            embed = discord.Embed(
                description="This command can only be used in server.",
                color=Colors.ERROR
            )
            return await ctx.reply(embed=embed)

        try:
            overwrites = ctx.channel.overwrites
            default_role_overwrite = overwrites.get(ctx.guild.default_role, discord.PermissionOverwrite())
            default_role_overwrite.view_channel = None
            overwrites[ctx.guild.default_role] = default_role_overwrite

            await ctx.channel.edit(overwrites=overwrites)

            embed = discord.Embed(
                description=f"Channel {ctx.channel.mention} has been unhidden.",
                color=Colors.SUCCESS
            )

            await ctx.reply(embed=embed)

        except discord.Forbidden:
            embed = discord.Embed(description="I do not have permission to unhide this channel.", color=Colors.ERROR)
            await ctx.reply(embed=embed)

        except discord.HTTPException:
            embed = discord.Embed(description="An error occurred while unhiding the channel.", color=Colors.ERROR)
            await ctx.reply(embed=embed)

        except Exception as e:
            embed = discord.Embed(description=f"Unexpected error: {e}", color=Colors.ERROR)
            await ctx.reply(embed=embed)

async def setup(bot):
    await bot.add_cog(HideUnhide(bot))