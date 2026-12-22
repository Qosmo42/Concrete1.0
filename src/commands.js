import { AttachmentBuilder, PermissionFlagsBits as P, SlashCommandBuilder } from 'discord.js';
import config from '../config.js';
import { store } from './lib/store.js';
import { t } from './lib/i18n.js';
import * as ui from './lib/ui.js';
import * as tk from './lib/tickets.js';
import { buildTranscript } from './lib/transcript.js';

const admin = P.ManageGuild;

export const definitions = [
  new SlashCommandBuilder().setName('panel').setDescription('Send the ticket panel to a channel')
    .setDefaultMemberPermissions(admin).setDMPermission(false)
    .addChannelOption((o) => o.setName('channel').setDescription('Where to send it (default: here)')),

  new SlashCommandBuilder().setName('ticket').setDescription('Manage the current ticket').setDMPermission(false)
    .addSubcommand((s) => s.setName('add').setDescription('Add a member to this ticket').addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true)))
    .addSubcommand((s) => s.setName('remove').setDescription('Remove a member from this ticket').addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true)))
    .addSubcommand((s) => s.setName('rename').setDescription('Rename this ticket').addStringOption((o) => o.setName('name').setDescription('New name').setRequired(true).setMaxLength(60)))
    .addSubcommand((s) => s.setName('claim').setDescription('Claim / release this ticket'))
    .addSubcommand((s) => s.setName('close').setDescription('Close this ticket').addStringOption((o) => o.setName('reason').setDescription('Reason').setMaxLength(500)))
    .addSubcommand((s) => s.setName('transcript').setDescription('Get an HTML transcript of this ticket')),

  new SlashCommandBuilder().setName('stats').setDescription('Ticket statistics')
    .setDefaultMemberPermissions(admin).setDMPermission(false),

  new SlashCommandBuilder().setName('blacklist').setDescription('Block or unblock a member from opening tickets')
    .setDefaultMemberPermissions(admin).setDMPermission(false)
    .addSubcommand((s) => s.setName('add').setDescription('Block a member').addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true)))
    .addSubcommand((s) => s.setName('remove').setDescription('Unblock a member').addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))),
].map((c) => c.toJSON());

const reply = (i, embed) => i.reply({ embeds: [embed], flags: tk.EPH });

export async function handleCommand(i) {
  if (!i.inGuild()) return;

  if (i.commandName === 'panel') {
    const channel = i.options.getChannel('channel') ?? i.channel;
    await channel.send(ui.panelMessage());
    return reply(i, ui.okEmbed(t('panel.sent', { channel: `<#${channel.id}>` })));
  }

  if (i.commandName === 'stats') return i.reply({ embeds: [tk.statsEmbed(i.guildId)], flags: tk.EPH });

  if (i.commandName === 'blacklist') {
    const user = i.options.getUser('user', true);
    const add = i.options.getSubcommand() === 'add';
    store.blacklist(user.id, add);
    return reply(i, ui.okEmbed(t(add ? 'bl.added' : 'bl.removed', { user: `<@${user.id}>` })));
  }

  const ticket = store.get(i.channelId);
  if (!ticket || ticket.deleted) return reply(i, ui.errEmbed(t('err.notTicket')));
  const sub = i.options.getSubcommand();
  const support = tk.isSupport(i.member);
  const owner = ticket.userId === i.user.id;

  if (sub === 'close') {
    if (!support && !(owner && config.allowUserClose)) return reply(i, ui.errEmbed(t('err.noPerm')));
    if (ticket.status !== 'open') return reply(i, ui.errEmbed(t('err.closed')));
    await i.deferReply({ flags: tk.EPH });
    await tk.closeTicket(i.guild, i.channel, ticket, i.user, i.options.getString('reason'));
    return i.editReply({ embeds: [ui.okEmbed('🔒')] });
  }

  if (sub === 'transcript') {
    if (!support && !owner) return reply(i, ui.errEmbed(t('err.noPerm')));
    await i.deferReply({ flags: tk.EPH });
    const { buffer } = await buildTranscript(i.channel, ticket);
    return i.editReply({ files: [new AttachmentBuilder(buffer, { name: `transcript-${String(ticket.number).padStart(4, '0')}.html` })] });
  }

  if (!support) return reply(i, ui.errEmbed(t('err.noPerm')));
  if (ticket.status !== 'open') return reply(i, ui.errEmbed(t('err.closed')));

  if (sub === 'claim') {
    const res = await tk.toggleClaim(i.channel, ticket, i.user);
    return res.error ? reply(i, ui.errEmbed(res.error)) : reply(i, ui.okEmbed('✔'));
  }

  if (sub === 'add' || sub === 'remove') {
    const user = i.options.getUser('user', true);
    if (user.id === ticket.userId) return reply(i, ui.errEmbed(t('err.noPerm')));
    if (sub === 'add') {
      await i.channel.permissionOverwrites.edit(user.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true, EmbedLinks: true });
    } else {
      await i.channel.permissionOverwrites.delete(user.id);
    }
    return i.reply({ embeds: [ui.okEmbed(t(sub === 'add' ? 'ticket.added' : 'ticket.removed', { user: `<@${user.id}>` }))], allowedMentions: { parse: [] } });
  }

  if (sub === 'rename') {
    const name = i.options.getString('name', true).toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 90) || 'ticket';
    await i.channel.setName(name);
    return reply(i, ui.okEmbed(t('ticket.renamed', { name })));
  }
}

