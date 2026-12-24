import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Monitor,
  Smartphone,
  Send,
  ExternalLink,
  RefreshCw,
  Phone,
  Sparkles,
  Tag,
  Shield,
  Link2,
  CheckCircle2,
  Copy,
  ThumbsUp,
  ThumbsDown,
  Sliders,
} from 'lucide-react';
import { Layout } from '../components/Layout';
import { apiFetch, getStoredToken, QuickActionButton } from '../lib/api';
import { useSiteContext } from '../context/SiteContext';

interface SandboxMsg {
  id: string;
  kind: 'text' | 'lead_card' | 'hotline_card';
  role: 'visitor' | 'ai';
  text: string;
  streaming?: boolean;
  statusText?: string;
  citations?: Array<{ title: string; score?: number }>;
  feedback?: 'up' | 'down';
  phoneNumber?: string;
  serviceHours?: string;
  captureChannel?: 'inline_card' | 'quick_button';
}

const MODE_LABELS: Record<string, string> = {
  service: '专业客服模式',
  marketing: '营销留电模式',
  hybrid: '先答疑再留电',
};

function getSandboxVisitorUid(siteKey: string): string {
  const key = `omnidesk_vid_${siteKey}`;
  try {
    const existing = localStorage.getItem(key);
    if (existing && existing.length >= 8) return existing;
    const created = `vid_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
    localStorage.setItem(key, created);
    return created;
  } catch {
    return `vid_sb_${Date.now().toString(36)}`;
  }
}

function renderFormattedText(raw: string): React.ReactNode {
  const lines = raw.split('\n');
  return lines.map((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return <div key={idx} style={{ height: 6 }} />;
    const safeLine = line.replace(/(\d)\*{4}(\d)/g, '$1\uE000$2');
    const parts = safeLine.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g);
    const rendered = parts.map((p, i) => {
      if (p.startsWith('**') && p.endsWith('**') && p.length > 4) {
        return <strong key={i}>{p.slice(2, -2).replace(/\uE000/g, '****')}</strong>;
      }
      if (p.startsWith('`') && p.endsWith('`') && p.length > 2) {
        return (
          <code
            key={i}
            style={{
              background: '#F1F5F9',
              padding: '1px 5px',
              borderRadius: 5,
              fontSize: 12,
            }}
          >
            {p.slice(1, -1).replace(/\uE000/g, '****')}
          </code>
        );
      }
      return <React.Fragment key={i}>{p.replace(/\uE000/g, '****')}</React.Fragment>;
    });
    if (/^[-•*]\s+/.test(trimmed)) {
      return (
        <div key={idx} style={{ display: 'flex', gap: 6, marginBottom: 3 }}>
          <span style={{ opacity: 0.6 }}>•</span>
          <span>{rendered}</span>
        </div>
      );
    }
    return (
      <div key={idx} style={{ marginBottom: 3 }}>
        {rendered}
      </div>
    );
  });
}

function QuickActionIcon({ icon }: { icon: string }) {
  if (icon === 'phone') return <Phone size={12} />;
  if (icon === 'tag') return <Tag size={12} />;
  if (icon === 'shield') return <Shield size={12} />;
  if (icon === 'link') return <Link2 size={12} />;
  return <Sparkles size={12} />;
}

export function SandboxPage() {
  const navigate = useNavigate();
  const { sites, selectedSiteId, setSelectedSiteId } = useSiteContext();
  const [siteId, setSiteId] = useState(selectedSiteId !== 'all' ? selectedSiteId : '');
  const [viewport, setViewport] = useState<'desktop' | 'mobile'>('desktop');
  const [routeIdx, setRouteIdx] = useState(0);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [leadCaptured, setLeadCaptured] = useState(false);
  const [leadSubmittedPhone, setLeadSubmittedPhone] = useState('');
  const [messages, setMessages] = useState<SandboxMsg[]>([]);
  const [followups, setFollowups] = useState<string[]>([]);
  const [logs, setLogs] = useState<Array<{ ts: string; event: string; detail: string }>>([]);
  const [toast, setToast] = useState('');

  // Inline lead form inputs
  const [leadPhone, setLeadPhone] = useState('');
  const [leadName, setLeadName] = useState('');
  const [leadWechat, setLeadWechat] = useState('');
  const [leadCustomFields, setLeadCustomFields] = useState<Record<string, string>>({});
  const [leadError, setLeadError] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);

  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2000);
  };

  useEffect(() => {
    if (selectedSiteId !== 'all') {
      setSiteId(selectedSiteId);
    }
  }, [selectedSiteId]);

  const activeSite = sites.find((s) => s.id === siteId) || sites[0];
  const currentRoute = activeSite?.routes?.[routeIdx] || { path: '/', title: activeSite?.name || '' };
  const mc = activeSite?.marketingConfig;
  const chatMode = activeSite?.chatMode || 'hybrid';
  const personaName = mc?.personaName || activeSite?.brandTitle || '专属顾问';
  const personaTitle = mc?.personaTitle || '在线顾问';
  const valueHook = mc?.valueHook || '免费 1 对 1 专业诊断';
  const slaText = mc?.slaText || '10 分钟内专属专家回电';
  const quickActions = (mc?.quickActions || []).filter((a) => a.enabled !== false);
  const showCitations = mc?.showCitations ?? chatMode !== 'marketing';

  const pushLog = (event: string, detail: string) => {
    const ts = new Date().toTimeString().slice(0, 8);
    setLogs((prev) => [{ ts, event, detail }, ...prev].slice(0, 12));
  };

  const resetSession = (site = activeSite) => {
    setConversationId(undefined);
    setLeadCaptured(false);
    setLeadSubmittedPhone('');
    setLeadPhone('');
    setLeadName('');
    setLeadWechat('');
    setLeadCustomFields({});
    setLeadError('');
    setMessages([]);
    setFollowups([]);
    if (site) {
      pushLog(
        'SESSION_READY',
        `site=${site.siteKey} · mode=${site.chatMode || 'hybrid'} · persona=${site.marketingConfig?.personaName || site.brandTitle}`,
      );
    }
  };

  useEffect(() => {
    if (activeSite) {
      setRouteIdx(0);
      resetSession(activeSite);
    }
  }, [activeSite?.id]);

  useEffect(() => {
    if (chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, followups]);

  const openLeadCard = (channel: 'inline_card' | 'quick_button') => {
    if (leadCaptured) {
      setMessages((prev) => [
        ...prev,
        {
          id: `already_${Date.now()}`,
          kind: 'text',
          role: 'ai',
          text: `我已经记下您的联系方式（${leadSubmittedPhone || '已登记'}）了，${personaTitle}正在为您安排回电，无需重复提交。`,
        },
      ]);
      return;
    }
    setMessages((prev) => {
      if (prev[prev.length - 1]?.kind === 'lead_card') return prev;
      return [
        ...prev,
        {
          id: `lead_${Date.now()}`,
          kind: 'lead_card',
          role: 'ai',
          text: '',
          captureChannel: channel,
        },
      ];
    });
    pushLog('LEAD_CARD_OPENED', `channel=${channel}`);
  };

  const handleQuickAction = (act: QuickActionButton) => {
    if (act.actionType === 'instant_reply') {
      if (act.phoneNumber) {
        setMessages((prev) => [
          ...prev,
          {
            id: `hotline_${Date.now()}`,
            kind: 'hotline_card',
            role: 'ai',
            text: act.payload,
            phoneNumber: act.phoneNumber,
            serviceHours: act.serviceHours,
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            id: `inst_${Date.now()}`,
            kind: 'text',
            role: 'ai',
            text: act.payload || '您好，请问有什么可以帮您？',
          },
        ]);
      }
      pushLog('QUICK_ACTION_INSTANT', `${act.label} (0ms 前端秒回)`);
      return;
    }
    if (act.actionType === 'open_lead_card') {
      openLeadCard('quick_button');
      return;
    }
    if (act.actionType === 'open_link') {
      if (/^(https?:\/\/|tel:|mailto:)/i.test(act.payload)) {
        window.open(act.payload, '_blank', 'noopener,noreferrer');
      }
      return;
    }
    void handleSend(act.payload || act.label);
  };

  const handleSubmitLead = async (channel: 'inline_card' | 'quick_button') => {
    if (!activeSite) return;
    const digits = leadPhone.replace(/[\s\-+]/g, '').replace(/^86/, '');
    const wx = leadWechat.trim();
    if (!/^1[3-9]\d{9}$/.test(digits) && !wx) {
      setLeadError('请输入正确的 11 位中国大陆手机号');
      return;
    }
    const customDefs = mc?.leadFormConfig?.customFields || [];
    for (const cf of customDefs) {
      if (cf.required && !String(leadCustomFields[cf.key] || '').trim()) {
        setLeadError(`请填写「${cf.label || cf.key}」`);
        return;
      }
    }
    setLeadError('');
    setLeadSubmitting(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        maskedPhone: string;
        confirmText: string;
        lead: { id: string; submitCount: number };
      }>('/api/v1/widget/lead', {
        method: 'POST',
        body: JSON.stringify({
          siteKey: activeSite.siteKey,
          conversationId,
          visitorUid: getSandboxVisitorUid(activeSite.siteKey),
          phone: digits || undefined,
          wechat: wx || undefined,
          name: leadName.trim() || undefined,
          customFields: Object.keys(leadCustomFields).length > 0 ? leadCustomFields : undefined,
          sourceUrl: `https://${activeSite.domain}${currentRoute.path}`,
          captureChannel: channel,
        }),
      });
      setLeadCaptured(true);
      setLeadSubmittedPhone(res.maskedPhone || digits);
      setMessages((prev) => [
        ...prev,
        {
          id: `lead_ok_${Date.now()}`,
          kind: 'text',
          role: 'ai',
          text: res.confirmText,
        },
      ]);
      pushLog('LEAD_CAPTURED', `phone=${res.maskedPhone} · submitCount=${res.lead.submitCount}`);
      showToast('线索已入库并触发 AI 结构化清洗，可在「线索管理」查看');
    } catch (err) {
      setLeadError(err instanceof Error ? err.message : '提交失败，请重试');
    } finally {
      setLeadSubmitting(false);
    }
  };

  const handleSend = async (overrideText?: string) => {
    const msg = (overrideText ?? input).trim();
    if (!msg || !activeSite || sending) return;

    setSending(true);
    setInput('');
    setFollowups([]);

    const userMsgId = `u_${Date.now()}`;
    const aiMsgId = `a_${Date.now() + 1}`;

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, kind: 'text', role: 'visitor', text: msg },
      {
        id: aiMsgId,
        kind: 'text',
        role: 'ai',
        text: '',
        streaming: true,
        statusText: `${personaName}正在输入…`,
      },
    ]);
    pushLog('USER_MESSAGE', `${activeSite.shortName}${currentRoute.path} -> "${msg.slice(0, 28)}"`);

    const payload = {
      siteKey: activeSite.siteKey,
      message: msg,
      conversationId,
      visitorUid: getSandboxVisitorUid(activeSite.siteKey),
      visitorName: `体验访客 (${activeSite.shortName})`,
      visitorEmail: 'guest@visitor.local',
      externalUserId: activeSite.hmacEnabled ? 'usr_sandbox_verified' : undefined,
      currentUrl: `https://${activeSite.domain}${currentRoute.path}`,
    };

    const finalize = (done: Record<string, unknown>) => {
      setSending(false);
      const nextConvId = typeof done.conversationId === 'string' ? done.conversationId : conversationId;
      if (nextConvId) setConversationId(nextConvId);

      const replyText = typeof done.reply === 'string' ? done.reply : '';
      const citations = Array.isArray(done.citations)
        ? (done.citations as Array<{ title: string; score?: number }>)
        : [];
      const nextLeadCaptured = Boolean(done.leadCaptured || leadCaptured);
      if (done.leadCaptured) {
        setLeadCaptured(true);
        const dl = done.detectedLead as { phone?: string; wechat?: string } | null;
        if (dl?.phone) {
          setLeadSubmittedPhone(`${dl.phone.slice(0, 3)}****${dl.phone.slice(-4)}`);
        } else if (dl?.wechat) {
          setLeadSubmittedPhone(dl.wechat);
        }
      }

      setMessages((prev) => {
        const updated = prev.map((m) =>
          m.id === aiMsgId
            ? {
                ...m,
                text: replyText || m.text || '您好，请问还有什么可以帮您？',
                streaming: false,
                citations,
              }
            : m,
        );
        if (done.showLeadCard && !nextLeadCaptured) {
          updated.push({
            id: `lead_${Date.now()}`,
            kind: 'lead_card',
            role: 'ai',
            text: '',
            captureChannel: 'inline_card',
          });
        }
        return updated;
      });

      setFollowups(Array.isArray(done.followups) ? (done.followups as string[]) : []);

      const confPct =
        typeof done.confidence === 'number' ? `${Math.round(done.confidence * 100)}%` : '--';
      const promptInfo = done.promptName
        ? ` · prompt=${String(done.promptName)}${done.promptVersion ? `(v${String(done.promptVersion)})` : ''}`
        : '';
      const kbInfo =
        typeof done.kbHitCount === 'number' ? ` · kbHits=${done.kbHitCount}` : '';
      pushLog(
        done.leadCaptured
          ? 'LEAD_AUTO_CAPTURED'
          : done.handoff
            ? 'HANDOFF_NOTED'
            : 'AI_STREAM_DONE',
        `engine=${String(done.engineMode || 'hybrid')} · conf=${confPct}${kbInfo}${promptInfo}${
          done.handoffReason ? ` · 后台备注：${String(done.handoffReason)}` : ''
        }`,
      );
    };

    try {
      const adminToken = getStoredToken();
      const resp = await fetch('/api/v1/widget/chat/stream', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          ...(adminToken ? { Authorization: `Bearer ${adminToken}` } : {}),
        },
        body: JSON.stringify(payload),
      });

      if (resp.status === 403 || resp.status === 429 || resp.status === 400) {
        const errBody = (await resp.json().catch(() => ({}))) as { message?: string };
        const msg =
          errBody.message ||
          (resp.status === 429
            ? '发送过于频繁，请稍后再试'
            : '该站点当前已暂停服务或被来源策略拦截，请前往「站点接入」检查状态');
        pushLog(`HTTP_${resp.status}`, msg);
        finalize({ reply: msg });
        return;
      }

      if (!resp.ok || !resp.body) {
        const fallback = await apiFetch<Record<string, unknown>>('/api/v1/widget/chat', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        finalize(fallback);
        return;
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buf = '';
      let gotDone = false;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx = buf.indexOf('\n\n');
        while (idx !== -1) {
          const block = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 2);
          idx = buf.indexOf('\n\n');
          if (!block) continue;

          let ev = 'message';
          const dataLines: string[] = [];
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) ev = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim());
          }
          if (!dataLines.length) continue;
          try {
            const obj = JSON.parse(dataLines.join('\n')) as Record<string, unknown>;
            if (ev === 'meta' && typeof obj.conversationId === 'string') {
              setConversationId(obj.conversationId);
            } else if (ev === 'status') {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === aiMsgId ? { ...m, statusText: String(obj.text || `${personaName}正在输入…`) } : m,
                ),
              );
            } else if (ev === 'delta') {
              const piece = String(obj.text || '');
              if (piece) {
                setMessages((prev) =>
                  prev.map((m) => (m.id === aiMsgId ? { ...m, text: m.text + piece } : m)),
                );
              }
            } else if (ev === 'done') {
              gotDone = true;
              finalize(obj);
            }
          } catch {
            // ignore malformed sse frame
          }
        }
      }
      if (!gotDone) {
        finalize({});
      }
    } catch {
      finalize({
        reply: '网络稍微有点波动，您可以再发一次，或点击下方快捷按钮直接联系我们。',
      });
    }
  };

  const handleFeedback = async (msgId: string, helpful: boolean) => {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, feedback: helpful ? 'up' : 'down' } : m)),
    );
    if (!activeSite || !conversationId) return;
    try {
      await fetch('/api/v1/widget/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          siteKey: activeSite.siteKey,
          conversationId,
          helpful,
        }),
      });
      pushLog('VISITOR_FEEDBACK', helpful ? '访客点击 👍 有帮助' : '访客点击 👎 需改进');
    } catch {
      // ignore
    }
  };

  return (
    <Layout
      fullHeight
      toolbarActions={
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="seg-tabs">
            {sites.map((s) => (
              <button
                key={s.id}
                type="button"
                className={`seg-tab ${activeSite?.id === s.id ? 'on' : ''}`}
                onClick={() => {
                  setSiteId(s.id);
                  setSelectedSiteId(s.id);
                }}
              >
                {s.shortName}
              </button>
            ))}
          </div>
          <div className="seg-tabs">
            <button
              type="button"
              className={`seg-tab ${viewport === 'desktop' ? 'on' : ''}`}
              onClick={() => setViewport('desktop')}
            >
              <Monitor size={13} style={{ verticalAlign: -2 }} /> 桌面
            </button>
            <button
              type="button"
              className={`seg-tab ${viewport === 'mobile' ? 'on' : ''}`}
              onClick={() => setViewport('mobile')}
            >
              <Smartphone size={13} style={{ verticalAlign: -2 }} /> 移动
            </button>
          </div>
        </div>
      }
    >
      {!activeSite && (
        <section className="panel">
          <div className="panel-body" style={{ textAlign: 'center', padding: '48px 24px', color: 'var(--color-sub)' }}>
            <div style={{ fontWeight: 600, fontSize: 14.5, color: 'var(--color-ink)', marginBottom: 8 }}>
              请先在「站点接入」创建业务站点
            </div>
            <button type="button" className="btn btn-primary" onClick={() => navigate('/sites')}>
              前往站点接入
            </button>
          </div>
        </section>
      )}

      {activeSite && (
        <div className="sandbox-grid">
          {/* Left: High-Fidelity Zero-Jargon Customer Chat Stage */}
          <section className="host-stage">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                {activeSite.routes.map((rt, idx) => (
                  <button
                    key={rt.path}
                    type="button"
                    className={`btn btn-sm ${routeIdx === idx ? 'btn-soft' : ''}`}
                    onClick={() => {
                      setRouteIdx(idx);
                      pushLog('SPA_CONTEXT_SYNC', `url=https://${activeSite.domain}${rt.path}`);
                    }}
                  >
                    {rt.path}
                  </button>
                ))}
                <span className="badge badge-blue">{MODE_LABELS[chatMode] || '先答疑再留电'}</span>
                {activeSite.status === 'paused' && (
                  <span className="badge badge-amber">站点已暂停 · 恢复上线后可对话</span>
                )}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <a
                  href={`/widget/preview.html?siteKey=${encodeURIComponent(activeSite.siteKey)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-soft btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  <ExternalLink size={13} /> 新窗口悬浮体验
                </a>
                {conversationId && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => navigate(`/inbox?id=${conversationId}`)}
                  >
                    在工作台查看
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => resetSession(activeSite)}
                >
                  <RefreshCw size={13} /> 新对话
                </button>
              </div>
            </div>

            <div
              className={`host-frame ${viewport}`}
              style={{
                borderRadius: 18,
                overflow: 'hidden',
                boxShadow: '0 16px 40px rgba(15, 23, 42, 0.1)',
                border: '1px solid rgba(15, 23, 42, 0.08)',
              }}
            >
              {/* Brand Hero Header (Matches Real Widget) */}
              <div
                style={{
                  padding: '14px 18px',
                  background: `linear-gradient(135deg, ${activeSite.themeColor} 0%, #09359A 100%)`,
                  color: '#fff',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexShrink: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
                  <div
                    style={{
                      width: 38,
                      height: 38,
                      borderRadius: 12,
                      background: 'rgba(255,255,255,0.18)',
                      border: '1px solid rgba(255,255,255,0.28)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: 15,
                      position: 'relative',
                    }}
                  >
                    {personaName.slice(0, 1)}
                    <span
                      style={{
                        position: 'absolute',
                        right: -2,
                        bottom: -2,
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        background: '#22C55E',
                        border: '2px solid #09359A',
                      }}
                    />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14, lineHeight: 1.3 }}>
                      {personaName} · {personaTitle}
                    </div>
                    <div style={{ fontSize: 11.5, opacity: 0.88 }}>
                      在线 · 通常几秒内回复
                    </div>
                  </div>
                </div>
                <span
                  style={{
                    fontSize: 11,
                    background: 'rgba(255,255,255,0.18)',
                    padding: '4px 10px',
                    borderRadius: 999,
                    whiteSpace: 'nowrap',
                    flexShrink: 0,
                  }}
                >
                  {leadCaptured ? '已预约回电' : '客户前台视角'}
                </span>
              </div>

              {/* Chat Body */}
              <div
                ref={chatScrollRef}
                style={{
                  flex: 1,
                  minHeight: 0,
                  overflowY: 'auto',
                  padding: '16px 16px 14px',
                  background: '#F8FAFC',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                {/* Zero-Void Welcome Card */}
                <div
                  style={{
                    background: '#fff',
                    border: '1px solid rgba(15, 23, 42, 0.06)',
                    borderRadius: 15,
                    padding: '14px 16px',
                    boxShadow: '0 2px 10px rgba(15, 23, 42, 0.03)',
                  }}
                >
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 11,
                      fontWeight: 600,
                      color: activeSite.themeColor,
                      background: 'rgba(15, 98, 254, 0.08)',
                      padding: '3px 9px',
                      borderRadius: 999,
                      marginBottom: 8,
                    }}
                  >
                    <Sparkles size={11} />
                    {chatMode === 'service' ? `${personaName} · ${personaTitle}` : `${personaName} · ${valueHook}`}
                  </div>
                  <div style={{ fontSize: 13.5, lineHeight: 1.65, color: '#1F2937' }}>
                    {activeSite.welcome}
                  </div>
                  {messages.length === 0 && activeSite.quickPrompts.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: 12 }}>
                      {activeSite.quickPrompts.slice(0, 4).map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => void handleSend(q)}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '9px 12px',
                            borderRadius: 11,
                            border: '1px solid #E5E7EB',
                            background: '#F8FAFC',
                            color: '#1F2937',
                            fontSize: 13,
                            cursor: 'pointer',
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <span>{q}</span>
                          <span style={{ color: '#94A3B8' }}>›</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Messages */}
                {messages.map((m) => {
                  if (m.kind === 'hotline_card') {
                    return (
                      <div
                        key={m.id}
                        style={{
                          alignSelf: 'flex-start',
                          maxWidth: 340,
                          width: '100%',
                          background: '#fff',
                          border: `1px solid ${activeSite.themeColor}38`,
                          borderRadius: 15,
                          padding: '14px 15px',
                          boxShadow: '0 4px 14px rgba(15, 23, 42, 0.04)',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            fontSize: 11.5,
                            fontWeight: 600,
                            color: activeSite.themeColor,
                            marginBottom: 6,
                          }}
                        >
                          <Phone size={12} /> 官方咨询热线
                          {m.serviceHours && (
                            <span style={{ marginLeft: 'auto', color: '#64748B', fontWeight: 500 }}>
                              {m.serviceHours}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 21, fontWeight: 800, color: '#0F172A', marginBottom: 4 }}>
                          {m.phoneNumber}
                        </div>
                        <div style={{ fontSize: 12.5, color: '#64748B', marginBottom: 10, lineHeight: 1.5 }}>
                          {m.text}
                        </div>
                        <div style={{ display: 'flex', gap: 8 }}>
                          <a
                            href={`tel:${(m.phoneNumber || '').replace(/\s+/g, '')}`}
                            className="btn btn-primary btn-sm"
                            style={{ flex: 1, justifyContent: 'center', textDecoration: 'none' }}
                          >
                            <Phone size={12} /> 一键拨打
                          </a>
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => {
                              navigator.clipboard?.writeText(m.phoneNumber || '');
                              showToast('已复制咨询电话');
                            }}
                          >
                            <Copy size={12} /> 复制号码
                          </button>
                        </div>
                      </div>
                    );
                  }

                  if (m.kind === 'lead_card') {
                    const lf = mc?.leadFormConfig;
                    return (
                      <div
                        key={m.id}
                        style={{
                          alignSelf: 'flex-start',
                          maxWidth: 350,
                          width: '100%',
                          background: leadCaptured ? '#F0FDF4' : '#fff',
                          border: leadCaptured
                            ? '1px solid #86EFAC'
                            : `1px solid ${activeSite.themeColor}40`,
                          borderRadius: 15,
                          padding: '14px 15px',
                          boxShadow: '0 6px 18px rgba(15, 23, 42, 0.05)',
                        }}
                      >
                        {leadCaptured ? (
                          <div>
                            <div
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 6,
                                fontSize: 13.5,
                                fontWeight: 700,
                                color: '#15803D',
                                marginBottom: 4,
                              }}
                            >
                              <CheckCircle2 size={15} /> 已收到您的预约信息
                            </div>
                            <div style={{ fontSize: 12.5, color: '#166534', lineHeight: 1.55 }}>
                              联系方式：<strong>{leadSubmittedPhone || '已登记'}</strong>
                              <br />
                              {personaTitle}将在 <strong>{slaText}</strong> 与您联系，为您提供{valueHook}。
                            </div>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <div style={{ fontSize: 13.5, fontWeight: 700, color: '#0F172A' }}>
                              {lf?.title || '留下您的手机号，安排专家免费沟通'}
                            </div>
                            <div style={{ fontSize: 12, color: '#64748B' }}>
                              {lf?.subtitle || slaText}
                            </div>
                            <input
                              className="input"
                              type="tel"
                              placeholder={lf?.phonePlaceholder || '请输入 11 位手机号'}
                              value={leadPhone}
                              onChange={(e) => setLeadPhone(e.target.value)}
                            />
                            {lf?.askName !== false && (
                              <input
                                className="input"
                                placeholder="怎么称呼您？（选填，如：张先生/李女士）"
                                value={leadName}
                                onChange={(e) => setLeadName(e.target.value)}
                              />
                            )}
                            {lf?.askWechat && (
                              <input
                                className="input"
                                placeholder="微信号（选填，同手机号可填「同微」）"
                                value={leadWechat}
                                onChange={(e) => setLeadWechat(e.target.value)}
                              />
                            )}
                            {(lf?.customFields || []).map((cf) =>
                              cf.type === 'select' && cf.options && cf.options.length > 0 ? (
                                <select
                                  key={cf.key}
                                  className="select"
                                  value={leadCustomFields[cf.key] || ''}
                                  onChange={(e) =>
                                    setLeadCustomFields((prev) => ({ ...prev, [cf.key]: e.target.value }))
                                  }
                                >
                                  <option value="">
                                    {cf.placeholder || `${cf.label}${cf.required ? '（必填）' : '（选填）'}`}
                                  </option>
                                  {cf.options.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              ) : cf.type === 'textarea' ? (
                                <textarea
                                  key={cf.key}
                                  className="textarea"
                                  rows={2}
                                  placeholder={cf.placeholder || `${cf.label}${cf.required ? '（必填）' : '（选填）'}`}
                                  value={leadCustomFields[cf.key] || ''}
                                  onChange={(e) =>
                                    setLeadCustomFields((prev) => ({ ...prev, [cf.key]: e.target.value }))
                                  }
                                />
                              ) : (
                                <input
                                  key={cf.key}
                                  className="input"
                                  type={cf.type === 'number' ? 'number' : 'text'}
                                  placeholder={cf.placeholder || `${cf.label}${cf.required ? '（必填）' : '（选填）'}`}
                                  value={leadCustomFields[cf.key] || ''}
                                  onChange={(e) =>
                                    setLeadCustomFields((prev) => ({ ...prev, [cf.key]: e.target.value }))
                                  }
                                />
                              ),
                            )}
                            {leadError && (
                              <div style={{ fontSize: 11.5, color: '#DC2626' }}>{leadError}</div>
                            )}
                            <button
                              type="button"
                              className="btn btn-primary"
                              style={{ width: '100%', justifyContent: 'center' }}
                              disabled={leadSubmitting}
                              onClick={() => void handleSubmitLead(m.captureChannel || 'inline_card')}
                            >
                              {leadSubmitting ? '正在登记…' : lf?.submitText || '立即预约回电'}
                            </button>
                            <div style={{ fontSize: 11, color: '#94A3B8', display: 'flex', alignItems: 'center', gap: 4 }}>
                              <Shield size={11} /> {lf?.privacyNote || '严格隐私保护 · 仅用于本次咨询'}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  }

                  const isUser = m.role === 'visitor';
                  return (
                    <div
                      key={m.id}
                      style={{
                        alignSelf: isUser ? 'flex-end' : 'flex-start',
                        maxWidth: '85%',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: isUser ? 'flex-end' : 'flex-start',
                        gap: 4,
                      }}
                    >
                      {m.streaming && !m.text ? (
                        <div
                          style={{
                            padding: '9px 14px',
                            borderRadius: 14,
                            background: '#fff',
                            border: '1px solid rgba(15, 23, 42, 0.07)',
                            fontSize: 12.5,
                            color: '#64748B',
                          }}
                        >
                          {m.statusText || `${personaName}正在输入…`}
                        </div>
                      ) : (
                        <>
                          <div
                            style={{
                              padding: '11px 14px',
                              borderRadius: 16,
                              borderBottomRightRadius: isUser ? 5 : 16,
                              borderBottomLeftRadius: isUser ? 16 : 5,
                              background: isUser ? activeSite.themeColor : '#fff',
                              color: isUser ? '#fff' : '#111827',
                              border: isUser ? 'none' : '1px solid rgba(15, 23, 42, 0.07)',
                              boxShadow: isUser
                                ? '0 4px 12px rgba(15, 98, 254, 0.22)'
                                : '0 2px 8px rgba(15, 23, 42, 0.04)',
                              fontSize: 13.5,
                              lineHeight: 1.62,
                            }}
                          >
                            {isUser ? m.text : renderFormattedText(m.text)}
                          </div>
                          {!isUser && !m.streaming && (
                            <>
                              {showCitations && m.citations && m.citations.length > 0 && (
                                <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                                  {m.citations.slice(0, 3).map((c, i) => (
                                    <span
                                      key={i}
                                      style={{
                                        fontSize: 11,
                                        color: '#475569',
                                        background: '#F1F5F9',
                                        padding: '2px 8px',
                                        borderRadius: 999,
                                      }}
                                    >
                                      参考：{c.title.replace(/[《》]/g, '')}
                                    </span>
                                  ))}
                                </div>
                              )}
                              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{ height: 24, padding: '0 8px', fontSize: 11, border: 'none', background: 'transparent', color: '#94A3B8' }}
                                  onClick={() => {
                                    navigator.clipboard?.writeText(m.text);
                                    showToast('已复制回复');
                                  }}
                                >
                                  <Copy size={11} /> 复制
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{
                                    height: 24,
                                    padding: '0 6px',
                                    border: 'none',
                                    background: m.feedback === 'up' ? '#EEF2FF' : 'transparent',
                                    color: m.feedback === 'up' ? activeSite.themeColor : '#94A3B8',
                                  }}
                                  onClick={() => void handleFeedback(m.id, true)}
                                >
                                  <ThumbsUp size={11} />
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-sm"
                                  style={{
                                    height: 24,
                                    padding: '0 6px',
                                    border: 'none',
                                    background: m.feedback === 'down' ? '#FEF2F2' : 'transparent',
                                    color: m.feedback === 'down' ? '#DC2626' : '#94A3B8',
                                  }}
                                  onClick={() => void handleFeedback(m.id, false)}
                                >
                                  <ThumbsDown size={11} />
                                </button>
                              </div>
                            </>
                          )}
                        </>
                      )}
                    </div>
                  );
                })}

                {/* Follow-up Chips */}
                {!sending && followups.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {followups.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          if (/(?:^预约|留电|留手机|回电|免费诊断)/.test(q) && !leadCaptured) {
                            openLeadCard('quick_button');
                          } else {
                            void handleSend(q);
                          }
                        }}
                        style={{
                          background: '#fff',
                          border: '1px solid #E2E8F0',
                          borderRadius: 999,
                          padding: '5px 11px',
                          fontSize: 12,
                          color: '#334155',
                          cursor: 'pointer',
                        }}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Configurable Quick Action Strip */}
              {quickActions.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: 6,
                    padding: '8px 14px 6px',
                    background: '#fff',
                    borderTop: '1px solid #EEF2F7',
                    flexShrink: 0,
                  }}
                >
                  {quickActions.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={() => handleQuickAction(act)}
                      style={{
                        flexShrink: 0,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        height: 30,
                        padding: '0 11px',
                        borderRadius: 999,
                        border:
                          act.actionType === 'open_lead_card'
                            ? `1px solid ${activeSite.themeColor}55`
                            : '1px solid #E2E8F0',
                        background:
                          act.actionType === 'open_lead_card'
                            ? 'rgba(15, 98, 254, 0.07)'
                            : '#F8FAFC',
                        color:
                          act.actionType === 'open_lead_card' ? activeSite.themeColor : '#1E293B',
                        fontSize: 12,
                        fontWeight: act.actionType === 'open_lead_card' ? 600 : 500,
                        cursor: 'pointer',
                      }}
                    >
                      <QuickActionIcon icon={act.icon} />
                      <span>{act.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* Clean Customer Composer */}
              <div
                style={{
                  padding: '8px 14px 12px',
                  background: '#fff',
                  display: 'flex',
                  gap: 8,
                  alignItems: 'center',
                  flexShrink: 0,
                }}
              >
                <input
                  className="input"
                  placeholder="输入您想咨询的问题，按 Enter 发送…"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!input.trim() || sending}
                  onClick={() => void handleSend()}
                >
                  <Send size={14} /> 发送
                </button>
              </div>
            </div>
          </section>

          {/* Right: Backstage Strategy & Telemetry Inspector (Internal Only) */}
          <aside className="panel" style={{ display: 'flex', flexDirection: 'column', minHeight: 0 }}>
            <div className="panel-head">
              <h3>后台策略与联调日志</h3>
            </div>
            <div
              className="panel-body"
              style={{
                flex: 1,
                minHeight: 0,
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: 14,
              }}
            >
              <div
                style={{
                  padding: 12,
                  borderRadius: 10,
                  background: 'var(--color-wash)',
                  fontSize: 12.5,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 5,
                }}
              >
                <div>
                  <strong>当前人设：</strong>
                  {personaName}（{personaTitle}）
                </div>
                <div>
                  <strong>对话策略：</strong>
                  {MODE_LABELS[chatMode] || '先答疑再留电'}
                </div>
                <div>
                  <strong>生效提示词：</strong>
                  {activeSite.effectivePromptName || activeSite.promptName || '系统默认模板'}
                </div>
                <div>
                  <strong>留电状态：</strong>
                  {leadCaptured ? (
                    <span className="badge badge-green">已留电 · {leadSubmittedPhone}</span>
                  ) : (
                    <span className="badge badge-gray">待留电（可测试发送手机号或点击卡片）</span>
                  )}
                </div>
                <div>
                  <strong>客户端留痕：</strong>
                  {mc?.persistVisitorHistory ? '刷新保留（当前会话）' : '刷新清空 · 后台仍自动串联 1/2/3 次来访'}
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="btn btn-sm btn-soft"
                    onClick={() => navigate('/prompts')}
                  >
                    <Sparkles size={12} /> 提示词管理
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => navigate('/sites')}
                  >
                    <Sliders size={12} /> 策略与人设
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => navigate('/leads')}
                  >
                    留电线索池
                  </button>
                </div>
              </div>

              <div>
                <div className="field-label">后台实时事件流</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {logs.map((l, i) => (
                    <div
                      key={i}
                      style={{
                        padding: '9px 11px',
                        borderRadius: 9,
                        border: '1px solid var(--color-line)',
                        background: '#FAFBFD',
                        fontSize: 12,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
                        <code style={{ fontWeight: 600, color: 'var(--color-brand)' }}>{l.event}</code>
                        <span className="num" style={{ color: 'var(--color-faint)', fontSize: 11 }}>
                          {l.ts}
                        </span>
                      </div>
                      <div style={{ color: 'var(--color-sub)', wordBreak: 'break-all' }}>{l.detail}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </aside>
        </div>
      )}
      {toast && <div className="toast">{toast}</div>}
    </Layout>
  );
}
