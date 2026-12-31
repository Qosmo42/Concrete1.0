import discord
from discord.ext import commands
from discord import app_commands
from utils.colors import Colors


class Kick(commands.Cog):

    def __init__(self, bot: commands.Bot):
        self.bot = bot


    @app_commands.command(name="kick", description="Kick a user from the server")
    @app_commands.describe(
        user="User to kick",
        reason="Reason for the kick"
    )
    async def kick(
        self,
        interaction: discord.Interaction,
        user: discord.User,
        reason: str = "No reason provided"
    ):

        if interaction.guild is None:
            return await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )

        await interaction.response.defer()

        guild = interaction.guild
        moderator = interaction.user
        bot_member = guild.me

        if not moderator.guild_permissions.kick_members:

            embed = discord.Embed(
                description="You do not have permission to kick members.",
                color=Colors.ERROR
            )

            await interaction.followup.send(embed=embed, ephemeral=True)
            return

        if not bot_member.guild_permissions.kick_members:

            embed = discord.Embed(
                description="I do not have permission to kick members.",
                color=Colors.ERROR
            )

            await interaction.followup.send(embed=embed, ephemeral=True)
            return

        if user.id == moderator.id:

            embed = discord.Embed(
                description="You cannot kick yourself.",
                color=Colors.ERROR
            )

            await interaction.followup.send(embed=embed, ephemeral=True)
            return

        if user.id == bot_member.id:

            embed = discord.Embed(
                description="You cannot kick the bot.",
                color=Colors.ERROR
            )

            await interaction.followup.send(embed=embed, ephemeral=True)
            return


        member = guild.get_member(user.id)

        if member:

            if member == guild.owner:

                embed = discord.Embed(
                    description="You cannot kick the server owner.",
                    color=Colors.ERROR
                )

                await interaction.followup.send(embed=embed, ephemeral=True)
                return


            if member.top_role >= moderator.top_role and moderator != guild.owner:

                embed = discord.Embed(
                    description="You cannot kick a member with an equal or higher role.",
                    color=Colors.ERROR
                )

                await interaction.followup.send(embed=embed, ephemeral=True)
                return


            if member.top_role >= bot_member.top_role:

                embed = discord.Embed(
                    description="I cannot kick this member due to role hierarchy.",
                    color=Colors.ERROR
                )

                await interaction.followup.send(embed=embed, ephemeral=True)
                return


        if not member:

            embed = discord.Embed(
                description="This user is not in the server.",
                color=Colors.ERROR
            )

            await interaction.followup.send(embed=embed, ephemeral=True)
            return


        try:

            try:

                dm_embed = discord.Embed(
                    title=f"You were kicked from {guild.name}",
                    description=(
                        f"**Moderator**: {moderator}\n"
                        f"**Reason**: {reason}"
                    ),
                    color=Colors.KICK
                )

                await user.send(embed=dm_embed)

            except:
                pass


            await member.kick(reason=f"{moderator} | {reason}")


            embed = discord.Embed(
                title="Member kicked",
                description=(
                    f"**User**: {user} | {user.id}\n"
                    f"**Moderator**: {moderator}\n"
                    f"**Reason**: {reason}\n"
                ),
                color=Colors.KICK
            )

            embed.set_thumbnail(url=member.display_avatar.url)

            await interaction.followup.send(embed=embed)


        except discord.Forbidden:

            embed = discord.Embed(
                description="I do not have permission to kick this user.",
                color=Colors.ERROR
            )

            await interaction.followup.send(embed=embed, ephemeral=True)


        except discord.HTTPException:

            embed = discord.Embed(
                description="Discord rejected the kick request.",
                color=Colors.ERROR
            )

            await interaction.followup.send(embed=embed, ephemeral=True)


        except Exception:

            embed = discord.Embed(
                description="An unexpected error occurred while kicking the user.",
                color=Colors.ERROR
            )

            await interaction.followup.send(embed=embed, ephemeral=True)


    @commands.command(name="kick")
    @commands.has_permissions(kick_members=True)
    async def prefix_kick(
        self,
        ctx: commands.Context,
        user: discord.Member,
        *,
        reason: str = "No reason provided"
    ):

        if ctx.guild is None:
            embed = discord.Embed(
                description="This command can only be used in server.",
                color=Colors.ERROR
            )
            return await ctx.reply(embed=embed)

        moderator = ctx.author
        guild = ctx.guild
        bot_member = guild.me


        if user.id == moderator.id:

            embed = discord.Embed(
                description="You cannot kick yourself.",
                color=Colors.ERROR
            )

            await ctx.reply(embed=embed)
            return


        if user.id == bot_member.id:

            embed = discord.Embed(
                description="You cannot kick the bot.",
                color=Colors.ERROR
            )

            await ctx.reply(embed=embed)
            return


        if user == guild.owner:

            embed = discord.Embed(
                description="You cannot kick the server owner.",
                color=Colors.ERROR
            )

            await ctx.reply(embed=embed)
            return


        if user.top_role >= moderator.top_role and moderator != guild.owner:

            embed = discord.Embed(
                description="You cannot kick a member with an equal or higher role.",
                color=Colors.ERROR
            )

            await ctx.reply(embed=embed)
            return


        if user.top_role >= bot_member.top_role:

            embed = discord.Embed(
                description="I cannot kick this member due to role hierarchy.",
                color=Colors.ERROR
            )

            await ctx.reply(embed=embed)
            return


        try:

            try:

                dm_embed = discord.Embed(
                    title=f"You were kicked from {guild.name}",
                    description=(
                        f"**Moderator**: {moderator}\n"
                        f"**Reason**: {reason}"
                    ),
                    color=Colors.KICK
                )

                await user.send(embed=dm_embed)

            except:
                pass


            await user.kick(reason=f"{moderator} | {reason}")


            embed = discord.Embed(
                title="Member kicked",
                description=(
                    f"**User**: {user} | {user.id}\n"
                    f"**Moderator**: {moderator}\n"
                    f"**Reason**: {reason}\n"
                ),
                color=Colors.KICK
            )

            embed.set_thumbnail(url=user.display_avatar.url)

            await ctx.reply(embed=embed)


        except discord.Forbidden:

            embed = discord.Embed(
                description="I do not have permission to kick this user.",
                color=Colors.ERROR
            )

            await ctx.reply(embed=embed)


        except discord.HTTPException:

            embed = discord.Embed(
                description="Discord rejected the kick request.",
                color=Colors.ERROR
            )

            await ctx.reply(embed=embed)


        except Exception:

            embed = discord.Embed(
                description="An unexpected error occurred while kicking the user.",
                color=Colors.ERROR
            )

            await ctx.reply(embed=embed)


async def setup(bot: commands.Bot):
    await bot.add_cog(Kick(bot))