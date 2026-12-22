import type { ToastMessage } from '../types';
import { Icon } from './Icon';

export function Toast({ message }: { message: ToastMessage | null }) {
  if (!message) return null;
  return (
    <div class={`toast toast-${message.kind}`} role="status" aria-live="polite">
      <span class="toast-icon" aria-hidden="true">
        <Icon name={message.kind === 'error' ? 'info' : 'check'} size={16} />
      </span>
      <span>{message.text}</span>
    </div>
  );
}
