import discord
from discord.ext import commands
from discord import app_commands
import asyncio
from utils.colors import Colors

MAX_PURGE = 1000


class Purge(commands.Cog):

    def __init__(self, bot: commands.Bot):
        self.bot = bot

    purge = app_commands.Group(name="purge", description="Delete messages")

    async def send_embed(self, ctx_or_interaction, description: str, color=Colors.INFO, ephemeral=False):
        embed = discord.Embed(description=description, color=color)
        try:
            if isinstance(ctx_or_interaction, discord.Interaction):
                if not ctx_or_interaction.response.is_done():
                    await ctx_or_interaction.response.send_message(embed=embed, ephemeral=ephemeral)
                else:
                    await ctx_or_interaction.followup.send(embed=embed, ephemeral=ephemeral)
            else:
                return await ctx_or_interaction.send(embed=embed)
        except discord.HTTPException:
            pass

    async def async_delete_messages(self, messages):
        deleted_count = 0
        for msg in messages:
            try:
                await msg.delete()
                deleted_count += 1
                await asyncio.sleep(0.01)
            except (discord.Forbidden, discord.HTTPException):
                continue
        return deleted_count

    @purge.command(name="all", description="Delete last messages in this channel")
    @app_commands.describe(count="Number of messages to delete (max 1000)")
    async def purge_all(self, interaction: discord.Interaction, count: int):

        if interaction.guild is None:
            return await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )

        await interaction.response.defer(ephemeral=True)

        if not interaction.user.guild_permissions.manage_messages:
            return await self.send_embed(interaction, "You do not have permission to manage messages.", Colors.ERROR, True)

        if not interaction.guild.me.guild_permissions.manage_messages:
            return await self.send_embed(interaction, "I do not have permission to manage messages.", Colors.ERROR, True)

        if count < 1 or count > MAX_PURGE:
            return await self.send_embed(interaction, f"Count must be between 1 and {MAX_PURGE}.", Colors.ERROR, True)

        try:
            deleted = await interaction.channel.purge(limit=count)
            await self.send_embed(interaction, f"Deleted {len(deleted)} messages.", Colors.SUCCESS, True)

        except discord.Forbidden:
            await self.send_embed(interaction, "Missing permissions to delete messages.", Colors.ERROR, True)

        except discord.HTTPException:
            await self.send_embed(interaction, "Discord rejected the purge request.", Colors.ERROR, True)

        except Exception:
            await self.send_embed(interaction, "An unexpected error occurred while deleting messages.", Colors.ERROR, True)


    @purge.command(name="user", description="Delete messages from a specific user")
    @app_commands.describe(user="The user to delete messages from", count="Number of messages to delete (max 1000)")
    async def purge_user(self, interaction: discord.Interaction, user: discord.Member, count: int):

        if interaction.guild is None:
            return await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )

        await interaction.response.defer(ephemeral=True)

        if not interaction.user.guild_permissions.manage_messages:
            return await self.send_embed(interaction, "You do not have permission to manage messages.", Colors.ERROR, True)

        if not interaction.guild.me.guild_permissions.manage_messages:
            return await self.send_embed(interaction, "I do not have permission to manage messages.", Colors.ERROR, True)

        if count < 1 or count > MAX_PURGE:
            return await self.send_embed(interaction, f"Count must be between 1 and {MAX_PURGE}.", Colors.ERROR, True)

        try:
            deleted_msgs = []

            async for msg in interaction.channel.history(limit=None, oldest_first=False):
                if msg.author.id == user.id:
                    deleted_msgs.append(msg)

                    if len(deleted_msgs) >= count:
                        break

            if not deleted_msgs:
                return await self.send_embed(interaction, f"No messages found from {user.mention}.", Colors.ERROR, True)

            deleted_count = await self.async_delete_messages(deleted_msgs)

            await self.send_embed(interaction, f"Deleted {deleted_count} messages from {user.mention}.", Colors.SUCCESS, True)

        except discord.Forbidden:
            await self.send_embed(interaction, "Missing permissions to delete messages.", Colors.ERROR, True)

        except discord.HTTPException:
            await self.send_embed(interaction, "Discord rejected the purge request.", Colors.ERROR, True)

        except Exception:
            await self.send_embed(interaction, "An unexpected error occurred while deleting messages.", Colors.ERROR, True)


    @commands.command(name="purge")
    @commands.has_permissions(manage_messages=True)
    async def purge_prefix(self, ctx, count: int = None):

        if count is None:
            msg = await ctx.send(embed=discord.Embed(description="Usage: !purge <count>", color=Colors.ERROR))
            await asyncio.sleep(3)
            return await msg.delete()

        if count < 1 or count > MAX_PURGE:
            msg = await ctx.send(embed=discord.Embed(description=f"Count must be between 1 and {MAX_PURGE}.", color=Colors.ERROR))
            await asyncio.sleep(3)
            return await msg.delete()

        if not ctx.guild.me.guild_permissions.manage_messages:
            msg = await ctx.send(embed=discord.Embed(description="I do not have permission to manage messages.", color=Colors.ERROR))
            await asyncio.sleep(3)
            return await msg.delete()

        try:
            deleted = await ctx.channel.purge(limit=count + 1)

            msg = await ctx.send(embed=discord.Embed(description=f"Deleted {len(deleted)-1} messages.", color=Colors.SUCCESS))

            await asyncio.sleep(3)
            await msg.delete()

        except discord.Forbidden:
            msg = await ctx.send(embed=discord.Embed(description="Missing permissions to delete messages.", color=Colors.ERROR))
            await asyncio.sleep(3)
            await msg.delete()

        except discord.HTTPException:
            msg = await ctx.send(embed=discord.Embed(description="Discord rejected the purge request.", color=Colors.ERROR))
            await asyncio.sleep(3)
            await msg.delete()

        except Exception:
            msg = await ctx.send(embed=discord.Embed(description="An unexpected error occurred while deleting messages.", color=Colors.ERROR))
            await asyncio.sleep(3)
            await msg.delete()


    @purge_prefix.error
    async def purge_prefix_error(self, ctx, error):

        if isinstance(error, commands.MissingPermissions):

            msg = await ctx.send(embed=discord.Embed(description="You do not have permission to manage messages.", color=Colors.ERROR))

            await asyncio.sleep(3)
            await msg.delete()

        elif isinstance(error, commands.BadArgument):

            msg = await ctx.send(embed=discord.Embed(description="Invalid number provided.", color=Colors.ERROR))

            await asyncio.sleep(3)
            await msg.delete()

        else:

            msg = await ctx.send(embed=discord.Embed(description="An unexpected error occurred.", color=Colors.ERROR))

            await asyncio.sleep(3)
            await msg.delete()


async def setup(bot: commands.Bot):
    await bot.add_cog(Purge(bot))