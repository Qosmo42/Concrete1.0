import discord
from discord.ext import commands, tasks
from discord import app_commands
from utils.colors import Colors
import json
import os
import time
import asyncio

DATA_FILE = "data/softban.json"

class SoftBan(commands.Cog):

    def __init__(self, bot: commands.Bot):
        self.bot = bot
        self.ensure_file()
        self.unban_task.start()

    def ensure_file(self):
        os.makedirs("data", exist_ok=True)
        if not os.path.exists(DATA_FILE):
            with open(DATA_FILE, "w") as f:
                json.dump({}, f, indent=4)

    def load_data(self):
        with open(DATA_FILE) as f:
            return json.load(f)

    def save_data(self, data):
        with open(DATA_FILE, "w") as f:
            json.dump(data, f, indent=4)

    def parse_duration(self, duration: str):
        if duration is None:
            return None
        unit = duration[-1]
        value = int(duration[:-1])
        if unit == "m":
            return value * 60
        if unit == "h":
            return value * 3600
        if unit == "d":
            return value * 86400
        return None

    async def schedule_unban(self, guild_id: int, user_id: int, duration: int):
        if duration is None:
            return
        data = self.load_data()
        expire = int(time.time()) + duration
        data[str(user_id)] = {
            "guild_id": guild_id,
            "expire": expire
        }
        self.save_data(data)

    @tasks.loop(seconds=30)
    async def unban_task(self):
        await self.bot.wait_until_ready()
        data = self.load_data()
        now = int(time.time())
        changed = False

        for user_id in list(data.keys()):
            entry = data[user_id]
            if now >= entry["expire"]:
                guild = self.bot.get_guild(entry["guild_id"])
                if guild:
                    try:
                        await guild.unban(discord.Object(id=int(user_id)), reason="Softban duration expired")
                    except:
                        pass
                del data[user_id]
                changed = True

        if changed:
            self.save_data(data)

    @app_commands.command(name="softban", description="Softban a user")
    @app_commands.describe(
        user="User to softban",
        duration="Optional duration (1m, 1h, 1d)",
        reason="Reason for the softban"
    )
    async def softban(
        self,
        interaction: discord.Interaction,
        user: discord.User,
        duration: str = None,
        reason: str = "No reason provided"
    ):

        if interaction.guild is None:
            return await interaction.response.send_message("This command can only be used in server.", ephemeral=True)

        await interaction.response.defer()

        guild = interaction.guild
        moderator = interaction.user
        bot_member = guild.me

        if not moderator.guild_permissions.ban_members:
            return await interaction.followup.send(embed=discord.Embed(description="You do not have permission to ban members.", color=Colors.ERROR), ephemeral=True)

        if not bot_member.guild_permissions.ban_members:
            return await interaction.followup.send(embed=discord.Embed(description="I do not have permission to ban members.", color=Colors.ERROR), ephemeral=True)

        if user.id == moderator.id:
            return await interaction.followup.send(embed=discord.Embed(description="You cannot softban yourself.", color=Colors.ERROR), ephemeral=True)

        if user.id == bot_member.id:
            return await interaction.followup.send(embed=discord.Embed(description="You cannot softban the bot.", color=Colors.ERROR), ephemeral=True)

        member = guild.get_member(user.id)

        if member:
            if member == guild.owner:
                return await interaction.followup.send(embed=discord.Embed(description="You cannot softban the server owner.", color=Colors.ERROR), ephemeral=True)
            if member.top_role >= moderator.top_role and moderator != guild.owner:
                return await interaction.followup.send(embed=discord.Embed(description="You cannot softban a member with equal or higher role.", color=Colors.ERROR), ephemeral=True)
            if member.top_role >= bot_member.top_role:
                return await interaction.followup.send(embed=discord.Embed(description="I cannot softban this member due to role hierarchy.", color=Colors.ERROR), ephemeral=True)

        seconds = self.parse_duration(duration) if duration else None

        try:
            await guild.ban(user, reason=f"{moderator} | {reason}")
            await guild.unban(user, reason=f"Softban completed by {moderator}")

            if seconds:
                await self.schedule_unban(guild.id, user.id, seconds)

            avatar = member.display_avatar.url if member else user.display_avatar.url

            embed = discord.Embed(
                title="Member Softbanned",
                description=f"User: {user} | {user.id}\nModerator: {moderator}\nDuration: {duration if duration else 'Permanent'}\nReason: {reason}",
                color=Colors.BAN
            )
            embed.set_thumbnail(url=avatar)

            await interaction.followup.send(embed=embed)

        except discord.Forbidden:
            await interaction.followup.send(embed=discord.Embed(description="I do not have permission to softban this user.", color=Colors.ERROR), ephemeral=True)

        except discord.HTTPException:
            await interaction.followup.send(embed=discord.Embed(description="Discord rejected the softban request.", color=Colors.ERROR), ephemeral=True)

        except Exception:
            await interaction.followup.send(embed=discord.Embed(description="Unexpected error occurred.", color=Colors.ERROR), ephemeral=True)

    @commands.command(name="softban")
    @commands.has_permissions(ban_members=True)
    async def prefix_softban(self, ctx, user: discord.User, duration: str = None, *, reason: str = "No reason provided"):

        if ctx.guild is None:
            return await ctx.reply("This command can only be used in server.")

        guild = ctx.guild
        moderator = ctx.author
        bot_member = guild.me

        if user.id == moderator.id:
            return await ctx.reply(embed=discord.Embed(description="You cannot softban yourself.", color=Colors.ERROR))

        if user.id == bot_member.id:
            return await ctx.reply(embed=discord.Embed(description="You cannot softban the bot.", color=Colors.ERROR))

        member = guild.get_member(user.id)

        if member:
            if member == guild.owner:
                return await ctx.reply(embed=discord.Embed(description="You cannot softban the server owner.", color=Colors.ERROR))
            if member.top_role >= moderator.top_role and moderator != guild.owner:
                return await ctx.reply(embed=discord.Embed(description="You cannot softban a member with equal or higher role.", color=Colors.ERROR))
            if member.top_role >= bot_member.top_role:
                return await ctx.reply(embed=discord.Embed(description="I cannot softban this member due to role hierarchy.", color=Colors.ERROR))

        seconds = self.parse_duration(duration) if duration else None

        try:
            await guild.ban(user, reason=f"{moderator} | {reason}")
            await guild.unban(user, reason=f"Softban completed by {moderator}")

            if seconds:
                await self.schedule_unban(guild.id, user.id, seconds)

            avatar = member.display_avatar.url if member else user.display_avatar.url

            embed = discord.Embed(
                title="Member Softbanned",
                description=f"User: {user} | {user.id}\nModerator: {moderator}\nDuration: {duration if duration else 'Permanent'}\nReason: {reason}",
                color=Colors.BAN
            )
            embed.set_thumbnail(url=avatar)

            await ctx.reply(embed=embed)

        except discord.Forbidden:
            await ctx.reply(embed=discord.Embed(description="I do not have permission to softban this user.", color=Colors.ERROR))

        except discord.HTTPException:
            await ctx.reply(embed=discord.Embed(description="Discord rejected the softban request.", color=Colors.ERROR))

        except Exception:
            await ctx.reply(embed=discord.Embed(description="Unexpected error occurred.", color=Colors.ERROR))


async def setup(bot: commands.Bot):
    await bot.add_cog(SoftBan(bot))