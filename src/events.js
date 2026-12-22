// In-process event hub: tells open web views that something changed.
// Events carry only ids; the browser refetches what it needs through the API.
//
//   { type: 'message',      conversationId }   a message was added or changed
//   { type: 'conversation', conversationId }   status / assignment / AI / unread / customer changed
//
// In memory, like the webhook queue: one app instance.
import { EventEmitter } from 'node:events';

const hub = new EventEmitter();
hub.setMaxListeners(0); // one listener per open browser tab

export function publish(type, conversationId) {
  hub.emit('event', { type, conversationId });
}

export function subscribe(listener) {
  hub.on('event', listener);
  return () => hub.off('event', listener);
}
