import React, {useEffect, useMemo, useState} from 'react';
import {createRoot} from 'react-dom/client';
import {
  Activity, Bell, Bot, CheckCircle2, ChevronRight, CircleDot, Clock,
  Inbox as InboxIcon, LayoutDashboard, Mail, Moon, PlusCircle, Search, Send,
  Sparkles, Sun, User, Users, X
} from 'lucide-react';
import './styles.css';

const API_BASE = import.meta.env.VITE_API_URL || (import.meta.env.VITE_API_BASE_URL ? `${import.meta.env.VITE_API_BASE_URL}/api` : 'http://127.0.0.1:8000/api');
const API = API_BASE.endsWith('/api') ? API_BASE : `${API_BASE}/api`;

type StatusHistoryItem = {
  status: string;
  changedAt: string;
  note?: string;
  changedBy?: string;
};

type Account = {
  id: string;
  name: string;
  tier: string;
  health: string;
  revenue: number;
  industry: string;
  open_feedback_count?: number;
  active_tasks_count?: number;
  meeting_notes_count?: number;
};

type Feedback = {
  id: string;
  account_id?: string;
  account_name?: string;
  customer_name?: string;
  customer_email?: string;
  source?: string;
  title: string;
  description?: string;
  type: string;
  category?: string;
  product_area: string;
  severity?: string;
  urgency?: string;
  sentiment?: string;
  priority: string;
  status: string;
  assigned_team: string;
  summary?: string;
  statusHistory?: StatusHistoryItem[];
  created_at?: string;
  updated_at?: string;
};

const Pill = ({children, kind=''}: {children: React.ReactNode, kind?: string}) => (
  <span className={`pill ${kind}`}>{children}</span>
);

function formatDateTime(isoStr?: string): string {
  if (!isoStr) return 'Just now';
  try {
    const d = new Date(isoStr);
    return isNaN(d.getTime()) ? isoStr : d.toLocaleString(undefined, {
      month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  } catch {
    return isoStr;
  }
}

function App() {
  const [page, setPage] = useState<'dashboard' | 'inbox' | 'customer'>('dashboard');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [dash, setDash] = useState<any>();
  const [items, setItems] = useState<Feedback[]>([]);
  const [query, setQuery] = useState('');
  const [filterType, setFilterType] = useState<string>('All');
  const [selected, setSelected] = useState<Feedback | null>(null);
  
  // Submit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    account_id: '',
    customer_name: 'Alex Rivera',
    customer_email: 'alex.rivera@example.com',
    title: 'Camera feed drops intermittently during high winds',
    description: 'The dock unit camera disconnects during gusts exceeding 25 knots and prevents remote verification.',
    note: "Customer reports this is impacting daily security perimeter patrols."
  });
  const [submitting, setSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Theme state (Dark / Light)
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('relayiq_theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('relayiq_theme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(prev => (prev === 'dark' ? 'light' : 'dark'));
  };

  // AI Portfolio Copilot State
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [copilotMessages, setCopilotMessages] = useState<Array<{role: 'user' | 'ai', content: string, sources?: any[], timestamp: string}>>([
    {
      role: 'ai',
      content: "👋 Hello! I am your **RelayIQ Portfolio Copilot**. I have indexed all **51 Accounts**, **276 Meeting Notes**, **961 Support Tickets**, and **473 Solution Engineering Tasks** in a vector store. \n\nAsk me anything about renewal risks, customer health, camera disconnects, or churn analysis!",
      timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})
    }
  ]);
  const [copilotInput, setCopilotInput] = useState('');
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [ragStatus, setRagStatus] = useState<any>(null);

  const fetchRagStatus = async () => {
    try {
      const r = await fetch(`${API}/rag/status`);
      const d = await r.json();
      setRagStatus(d);
    } catch {}
  };

  const sendCopilotMessage = async (text: string) => {
    if (!text.trim() || copilotLoading) return;
    const userMsg = {
      role: 'user' as const,
      content: text.trim(),
      timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})
    };
    setCopilotMessages(prev => [...prev, userMsg]);
    setCopilotInput('');
    setCopilotLoading(true);

    try {
      const r = await fetch(`${API}/chat`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({ message: text.trim() })
      });
      const data = await r.json();
      setCopilotMessages(prev => [...prev, {
        role: 'ai',
        content: data.answer || "No response received.",
        sources: data.sources || [],
        timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})
      }]);
    } catch (e) {
      setCopilotMessages(prev => [...prev, {
        role: 'ai',
        content: "⚠️ Failed to connect to RAG endpoint. Ensure your backend is running.",
        timestamp: new Date().toLocaleTimeString([], {hour: '2-digit', minute: '2-digit'})
      }]);
    } finally {
      setCopilotLoading(false);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 5000);
  };

  const load = async () => {
    try {
      const [a, d, f] = await Promise.all([
        fetch(`${API}/accounts`).then(r => r.json()),
        fetch(`${API}/dashboard`).then(r => r.json()),
        fetch(`${API}/feedback`).then(r => r.json())
      ]);
      setAccounts(Array.isArray(a) ? a : []);
      setDash(d);
      const loadedItems = Array.isArray(f) ? f : [];
      setItems(loadedItems);
      if (loadedItems.length && !selected) {
        setSelected(loadedItems[0]);
      }
    } catch (e) {
      console.error("Error loading data:", e);
    }
  };

  useEffect(() => { load(); }, []);

  const handleCreateFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    setSubmitting(true);
    try {
      const r = await fetch(`${API}/feedback`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify(form)
      });
      const data = await r.json();
      setModalOpen(false);
      await load();
      setSelected(data);
      setPage('inbox');
      showToast(`Feedback ${data.id} created! Confirmation email dispatched to ${form.customer_email || 'customer'}.`);
    } catch (e) {
      alert("Failed to submit feedback. Check API connection.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusUpdate = async (newStatus: string, noteText: string) => {
    if (!selected?.id) return;
    try {
      const r = await fetch(`${API}/feedback/${selected.id}/status`, {
        method: 'POST',
        headers: {'content-type': 'application/json'},
        body: JSON.stringify({
          status: newStatus,
          note: noteText,
          changed_by: 'Product Team'
        })
      });
      const updated = await r.json();
      setSelected(updated);
      await load();
      showToast(`Status moved to "${newStatus}". Email notification sent to ${updated.customer_email || 'customer'}.`);
    } catch (e) {
      alert("Failed to update status. Please try again.");
    }
  };

  const filtered = useMemo(() => {
    return items.filter(x => {
      const matchesQuery = !query || JSON.stringify(x).toLowerCase().includes(query.toLowerCase());
      const matchesType = filterType === 'All' || x.type === filterType || x.priority === filterType || x.status === filterType;
      return matchesQuery && matchesType;
    });
  }, [items, query, filterType]);

  const stage = ['Submitted', 'Triaged', 'Product Review', 'Development', 'QA', 'Released', 'Customer Notified', 'Closed'];

  return (
    <div className='app'>
      <aside>
        <div className='brand'>
          <div className='mark'><Activity size={18}/></div>
          <span>Relay<span>IQ</span></span>
        </div>
        <div className='tag'>FEEDBACK OPS</div>
        {[
          ['dashboard', LayoutDashboard, 'Overview'],
          ['inbox', InboxIcon, 'Feedback inbox'],
          ['customer', Users, 'Customer 360']
        ].map(([id, I, label]: any) => (
          <button key={id} className={page === id ? 'nav active' : 'nav'} onClick={() => setPage(id)}>
            <I size={18}/>{label}
          </button>
        ))}
        <div className='rail-bottom'>
          <button className='theme-toggle-btn' onClick={toggleTheme}>
            <span>{theme === 'dark' ? '🌙 Dark Mode' : '☀️ Light Mode'}</span>
            {theme === 'dark' ? <Moon size={14}/> : <Sun size={14}/>}
          </button>
          <div className='help'>
            <Bot size={16}/>
            <span>AI is fact-aware<br/><small>Recommendations & timeline synced</small></span>
          </div>
          <div className='user'>AT <span>Demo workspace</span></div>
        </div>
      </aside>

      <main>
        <header>
          <div>
            <div className='eyebrow'>PRODUCT FEEDBACK LIFECYCLE</div>
            <h1>{page === 'dashboard' ? 'Command center' : page === 'inbox' ? 'Feedback inbox' : 'Customer 360'}</h1>
          </div>
          <div className='top-actions'>
            <button className='btn-theme-top' title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`} onClick={toggleTheme}>
              {theme === 'dark' ? <Sun size={16}/> : <Moon size={16}/>}
            </button>
            <button className='sync' onClick={async () => {
              try {
                const r = await fetch(`${API}/dataset/reload`, {method: 'POST'});
                const d = await r.json();
                await load();
                showToast(`Dataset Synchronized (${d.counts?.issues || 961} issues across ${d.counts?.accounts || 51} accounts)`);
              } catch (e) {
                alert("Sync failed: Check backend connection.");
              }
            }}>↻ Sync dataset</button>
            <div className='global-search'>
              <Search size={16}/>
              <input
                placeholder='Search ticket, account, or email...'
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
            </div>
            <button className='primary' onClick={() => setModalOpen(true)}>
              <PlusCircle size={16}/> New Feedback
            </button>
          </div>
        </header>

        {toastMessage && (
          <div className='toast-bar'>
            <span><b>✓ Notification:</b> {toastMessage}</span>
            <X size={14} style={{cursor: 'pointer'}} onClick={() => setToastMessage(null)}/>
          </div>
        )}

        {page === 'dashboard' && (
          <Dashboard
            dash={dash}
            stage={stage}
            onInbox={() => setPage('inbox')}
            onOpenModal={() => setModalOpen(true)}
          />
        )}
        {page === 'inbox' && (
          <Inbox
            items={filtered}
            query={query}
            setQuery={setQuery}
            filterType={filterType}
            setFilterType={setFilterType}
            selected={selected}
            onSelect={setSelected}
            onStatusUpdate={handleStatusUpdate}
          />
        )}
        {page === 'customer' && <Customer accounts={accounts} items={items} onSelectFeedback={(f: any) => { setSelected(f); setPage('inbox'); }}/>}

        {/* New Feedback Submission Modal with Email & Customer Name */}
        {modalOpen && (
          <div className='modal-backdrop' onClick={() => setModalOpen(false)}>
            <div className='modal' onClick={e => e.stopPropagation()}>
              <div className='modal-head'>
                <h2>Submit Customer Feedback</h2>
                <button className='modal-close' onClick={() => setModalOpen(false)}><X size={18}/></button>
              </div>
              <form onSubmit={handleCreateFeedback}>
                <div className='modal-body'>
                  <div className='form-row'>
                    <div className='form-group'>
                      <label>Customer Name</label>
                      <input
                        className='form-input'
                        required
                        value={form.customer_name}
                        onChange={e => setForm({...form, customer_name: e.target.value})}
                        placeholder='e.g. Alex Rivera'
                      />
                    </div>
                    <div className='form-group'>
                      <label>Customer Email (for automated updates)</label>
                      <input
                        type='email'
                        className='form-input'
                        required
                        value={form.customer_email}
                        onChange={e => setForm({...form, customer_email: e.target.value})}
                        placeholder='alex@enterprise.com'
                      />
                    </div>
                  </div>

                  <div className='form-group'>
                    <label>Associated Account</label>
                    <select
                      className='form-select'
                      value={form.account_id}
                      onChange={e => setForm({...form, account_id: e.target.value})}
                    >
                      <option value=''>-- Select Customer Account --</option>
                      {accounts.map(a => (
                        <option key={a.id} value={a.id}>{a.name} ({a.tier} &bull; ${a.revenue?.toLocaleString()} ARR)</option>
                      ))}
                    </select>
                  </div>

                  <div className='form-group'>
                    <label>Feedback Title</label>
                    <input
                      className='form-input'
                      required
                      value={form.title}
                      onChange={e => setForm({...form, title: e.target.value})}
                      placeholder='Summary of the bug or feature request'
                    />
                  </div>

                  <div className='form-group'>
                    <label>Detailed Description</label>
                    <textarea
                      className='form-textarea'
                      required
                      value={form.description}
                      onChange={e => setForm({...form, description: e.target.value})}
                      placeholder='Provide operational details, symptoms, or user impact...'
                    />
                  </div>

                  <div className='form-group'>
                    <label>Initial Note for Customer (Optional)</label>
                    <input
                      className='form-input'
                      value={form.note}
                      onChange={e => setForm({...form, note: e.target.value})}
                      placeholder='e.g. Received via customer security escalation call'
                    />
                  </div>

                  <button type='submit' className='btn-submit' disabled={submitting}>
                    {submitting ? 'Submitting & Triaging…' : 'Submit Feedback & Notify Customer'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Floating AI Portfolio Copilot Button */}
        <button className='copilot-trigger' onClick={() => { setCopilotOpen(true); fetchRagStatus(); }}>
          <Sparkles size={16} className='sparkle-icon'/>
          <span>AI Portfolio Copilot</span>
          <span className='copilot-status-dot'/>
        </button>

        {/* AI Portfolio Copilot Slide-Out Drawer */}
        {copilotOpen && (
          <div className='copilot-backdrop' onClick={() => setCopilotOpen(false)}>
            <div className='copilot-drawer' onClick={e => e.stopPropagation()}>
              <div className='copilot-header'>
                <h3>
                  <Sparkles size={16} style={{color: '#64d898'}}/>
                  <span>RelayIQ</span> Portfolio Copilot
                </h3>
                <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
                  <span className='copilot-badge'>
                    {ragStatus?.total_chunks ? `${ragStatus.total_chunks} Chunks Indexed` : 'RAG Vector Store Active'}
                  </span>
                  <button className='modal-close' onClick={() => setCopilotOpen(false)}><X size={18}/></button>
                </div>
              </div>

              <div className='copilot-body'>
                {copilotMessages.length <= 1 && (
                  <div className='copilot-suggestions'>
                    <span className='copilot-suggestions-title'>💡 Suggested Portfolio Queries</span>
                    <button className='copilot-chip' onClick={() => sendCopilotMessage("What are the top 3 open risks for Meridian AgriTech?")}>
                      🌾 Top 3 risks for Meridian AgriTech ($75k ARR)
                    </button>
                    <button className='copilot-chip' onClick={() => sendCopilotMessage("What is our total at-risk ARR across the portfolio?")}>
                      📊 What is our total at-risk ARR forecast?
                    </button>
                    <button className='copilot-chip' onClick={() => sendCopilotMessage("Which accounts have camera disconnect issues?")}>
                      📹 Which accounts have camera disconnect issues?
                    </button>
                    <button className='copilot-chip' onClick={() => sendCopilotMessage("Why did Northfall Security churn and is it winnable?")}>
                      🔄 Churn & winback analysis for Northfall Security
                    </button>
                  </div>
                )}

                {copilotMessages.map((msg, i) => (
                  <div key={i} className={`chat-msg ${msg.role}`}>
                    <div style={{fontSize: 10, opacity: 0.6, marginBottom: 2, fontFamily: 'monospace'}}>
                      {msg.role === 'user' ? 'You' : 'RelayIQ RAG Agent'} &bull; {msg.timestamp}
                    </div>
                    <div dangerouslySetInnerHTML={{__html: msg.content.replace(/### (.*)/g, '<h3 style="margin:6px 0;font-size:13px;color:#11221c;">$1</h3>').replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>').replace(/\n\* /g, '<br/>&bull; ').replace(/\n\n/g, '<br/><br/>')}}/>
                    {msg.sources && msg.sources.length > 0 && (
                      <div className='chat-sources'>
                        <span style={{fontSize: 9, color: '#788b83', width: '100%', fontFamily: 'monospace'}}>GROUNDED SOURCES:</span>
                        {msg.sources.slice(0, 4).map((s: any, idx: number) => (
                          <span key={idx} className='source-pill' title={s.title}>
                            [{s.id}] {s.account}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {copilotLoading && (
                  <div className='chat-msg ai' style={{display: 'flex', gap: 6, alignItems: 'center'}}>
                    <Sparkles size={14} style={{color: '#177d52', animation: 'spin 2s linear infinite'}}/>
                    <span>Searching 51 accounts, 961 issues, and meeting transcripts…</span>
                  </div>
                )}
              </div>

              <div className='copilot-footer'>
                <input
                  className='copilot-input'
                  placeholder='Ask anything across accounts, tickets, or meetings...'
                  value={copilotInput}
                  onChange={e => setCopilotInput(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') sendCopilotMessage(copilotInput); }}
                  disabled={copilotLoading}
                />
                <button
                  className='copilot-send-btn'
                  onClick={() => sendCopilotMessage(copilotInput)}
                  disabled={copilotLoading || !copilotInput.trim()}
                >
                  <Send size={15}/>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

function Dashboard({dash, stage, onInbox, onOpenModal}: any) {
  const cards = dash?.cards || {};
  return (
    <>
      <section className='hero'>
        <div>
          <Pill kind='green'>LIVE DATASET MODE</Pill>
          <h2>From feedback to closure —<br/>without the follow-up.</h2>
          <p>Customer signals receive instant AI triage, transparent ARR priority scoring, and a visible status timeline back to the customer.</p>
          <div style={{display: 'flex', gap: 10, alignItems: 'center'}}>
            <button className='text-btn' onClick={onInbox}>Open feedback inbox <ChevronRight size={16}/></button>
            <span style={{color: '#658d7c'}}>|</span>
            <button className='text-btn' onClick={onOpenModal}>+ Submit test ticket</button>
          </div>
        </div>
        <div className='flow'>
          {stage.map((x: string, i: number) => (
            <div key={x} className='flow-step'>
              <span className={i < 4 ? 'done' : ''}>{i < 4 ? <CheckCircle2 size={15}/> : <CircleDot size={15}/>}</span>
              <small>{x}</small>
              {i < stage.length - 1 && <i/>}
            </div>
          ))}
        </div>
      </section>

      <section className='cards'>
        {[
          ['Total feedback', cards.total_feedback || 961, InboxIcon],
          ['Open issues', cards.open_issues || 640, Activity],
          ['High priority', cards.high_priority || 184, Bell],
          ['Customers affected', cards.customers_affected || 51, Users]
        ].map(([l, n, I]: any) => (
          <article key={l} className='metric'>
            <div><span>{l}</span><b>{n ?? '—'}</b></div>
            <I size={18}/>
          </article>
        ))}
      </section>

      <section className='grid'>
        <article className='panel pipeline'>
          <div className='panel-head'>
            <div><span className='eyebrow'>OPERATING VIEW</span><h3>Lifecycle pipeline</h3></div>
            <Pill>Dataset facts</Pill>
          </div>
          {(dash?.pipeline || []).slice(0, 8).map((x: any) => (
            <div key={x.status} className='bar-row'>
              <span>{x.status}</span>
              <div><i style={{width: `${Math.min(100, Math.max(x.count ? (x.count / 4) : 0, 8))}%`}}/></div>
              <b>{x.count}</b>
            </div>
          ))}
        </article>

        <article className='panel risk'>
          <div className='panel-head'>
            <div><span className='eyebrow'>ATTENTION QUEUE</span><h3>High-risk items</h3></div>
            <Pill kind='red'>P0 / P1</Pill>
          </div>
          {dash?.high_risk?.length ? (
            dash.high_risk.map((x: any) => (
              <div key={x.id} className='risk-row'>
                <span className='dot'/>
                <div>
                  <b>{x.title}</b>
                  <small>{x.account_name || 'Unassigned'} &bull; {x.status}</small>
                </div>
                <Pill kind='red'>{x.priority}</Pill>
              </div>
            ))
          ) : (
            <div className='empty-state'>
              <Bell size={22}/>
              <b>No high-risk feedback yet</b>
              <span>AI will flag P0/P1 items and negative high-impact signals here.</span>
            </div>
          )}
        </article>
      </section>
    </>
  );
}

function Inbox({items, query, setQuery, filterType, setFilterType, selected, onSelect, onStatusUpdate}: any) {
  const [updateStatus, setUpdateStatus] = useState('In Progress');
  const [updateNote, setUpdateNote] = useState('');
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (selected?.status) {
      setUpdateStatus(selected.status === 'Triaged' ? 'In Progress' : selected.status === 'In Progress' ? 'Done' : 'Triaged');
    }
  }, [selected]);

  const submitStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!updateStatus) return;
    setUpdating(true);
    await onStatusUpdate(updateStatus, updateNote);
    setUpdateNote('');
    setUpdating(false);
  };

  return (
    <section className='inbox-layout'>
      <div className='panel table-panel'>
        <div className='panel-head'>
          <div><span className='eyebrow'>SEARCH + FILTER</span><h3>Every signal, one source of truth</h3></div>
          <Pill>{items.length} records</Pill>
        </div>
        <div className='filters'>
          <input
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder='Try “Camera”, “disconnect”, or customer email...'
          />
          {['All', 'Bug', 'Feature Request', 'Support', 'P0', 'P1'].map(f => (
            <button
              key={f}
              className={filterType === f ? 'active' : ''}
              onClick={() => setFilterType(f)}
            >
              {f}
            </button>
          ))}
        </div>
        <div className='table'>
          <div className='thead'>
            <span>Feedback</span><span>Type</span><span>Priority</span><span>Status</span>
          </div>
          {items.length ? (
            items.slice(0, 100).map((x: Feedback) => (
              <button
                key={x.id}
                className={`tr ${selected?.id === x.id ? 'selected' : ''}`}
                onClick={() => onSelect(x)}
              >
                <span>
                  <b>{x.title}</b>
                  <small>{x.id} &bull; {x.account_name || x.customer_name || 'No account'}</small>
                </span>
                <Pill>{x.type || 'Support'}</Pill>
                <Pill kind={x.priority === 'P0' || x.priority === 'P1' ? 'red' : ''}>{x.priority}</Pill>
                <Pill kind='blue'>{x.status}</Pill>
              </button>
            ))
          ) : (
            <div className='empty-state'>
              <InboxIcon size={24}/>
              <b>No feedback matches your filter</b>
              <span>Try clearing the search query or select another filter.</span>
            </div>
          )}
        </div>
      </div>

      <aside className='detail'>
        {selected ? (
          <>
            <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center'}}>
              <Pill kind='purple'>{selected.type || 'AI ANALYSIS RESULT'}</Pill>
              <Pill kind={selected.status === 'Closed' || selected.status === 'Done' ? 'green' : 'blue'}>{selected.status}</Pill>
            </div>

            <h2>
              <span>{selected.id}</span>
              <span style={{fontWeight: 'normal', color: '#85968e'}}>{formatDateTime(selected.created_at)}</span>
            </h2>
            <h3>{selected.title}</h3>

            {/* Customer Details Box */}
            <div className='customer-info-box'>
              <div><User size={12} style={{verticalAlign: 'middle', marginRight: 4}}/> <b>Customer:</b> {selected.customer_name || selected.account_name || 'Anonymous Customer'}</div>
              {selected.customer_email && (
                <div><Mail size={12} style={{verticalAlign: 'middle', marginRight: 4}}/> <b>Email:</b> {selected.customer_email}</div>
              )}
              {selected.account_name && (
                <div><b>Account:</b> {selected.account_name}</div>
              )}
            </div>

            {/* AI Classification */}
            <div className='detail-block'>
              <span className='eyebrow'>AI CLASSIFICATION</span>
              <div className='chips'>
                <Pill>Category: {selected.category || selected.type}</Pill>
                <Pill>Area: {selected.product_area || 'Platform'}</Pill>
                <Pill>Severity: {selected.severity || 'Medium'}</Pill>
                <Pill>Team: {selected.assigned_team || 'Engineering'}</Pill>
                {selected.sentiment && <Pill>Sentiment: {selected.sentiment}</Pill>}
              </div>
            </div>

            {/* Vertical Feedback Status Timeline (Visible to customer) */}
            <div className='detail-block'>
              <div className='timeline-header'>
                <span className='eyebrow'>FEEDBACK STATUS TIMELINE</span>
                <Pill kind='green'>{(selected.statusHistory || []).length} Updates</Pill>
              </div>

              <div className='timeline-container'>
                {(selected.statusHistory && selected.statusHistory.length > 0 ? selected.statusHistory : [{
                  status: selected.status || 'Submitted',
                  changedAt: selected.created_at || new Date().toISOString(),
                  note: 'Ticket logged in lifecycle system.',
                  changedBy: 'Customer'
                }]).map((item: StatusHistoryItem, idx: number, arr: any[]) => {
                  const isLatest = idx === arr.length - 1;
                  const isCompleted = item.status === 'Done' || item.status === 'Closed' || item.status === 'Released';
                  return (
                    <div key={idx} className='timeline-item'>
                      <div className='timeline-node-track'>
                        <div className={`timeline-node ${isCompleted ? 'done' : isLatest ? 'active' : ''}`}/>
                        <div className='timeline-line'/>
                      </div>
                      <div className='timeline-body'>
                        <div className='timeline-meta'>
                          <span className='timeline-status'>{item.status}</span>
                          <span className='timeline-time'>{formatDateTime(item.changedAt)}</span>
                        </div>
                        {item.note && (
                          <div className='timeline-note'>
                            {item.note}
                          </div>
                        )}
                        <span className='timeline-author'>&bull; Changed by {item.changedBy || 'Product Team'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Status Updater (Changes status + Appends to Timeline + Sends Email) */}
              <form onSubmit={submitStatus} className='status-updater'>
                <h4><Clock size={14}/> Update Status & Notify Customer</h4>
                <select
                  className='status-select'
                  value={updateStatus}
                  onChange={e => setUpdateStatus(e.target.value)}
                >
                  {['Submitted', 'Under Review', 'Planned', 'In Progress', 'QA', 'Done', 'Released', 'Customer Notified', 'Closed', 'Rejected'].map(s => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
                <textarea
                  className='status-textarea'
                  placeholder='Add an update note for the customer (e.g. "We have deployed a fix in version 2.1")...'
                  value={updateNote}
                  onChange={e => setUpdateNote(e.target.value)}
                />
                <button type='submit' className='btn-status-update' disabled={updating}>
                  <Send size={13}/> {updating ? 'Updating & Sending Email…' : 'Update Status & Send Email'}
                </button>
              </form>
            </div>
          </>
        ) : (
          <div className='detail-empty'>
            <Bot size={28}/>
            <h3>Where is my feedback?</h3>
            <p>Select any item from the table to see its AI summary, impact, customer timeline, and owner in one view.</p>
          </div>
        )}
      </aside>
    </section>
  );
}

function Customer({accounts, items, onSelectFeedback}: any) {
  const [a, setA] = useState<Account | undefined>(accounts[0]);
  const [accountDetails, setAccountDetails] = useState<any>(null);

  useEffect(() => {
    if (!a && accounts[0]) setA(accounts[0]);
  }, [accounts]);

  useEffect(() => {
    if (a?.id) {
      fetch(`${API}/accounts/${a.id}/details`)
        .then(r => r.json())
        .then(d => setAccountDetails(d))
        .catch(() => setAccountDetails(null));
    }
  }, [a]);

  const relevant = items.filter((x: any) => x.account_id === a?.id || (x.account_name && a?.name && x.account_name.toLowerCase() === a.name.toLowerCase()));

  return (
    <section className='customer'>
      <div className='panel customer-list'>
        <span className='eyebrow'>ACCOUNTS &bull; {accounts.length}</span>
        {accounts.map((x: Account) => (
          <button key={x.id} className={a?.id === x.id ? 'acct selected' : 'acct'} onClick={() => setA(x)}>
            <span>{x.name.slice(0, 2).toUpperCase()}</span>
            <div>
              <b>{x.name}</b>
              <small>{x.tier} &bull; ${x.revenue?.toLocaleString()} ARR</small>
            </div>
          </button>
        ))}
      </div>

      {a && (
        <div className='customer-main'>
          <section className='account-hero'>
            <Pill kind='green'>{a.health || 'Healthy'}</Pill>
            <h2>{a.name}</h2>
            <p>{a.industry} &bull; {a.tier} account &bull; ${a.revenue?.toLocaleString()} ARR</p>
          </section>

          <section className='cards small'>
            <article className='metric'>
              <div><span>Open feedback</span><b>{relevant.length || a.open_feedback_count || 0}</b></div>
            </article>
            <article className='metric'>
              <div><span>Active tasks</span><b>{accountDetails?.tasks?.length ?? a.active_tasks_count ?? 0}</b></div>
            </article>
            <article className='metric'>
              <div><span>Meeting notes</span><b>{accountDetails?.meeting_notes?.length ?? a.meeting_notes_count ?? 0}</b></div>
            </article>
          </section>

          <article className='panel'>
            <div className='panel-head'>
              <div><span className='eyebrow'>CUSTOMER CONTEXT</span><h3>Recent feedback & issues</h3></div>
              <Pill>Dataset facts</Pill>
            </div>
            {relevant.length ? (
              relevant.slice(0, 10).map((x: Feedback) => (
                <div
                  key={x.id}
                  className='risk-row'
                  style={{cursor: 'pointer'}}
                  onClick={() => onSelectFeedback(x)}
                >
                  <span className='dot'/>
                  <div>
                    <b>{x.title}</b>
                    <small>{x.status} &bull; {x.assigned_team || 'Engineering'} &bull; Click to view timeline</small>
                  </div>
                  <Pill kind={x.priority === 'P0' || x.priority === 'P1' ? 'red' : ''}>{x.priority}</Pill>
                </div>
              ))
            ) : (
              <div className='empty-state'>
                <Users size={24}/>
                <b>No feedback linked yet</b>
                <span>All issues and signals linked to {a.name} will appear here.</span>
              </div>
            )}
          </article>
        </div>
      )}
    </section>
  );
}

createRoot(document.getElementById('root')!).render(<App/>);
