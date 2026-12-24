import { getPriorityBadgeClass, getStatusBadgeClass } from '../utils/helpers';

export const StatusBadge = ({ status }) => (
  <span
    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${getStatusBadgeClass(
      status
    )}`}
  >
    {status}
  </span>
);

export const PriorityBadge = ({ priority }) => (
  <span
    className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${getPriorityBadgeClass(
      priority
    )}`}
  >
    {priority}
  </span>
);
