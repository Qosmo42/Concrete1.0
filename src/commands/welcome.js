import { ChannelType, MessageFlags, PermissionFlagsBits, SlashCommandBuilder, EmbedBuilder } from 'discord.js';
import { getGuild, updateGuild } from '../store.js';
import { THEMES } from '../card.js';
import { buildMessage } from '../welcome.js';

const channelOpt = (o, req = false) =>
  o.setName('channel').setDescription('Text channel').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(req);

export const data = new SlashCommandBuilder()
  .setName('welcome')
  .setDescription('Configure Unique Welcome')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .setDMPermission(false)
  .addSubcommand((s) =>
    s.setName('setup').setDescription('Quick setup: channel + optional auto-role')
      .addChannelOption((o) => channelOpt(o, true).setDescription('Where welcome cards are sent'))
      .addRoleOption((o) => o.setName('role').setDescription('Role given to every new member')))
  .addSubcommand((s) =>
    s.setName('message').setDescription('Custom welcome text ({user} {username} {server} {count})')
      .addStringOption((o) => o.setName('text').setDescription('Message, or "reset"').setMaxLength(1000).setRequired(true)))
  .addSubcommand((s) =>
    s.setName('title').setDescription('Big title on the card (default: WELCOME)')
      .addStringOption((o) => o.setName('text').setDescription('Up to 14 chars, or "reset"').setMaxLength(14).setRequired(true)))
  .addSubcommand((s) =>
    s.setName('theme').setDescription('Card color theme')
      .addStringOption((o) => o.setName('name').setDescription('Theme').setRequired(true)
        .addChoices(...Object.entries(THEMES).map(([value, t]) => ({ name: t.label, value })))))
  .addSubcommand((s) =>
    s.setName('language').setDescription('Default message language')
      .addStringOption((o) => o.setName('lang').setDescription('Language').setRequired(true)
        .addChoices({ name: 'English', value: 'en' }, { name: 'فارسی', value: 'fa' })))
  .addSubcommand((s) =>
    s.setName('dm').setDescription('Also DM new members')
      .addBooleanOption((o) => o.setName('enabled').setDescription('On / off').setRequired(true)))
  .addSubcommand((s) =>
    s.setName('animated').setDescription('Animated GIF cards (on) or static PNG (off)')
      .addBooleanOption((o) => o.setName('enabled').setDescription('On / off').setRequired(true)))
  .addSubcommand((s) =>
    s.setName('links').setDescription('Rules / roles buttons under the card (leave empty to remove)')
      .addChannelOption((o) => o.setName('rules').setDescription('Rules channel').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum))
      .addChannelOption((o) => o.setName('roles').setDescription('Roles / self-roles channel').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum)))
  .addSubcommand((s) =>
    s.setName('goodbye').setDescription('Goodbye cards (leave channel empty to disable)')
      .addChannelOption((o) => channelOpt(o)))
  .addSubcommand((s) =>
    s.setName('toggle').setDescription('Turn the welcome system on or off')
      .addBooleanOption((o) => o.setName('enabled').setDescription('On / off').setRequired(true)))
  .addSubcommand((s) => s.setName('test').setDescription('Preview the welcome card with yourself'))
  .addSubcommand((s) => s.setName('show').setDescription('Show current settings'));

const ok = (i, text) => i.reply({ content: text, flags: MessageFlags.Ephemeral });

export async function execute(i) {
  const sub = i.options.getSubcommand();
  const id = i.guildId;

  switch (sub) {
    case 'setup': {
      const ch = i.options.getChannel('channel');
      const role = i.options.getRole('role');
      updateGuild(id, { enabled: true, welcomeChannel: ch.id, autoRole: role?.id ?? null });
      return ok(i, `Welcome cards will be sent in ${ch}${role ? ` and new members get ${role}` : ''}. Try \`/welcome test\`.`);
    }
    case 'message': {
      const t = i.options.getString('text');
      updateGuild(id, { message: t.toLowerCase() === 'reset' ? null : t });
      return ok(i, 'Welcome message updated.');
    }
    case 'title': {
      const t = i.options.getString('text');
      updateGuild(id, { title: t.toLowerCase() === 'reset' ? null : t });
      return ok(i, 'Card title updated.');
    }
    case 'theme':
      updateGuild(id, { theme: i.options.getString('name') });
      return ok(i, 'Theme updated. Preview it with `/welcome test`.');
    case 'language':
      updateGuild(id, { language: i.options.getString('lang') });
      return ok(i, 'Language updated.');
    case 'dm':
      updateGuild(id, { dm: i.options.getBoolean('enabled') });
      return ok(i, 'DM setting updated.');
    case 'animated':
      updateGuild(id, { animated: i.options.getBoolean('enabled') });
      return ok(i, 'Card style updated. Preview it with `/welcome test`.');
    case 'links': {
      const rules = i.options.getChannel('rules');
      const roles = i.options.getChannel('roles');
      updateGuild(id, { rulesChannel: rules?.id ?? null, rolesChannel: roles?.id ?? null });
      return ok(i, rules || roles ? 'Buttons updated.' : 'Buttons removed.');
    }
    case 'goodbye': {
      const ch = i.options.getChannel('channel');
      updateGuild(id, { goodbyeChannel: ch?.id ?? null });
      return ok(i, ch ? `Goodbye cards will go to ${ch}.` : 'Goodbye cards disabled.');
    }
    case 'toggle':
      updateGuild(id, { enabled: i.options.getBoolean('enabled') });
      return ok(i, 'Welcome system updated.');
    case 'test': {
      await i.deferReply({ flags: MessageFlags.Ephemeral });
      const payload = await buildMessage(i.member, getGuild(id), 'welcome');
      return i.editReply(payload);
    }
    case 'show': {
      const c = getGuild(id);
      const embed = new EmbedBuilder()
        .setColor(THEMES[c.theme]?.accent ?? '#F7C948')
        .setTitle('Unique Welcome settings')
        .addFields(
          { name: 'Status', value: c.enabled ? '🟢 On' : '🔴 Off', inline: true },
          { name: 'Theme', value: THEMES[c.theme]?.label ?? c.theme, inline: true },
          { name: 'Language', value: c.language, inline: true },
          { name: 'Welcome channel', value: c.welcomeChannel ? `<#${c.welcomeChannel}>` : '—', inline: true },
          { name: 'Goodbye channel', value: c.goodbyeChannel ? `<#${c.goodbyeChannel}>` : '—', inline: true },
          { name: 'Auto-role', value: c.autoRole ? `<@&${c.autoRole}>` : '—', inline: true },
          { name: 'DM', value: c.dm ? 'On' : 'Off', inline: true },
          { name: 'Card', value: c.animated ? 'Animated GIF' : 'Static PNG', inline: true },
          { name: 'Buttons', value: [c.rulesChannel && `Rules <#${c.rulesChannel}>`, c.rolesChannel && `Roles <#${c.rolesChannel}>`].filter(Boolean).join(' · ') || '—', inline: true },
        );
      return i.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }
  }
}
