const base = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true } as const;
export const CartIcon = (p: { size?: number }) => (
  <svg {...base} width={p.size ?? 18} height={p.size ?? 18}><path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2" /><circle cx="9.5" cy="20" r="1.2" /><circle cx="17" cy="20" r="1.2" /></svg>
);
export const SearchIcon = () => (<svg {...base} width={14} height={14}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4-4" /></svg>);
export const ChevronDown = () => (<svg {...base} width={12} height={12}><path d="m6 9 6 6 6-6" /></svg>);
export const ArrowUp = () => (<svg {...base} width={18} height={18}><path d="m6 14 6-6 6 6" /></svg>);
export const ArrowUpRight = () => (<svg {...base} width={14} height={14}><path d="M7 17 17 7M8 7h9v9" /></svg>);
export const MenuIcon = () => (<svg {...base} width={22} height={22}><path d="M4 7h16M4 12h16M4 17h16" /></svg>);
export const CloseIcon = () => (<svg {...base} width={22} height={22}><path d="m6 6 12 12M18 6 6 18" /></svg>);
export const TruckIcon = () => (<svg {...base} width={30} height={30}><path d="M2 6h11v10H2zM13 9h4l3 3v4h-7" /><circle cx="6.5" cy="17.5" r="1.7" /><circle cx="16.5" cy="17.5" r="1.7" /></svg>);
export const MedalIcon = () => (<svg {...base} width={30} height={30}><circle cx="12" cy="9" r="5" /><path d="m9 13-2 8 5-3 5 3-2-8" /></svg>);
export const CashIcon = () => (<svg {...base} width={30} height={30}><rect x="3" y="6" width="18" height="12" rx="2" /><circle cx="12" cy="12" r="2.6" /><path d="M6 9v.01M18 15v.01" /></svg>);
export const HeadsetIcon = () => (<svg {...base} width={30} height={30}><path d="M4 14v-2a8 8 0 0 1 16 0v2" /><rect x="3" y="14" width="4" height="6" rx="1.5" /><rect x="17" y="14" width="4" height="6" rx="1.5" /></svg>);
export const GlobeIcon = () => (<svg {...base} width={20} height={20}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18" /></svg>);
export const BagIcon = () => (<svg {...base} width={20} height={20}><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 10V7a3 3 0 0 1 6 0v3" /></svg>);
export const ArrowLeft = () => (<svg {...base} width={18} height={18}><path d="M19 12H5M11 6l-6 6 6 6" /></svg>);
export const ArrowRight = () => (<svg {...base} width={18} height={18}><path d="M5 12h14M13 6l6 6-6 6" /></svg>);
