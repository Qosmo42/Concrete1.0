import { AttachmentBuilder, ChannelType, EmbedBuilder, MessageFlags, PermissionFlagsBits as P, SnowflakeUtil } from 'discord.js';
import config, { loc } from '../../config.js';
import { store } from './store.js';
import { t } from './i18n.js';
import { buildTranscript } from './transcript.js';
import * as ui from './ui.js';

export const EPH = MessageFlags.Ephemeral;
const cooldowns = new Map();

export const isSupport = (member) =>
  !!member && (member.permissions.has(P.Administrator) || config.supportRoleIds.some((id) => member.roles.cache.has(id)));

const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 20) || 'user';
const fileOf = (buffer, ticket) => new AttachmentBuilder(buffer, { name: `transcript-${String(ticket.number).padStart(4, '0')}.html` });

export async function log(guild, embed, files = []) {
  if (!config.logChannelId) return;
  const ch = await guild.channels.fetch(config.logChannelId).catch(() => null);
  if (ch?.isTextBased()) await ch.send({ embeds: [embed], files }).catch(() => {});
}

export async function refreshMessage(channel, ticket) {
  const msg = await channel.messages.fetch(ticket.messageId).catch(() => null);
  if (msg) await msg.edit({ embeds: [ui.ticketEmbed(ticket)], components: ui.ticketComponents(ticket) }).catch(() => {});
}

export async function createTicket(i, catId, subject, description) {
  const cat = config.categories.find((c) => c.id === catId);
  if (!cat) return i.reply({ embeds: [ui.errEmbed(t('err.generic'))], flags: EPH });
  if (store.isBlacklisted(i.user.id)) return i.reply({ embeds: [ui.errEmbed(t('err.blacklisted'))], flags: EPH });

  const wait = (cooldowns.get(i.user.id) ?? 0) - Date.now();
  if (wait > 0) return i.reply({ embeds: [ui.errEmbed(t('err.cooldown', { s: Math.ceil(wait / 1000) }))], flags: EPH });

  const open = store.openByUser(i.guildId, i.user.id).filter((x) => i.guild.channels.cache.has(x.channelId));
  if (open.length >= config.maxOpenPerUser) {
    return i.reply({ embeds: [ui.errEmbed(t('err.limit', { n: open.length, channel: `<#${open[0].channelId}>` }))], flags: EPH });
  }

  await i.deferReply({ flags: EPH });
  cooldowns.set(i.user.id, Date.now() + config.cooldownSeconds * 1000);

  const perms = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];
  const roles = config.supportRoleIds.filter((id) => i.guild.roles.cache.has(id));
  const parent = cat.parentId || config.ticketCategoryId || null;
  const number = store.nextNumber();

  let channel;
  try {
    channel = await i.guild.channels.create({
      name: `${slug(cat.id)}-${String(number).padStart(4, '0')}-${slug(i.user.username)}`,
      type: ChannelType.GuildText,
      parent,
      topic: `${ui.pad(number)} · ${i.user.tag ?? i.user.username} · ${loc(cat.label)}`,
      permissionOverwrites: [
        { id: i.guild.id, deny: [P.ViewChannel] },
        { id: i.user.id, allow: perms },
        ...roles.map((id) => ({ id, allow: [...perms, P.ManageMessages] })),
        { id: i.client.user.id, allow: [...perms, P.ManageChannels, P.ManageMessages] },
      ],
    });
  } catch (e) {
    console.error('Channel create failed:', e);
    return i.editReply({ embeds: [ui.errEmbed(t('err.setup'))] });
  }

  const ticket = {
    number, channelId: channel.id, guildId: i.guildId, userId: i.user.id, category: cat.id,
    subject, description, priority: 'normal', status: 'open', claimedBy: null,
    createdAt: Date.now(), parentId: parent, messageId: null, rating: null,
  };
  const mentions = [`<@${i.user.id}>`, ...roles.map((id) => `<@&${id}>`)].join(' ');
  const msg = await channel.send({
    content: mentions,
    embeds: [ui.ticketEmbed(ticket)],
    components: ui.ticketComponents(ticket),
    files: [ui.asset('logo.png')],
    allowedMentions: { users: [i.user.id], roles },
  });
  ticket.messageId = msg.id;
  store.set(ticket);
  await channel.send({ embeds: [ui.infoEmbed(loc(cat.welcome) || t('ticket.welcome'))] });

  await log(i.guild, ui.logEmbed(`🎫 ${t('log.opened')} ${ui.pad(number)}`, config.brand.success, [
    { name: t('log.user'), value: `<@${i.user.id}>`, inline: true },
    { name: t('log.category'), value: `${cat.emoji} ${loc(cat.label)}`, inline: true },
    { name: t('log.channel'), value: `<#${channel.id}>`, inline: true },
    { name: t('modal.subject'), value: subject.slice(0, 1000) },
  ]));
  return i.editReply({ embeds: [ui.okEmbed(t('ticket.created', { channel: `<#${channel.id}>` }))] });
}

export async function toggleClaim(channel, ticket, user) {
  if (ticket.claimedBy && ticket.claimedBy !== user.id) return { error: t('err.claimedOther', { user: `<@${ticket.claimedBy}>` }) };
  const releasing = ticket.claimedBy === user.id;
  ticket.claimedBy = releasing ? null : user.id;
  store.set(ticket);
  await refreshMessage(channel, ticket);
  await channel.send({ embeds: [ui.infoEmbed(t(releasing ? 'ticket.unclaimed' : 'ticket.claimed', { user: `<@${user.id}>` }))], allowedMentions: { parse: [] } });
  return {};
}

export async function setPriority(channel, ticket, user, priority) {
  if (!ui.PRIORITIES[priority]) return;
  ticket.priority = priority;
  store.set(ticket);
  await refreshMessage(channel, ticket);
  await channel.send({
    embeds: [ui.infoEmbed(t('ticket.prio', { emoji: ui.PRIORITIES[priority].emoji, prio: t(`prio.${priority}`), user: `<@${user.id}>` }))],
    allowedMentions: { parse: [] },
  });
}

export async function closeTicket(guild, channel, ticket, closer, reason) {
  if (ticket.status !== 'open') return false;
  ticket.status = 'closed';
  ticket.closedAt = Date.now();
  ticket.closedBy = closer?.id ?? null;
  ticket.closeReason = reason || null;
  store.set(ticket);

  await channel.permissionOverwrites.edit(ticket.userId, { SendMessages: false }).catch(() => {});
  await refreshMessage(channel, ticket);

  const closedEmbed = new EmbedBuilder().setColor(config.brand.danger)
    .setDescription(t('ticket.closing', { user: closer ? `<@${closer.id}>` : `**${t('auto')}**` }))
    .setFooter({ text: config.brand.footer });
  if (reason) closedEmbed.addFields({ name: t('ticket.reason'), value: reason.slice(0, 1000) });
  await channel.send({ embeds: [closedEmbed], allowedMentions: { parse: [] } }).catch(() => {});

  const { buffer, count } = await buildTranscript(channel, ticket);
  const mins = Math.max(1, Math.round((ticket.closedAt - ticket.createdAt) / 60000));
  const cat = ui.catOf(ticket);

  await log(guild, ui.logEmbed(`🔒 ${t('log.closed')} ${ui.pad(ticket.number)}`, config.brand.danger, [
    { name: t('log.user'), value: `<@${ticket.userId}>`, inline: true },
    { name: t('log.by'), value: closer ? `<@${closer.id}>` : t('auto'), inline: true },
    { name: t('log.category'), value: `${cat.emoji} ${loc(cat.label)}`, inline: true },
    { name: t('log.duration'), value: mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`, inline: true },
    { name: t('log.messages'), value: String(count), inline: true },
    { name: t('log.reason'), value: reason?.slice(0, 1000) || '—', inline: true },
  ]), [fileOf(buffer, ticket)]);

  if (config.dmTranscript || config.ratingEnabled) {
    const user = await guild.client.users.fetch(ticket.userId).catch(() => null);
    if (user) {
      const dm = new EmbedBuilder().setColor(config.brand.color).setTitle(`🎫 ${t('dm.closed.title')}`)
        .setDescription(`${t('dm.closed.desc', { n: ui.pad(ticket.number), guild: guild.name })}${config.ratingEnabled ? `\n\n${t('rate.prompt')}` : ''}`)
        .setFooter({ text: config.brand.footer });
      await user.send({
        embeds: [dm],
        files: config.dmTranscript ? [fileOf(buffer, ticket)] : [],
        components: config.ratingEnabled ? ui.ratingRow(channel.id) : [],
      }).catch(() => {});
    }
  }
  if (config.closedCategoryId) await channel.setParent(config.closedCategoryId, { lockPermissions: false }).catch(() => {});
  return true;
}

export async function reopenTicket(guild, channel, ticket, user) {
  if (ticket.status !== 'closed') return false;
  ticket.status = 'open';
  ticket.closedAt = null;
  ticket.closeReason = null;
  store.set(ticket);
  await channel.permissionOverwrites.edit(ticket.userId, { SendMessages: true }).catch(() => {});
  if (config.closedCategoryId) await channel.setParent(ticket.parentId ?? null, { lockPermissions: false }).catch(() => {});
  await refreshMessage(channel, ticket);
  await channel.send({ embeds: [ui.infoEmbed(t('ticket.reopened', { user: `<@${user.id}>` }))], allowedMentions: { parse: [] } });
  await log(guild, ui.logEmbed(`🔓 ${t('log.reopened')} ${ui.pad(ticket.number)}`, config.brand.info, [
    { name: t('log.by'), value: `<@${user.id}>`, inline: true },
  ]));
  return true;
}

export async function deleteTicket(guild, channel, ticket, user) {
  ticket.deleted = true;
  store.set(ticket);
  await channel.send({ embeds: [ui.infoEmbed(t('ticket.deleting', { s: config.deleteDelaySeconds }))] }).catch(() => {});
  await log(guild, ui.logEmbed(`🗑️ ${t('log.deleted')} ${ui.pad(ticket.number)}`, config.brand.danger, [
    { name: t('log.by'), value: `<@${user.id}>`, inline: true },
  ]));
  setTimeout(() => channel.delete().catch(() => {}), config.deleteDelaySeconds * 1000);
}

export async function rateTicket(i, channelId, stars) {
  const ticket = store.get(channelId);
  if (!ticket || ticket.userId !== i.user.id) return i.reply({ embeds: [ui.errEmbed(t('err.generic'))], flags: EPH });
  if (ticket.rating) return i.reply({ embeds: [ui.errEmbed(t('rate.already'))], flags: EPH });

  ticket.rating = stars;
  store.set(ticket);
  await i.update({ embeds: [ui.okEmbed(t('rate.thanks', { stars: '⭐'.repeat(stars) }))], components: [] });
  const guild = await i.client.guilds.fetch(ticket.guildId).catch(() => null);
  if (guild) {
    await log(guild, ui.logEmbed(`⭐ ${t('log.rated')} ${ui.pad(ticket.number)}`, 0xfacc15, [
      { name: t('log.user'), value: `<@${ticket.userId}>`, inline: true },
      { name: t('stats.rating'), value: `${'⭐'.repeat(stars)} (${stars}/5)`, inline: true },
    ]));
  }
}

export function statsEmbed(guildId) {
  const all = store.all().filter((x) => x.guildId === guildId);
  const rated = all.filter((x) => x.rating);
  const avg = rated.length ? (rated.reduce((s, x) => s + x.rating, 0) / rated.length).toFixed(2) : '—';
  const counts = {};
  for (const x of all) counts[x.category] = (counts[x.category] ?? 0) + 1;
  const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, n]) => {
    const c = config.categories.find((k) => k.id === id);
    return `${c?.emoji ?? '•'} ${c ? loc(c.label) : id} — **${n}**`;
  }).join('\n') || t('stats.none');

  return new EmbedBuilder().setColor(config.brand.color).setTitle(`📊 ${t('stats.title')}`)
    .addFields(
      { name: t('stats.total'), value: `**${all.length}**`, inline: true },
      { name: t('stats.open'), value: `**${all.filter((x) => x.status === 'open').length}**`, inline: true },
      { name: t('stats.closed'), value: `**${all.filter((x) => x.status === 'closed').length}**`, inline: true },
      { name: t('stats.rating'), value: `⭐ **${avg}** (${rated.length})`, inline: true },
      { name: t('stats.top'), value: top },
    ).setFooter({ text: config.brand.footer }).setTimestamp();
}

export function startAutoClose(client) {
  if (!config.autoCloseHours) return;
  setInterval(async () => {
    for (const ticket of store.all().filter((x) => x.status === 'open')) {
      const guild = client.guilds.cache.get(ticket.guildId);
      if (!guild) continue;
      const channel = guild.channels.cache.get(ticket.channelId);
      if (!channel) { ticket.status = 'closed'; ticket.deleted = true; store.set(ticket); continue; }
      const last = channel.lastMessageId ? Number(SnowflakeUtil.timestampFrom(channel.lastMessageId)) : ticket.createdAt;
      if (Date.now() - last > config.autoCloseHours * 3600e3) {
        await closeTicket(guild, channel, ticket, null, t('autoclose', { h: config.autoCloseHours })).catch(console.error);
      }
    }
  }, 10 * 60 * 1000);
}
