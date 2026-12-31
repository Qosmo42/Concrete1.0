import discord
from discord.ext import commands
from discord import app_commands
from datetime import timedelta
from utils.colors import Colors
from utils.time import TimeConverter


class Timeout(commands.Cog):

    def __init__(self, bot):
        self.bot = bot

    timeout = app_commands.Group(name="timeout", description="Manage member timeouts")

    async def send_interaction(self, interaction: discord.Interaction, embed: discord.Embed, ephemeral: bool = False):
        if interaction.response.is_done():
            await interaction.followup.send(embed=embed, ephemeral=ephemeral)
        else:
            await interaction.response.send_message(embed=embed, ephemeral=ephemeral)

    @timeout.command(name="add", description="Timeout a member")
    @app_commands.describe(member="Member to timeout", duration="Duration like 10m, 1h, 1d", reason="Reason")
    async def timeout_add(self, interaction: discord.Interaction, member: discord.Member, duration: str, reason: str = "No reason provided"):

        if interaction.guild is None:
            return await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )

        if not interaction.user.guild_permissions.moderate_members:
            embed = discord.Embed(description="You do not have permission to timeout members.", color=Colors.ERROR)
            return await self.send_interaction(interaction, embed, True)

        if not interaction.guild.me.guild_permissions.moderate_members:
            embed = discord.Embed(description="The bot does not have permission to timeout members.", color=Colors.ERROR)
            return await self.send_interaction(interaction, embed, True)

        if member == interaction.user:
            embed = discord.Embed(description="You cannot timeout yourself.", color=Colors.ERROR)
            return await self.send_interaction(interaction, embed, True)

        if member == interaction.guild.owner:
            embed = discord.Embed(description="You cannot timeout the server owner.", color=Colors.ERROR)
            return await self.send_interaction(interaction, embed, True)

        if member.top_role >= interaction.user.top_role and interaction.user != interaction.guild.owner:
            embed = discord.Embed(description="You cannot timeout a member with an equal or higher role.", color=Colors.ERROR)
            return await self.send_interaction(interaction, embed, True)

        if member.top_role >= interaction.guild.me.top_role:
            embed = discord.Embed(description="I cannot timeout a member with a higher role than mine.", color=Colors.ERROR)
            return await self.send_interaction(interaction, embed, True)

        seconds = TimeConverter.convert(duration)
        if seconds is None:
            embed = discord.Embed(description="Invalid time format. Use 10m, 1h, 1d, 1w etc.", color=Colors.ERROR)
            return await self.send_interaction(interaction, embed, True)

        try:
            until = discord.utils.utcnow() + timedelta(seconds=seconds)
            await member.timeout(until, reason=reason)

            embed = discord.Embed(
                description=f"Member: {member.mention}\nModerator: {interaction.user.mention}\nDuration: {duration}\nReason: {reason}",
                color=Colors.TIMEOUT
            )

            await self.send_interaction(interaction, embed)

        except discord.Forbidden:
            embed = discord.Embed(description="I do not have permission to timeout this member.", color=Colors.ERROR)
            await self.send_interaction(interaction, embed, True)

        except discord.HTTPException:
            embed = discord.Embed(description="An error occurred while trying to timeout the member.", color=Colors.ERROR)
            await self.send_interaction(interaction, embed, True)

    @timeout.command(name="remove", description="Remove a member timeout")
    @app_commands.describe(member="Member to remove timeout from")
    async def timeout_remove(self, interaction: discord.Interaction, member: discord.Member):

        if interaction.guild is None:
            return await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )

        if not interaction.user.guild_permissions.moderate_members:
            embed = discord.Embed(description="You do not have permission to remove timeouts.", color=Colors.ERROR)
            return await self.send_interaction(interaction, embed, True)

        if not interaction.guild.me.guild_permissions.moderate_members:
            embed = discord.Embed(description="The bot does not have permission to remove timeouts.", color=Colors.ERROR)
            return await self.send_interaction(interaction, embed, True)

        try:
            await member.timeout(None)

            embed = discord.Embed(
                description=f"Timeout removed from {member.mention}\nModerator: {interaction.user.mention}",
                color=Colors.UNMUTE
            )

            await self.send_interaction(interaction, embed)

        except discord.Forbidden:
            embed = discord.Embed(description="I do not have permission to remove the timeout.", color=Colors.ERROR)
            await self.send_interaction(interaction, embed, True)

        except discord.HTTPException:
            embed = discord.Embed(description="An error occurred while removing the timeout.", color=Colors.ERROR)
            await self.send_interaction(interaction, embed, True)

    @commands.command(name="timeout", aliases=["to"])
    @commands.has_permissions(moderate_members=True)
    async def timeout_prefix(self, ctx, member: discord.Member = None, duration: str = None, *, reason: str = "No reason provided"):

        if ctx.guild is None:
            return await ctx.reply("This command can only be used in server.")

        if member is None:
            embed = discord.Embed(
                description="Syntax Error\n\n`!timeout <member> [duration] [reason]`\nExample: `!timeout @user 10m spam`",
                color=Colors.ERROR
            )
            return await ctx.reply(embed=embed)

        if duration is None:
            duration = "1h"

        if member == ctx.author:
            embed = discord.Embed(description="You cannot timeout yourself.", color=Colors.ERROR)
            return await ctx.reply(embed=embed)

        if member == ctx.guild.owner:
            embed = discord.Embed(description="You cannot timeout the server owner.", color=Colors.ERROR)
            return await ctx.reply(embed=embed)

        if member.top_role >= ctx.author.top_role and ctx.author != ctx.guild.owner:
            embed = discord.Embed(description="You cannot timeout a member with an equal or higher role.", color=Colors.ERROR)
            return await ctx.reply(embed=embed)

        if member.top_role >= ctx.guild.me.top_role:
            embed = discord.Embed(description="I cannot timeout a member with a higher role than mine.", color=Colors.ERROR)
            return await ctx.reply(embed=embed)

        seconds = TimeConverter.convert(duration)
        if seconds is None:
            embed = discord.Embed(description="Invalid time format. Use 10m, 1h, 1d, 1w etc.", color=Colors.ERROR)
            return await ctx.reply(embed=embed)

        try:
            until = discord.utils.utcnow() + timedelta(seconds=seconds)
            await member.timeout(until, reason=reason)

            embed = discord.Embed(
                description=f"Member: {member.mention}\nModerator: {ctx.author.mention}\nDuration: {duration}\nReason: {reason}",
                color=Colors.TIMEOUT
            )

            await ctx.reply(embed=embed)

        except discord.Forbidden:
            embed = discord.Embed(description="I do not have permission to timeout this member.", color=Colors.ERROR)
            await ctx.reply(embed=embed)

        except discord.HTTPException:
            embed = discord.Embed(description="An error occurred while trying to timeout the member.", color=Colors.ERROR)
            await ctx.reply(embed=embed)

    @timeout_prefix.error
    async def timeout_error(self, ctx, error):

        if isinstance(error, commands.MissingRequiredArgument):
            embed = discord.Embed(
                description="Syntax Error\n\n`!timeout <member> [duration] [reason]`\nExample: `!to @user 10m spam`",
                color=Colors.ERROR
            )
            await ctx.reply(embed=embed)

        elif isinstance(error, commands.BadArgument):
            embed = discord.Embed(
                description="Invalid member provided.",
                color=Colors.ERROR
            )
            await ctx.reply(embed=embed)

        elif isinstance(error, commands.MissingPermissions):
            embed = discord.Embed(
                description="You do not have permission to use this command.",
                color=Colors.ERROR
            )
            await ctx.reply(embed=embed)


async def setup(bot):
    await bot.add_cog(Timeout(bot))