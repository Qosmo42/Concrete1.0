import React, { createContext, useContext, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ArrowDownLeft, ArrowLeft, ArrowRightLeft, ArrowUpRight, Banknote, Bell, BriefcaseBusiness, CalendarDays, CarFront, ChevronDown, ChevronRight, CircleHelp, Coffee, CreditCard, Ellipsis, Eye, EyeOff, House, Landmark, List, LockKeyhole, Plus, ReceiptText, Search, Settings, ShoppingBag, ShoppingBasket, SlidersHorizontal, Tag, TrendingUp, Wallet, X, Zap, ChartNoAxesCombined, PiggyBank, HandCoins, Check, Info } from 'lucide-react';
import { dateText, money } from '../shared/money.js';
import { description } from '../shared/ledger.js';

const icons = { home: House, activity: List, accounts: Wallet, insights: ChartNoAxesCombined, wallet: Wallet,
  bank: Landmark, card: CreditCard, savings: PiggyBank, loans: HandCoins, chart: TrendingUp, basket: ShoppingBasket,
  coffee: Coffee, car: CarFront, bag: ShoppingBag, bolt: Zap, briefcase: BriefcaseBusiness, transfer: ArrowRightLeft,
  receipt: ReceiptText, tag: Tag, cash: Banknote, bell: Bell, calendar: CalendarDays, plus: Plus, next: ChevronRight,
  down: ChevronDown, upRight: ArrowUpRight, downLeft: ArrowDownLeft, back: ArrowLeft, eye: Eye, hidden: EyeOff,
  settings: Settings, search: Search, close: X, filters: SlidersHorizontal, more: Ellipsis, lock: LockKeyhole, help: CircleHelp, check: Check, info: Info };

export const Context = createContext(null);
export const useApp = () => useContext(Context);
export function Icon({ name, size = 20, ...props }) {
  const Component = icons[name] || icons.receipt;
  return <Component aria-hidden="true" size={size} strokeWidth={1.7} {...props}/>;
}
export function Amount({ value, signed, className = '', ...props }) {
  const { prefs } = useApp();
  return <span className={'money ' + className} aria-label={prefs.hidden ? 'Amount hidden' : undefined} {...props}>{money(value, { hidden: prefs.hidden, signed })}</span>;
}
export function Link({ to, children, className = '', ...props }) {
  const { go } = useApp();
  return <a href={to} className={className} {...props} onClick={event => {
    if (event.button || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    go(to);
  }}>{children}</a>;
}
export function Button({ children, icon, to, onClick, kind = 'secondary', ...props }) {
  const content = <>{icon && <Icon name={icon} size={18}/>} {children}</>;
  return to ? <Link to={to} className={'button ' + kind} {...props}>{content}</Link> :
    <button type="button" className={'button ' + kind} onClick={onClick} {...props}>{content}</button>;
}
export function Section({ title, link, action = 'View all', children, className = '' }) {
  return <section className={'section ' + className}>
    <div className="section-head"><h2>{title}</h2>{link && <Link to={link} className="text-link">{action}<Icon name="next" size={16}/></Link>}</div>
    {children}
  </section>;
}
export function Pill({ children, type = '' }) {
  return <span className={'pill ' + type}>{children}</span>;
}
export function Empty({ title, detail, to, action, onClick }) {
  return <div className="empty"><Icon name="info" size={22}/><strong>{title}</strong>{detail && <p>{detail}</p>}
    {action && <Button to={to} onClick={onClick}>{action}</Button>}</div>;
}
export function Row({ icon, title, sub, value, signed, positive, to, onClick, status, tail, className = '' }) {
  const content = <>{icon && <span className="row-icon" data-icon={icon}><Icon name={icon} size={19}/></span>}
    <span className="row-copy"><strong>{title}</strong>{sub && <small>{sub}</small>}</span>
    <span className="row-end">{value !== undefined && <Amount value={value} signed={signed} className={positive ? 'positive' : ''}/>}
      {status && <small className={status === 'Overdue' || status === 'Reversed' ? 'danger-text' : 'muted'}>{status}</small>}
      {tail && <small>{tail}</small>}</span>
    {(to || onClick) && <Icon name="next" size={16} className="row-chevron"/>}</>;
  return to ? <Link className={'row ' + className} to={to}>{content}</Link> : onClick
    ? <button className={'row ' + className} onClick={onClick}>{content}</button>
    : <div className={'row ' + className}>{content}</div>;
}
export function EntryRow({ entry, className }) {
  const { state } = useApp();
  const item = description(state, entry);
  return <Row {...item} value={item.amount} signed={item.positive} status={entry.reversed ? 'Reversed' : entry.planned ? 'Planned' : undefined}
    to={'/activity/' + entry.id} className={className}/>;
}
export function EventRow({ event }) {
  const base = event.id.startsWith('bill-') ? 'cards' : event.id.startsWith('loan-') ? 'loans' : 'savings';
  return <Row icon={base === 'cards' ? 'card' : base} title={event.label} sub={event.name + ' · ' + dateText(event.date)}
    value={event.remain} status={event.status === 'Overdue' ? 'Overdue' : undefined}
    to={'/' + base + '/' + event.target + '?event=' + event.id}/>;
}
export function Metrics({ items, className = '' }) {
  return <div className={'metrics ' + className}>{items.map(({ label, value, note, signed }) =>
    <div key={label}><small>{label}</small><Amount value={value} signed={signed}/>{note && <small>{note}</small>}</div>)}</div>;
}
export function Hero({ label, value, note, icon = 'wallet', children }) {
  return <div className="detail-hero"><div className="hero-inner"><span className="metric-icon"><Icon name={icon}/></span>
    <div><span className="metric-label">{label}</span><Amount value={value}/>{note && <small>{note}</small>}</div></div>{children}</div>;
}
export function Segments({ values, value, setValue, label }) {
  return <div className="segments" role="group" aria-label={label}>{values.map(item => {
    const [key, name] = Array.isArray(item) ? item : [item, item];
    return <button key={key} type="button" aria-pressed={value === key} onClick={() => setValue(key)}>{name}</button>;
  })}</div>;
}
export function Dialog({ title, children, close }) {
  const ref = useRef(null);
  useEffect(() => {
    const focus = document.activeElement;
    const dialog = ref.current;
    dialog.showModal();
    return () => { dialog.close(); if (focus?.isConnected) focus.focus(); };
  }, []);
  return createPortal(<dialog ref={ref} onCancel={event => { event.preventDefault(); close(); }} className="dialog">
    <div className="dialog-head"><h2>{title}</h2><button type="button" className="icon-button" aria-label="Close dialog" onClick={close}><Icon name="close"/></button></div>
    {children}
  </dialog>, document.body);
}
export function More({ children }) {
  return <details className="more"><summary className="button secondary"><Icon name="more" size={18}/> More</summary>
    <div className="menu" onClick={e => { if (e.target.closest('a,button')) e.currentTarget.closest('details').open = false; }}>{children}</div></details>;
}

