
import {
  Clock,
  CheckCircle,
  PackageCheck,
  XCircle,
} from "lucide-react";

type OrderStatus =
  | "RESERVED"
  | "CONFIRMED"
  | "COMPLETED"
  | "CANCELLED";

type Props = {
  status: OrderStatus;
};

const statusConfig = {
  RESERVED: {
    label: "Reserved",
    icon: Clock,
    className:
      "border-blue-200 bg-blue-50 text-blue-700",
  },

  CONFIRMED: {
    label: "Confirmed",
    icon: CheckCircle,
    className:
      "border-amber-200 bg-amber-50 text-amber-700",
  },

  COMPLETED: {
    label: "Completed",
    icon: PackageCheck,
    className:
      "border-green-200 bg-green-50 text-green-700",
  },

  CANCELLED: {
    label: "Cancelled",
    icon: XCircle,
    className:
      "border-red-200 bg-red-50 text-red-700",
  },
};

export default function OrderStatusBadge({
  status,
}: Props) {
  const config = statusConfig[status];
  const Icon = config.icon;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${config.className}`}
    >
      <Icon size={14} />
      {config.label}
    </span>
  );
}
