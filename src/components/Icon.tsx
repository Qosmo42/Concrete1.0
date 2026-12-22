import {
  Anchor,
  Building2,
  Calculator,
  CalendarClock,
  ClipboardCheck,
  Compass,
  Droplets,
  Factory,
  FileText,
  GraduationCap,
  Handshake,
  HardHat,
  Layers,
  MapPin,
  MessageSquare,
  PencilRuler,
  Route,
  ShieldCheck,
  Users,
  Waypoints,
  Zap,
  type LucideProps,
} from "lucide-react";

const map = {
  calendar: CalendarClock,
  graduation: GraduationCap,
  layers: Layers,
  map: MapPin,
  hardhat: HardHat,
  shield: ShieldCheck,
  users: Users,
  message: MessageSquare,
  clipboard: ClipboardCheck,
  compass: Compass,
  handshake: Handshake,
  droplets: Droplets,
  calculator: Calculator,
  ruler: PencilRuler,
  road: Route,
  bridge: Waypoints,
  file: FileText,
  building: Building2,
  factory: Factory,
  zap: Zap,
  anchor: Anchor,
} as const;

export function Icon({ name, ...props }: { name: string } & LucideProps) {
  const Cmp = map[name as keyof typeof map] ?? Compass;
  return <Cmp aria-hidden="true" {...props} />;
}
