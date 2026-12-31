<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Lexend:wght@300;400;500;600;700&family=Saira:wght@600;700;800&display=swap" rel="stylesheet">

<style>
    :root {
        --bee-navy: #142B3B;
        --bee-navy-light: #1E3F56;
        --bee-navy-dark: #0D1E2A;
        --bee-honey: #F5B942;
        --bee-honey-light: #F8CB6E;
        --bee-honey-dark: #D99C24;
        --bee-surface: #EAF0F3;
    }

    body.fi-body {
        font-family: 'Lexend', ui-sans-serif, system-ui, sans-serif;
    }

    html:not(.dark) body.fi-body {
        background-color: #F4F7F9;
        color: var(--bee-navy);
    }

    h1, h2, h3, h4, h5, h6,
    .fi-header-heading,
    .fi-simple-header-heading,
    .fi-section-header-heading,
    .fi-wi-stats-overview-stat-value {
        font-family: 'Saira', ui-sans-serif, system-ui, sans-serif !important;
        letter-spacing: -0.01em;
    }

    /* Bee2Bix Signature Navy Sidebar (Filament v5 Light Mode) */
    html:not(.dark) .fi-sidebar {
        background-color: var(--bee-navy) !important;
        border-inline-end: 1px solid rgba(255, 255, 255, 0.08);
    }

    html:not(.dark) .fi-sidebar-header {
        background-color: #ffffff !important;
        border-bottom: 2px solid var(--bee-honey);
    }

    html:not(.dark) .fi-sidebar-group-label {
        color: var(--bee-honey) !important;
        font-family: 'Saira', ui-sans-serif, system-ui, sans-serif;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.06em;
        font-size: 0.72rem;
    }

    html:not(.dark) .fi-sidebar-group-collapse-btn,
    html:not(.dark) .fi-sidebar-group-btn svg {
        color: rgba(234, 240, 243, 0.75) !important;
    }

    /* Default (Inactive) Sidebar Item */
    html:not(.dark) .fi-sidebar .fi-sidebar-item-btn {
        background-color: transparent !important;
        color: #EAF0F3 !important;
        border-radius: 0.75rem;
        transition: background-color 150ms ease, color 150ms ease;
    }

    html:not(.dark) .fi-sidebar .fi-sidebar-item-btn .fi-sidebar-item-label {
        color: #EAF0F3 !important;
        font-weight: 500;
    }

    html:not(.dark) .fi-sidebar .fi-sidebar-item-btn .fi-sidebar-item-icon,
    html:not(.dark) .fi-sidebar .fi-sidebar-item-btn svg {
        color: rgba(234, 240, 243, 0.85) !important;
    }

    /* Hover / Focus State for Inactive Sidebar Item */
    html:not(.dark) .fi-sidebar .fi-sidebar-item:not(.fi-active) > .fi-sidebar-item-btn:hover,
    html:not(.dark) .fi-sidebar .fi-sidebar-item:not(.fi-active) > .fi-sidebar-item-btn:focus-visible {
        background-color: var(--bee-navy-light) !important;
        color: #ffffff !important;
    }

    html:not(.dark) .fi-sidebar .fi-sidebar-item:not(.fi-active) > .fi-sidebar-item-btn:hover .fi-sidebar-item-label,
    html:not(.dark) .fi-sidebar .fi-sidebar-item:not(.fi-active) > .fi-sidebar-item-btn:focus-visible .fi-sidebar-item-label {
        color: #ffffff !important;
    }

    html:not(.dark) .fi-sidebar .fi-sidebar-item:not(.fi-active) > .fi-sidebar-item-btn:hover .fi-sidebar-item-icon,
    html:not(.dark) .fi-sidebar .fi-sidebar-item:not(.fi-active) > .fi-sidebar-item-btn:hover svg,
    html:not(.dark) .fi-sidebar .fi-sidebar-item:not(.fi-active) > .fi-sidebar-item-btn:focus-visible .fi-sidebar-item-icon,
    html:not(.dark) .fi-sidebar .fi-sidebar-item:not(.fi-active) > .fi-sidebar-item-btn:focus-visible svg {
        color: var(--bee-honey) !important;
    }

    /* Active Sidebar Item (Honey Background + Navy Dark Text & Icon) */
    html:not(.dark) .fi-sidebar .fi-sidebar-item.fi-active > .fi-sidebar-item-btn {
        background-color: var(--bee-honey) !important;
        color: var(--bee-navy-dark) !important;
        box-shadow: 0 6px 16px -6px rgba(245, 185, 66, 0.55);
    }

    html:not(.dark) .fi-sidebar .fi-sidebar-item.fi-active > .fi-sidebar-item-btn:hover {
        background-color: var(--bee-honey-light) !important;
    }

    html:not(.dark) .fi-sidebar .fi-sidebar-item.fi-active > .fi-sidebar-item-btn .fi-sidebar-item-label {
        color: var(--bee-navy-dark) !important;
        font-weight: 700 !important;
    }

    html:not(.dark) .fi-sidebar .fi-sidebar-item.fi-active > .fi-sidebar-item-btn .fi-sidebar-item-icon,
    html:not(.dark) .fi-sidebar .fi-sidebar-item.fi-active > .fi-sidebar-item-btn svg {
        color: var(--bee-navy-dark) !important;
    }

    /* Sidebar Item Badges */
    html:not(.dark) .fi-sidebar .fi-sidebar-item.fi-active .fi-badge {
        background-color: var(--bee-navy) !important;
        color: #ffffff !important;
    }

    html:not(.dark) .fi-sidebar .fi-sidebar-item:not(.fi-active) .fi-badge {
        background-color: rgba(245, 185, 66, 0.2) !important;
        color: var(--bee-honey-light) !important;
    }

    /* Topbar & Cards */
    html:not(.dark) .fi-topbar {
        background-color: #ffffff;
        border-bottom: 1px solid #DCE5EA;
    }

    html:not(.dark) .fi-header-heading {
        color: var(--bee-navy);
        font-weight: 800;
    }

    /* Primary Button Polish */
    html:not(.dark) .fi-btn.fi-color-primary {
        background-color: var(--bee-navy);
        color: #ffffff;
    }

    html:not(.dark) .fi-btn.fi-color-primary svg {
        color: var(--bee-honey) !important;
    }

    html:not(.dark) .fi-btn.fi-color-primary:hover {
        background-color: var(--bee-navy-light);
    }
</style>
