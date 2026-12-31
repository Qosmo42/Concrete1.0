import discord
import asyncio
from discord.ext import commands
from discord import app_commands
from utils.colors import Colors


class Role(commands.Cog):

    def __init__(self, bot: commands.Bot):
        self.bot = bot

    role = app_commands.Group(
        name="role",
        description="Manage server roles and members"
    )

    async def server_check(self, interaction: discord.Interaction):
        if interaction.guild is None:
            await interaction.response.send_message(
                "This command can only be used in server.",
                ephemeral=True
            )
            return False
        return True

    def hierarchy_check(self, interaction, role):

        guild = interaction.guild
        moderator = interaction.user
        bot_member = guild.me

        if role == guild.default_role:
            return "You cannot manage the @everyone role."

        if role >= bot_member.top_role:
            return "I cannot manage this role due to role hierarchy."

        if role >= moderator.top_role and moderator != guild.owner:
            return "You cannot manage a role higher or equal to your top role."

        return None

    async def permission_check(self, interaction):

        moderator = interaction.user
        bot_member = interaction.guild.me

        if not moderator.guild_permissions.manage_roles:
            embed = discord.Embed(
                description="You do not have permission to manage roles.",
                color=Colors.ERROR
            )
            await interaction.response.send_message(embed=embed, ephemeral=True)
            return False

        if not bot_member.guild_permissions.manage_roles:
            embed = discord.Embed(
                description="I do not have permission to manage roles.",
                color=Colors.ERROR
            )
            await interaction.response.send_message(embed=embed, ephemeral=True)
            return False

        return True

    @role.command(name="add", description="Add a role to a member")
    @app_commands.describe(
        member="Member who will receive the role",
        role="Role you want to add to the member"
    )
    async def role_add(self, interaction: discord.Interaction, member: discord.Member, role: discord.Role):

        if not await self.server_check(interaction):
            return

        if not await self.permission_check(interaction):
            return

        await interaction.response.defer()

        error = self.hierarchy_check(interaction, role)
        if error:
            embed = discord.Embed(description=error, color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        if role in member.roles:
            embed = discord.Embed(description="Member already has this role.", color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        try:

            await member.add_roles(role)

            embed = discord.Embed(
                title="Role Added",
                description=f"{role.mention} added to {member.mention}",
                color=Colors.SUCCESS
            )

            embed.set_thumbnail(url=member.display_avatar.url)

            await interaction.followup.send(embed=embed)

        except Exception:
            embed = discord.Embed(description="Failed to add role.", color=Colors.ERROR)
            await interaction.followup.send(embed=embed, ephemeral=True)

    @role.command(name="remove", description="Remove a role from a member")
    @app_commands.describe(
        member="Member whose role will be removed",
        role="Role you want to remove"
    )
    async def role_remove(self, interaction: discord.Interaction, member: discord.Member, role: discord.Role):

        if not await self.server_check(interaction):
            return

        if not await self.permission_check(interaction):
            return

        await interaction.response.defer()

        error = self.hierarchy_check(interaction, role)
        if error:
            embed = discord.Embed(description=error, color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        if role not in member.roles:
            embed = discord.Embed(description="Member does not have this role.", color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        try:

            await member.remove_roles(role)

            embed = discord.Embed(
                title="Role Removed",
                description=f"{role.mention} removed from {member.mention}",
                color=Colors.SUCCESS
            )

            embed.set_thumbnail(url=member.display_avatar.url)

            await interaction.followup.send(embed=embed)

        except Exception:
            embed = discord.Embed(description="Failed to remove role.", color=Colors.ERROR)
            await interaction.followup.send(embed=embed, ephemeral=True)

    @role.command(name="create", description="Create a new role in the server")
    @app_commands.describe(
        name="Name of the new role",
        color="Hex color for the role (example: #ff0000)"
    )
    async def role_create(self, interaction: discord.Interaction, name: str, color: str):

        if not await self.server_check(interaction):
            return

        if not await self.permission_check(interaction):
            return

        await interaction.response.defer()

        try:
            color_value = discord.Color(int(color.replace("#", ""), 16))
        except:
            embed = discord.Embed(description="Invalid color format. Example: #ff0000", color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        try:

            role = await interaction.guild.create_role(
                name=name,
                color=color_value
            )

            embed = discord.Embed(
                title="Role Created",
                description=f"{role.mention} created successfully.",
                color=Colors.SUCCESS
            )

            await interaction.followup.send(embed=embed)

        except Exception:
            embed = discord.Embed(description="Failed to create role.", color=Colors.ERROR)
            await interaction.followup.send(embed=embed, ephemeral=True)

    @role.command(name="delete", description="Delete a role from the server")
    @app_commands.describe(
        role="Role you want to delete"
    )
    async def role_delete(self, interaction: discord.Interaction, role: discord.Role):

        if not await self.server_check(interaction):
            return

        if not await self.permission_check(interaction):
            return

        await interaction.response.defer()

        error = self.hierarchy_check(interaction, role)
        if error:
            embed = discord.Embed(description=error, color=Colors.ERROR)
            return await interaction.followup.send(embed=embed, ephemeral=True)

        try:

            await role.delete()

            embed = discord.Embed(
                title="Role Deleted",
                description=f"{role.name} deleted successfully.",
                color=Colors.SUCCESS
            )

            await interaction.followup.send(embed=embed)

        except Exception:
            embed = discord.Embed(description="Failed to delete role.", color=Colors.ERROR)
            await interaction.followup.send(embed=embed, ephemeral=True)

    @role.command(name="giveall", description="Give a role to every member and bot in the server")
    @app_commands.describe(
        role="Role that will be given to everyone"
    )
    async def role_giveall(self, interaction: discord.Interaction, role: discord.Role):

        if not await self.server_check(interaction):
            return

        if not await self.permission_check(interaction):
            return

        error = self.hierarchy_check(interaction, role)
        if error:
            embed = discord.Embed(description=error, color=Colors.ERROR)
            return await interaction.response.send_message(embed=embed, ephemeral=True)

        members = [m for m in interaction.guild.members if role not in m.roles]

        total = len(members)
        estimated = round(total * 0.5)

        embed = discord.Embed(
            description=f"Adding {role.mention} to all members.\n\nEstimated time: {estimated} seconds",
            color=Colors.INFO
        )

        await interaction.response.send_message(embed=embed)

        added = 0

        for member in members:
            try:
                await member.add_roles(role)
                added += 1
                await asyncio.sleep(0.5)
            except:
                pass

        done = discord.Embed(
            description=f"Added {role.mention} to {added} members.",
            color=Colors.SUCCESS
        )

        await interaction.edit_original_response(embed=done)

    @role.command(name="removeall", description="Remove a role from every member and bot")
    @app_commands.describe(
        role="Role that will be removed from everyone"
    )
    async def role_removeall(self, interaction: discord.Interaction, role: discord.Role):

        if not await self.server_check(interaction):
            return

        if not await self.permission_check(interaction):
            return

        error = self.hierarchy_check(interaction, role)
        if error:
            embed = discord.Embed(description=error, color=Colors.ERROR)
            return await interaction.response.send_message(embed=embed, ephemeral=True)

        members = [m for m in interaction.guild.members if role in m.roles]

        total = len(members)
        estimated = round(total * 0.5)

        embed = discord.Embed(
            description=f"Removing {role.mention} from all members.\n\nEstimated time: {estimated} seconds",
            color=Colors.INFO
        )

        await interaction.response.send_message(embed=embed)

        removed = 0

        for member in members:
            try:
                await member.remove_roles(role)
                removed += 1
                await asyncio.sleep(0.5)
            except:
                pass

        done = discord.Embed(
            description=f"Removed {role.mention} from {removed} members.",
            color=Colors.SUCCESS
        )

        await interaction.edit_original_response(embed=done)


async def setup(bot: commands.Bot):
    await bot.add_cog(Role(bot))