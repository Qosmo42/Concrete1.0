import { fileURLToPath } from 'node:url';
import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder,
  StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
} from 'discord.js';
import config, { loc } from '../../config.js';
import { t } from './i18n.js';

export const asset = (file) => new AttachmentBuilder(fileURLToPath(new URL(`../../assets/${file}`, import.meta.url)), { name: file });
const LOGO = 'attachment://logo.png';

export const pad = (n) => `#${String(n).padStart(4, '0')}`;

export const PRIORITIES = {
  low: { emoji: '🟢', color: 0x22c55e },
  normal: { emoji: '🔵', color: 0x38bdf8 },
  high: { emoji: '🟠', color: 0xf59e0b },
  urgent: { emoji: '🔴', color: 0xef4444 },
};

export const catOf = (ticket) => config.categories.find((c) => c.id === ticket.category) ?? config.categories[0];

export const okEmbed = (text) => new EmbedBuilder().setColor(config.brand.success).setDescription(`✅  ${text}`);
export const errEmbed = (text) => new EmbedBuilder().setColor(config.brand.danger).setDescription(`⛔  ${text}`);
export const infoEmbed = (text) => new EmbedBuilder().setColor(config.brand.color).setDescription(text);

export const logEmbed = (title, color, fields = []) =>
  new EmbedBuilder().setColor(color).setTitle(title).addFields(fields)
    .setFooter({ text: config.brand.footer }).setTimestamp();

export function panelMessage({ files = true } = {}) {
  const banner = config.brand.banner ?? 'attachment://banner.png';
  const hero = new EmbedBuilder().setColor(config.brand.color).setImage(banner);

  const info = new EmbedBuilder()
    .setColor(config.brand.color)
    .setAuthor({ name: config.brand.name, iconURL: config.brand.thumbnail ?? LOGO })
    .setTitle(t('panel.title'))
    .setDescription(t('panel.desc'))
    .addFields(
      { name: `⚡ ${t('panel.f1')}`, value: t('panel.f1d'), inline: true },
      { name: `🔒 ${t('panel.f2')}`, value: t('panel.f2d'), inline: true },
      { name: `📜 ${t('panel.f3')}`, value: t('panel.f3d'), inline: true },
      {
        name: `${t('panel.categories')}`,
        value: config.categories.map((c) => `${c.emoji} **${loc(c.label)}** — ${loc(c.description)}`).join('\n'),
      },
    )
    .setFooter({ text: config.brand.footer, iconURL: config.brand.thumbnail ?? LOGO });

  const menu = new StringSelectMenuBuilder()
    .setCustomId('panel:select')
    .setPlaceholder(t('panel.placeholder'))
    .addOptions(config.categories.map((c) => ({
      label: loc(c.label).slice(0, 100),
      description: loc(c.description).slice(0, 100),
      value: c.id,
      emoji: c.emoji,
    })));

  const payload = { embeds: [hero, info], components: [new ActionRowBuilder().addComponents(menu)] };
  if (files) payload.files = [asset('banner.png'), asset('logo.png')];
  return payload;
}

export function ticketEmbed(ticket) {
  const cat = catOf(ticket);
  const prio = PRIORITIES[ticket.priority] ?? PRIORITIES.normal;
  const closed = ticket.status === 'closed';
  const status = closed
    ? `🔒 ${t('status.closed')}`
    : ticket.claimedBy ? `🟣 ${t('status.claimed')}` : `🟢 ${t('status.open')}`;

  return new EmbedBuilder()
    .setColor(closed ? config.brand.danger : prio.color)
    .setAuthor({ name: config.brand.name, iconURL: LOGO })
    .setTitle(`${cat.emoji}  ${t('ticket.title', { n: pad(ticket.number) })}  ·  ${loc(cat.label)}`)
    .setDescription(`### ${ticket.subject}\n>>> ${ticket.description}`)
    .setThumbnail(LOGO)
    .addFields(
      { name: t('f.owner'), value: `<@${ticket.userId}>`, inline: true },
      { name: t('f.priority'), value: `${prio.emoji} ${t(`prio.${ticket.priority}`)}`, inline: true },
      { name: t('f.status'), value: status, inline: true },
      { name: t('f.claimed'), value: ticket.claimedBy ? `<@${ticket.claimedBy}>` : `*${t('f.unclaimed')}*`, inline: true },
      { name: t('f.created'), value: `<t:${Math.floor(ticket.createdAt / 1000)}:R>`, inline: true },
      { name: t('f.id'), value: `\`${pad(ticket.number)}\``, inline: true },
    )
    .setFooter({ text: config.brand.footer, iconURL: LOGO });
}

export function ticketComponents(ticket) {
  const transcript = new ButtonBuilder().setCustomId('t:transcript').setLabel(t('btn.transcript')).setEmoji('📜').setStyle(ButtonStyle.Secondary);

  if (ticket.status === 'closed') {
    return [new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('t:reopen').setLabel(t('btn.reopen')).setEmoji('🔓').setStyle(ButtonStyle.Success),
      transcript,
      new ButtonBuilder().setCustomId('t:delete').setLabel(t('btn.delete')).setEmoji('🗑️').setStyle(ButtonStyle.Danger),
    )];
  }

  const claimed = !!ticket.claimedBy;
  const buttons = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('t:claim').setLabel(claimed ? t('btn.unclaim') : t('btn.claim')).setEmoji(claimed ? '↩️' : '🙋').setStyle(claimed ? ButtonStyle.Secondary : ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('t:close').setLabel(t('btn.close')).setEmoji('🔒').setStyle(ButtonStyle.Danger),
    transcript,
  );
  const prio = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder().setCustomId('t:prio').setPlaceholder(t('prio.placeholder')).addOptions(
      Object.entries(PRIORITIES).map(([key, p]) => ({
        label: t(`prio.${key}`), value: key, emoji: p.emoji, default: key === ticket.priority,
      })),
    ),
  );
  return [buttons, prio];
}

export function newTicketModal(cat) {
  return new ModalBuilder().setCustomId(`new:${cat.id}`).setTitle(t('modal.title', { cat: loc(cat.label) }).slice(0, 45)).addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('subject').setLabel(t('modal.subject')).setPlaceholder(t('modal.subject.ph'))
        .setStyle(TextInputStyle.Short).setMinLength(3).setMaxLength(100).setRequired(true),
    ),
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('description').setLabel(t('modal.desc')).setPlaceholder(t('modal.desc.ph'))
        .setStyle(TextInputStyle.Paragraph).setMinLength(10).setMaxLength(1000).setRequired(true),
    ),
  );
}

export function closeModal() {
  return new ModalBuilder().setCustomId('t:closemodal').setTitle(t('modal.close.title')).addComponents(
    new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('reason').setLabel(t('modal.reason'))
        .setStyle(TextInputStyle.Paragraph).setMaxLength(500).setRequired(false),
    ),
  );
}

export const ratingRow = (channelId) => [new ActionRowBuilder().addComponents(
  [1, 2, 3, 4, 5].map((n) => new ButtonBuilder().setCustomId(`rate:${channelId}:${n}`).setLabel(`${n}`).setEmoji('⭐').setStyle(ButtonStyle.Secondary)),
)];
