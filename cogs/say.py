import discord
from discord.ext import commands
from discord import app_commands
from utils.colors import Colors

class Say(commands.Cog):

    def __init__(self, bot: commands.Bot):
        self.bot = bot

    async def reply_embed(self, interaction: discord.Interaction, message: str, ephemeral: bool = False):
        embed = discord.Embed(description=message, color=Colors.SUCCESS)

        if interaction.response.is_done():
            await interaction.followup.send(embed=embed, ephemeral=ephemeral)
        else:
            await interaction.response.send_message(embed=embed, ephemeral=ephemeral)

    @app_commands.command(name="say", description="Make the bot say something")
    @app_commands.describe(
        message="Message to say",
        channel="Optional channel to send the message in"
    )
    async def say(self, interaction: discord.Interaction, message: str, channel: discord.TextChannel = None):

        if interaction.guild is None:
            return await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )

        if not interaction.user.guild_permissions.manage_guild:
            embed = discord.Embed(
                description="You need **Manage Server** permission to use this command.",
                color=Colors.ERROR
            )
            return await self.reply_embed(interaction, embed.description, ephemeral=True)

        target_channel = channel or interaction.channel

        try:
            await self.reply_embed(
                interaction,
                f"Message successfully sent to {target_channel.mention}.",
                ephemeral=True
            )

            await target_channel.send(message)

        except discord.Forbidden:
            embed = discord.Embed(
                description="I do not have permission to send messages in the target channel.",
                color=Colors.ERROR
            )
            await self.reply_embed(interaction, embed.description, ephemeral=True)

        except discord.HTTPException:
            embed = discord.Embed(
                description="An unexpected error occurred while sending the message.",
                color=Colors.ERROR
            )
            await self.reply_embed(interaction, embed.description, ephemeral=True)


async def setup(bot: commands.Bot):
    await bot.add_cog(Say(bot))