import discord
from discord.ext import commands
from discord import app_commands
from utils.colors import Colors


class Ban(commands.Cog):

    def __init__(self, bot: commands.Bot):
        self.bot = bot


    @app_commands.command(name="ban", description="Ban a user from the server")
    @app_commands.describe(
        user="User to ban",
        reason="Reason for the ban"
    )
    async def ban(self, interaction: discord.Interaction, user: discord.User, reason: str = "No reason provided"):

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
            embed = discord.Embed(description="You do not have permission to ban members.", color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        if not bot_member.guild_permissions.ban_members:
            embed = discord.Embed(description="I do not have permission to ban members.", color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        if user.id == moderator.id:
            embed = discord.Embed(description="You cannot ban yourself.", color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        if user.id == bot_member.id:
            embed = discord.Embed(description="You cannot ban the bot.", color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        member = guild.get_member(user.id)

        if member:

            if member == guild.owner:
                embed = discord.Embed(description="You cannot ban the server owner.", color=Colors.ERROR)
                return await interaction.followup.send(embed=embed, ephemeral=True)

            if member.top_role >= moderator.top_role and moderator != guild.owner:
                embed = discord.Embed(description="You cannot ban a member with an equal or higher role.", color=Colors.ERROR)
                return await interaction.followup.send(embed=embed, ephemeral=True)

            if member.top_role >= bot_member.top_role:
                embed = discord.Embed(description="I cannot ban this member due to role hierarchy.", color=Colors.ERROR)
                return await interaction.followup.send(embed=embed, ephemeral=True)

        try:

            banned_users = [entry async for entry in guild.bans()]

            for entry in banned_users:
                if entry.user.id == user.id:
                    embed = discord.Embed(description="This user is already banned.", color=Colors.ERROR)
                    return await interaction.followup.send(embed=embed, ephemeral=True)

            try:
                dm_embed = discord.Embed(
                    title=f"You were banned from {guild.name}",
                    description=f"**Moderator**: {moderator}\n**Reason**: {reason}",
                    color=Colors.BAN
                )
                await user.send(embed=dm_embed)
            except:
                pass

            await guild.ban(user, reason=f"{moderator} | {reason}")

            avatar = member.display_avatar.url if member else user.display_avatar.url

            embed = discord.Embed(
                title="Member banned",
                description=f"**User**: {user} | {user.id}\n**Moderator**: {moderator}\n**Reason**: {reason}",
                color=Colors.BAN
            )

            embed.set_thumbnail(url=avatar)

            await interaction.followup.send(embed=embed)

        except discord.Forbidden:
            embed = discord.Embed(description="I do not have permission to ban this user.", color=Colors.ERROR)
            await interaction.followup.send(embed=embed, ephemeral=True)

        except discord.HTTPException:
            embed = discord.Embed(description="Discord rejected the ban request.", color=Colors.ERROR)
            await interaction.followup.send(embed=embed, ephemeral=True)

        except Exception:
            embed = discord.Embed(description="An unexpected error occurred while banning the user.", color=Colors.ERROR)
            await interaction.followup.send(embed=embed, ephemeral=True)


    @commands.command(name="ban")
    @commands.has_permissions(ban_members=True)
    async def prefix_ban(self, ctx: commands.Context, user: discord.User, *, reason: str = "No reason provided"):

        if ctx.guild is None:
            embed = discord.Embed(
                description="This command can only be used in server.",
                color=Colors.ERROR
            )
            return await ctx.reply(embed=embed)

        guild = ctx.guild
        moderator = ctx.author
        bot_member = guild.me

        if user.id == moderator.id:
            embed = discord.Embed(description="You cannot ban yourself.", color=Colors.ERROR)
            return await ctx.reply(embed=embed)

        if user.id == bot_member.id:
            embed = discord.Embed(description="You cannot ban the bot.", color=Colors.ERROR)
            return await ctx.reply(embed=embed)

        member = guild.get_member(user.id)

        if member:

            if member == guild.owner:
                embed = discord.Embed(description="You cannot ban the server owner.", color=Colors.ERROR)
                return await ctx.reply(embed=embed)

            if member.top_role >= moderator.top_role and moderator != guild.owner:
                embed = discord.Embed(description="You cannot ban a member with an equal or higher role.", color=Colors.ERROR)
                return await ctx.reply(embed=embed)

            if member.top_role >= bot_member.top_role:
                embed = discord.Embed(description="I cannot ban this member due to role hierarchy.", color=Colors.ERROR)
                return await ctx.reply(embed=embed)

        try:

            banned_users = [entry async for entry in guild.bans()]

            for entry in banned_users:
                if entry.user.id == user.id:
                    embed = discord.Embed(description="This user is already banned.", color=Colors.ERROR)
                    return await ctx.reply(embed=embed)

            try:
                dm_embed = discord.Embed(
                    title=f"You were banned from {guild.name}",
                    description=f"**Moderator**: {moderator}\n**Reason**: {reason}",
                    color=Colors.BAN
                )
                await user.send(embed=dm_embed)
            except:
                pass

            await guild.ban(user, reason=f"{moderator} | {reason}")

            avatar = member.display_avatar.url if member else user.display_avatar.url

            embed = discord.Embed(
                title="Member banned",
                description=f"**User**: {user} | {user.id}\n**Moderator**: {moderator}\n**Reason**: {reason}",
                color=Colors.BAN
            )

            embed.set_thumbnail(url=avatar)

            await ctx.reply(embed=embed)

        except discord.Forbidden:
            embed = discord.Embed(description="I do not have permission to ban this user.", color=Colors.ERROR)
            await ctx.reply(embed=embed)

        except discord.HTTPException:
            embed = discord.Embed(description="Discord rejected the ban request.", color=Colors.ERROR)
            await ctx.reply(embed=embed)

        except Exception:
            embed = discord.Embed(description="An unexpected error occurred while banning the user.", color=Colors.ERROR)
            await ctx.reply(embed=embed)


    @prefix_ban.error
    async def ban_error(self, ctx, error):

        if isinstance(error, commands.MissingRequiredArgument):

            embed = discord.Embed(
                description="Syntax Error\n\n`!ban <user> [reason]`\nExample: `!ban @user spamming`",
                color=Colors.ERROR
            )
            await ctx.reply(embed=embed)

        elif isinstance(error, commands.BadArgument) or isinstance(error, commands.MemberNotFound):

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
    await bot.add_cog(Ban(bot))