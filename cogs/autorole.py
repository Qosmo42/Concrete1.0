import discord
from discord.ext import commands
from discord import app_commands
import os
import json
from utils.colors import Colors

DATA_FILE = "data/autorole.json"

class AutoRole(commands.Cog):
    def __init__(self, bot: commands.Bot):
        self.bot = bot
        self.ensure_file()
        self.load_roles()
        bot.add_listener(self.on_member_join)

    def ensure_file(self):
        os.makedirs("data", exist_ok=True)
        if not os.path.exists(DATA_FILE):
            with open(DATA_FILE, "w") as f:
                json.dump({}, f, indent=4)

    def load_roles(self):
        with open(DATA_FILE, "r") as f:
            self.roles = json.load(f)

    def save_roles(self):
        with open(DATA_FILE, "w") as f:
            json.dump(self.roles, f, indent=4)

    async def on_member_join(self, member: discord.Member):
        guild_id = str(member.guild.id)
        if guild_id not in self.roles:
            return
        assigned_roles = []
        for role_id in self.roles[guild_id]:
            role = member.guild.get_role(role_id)
            if role:
                try:
                    await member.add_roles(role, reason="Autorole assigned")
                    assigned_roles.append(role.name)
                except discord.Forbidden:
                    pass
                except discord.HTTPException:
                    pass

    autorole = app_commands.Group(name="autorole", description="Manage autoroles")

    @autorole.command(name="add", description="Add a role to autorole list")
    @app_commands.describe(role="Role to assign automatically")
    async def add(self, interaction: discord.Interaction, role: discord.Role):

        if interaction.guild is None:
            return await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )

        if not interaction.user.guild_permissions.manage_roles:
            embed = discord.Embed(
                description="You need Manage Roles permission to add autoroles.",
                color=Colors.ERROR
            )
            return await interaction.response.send_message(embed=embed, ephemeral=True)

        guild_id = str(interaction.guild.id)
        if guild_id not in self.roles:
            self.roles[guild_id] = []

        if role.id in self.roles[guild_id]:
            embed = discord.Embed(
                description=f"{role.mention} is already in the autorole list.",
                color=Colors.ERROR
            )
            return await interaction.response.send_message(embed=embed, ephemeral=True)

        self.roles[guild_id].append(role.id)
        self.save_roles()

        embed = discord.Embed(
            description=f"{role.mention} has been added to autorole list.",
            color=Colors.SUCCESS
        )
        await interaction.response.send_message(embed=embed)

    @autorole.command(name="remove", description="Remove a role from autorole list")
    @app_commands.describe(role="Role to remove from autorole list")
    async def remove(self, interaction: discord.Interaction, role: discord.Role):

        if interaction.guild is None:
            return await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )

        if not interaction.user.guild_permissions.manage_roles:
            embed = discord.Embed(
                description="You need Manage Roles permission to remove autoroles.",
                color=Colors.ERROR
            )
            return await interaction.response.send_message(embed=embed, ephemeral=True)

        guild_id = str(interaction.guild.id)
        if guild_id not in self.roles or role.id not in self.roles[guild_id]:
            embed = discord.Embed(
                description=f"{role.mention} is not in the autorole list.",
                color=Colors.ERROR
            )
            return await interaction.response.send_message(embed=embed, ephemeral=True)

        self.roles[guild_id].remove(role.id)
        self.save_roles()

        embed = discord.Embed(
            description=f"{role.mention} has been removed from autorole list.",
            color=Colors.WARNING
        )
        await interaction.response.send_message(embed=embed)


async def setup(bot: commands.Bot):
    await bot.add_cog(AutoRole(bot))