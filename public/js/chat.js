// Middle pane: one conversation's header controls, messages and reply box.
import { api } from './api.js';
import {
  h, compact, customerName, clockTime, fullTime, dayLabel, formatBytes, compareIds, debounce, toast,
} from './dom.js';
import { createDetailsPanel } from './details.js';

const PAGE_SIZE = 50;
const STATUS_LABELS = { OPEN: 'Open', PENDING: 'Pending', RESOLVED: 'Resolved' };
const SENDER_LABELS = { BOT: 'AI bot', SYSTEM: 'System' };
const NEAR_BOTTOM_PX = 80;

export function createChatView({ onBack, onConversationChanged }) {
  // ── State ──
  let conversation = null;
  let messages = new Map(); // id -> message
  let hasOlder = false;
  let replyTo = null;
  let agents = null;
  let openToken = 0; // ignores answers for a conversation that is no longer open
  let sending = false;
  const rendered = new Map(); // id -> { key, node }: unchanged messages keep their element

  // ── Elements ──
  const header = h('header', { class: 'chat-header' });
  const scroller = h('div', { class: 'messages', role: 'log', 'aria-live': 'polite' });
  const olderButton = h('button', { class: 'link-button load-older', onclick: loadOlder }, 'Load older messages');
  const replyBar = h('div', { class: 'reply-bar', hidden: true });
  const input = h('textarea', {
    rows: 1,
    maxlength: '4096',
    placeholder: 'Write a reply…',
    'aria-label': 'Reply',
    onkeydown: onComposerKey,
    oninput: autoGrow,
  });
  const sendButton = h('button', { class: 'primary', onclick: send }, 'Send');
  const composer = h(
    'footer',
    { class: 'composer' },
    replyBar,
    h('div', { class: 'composer-row' }, input, sendButton),
    h('p', { class: 'hint' }, 'Enter to send · Shift+Enter for a new line')
  );
  const details = createDetailsPanel({
    onSaved: refreshConversation,
    onClose: () => el.classList.remove('with-details'),
  });
  const main = h('section', { class: 'chat-main' }, header, scroller, composer);
  const placeholder = h(
    'div',
    { class: 'chat-empty' },
    h('p', {}, 'Select a conversation to start replying.')
  );
  const el = h('section', { class: 'chat' }, placeholder);
  if (window.innerWidth >= 1200) el.classList.add('with-details');

  // ── Opening a conversation ──

  async function open(id) {
    const token = ++openToken;
    conversation = null;
    messages = new Map();
    rendered.clear();
    setReplyTo(null);
    el.replaceChildren(main, details.el);
    header.replaceChildren();
    details.clear();
    scroller.replaceChildren(h('p', { class: 'muted center' }, 'Loading…'));

    try {
      const [{ conversation: loaded }, page] = await Promise.all([
        api.getConversation(id),
        api.listMessages(id, { limit: PAGE_SIZE }),
        agents ? null : loadAgents(),
      ]);
      if (token !== openToken) return;

      conversation = loaded;
      hasOlder = page.hasMore;
      merge(page.items);
      renderHeader();
      details.show(conversation);
      renderMessages('bottom');
      input.focus();
      markReadSoon();
    } catch (err) {
      if (token !== openToken) return;
      scroller.replaceChildren(h('p', { class: 'muted center' }, `Could not load this conversation: ${err.message}`));
    }
  }

  function close() {
    openToken++;
    conversation = null;
    el.replaceChildren(placeholder);
  }

  async function loadAgents() {
    agents = (await api.listAgents()).items;
  }

  // ── Header: status, assignee, AI toggle ──

  function renderHeader() {
    const c = conversation;
    const { customer } = c;

    const status = h(
      'select',
      { 'aria-label': 'Status', onchange: (e) => update({ status: e.target.value }) },
      Object.entries(STATUS_LABELS).map(([value, label]) => h('option', { value }, label))
    );
    status.value = c.status;

    const assignee = h(
      'select',
      { 'aria-label': 'Assigned agent', onchange: (e) => update({ assignedToId: e.target.value || null }) },
      h('option', { value: '' }, 'Unassigned'),
      (agents ?? []).map((agent) => h('option', { value: agent.id }, agent.name))
    );
    assignee.value = c.assignedTo?.id ?? '';

    const aiToggle = h(
      'label',
      { class: 'toggle', title: 'When on, the AI answers this customer automatically' },
      h('input', { type: 'checkbox', checked: c.botEnabled, onchange: (e) => update({ botEnabled: e.target.checked }) }),
      ' AI auto-reply'
    );

    header.replaceChildren(
      h('button', { class: 'icon-button back', 'aria-label': 'Back to inbox', onclick: onBack }, '←'),
      h(
        'div',
        { class: 'chat-title' },
        h('h2', {}, customerName(customer)),
        h(
          'p',
          { class: 'muted' },
          customer.username ? `@${customer.username}` : `ID ${customer.telegramUserId}`,
          customer.hasBlockedBot ? h('span', { class: 'tag danger' }, 'Blocked the bot') : null
        )
      ),
      h('div', { class: 'chat-controls' }, status, assignee, aiToggle),
      h('button', {
        class: 'icon-button',
        'aria-label': 'Customer details',
        title: 'Customer details',
        onclick: () => el.classList.toggle('with-details'),
      }, 'ⓘ')
    );
  }

  async function update(changes) {
    try {
      const { conversation: updated } = await api.updateConversation(conversation.id, changes);
      setConversation(updated);
    } catch (err) {
      toast(`Could not update: ${err.message}`, 'error');
      renderHeader(); // put the controls back to the saved values
    }
  }

  function setConversation(updated) {
    if (updated.id !== conversation?.id) return;
    conversation = updated;
    renderHeader();
    details.show(updated);
    onConversationChanged(updated);
  }

  async function refreshConversation() {
    if (!conversation) return;
    const token = openToken;
    const { conversation: updated } = await api.getConversation(conversation.id);
    if (token === openToken) setConversation(updated);
  }

  // ── Messages ──

  function merge(items) {
    for (const message of items) messages.set(message.id, message);
  }

  const sortedMessages = () => [...messages.values()].sort((a, b) => compareIds(a.id, b.id));

  /** scroll: 'bottom' | 'auto' (stick to bottom if already there) | 'keep' | 'older' */
  function renderMessages(scroll) {
    const nearBottom = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < NEAR_BOTTOM_PX;
    const previousHeight = scroller.scrollHeight;
    const previousTop = scroller.scrollTop;

    const nodes = [];
    let lastDay = null;
    for (const message of sortedMessages()) {
      const day = new Date(message.sentAt).toDateString();
      if (day !== lastDay) {
        nodes.push(h('div', { class: 'day-divider' }, h('span', {}, dayLabel(message.sentAt))));
        lastDay = day;
      }
      nodes.push(messageNode(message));
    }
    scroller.replaceChildren(...compact([hasOlder ? olderButton : null, nodes]));
    if (!messages.size) scroller.append(h('p', { class: 'muted center' }, 'No messages yet.'));

    if (scroll === 'bottom' || (scroll === 'auto' && nearBottom)) {
      scroller.scrollTop = scroller.scrollHeight;
    } else if (scroll === 'older') {
      scroller.scrollTop = scroller.scrollHeight - previousHeight + previousTop;
    } else {
      scroller.scrollTop = previousTop;
    }
  }

  async function loadOlder() {
    const oldest = sortedMessages()[0];
    if (!oldest) return;
    olderButton.disabled = true;
    const token = openToken;
    try {
      const page = await api.listMessages(conversation.id, { before: oldest.id, limit: PAGE_SIZE });
      if (token !== openToken) return;
      hasOlder = page.hasMore;
      merge(page.items);
      renderMessages('older');
    } catch (err) {
      toast(`Could not load older messages: ${err.message}`, 'error');
    } finally {
      olderButton.disabled = false;
    }
  }

  /** Reloads the newest page: picks up new messages, edits and delivery status changes. */
  async function refreshMessages() {
    if (!conversation) return;
    const token = openToken;
    const newestKnown = sortedMessages().at(-1);
    const page = await api.listMessages(conversation.id, { limit: PAGE_SIZE });
    if (token !== openToken) return;

    // More than a page arrived since our newest message: start over from the newest page.
    if (page.hasMore && newestKnown && compareIds(page.items[0].id, newestKnown.id) > 0) {
      messages = new Map();
      rendered.clear();
      hasOlder = true;
    }
    const hasNewInbound = page.items.some(
      (m) => m.direction === 'INBOUND' && (!newestKnown || compareIds(m.id, newestKnown.id) > 0)
    );
    merge(page.items);
    renderMessages('auto');
    if (hasNewInbound) markReadSoon();
  }

  function messageNode(message) {
    const quoted = message.replyToMessageId ? messages.get(message.replyToMessageId) : null;
    const key = [message.status, message.text, message.editedAt, message.errorMessage, quoted?.id].join('|');
    const cached = rendered.get(message.id);
    if (cached?.key === key) return cached.node;

    const node = buildMessage(message, quoted);
    rendered.set(message.id, { key, node });
    return node;
  }

  function buildMessage(message, quoted) {
    const outbound = message.direction === 'OUTBOUND';
    const kind = !outbound ? 'in' : message.senderType === 'AGENT' ? 'out agent' : 'out bot';

    return h(
      'article',
      { class: `msg ${kind}${message.status === 'FAILED' ? ' failed' : ''}` },
      h(
        'div',
        { class: 'bubble' },
        outbound ? h('div', { class: 'sender' }, senderLabel(message)) : null,
        quoted ? h('div', { class: 'quote' }, snippet(quoted)) : null,
        message.attachments.map((attachment) => attachmentNode(message, attachment)),
        contentNode(message),
        h(
          'div',
          { class: 'meta' },
          message.editedAt ? 'edited · ' : null,
          h('time', { datetime: message.sentAt, title: fullTime(message.sentAt) }, clockTime(message.sentAt)),
          statusNode(message)
        )
      ),
      h('button', {
        class: 'icon-button msg-reply',
        'aria-label': 'Reply to this message',
        title: 'Reply',
        onclick: () => setReplyTo(message),
      }, '↩')
    );
  }

  function senderLabel(message) {
    if (message.senderType === 'AGENT') return message.senderUser?.name ?? 'Agent';
    return SENDER_LABELS[message.senderType] ?? message.senderType;
  }

  // New replies are stored only after Telegram accepts them (always SENT).
  // QUEUED / FAILED appear only on replies stored by the earlier save-then-send flow.
  function statusNode(message) {
    if (message.status === 'QUEUED') return h('span', { class: 'status' }, ' · sending…');
    if (message.status === 'FAILED') {
      return h('span', { class: 'status error', title: message.errorMessage ?? '' }, ' · not delivered');
    }
    return null;
  }

  function contentNode(message) {
    const { type, text, metadata } = message;
    if (type === 'LOCATION' && metadata?.location) {
      const { latitude, longitude } = metadata.location;
      return h('a', {
        class: 'text',
        href: `https://www.google.com/maps?q=${latitude},${longitude}`,
        target: '_blank',
        rel: 'noopener',
      }, '📍 Shared a location');
    }
    if (type === 'CONTACT' && metadata?.contact) {
      const { first_name: first, last_name: last, phone_number: phone } = metadata.contact;
      return h('div', { class: 'text' }, `👤 ${[first, last].filter(Boolean).join(' ')} · ${phone}`);
    }
    if (text) return h('div', { class: 'text' }, text);
    if (type === 'OTHER') return h('div', { class: 'text muted' }, 'Unsupported message type');
    return null;
  }

  function attachmentNode(message, attachment) {
    const src = `/api/attachments/${attachment.id}`;
    const size = { width: attachment.width ?? undefined, height: attachment.height ?? undefined };

    switch (message.type) {
      case 'PHOTO':
      case 'STICKER':
        return h(
          'a',
          { class: 'media', href: src, target: '_blank', rel: 'noopener' },
          h('img', {
            src,
            loading: 'lazy',
            alt: message.type === 'STICKER' ? (message.metadata?.emoji ?? 'Sticker') : 'Photo',
            ...size,
          })
        );
      case 'VOICE':
      case 'AUDIO':
        return h('audio', { src, controls: true, preload: 'none' });
      case 'VIDEO':
      case 'VIDEO_NOTE':
      case 'ANIMATION':
        return h('video', { class: 'media', src, controls: true, preload: 'metadata', ...size });
      default:
        return h(
          'a',
          { class: 'file', href: src, download: attachment.fileName ?? '' },
          `📄 ${attachment.fileName ?? 'File'}`,
          attachment.fileSize ? ` · ${formatBytes(attachment.fileSize)}` : null
        );
    }
  }

  function snippet(message) {
    const text = message.text ?? `[${message.type.toLowerCase()}]`;
    return text.length > 120 ? `${text.slice(0, 120)}…` : text;
  }

  // ── Read state ──

  const markReadSoon = debounce(async () => {
    if (!conversation || document.visibilityState !== 'visible' || !conversation.unreadCount) return;
    try {
      const { conversation: updated } = await api.markRead(conversation.id);
      setConversation(updated);
    } catch {
      // Not important enough to bother the agent; it is retried on the next message.
    }
  }, 400);

  document.addEventListener('visibilitychange', markReadSoon);

  // ── Composer ──

  function setReplyTo(message) {
    replyTo = message;
    replyBar.hidden = !message;
    if (!message) return replyBar.replaceChildren();
    replyBar.replaceChildren(
      h('span', {}, 'Replying to: ', h('em', {}, snippet(message))),
      h('button', { class: 'icon-button', 'aria-label': 'Cancel reply', onclick: () => setReplyTo(null) }, '✕')
    );
    input.focus();
  }

  function onComposerKey(event) {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      send();
    }
  }

  function autoGrow() {
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 200)}px`;
  }

  async function send() {
    const text = input.value.trim();
    if (!text || sending || !conversation) return;

    sending = true;
    sendButton.disabled = true;
    try {
      const { message } = await api.sendMessage(conversation.id, { text, replyToMessageId: replyTo?.id });
      merge([message]);
      input.value = '';
      autoGrow();
      setReplyTo(null);
      renderMessages('bottom');
      refreshConversation(); // replying turns AI off and assigns the chat
    } catch (err) {
      // Nothing was sent or stored; the text stays in the box so the agent can retry.
      toast(`Not sent: ${err.message}`, 'error');
    } finally {
      sending = false;
      sendButton.disabled = false;
      input.focus();
    }
  }

  // ── Live updates ──

  /** Called by the inbox for every server event about the open conversation. */
  function handleEvent(event) {
    const work = event.type === 'message' ? Promise.all([refreshMessages(), refreshConversation()]) : refreshConversation();
    work.catch(() => {}); // a missed refresh is caught up on the next event
  }

  function destroy() {
    openToken++;
    document.removeEventListener('visibilitychange', markReadSoon);
  }

  return { el, open, close, handleEvent, destroy };
}
