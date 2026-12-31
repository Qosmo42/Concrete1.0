<!DOCTYPE html>
<html lang="en" class="dark">
<head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>API Documentation — Bee2Bix REST API v1.0</title>
    <link rel="icon" href="{{ asset('favicon.ico') }}" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=JetBrains+Mono:wght@400;500;600;700&family=Saira:wght@600;700;800&display=swap" rel="stylesheet" />
    <style>
        *, *::before, *::after { box-sizing: border-box; }
        html { scroll-behavior: smooth; }
        body {
            margin: 0;
            background: #08111a;
            color: #e2e8f0;
            font-family: 'Inter', system-ui, -apple-system, sans-serif;
            font-size: 13.5px;
            line-height: 1.55;
            overflow-x: hidden;
        }
        code, pre, .mono { font-family: 'JetBrains Mono', ui-monospace, SFMono-Regular, monospace; }

        /* Top Navigation Bar */
        .topbar {
            position: fixed;
            top: 0; left: 0; right: 0;
            height: 54px;
            background: #0b1622;
            border-bottom: 1px solid #1b2d42;
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 0 20px;
            z-index: 50;
        }
        .topbar-left { display: flex; align-items: center; gap: 10px; }
        .brand-wrap {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            text-decoration: none;
        }
        .brand-logo-box {
            background: #ffffff;
            border-radius: 7px;
            padding: 3px 8px;
            display: inline-flex;
            align-items: center;
        }
        .brand-logo-box img { height: 22px; width: auto; display: block; }
        .pill {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            padding: 3px 9px;
            border-radius: 999px;
            font-size: 10.5px;
            font-weight: 700;
            letter-spacing: 0.03em;
            white-space: nowrap;
        }
        .pill-emerald { background: rgba(16, 185, 129, 0.14); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.3); }
        .pill-sky { background: rgba(56, 189, 248, 0.12); color: #7dd3fc; border: 1px solid rgba(56, 189, 248, 0.28); }
        .pill-honey { background: rgba(245, 185, 66, 0.14); color: #F5B942; border: 1px solid rgba(245, 185, 66, 0.32); }
        .pill-slate { background: rgba(148, 163, 184, 0.12); color: #cbd5e1; border: 1px solid rgba(148, 163, 184, 0.22); }
        .pill-purple { background: rgba(168, 85, 247, 0.14); color: #d8b4fe; border: 1px solid rgba(168, 85, 247, 0.3); }

        .back-btn {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 6px 13px;
            border-radius: 8px;
            background: #142B3B;
            color: #F5B942;
            border: 1px solid #264861;
            font-family: 'Saira', sans-serif;
            font-size: 12px;
            font-weight: 700;
            text-decoration: none;
            transition: background 0.15s ease;
        }
        .back-btn:hover { background: #1d3c52; }

        /* Layout Shell */
        .layout {
            display: flex;
            padding-top: 54px;
            min-height: 100vh;
        }

        /* Left Sidebar */
        .sidebar {
            position: fixed;
            top: 54px;
            left: 0;
            bottom: 0;
            width: 280px;
            background: #0b1520;
            border-right: 1px solid #1b2d42;
            display: flex;
            flex-direction: column;
            z-index: 40;
        }
        .sidebar-search {
            padding: 12px 12px 10px;
            border-bottom: 1px solid #162536;
        }
        .sidebar-search input {
            width: 100%;
            background: #08111a;
            border: 1px solid #1f334a;
            border-radius: 7px;
            padding: 7px 11px;
            color: #e2e8f0;
            font-size: 12px;
            outline: none;
        }
        .sidebar-search input:focus { border-color: #F5B942; }
        .sidebar-search input::placeholder { color: #64748b; }

        .sidebar-nav {
            flex: 1;
            overflow-y: auto;
            padding: 10px 8px 18px;
        }
        .sidebar-nav::-webkit-scrollbar { width: 5px; }
        .sidebar-nav::-webkit-scrollbar-thumb { background: #1e334a; border-radius: 99px; }

        .nav-cat {
            font-size: 9.5px;
            font-weight: 800;
            letter-spacing: 0.09em;
            color: #64748b;
            padding: 12px 10px 5px;
            text-transform: uppercase;
        }
        .nav-sec-title {
            font-size: 11.5px;
            font-weight: 700;
            color: #cbd5e1;
            padding: 6px 10px 4px;
            display: flex;
            align-items: center;
            gap: 6px;
        }
        .nav-sec-dot {
            width: 6px; height: 6px; border-radius: 99px;
            background: #F5B942; flex-shrink: 0;
        }
        .nav-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 5.5px 10px 5.5px 18px;
            margin: 1px 0;
            border-radius: 6px;
            text-decoration: none;
            color: #94a3b8;
            font-size: 11.5px;
            transition: all 0.12s ease;
        }
        .nav-item:hover { background: #132436; color: #f8fafc; }
        .nav-item.active { background: #162e45; color: #F5B942; font-weight: 600; }
        .nav-item-label {
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
        }

        .m-badge {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-family: 'JetBrains Mono', monospace;
            font-size: 9px;
            font-weight: 800;
            padding: 2px 6px;
            border-radius: 4px;
            letter-spacing: 0.03em;
            flex-shrink: 0;
        }
        .m-GET { background: rgba(16, 185, 129, 0.16); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.3); }
        .m-POST { background: rgba(59, 130, 246, 0.18); color: #60a5fa; border: 1px solid rgba(59, 130, 246, 0.35); }
        .m-PATCH, .m-PUT { background: rgba(245, 158, 11, 0.18); color: #fbbf24; border: 1px solid rgba(245, 158, 11, 0.35); }
        .m-DELETE { background: rgba(244, 63, 94, 0.18); color: #fb7185; border: 1px solid rgba(244, 63, 94, 0.35); }

        .sidebar-foot {
            padding: 10px 14px;
            border-top: 1px solid #162536;
            display: flex;
            align-items: center;
            justify-content: space-between;
            font-size: 11px;
            color: #64748b;
        }

        /* Main Content */
        .main {
            margin-left: 280px;
            flex: 1;
            padding: 32px 36px 80px;
            max-width: 1460px;
        }

        /* Hero */
        .hero-title {
            font-family: 'Saira', sans-serif;
            font-size: 30px;
            font-weight: 800;
            color: #ffffff;
            margin: 0 0 8px;
        }
        .hero-desc {
            color: #94a3b8;
            max-width: 760px;
            margin: 0 0 18px;
            font-size: 13.5px;
        }
        .meta-bar {
            display: flex;
            flex-wrap: wrap;
            gap: 10px;
            margin-bottom: 18px;
        }
        .meta-chip {
            display: inline-flex;
            align-items: center;
            gap: 8px;
            background: #0d1a28;
            border: 1px solid #1e334a;
            border-radius: 8px;
            padding: 6px 11px;
            font-size: 11.5px;
        }
        .meta-chip-label { color: #64748b; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; }
        .meta-chip-val { color: #38bdf8; font-weight: 600; }
        .copy-mini {
            background: #142538;
            border: 1px solid #233c56;
            color: #cbd5e1;
            border-radius: 5px;
            padding: 3px 8px;
            font-size: 10.5px;
            font-weight: 600;
            cursor: pointer;
        }
        .copy-mini:hover { background: #1e354f; color: #ffffff; }

        .guide-grid {
            display: grid;
            grid-template-columns: repeat(3, minmax(0, 1fr));
            gap: 12px;
            margin-bottom: 36px;
        }
        .guide-card {
            background: #0c1826;
            border: 1px solid #1b2e43;
            border-radius: 10px;
            padding: 13px 15px;
        }
        .guide-card-title {
            font-family: 'Saira', sans-serif;
            font-size: 11px;
            font-weight: 800;
            letter-spacing: 0.05em;
            margin-bottom: 6px;
        }
        .guide-card p { margin: 0; font-size: 12px; color: #94a3b8; }
        .guide-card code { color: #e2e8f0; background: #142436; padding: 1px 5px; border-radius: 4px; font-size: 11px; }

        /* Section Block */
        .api-section {
            margin-bottom: 42px;
            padding-top: 8px;
        }
        .sec-header {
            border-bottom: 1px solid #1a2c40;
            padding-bottom: 12px;
            margin-bottom: 22px;
        }
        .sec-header-top {
            display: flex;
            align-items: center;
            gap: 10px;
            flex-wrap: wrap;
        }
        .sec-title {
            font-family: 'Saira', sans-serif;
            font-size: 20px;
            font-weight: 800;
            color: #f8fafc;
            margin: 0;
        }
        .sec-desc {
            margin: 5px 0 0;
            color: #94a3b8;
            font-size: 12.5px;
        }

        /* Endpoint Card (2-column split matching reference) */
        .ep-card {
            display: grid;
            grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.95fr);
            gap: 24px;
            padding: 22px 0 30px;
            border-bottom: 1px solid #142334;
            scroll-margin-top: 72px;
        }
        .ep-card:last-child { border-bottom: none; }

        .ep-title-row {
            display: flex;
            align-items: center;
            flex-wrap: wrap;
            gap: 8px;
            margin-bottom: 6px;
        }
        .ep-title {
            font-size: 16px;
            font-weight: 700;
            color: #f8fafc;
            margin: 0;
        }
        .ep-desc {
            color: #94a3b8;
            font-size: 12.5px;
            margin: 0 0 14px;
        }

        .url-box {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 10px;
            background: #0c1724;
            border: 1px solid #1d3147;
            border-radius: 8px;
            padding: 8px 10px;
            margin-bottom: 14px;
        }
        .url-left {
            display: flex;
            align-items: center;
            gap: 9px;
            min-width: 0;
        }
        .url-path {
            font-family: 'JetBrains Mono', monospace;
            font-size: 12px;
            color: #e2e8f0;
            overflow-x: auto;
            white-space: nowrap;
        }

        /* Postman Request Config Panel */
        .pm-box {
            background: #0b1623;
            border: 1px solid #1b2f45;
            border-radius: 9px;
            overflow: hidden;
            margin-bottom: 16px;
        }
        .pm-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 7px 12px;
            background: #0f1e2f;
            border-bottom: 1px solid #1b2f45;
            font-size: 10px;
            font-weight: 800;
            letter-spacing: 0.06em;
            color: #34d399;
            text-transform: uppercase;
        }
        .pm-body-tag {
            background: #16293d;
            color: #cbd5e1;
            padding: 2px 7px;
            border-radius: 4px;
            font-size: 10px;
            font-weight: 600;
            text-transform: none;
            letter-spacing: 0;
        }
        .pm-cols {
            display: grid;
            grid-template-columns: 1fr 1fr;
        }
        .pm-col {
            padding: 10px 12px;
            font-size: 11.5px;
        }
        .pm-col:first-child { border-right: 1px solid #16273a; }
        .pm-col-label {
            font-size: 9.5px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.06em;
            margin-bottom: 4px;
        }

        /* Parameters Table */
        .params-label {
            font-size: 10px;
            font-weight: 800;
            letter-spacing: 0.08em;
            color: #64748b;
            text-transform: uppercase;
            margin-bottom: 8px;
        }
        .params-empty {
            font-size: 12px;
            color: #64748b;
            font-style: italic;
            padding: 6px 0;
        }
        .params-tbl {
            width: 100%;
            border-collapse: collapse;
            font-size: 11.5px;
        }
        .params-tbl th {
            text-align: left;
            padding: 6px 8px;
            font-size: 9.5px;
            font-weight: 800;
            letter-spacing: 0.06em;
            text-transform: uppercase;
            color: #64748b;
            border-bottom: 1px solid #1b2d42;
        }
        .params-tbl td {
            padding: 7px 8px;
            border-bottom: 1px solid #122030;
            vertical-align: top;
        }
        .p-field { font-family: 'JetBrains Mono', monospace; color: #60a5fa; font-weight: 600; white-space: nowrap; }
        .p-type { font-family: 'JetBrains Mono', monospace; color: #fbbf24; font-size: 11px; white-space: nowrap; }
        .p-req {
            display: inline-block;
            padding: 1px 6px;
            border-radius: 4px;
            font-size: 10px;
            font-weight: 700;
            background: rgba(244, 63, 94, 0.16);
            color: #fb7185;
            border: 1px solid rgba(244, 63, 94, 0.3);
        }
        .p-opt {
            display: inline-block;
            padding: 1px 6px;
            border-radius: 4px;
            font-size: 10px;
            font-weight: 600;
            background: rgba(148, 163, 184, 0.12);
            color: #94a3b8;
        }

        /* Right Pane Code Panels */
        .code-stack { display: flex; flex-direction: column; gap: 14px; }
        .code-panel {
            background: #0b1623;
            border: 1px solid #1b2e43;
            border-radius: 10px;
            overflow: hidden;
        }
        .code-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 8px 12px;
            background: #0f1e2f;
            border-bottom: 1px solid #1b2e43;
        }
        .code-head-title {
            font-size: 10px;
            font-weight: 800;
            letter-spacing: 0.06em;
            color: #94a3b8;
            text-transform: uppercase;
        }
        .code-tabs { display: flex; align-items: center; gap: 4px; }
        .code-tab {
            background: transparent;
            border: 1px solid transparent;
            color: #94a3b8;
            border-radius: 5px;
            padding: 3px 8px;
            font-size: 10.5px;
            font-weight: 700;
            cursor: pointer;
        }
        .code-tab.active {
            background: #F5B942;
            color: #0b1623;
        }
        .code-subhead {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 6px 12px;
            background: #0c1826;
            border-bottom: 1px solid #162638;
            font-size: 11px;
            color: #64748b;
        }
        .code-pre {
            margin: 0;
            padding: 13px 14px;
            font-size: 11.5px;
            line-height: 1.55;
            color: #cbd5e1;
            overflow-x: auto;
            max-height: 360px;
            background: #08111b;
        }
        .code-pane { display: none; }
        .code-pane.active { display: block; }

        .status-pill {
            display: inline-flex;
            align-items: center;
            gap: 5px;
            font-family: 'JetBrains Mono', monospace;
            font-size: 10.5px;
            font-weight: 700;
            color: #34d399;
        }
        .status-dot { width: 7px; height: 7px; border-radius: 99px; background: #10b981; }

        .hidden { display: none !important; }

        @media (max-width: 1180px) {
            .ep-card { grid-template-columns: 1fr; }
            .guide-grid { grid-template-columns: 1fr; }
        }
        @media (max-width: 860px) {
            .sidebar { display: none; }
            .main { margin-left: 0; padding: 20px 16px 60px; }
        }
    </style>
</head>
<body>
    {{-- Top Bar --}}
    <header class="topbar">
        <div class="topbar-left">
            <a href="/admin" class="brand-wrap">
                <span class="brand-logo-box">
                    <img src="{{ asset('images/bee2bix-logo.png') }}" alt="Bee2Bix" />
                </span>
            </a>
            <span class="pill pill-emerald">REST API v1.0</span>
            <span class="pill pill-sky">Super Admin Only</span>
            <span class="pill pill-honey">{{ $totalEndpoints }} Endpoints</span>
        </div>
        <div>
            <a href="/admin" class="back-btn">&larr; Back to Admin Panel</a>
        </div>
    </header>

    <div class="layout">
        {{-- Left Endpoint Search & Navigation Sidebar --}}
        <aside class="sidebar">
            <div class="sidebar-search">
                <input id="apiSearchInput" type="text" placeholder="Search endpoints, paths, roles..." autocomplete="off" />
            </div>
            <nav class="sidebar-nav" id="sidebarNav">
                @foreach ($groups as $group)
                    <div class="nav-group-block" data-nav-group>
                        <div class="nav-cat">{{ $group['category'] }}</div>
                        @foreach ($group['sections'] as $section)
                            <div class="nav-section-block" data-nav-section>
                                <div class="nav-sec-title">
                                    <span class="nav-sec-dot"></span>
                                    <span>{{ $section['title'] }}</span>
                                </div>
                                @foreach ($section['endpoints'] as $ep)
                                    <a
                                        href="#ep-{{ $ep['id'] }}"
                                        class="nav-item"
                                        data-nav-endpoint
                                        data-search="{{ strtolower($ep['title'] . ' ' . $ep['path'] . ' ' . $ep['method'] . ' ' . $ep['role'] . ' ' . $section['title']) }}"
                                    >
                                        <span class="nav-item-label">{{ $ep['title'] }}</span>
                                        <span class="m-badge m-{{ $ep['method'] }}">{{ $ep['method'] }}</span>
                                    </a>
                                @endforeach
                            </div>
                        @endforeach
                    </div>
                @endforeach
            </nav>
            <div class="sidebar-foot">
                <span>{{ $user->email }}</span>
                <span class="mono">v1.0</span>
            </div>
        </aside>

        {{-- Main API Reference Area --}}
        <main class="main">
            <h1 class="hero-title">API Reference</h1>
            <p class="hero-desc">
                Welcome to the Bee2Bix Core REST API v1 documentation for mobile app development (Flutter / React Native) and external integrations.
                Every endpoint below is live and includes Postman-ready Authorization, Headers, copyable Raw JSON / form-data Request Bodies, cURL commands, and Response Examples.
            </p>

            <div class="meta-bar">
                <div class="meta-chip">
                    <span class="meta-chip-label">BASE URL:</span>
                    <span class="meta-chip-val mono">{{ $baseUrl }}</span>
                    <button type="button" class="copy-mini" data-copy="{{ $baseUrl }}">Copy</button>
                </div>
                <div class="meta-chip">
                    <span class="meta-chip-label">AUTH HEADER:</span>
                    <span class="meta-chip-val mono">Authorization: Bearer &lt;token&gt;</span>
                    <button type="button" class="copy-mini" data-copy="Authorization: Bearer ">Copy</button>
                </div>
            </div>

            {{-- 3 Postman Quick Start Cards --}}
            <div class="guide-grid">
                <div class="guide-card">
                    <div class="guide-card-title" style="color: #F5B942;">1. POSTMAN AUTHORIZATION TAB</div>
                    <p>Call <code>POST /api/v1/auth/login</code> first and copy <code>token</code>. On all protected routes, set <strong>Type &rarr; Bearer Token</strong> and paste the token. (Public routes use <strong>No Auth</strong>.)</p>
                </div>
                <div class="guide-card">
                    <div class="guide-card-title" style="color: #38bdf8;">2. POSTMAN HEADERS TAB</div>
                    <p>Always add <code>Accept: application/json</code>. For JSON bodies, add <code>Content-Type: application/json</code> (auto-added when selecting <code>raw &rarr; JSON</code>).</p>
                </div>
                <div class="guide-card">
                    <div class="guide-card-title" style="color: #34d399;">3. POSTMAN BODY TAB</div>
                    <p>Click <strong>Copy JSON</strong> on any endpoint and paste into <strong>Body &rarr; raw &rarr; JSON</strong>. For file uploads (logos / bank slips), switch to <strong>Body &rarr; form-data</strong>.</p>
                </div>
            </div>

            {{-- Sections & Endpoint Cards --}}
            @foreach ($groups as $group)
                @foreach ($group['sections'] as $section)
                    <section class="api-section" id="sec-{{ $section['id'] }}" data-doc-section>
                        <div class="sec-header">
                            <div class="sec-header-top">
                                <h2 class="sec-title">{{ $section['title'] }}</h2>
                                <span class="pill pill-slate">{{ $section['badge'] }}</span>
                            </div>
                            <p class="sec-desc">{{ $section['description'] }}</p>
                        </div>

                        @foreach ($section['endpoints'] as $ep)
                            @php
                                $fullUrl = $rootUrl . $ep['path'];
                                $isProtected = $ep['auth'] === 'sanctum';
                                $hasJson = $ep['request_example'] !== null;
                                $isFormData = $ep['body_type'] === 'form-data';
                                $prettyRequest = $hasJson ? json_encode($ep['request_example'], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) : null;
                                $prettyResponse = json_encode($ep['response_example'], JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);

                                $headersText = "Accept: application/json";
                                if ($isProtected) {
                                    $headersText .= "\nAuthorization: Bearer {{token}}";
                                }
                                if ($ep['body_type'] === 'json') {
                                    $headersText .= "\nContent-Type: application/json";
                                } elseif ($isFormData) {
                                    $headersText .= "\nContent-Type: multipart/form-data";
                                }

                                $formDataText = '';
                                if ($isFormData && is_array($ep['request_example'])) {
                                    $lines = [];
                                    foreach ($ep['request_example'] as $k => $v) {
                                        $lines[] = "{$k} = " . (is_scalar($v) ? (string) $v : json_encode($v));
                                    }
                                    $formDataText = implode("\n", $lines);
                                }

                                $curlLines = ["curl -X {$ep['method']} \"{$fullUrl}\" \\"];
                                $curlLines[] = "  -H \"Accept: application/json\" \\";
                                if ($isProtected) {
                                    $curlLines[] = "  -H \"Authorization: Bearer YOUR_SANCTUM_TOKEN\" \\";
                                }
                                if ($ep['body_type'] === 'json' && $prettyRequest) {
                                    $curlLines[] = "  -H \"Content-Type: application/json\" \\";
                                    $curlLines[] = "  -d '" . json_encode($ep['request_example'], JSON_UNESCAPED_SLASHES) . "'";
                                } elseif ($isFormData && is_array($ep['request_example'])) {
                                    $lastIdx = count($ep['request_example']) - 1;
                                    $idx = 0;
                                    foreach ($ep['request_example'] as $k => $v) {
                                        $suffix = $idx < $lastIdx ? ' \\' : '';
                                        $curlLines[] = "  -F \"{$k}=" . (is_scalar($v) ? (string) $v : json_encode($v)) . "\"{$suffix}";
                                        $idx++;
                                    }
                                } else {
                                    $last = array_pop($curlLines);
                                    $curlLines[] = rtrim($last, ' \\');
                                }
                                $curlCmd = implode("\n", $curlLines);

                                $bodyBadge = match ($ep['body_type']) {
                                    'json' => 'Body: Raw / JSON',
                                    'form-data' => 'Body: form-data / JSON',
                                    default => 'Body: None',
                                };
                            @endphp

                            <article
                                class="ep-card"
                                id="ep-{{ $ep['id'] }}"
                                data-doc-endpoint
                                data-search="{{ strtolower($ep['title'] . ' ' . $ep['path'] . ' ' . $ep['method'] . ' ' . $ep['role'] . ' ' . $section['title'] . ' ' . $ep['description']) }}"
                            >
                                {{-- Left Column: Endpoint Spec + Postman Config + Parameters --}}
                                <div>
                                    <div class="ep-title-row">
                                        <h3 class="ep-title">{{ $ep['title'] }}</h3>
                                        @if ($isProtected)
                                            <span class="pill pill-honey">Sanctum Bearer</span>
                                        @else
                                            <span class="pill pill-emerald">Public</span>
                                        @endif
                                        <span class="pill pill-sky">{{ $ep['role'] }}</span>
                                        @if ($isFormData)
                                            <span class="pill pill-purple">multipart/form-data</span>
                                        @endif
                                    </div>

                                    <p class="ep-desc">{{ $ep['description'] }}</p>

                                    <div class="url-box">
                                        <div class="url-left">
                                            <span class="m-badge m-{{ $ep['method'] }}">{{ $ep['method'] }}</span>
                                            <span class="url-path">{{ $ep['path'] }}</span>
                                        </div>
                                        <button type="button" class="copy-mini" data-copy="{{ $fullUrl }}">Copy URL</button>
                                    </div>

                                    {{-- Postman Request Configuration --}}
                                    <div class="pm-box">
                                        <div class="pm-head">
                                            <span>POSTMAN REQUEST CONFIGURATION</span>
                                            <span class="pm-body-tag">{{ $bodyBadge }}</span>
                                        </div>
                                        <div class="pm-cols">
                                            <div class="pm-col">
                                                <div class="pm-col-label" style="color: #F5B942;">AUTHORIZATION TAB</div>
                                                @if ($isProtected)
                                                    <div style="font-weight: 700; color: #f8fafc;">Bearer Token</div>
                                                    <div style="color: #94a3b8; font-size: 11px;">Token: <code class="mono" style="color: #F5B942;">@{{token}}</code></div>
                                                @else
                                                    <div style="font-weight: 700; color: #f8fafc;">No Auth</div>
                                                    <div style="color: #94a3b8; font-size: 11px;">Public (No login required)</div>
                                                @endif
                                            </div>
                                            <div class="pm-col">
                                                <div class="pm-col-label" style="color: #38bdf8;">HEADERS TAB</div>
                                                <div class="mono" style="font-size: 11px; color: #cbd5e1;">Accept: application/json</div>
                                                @if ($ep['body_type'] === 'json')
                                                    <div class="mono" style="font-size: 11px; color: #cbd5e1;">Content-Type: application/json</div>
                                                @elseif ($isFormData)
                                                    <div class="mono" style="font-size: 11px; color: #cbd5e1;">Content-Type: multipart/form-data</div>
                                                @endif
                                            </div>
                                        </div>
                                    </div>

                                    {{-- Parameters Table --}}
                                    <div class="params-label">PARAMETERS</div>
                                    @if (empty($ep['parameters']))
                                        <div class="params-empty">No request parameters required.</div>
                                    @else
                                        <table class="params-tbl">
                                            <thead>
                                                <tr>
                                                    <th>Field</th>
                                                    <th>Type</th>
                                                    <th>Status</th>
                                                    <th>Description</th>
                                                </tr>
                                            </thead>
                                            <tbody>
                                                @foreach ($ep['parameters'] as $param)
                                                    <tr>
                                                        <td class="p-field">{{ $param['field'] }}</td>
                                                        <td class="p-type">{{ $param['type'] }}</td>
                                                        <td>
                                                            @if ($param['required'])
                                                                <span class="p-req">required</span>
                                                            @else
                                                                <span class="p-opt">optional</span>
                                                            @endif
                                                        </td>
                                                        <td style="color: #cbd5e1;">{{ $param['description'] }}</td>
                                                    </tr>
                                                @endforeach
                                            </tbody>
                                        </table>
                                    @endif
                                </div>

                                {{-- Right Column: Postman Request Example + Response Example --}}
                                <div class="code-stack">
                                    <div class="code-panel" data-tab-group>
                                        <div class="code-head">
                                            <span class="code-head-title">REQUEST EXAMPLE (POSTMAN)</span>
                                            <div class="code-tabs">
                                                @if ($hasJson)
                                                    <button type="button" class="code-tab active" data-tab-btn="json">Raw JSON</button>
                                                @endif
                                                @if ($isFormData)
                                                    <button type="button" class="code-tab" data-tab-btn="form">form-data</button>
                                                @endif
                                                <button type="button" class="code-tab {{ ! $hasJson ? 'active' : '' }}" data-tab-btn="headers">Headers</button>
                                                <button type="button" class="code-tab" data-tab-btn="curl">cURL</button>
                                            </div>
                                        </div>

                                        @if ($hasJson)
                                            <div class="code-pane active" data-tab-pane="json">
                                                <div class="code-subhead">
                                                    <span>Body &rarr; raw &rarr; JSON</span>
                                                    <button type="button" class="copy-mini" data-copy="{{ $prettyRequest }}">Copy JSON</button>
                                                </div>
                                                <pre class="code-pre"><code>{{ $prettyRequest }}</code></pre>
                                            </div>
                                        @endif

                                        @if ($isFormData)
                                            <div class="code-pane" data-tab-pane="form">
                                                <div class="code-subhead">
                                                    <span>Body &rarr; form-data (for file uploads)</span>
                                                    <button type="button" class="copy-mini" data-copy="{{ $formDataText }}">Copy Keys</button>
                                                </div>
                                                <pre class="code-pre"><code>{{ $formDataText }}</code></pre>
                                            </div>
                                        @endif

                                        <div class="code-pane {{ ! $hasJson ? 'active' : '' }}" data-tab-pane="headers">
                                            <div class="code-subhead">
                                                <span>Authorization &amp; Headers</span>
                                                <button type="button" class="copy-mini" data-copy="{{ $headersText }}">Copy Headers</button>
                                            </div>
                                            <pre class="code-pre"><code>{{ $headersText }}</code></pre>
                                        </div>

                                        <div class="code-pane" data-tab-pane="curl">
                                            <div class="code-subhead">
                                                <span>Terminal / Postman Import</span>
                                                <button type="button" class="copy-mini" data-copy="{{ $curlCmd }}">Copy cURL</button>
                                            </div>
                                            <pre class="code-pre"><code>{{ $curlCmd }}</code></pre>
                                        </div>
                                    </div>

                                    {{-- Response Example --}}
                                    <div class="code-panel">
                                        <div class="code-head">
                                            <span class="code-head-title">RESPONSE EXAMPLE</span>
                                            <span class="status-pill">
                                                <span class="status-dot"></span>
                                                {{ $ep['response_status'] }}
                                            </span>
                                        </div>
                                        <div class="code-subhead">
                                            <span>application/json</span>
                                            <button type="button" class="copy-mini" data-copy="{{ $prettyResponse }}">Copy</button>
                                        </div>
                                        <pre class="code-pre"><code>{{ $prettyResponse }}</code></pre>
                                    </div>
                                </div>
                            </article>
                        @endforeach
                    </section>
                @endforeach
            @endforeach
        </main>
    </div>

    <script>
        // Tab switcher for Request Examples (Raw JSON / form-data / Headers / cURL)
        document.querySelectorAll('[data-tab-group]').forEach((group) => {
            const buttons = group.querySelectorAll('[data-tab-btn]');
            const panes = group.querySelectorAll('[data-tab-pane]');
            buttons.forEach((btn) => {
                btn.addEventListener('click', () => {
                    const target = btn.getAttribute('data-tab-btn');
                    buttons.forEach((b) => b.classList.toggle('active', b === btn));
                    panes.forEach((p) => p.classList.toggle('active', p.getAttribute('data-tab-pane') === target));
                });
            });
        });

        // Copy to clipboard buttons
        document.querySelectorAll('[data-copy]').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const text = btn.getAttribute('data-copy') || '';
                const original = btn.textContent;
                try {
                    await navigator.clipboard.writeText(text);
                } catch {
                    const ta = document.createElement('textarea');
                    ta.value = text;
                    document.body.appendChild(ta);
                    ta.select();
                    document.execCommand('copy');
                    document.body.removeChild(ta);
                }
                btn.textContent = 'Copied!';
                btn.style.color = '#34d399';
                setTimeout(() => {
                    btn.textContent = original;
                    btn.style.color = '';
                }, 1400);
            });
        });

        // Live endpoint search (filters both sidebar and main content cards)
        const searchInput = document.getElementById('apiSearchInput');
        if (searchInput) {
            searchInput.addEventListener('input', () => {
                const q = searchInput.value.trim().toLowerCase();

                document.querySelectorAll('[data-nav-endpoint]').forEach((el) => {
                    const hay = el.getAttribute('data-search') || '';
                    el.classList.toggle('hidden', q !== '' && !hay.includes(q));
                });

                document.querySelectorAll('[data-nav-section]').forEach((sec) => {
                    const visible = sec.querySelectorAll('[data-nav-endpoint]:not(.hidden)').length;
                    sec.classList.toggle('hidden', visible === 0);
                });

                document.querySelectorAll('[data-nav-group]').forEach((grp) => {
                    const visible = grp.querySelectorAll('[data-nav-section]:not(.hidden)').length;
                    grp.classList.toggle('hidden', visible === 0);
                });

                document.querySelectorAll('[data-doc-endpoint]').forEach((ep) => {
                    const hay = ep.getAttribute('data-search') || '';
                    ep.classList.toggle('hidden', q !== '' && !hay.includes(q));
                });

                document.querySelectorAll('[data-doc-section]').forEach((sec) => {
                    const visible = sec.querySelectorAll('[data-doc-endpoint]:not(.hidden)').length;
                    sec.classList.toggle('hidden', visible === 0);
                });
            });
        }

        // Highlight active sidebar item on click & scroll
        const navLinks = Array.from(document.querySelectorAll('[data-nav-endpoint]'));
        navLinks.forEach((link) => {
            link.addEventListener('click', () => {
                navLinks.forEach((l) => l.classList.remove('active'));
                link.classList.add('active');
            });
        });
        if (navLinks.length > 0) {
            navLinks[0].classList.add('active');
        }
    </script>
</body>
</html>
