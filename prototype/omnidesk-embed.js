/* 猎看Agent客服系统 (AIChat) · Production-Style Shadow DOM Embeddable Messenger SDK
 * Usage: <script src="./omnidesk-embed.js" data-site-key="sk_live_corp_9f2a"></script>
 * Exposes window.OmniDesk = { open, close, toggle, setContext, setTheme, showNudge }
 * Uses Web Component Shadow DOM isolation + zero-flicker incremental streaming DOM
 */

(function () {
  if (window.OmniDesk && window.OmniDesk.__mounted) return;

  const SHADOW_CSS = `
    :host {
      all: initial;
      font-family: -apple-system, "SF Pro Text", Inter, "PingFang SC", "Helvetica Neue", "Microsoft YaHei", sans-serif;
      --od-brand: #0F62FE;
      --od-brand-hover: #0B54DB;
      --od-brand-soft: #EDF2FF;
      --od-brand-line: #C7D8FF;
      --od-brand-ink: #FFFFFF;
      --od-bg: #F7F9FC;
      --od-surface: #FFFFFF;
      --od-surface-2: #F1F4F9;
      --od-ink: #16181D;
      --od-sub: #5B6475;
      --od-faint: #8C96A8;
      --od-line: #E6EBF2;
      --od-line-strong: #D5DDE8;
      --od-green: #0E9F6E;
      --od-green-soft: rgba(14, 159, 110, 0.1);
      --od-amber: #B7791F;
      --od-amber-soft: rgba(183, 121, 31, 0.11);
      --od-shadow-shell:
        0 0 0 1px rgba(22, 24, 29, 0.06),
        0 12px 32px -4px rgba(22, 24, 29, 0.13),
        0 24px 60px -12px rgba(22, 24, 29, 0.16);
      --ease-out-expo: cubic-bezier(0.16, 1, 0.3, 1);
      position: fixed;
      right: 22px;
      bottom: 22px;
      z-index: 2147483000;
      -webkit-font-smoothing: antialiased;
    }

    :host([data-theme="dark"]) {
      --od-brand: #3B82F6;
      --od-brand-hover: #2563EB;
      --od-brand-soft: rgba(59, 130, 246, 0.16);
      --od-brand-line: rgba(59, 130, 246, 0.32);
      --od-bg: #0E1117;
      --od-surface: #161B24;
      --od-surface-2: rgba(255, 255, 255, 0.05);
      --od-ink: #E6ECF5;
      --od-sub: #9AA5B8;
      --od-faint: #6D778A;
      --od-line: rgba(255, 255, 255, 0.08);
      --od-line-strong: rgba(255, 255, 255, 0.14);
      --od-green: #22C58B;
      --od-green-soft: rgba(34, 197, 139, 0.14);
      --od-amber: #F0B44C;
      --od-amber-soft: rgba(240, 180, 76, 0.14);
      --od-shadow-shell:
        0 0 0 1px rgba(255, 255, 255, 0.09),
        0 18px 44px -8px rgba(0, 0, 0, 0.55),
        0 32px 72px -16px rgba(0, 0, 0, 0.65);
    }

    *, *::before, *::after { box-sizing: border-box; }
    button, input, textarea { font: inherit; }
    button { cursor: pointer; touch-action: manipulation; }
    svg { display: block; flex-shrink: 0; }
    .num { font-variant-numeric: tabular-nums; }
    :where(button, input, textarea):focus-visible { outline: 2px solid var(--od-brand); outline-offset: 2px; }

    .anchor {
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 12px;
      position: relative;
    }

    .window {
      width: 400px;
      height: min(650px, calc(100dvh - 108px));
      max-width: calc(100vw - 24px);
      background: var(--od-surface);
      color: var(--od-ink);
      border-radius: 20px;
      box-shadow: var(--od-shadow-shell);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      transform-origin: bottom right;
      opacity: 1;
      transform: scale(1) translateY(0);
      transition: width 0.22s var(--ease-out-expo), transform 0.2s var(--ease-out-expo), opacity 0.16s ease;
    }

    .window.expanded { width: 520px; }
    .window.closed {
      opacity: 0;
      transform: scale(0.95) translateY(10px);
      pointer-events: none;
      position: absolute;
      bottom: 68px;
      right: 0;
    }

    .head {
      height: 58px;
      flex: 0 0 58px;
      padding: 0 12px 0 16px;
      background: var(--od-surface);
      border-bottom: 1px solid var(--od-line);
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .agent-id { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .avatar {
      position: relative;
      width: 34px;
      height: 34px;
      border-radius: 11px;
      background: var(--od-brand);
      color: var(--od-brand-ink);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 12px;
      font-weight: 700;
      flex-shrink: 0;
      transition: background-color 0.22s ease, border-radius 0.22s ease;
    }
    .avatar.human { background: #16181D; border-radius: 999px; }
    .avatar-dot {
      position: absolute;
      right: -2px;
      bottom: -2px;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--od-green);
      border: 2px solid var(--od-surface);
    }
    .agent-meta strong { display: block; font-size: 14px; font-weight: 700; line-height: 1.25; color: var(--od-ink); }
    .agent-meta small { display: block; font-size: 11.5px; color: var(--od-sub); margin-top: 1px; }

    .head-actions { display: flex; align-items: center; gap: 2px; }
    .icon-btn {
      width: 34px;
      height: 34px;
      border-radius: 9px;
      border: 0;
      background: transparent;
      color: var(--od-sub);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: background-color 0.14s ease, color 0.14s ease, transform 0.1s ease;
    }
    @media (hover: hover) {
      .icon-btn:hover { background: var(--od-surface-2); color: var(--od-ink); }
    }
    .icon-btn:active { transform: scale(0.94); }

    .body {
      flex: 1;
      min-height: 0;
      position: relative;
      display: flex;
      flex-direction: column;
      background: var(--od-bg);
    }

    .scroll {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      overflow-anchor: none;
      padding: 16px;
    }

    .stream {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      overscroll-behavior: contain;
      overflow-anchor: none;
      padding: 16px 16px 20px;
      display: flex;
      flex-direction: column;
      gap: 14px;
    }

    .date-sep {
      align-self: center;
      font-size: 11px;
      color: var(--od-faint);
      padding: 2px 10px;
      border-radius: 999px;
      background: var(--od-surface-2);
    }

    /* Home & Help */
    .home-greeting { padding: 4px 2px 12px; }
    .home-greeting h2 { margin: 0; font-size: 19px; font-weight: 700; color: var(--od-ink); }
    .home-greeting p { margin: 4px 0 0; font-size: 12.5px; color: var(--od-sub); }
    .home-cta {
      width: 100%;
      text-align: left;
      background: var(--od-brand);
      color: var(--od-brand-ink);
      border: 0;
      border-radius: 14px;
      padding: 14px 16px;
      margin-bottom: 10px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      transition: background-color 0.15s ease, transform 0.1s ease;
    }
    .home-cta:active { transform: scale(0.98); }
    .home-cta strong { display: block; font-size: 13.5px; }
    .home-cta small { display: block; font-size: 11.5px; opacity: 0.88; margin-top: 2px; }
    .card {
      background: var(--od-surface);
      border: 1px solid var(--od-line);
      border-radius: 14px;
      padding: 14px;
      margin-bottom: 10px;
    }
    .ctx-tag {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 11px;
      font-weight: 600;
      color: var(--od-brand);
      background: var(--od-brand-soft);
      padding: 3px 8px;
      border-radius: 6px;
      margin-bottom: 8px;
    }
    .q-btn {
      width: 100%;
      text-align: left;
      border: 1px solid var(--od-line);
      background: var(--od-bg);
      color: var(--od-ink);
      border-radius: 10px;
      padding: 9px 11px;
      font-size: 12.5px;
      font-weight: 500;
      margin-top: 6px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      transition: border-color 0.14s ease, background-color 0.14s ease, color 0.14s ease;
    }
    @media (hover: hover) {
      .q-btn:hover { border-color: var(--od-brand-line); background: var(--od-brand-soft); color: var(--od-brand); }
    }

    /* Messages */
    .u-wrap { display: flex; flex-direction: column; align-items: flex-end; gap: 4px; }
    .u-bubble {
      max-width: 84%;
      padding: 10px 14px;
      border-radius: 16px;
      border-bottom-right-radius: 5px;
      background: var(--od-brand);
      color: var(--od-brand-ink);
      font-size: 13.5px;
      line-height: 1.62;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .a-wrap { display: flex; flex-direction: column; align-items: flex-start; gap: 7px; width: 100%; }
    .a-sender { display: flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--od-sub); }
    .a-dot {
      width: 18px;
      height: 18px;
      border-radius: 6px;
      background: var(--od-brand-soft);
      color: var(--od-brand);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 10px;
      font-weight: 700;
    }
    .a-dot.human { background: #16181D; color: #FFFFFF; border-radius: 999px; }

    /* Trace Accordion */
    .trace {
      width: 100%;
      background: var(--od-surface);
      border: 1px solid var(--od-line);
      border-radius: 12px;
      overflow: hidden;
    }
    .trace-btn {
      width: 100%;
      border: 0;
      background: transparent;
      padding: 8px 12px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
      font-weight: 500;
      color: var(--od-sub);
    }
    .trace-l { display: flex; align-items: center; gap: 8px; min-width: 0; }
    .pulse {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--od-brand);
      animation: odPulse 1.1s ease-in-out infinite;
    }
    @keyframes odPulse { 0%, 100% { opacity: 0.35; transform: scale(0.88); } 50% { opacity: 1; transform: scale(1.1); } }
    .trace-chev { transition: transform 0.2s var(--ease-out-expo); }
    .trace.open .trace-chev { transform: rotate(180deg); }
    .trace-col { display: grid; grid-template-rows: 0fr; transition: grid-template-rows 0.2s var(--ease-out-expo); }
    .trace.open .trace-col { grid-template-rows: 1fr; }
    .trace-in { overflow: hidden; }
    .trace-steps { padding: 8px 12px 10px; border-top: 1px solid var(--od-line); display: flex; flex-direction: column; gap: 6px; }
    .trace-step { display: flex; justify-content: space-between; gap: 8px; font-size: 11.5px; color: var(--od-sub); }
    .trace-detail { font-family: ui-monospace, Menlo, monospace; font-size: 10.5px; color: var(--od-faint); margin-top: 1px; }

    /* Answer Card & Citations */
    .a-card {
      width: 100%;
      background: var(--od-surface);
      border: 1px solid var(--od-line);
      border-radius: 14px;
      padding: 13px 15px;
      font-size: 13.5px;
      line-height: 1.68;
      color: var(--od-ink);
    }
    .cursor {
      display: inline-block;
      width: 6px;
      height: 14px;
      background: var(--od-brand);
      border-radius: 2px;
      margin-left: 3px;
      vertical-align: -2px;
      animation: odBlink 0.8s steps(2) infinite;
    }
    @keyframes odBlink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }

    .cite-ref {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 18px;
      height: 18px;
      padding: 0 5px;
      margin: 0 2px;
      border-radius: 6px;
      border: 1px solid var(--od-brand-line);
      background: var(--od-brand-soft);
      color: var(--od-brand);
      font-size: 10.5px;
      font-weight: 700;
      vertical-align: 1px;
    }
    .cite-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; padding-top: 9px; border-top: 1px solid var(--od-line); }
    .cite-chip {
      border: 1px solid var(--od-line);
      background: var(--od-bg);
      color: var(--od-sub);
      border-radius: 8px;
      padding: 4px 8px;
      font-size: 11.5px;
      font-weight: 500;
    }
    .cite-chip.on { border-color: var(--od-brand); background: var(--od-brand-soft); color: var(--od-brand); }
    .cite-drawer {
      margin-top: 8px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--od-bg);
      border: 1px solid var(--od-brand-line);
      font-size: 12px;
      line-height: 1.6;
      color: var(--od-sub);
    }

    /* GenUI Cards */
    .genui {
      width: 100%;
      background: var(--od-surface);
      border: 1px solid var(--od-line);
      border-radius: 14px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .genui-h { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
    .genui-h strong { font-size: 13px; color: var(--od-ink); }
    .badge { display: inline-flex; align-items: center; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 6px; white-space: nowrap; }
    .badge.green { background: var(--od-green-soft); color: var(--od-green); }
    .badge.blue { background: var(--od-brand-soft); color: var(--od-brand); }
    .badge.amber { background: var(--od-amber-soft); color: var(--od-amber); }

    .stepper { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
    .step-n { display: flex; flex-direction: column; gap: 4px; }
    .step-bar { height: 4px; border-radius: 999px; background: var(--od-line); }
    .step-n.done .step-bar { background: var(--od-green); }
    .step-n.active .step-bar { background: var(--od-brand); }
    .step-n strong { font-size: 11.5px; color: var(--od-ink); }
    .step-n small { font-size: 10.5px; color: var(--od-faint); }

    .kv { background: var(--od-bg); border-radius: 10px; padding: 9px 11px; display: flex; flex-direction: column; gap: 5px; font-size: 12px; }
    .kv-l { display: flex; justify-content: space-between; gap: 8px; }
    .kv-l span { color: var(--od-sub); }
    .kv-l strong { color: var(--od-ink); }

    .btn-row { display: flex; gap: 8px; }
    .btn {
      min-height: 36px;
      padding: 6px 12px;
      border-radius: 10px;
      border: 1px solid var(--od-line-strong);
      background: var(--od-surface);
      color: var(--od-ink);
      font-size: 12.5px;
      font-weight: 600;
      transition: background-color 0.14s ease, transform 0.1s ease;
    }
    .btn:active { transform: scale(0.96); }
    .btn-pri { background: var(--od-brand); border-color: var(--od-brand); color: var(--od-brand-ink); flex: 1; }

    .actions { display: flex; align-items: center; gap: 4px; }
    .act-btn {
      border: 0;
      background: transparent;
      color: var(--od-faint);
      height: 26px;
      padding: 0 7px;
      border-radius: 7px;
      font-size: 11px;
    }
    @media (hover: hover) {
      .act-btn:hover { background: var(--od-surface-2); color: var(--od-ink); }
    }
    .act-btn.on { background: var(--od-brand-soft); color: var(--od-brand); }

    .followups { display: flex; flex-wrap: wrap; gap: 6px; }
    .fu-chip {
      border: 1px solid var(--od-brand-line);
      background: var(--od-surface);
      color: var(--od-brand);
      border-radius: 999px;
      padding: 5px 11px;
      font-size: 12px;
      font-weight: 500;
    }

    /* Composer */
    .comp-wrap { padding: 10px 12px; background: var(--od-bg); flex-shrink: 0; }
    .comp {
      background: var(--od-surface);
      border: 1px solid var(--od-line-strong);
      border-radius: 14px;
      padding: 8px 8px 6px 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      transition: border-color 0.15s ease, box-shadow 0.15s ease;
    }
    .comp:focus-within { border-color: var(--od-brand); box-shadow: 0 0 0 3px var(--od-brand-soft); }
    .comp-ctx { display: flex; flex-wrap: wrap; gap: 6px; }
    .pill { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; padding: 2px 8px; border-radius: 6px; background: var(--od-surface-2); color: var(--od-sub); }
    .pill button { border: 0; background: none; color: var(--od-faint); padding: 0; font-size: 13px; line-height: 1; }
    .comp textarea {
      width: 100%;
      border: 0;
      outline: none;
      background: transparent;
      color: var(--od-ink);
      font-size: 13.5px;
      line-height: 1.5;
      resize: none;
      min-height: 24px;
      max-height: 88px;
      padding: 2px 4px 2px 0;
    }
    .comp textarea::placeholder { color: var(--od-faint); }
    .comp-foot { display: flex; align-items: center; justify-content: space-between; }
    .tool-btn {
      height: 30px;
      padding: 0 8px;
      border-radius: 8px;
      border: 0;
      background: transparent;
      color: var(--od-sub);
      font-size: 11.5px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }
    .send-btn {
      width: 34px;
      height: 34px;
      border-radius: 10px;
      border: 0;
      background: var(--od-brand);
      color: var(--od-brand-ink);
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .send-btn.stop { background: #16181D; color: #FFFFFF; }
    .send-btn:active { transform: scale(0.93); }

    /* Tabbar */
    .tabbar {
      height: 54px;
      flex: 0 0 54px;
      background: var(--od-surface);
      border-top: 1px solid var(--od-line);
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      padding: 4px 8px;
    }
    .tab-btn {
      border: 0;
      background: transparent;
      color: var(--od-sub);
      border-radius: 10px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      font-size: 11px;
      font-weight: 600;
    }
    .tab-btn.on { color: var(--od-brand); }

    /* Launcher & Proactive Nudge */
    .nudge {
      max-width: 288px;
      background: var(--od-surface);
      color: var(--od-ink);
      border-radius: 14px;
      padding: 12px 14px;
      box-shadow: var(--od-shadow-shell);
      font-size: 12.5px;
      line-height: 1.55;
      display: flex;
      align-items: flex-start;
      gap: 8px;
      cursor: pointer;
    }
    .nudge.hidden { display: none; }
    .nudge-x { border: 0; background: none; color: var(--od-faint); padding: 0 2px; font-size: 15px; line-height: 1; }

    .fab {
      width: 56px;
      height: 56px;
      border-radius: 999px;
      border: 0;
      background: var(--od-brand);
      color: var(--od-brand-ink);
      box-shadow: 0 10px 28px rgba(15, 98, 254, 0.36);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      position: relative;
      transition: transform 0.16s var(--ease-out-expo), background-color 0.15s ease;
    }
    @media (hover: hover) {
      .fab:hover { transform: translateY(-2px); }
    }
    .fab:active { transform: scale(0.94); }
    .fab-dot {
      position: absolute;
      top: 3px;
      right: 3px;
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: #0E9F6E;
      border: 2px solid #FFFFFF;
    }

    .scroll-pill {
      position: absolute;
      left: 50%;
      bottom: 128px;
      transform: translateX(-50%) translateY(8px);
      opacity: 0;
      pointer-events: none;
      border: 1px solid var(--od-line-strong);
      background: var(--od-surface);
      color: var(--od-ink);
      box-shadow: 0 4px 14px rgba(22, 24, 29, 0.12);
      border-radius: 999px;
      padding: 5px 12px;
      font-size: 11.5px;
      font-weight: 600;
      z-index: 10;
      transition: opacity 0.16s ease, transform 0.16s var(--ease-out-expo);
    }
    .scroll-pill.show { opacity: 1; transform: translateX(-50%) translateY(0); pointer-events: auto; }

    .mini-toast {
      position: absolute;
      top: 66px;
      left: 50%;
      transform: translateX(-50%) translateY(-6px);
      background: #16181D;
      color: #FFFFFF;
      padding: 5px 12px;
      border-radius: 8px;
      font-size: 11.5px;
      opacity: 0;
      pointer-events: none;
      z-index: 20;
      transition: opacity 0.15s ease, transform 0.15s ease;
    }
    .mini-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }

    @media (max-width: 520px) {
      :host { right: 12px; bottom: 12px; }
      .window, .window.expanded { width: calc(100vw - 24px); height: min(82dvh, 640px); }
    }
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after { transition: none !important; animation: none !important; }
    }
  `;

  const ROUTE_HINTS = {
    "/": {
      label: "产品总览",
      nudge: "您好，需要了解多网站 AI 客服接入流程或申请免费试用吗？",
      qs: ["支持同时接入多个独立官网吗？", "如何保障不同站点的知识库隔离？"]
    },
    "/pricing": {
      label: "版本与报价",
      nudge: "对比版本有疑问？告诉我接入站点数量，我立即为您测算方案。",
      qs: ["企业版与专业版的核心差异？", "私有化部署包含哪些交付内容？"]
    },
    "/docs": {
      label: "开发者接入文档",
      nudge: "接入单行脚本或 HMAC 身份验签遇到疑问？随时把报错贴给我。",
      qs: ["Next.js 单页应用怎么同步路由？", "HMAC-SHA256 签名在后端怎么算？"]
    },
    "/orders": {
      label: "客户自助服务",
      nudge: "已识别您的自助服务页，可以直接查订单 ORD-20261204 或核对 12 月账单。",
      qs: ["查询订单 ORD-20261204 物流进度", "申请 12 月 1,280 元超额费减免"]
    }
  };

  const HELP_DOCS = [
    { id: "h1", cat: "快速接入", title: "5 分钟单行脚本接入任意网站", body: "复制 <script async src=\".../loader.js\" data-site-key=\"...\"></script> 放入页面底部即可生效。悬浮气泡运行在 Shadow DOM 中，零样式冲突。" },
    { id: "h2", cat: "计费规则", title: "企业版超额调用与首次减免政策", body: "研发测试脚本首次误触发超额，500 元以内自动受理抵扣，超出 500 元可在对话中确认提交财务加急审批。" },
    { id: "h3", cat: "安全鉴权", title: "HMAC-SHA256 身份验签说明", body: "由宿主后端对 user.id 与时间戳签名下发，客服网关校验签名与 5 分钟防重放窗口后开放查单、查账务等敏感工具。" }
  ];

  class OmniDeskWidget extends HTMLElement {
    constructor() {
      super();
      this.shadow = this.attachShadow({ mode: "open" });
      this.state = {
        open: false,
        expanded: false,
        tab: "home",
        mountedTab: null,
        contextPath: "/",
        contextLabel: "产品总览",
        user: null, // { id, name, hmacVerified }
        includeContext: true,
        nudgeText: ROUTE_HINTS["/"].nudge,
        nudgeHidden: false,
        agentMode: "ai",
        streaming: false,
        autoScrollLocked: true,
        helpQuery: "",
        activeDocId: null,
        messages: [
          {
            id: "a_welcome",
            role: "ai",
            text: "您好，我是猎看智能顾问。可以直接询问产品能力、对比报价、排查接入代码，或查询订单与账单。",
            followups: ["企业版与专业版区别？", "查询订单 ORD-20261204 物流进度", "申请 12 月超额费减免"]
          }
        ]
      };
      this.timers = { stream: null, step: null, handoff: null, toast: null };
    }

    connectedCallback() {
      this.shadow.innerHTML = `
        <style>${SHADOW_CSS}</style>
        <div class="anchor">
          <section class="window closed" id="odWin" aria-label="猎看智能客服对话窗">
            <header class="head">
              <div class="agent-id">
                <div class="avatar" id="odAvatar">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v3M12 18v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M3 12h3M18 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/><circle cx="12" cy="12" r="3"/></svg>
                  <span class="avatar-dot"></span>
                </div>
                <div class="agent-meta">
                  <strong id="odTitle">猎看智能顾问</strong>
                  <small id="odSub">AI 实时响应 · 通常 1 秒内回复</small>
                </div>
              </div>
              <div class="head-actions">
                <button type="button" class="icon-btn" id="btnExpand" aria-label="展开或收起宽屏"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg></button>
                <button type="button" class="icon-btn" id="btnClose" aria-label="收起客服窗口"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>
              </div>
            </header>
            <div class="mini-toast" id="odToast"></div>
            <div class="body" id="odBody"></div>
            <nav class="tabbar" aria-label="客服窗口导航">
              <button type="button" class="tab-btn on" data-tab="home"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/></svg><span>首页</span></button>
              <button type="button" class="tab-btn" data-tab="chat"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg><span>对话</span></button>
              <button type="button" class="tab-btn" data-tab="help"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/></svg><span>帮助</span></button>
            </nav>
          </section>

          <div class="nudge" id="odNudge">
            <span id="odNudgeText" style="flex:1;"></span>
            <button type="button" class="nudge-x" id="btnDismissNudge" aria-label="关闭提示">×</button>
          </div>
          <button type="button" class="fab" id="odFab" aria-label="打开猎看智能客服">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            <span class="fab-dot"></span>
          </button>
        </div>
      `;

      this.bindChrome();
      this.syncChrome();
      this.renderTab();
    }

    q(sel) { return this.shadow.querySelector(sel); }
    qa(sel) { return Array.from(this.shadow.querySelectorAll(sel)); }
    esc(s) { return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

    toast(msg) {
      const el = this.q("#odToast");
      el.textContent = msg;
      el.classList.add("show");
      clearTimeout(this.timers.toast);
      this.timers.toast = setTimeout(() => el.classList.remove("show"), 1800);
    }

    clearTimers() {
      clearInterval(this.timers.stream);
      clearTimeout(this.timers.step);
      clearTimeout(this.timers.handoff);
      this.timers.stream = this.timers.step = this.timers.handoff = null;
    }

    bindChrome() {
      this.q("#odFab").addEventListener("click", () => this.toggle());
      this.q("#btnClose").addEventListener("click", () => this.close());
      this.q("#btnExpand").addEventListener("click", () => {
        this.state.expanded = !this.state.expanded;
        this.syncChrome();
      });
      this.q("#btnDismissNudge").addEventListener("click", (e) => {
        e.stopPropagation();
        this.state.nudgeHidden = true;
        this.syncChrome();
      });
      this.q("#odNudge").addEventListener("click", () => this.open({ tab: "home" }));
      this.qa("[data-tab]").forEach((b) => {
        b.addEventListener("click", () => {
          if (this.state.tab === b.dataset.tab) return;
          this.state.tab = b.dataset.tab;
          this.state.activeDocId = null;
          this.syncChrome();
          this.renderTab();
        });
      });
    }

    syncChrome() {
      const win = this.q("#odWin");
      win.classList.toggle("closed", !this.state.open);
      win.classList.toggle("expanded", this.state.expanded);

      const nudge = this.q("#odNudge");
      this.q("#odNudgeText").textContent = this.state.nudgeText;
      nudge.classList.toggle("hidden", this.state.open || this.state.nudgeHidden);

      this.qa("[data-tab]").forEach((b) => b.classList.toggle("on", b.dataset.tab === this.state.tab));
    }

    setAgentMode(mode) {
      this.state.agentMode = mode;
      const av = this.q("#odAvatar");
      if (mode === "human") {
        av.classList.add("human");
        av.innerHTML = `CM<span class="avatar-dot"></span>`;
        this.q("#odTitle").textContent = "陈默 · 专属顾问";
        this.q("#odSub").textContent = "真人顾问已接入 · 上下文已同步";
      } else {
        av.classList.remove("human");
        av.innerHTML = `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v3M12 18v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M3 12h3M18 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/><circle cx="12" cy="12" r="3"/></svg><span class="avatar-dot"></span>`;
        this.q("#odTitle").textContent = "猎看智能顾问";
        this.q("#odSub").textContent = "AI 实时响应 · 通常 1 秒内回复";
      }
    }

    open(opts = {}) {
      this.state.open = true;
      this.state.nudgeHidden = true;
      if (opts.tab) this.state.tab = opts.tab;
      if (opts.prompt) this.state.tab = "chat";
      this.syncChrome();
      if (this.state.mountedTab !== this.state.tab) this.renderTab();
      if (opts.prompt) this.sendUserMessage(opts.prompt);
      else if (this.state.tab === "chat") this.q("#odInput")?.focus();
    }

    close() {
      this.state.open = false;
      this.syncChrome();
    }

    toggle() {
      if (this.state.open) this.close();
      else this.open();
    }

    setContext({ path, label, user }) {
      if (path) {
        this.state.contextPath = path;
        const hint = ROUTE_HINTS[path] || ROUTE_HINTS["/"];
        this.state.contextLabel = label || hint.label;
        this.state.nudgeText = hint.nudge;
        this.state.includeContext = true;
      }
      if (user !== undefined) this.state.user = user;
      this.syncChrome();
      if (this.state.mountedTab === "home") this.renderTab();
      else if (this.state.mountedTab === "chat") this.updateCtxPill();
    }

    showNudge(text) {
      if (text) this.state.nudgeText = text;
      this.state.nudgeHidden = false;
      this.syncChrome();
    }

    setTheme(theme) {
      if (theme === "dark") this.setAttribute("data-theme", "dark");
      else this.removeAttribute("data-theme");
    }

    /* Incremental Chat DOM Helpers */
    pinBottom(force = false) {
      const s = this.q("#odStream");
      if (!s || (!force && !this.state.autoScrollLocked)) return;
      requestAnimationFrame(() => {
        const el = this.q("#odStream");
        if (!el) return;
        el.scrollTop = el.scrollHeight;
        this.syncScrollPill();
      });
    }

    syncScrollPill() {
      const s = this.q("#odStream");
      const p = this.q("#odScrollPill");
      if (!s || !p) return;
      const dist = s.scrollHeight - s.scrollTop - s.clientHeight;
      this.state.autoScrollLocked = dist <= 48;
      p.classList.toggle("show", dist > 96);
    }

    updateCtxPill() {
      const row = this.q("#odCompCtx");
      if (!row) return;
      const pills = [];
      if (this.state.includeContext) {
        pills.push(`<span class="pill">当前页 ${this.esc(this.state.contextPath)} <button type="button" data-rm-ctx aria-label="移除页面上下文">×</button></span>`);
      }
      if (this.state.user && this.state.user.hmacVerified) {
        pills.push(`<span class="pill" style="color:var(--od-green);">已验签 · ${this.esc(this.state.user.name)}</span>`);
      }
      row.innerHTML = pills.join("");
      row.style.display = pills.length ? "flex" : "none";
    }

    updateSendSlot() {
      const slot = this.q("#odSendSlot");
      if (!slot) return;
      slot.innerHTML = this.state.streaming
        ? `<button type="button" class="send-btn stop" id="btnStop" aria-label="停止生成"><svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="4" width="16" height="16" rx="3"/></svg></button>`
        : `<button type="submit" class="send-btn" aria-label="发送消息"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button>`;
    }

    formatText(text, citations, msgId) {
      let out = this.esc(text);
      if (citations && citations.length) {
        citations.forEach((c) => {
          out = out.split(`[${c.idx}]`).join(`<button type="button" class="cite-ref" data-cite-m="${msgId}" data-cite-i="${c.idx}">${c.idx}</button>`);
        });
      }
      return out.replace(/\n/g, "<br/>");
    }

    renderCard(m) {
      const c = m.card;
      if (!c) return "";
      if (c.type === "logistics") {
        return `
          <div class="genui">
            <div class="genui-h"><strong>物流实时追踪 · ${this.esc(c.orderId)}</strong><span class="badge green">运输中</span></div>
            <div class="stepper">
              <div class="step-n done"><div class="step-bar"></div><strong>已揽收</strong><small>昨日 16:40</small></div>
              <div class="step-n active"><div class="step-bar"></div><strong>干线运输</strong><small>杭州转运中心</small></div>
              <div class="step-n"><div class="step-bar"></div><strong>预计送达</strong><small>${this.esc(c.eta)}</small></div>
            </div>
            <div class="kv">
              <div class="kv-l"><span>承运商</span><strong>顺丰速运</strong></div>
              <div class="kv-l"><span>运单号</span><strong class="num" style="font-family:monospace;">${this.esc(c.tracking)}</strong></div>
            </div>
            <div class="btn-row">
              <button type="button" class="btn btn-pri" data-copy-track="${this.esc(c.tracking)}">复制运单号</button>
              <button type="button" class="btn" data-ask="转接人工顾问">转人工</button>
            </div>
          </div>
        `;
      }
      if (c.type === "confirm") {
        const badge = c.status === "confirmed" ? `<span class="badge green">已提交 · #FN-20261205</span>` : c.status === "cancelled" ? `<span class="badge amber">已取消</span>` : `<span class="badge amber">待确认</span>`;
        return `
          <div class="genui">
            <div class="genui-h"><strong>超额调用额度抵扣确认</strong>${badge}</div>
            <div class="kv">
              <div class="kv-l"><span>异常超额费</span><strong class="num">¥1,280.00</strong></div>
              <div class="kv-l"><span>拟申请抵扣</span><strong class="num" style="color:var(--od-brand);">¥640.00 (50%)</strong></div>
            </div>
            ${
              c.status === "pending"
                ? `<div class="btn-row"><button type="button" class="btn btn-pri" data-cf="confirmed" data-m="${m.id}">确认提交审批</button><button type="button" class="btn" data-cf="cancelled" data-m="${m.id}">暂不提交</button></div>`
                : c.status === "confirmed"
                ? `<div style="font-size:12px;color:var(--od-green);font-weight:600;">审批单 #FN-20261205 已推送财务，预计 4 小时内审核完成。</div>`
                : `<div style="font-size:12px;color:var(--od-sub);">已取消本次申请。</div>`
            }
          </div>
        `;
      }
      if (c.type === "handoff") {
        const done = c.status === "connected";
        return `
          <div class="genui">
            <div class="genui-h"><strong>${done ? "陈默 · 专属顾问 已加入对话" : "正在接通专属人工顾问"}</strong><span class="badge ${done ? "green" : "blue"}">${done ? "已接通" : "预计 15 秒"}</span></div>
            <div style="display:flex;flex-wrap:wrap;gap:6px;"><span class="badge blue">当前页 ${this.esc(this.state.contextPath)}</span><span class="badge blue">对话摘要已同步</span></div>
          </div>
        `;
      }
      return "";
    }

    renderMsgHtml(m, isLast) {
      if (m.role === "user") {
        return `<div class="u-wrap" data-mid="${m.id}"><div class="u-bubble">${this.esc(m.text)}</div></div>`;
      }
      if (m.role === "human") {
        return `<div class="a-wrap" data-mid="${m.id}"><div class="a-sender"><span class="a-dot human">CM</span><strong style="color:var(--od-ink);">陈默 · 专属顾问</strong></div><div class="a-card">${this.esc(m.text)}</div></div>`;
      }
      const activeCite = m.openCite != null && m.citations ? m.citations.find((c) => c.idx === m.openCite) : null;
      return `
        <div class="a-wrap" data-mid="${m.id}">
          <div class="a-sender"><span class="a-dot">AI</span><span>AIChat</span></div>
          ${
            m.trace
              ? `<div class="trace ${m.trace.open ? "open" : ""}" data-tbox="${m.id}">
                  <button type="button" class="trace-btn" data-tbtn="${m.id}">
                    <span class="trace-l">
                      ${m.trace.running ? `<span class="pulse"></span>` : `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--od-green)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>`}
                      <span class="tlabel">${this.esc(m.trace.label)}</span>
                    </span>
                    <svg class="trace-chev" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m6 9 6 6 6-6"/></svg>
                  </button>
                  <div class="trace-col"><div class="trace-in"><div class="trace-steps">
                    ${m.trace.steps.map((s) => `<div class="trace-step"><div><div style="color:var(--od-ink);font-weight:500;">${this.esc(s.title)}</div><div class="trace-detail">${this.esc(s.detail)}</div></div><span class="num">${this.esc(s.ms)}</span></div>`).join("")}
                  </div></div></div>
                </div>`
              : ""
          }
          ${
            m.text || m.streaming
              ? `<div class="a-card">
                  <div class="a-stext">${this.formatText(m.text, m.citations, m.id)}${m.streaming ? `<span class="cursor"></span>` : ""}</div>
                  ${
                    m.citations && m.citations.length
                      ? `<div class="cite-row">${m.citations.map((c) => `<button type="button" class="cite-chip ${m.openCite === c.idx ? "on" : ""}" data-cite-m="${m.id}" data-cite-i="${c.idx}">[${c.idx}] ${this.esc(c.title)}</button>`).join("")}</div>`
                      : ""
                  }
                  ${
                    activeCite
                      ? `<div class="cite-drawer"><div style="display:flex;justify-content:space-between;font-weight:600;color:var(--od-ink);margin-bottom:4px;"><span>${this.esc(activeCite.title)}</span><span class="badge green num">匹配度 ${this.esc(activeCite.score)}</span></div><div>${this.esc(activeCite.excerpt)}</div></div>`
                      : ""
                  }
                </div>`
              : ""
          }
          ${this.renderCard(m)}
          ${
            !m.streaming
              ? `<div class="actions">
                  <button type="button" class="act-btn" data-copy-m="${m.id}">复制</button>
                  <button type="button" class="act-btn ${m.fb === "up" ? "on" : ""}" data-fb="up" data-m="${m.id}">有帮助</button>
                  <button type="button" class="act-btn" data-ask="帮我转接人工顾问">转人工</button>
                </div>`
              : ""
          }
          ${
            isLast && !m.streaming && m.followups && m.followups.length
              ? `<div class="followups">${m.followups.map((f) => `<button type="button" class="fu-chip" data-ask="${this.esc(f)}">${this.esc(f)}</button>`).join("")}</div>`
              : ""
          }
        </div>
      `;
    }

    createNode(html) {
      const t = document.createElement("template");
      t.innerHTML = html.trim();
      return t.content.firstElementChild;
    }

    patchMsg(m, pin = false) {
      const s = this.q("#odStream");
      if (!s) return;
      const old = s.querySelector(`[data-mid="${m.id}"]`);
      const isLast = this.state.messages[this.state.messages.length - 1]?.id === m.id;
      const prev = s.scrollTop;
      const next = this.createNode(this.renderMsgHtml(m, isLast));
      if (old) old.replaceWith(next);
      else s.appendChild(next);
      if (pin) this.pinBottom(false);
      else {
        s.scrollTop = prev;
        this.syncScrollPill();
      }
    }

    appendMsg(m, force = true) {
      const s = this.q("#odStream");
      if (!s) return;
      s.querySelectorAll(".followups").forEach((el) => el.remove());
      s.appendChild(this.createNode(this.renderMsgHtml(m, true)));
      this.pinBottom(force);
    }

    renderTab() {
      const body = this.q("#odBody");
      const hint = ROUTE_HINTS[this.state.contextPath] || ROUTE_HINTS["/"];

      if (this.state.tab === "home") {
        const greeting = this.state.user ? `您好，${this.state.user.name}` : "您好，欢迎访问猎看智能";
        body.innerHTML = `
          <div class="scroll">
            <div class="home-greeting">
              <h2>${this.esc(greeting)}</h2>
              <p>AI 顾问实时在线，支持知识溯源、查单办业务与无损转人工</p>
            </div>
            <button type="button" class="home-cta" id="odHomeCta">
              <div><strong>开始 AI 对话咨询</strong><small>通常 1 秒内响应 · 随时可转人工</small></div>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 5l7 7-7 7"/></svg>
            </button>
            <div class="card">
              <div class="ctx-tag">正在浏览 · ${this.esc(this.state.contextLabel)} (${this.esc(this.state.contextPath)})</div>
              <div style="font-size:12px;color:var(--od-sub);margin-bottom:4px;">当前页面快捷提问</div>
              ${hint.qs.map((q) => `<button type="button" class="q-btn" data-ask="${this.esc(q)}"><span>${this.esc(q)}</span><span>›</span></button>`).join("")}
            </div>
          </div>
        `;
        this.state.mountedTab = "home";
        this.q("#odHomeCta").addEventListener("click", () => {
          this.state.tab = "chat";
          this.syncChrome();
          this.renderTab();
          this.q("#odInput")?.focus();
        });
        this.qa("[data-ask]").forEach((b) => b.addEventListener("click", () => this.open({ prompt: b.dataset.ask })));
        return;
      }

      if (this.state.tab === "help") {
        if (this.state.activeDocId) {
          const d = HELP_DOCS.find((x) => x.id === this.state.activeDocId) || HELP_DOCS[0];
          body.innerHTML = `
            <div class="scroll">
              <button type="button" class="btn" id="odHelpBack" style="min-height:32px;margin-bottom:10px;">← 返回列表</button>
              <div class="card">
                <span class="badge blue">${this.esc(d.cat)}</span>
                <h3 style="margin:8px 0;font-size:14.5px;">${this.esc(d.title)}</h3>
                <p style="margin:0;font-size:13px;line-height:1.7;color:var(--od-sub);">${this.esc(d.body)}</p>
              </div>
              <button type="button" class="btn btn-pri" style="width:100%;" data-ask="关于《${this.esc(d.title)}》，请帮我详细展开说明">还有疑问？直接问 AI</button>
            </div>
          `;
          this.q("#odHelpBack").addEventListener("click", () => { this.state.activeDocId = null; this.renderTab(); });
          this.qa("[data-ask]").forEach((b) => b.addEventListener("click", () => this.open({ prompt: b.dataset.ask })));
        } else {
          body.innerHTML = `
            <div class="scroll">
              <div style="font-size:12px;font-weight:700;color:var(--od-sub);margin-bottom:8px;">精选帮助文档</div>
              ${HELP_DOCS.map((d) => `<button type="button" class="q-btn" style="background:var(--od-surface);padding:12px;" data-doc="${d.id}"><div><span class="badge blue" style="margin-bottom:4px;">${this.esc(d.cat)}</span><div style="font-weight:600;color:var(--od-ink);">${this.esc(d.title)}</div></div><span>›</span></button>`).join("")}
            </div>
          `;
          this.qa("[data-doc]").forEach((b) => b.addEventListener("click", () => { this.state.activeDocId = b.dataset.doc; this.renderTab(); }));
        }
        this.state.mountedTab = "help";
        return;
      }

      // Chat tab (mounted once, zero flicker!)
      body.innerHTML = `
        <div class="stream" id="odStream">
          <div class="date-sep">今天 · Shadow DOM 隔离运行中</div>
          ${this.state.messages.map((m, i) => this.renderMsgHtml(m, i === this.state.messages.length - 1)).join("")}
        </div>
        <button type="button" class="scroll-pill" id="odScrollPill">↓ 回到底部</button>
        <div class="comp-wrap">
          <form class="comp" id="odForm">
            <div class="comp-ctx" id="odCompCtx"></div>
            <textarea id="odInput" rows="1" placeholder="输入问题，Enter 发送..."></textarea>
            <div class="comp-foot">
              <div><button type="button" class="tool-btn" id="btnHandoffQuick">转人工</button></div>
              <div id="odSendSlot"></div>
            </div>
          </form>
        </div>
      `;
      this.state.mountedTab = "chat";
      this.updateCtxPill();
      this.updateSendSlot();
      this.bindChatEvents();
      this.pinBottom(true);
    }

    bindChatEvents() {
      const s = this.q("#odStream");
      s.addEventListener("scroll", () => this.syncScrollPill(), { passive: true });
      this.q("#odScrollPill").addEventListener("click", () => {
        this.state.autoScrollLocked = true;
        s.scrollTo({ top: s.scrollHeight, behavior: "smooth" });
      });

      s.addEventListener("click", (e) => {
        const tb = e.target.closest("[data-tbtn]");
        if (tb) {
          const m = this.state.messages.find((x) => x.id === tb.dataset.tbtn);
          if (m && m.trace) {
            m.trace.open = !m.trace.open;
            s.querySelector(`[data-tbox="${m.id}"]`)?.classList.toggle("open", m.trace.open);
          }
          return;
        }
        const cb = e.target.closest("[data-cite-m]");
        if (cb) {
          const m = this.state.messages.find((x) => x.id === cb.dataset.citeM);
          const idx = Number(cb.dataset.citeI);
          if (m) {
            m.openCite = m.openCite === idx ? null : idx;
            this.patchMsg(m, false);
          }
          return;
        }
        const tk = e.target.closest("[data-copy-track]");
        if (tk) {
          navigator.clipboard?.writeText(tk.dataset.copyTrack).catch(() => {});
          this.toast(`已复制单号 ${tk.dataset.copyTrack}`);
          return;
        }
        const cf = e.target.closest("[data-cf]");
        if (cf) {
          const m = this.state.messages.find((x) => x.id === cf.dataset.m);
          if (m && m.card) {
            m.card.status = cf.dataset.cf;
            this.toast(m.card.status === "confirmed" ? "审批单已提交" : "已取消");
            this.patchMsg(m, false);
          }
          return;
        }
        const cp = e.target.closest("[data-copy-m]");
        if (cp) {
          const m = this.state.messages.find((x) => x.id === cp.dataset.copyM);
          if (m) {
            navigator.clipboard?.writeText(m.text).catch(() => {});
            this.toast("已复制回复");
          }
          return;
        }
        const fb = e.target.closest("[data-fb]");
        if (fb) {
          const m = this.state.messages.find((x) => x.id === fb.dataset.m);
          if (m) {
            m.fb = m.fb === fb.dataset.fb ? null : fb.dataset.fb;
            this.toast("感谢反馈");
            this.patchMsg(m, false);
          }
          return;
        }
        const ask = e.target.closest("[data-ask]");
        if (ask) this.sendUserMessage(ask.dataset.ask);
      });

      this.q("#odCompCtx").addEventListener("click", (e) => {
        if (e.target.closest("[data-rm-ctx]")) {
          this.state.includeContext = false;
          this.updateCtxPill();
        }
      });

      this.q("#btnHandoffQuick").addEventListener("click", () => this.sendUserMessage("帮我转接人工顾问"));
      this.q("#odSendSlot").addEventListener("click", (e) => {
        if (e.target.closest("#btnStop")) {
          this.clearTimers();
          this.state.streaming = false;
          this.state.messages.forEach((m) => {
            if (m.streaming) { m.streaming = false; this.patchMsg(m, false); }
          });
          this.updateSendSlot();
          this.toast("已停止生成");
        }
      });

      const inp = this.q("#odInput");
      inp.addEventListener("input", () => {
        inp.style.height = "auto";
        inp.style.height = Math.min(88, inp.scrollHeight) + "px";
      });
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          e.preventDefault();
          this.sendUserMessage(inp.value);
        }
      });
      this.q("#odForm").addEventListener("submit", (e) => {
        e.preventDefault();
        this.sendUserMessage(inp.value);
      });
    }

    buildResponseSpec(text) {
      const q = text.toLowerCase();
      if (q.includes("人工") || q.includes("转接") || q.includes("顾问")) {
        return {
          steps: [{ title: "打包 Handoff Context Pack", detail: `path=${this.state.contextPath} · 同步历史摘要`, ms: "110ms" }],
          summary: "已触发无损转接 · 0.1s",
          text: "好的，已为您直连专属顾问陈默，并将当前页面与对话记录一并同步，无需重复描述。",
          card: { type: "handoff", status: "connecting" },
          onDone: (msgObj) => {
            this.timers.handoff = setTimeout(() => {
              msgObj.card.status = "connected";
              this.patchMsg(msgObj, false);
              this.setAgentMode("human");
              const hm = { id: `h_${Date.now()}`, role: "human", text: "您好，我是专属顾问陈默，已收到 AI 同步的上下文记录。请问您希望优先了解哪一块？" };
              this.state.messages.push(hm);
              this.appendMsg(hm, false);
            }, 1200);
          }
        };
      }
      if (q.includes("订单") || q.includes("ord") || q.includes("物流")) {
        return {
          steps: [
            { title: "校验身份与订单号", detail: "ORD-20261204 · 权限通过", ms: "85ms" },
            { title: "调用 order_query_logistics", detail: "顺丰速运 · SF1029485712", ms: "190ms" }
          ],
          summary: "已完成 2 步工具查询 · 0.3s",
          text: "已查到订单 ORD-20261204 的配套教材正在顺丰干线运输中，预计明日 14:00 前送达 [1]。",
          citations: [{ idx: 1, title: "《课程教材发货指南》", score: "0.95", excerpt: "下单后 24 小时顺丰发出，电子讲义可直接在「我的课程」查阅。" }],
          card: { type: "logistics", orderId: "ORD-20261204", tracking: "SF1029485712", eta: "明日 14:00 前" },
          followups: ["申请 12 月账单减免", "转接人工顾问"]
        };
      }
      if (q.includes("账单") || q.includes("减免") || q.includes("1,280") || q.includes("1280")) {
        return {
          steps: [
            { title: "调用 billing_get_overage_detail", detail: "12月超额 ¥1,280 · 42,600 次", ms: "170ms" },
            { title: "校验 AOP 护栏上限", detail: "超出 500 元自动上限 · 弹出确认卡", ms: "90ms" }
          ],
          summary: "已完成 2 步核查 · 0.3s",
          text: "已核实 12 月 2 日超额调用费 1,280 元，符合首次误触发 50% 抵扣规则 [1]。请在下方卡片确认提交财务审批。",
          citations: [{ idx: 1, title: "《企业版超额计费 SOP》", score: "0.94", excerpt: "首次误触发超额支持 50% 额度抵扣，超过 500 元需确认后转人工财务审核。" }],
          card: { type: "confirm", status: "pending" },
          followups: ["查询订单 ORD-20261204", "转接人工顾问"]
        };
      }
      if (q.includes("hmac") || q.includes("next") || q.includes("路由") || q.includes("代码")) {
        return {
          steps: [
            { title: "检索开发者文档库", detail: "BM25 + pgvector 精排命中 2 篇", ms: "220ms" }
          ],
          summary: "已完成 1 步知识检索 · 0.2s",
          text: "单页应用路由同步由 loader.js 自动劫持 History API 完成，无需手工埋点 [1]；登录用户身份建议由宿主服务端计算 HMAC-SHA256(userId + ':' + ts) 下发，防前端伪造 [2]。",
          citations: [
            { idx: 1, title: "《Widget SDK SPA 适配》", score: "0.96", excerpt: "自动监听 pushState 与 popstate，实时同步当前 URL 与标题至 AI 上下文。" },
            { idx: 2, title: "《HMAC-SHA256 验签规范》", score: "0.94", excerpt: "使用站点专属密钥对 userId 与时间戳签名，有效窗口 5 分钟。" }
          ],
          followups: ["企业版与专业版区别？", "查询订单 ORD-20261204"]
        };
      }
      return {
        steps: [
          { title: "读取宿主页面上下文", detail: `path=${this.state.contextPath}`, ms: "55ms" },
          { title: "Hybrid RAG 检索与重排", detail: "命中《多站点白标与报价白皮书》0.93", ms: "210ms" }
        ],
        summary: "已完成 2 步核查 · 0.3s",
        text: "猎看Agent客服系统（AIChat）支持一套中台统一接入任意数量网站：专业版（¥1,990/月）含 5 个站点与标准 RAG；企业版（¥5,990/月）支持无限站点白标、AOP 业务流程与 MCP 连接器 [1]；私有化部署支持独立集群与内网模型接入。",
        citations: [{ idx: 1, title: "《多站点白标与报价白皮书》", score: "0.93", excerpt: "各站点独立配置域名白名单、品牌皮肤与前置知识隔离，所有人工接管汇总至统一三栏工作台。" }],
        followups: ["查询订单 ORD-20261204 物流", "申请 12 月账单减免", "帮我转接人工顾问"]
      };
    }

    sendUserMessage(raw) {
      const text = raw.trim();
      if (!text) return;
      this.clearTimers();
      this.state.streaming = false;

      const uMsg = { id: `u_${Date.now()}`, role: "user", text };
      this.state.messages.push(uMsg);

      if (this.state.mountedTab !== "chat") {
        this.state.tab = "chat";
        this.syncChrome();
        this.renderTab();
      } else {
        this.appendMsg(uMsg, true);
        const inp = this.q("#odInput");
        if (inp) { inp.value = ""; inp.style.height = "auto"; }
      }

      const spec = this.buildResponseSpec(text);
      this.state.streaming = true;
      this.state.autoScrollLocked = true;
      this.updateSendSlot();

      const aMsg = {
        id: `a_${Date.now()}`,
        role: "ai",
        text: "",
        citations: [],
        openCite: null,
        card: null,
        followups: [],
        fb: null,
        streaming: true,
        trace: { running: true, open: false, label: spec.steps[0].title + "...", steps: [spec.steps[0]] }
      };
      this.state.messages.push(aMsg);
      this.appendMsg(aMsg, true);

      let stepIdx = 1;
      const runStep = () => {
        if (!this.state.streaming) return;
        if (stepIdx < spec.steps.length) {
          aMsg.trace.steps.push(spec.steps[stepIdx]);
          aMsg.trace.label = spec.steps[stepIdx].title + "...";
          stepIdx++;
          const lb = this.shadow.querySelector(`[data-tbox="${aMsg.id}"] .tlabel`);
          if (lb) lb.textContent = aMsg.trace.label;
          this.timers.step = setTimeout(runStep, 260);
        } else {
          aMsg.trace.running = false;
          aMsg.trace.label = spec.summary;
          this.patchMsg(aMsg, true);

          let cur = 0;
          this.timers.stream = setInterval(() => {
            if (!this.state.streaming) { clearInterval(this.timers.stream); return; }
            cur = Math.min(spec.text.length, cur + 6);
            aMsg.text = spec.text.slice(0, cur);
            if (cur >= spec.text.length) {
              clearInterval(this.timers.stream);
              this.timers.stream = null;
              this.state.streaming = false;
              aMsg.streaming = false;
              aMsg.citations = spec.citations || [];
              aMsg.card = spec.card || null;
              aMsg.followups = spec.followups || [];
              this.patchMsg(aMsg, true);
              this.updateSendSlot();
              if (spec.onDone) spec.onDone(aMsg);
            } else {
              const tEl = this.shadow.querySelector(`[data-mid="${aMsg.id}"] .a-stext`);
              if (tEl) {
                tEl.innerHTML = `${this.esc(aMsg.text).replace(/\n/g, "<br/>")}<span class="cursor"></span>`;
                this.pinBottom(false);
              }
            }
          }, 26);
        }
      };

      this.timers.step = setTimeout(runStep, 280);
    }
  }

  if (!customElements.get("omnidesk-widget")) {
    customElements.define("omnidesk-widget", OmniDeskWidget);
  }

  const mount = () => {
    const el = document.createElement("omnidesk-widget");
    document.body.appendChild(el);
    window.OmniDesk = {
      __mounted: true,
      open: (opts) => el.open(opts),
      close: () => el.close(),
      toggle: () => el.toggle(),
      setContext: (ctx) => el.setContext(ctx),
      setTheme: (theme) => el.setTheme(theme),
      showNudge: (msg) => el.showNudge(msg)
    };
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }
})();
