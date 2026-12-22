import { AttachmentBuilder } from 'discord.js';
import config from '../config.js';
import { store } from './lib/store.js';
import { t } from './lib/i18n.js';
import * as ui from './lib/ui.js';
import * as tk from './lib/tickets.js';
import { buildTranscript } from './lib/transcript.js';
import { handleCommand } from './commands.js';

const deny = (i, key = 'err.noPerm') => i.reply({ embeds: [ui.errEmbed(t(key))], flags: tk.EPH });

export async function onInteraction(i) {
  try {
    if (i.isChatInputCommand()) return await handleCommand(i);

    if (i.isButton() && i.customId.startsWith('rate:')) {
      const [, channelId, stars] = i.customId.split(':');
      return await tk.rateTicket(i, channelId, Number(stars));
    }
    if (!i.inGuild()) return;

    if (i.isStringSelectMenu() && i.customId === 'panel:select') {
      const cat = config.categories.find((c) => c.id === i.values[0]);
      if (!cat) return;
      await i.showModal(ui.newTicketModal(cat));
      i.message.edit(ui.panelMessage({ files: false })).catch(() => {});
      return;
    }

    if (i.isModalSubmit() && i.customId.startsWith('new:')) {
      return await tk.createTicket(i, i.customId.slice(4), i.fields.getTextInputValue('subject').trim(), i.fields.getTextInputValue('description').trim());
    }

    const ticket = store.get(i.channelId);
    if (!ticket || ticket.deleted) return deny(i, 'err.notTicket');
    const support = tk.isSupport(i.member);
    const owner = ticket.userId === i.user.id;

    if (i.isStringSelectMenu() && i.customId === 't:prio') {
      if (!support) return deny(i);
      await i.deferUpdate();
      return await tk.setPriority(i.channel, ticket, i.user, i.values[0]);
    }

    if (i.isButton()) {
      switch (i.customId) {
        case 't:claim':
          if (!support) return deny(i);
          if (ticket.status !== 'open') return deny(i, 'err.closed');
          await i.deferUpdate();
          {
            const res = await tk.toggleClaim(i.channel, ticket, i.user);
            if (res.error) await i.followUp({ embeds: [ui.errEmbed(res.error)], flags: tk.EPH });
          }
          return;

        case 't:close':
          if (!support && !(owner && config.allowUserClose)) return deny(i);
          if (ticket.status !== 'open') return deny(i, 'err.closed');
          return await i.showModal(ui.closeModal());

        case 't:transcript': {
          if (!support && !owner) return deny(i);
          await i.deferReply({ flags: tk.EPH });
          const { buffer } = await buildTranscript(i.channel, ticket);
          return await i.editReply({ files: [new AttachmentBuilder(buffer, { name: `transcript-${String(ticket.number).padStart(4, '0')}.html` })] });
        }

        case 't:reopen':
          if (!support && !owner) return deny(i);
          await i.deferUpdate();
          return await tk.reopenTicket(i.guild, i.channel, ticket, i.user);

        case 't:delete':
          if (!support) return deny(i);
          await i.deferUpdate();
          return await tk.deleteTicket(i.guild, i.channel, ticket, i.user);
      }
    }

    if (i.isModalSubmit() && i.customId === 't:closemodal') {
      if (!support && !(owner && config.allowUserClose)) return deny(i);
      await i.deferReply({ flags: tk.EPH });
      await tk.closeTicket(i.guild, i.channel, ticket, i.user, i.fields.getTextInputValue('reason').trim());
      return await i.editReply({ embeds: [ui.okEmbed('🔒')] });
    }
  } catch (err) {
    console.error('Interaction error:', err);
    const payload = { embeds: [ui.errEmbed(t('err.generic'))], flags: tk.EPH };
    if (i.deferred || i.replied) await i.followUp(payload).catch(() => {});
    else await i.reply(payload).catch(() => {});
  }
}
