import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { renderCard, renderAnimatedCard, fetchAvatar, THEMES, DEFAULT_THEME } from './card.js';
import { DEFAULT_TEXT, format } from './i18n.js';

let queue = Promise.resolve();
const enqueue = (fn) => (queue = queue.then(fn, fn));

function dateLabel() {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date()).toUpperCase();
}

export async function buildMessage(member, cfg, kind = 'welcome') {
  const lang = DEFAULT_TEXT[cfg.language] ?? DEFAULT_TEXT.en;
  const theme = THEMES[cfg.theme] ?? THEMES[DEFAULT_THEME];
  const raw = kind === 'welcome' ? cfg.message ?? lang.welcome : cfg.goodbyeMessage ?? lang.goodbye;
  const name = member.displayName ?? member.user.username;

  const opts = {
    kind,
    title: kind === 'welcome' ? cfg.title : undefined,
    username: name,
    avatar: await fetchAvatar(member.user),
    guildName: member.guild.name,
    memberCount: member.guild.memberCount,
    theme: cfg.theme,
    dateLabel: dateLabel(),
  };

  const animated = cfg.animated !== false;
  const buf = await enqueue(() => (animated ? renderAnimatedCard(opts) : renderCard(opts)));
  const fileName = `${kind}.${animated ? 'gif' : 'png'}`;

  const embed = new EmbedBuilder()
    .setColor(theme.accent)
    .setAuthor({
      name: `${name} ${kind === 'welcome' ? lang.joined : lang.left}`,
      iconURL: member.user.displayAvatarURL({ size: 64 }),
    })
    .setDescription(format(raw, member))
    .setImage(`attachment://${fileName}`)
    .setFooter({ text: lang.footer, iconURL: member.guild.iconURL({ size: 64 }) ?? undefined })
    .setTimestamp();

  if (kind === 'welcome') {
    const created = Math.floor(member.user.createdTimestamp / 1000);
    embed.addFields(
      { name: lang.fMember, value: `\`#${member.guild.memberCount}\``, inline: true },
      { name: lang.fCreated, value: `<t:${created}:R>`, inline: true },
      { name: lang.fJoined, value: '<t:' + Math.floor(Date.now() / 1000) + ':R>', inline: true },
    );
  }

  const components = [];
  if (kind === 'welcome' && (cfg.rulesChannel || cfg.rolesChannel)) {
    const row = new ActionRowBuilder();
    const link = (label, ch) =>
      new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(`https://discord.com/channels/${member.guild.id}/${ch}`);
    if (cfg.rulesChannel) row.addComponents(link(lang.rules, cfg.rulesChannel));
    if (cfg.rolesChannel) row.addComponents(link(lang.roles, cfg.rolesChannel));
    components.push(row);
  }

  return {
    content: kind === 'welcome' ? `<@${member.id}>` : undefined,
    embeds: [embed],
    files: [new AttachmentBuilder(buf, { name: fileName })],
    components,
    allowedMentions: { users: [member.id] },
  };
}
