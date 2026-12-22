import { Events, MessageFlags } from 'discord.js';
import { getGuild, removeGuild } from './store.js';
import { buildMessage } from './welcome.js';
import { DEFAULT_TEXT, format } from './i18n.js';
import * as welcomeCmd from './commands/welcome.js';

async function send(guild, channelId, payload) {
  const ch = channelId && (guild.channels.cache.get(channelId) ?? (await guild.channels.fetch(channelId).catch(() => null)));
  if (ch?.isTextBased()) await ch.send(payload);
}

export function register(client) {
  client.once(Events.ClientReady, (c) => {
    console.log(`Unique Welcome online as ${c.user.tag} in ${c.guilds.cache.size} server(s)`);
    c.user.setActivity('new members', { type: 3 });
  });

  client.on(Events.GuildMemberAdd, async (member) => {
    if (member.user.bot) return;
    const cfg = getGuild(member.guild.id);
    if (!cfg.enabled) return;
    try {
      if (cfg.autoRole) await member.roles.add(cfg.autoRole).catch((e) => console.warn('auto-role failed:', e.message));
      await send(member.guild, cfg.welcomeChannel, await buildMessage(member, cfg, 'welcome'));
      if (cfg.dm) {
        const text = format((DEFAULT_TEXT[cfg.language] ?? DEFAULT_TEXT.en).dm, member);
        await member.send(text).catch(() => {});
      }
    } catch (e) {
      console.error('welcome failed:', e);
    }
  });

  client.on(Events.GuildMemberRemove, async (member) => {
    if (member.user.bot) return;
    const cfg = getGuild(member.guild.id);
    if (!cfg.enabled || !cfg.goodbyeChannel) return;
    try {
      await send(member.guild, cfg.goodbyeChannel, await buildMessage(member, cfg, 'goodbye'));
    } catch (e) {
      console.error('goodbye failed:', e);
    }
  });

  client.on(Events.GuildDelete, (g) => removeGuild(g.id));

  client.on(Events.InteractionCreate, async (i) => {
    if (!i.isChatInputCommand() || i.commandName !== 'welcome') return;
    try {
      await welcomeCmd.execute(i);
    } catch (e) {
      console.error(e);
      const msg = { content: 'Something went wrong.', flags: MessageFlags.Ephemeral };
      if (i.deferred || i.replied) await i.editReply(msg).catch(() => {});
      else await i.reply(msg).catch(() => {});
    }
  });
}
