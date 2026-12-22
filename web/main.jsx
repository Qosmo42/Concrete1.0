import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { demo, groupOf } from '../shared/demo.js';
import { byId } from '../shared/ledger.js';
import { dateText } from '../shared/money.js';
import { AccountRow, Activity, ActivityRecord, Accounts, Home, Loans, Upcoming } from './screens.jsx';
import { AccountDetail } from './accounts.jsx';
import { Categories, Insights, Settings } from './insights.jsx';
import { Editor } from './editors.jsx';
import { Button, Context, Dialog, Empty, EntryRow, Icon, Link, Section } from './ui.jsx';
import '@fontsource-variable/inter';
import '@fontsource-variable/noto-sans-bengali';
import './styles.css';
import './editor.css';

const tabs = [['home', 'Home'], ['activity', 'Activity'], ['accounts', 'Accounts'], ['insights', 'Insights']];
const titleCase = { home: 'Home', activity: 'Activity', accounts: 'Accounts', insights: 'Insights', upcoming: 'Upcoming', loans: 'Loans', settings: 'Settings' };
const prefKey = 'mm-preferences';
const initial = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(prefKey) || '{}');
    return { theme: ['light', 'dark'].includes(saved.theme) ? saved.theme : 'system', hidden: saved.hidden === true };
  } catch { return { theme: 'system', hidden: false }; }
};

function Nav({ section, disabled, canAdd }) {
  if (disabled) return null;
  return <aside className="sidebar">
    <Link to="/home" className="brand"><span className="brand-mark"><Icon name="wallet" size={20}/></span><span>Money Manager</span></Link>
    {canAdd && <Link to="/add" className="button primary side-add" aria-label="Add transaction"><Icon name="plus" size={21}/> <span>Add</span></Link>}
    <nav className={'navigation' + (canAdd ? '' : ' no-add')} aria-label="Main navigation">
      {tabs.map(([key, label], index) => <React.Fragment key={key}>
        {canAdd && index === 2 && <Link to="/add" className="mobile-add" aria-label="Add transaction"><span><Icon name="plus" size={25}/></span></Link>}
        <Link to={'/' + key} className="nav-link" aria-current={section === key ? 'page' : undefined}>
          <Icon name={key} size={21}/><span>{label}</span>
        </Link>
      </React.Fragment>)}
    </nav>
  </aside>;
}

function App() {
  const rootPath = location.pathname === '/' ? '/home' : location.pathname + location.search;
  const [route, setRoute] = useState(rootPath);
  const [state, setState] = useState(demo);
  const [prefs, setPrefs] = useState(initial);
  const [activity, setActivity] = useState({ search: '', period: demo.today.slice(0, 7), filter: { from: '', to: '', account: '', type: '', category: '' } });
  const [intent, setIntent] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [toast, setToast] = useState('');
  const dirty = useRef(false), routeRef = useRef(rootPath), index = useRef(0);
  const locations = useRef(new Map());
  const focus = useRef(null);
  const popReset = useRef(false);
  const toastTimer = useRef(null);
  const setDirty = useCallback(value => { dirty.current = value; }, []);
  const notify = value => { clearTimeout(toastTimer.current); setToast(value); toastTimer.current = setTimeout(() => setToast(''), 3600); };

  const change = useCallback((next, nextIndex, restore = false) => {
    locations.current.set(index.current, { scroll: window.scrollY, element: document.activeElement?.getAttribute('href') });
    index.current = nextIndex;
    routeRef.current = next;
    focus.current = restore ? locations.current.get(nextIndex) || {} : null;
    setRoute(next);
  }, []);

  const go = useCallback((next, options = {}) => {
    if (next === routeRef.current && !options.intent) return;
    if (dirty.current && !options.force) { setConfirm(() => () => go(next, { ...options, force: true })); return; }
    setDirty(false);
    if (options.intent || next.split('?')[0] !== routeRef.current.split('?')[0]) setIntent(options.intent || null);
    const nextIndex = index.current + (options.replace ? 0 : 1);
    history[options.replace ? 'replaceState' : 'pushState']({ index: nextIndex }, '', next);
    change(next, nextIndex, false);
  }, [change, setDirty]);

  const back = useCallback(() => {
    const action = () => { setDirty(false); if (index.current > 0) history.back(); else go('/home', { replace: true, force: true }); };
    if (dirty.current) setConfirm(() => action);
    else action();
  }, [go, setDirty]);

  useEffect(() => {
    history.replaceState({ index: 0 }, '', routeRef.current);
    const onPop = event => {
      if (popReset.current) { popReset.current = false; return; }
      const target = location.pathname + location.search;
      const targetIndex = event.state?.index ?? 0;
      if (dirty.current && event.state) {
        popReset.current = true;
        history.go(index.current - targetIndex);
        setConfirm(() => () => { setDirty(false); history.go(targetIndex - index.current); });
      } else {
        setDirty(false);
        setIntent(null);
        change(target, targetIndex, true);
      }
    };
    const unload = event => { if (dirty.current) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('popstate', onPop);
    window.addEventListener('beforeunload', unload);
    return () => { window.removeEventListener('popstate', onPop); window.removeEventListener('beforeunload', unload); };
  }, [change, setDirty]);

  useLayoutEffect(() => {
    document.documentElement.dataset.theme = prefs.theme;
    try { localStorage.setItem(prefKey, JSON.stringify(prefs)); } catch {}
  }, [prefs]);

  useLayoutEffect(() => {
    window.scrollTo(0, focus.current?.scroll ?? 0);
    const previous = focus.current?.element;
    const element = previous ? [...document.querySelectorAll('a[href]')].find(a => a.getAttribute('href') === previous) : null;
    (element || document.querySelector('h1'))?.focus({ preventScroll: true });
  }, [route]);

  const draftGo = (next, patch, extra = {}) => go(next, { intent: { patch, ...extra } });
  const [pathname, search] = route.split('?');
  const query = new URLSearchParams(search);
  const [page, key, action] = pathname.split('/').filter(Boolean);
  const account = byId(state.accounts, key);
  const isInstrument = ['accounts', 'cards', 'savings', 'loans', 'investments'].includes(page);
  const mode = page === 'add' || page === 'activity' && action === 'edit' ? 'transaction' :
    page === 'activity' && action === 'emi' ? 'emi' :
    isInstrument && (key === 'new' || action === 'edit') ? 'instrument' :
    isInstrument && action === 'price' ? 'price' : isInstrument && action === 'adjust' ? 'adjustment' : null;
  const root = tabs.some(([name]) => name === page) && !key && !mode && !(page === 'accounts' && query.has('group'));
  const section = ['accounts', 'cards', 'savings', 'loans', 'investments'].includes(page) ? 'accounts' : page === 'upcoming' ? 'home' : page;
  const selectedAccountTitle = query.get('group') && ({ cash: 'Cash & banks', cards: 'Cards', savings: 'Savings', investments: 'Investments' })[query.get('group')];
  let title = root ? titleCase[page] : titleCase[page] || 'Money Manager';
  let body;
  const splitActivity = !mode && page === 'activity' && !!key && !!byId(state.entries, key);
  const splitAccount = !mode && isInstrument && !!account;
  if (mode) {
    title = ({ transaction: key ? 'Edit entry' : intent?.target ? 'Record activity' : 'Add transaction', instrument: key === 'new' ? 'Add account' : 'Edit account',
      adjustment: 'Adjust balance', price: 'Update price', emi: 'Convert to EMI' })[mode];
    body = <Editor key={pathname + (intent ? '-context' : '')} mode={mode} keyId={key === 'new' ? undefined : key}/>;
  } else if (page === 'home') body = <Home/>;
  else if (page === 'upcoming') body = <Upcoming/>;
  else if (page === 'activity' && key) { title = 'Transaction details'; body = <ActivityRecord key={key} id={key}/>; }
  else if (page === 'activity') body = <Activity/>;
  else if (isInstrument && key) { title = account?.name || 'Account details'; body = <AccountDetail key={key} id={key}/>; }
  else if (page === 'accounts') { title = selectedAccountTitle || title; body = <Accounts/>; }
  else if (page === 'loans') body = <Loans/>;
  else if (page === 'insights') body = <Insights/>;
  else if (page === 'settings' && key === 'categories') { title = 'Manage categories'; body = <Categories/>; }
  else if (page === 'settings') body = <Settings/>;
  else { title = 'Page unavailable'; body = <Empty title="Page unavailable" to="/home" action="Go to Home"/>; }

  return <Context.Provider value={{ state, setState, prefs, setPrefs, go, back, query, activity, setActivity, intent, draftGo, setDirty, notify }}>
    <a className="skip" href="#content">Skip to content</a>
    <div className={'app-shell ' + (mode ? 'editing' : '')}>
      <Nav section={section} disabled={!!mode} canAdd={root}/>
      <div className="main-shell">
        <header className="topbar"><div className="topbar-inner">
          {root ? <div className="mobile-brand"><span className="brand-mark"><Icon name="wallet" size={18}/></span><span>Money Manager</span></div> :
            <Button icon="back" onClick={back} kind="quiet">{mode ? 'Cancel' : 'Back'}</Button>}
          {root && <div className="top-actions">
            <button type="button" className="icon-button privacy" onClick={() => setPrefs(p => ({ ...p, hidden: !p.hidden }))}
              aria-label={prefs.hidden ? 'Reveal amounts' : 'Hide amounts'}><Icon name={prefs.hidden ? 'hidden' : 'eye'}/><span>{prefs.hidden ? 'Reveal amounts' : 'Hide amounts'}</span></button>
            <Link to="/settings" className="icon-button" aria-label="Settings"><Icon name="settings"/></Link>
          </div>}
        </div></header>
        <main id="content" className={'content ' + (mode || key && page !== 'settings' ? 'focused' : '') + (splitActivity || splitAccount ? ' split-content' : '')}>
          <div className={'page-heading' + (mode ? ' editor-heading' : '')}>
            {mode && <span className="editor-emblem"><Icon name={{ transaction:'receipt', instrument:'wallet', adjustment:'transfer', price:'chart', emi:'card' }[mode]} size={25}/></span>}
            <h1 tabIndex={-1}>{title}</h1>
            {page === 'home' && <span className="demo-meta"><i/>Demo data <span className="meta-divider"/> {dateText(state.today)}</span>}</div>
          {query.has('entry') && <div className="entry-notice"><Icon name="check" size={18}/> Entry recorded <Link className="text-link" to={'/activity/' + query.get('entry')}>View entry</Link></div>}
          {splitActivity || splitAccount ? <div className="detail-split">
            <div className="related-pane">
              {splitActivity ? <Section title="Activity" link="/activity"><div className="panel">
                {[...state.entries].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8)
                  .map(item => <EntryRow key={item.id} entry={item} className={item.id === key ? 'selected-record' : ''}/>)}
              </div></Section> : <Section title={groupOf(account)} link="/accounts"><div className="panel">
                {state.accounts.filter(item => groupOf(item) === groupOf(account) && !item.archived)
                  .map(item => <AccountRow key={item.id} account={item} selected={item.id === key}/>)}
              </div></Section>}
            </div><div className="selected-detail">{body}</div>
          </div> : body}
        </main>
      </div>
    </div>
    <div className={'toast ' + (toast ? 'visible' : '')} role="status">{toast && <><Icon name="check" size={18}/>{toast}</>}</div>
    {confirm && <Dialog title="Discard changes?" close={() => setConfirm(null)}><p>Your draft has unsaved changes.</p>
      <div className="actions"><Button onClick={() => setConfirm(null)} autoFocus>Keep editing</Button>
        <Button kind="danger" onClick={() => { setConfirm(null); confirm(); }}>Discard changes</Button></div></Dialog>}
  </Context.Provider>;
}

createRoot(document.getElementById('root')).render(<App/>);

