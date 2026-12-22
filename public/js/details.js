// Right-hand panel: who the customer is, plus the agent-editable phone and note.
import { api } from './api.js';
import { h, customerName, initials, fullTime, toast } from './dom.js';

export function createDetailsPanel({ onSaved, onClose }) {
  const el = h('aside', { class: 'details', 'aria-label': 'Customer details' });
  // Shown only on smaller screens, where the panel slides over the chat.
  const closeButton = h('button', { class: 'icon-button details-close', 'aria-label': 'Close details', onclick: onClose }, '✕');
  let customerId = null;
  let profile; // static rows, refreshed on every update
  let form; // phone + note, rebuilt only when switching customer so typing is never lost

  function profileRows(conversation) {
    const { customer } = conversation;
    const name = customerName(customer);
    const username = customer.username
      ? h('a', { href: `https://t.me/${customer.username}`, target: '_blank', rel: 'noopener' }, `@${customer.username}`)
      : '—';

    return h(
      'div',
      { class: 'profile' },
      h('div', { class: 'avatar large' }, initials(name)),
      h('h2', {}, name),
      customer.hasBlockedBot ? h('p', { class: 'warning' }, 'This customer has blocked the bot. Replies cannot be delivered.') : null,
      h(
        'dl',
        {},
        h('dt', {}, 'Username'), h('dd', {}, username),
        h('dt', {}, 'Telegram ID'), h('dd', {}, customer.telegramUserId),
        h('dt', {}, 'Language'), h('dd', {}, customer.languageCode ?? '—'),
        h('dt', {}, 'First contact'), h('dd', {}, fullTime(conversation.createdAt))
      )
    );
  }

  function buildForm(customer) {
    const phone = h('input', { id: 'customer-phone', type: 'tel', maxlength: '32', value: customer.phone ?? '' });
    const note = h('textarea', { id: 'customer-note', rows: 6, maxlength: '5000', value: customer.note ?? '' });
    const save = h('button', { type: 'submit' }, 'Save');

    async function onSubmit(event) {
      event.preventDefault();
      save.disabled = true;
      try {
        await api.updateCustomer(customer.id, {
          phone: phone.value.trim() || null,
          note: note.value.trim() || null,
        });
        toast('Customer details saved');
        onSaved?.();
      } catch (err) {
        toast(`Could not save: ${err.message}`, 'error');
      } finally {
        save.disabled = false;
      }
    }

    return h(
      'form',
      { class: 'customer-form', onsubmit: onSubmit },
      h('label', { for: 'customer-phone' }, 'Phone'),
      phone,
      h('label', { for: 'customer-note' }, 'Internal note'),
      note,
      h('p', { class: 'hint' }, 'Only agents see this.'),
      save
    );
  }

  /** Shows a conversation's customer. */
  function show(conversation) {
    const nextProfile = profileRows(conversation);
    if (conversation.customer.id !== customerId) {
      customerId = conversation.customer.id;
      form = buildForm(conversation.customer);
      el.replaceChildren(closeButton, nextProfile, form);
    } else {
      profile.replaceWith(nextProfile);
    }
    profile = nextProfile;
  }

  function clear() {
    customerId = null;
    el.replaceChildren();
  }

  return { el, show, clear };
}
