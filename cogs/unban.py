import discord
from discord.ext import commands
from discord import app_commands
from utils.colors import Colors


class Unban(commands.Cog):

    def __init__(self, bot: commands.Bot):
        self.bot = bot


    @app_commands.command(name="unban", description="Unban a user by ID or username")
    @app_commands.describe(user="User ID or username", reason="Reason for unban")
    async def unban(self, interaction: discord.Interaction, user: str, reason: str = "No reason provided"):

        if interaction.guild is None:
            return await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )

        await interaction.response.defer()

        guild = interaction.guild
        moderator = interaction.user
        bot_member = guild.me

        if not moderator.guild_permissions.ban_members:
            embed = discord.Embed(description="You do not have permission to unban members.", color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        if not bot_member.guild_permissions.ban_members:
            embed = discord.Embed(description="I do not have permission to unban members.", color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        try:
            banned_users = [entry async for entry in guild.bans()]
        except Exception:
            embed = discord.Embed(description="Failed to retrieve ban list.", color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        target = None

        if user.isdigit():

            uid = int(user)

            for entry in banned_users:
                if entry.user.id == uid:
                    target = entry.user
                    break

        else:

            if "#" in user:

                name, discrim = user.split("#")

                for entry in banned_users:
                    if entry.user.name == name and entry.user.discriminator == discrim:
                        target = entry.user
                        break

            else:

                for entry in banned_users:
                    if entry.user.name.lower() == user.lower():
                        target = entry.user
                        break

        if not target:
            embed = discord.Embed(description="User is not banned or could not be found in the ban list.", color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        try:

            await guild.unban(target, reason=f"{moderator} | {reason}")

            embed = discord.Embed(
                title="Member unbanned",
                description=f"**User**: {target} ({target.id})\n**Moderator**: {moderator}\n**Reason**: {reason}",
                color=Colors.UNBAN
            )

            embed.set_thumbnail(url=target.display_avatar.url)

            await interaction.followup.send(embed=embed)

        except discord.Forbidden:

            embed = discord.Embed(description="I do not have permission to unban this user.", color=Colors.ERROR)

            await interaction.followup.send(embed=embed, ephemeral=True)

        except Exception:

            embed = discord.Embed(description="An unexpected error occurred while unbanning the user.", color=Colors.ERROR)

            await interaction.followup.send(embed=embed, ephemeral=True)


    @commands.command(name="unban")
    @commands.has_permissions(ban_members=True)
    async def prefix_unban(self, ctx: commands.Context, user: str, *, reason: str = "No reason provided"):

        if ctx.guild is None:
            return await ctx.reply("This command can only be used in server.")

        guild = ctx.guild
        moderator = ctx.author

        try:
            banned_users = [entry async for entry in guild.bans()]
        except Exception:
            embed = discord.Embed(description="Failed to retrieve ban list.", color=Colors.ERROR)
            return await ctx.reply(embed=embed)

        target = None

        if user.isdigit():

            uid = int(user)

            for entry in banned_users:
                if entry.user.id == uid:
                    target = entry.user
                    break

        else:

            if "#" in user:

                name, discrim = user.split("#")

                for entry in banned_users:
                    if entry.user.name == name and entry.user.discriminator == discrim:
                        target = entry.user
                        break

            else:

                for entry in banned_users:
                    if entry.user.name.lower() == user.lower():
                        target = entry.user
                        break

        if not target:
            embed = discord.Embed(description="User is not banned or could not be found in the ban list.", color=Colors.ERROR)
            return await ctx.reply(embed=embed)

        try:

            await guild.unban(target, reason=f"{moderator} | {reason}")

            embed = discord.Embed(
                title="Member unbanned",
                description=f"**User**: {target} ({target.id})\n**Moderator**: {moderator}\n**Reason**: {reason}",
                color=Colors.UNBAN
            )

            embed.set_thumbnail(url=target.display_avatar.url)

            await ctx.reply(embed=embed)

        except discord.Forbidden:

            embed = discord.Embed(description="I do not have permission to unban this user.", color=Colors.ERROR)

            await ctx.reply(embed=embed)

        except Exception:

            embed = discord.Embed(description="An unexpected error occurred while unbanning the user.", color=Colors.ERROR)

            await ctx.reply(embed=embed)


    @prefix_unban.error
    async def unban_error(self, ctx, error):

        if isinstance(error, commands.MissingRequiredArgument):

            embed = discord.Embed(
                description="Syntax Error\n\n`!unban <user> [reason]`\nExample: `!unban 123456789012345678 apology`",
                color=Colors.ERROR
            )

            await ctx.reply(embed=embed)

        elif isinstance(error, commands.BadArgument):

            embed = discord.Embed(
                description="Invalid user provided.",
                color=Colors.ERROR
            )

            await ctx.reply(embed=embed)

        elif isinstance(error, commands.MissingPermissions):

            embed = discord.Embed(
                description="You do not have permission to use this command.",
                color=Colors.ERROR
            )

            await ctx.reply(embed=embed)


async def setup(bot: commands.Bot):
    await bot.add_cog(Unban(bot))