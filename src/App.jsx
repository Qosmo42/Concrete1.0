import React, { useEffect, useState, useRef } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import {
  MessageSquarePlus,
  Trash2,
  Send,
  BookOpen,
  LogOut,
  Plane,
  Link as LinkIcon,
  FileText,
  X,
  ExternalLink,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  Square,
  Search,
  Wallet,
  ChevronLeft,
} from 'lucide-react';
import { auth, db, handleFirestoreError, OperationType } from './firebase.js';

const UI_QUESTIONS_RE = /<ui-questions>\s*([\s\S]*?)\s*<\/ui-questions>/gi;

function parseAssistantMessage(rawText) {
  let text = String(rawText || '');
  const questions = [];
  for (const m of text.matchAll(UI_QUESTIONS_RE)) {
    const block = m[1].trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
    try {
      const parsed = JSON.parse(block);
      if (Array.isArray(parsed)) questions.push(...parsed);
      else if (parsed && typeof parsed === 'object') questions.push(parsed);
    } catch {
      // ignore malformed JSON block
    }
  }
  text = text.replace(UI_QUESTIONS_RE, '').trim();
  return { text, questions };
}

function renderMarkdown(md) {
  if (!md) return null;
  const codeBlocks = [];
  const preprocessed = String(md).replace(/```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g, (_, _lang, code) => {
    const idx = codeBlocks.length;
    codeBlocks.push(code.trimEnd());
    return `\u0000CODEBLOCK_${idx}\u0000`;
  });

  const lines = preprocessed.split('\n');
  const elements = [];
  let i = 0;

  const formatInline = (text) => {
    const parts = [];
    const regex = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/g;
    let last = 0;
    let match;
    let idx = 0;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > last) parts.push(text.slice(last, match.index));
      const tok = match[0];
      if (tok.startsWith('**')) {
        parts.push(<strong key={idx++}>{tok.slice(2, -2)}</strong>);
      } else if (tok.startsWith('*')) {
        parts.push(<em key={idx++}>{tok.slice(1, -1)}</em>);
      } else if (tok.startsWith('`')) {
        parts.push(<code key={idx++}>{tok.slice(1, -1)}</code>);
      } else if (tok.startsWith('[')) {
        const m = tok.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/);
        if (m) {
          parts.push(
            <a key={idx++} href={m[2]} target="_blank" rel="noopener noreferrer">
              {m[1]}
            </a>
          );
        } else {
          parts.push(tok);
        }
      }
      last = regex.lastIndex;
    }
    if (last < text.length) parts.push(text.slice(last));
    return parts;
  };

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    const cbMatch = trimmed.match(/^\u0000CODEBLOCK_(\d+)\u0000$/);
    if (cbMatch) {
      elements.push(
        <pre key={`cb-${i}`}>
          <code>{codeBlocks[Number(cbMatch[1])]}</code>
        </pre>
      );
      i++;
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,4})\s+(.*)$/);
    if (hMatch) {
      const lvl = hMatch[1].length;
      const content = formatInline(hMatch[2]);
      if (lvl === 1) elements.push(<h1 key={i}>{content}</h1>);
      else if (lvl === 2) elements.push(<h2 key={i}>{content}</h2>);
      else if (lvl === 3) elements.push(<h3 key={i}>{content}</h3>);
      else elements.push(<h4 key={i}>{content}</h4>);
      i++;
      continue;
    }

    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      elements.push(<hr key={`hr-${i}`} />);
      i++;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const bqLines = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        bqLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      elements.push(
        <blockquote key={`bq-${i}`}>
          {bqLines.map((bl, bi) => (
            <React.Fragment key={bi}>
              {bi > 0 && <br />}
              {formatInline(bl)}
            </React.Fragment>
          ))}
        </blockquote>
      );
      continue;
    }

    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1])
    ) {
      const headers = trimmed
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].trim().includes('|') && !lines[i].trim().startsWith('#')) {
        const cells = lines[i]
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
        rows.push(cells);
        i++;
      }
      elements.push(
        <div className="table-wrap" key={`t-${i}`}>
          <table>
            <thead>
              <tr>
                {headers.map((h, hi) => (
                  <th key={hi}>{formatInline(h)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, ri) => (
                <tr key={ri}>
                  {headers.map((_, ci) => (
                    <td key={ci}>{formatInline(r[ci] || '')}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(<li key={i}>{formatInline(lines[i].trim().replace(/^[-*+]\s+/, ''))}</li>);
        i++;
      }
      elements.push(<ul key={`ul-${i}`}>{items}</ul>);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(<li key={i}>{formatInline(lines[i].trim().replace(/^\d+\.\s+/, ''))}</li>);
        i++;
      }
      elements.push(<ol key={`ol-${i}`}>{items}</ol>);
      continue;
    }

    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4}\s+|[-*+]\s+|\d+\.\s+|>|\u0000CODEBLOCK_|(-{3,}|\*{3,})$)/.test(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(lines[i + 1]))
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    elements.push(
      <p key={`p-${i}`}>
        {paraLines.map((pl, pi) => (
          <React.Fragment key={pi}>
            {pi > 0 && <br />}
            {formatInline(pl)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div className="markdown-body">{elements}</div>;
}

function readFileAsAttachment(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 15 * 1024 * 1024) {
      reject(new Error(`${file.name} exceeds the 15 MB limit.`));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : '';
      resolve({
        name: file.name,
        mimeType: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        contentBase64: base64,
      });
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState('');
  const [conversations, setConversations] = useState([]);
  const [activeConvId, setActiveConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [promptInput, setPromptInput] = useState('');
  const [chatFiles, setChatFiles] = useState([]);
  const [sending, setSending] = useState(false);
  const [liveStatus, setLiveStatus] = useState('');
  const [liveSteps, setLiveSteps] = useState([]);
  const [learnedCards, setLearnedCards] = useState([]);

  // Clarifying question selections
  const [questionSelections, setQuestionSelections] = useState({});

  // Teach Card Modal
  const [showLearnModal, setShowLearnModal] = useState(false);
  const [learnBank, setLearnBank] = useState('');
  const [learnCard, setLearnCard] = useState('');
  const [learnUrls, setLearnUrls] = useState('');
  const [learnRecursive, setLearnRecursive] = useState(true);
  const [learnFiles, setLearnFiles] = useState([]);
  const [learnDocText, setLearnDocText] = useState('');
  const [learnBusy, setLearnBusy] = useState(false);
  const [learnStatus, setLearnStatus] = useState('');

  // Agent Memory Explorer Drawer
  const [showMemoryDrawer, setShowMemoryDrawer] = useState(false);
  const [memoryOverview, setMemoryOverview] = useState(null);
  const [memoryBankDetail, setMemoryBankDetail] = useState(null);
  const [partnerSearch, setPartnerSearch] = useState('');
  const [partnerSearch2027, setPartnerSearch2027] = useState(false);
  const [partnerResults, setPartnerResults] = useState(null);

  // Saved Portfolio Profile Modal
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [profileHomeAirports, setProfileHomeAirports] = useState('');
  const [profileHoldings, setProfileHoldings] = useState([]);
  const [profileLoyalty, setProfileLoyalty] = useState('');
  const [profilePrefs, setProfilePrefs] = useState('');
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileStatus, setProfileStatus] = useState('');

  // Settings & API keys
  const [seatsAeroKey, setSeatsAeroKey] = useState(() =>
    typeof window !== 'undefined' ? window.localStorage.getItem('seatsAeroKey') || '' : ''
  );
  const [geminiKey, setGeminiKey] = useState(() =>
    typeof window !== 'undefined' ? window.localStorage.getItem('geminiKey') || '' : ''
  );
  const [geminiModel, setGeminiModel] = useState(() =>
    typeof window !== 'undefined' ? window.localStorage.getItem('geminiModel') || 'gemini-4-neon' : 'gemini-4-neon'
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const messagesEndRef = useRef(null);
  const chatFileInputRef = useRef(null);
  const promptTextareaRef = useRef(null);
  const activeAbortRef = useRef(null);

  const standaloneUrl = typeof window !== 'undefined' ? new URL(window.location.href) : null;
  if (standaloneUrl && standaloneUrl.hostname === '127.0.0.1') {
    standaloneUrl.hostname = 'localhost';
    window.location.replace(standaloneUrl.toString());
    return null;
  }

  useEffect(() => {
    let unsubConvs = null;
    let unsubCards = null;
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      unsubConvs?.();
      unsubCards?.();
      unsubConvs = null;
      unsubCards = null;
      setUser(u);
      setAuthReady(true);

      if (!u) {
        setConversations([]);
        setLearnedCards([]);
        setMessages([]);
        setActiveConvId(null);
        return;
      }

      const convQ = query(collection(db, 'conversations'), where('ownerId', '==', u.uid));
      unsubConvs = onSnapshot(
        convQ,
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
          setConversations(list);
          setActiveConvId((prev) => prev || (list[0]?.id ?? null));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'conversations')
      );

      const cardsQ = query(collection(db, 'learned_cards'), where('ownerId', '==', u.uid));
      unsubCards = onSnapshot(
        cardsQ,
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
          setLearnedCards(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'learned_cards')
      );
    });

    return () => {
      unsubAuth();
      unsubConvs?.();
      unsubCards?.();
    };
  }, []);

  useEffect(() => {
    if (!user || !activeConvId) {
      setMessages([]);
      return;
    }
    setQuestionSelections({});
    const msgQ = query(
      collection(db, 'messages'),
      where('ownerId', '==', user.uid),
      where('conversationId', '==', activeConvId)
    );
    const unsub = onSnapshot(
      msgQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
        setMessages(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'messages')
    );
    return () => unsub();
  }, [user, activeConvId]);

  useEffect(() => {
    if (user) {
      refreshMemoryOverview();
      loadUserProfile();
    }
  }, [user]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending, liveSteps]);

  // Partner lookup debounce inside Memory Drawer
  useEffect(() => {
    if (!showMemoryDrawer) return;
    if (!partnerSearch.trim()) {
      setPartnerResults(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const eff = partnerSearch2027 ? '&effectiveDate=2027-01-01' : '';
        const res = await apiFetch(`/api/memory/partner?q=${encodeURIComponent(partnerSearch.trim())}${eff}`);
        setPartnerResults(res);
      } catch {
        setPartnerResults(null);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [partnerSearch, partnerSearch2027, showMemoryDrawer]);

  async function buildAuthHeaders(extra = {}) {
    const token = await auth.currentUser.getIdToken();
    return {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      // Always send the user's selected model even when using server-side GEMINI_API_KEY!
      'X-Gemini-Model': geminiModel,
      ...(seatsAeroKey ? { 'X-SeatsAero-Key': seatsAeroKey } : {}),
      ...(geminiKey ? { 'X-Gemini-Key': geminiKey } : {}),
      ...extra,
    };
  }

  async function apiFetch(url, options = {}) {
    const headers = await buildAuthHeaders(options.headers || {});
    const res = await fetch(url, { ...options, headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  async function refreshMemoryOverview() {
    try {
      const mem = await apiFetch('/api/memory');
      setMemoryOverview(mem);
    } catch {
      // non-fatal
    }
  }

  async function openMemoryDrawer(bankId = null) {
    setShowMemoryDrawer(true);
    setMemoryBankDetail(null);
    await refreshMemoryOverview();
    if (bankId) {
      await openMemoryBank(bankId);
    }
  }

  async function openMemoryBank(bankId) {
    try {
      const detail = await apiFetch(`/api/memory/${encodeURIComponent(bankId)}`);
      setMemoryBankDetail(detail);
    } catch (err) {
      setMemoryBankDetail({ name: bankId, markdown: `Failed to load policy: ${err.message}` });
    }
  }

  async function loadUserProfile() {
    try {
      const res = await apiFetch('/api/profile');
      const p = res.profile || {};
      setProfileHomeAirports(p.homeAirports || '');
      setProfileHoldings(Array.isArray(p.holdings) ? p.holdings : []);
      setProfileLoyalty(p.existingLoyaltyBalances || '');
      setProfilePrefs(p.preferences || '');
    } catch {
      // ignore
    }
  }

  async function handleSaveProfile(e) {
    e.preventDefault();
    setProfileBusy(true);
    setProfileStatus('');
    try {
      await apiFetch('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          homeAirports: profileHomeAirports,
          holdings: profileHoldings,
          existingLoyaltyBalances: profileLoyalty,
          preferences: profilePrefs,
        }),
      });
      setProfileStatus('Saved! MilesPilot will automatically apply your portfolio & preferences in every chat.');
    } catch (err) {
      setProfileStatus(`Error: ${err.message}`);
    } finally {
      setProfileBusy(false);
    }
  }

  async function handleGoogleSignIn() {
    setAuthError('');
    try {
      await signInWithPopup(auth, new GoogleAuthProvider());
    } catch (err) {
      setAuthError(err.message || 'Sign-in failed');
    }
  }

  async function handleNewConversation() {
    const created = await apiFetch('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ title: 'New Conversation' }),
    });
    setActiveConvId(created.id);
    setMessages([]);
    setQuestionSelections({});
  }

  async function handleDeleteConversation(id, e) {
    e?.stopPropagation();
    try {
      await apiFetch(`/api/conversations/${id}`, { method: 'DELETE' });
      if (activeConvId === id) {
        const remaining = conversations.filter((c) => c.id !== id);
        setActiveConvId(remaining[0]?.id ?? null);
      }
    } catch (err) {
      alert(err.message);
    }
  }

  async function handleDeleteAllConversations() {
    if (conversations.length === 0) return;
    if (!window.confirm(`Delete all ${conversations.length} conversations? This cannot be undone.`)) return;
    try {
      await Promise.all(conversations.map((c) => apiFetch(`/api/conversations/${c.id}`, { method: 'DELETE' })));
      setActiveConvId(null);
      setMessages([]);
    } catch (err) {
      alert(err.message);
    }
  }

  function handleStopGeneration() {
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    setSending(false);
    setLiveStatus('');
  }

  async function sendPromptText(textOverride = null) {
    const text = (textOverride !== null ? textOverride : promptInput).trim();
    const filesToSend = textOverride !== null ? [] : [...chatFiles];
    if ((!text && filesToSend.length === 0) || sending) return;

    setSending(true);
    setLiveStatus('Starting multi-step analysis...');
    setLiveSteps([]);
    if (textOverride === null) {
      setPromptInput('');
      setChatFiles([]);
      if (promptTextareaRef.current) promptTextareaRef.current.style.height = 'auto';
    }

    const controller = new AbortController();
    activeAbortRef.current = controller;

    try {
      let convId = activeConvId;
      if (!convId) {
        const created = await apiFetch('/api/conversations', {
          method: 'POST',
          body: JSON.stringify({ title: 'New Conversation' }),
        });
        convId = created.id;
        setActiveConvId(convId);
      }

      const headers = await buildAuthHeaders({ Accept: 'text/event-stream' });
      const resp = await fetch('/api/agent/chat/stream', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          conversationId: convId,
          prompt: text,
          attachments: filesToSend,
        }),
        signal: controller.signal,
      });

      if (!resp.ok) {
        const errJson = await resp.json().catch(() => ({}));
        throw new Error(errJson.error || `Request failed (HTTP ${resp.status})`);
      }

      if (!resp.body) {
        throw new Error('Streaming not supported by browser.');
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          if (!frame.trim() || frame.startsWith(':')) continue;
          let eventType = 'message';
          let dataStr = '';
          for (const line of frame.split('\n')) {
            if (line.startsWith('event:')) eventType = line.slice(6).trim();
            else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
          }
          if (!dataStr) continue;
          let payload;
          try {
            payload = JSON.parse(dataStr);
          } catch {
            continue;
          }

          if (eventType === 'status') {
            setLiveStatus(payload.message || 'Thinking...');
          } else if (eventType === 'tool_start') {
            setLiveStatus(payload.summary || `Running ${payload.name}...`);
            setLiveSteps((prev) => [...prev, { ...payload, done: false }]);
          } else if (eventType === 'tool_done') {
            setLiveSteps((prev) => {
              const copy = [...prev];
              for (let idx = copy.length - 1; idx >= 0; idx--) {
                if (copy[idx].name === payload.name && !copy[idx].done) {
                  copy[idx] = { ...copy[idx], ...payload, done: true };
                  return copy;
                }
              }
              return [...copy, { ...payload, done: true }];
            });
          } else if (eventType === 'error') {
            throw new Error(payload.error || 'Agent execution error');
          }
        }
      }
    } catch (err) {
      if (err?.name !== 'AbortError') {
        alert(err.message);
      }
    } finally {
      activeAbortRef.current = null;
      setSending(false);
      setLiveStatus('');
      setLiveSteps([]);
    }
  }

  async function handleChatFileSelect(e) {
    const picked = Array.from(e.target.files || []);
    for (const f of picked) {
      try {
        const att = await readFileAsAttachment(f);
        setChatFiles((prev) => [...prev, att].slice(0, 5));
      } catch (err) {
        alert(err.message);
      }
    }
    e.target.value = '';
  }

  async function handleLearnFileSelect(e) {
    const picked = Array.from(e.target.files || []);
    for (const f of picked) {
      try {
        const att = await readFileAsAttachment(f);
        setLearnFiles((prev) => [...prev, att].slice(0, 6));
      } catch (err) {
        setLearnStatus(`Error: ${err.message}`);
      }
    }
    e.target.value = '';
  }

  async function handleLearnSubmit(e) {
    e.preventDefault();
    setLearnBusy(true);
    setLearnStatus('');
    try {
      const res = await apiFetch('/api/cards/learn', {
        method: 'POST',
        body: JSON.stringify({
          bankName: learnBank,
          cardName: learnCard,
          urls: learnUrls,
          recursive: learnRecursive,
          files: learnFiles,
          documentText: learnDocText,
        }),
      });
      setLearnBank('');
      setLearnCard('');
      setLearnUrls('');
      setLearnFiles([]);
      setLearnDocText('');
      const countNote = res.partnersExtracted ? ` (${res.partnersExtracted} structured partner ratios compiled into the optimizer!)` : '';
      setLearnStatus(`Saved to agent memory${countNote}`);
      await refreshMemoryOverview();
    } catch (err) {
      setLearnStatus(`Error: ${err.message}`);
    } finally {
      setLearnBusy(false);
    }
  }

  async function handleDeleteLearnedCard(id) {
    await apiFetch(`/api/cards/${id}`, { method: 'DELETE' });
    await refreshMemoryOverview();
  }

  function toggleQuestionChip(qKey, opt, multiSelect) {
    setQuestionSelections((prev) => {
      const cur = prev[qKey] || { selected: [], custom: '' };
      let nextSel;
      if (multiSelect) {
        nextSel = cur.selected.includes(opt) ? cur.selected.filter((x) => x !== opt) : [...cur.selected, opt];
      } else {
        nextSel = cur.selected.includes(opt) ? [] : [opt];
      }
      return { ...prev, [qKey]: { ...cur, selected: nextSel } };
    });
  }

  function updateQuestionCustom(qKey, val) {
    setQuestionSelections((prev) => {
      const cur = prev[qKey] || { selected: [], custom: '' };
      return { ...prev, [qKey]: { ...cur, custom: val } };
    });
  }

  function submitClarifyingAnswers(questions, msgId) {
    const lines = [];
    questions.forEach((q, qi) => {
      const key = `${msgId}_${q.id || qi}`;
      const cur = questionSelections[key] || { selected: [], custom: '' };
      const parts = [...(cur.selected || [])];
      if (cur.custom && cur.custom.trim()) parts.push(cur.custom.trim());
      if (parts.length) {
        lines.push(`- **${q.question}**: ${parts.join(', ')}`);
      }
    });
    if (!lines.length) {
      alert('Please select or type at least one answer.');
      return;
    }
    setQuestionSelections({});
    sendPromptText(lines.join('\n'));
  }

  if (!authReady) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '100%' }}>
        <p style={{ color: 'var(--muted)' }}>Loading MilesPilot...</p>
      </div>
    );
  }

  const isEmbedded = typeof window !== 'undefined' && window.self !== window.top;

  if (!user) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', height: '100%', padding: 24, background: 'var(--bg)' }}>
        <div
          style={{
            maxWidth: 440,
            width: '100%',
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            borderRadius: 16,
            padding: 32,
            textAlign: 'center',
            boxShadow: '0 4px 20px rgba(0,0,0,0.05)',
          }}
        >
          <div style={{ display: 'inline-flex', padding: 12, borderRadius: 12, background: 'var(--accent)', marginBottom: 16 }}>
            <Plane size={26} color="#ffffff" />
          </div>
          <h1 style={{ margin: '0 0 8px', fontSize: '1.5rem', color: 'var(--text)' }}>MilesPilot Points Optimizer</h1>
          <p style={{ color: 'var(--muted)', margin: '0 0 24px', lineHeight: 1.5 }}>
            Neuro-symbolic Credit Card Transfer &amp; Award Flight Optimizer across Axis Bank, HSBC India, HDFC Bank, and your custom cards—with deterministic cap/arbitrage math, live Google Search, PDF reading &amp; verified Seats.aero checks.
          </p>
          <button
            onClick={handleGoogleSignIn}
            style={{
              width: '100%',
              padding: '12px 18px',
              borderRadius: 10,
              border: 'none',
              background: 'var(--accent)',
              color: '#fff',
              fontWeight: 600,
              fontSize: '0.95rem',
            }}
          >
            Sign in with Google
          </button>
          {(isEmbedded || authError) && standaloneUrl && (
            <div style={{ marginTop: 14 }}>
              {authError && <p style={{ color: 'var(--danger)', fontSize: '0.85rem', marginBottom: 8 }}>{authError}</p>}
              <a
                href={standaloneUrl.toString()}
                target="_blank"
                rel="noopener noreferrer"
                style={{ color: 'var(--accent)', fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 500 }}
              >
                Open in Browser to Sign In <ExternalLink size={14} />
              </a>
            </div>
          )}
        </div>
      </div>
    );
  }

  const activeConv = conversations.find((c) => c.id === activeConvId);
  const banksCount = memoryOverview?.banks?.length || 3;
  const partnersCount = memoryOverview?.partnersCount || 33;

  return (
    <div style={{ display: 'flex', height: '100%', overflow: 'hidden', background: 'var(--bg)' }}>
      {/* Sidebar */}
      <aside
        style={{
          width: sidebarOpen ? 280 : 0,
          background: 'var(--sidebar-bg)',
          borderRight: sidebarOpen ? '1px solid var(--border)' : 'none',
          display: 'flex',
          flexDirection: 'column',
          padding: sidebarOpen ? 14 : 0,
          gap: 10,
          flexShrink: 0,
          overflow: 'hidden',
          transition: 'width 0.2s ease, padding 0.2s ease',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '4px 4px 6px' }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              background: 'var(--accent)',
              color: '#fff',
              display: 'grid',
              placeItems: 'center',
              fontWeight: 700,
              fontSize: '0.85rem',
              flexShrink: 0,
            }}
          >
            MP
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: '0.98rem', color: 'var(--text)' }}>MilesPilot v2</div>
            <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>Transfer &amp; Flight Award Agent</div>
          </div>
        </div>

        <button
          onClick={handleNewConversation}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: '10px 12px',
            borderRadius: 10,
            border: 'none',
            background: 'var(--accent)',
            color: '#fff',
            fontWeight: 600,
            fontSize: '0.9rem',
          }}
        >
          <MessageSquarePlus size={16} /> New Conversation
        </button>

        <button
          onClick={() => {
            setLearnStatus('');
            setShowLearnModal(true);
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: '9px 12px',
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            color: 'var(--text)',
            fontWeight: 500,
            fontSize: '0.86rem',
          }}
        >
          Teach New Card / Bank
        </button>

        <button
          onClick={() => {
            setProfileStatus('');
            setShowProfileModal(true);
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            padding: '8px 12px',
            borderRadius: 10,
            border: '1px solid var(--border)',
            background: 'var(--surface)',
            color: 'var(--text)',
            fontWeight: 500,
            fontSize: '0.86rem',
          }}
        >
          <Wallet size={15} /> My Cards &amp; Preferences
          {profileHoldings.length > 0 && (
            <span style={{ fontSize: '0.72rem', background: 'var(--accent-soft)', color: 'var(--accent-soft-text)', padding: '1px 6px', borderRadius: 999, fontWeight: 600 }}>
              {profileHoldings.length}
            </span>
          )}
        </button>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.73rem', color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: 0.6, marginTop: 4, padding: '0 2px' }}>
          <span>Conversations ({conversations.length})</span>
          {conversations.length > 0 && (
            <button
              onClick={handleDeleteAllConversations}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--danger)',
                fontSize: '0.72rem',
                fontWeight: 600,
                padding: 0,
                textTransform: 'uppercase',
              }}
            >
              Clear All
            </button>
          )}
        </div>

        <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5 }}>
          {conversations.map((c) => (
            <div
              key={c.id}
              onClick={() => setActiveConvId(c.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                padding: '9px 11px',
                borderRadius: 10,
                cursor: 'pointer',
                background: c.id === activeConvId ? 'var(--surface)' : 'transparent',
                border: c.id === activeConvId ? '1px solid var(--border)' : '1px solid transparent',
                boxShadow: c.id === activeConvId ? '0 1px 3px rgba(0,0,0,0.04)' : 'none',
              }}
            >
              <span style={{ fontSize: '0.85rem', fontWeight: c.id === activeConvId ? 500 : 400, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>
                {c.title || 'New Conversation'}
              </span>
              <button
                title="Delete conversation"
                aria-label="Delete conversation"
                onClick={(e) => handleDeleteConversation(c.id, e)}
                style={{ background: 'transparent', border: 'none', color: 'var(--danger)', padding: 4, flexShrink: 0, display: 'inline-flex', alignItems: 'center' }}
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
        </div>

        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10, fontSize: '0.78rem', color: 'var(--muted)', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            onClick={() => openMemoryDrawer(null)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 6,
              width: '100%',
              padding: '8px 10px',
              borderRadius: 9,
              border: '1px solid var(--border)',
              background: 'var(--surface)',
              color: 'var(--text)',
              fontSize: '0.78rem',
              fontWeight: 500,
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <BookOpen size={14} /> Agent Memory
            </span>
            <span
              style={{
                background: 'var(--accent-soft)',
                color: 'var(--accent-soft-text)',
                border: '1px solid var(--accent-border)',
                padding: '2px 7px',
                borderRadius: 999,
                fontWeight: 600,
                fontSize: '0.72rem',
              }}
            >
              {banksCount}B · {partnersCount}P
            </span>
          </button>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, padding: '0 2px' }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: '#374151' }}>{user.email}</span>
            <button
              onClick={() => signOut(auth)}
              title="Sign out"
              style={{ background: 'transparent', border: 'none', color: 'var(--muted)', padding: 4 }}
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Chat Area */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0, background: 'var(--bg)' }}>
        <header
          style={{
            height: 54,
            borderBottom: '1px solid var(--border)',
            background: 'var(--surface)',
            padding: '0 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <button
              onClick={() => setSidebarOpen((v) => !v)}
              title={sidebarOpen ? 'Collapse menu' : 'Expand menu'}
              aria-label={sidebarOpen ? 'Collapse menu' : 'Expand menu'}
              style={{
                background: 'transparent',
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: 6,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'var(--text)',
                flexShrink: 0,
              }}
            >
              {sidebarOpen ? <PanelLeftClose size={17} /> : <PanelLeftOpen size={17} />}
            </button>
            <div style={{ fontWeight: 600, fontSize: '0.92rem', color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {activeConv?.title || 'New Conversation'}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
            <select
              value={geminiModel}
              onChange={(e) => {
                setGeminiModel(e.target.value);
                window.localStorage.setItem('geminiModel', e.target.value);
              }}
              aria-label="Select Gemini model"
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: '5px 8px',
                fontSize: '0.79rem',
                color: 'var(--text)',
                fontWeight: 500,
              }}
            >
              <option value="gemini-4-neon">Gemini 4 Neon (Best Reasoning)</option>
              <option value="gemini-4-carbon">Gemini 4 Carbon (Deep Analysis)</option>
              <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Balanced)</option>
              <option value="gemini-3.8-flash">Gemini 3.8 Flash (Fast)</option>
              <option value="gemini-2.5-pro">Gemini 2.5 Pro (AI Studio)</option>
              <option value="gemini-2.5-flash">Gemini 2.5 Flash (AI Studio Fast)</option>
            </select>

            <button
              onClick={() => {
                const val = window.prompt(
                  'Optional: Enter a personal Google AI Studio Gemini API key (overrides server key, leave blank to use server key):',
                  geminiKey
                );
                if (val !== null) {
                  const trimmed = val.trim();
                  setGeminiKey(trimmed);
                  if (trimmed) window.localStorage.setItem('geminiKey', trimmed);
                  else window.localStorage.removeItem('geminiKey');
                }
              }}
              style={{
                background: geminiKey ? 'var(--accent-soft)' : 'transparent',
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: '5px 9px',
                fontSize: '0.79rem',
                color: geminiKey ? 'var(--accent-soft-text)' : 'var(--text)',
                fontWeight: 500,
              }}
            >
              {geminiKey ? 'BYO Gemini: On' : 'Gemini Key'}
            </button>

            <button
              onClick={() => {
                const val = window.prompt(
                  'Enter your Seats.aero Pro API key (stored only in this browser, leave blank to clear):',
                  seatsAeroKey
                );
                if (val !== null) {
                  const trimmed = val.trim();
                  setSeatsAeroKey(trimmed);
                  if (trimmed) window.localStorage.setItem('seatsAeroKey', trimmed);
                  else window.localStorage.removeItem('seatsAeroKey');
                }
              }}
              style={{
                background: seatsAeroKey ? 'var(--accent-soft)' : 'transparent',
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: '5px 9px',
                fontSize: '0.79rem',
                color: seatsAeroKey ? 'var(--accent-soft-text)' : 'var(--text)',
                fontWeight: 500,
              }}
            >
              {seatsAeroKey ? 'Seats.aero: Set' : 'Seats.aero Key'}
            </button>

            <button
              onClick={() => openMemoryDrawer(null)}
              style={{
                background: 'transparent',
                border: '1px solid var(--border)',
                borderRadius: 8,
                padding: '5px 9px',
                fontSize: '0.79rem',
                color: 'var(--text)',
                fontWeight: 500,
              }}
            >
              Memory
            </button>
          </div>
        </header>

        {/* Chat Stream */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '22px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {messages.length === 0 && !sending ? (
            <div style={{ maxWidth: 740, margin: 'auto', textAlign: 'center', padding: '16px 0' }}>
              <h2 style={{ marginBottom: 8, color: 'var(--text)', fontSize: '1.45rem' }}>
                Optimize every credit card point.
              </h2>
              <p style={{ color: 'var(--muted)', lineHeight: 1.58, marginBottom: 18, fontSize: '0.93rem' }}>
                Powered by deterministic cross-bank cap &amp; arbitrage math across <strong>Axis Bank</strong> (incl. 2027 M4B revisions), <strong>HSBC India</strong>, <strong>HDFC Bank</strong>, live Google Search, PDF T&amp;C reading, and 2-stage verified Seats.aero checks.
              </p>

              {memoryOverview?.banks?.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7, justifyContent: 'center', marginBottom: 22 }}>
                  {memoryOverview.banks.map((b) => (
                    <button
                      key={b.id}
                      onClick={() => openMemoryDrawer(b.id)}
                      style={{
                        background: 'var(--surface)',
                        border: '1px solid var(--border)',
                        borderRadius: 999,
                        padding: '5px 12px',
                        fontSize: '0.77rem',
                        color: '#374151',
                        fontWeight: 500,
                      }}
                    >
                      {b.name} &middot; {b.cardsCount} cards &middot; {b.partnersCount} partners
                    </button>
                  ))}
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 10, textAlign: 'left' }}>
                {[
                  {
                    kicker: 'Flight Award & Hardware Strategy',
                    text: 'I want to fly India to Tokyo in lie-flat Business Class using my points. Find operating airlines, award charts, ANA/JAL availability, and the optimal transfer path.',
                  },
                  {
                    kicker: 'Multi-Bank Portfolio Arbitrage',
                    text: 'I have 80,000 HDFC Infinia points, 40,000 HSBC TravelOne points, and 50,000 Axis Atlas Edge Miles. What is the mathematically best way to generate 100,000 Qatar Avios?',
                  },
                  {
                    kicker: 'Axis M4B 2027 Devaluation Strategy',
                    text: 'I have 250,000 Axis Magnus for Burgundy points. Comparing pre-Dec 31 2026 rules vs. the Jan 1 2027 revision, how should I split transfers before year-end?',
                  },
                  {
                    kicker: 'Cross-Bank Policy & Floor Check',
                    text: 'Compare transferring to ALL Accor across Axis, HSBC, and HDFC — including ratios, caps, TATs, and SmartBuy / Travel with Points cash floor break-even.',
                  },
                ].map((card) => (
                  <button
                    key={card.kicker}
                    onClick={() => sendPromptText(card.text)}
                    style={{
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      color: 'var(--text)',
                      padding: '13px 15px',
                      borderRadius: 12,
                      textAlign: 'left',
                      boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                    }}
                  >
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--accent)', marginBottom: 4 }}>
                      {card.kicker}
                    </div>
                    <div style={{ fontSize: '0.84rem', lineHeight: 1.42, color: 'var(--text)' }}>{card.text}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div style={{ maxWidth: 880, width: '100%', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
              {messages.map((m, idx) => {
                const isLast = idx === messages.length - 1;
                if (m.role === 'user') {
                  return (
                    <div
                      key={m.id}
                      style={{
                        alignSelf: 'flex-end',
                        maxWidth: '78%',
                        background: 'var(--accent)',
                        borderRadius: '14px 14px 4px 14px',
                        padding: '12px 16px',
                        color: '#ffffff',
                        whiteSpace: 'pre-wrap',
                        lineHeight: 1.52,
                        fontSize: '0.92rem',
                      }}
                    >
                      {m.content}
                    </div>
                  );
                }

                const { text: cleanText, questions } = parseAssistantMessage(m.content);
                const toolCalls = Array.isArray(m.toolCalls) ? m.toolCalls : [];

                return (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: 'flex-start',
                      width: '100%',
                      background: 'var(--surface)',
                      border: '1px solid var(--border)',
                      borderRadius: '14px 14px 14px 4px',
                      padding: '14px 18px',
                      color: 'var(--text)',
                      boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
                    }}
                  >
                    {(toolCalls.length > 0 || m.model) && (
                      <details className="activity-box">
                        <summary>
                          <span>
                            Agent activity ({toolCalls.length} tool step{toolCalls.length === 1 ? '' : 's'})
                          </span>
                          {m.model && (
                            <span style={{ fontFamily: 'var(--mono)', fontSize: '0.7rem', color: 'var(--muted)' }}>
                              {m.model}
                            </span>
                          )}
                        </summary>
                        {toolCalls.length > 0 && (
                          <ul className="activity-list">
                            {toolCalls.map((tc, ti) => (
                              <li key={ti}>
                                {tc.ok === false ? '[warn] ' : ''}
                                {tc.summary || tc.name}
                                {tc.durationMs ? ` (${(tc.durationMs / 1000).toFixed(1)}s)` : ''}
                              </li>
                            ))}
                          </ul>
                        )}
                      </details>
                    )}

                    {renderMarkdown(cleanText)}

                    {/* Interactive Clarifying Questions Card on Latest Message */}
                    {isLast && !sending && questions.length > 0 && (
                      <div className="questions-card">
                        <div className="questions-header">Clarifying Questions &mdash; Select or type your details</div>
                        {questions.map((q, qi) => {
                          const qKey = `${m.id}_${q.id || qi}`;
                          const sel = questionSelections[qKey] || { selected: [], custom: '' };
                          const opts = Array.isArray(q.options) ? q.options : [];
                          const showCustom = q.allowCustomText !== false || opts.length === 0;
                          return (
                            <div className="q-block" key={qKey}>
                              <div className="q-label">
                                {qi + 1}. {q.question}
                              </div>
                              {opts.length > 0 && (
                                <div className="q-options">
                                  {opts.map((opt) => (
                                    <button
                                      key={opt}
                                      type="button"
                                      className={`q-chip ${sel.selected.includes(opt) ? 'selected' : ''}`}
                                      onClick={() => toggleQuestionChip(qKey, opt, Boolean(q.multiSelect))}
                                    >
                                      {opt}
                                    </button>
                                  ))}
                                </div>
                              )}
                              {showCustom && (
                                <input
                                  className="q-custom-input"
                                  value={sel.custom}
                                  onChange={(e) => updateQuestionCustom(qKey, e.target.value)}
                                  placeholder={opts.length ? 'Optional details or custom answer...' : 'Type your answer...'}
                                />
                              )}
                            </div>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() => submitClarifyingAnswers(questions, m.id)}
                          style={{
                            padding: '8px 14px',
                            borderRadius: 8,
                            border: 'none',
                            background: 'var(--accent)',
                            color: '#ffffff',
                            fontWeight: 600,
                            fontSize: '0.82rem',
                          }}
                        >
                          Send Answers to Agent
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Live Streaming Working Indicator + Step Trace + Stop Button */}
              {sending && (
                <div
                  style={{
                    background: 'var(--surface)',
                    border: '1px solid var(--border)',
                    borderRadius: 12,
                    padding: '12px 15px',
                    boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0, fontSize: '0.86rem', color: '#374151', fontWeight: 500 }}>
                      <div className="spinner" />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {liveStatus || 'Researching routes, policies & running calculations...'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleStopGeneration}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '5px 11px',
                        borderRadius: 8,
                        border: '1px solid #fecaca',
                        background: 'var(--danger-soft)',
                        color: 'var(--danger)',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                        flexShrink: 0,
                      }}
                    >
                      <Square size={12} /> Stop
                    </button>
                  </div>
                  {liveSteps.length > 0 && (
                    <ul className="activity-list" style={{ marginTop: 8, paddingBottom: 0 }}>
                      {liveSteps.slice(-6).map((s, si) => (
                        <li key={si}>
                          {s.done ? '✓' : '…'} {s.summary || s.name}
                          {s.durationMs ? ` (${(s.durationMs / 1000).toFixed(1)}s)` : ''}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Multiline Composer with PDF / Image / File Attachment */}
        <div style={{ padding: '10px 24px 16px', background: 'var(--bg)' }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPromptText();
            }}
            style={{
              maxWidth: 880,
              margin: '0 auto',
              padding: '10px 14px',
              borderRadius: 14,
              border: '1px solid var(--border-strong)',
              background: 'var(--surface)',
              boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {chatFiles.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {chatFiles.map((f, idx) => (
                  <span className="file-chip" key={`${f.name}-${idx}`}>
                    <span>{f.name}</span>
                    <button
                      type="button"
                      onClick={() => setChatFiles((prev) => prev.filter((_, fi) => fi !== idx))}
                    >
                      &times;
                    </button>
                  </span>
                ))}
              </div>
            )}

            <textarea
              ref={promptTextareaRef}
              rows={1}
              value={promptInput}
              onChange={(e) => {
                setPromptInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 170)}px`;
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  sendPromptText();
                }
              }}
              placeholder="Ask about flight routes, verified ANA/JAL award seats, multi-bank transfers, caps, or attach a bank T&C PDF..."
              style={{
                width: '100%',
                padding: '4px 2px',
                border: 'none',
                outline: 'none',
                resize: 'none',
                background: 'transparent',
                color: 'var(--text)',
                fontSize: '0.93rem',
                lineHeight: 1.5,
                minHeight: 34,
                maxHeight: 170,
              }}
            />

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderTop: '1px solid #f1f2ec', paddingTop: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <input
                  ref={chatFileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,.html,.json"
                  onChange={handleChatFileSelect}
                  style={{ display: 'none' }}
                />
                <button
                  type="button"
                  onClick={() => chatFileInputRef.current?.click()}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--muted)',
                    fontSize: '0.8rem',
                    fontWeight: 500,
                    padding: '4px 7px',
                    borderRadius: 6,
                  }}
                >
                  <Paperclip size={14} /> Attach PDF / File
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLearnStatus('');
                    setShowLearnModal(true);
                  }}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'var(--muted)',
                    fontSize: '0.8rem',
                    fontWeight: 500,
                    padding: '4px 7px',
                  }}
                >
                  + Teach Card
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span style={{ fontSize: '0.73rem', color: 'var(--muted)' }}>Enter to send &middot; Shift+Enter newline</span>
                <button
                  type="submit"
                  disabled={sending || (!promptInput.trim() && chatFiles.length === 0)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '7px 15px',
                    borderRadius: 8,
                    border: 'none',
                    background: 'var(--accent)',
                    color: '#fff',
                    fontWeight: 600,
                    fontSize: '0.84rem',
                    opacity: sending || (!promptInput.trim() && chatFiles.length === 0) ? 0.5 : 1,
                  }}
                >
                  <Send size={14} /> Send
                </button>
              </div>
            </div>
          </form>
        </div>
      </main>

      {/* Slide-Over Agent Memory Explorer Drawer */}
      {showMemoryDrawer && (
        <div className="drawer-backdrop" onClick={(e) => e.target === e.currentTarget && setShowMemoryDrawer(false)}>
          <div className="drawer" role="dialog" aria-modal="true">
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: '1rem' }}>Agent Memory &amp; Verified Bank Policies</h3>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => {
                    setShowMemoryDrawer(false);
                    setLearnStatus('');
                    setShowLearnModal(true);
                  }}
                  style={{ padding: '5px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', fontSize: '0.78rem', fontWeight: 500 }}
                >
                  + Teach New Bank
                </button>
                <button onClick={() => setShowMemoryDrawer(false)} style={{ background: 'transparent', border: 'none', color: 'var(--muted)' }}>
                  <X size={20} />
                </button>
              </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '18px 20px' }}>
              {memoryBankDetail ? (
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
                    <button
                      type="button"
                      onClick={() => setMemoryBankDetail(null)}
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)', fontSize: '0.8rem', fontWeight: 500 }}
                    >
                      <ChevronLeft size={14} /> All Stored Banks
                    </button>
                    <span style={{ fontSize: '0.75rem', fontFamily: 'var(--mono)', color: 'var(--muted)' }}>
                      {memoryBankDetail.referenceFile}
                    </span>
                  </div>
                  {renderMarkdown(memoryBankDetail.markdown)}
                </div>
              ) : (
                <div>
                  <div className="stat-grid">
                    <div className="stat-card">
                      <div className="stat-val">{memoryOverview?.banks?.length || 3}</div>
                      <div className="stat-lbl">Stored Banks</div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-val">
                        {(memoryOverview?.banks || []).reduce((acc, b) => acc + (b.cardsCount || 0), 0)}
                      </div>
                      <div className="stat-lbl">Credit Cards</div>
                    </div>
                    <div className="stat-card">
                      <div className="stat-val">{memoryOverview?.partnersCount || 33}</div>
                      <div className="stat-lbl">
                        {memoryOverview?.airlinesCount || 23} Air &middot; {memoryOverview?.hotelsCount || 10} Hotel
                      </div>
                    </div>
                  </div>

                  <div style={{ marginBottom: 14 }}>
                    <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.8rem', fontWeight: 600, marginBottom: 6 }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                        <Search size={13} /> Quick Partner Ratio Lookup Across All Banks
                      </span>
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontWeight: 500, fontSize: '0.76rem', color: 'var(--muted)', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={partnerSearch2027}
                          onChange={(e) => setPartnerSearch2027(e.target.checked)}
                        />
                        2027 M4B rules
                      </label>
                    </label>
                    <input
                      value={partnerSearch}
                      onChange={(e) => setPartnerSearch(e.target.value)}
                      placeholder="Search e.g. Aeroplan, Accor, Avios, KrisFlyer, JAL, Miles & More, Flying Blue..."
                      style={{ width: '100%', padding: '8px 11px', borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--surface)', fontSize: '0.86rem' }}
                    />
                  </div>

                  {partnerResults?.matches?.length > 0 && (
                    <div style={{ marginBottom: 16 }}>
                      {partnerResults.matches.slice(0, 4).map((p) => (
                        <div key={p.partnerId} style={{ marginBottom: 12, border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden' }}>
                          <div style={{ padding: '8px 12px', background: 'var(--surface-2)', fontWeight: 600, fontSize: '0.84rem', display: 'flex', justifyContent: 'space-between' }}>
                            <span>{p.partnerName}</span>
                            <span style={{ color: 'var(--muted)', fontWeight: 500, fontSize: '0.76rem' }}>{p.alliance || p.type}</span>
                          </div>
                          {p.arbitrageAlert && (
                            <div style={{ padding: '7px 12px', background: 'var(--accent-soft)', color: 'var(--accent-soft-text)', fontSize: '0.78rem', fontWeight: 500 }}>
                              {p.arbitrageAlert}
                            </div>
                          )}
                          <div className="markdown-body" style={{ padding: 0 }}>
                            <table>
                              <thead>
                                <tr>
                                  <th>Bank</th>
                                  <th>Card</th>
                                  <th>Ratio</th>
                                  <th>Floor/Mi</th>
                                  <th>TAT</th>
                                </tr>
                              </thead>
                              <tbody>
                                {p.routes.map((r, ri) => (
                                  <tr key={ri}>
                                    <td>{r.bank}</td>
                                    <td>{r.card}</td>
                                    <td><strong>{r.ratio}</strong></td>
                                    <td>₹{r.floorCostPerMileInr}</td>
                                    <td>{r.tat}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div style={{ fontSize: '0.73rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--muted)', margin: '14px 0 8px' }}>
                    Assimilated Bank Policies (Click to inspect full rules)
                  </div>
                  {(memoryOverview?.banks || []).map((b) => (
                    <div className="bank-card" key={b.id} onClick={() => openMemoryBank(b.id)}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                        <strong style={{ fontSize: '0.9rem' }}>{b.name}</strong>
                        <span style={{ fontSize: '0.74rem', background: 'var(--accent-soft)', color: 'var(--accent-soft-text)', padding: '2px 8px', borderRadius: 999, fontWeight: 600 }}>
                          {b.cardsCount} cards &middot; {b.partnersCount} partners
                        </span>
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--muted)', display: 'flex', gap: 12 }}>
                        <span>
                          <strong>Capping:</strong>{' '}
                          {b.capCycle === 'calendar_year'
                            ? 'Annual (Jan–Dec)'
                            : b.capCycle === 'calendar_month'
                              ? 'Monthly'
                              : b.capCycle === 'none'
                                ? 'No Transfer Cap'
                                : b.capCycle}
                        </span>
                        <span>
                          <strong>Groups:</strong> {b.hasPartnerGroups ? 'Group A / B' : 'Flat'}
                        </span>
                      </div>
                    </div>
                  ))}

                  {learnedCards.length > 0 && (
                    <>
                      <div style={{ fontSize: '0.73rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, color: 'var(--muted)', margin: '16px 0 8px' }}>
                        Your Taught Cards ({learnedCards.length})
                      </div>
                      {learnedCards.map((c) => (
                        <div
                          key={c.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '10px 12px',
                            border: '1px solid var(--border)',
                            borderRadius: 10,
                            marginBottom: 8,
                          }}
                        >
                          <div style={{ cursor: 'pointer', flex: 1 }} onClick={() => openMemoryBank(c.id)}>
                            <strong style={{ fontSize: '0.86rem' }}>{c.bankName} — {c.cardName}</strong>
                            {c.sourceUrl && <div style={{ fontSize: '0.75rem', color: 'var(--muted)' }}>{c.sourceUrl}</div>}
                          </div>
                          <button
                            onClick={() => handleDeleteLearnedCard(c.id)}
                            style={{ background: 'transparent', border: 'none', color: 'var(--danger)', padding: 4 }}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ))}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Teach Agent New Card / Bank Modal */}
      {showLearnModal && (
        <div
          onClick={(e) => e.target === e.currentTarget && setShowLearnModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.35)',
            display: 'grid',
            placeItems: 'center',
            padding: 20,
            zIndex: 60,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 590,
              maxHeight: '90vh',
              overflowY: 'auto',
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 14,
              padding: 22,
              boxShadow: '0 12px 32px rgba(0,0,0,0.14)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, color: 'var(--text)' }}>Teach Agent a New Credit Card or Bank</h3>
              <button onClick={() => setShowLearnModal(false)} style={{ background: 'transparent', border: 'none', color: 'var(--muted)' }}>
                <X size={20} />
              </button>
            </div>
            <p style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: 0, marginBottom: 14, lineHeight: 1.5 }}>
              Provide URLs, official T&amp;C PDFs, screenshots, or pasted terms. MilesPilot compiles them into structured partner ratios &amp; caps directly inside its deterministic optimizer.
            </p>
            <form onSubmit={handleLearnSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
              <div style={{ display: 'flex', gap: 10 }}>
                <input
                  required
                  placeholder="Bank Name (e.g. Amex India, ICICI)"
                  value={learnBank}
                  onChange={(e) => setLearnBank(e.target.value)}
                  style={{ flex: 1, padding: 9, borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg)', color: 'var(--text)', fontSize: '0.86rem' }}
                />
                <input
                  required
                  placeholder="Card Name (e.g. Platinum Travel, EPM)"
                  value={learnCard}
                  onChange={(e) => setLearnCard(e.target.value)}
                  style={{ flex: 1, padding: 9, borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg)', color: 'var(--text)', fontSize: '0.86rem' }}
                />
              </div>

              <label style={{ fontSize: '0.8rem', color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <LinkIcon size={13} /> Transfer Partner / T&amp;C URL(s) — one per line
              </label>
              <textarea
                rows={2}
                placeholder={'https://example.com/transfer-partners\nhttps://example.com/official-tnc.pdf'}
                value={learnUrls}
                onChange={(e) => setLearnUrls(e.target.value)}
                style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg)', color: 'var(--text)', fontSize: '0.85rem' }}
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.8rem', color: '#374151', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={learnRecursive}
                  onChange={(e) => setLearnRecursive(e.target.checked)}
                />
                Recursively follow linked per-card transfer pages &amp; official T&amp;C PDFs (up to 4 linked docs)
              </label>

              <label style={{ fontSize: '0.8rem', color: 'var(--muted)', display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                <FileText size={13} /> Upload PDFs, Images, or Policy Files (up to 15 MB each)
              </label>
              <input
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.webp,.txt,.md,.csv,.html,.json"
                onChange={handleLearnFileSelect}
                style={{ color: 'var(--muted)', fontSize: '0.82rem' }}
              />
              {learnFiles.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {learnFiles.map((f, idx) => (
                    <span className="file-chip" key={`${f.name}-${idx}`}>
                      <span>{f.name}</span>
                      <button type="button" onClick={() => setLearnFiles((prev) => prev.filter((_, fi) => fi !== idx))}>
                        &times;
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <textarea
                rows={4}
                placeholder="Additional notes or pasted partner ratios, caps, TATs, and special rules (optional)..."
                value={learnDocText}
                onChange={(e) => setLearnDocText(e.target.value)}
                style={{ padding: 9, borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg)', color: 'var(--text)', fontSize: '0.85rem' }}
              />

              {learnStatus && (
                <div style={{ fontSize: '0.83rem', color: learnStatus.startsWith('Error') ? 'var(--danger)' : 'var(--success)', fontWeight: 500 }}>
                  {learnStatus}
                </div>
              )}

              <button
                type="submit"
                disabled={learnBusy}
                style={{ padding: '10px 16px', borderRadius: 8, border: 'none', background: 'var(--accent)', color: '#fff', fontWeight: 600 }}
              >
                {learnBusy ? 'Extracting & Compiling Policy...' : 'Learn & Save to Agent Memory'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Saved User Portfolio Profile Modal */}
      {showProfileModal && (
        <div
          onClick={(e) => e.target === e.currentTarget && setShowProfileModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.35)',
            display: 'grid',
            placeItems: 'center',
            padding: 20,
            zIndex: 60,
          }}
        >
          <div
            style={{
              width: '100%',
              maxWidth: 620,
              maxHeight: '90vh',
              overflowY: 'auto',
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 14,
              padding: 22,
              boxShadow: '0 12px 32px rgba(0,0,0,0.14)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>My Credit Cards &amp; Standing Preferences</h3>
              <button onClick={() => setShowProfileModal(false)} style={{ background: 'transparent', border: 'none', color: 'var(--muted)' }}>
                <X size={20} />
              </button>
            </div>
            <p style={{ fontSize: '0.82rem', color: 'var(--muted)', marginTop: 0, marginBottom: 14 }}>
              Save your portfolio once so MilesPilot automatically factors in your exact cards, point balances, used caps, and hardware preferences in every new chat.
            </p>
            <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: 4 }}>Home Airports</label>
                <input
                  value={profileHomeAirports}
                  onChange={(e) => setProfileHomeAirports(e.target.value)}
                  placeholder="e.g. DEL, BOM, BLR"
                  style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg)', fontSize: '0.86rem' }}
                />
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 600 }}>Credit Card Balances</label>
                  <button
                    type="button"
                    onClick={() =>
                      setProfileHoldings((prev) => [
                        ...prev,
                        { bank: 'Axis Bank', card: 'Magnus for Burgundy', points: 0, usedGroupA: 0, usedMonth: 0 },
                      ])
                    }
                    style={{ fontSize: '0.76rem', padding: '4px 9px', borderRadius: 7, border: '1px solid var(--border)', background: 'var(--surface)', fontWeight: 600, color: 'var(--accent)' }}
                  >
                    + Add Card
                  </button>
                </div>
                {profileHoldings.map((h, hi) => (
                  <div key={hi} style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr 0.9fr auto', gap: 6, marginBottom: 6, alignItems: 'center' }}>
                    <input
                      placeholder="Bank (Axis/HDFC/HSBC)"
                      value={h.bank}
                      onChange={(e) =>
                        setProfileHoldings((prev) => prev.map((x, i) => (i === hi ? { ...x, bank: e.target.value } : x)))
                      }
                      style={{ padding: 7, borderRadius: 7, border: '1px solid var(--border)', fontSize: '0.8rem' }}
                    />
                    <input
                      placeholder="Card (e.g. Infinia, M4B)"
                      value={h.card}
                      onChange={(e) =>
                        setProfileHoldings((prev) => prev.map((x, i) => (i === hi ? { ...x, card: e.target.value } : x)))
                      }
                      style={{ padding: 7, borderRadius: 7, border: '1px solid var(--border)', fontSize: '0.8rem' }}
                    />
                    <input
                      type="number"
                      placeholder="Points"
                      value={h.points}
                      onChange={(e) =>
                        setProfileHoldings((prev) => prev.map((x, i) => (i === hi ? { ...x, points: Number(e.target.value) } : x)))
                      }
                      style={{ padding: 7, borderRadius: 7, border: '1px solid var(--border)', fontSize: '0.8rem' }}
                    />
                    <button
                      type="button"
                      onClick={() => setProfileHoldings((prev) => prev.filter((_, i) => i !== hi))}
                      style={{ background: 'transparent', border: 'none', color: 'var(--danger)', padding: 4 }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: 4 }}>
                  Existing Airline / Hotel Loyalty Balances &amp; Account Notes
                </label>
                <textarea
                  rows={2}
                  value={profileLoyalty}
                  onChange={(e) => setProfileLoyalty(e.target.value)}
                  placeholder="e.g. 120K Air India Maharaja Club; JAL Mileage Bank account >60 days old"
                  style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg)', fontSize: '0.85rem' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: 4 }}>
                  Standing Travel Preferences
                </label>
                <textarea
                  rows={2}
                  value={profilePrefs}
                  onChange={(e) => setProfilePrefs(e.target.value)}
                  placeholder="e.g. Fully lie-flat Business Class only (avoid JAL 787-8 recliner); prefer nonstop; low fuel surcharges"
                  style={{ width: '100%', padding: 8, borderRadius: 8, border: '1px solid var(--border-strong)', background: 'var(--bg)', fontSize: '0.85rem' }}
                />
              </div>

              {profileStatus && (
                <div style={{ fontSize: '0.82rem', color: profileStatus.startsWith('Error') ? 'var(--danger)' : 'var(--success)', fontWeight: 500 }}>
                  {profileStatus}
                </div>
              )}

              <button
                type="submit"
                disabled={profileBusy}
                style={{ padding: '10px 16px', borderRadius: 8, border: 'none', background: 'var(--accent)', color: '#fff', fontWeight: 600 }}
              >
                {profileBusy ? 'Saving...' : 'Save Portfolio Profile'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
