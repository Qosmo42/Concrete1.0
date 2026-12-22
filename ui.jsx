import { Fragment } from 'react';
import { ROLES } from './data.js';

/* Icons: 24px stroke icons drawn with one path each */
const P = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  users: 'M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M22 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8',
  user: 'M20 21v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  book: 'M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5zM4 21.5A2.5 2.5 0 0 1 6.5 19H20v3H6.5',
  clip: 'M9 3h6v3H9zM7 5H5v16h14V5h-2M8 11h8M8 15h5',
  check: 'M20 6 9 17l-5-5',
  checkbox: 'M4 4h16v16H4zM8 12l3 3 5-6',
  x: 'M18 6 6 18M6 6l12 12',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  bell: 'M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0',
  flag: 'M4 22V4m0 0h13l-2 4 2 4H4',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',
  upload: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',
  msg: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6',
  left: 'M19 12H5M12 19l-7-7 7-7',
  right: 'M5 12h14M12 5l7 7-7 7',
  chev: 'M9 18l6-6-6-6',
  chevDown: 'M6 9l6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  trash: 'M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6',
  spark: 'M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  cal: 'M3 5h18v16H3zM16 3v4M8 3v4M3 10h18',
  alert: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 8v4M12 16h.01',
  sliders: 'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',
  map: 'M9 18l-6 3V6l6-3 6 3 6-3v15l-6 3-6-3zM9 3v15M15 6v15',
  reset: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5',
  inbox: 'M22 12h-6l-2 3h-4l-2-3H2M5.5 5h13L22 12v7H2v-7z',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  bold: 'M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z',
  download: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',
};
export const I = ({ n, s = 18, c = 'currentColor', w = 1.8 }) => (
  <svg width={s} height={s} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d={P[n]} /></svg>
);
// Termly mark, exported from Figma (Logo/Mark component): a T whose stem bends into a tick, with a marigold dot
export const Logo = ({ s = 28 }) => (
  <svg width={s} height={s} viewBox="0 0 256 256" fill="none" aria-hidden="true" style={{ flex: 'none' }}>
    <path d="M188 0H68C30.4446 0 0 30.4446 0 68V188C0 225.555 30.4446 256 68 256H188C225.555 256 256 225.555 256 188V68C256 30.4446 225.555 0 188 0Z" fill="#0E6B50" /><path d="M105 96C105 87.7157 111.716 81 120 81C128.284 81 135 87.7157 135 96V142.852L167.281 119.794C174.022 114.979 183.391 116.54 188.206 123.281C193.021 130.022 191.46 139.391 184.719 144.206L128.719 184.206C124.147 187.472 118.133 187.909 113.137 185.338C108.141 182.767 105 177.619 105 172V96Z" fill="#FFFFFF" /><path d="M178 81C186.284 81 193 87.7157 193 96C193 104.284 186.284 111 178 111H70C61.7157 111 55 104.284 55 96C55 87.7157 61.7157 81 70 81H178Z" fill="#FFFFFF" /><path d="M194 85C202.284 85 209 78.2843 209 70C209 61.7157 202.284 55 194 55C185.716 55 179 61.7157 179 70C179 78.2843 185.716 85 194 85Z" fill="#F5B83D" />
  </svg>
);
export const LogoLight = ({ s = 28 }) => (
  <svg width={s} height={s} viewBox="0 0 256 256" fill="none" aria-hidden="true" style={{ flex: 'none' }}>
    <path d="M188 0H68C30.4446 0 0 30.4446 0 68V188C0 225.555 30.4446 256 68 256H188C225.555 256 256 225.555 256 188V68C256 30.4446 225.555 0 188 0Z" fill="#FFFFFF" /><path d="M105 96C105 87.7157 111.716 81 120 81C128.284 81 135 87.7157 135 96V142.852L167.281 119.794C174.022 114.979 183.391 116.54 188.206 123.281C193.021 130.022 191.46 139.391 184.719 144.206L128.719 184.206C124.147 187.472 118.133 187.909 113.137 185.338C108.141 182.767 105 177.619 105 172V96Z" fill="#0E6B50" /><path d="M178 81C186.284 81 193 87.7157 193 96C193 104.284 186.284 111 178 111H70C61.7157 111 55 104.284 55 96C55 87.7157 61.7157 81 70 81H178Z" fill="#0E6B50" /><path d="M194 85C202.284 85 209 78.2843 209 70C209 61.7157 202.284 55 194 55C185.716 55 179 61.7157 179 70C179 78.2843 185.716 85 194 85Z" fill="#F5B83D" />
  </svg>
);

export const Av = ({ who, s = 32, ini, color }) => {
  const r = ROLES[who];
  return <span className="av" style={{ width: s, height: s, background: color || (r ? r.color : '#14936A'), fontSize: s < 28 ? 10 : 12 }}>{ini || (r && r.ini)}</span>;
};
export const initials = (n) => n.split(' ').map((x) => x[0]).join('').slice(0, 2);

export const B = ({ k = 'n', children, dot = true }) => <span className={'badge b-' + k}>{dot && <i />}{children}</span>;
export const Btn = ({ k = 'sec', s, icon, children, className = '', ...p }) => (
  <button className={`btn ${k}${s ? ' s' : ''} ${className}`} {...p}>{icon && <I n={icon} s={s ? 15 : 17} />}{children}</button>
);
export const IconBtn = ({ icon, label, dot, ...p }) => (
  <button className="iconbtn" aria-label={label} {...p}><I n={icon} />{dot && <span className="ibdot" />}</button>
);
export const Chip = ({ on, children, onClick, check = true }) => (
  <button className={'chip' + (on ? ' on' : '')} aria-pressed={!!on} onClick={onClick}>{on && check && <I n="check" s={14} w={2.4} />}{children}</button>
);
export const CB = ({ on, onClick, label }) => (
  <button className={'cb' + (on ? ' on' : '')} role="checkbox" aria-checked={!!on} aria-label={label || 'Select'} onClick={onClick}>{on && <I n="check" s={13} c="#fff" w={2.8} />}</button>
);
export const SW = ({ on, onClick, label }) => <button className={'sw' + (on ? ' on' : '')} role="switch" aria-checked={!!on} aria-label={label} onClick={onClick} />;
export const Bar = ({ p, c, mark }) => (
  <div className="bar"><i style={{ width: Math.max(0, Math.min(100, p)) + '%', background: c || 'var(--g)' }} />{mark != null && <b style={{ left: mark + '%' }} />}</div>
);

export const Stat = ({ label, icon, value, badge, k }) => (
  <div className="card stat">
    <div className="stat-top"><span>{label}</span>{icon && <I n={icon} s={16} c="var(--i4)" />}</div>
    <div className="v">{value}</div>
    {badge && <B k={k || 'n'}>{badge}</B>}
  </div>
);

export const Card = ({ title, link, onLink, count, countK = 'warn', right, flush, className = '', children, style }) => (
  <section className={'card' + (flush ? ' flush' : '') + ' ' + className} style={style}>
    {title && (
      <div className={flush ? 'hd' : 'hd-in'}>
        <h3>{title}</h3>
        <div className="sp" />
        {count != null && <B k={countK} dot={false}>{count}</B>}
        {right}
        {link && <button className="link" onClick={onLink}>{link}<I n="chev" s={14} /></button>}
      </div>
    )}
    {children}
  </section>
);

export const PageHead = ({ crumb, title, badge, sub, children }) => (
  <div className="phead">
    <div className="ph-l">
      {crumb && (
        <div className="crumb">{crumb.map((c, i) => <Fragment key={i}>{i > 0 && <I n="chev" s={13} />}<span className={i === crumb.length - 1 ? 'cur' : ''}>{c}</span></Fragment>)}</div>
      )}
      <div className="ph-t"><h1>{title}</h1>{badge}</div>
      {sub && <div className="ph-sub">{sub}</div>}
    </div>
    {children && <div className="ph-r">{children}</div>}
  </div>
);

export const Tabs = ({ items, value, onChange }) => (
  <div className="tabs" role="tablist">{items.map(([k, l]) => <button key={k} role="tab" aria-selected={value === k} className={'tab' + (value === k ? ' on' : '')} onClick={() => onChange(k)}>{l}</button>)}</div>
);

export const Drawer = ({ title, sub, onClose, children, foot, av, width }) => (
  <div>
    <div className="back" onClick={onClose} />
    <aside className="drawer" role="dialog" aria-label={title} style={width ? { width: `min(${width}px,100vw)` } : null}>
      <div className="dhead">{av}<div style={{ flex: 1 }}><h2>{title}</h2>{sub && <div className="muted small" style={{ marginTop: 4 }}>{sub}</div>}</div><button className="iconbtn" aria-label="Close" onClick={onClose}><I n="x" /></button></div>
      <div className="dbody">{children}</div>
      {foot && <div className="dfoot">{foot}</div>}
    </aside>
  </div>
);
export const Modal = ({ onClose, children }) => (<div><div className="back" onClick={onClose} /><div className="modal" role="dialog">{children}</div></div>);
export const Empty = ({ icon = 'inbox', title, children }) => (
  <div className="card empty"><div className="empty-ic"><I n={icon} s={26} c="var(--i4)" /></div><h3>{title}</h3><div>{children}</div></div>
);
export const Note = ({ k = 'g', icon = 'alert', children, action }) => (
  <div className={'note n-' + k}><I n={icon} s={17} /><div style={{ flex: 1 }}>{children}</div>{action}</div>
);
export const Row = ({ children, style, onClick, className = '' }) => <div className={'lrow ' + className} style={style} onClick={onClick}>{children}</div>;
export const Spread = ({ avg }) => {
  if (!avg) return <span className="muted">—</span>;
  const base = [0.18, 0.3, 0.27, 0.15, 0.1].map((x, i) => x + ((avg - 66) / 100) * (i < 2 ? 1 : -0.6));
  const cols = ['#1F8A4C', '#1F8A4C', '#2B5FD9', '#B7791F', '#B83A2E'];
  return <span className="spread" aria-label="Grade spread">{base.map((h, i) => <i key={i} style={{ height: Math.max(3, h * 40) + 'px', background: cols[i] }} />)}</span>;
};
