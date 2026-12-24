<style>
    .fi-body.fi-panel-admin,
    .fi-body.fi-panel-participant {
        background: #fff;
    }

    .fi-body.fi-panel-admin .fi-page-header-heading,
    .fi-body.fi-panel-participant .fi-page-header-heading {
        letter-spacing: -0.025em;
    }

    .fi-body.fi-panel-admin .collectiva-admin-settings {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 21rem), 1fr));
        gap: 1.25rem;
        align-items: start;
    }

    .fi-body.fi-panel-admin .collectiva-admin-section-content {
        display: grid;
        justify-items: start;
        gap: 1rem;
        line-height: 1.6;
    }

    .fi-body.fi-panel-admin .collectiva-admin-readiness-edition {
        margin-bottom: 1rem;
        color: #37265f;
        font-size: 1.125rem;
        font-weight: 700;
    }

    .fi-body.fi-panel-admin .collectiva-admin-checks { display: grid; gap: .75rem; }
    .fi-body.fi-panel-admin .collectiva-admin-check {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: .5rem 1rem;
        padding: .75rem 0;
        border-bottom: 1px solid #e6e1f5;
    }
    .fi-body.fi-panel-admin .collectiva-admin-check p { margin-top: .25rem; font-size: .875rem; color: #526168; }
    .dark .fi-body.fi-panel-admin .collectiva-admin-readiness-edition { color: #e6e1f5; }
    .dark .fi-body.fi-panel-admin .collectiva-admin-check { border-color: #433a58; }
    .dark .fi-body.fi-panel-admin .collectiva-admin-check p { color: #b8c1c5; }

    .fi-body.fi-panel-admin .fi-sidebar-nav-groups,
    .fi-body.fi-panel-participant .fi-sidebar-nav-groups {
        gap: 1rem;
    }

    .fi-body.fi-panel-admin .fi-wi-stats-overview-stat,
    .fi-body.fi-panel-participant .fi-wi-stats-overview-stat {
        border-top: 3px solid #5b4b9a;
    }

    .dark .fi-body.fi-panel-admin,
    .dark .fi-body.fi-panel-participant {
        background: #101018;
        color: #f5f3fb;
    }

    .dark .fi-body.fi-panel-admin .fi-sidebar,
    .dark .fi-body.fi-panel-participant .fi-sidebar,
    .dark .fi-body.fi-panel-admin .fi-topbar,
    .dark .fi-body.fi-panel-participant .fi-topbar {
        background: #191924;
    }

    .dark .fi-body.fi-panel-admin .fi-wi-stats-overview-stat,
    .dark .fi-body.fi-panel-participant .fi-wi-stats-overview-stat {
        background: #222231;
        border-top-color: #fbb83b;
    }

    .fi-body.fi-panel-participant .collectiva-intro,
    .fi-body.fi-panel-participant .collectiva-footnote {
        color: #526168;
        line-height: 1.6;
    }

    .fi-body.fi-panel-participant .collectiva-portal-name { color: #37265f; font-size: .8rem; font-weight: 800; white-space: nowrap; }
    .dark .fi-body.fi-panel-participant .collectiva-portal-name { color: #e6e1f5; }

    .fi-body.fi-panel-participant .collectiva-footnote { font-size: .875rem; }
    .fi-body.fi-panel-participant { background: #f6f7fc; }
    .fi-body.fi-panel-participant .fi-page-header-heading { color: #37265f; font-weight: 800; }
    .fi-body.fi-panel-participant .fi-section { border-radius: 1rem; }
    .fi-body.fi-panel-participant .fi-page:has(.collectiva-choose-page) .fi-page-header-main-ctn { max-width: 72rem; margin-inline: auto; gap: 1rem; padding-block: 1.25rem 2rem; }
    .fi-body.fi-panel-participant .fi-page:has(.collectiva-choose-page) .fi-header-heading { font-size: clamp(1.5rem, 2.2vw, 1.875rem); font-weight: 700; letter-spacing: -0.025em; color: #37265f; }
    .fi-body.fi-panel-participant .fi-page:has(.collectiva-choose-page) .fi-header-subheading { margin-top: .25rem; max-width: 44rem; font-size: .9375rem; line-height: 1.5; color: #5d5773; }
    .dark .fi-body.fi-panel-participant .fi-page:has(.collectiva-choose-page) .fi-header-heading { color: #f3effc; }
    .dark .fi-body.fi-panel-participant .fi-page:has(.collectiva-choose-page) .fi-header-subheading { color: #bcb6d1; }
    .fi-body.fi-panel-participant .collectiva-choose-page { display: grid; gap: 1rem; }
    .fi-body.fi-panel-participant .collectiva-participant-banner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .875rem 1.25rem; padding: .875rem 1.125rem; border-radius: .875rem; background: linear-gradient(135deg, #f3effc 0%, #eae3f9 100%); border: 1px solid #dbd1f2; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-banner-rule { display: flex; align-items: flex-start; gap: .75rem; flex: 1 1 20rem; min-width: 0; }
    .fi-body.fi-panel-participant .collectiva-banner-icon { display: grid; place-items: center; width: 2rem; height: 2rem; flex: none; border-radius: .55rem; background: #ffffff; color: #5b4b9a; box-shadow: 0 1px 2px rgba(55, 38, 95, .08); }
    .fi-body.fi-panel-participant .collectiva-banner-icon svg { width: 1.125rem; height: 1.125rem; }
    .fi-body.fi-panel-participant .collectiva-banner-copy strong { display: block; font-size: .9375rem; font-weight: 700; line-height: 1.3; }
    .fi-body.fi-panel-participant .collectiva-banner-copy p { margin-top: .15rem; font-size: .8125rem; line-height: 1.45; color: #554875; }
    .fi-body.fi-panel-participant .collectiva-banner-edition { display: grid; gap: .125rem; min-width: 13.5rem; padding: .5rem .85rem; border-radius: .65rem; background: rgba(255, 255, 255, .78); border: 1px solid #dfd7f3; }
    .fi-body.fi-panel-participant .collectiva-banner-edition-label { font-size: .6875rem; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: #5b4b9a; }
    .fi-body.fi-panel-participant .collectiva-banner-edition strong { font-size: .9375rem; font-weight: 700; line-height: 1.25; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-banner-edition p { display: inline-flex; align-items: center; gap: .35rem; margin-top: .1rem; font-size: .75rem; line-height: 1.35; color: #554875; }
    .fi-body.fi-panel-participant .collectiva-banner-edition p svg { width: .875rem; height: .875rem; flex: none; color: #5b4b9a; }
    .dark .fi-body.fi-panel-participant .collectiva-participant-banner { background: linear-gradient(135deg, #221d33 0%, #2a2240 100%); border-color: #3f345d; color: #f3effc; }
    .dark .fi-body.fi-panel-participant .collectiva-banner-icon { background: #31274a; color: #d5c8f7; }
    .dark .fi-body.fi-panel-participant .collectiva-banner-copy p { color: #c8bfe2; }
    .dark .fi-body.fi-panel-participant .collectiva-banner-edition { background: rgba(255, 255, 255, .05); border-color: #463b66; }
    .dark .fi-body.fi-panel-participant .collectiva-banner-edition-label { color: #cbbdf6; }
    .dark .fi-body.fi-panel-participant .collectiva-banner-edition strong { color: #f5f3fb; }
    .dark .fi-body.fi-panel-participant .collectiva-banner-edition p { color: #c8bfe2; }
    .dark .fi-body.fi-panel-participant .collectiva-banner-edition p svg { color: #cbbdf6; }
    .fi-body.fi-panel-participant .collectiva-consent-section { border: 1px solid #e2dcf2; box-shadow: 0 1px 2px rgba(55, 38, 95, .04); }
    .fi-body.fi-panel-participant .collectiva-consent-box { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem 1.25rem; align-items: center; }
    @media (min-width: 56rem) { .fi-body.fi-panel-participant .collectiva-consent-box { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); } }
    .fi-body.fi-panel-participant .collectiva-consent-heading { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; }
    .fi-body.fi-panel-participant .collectiva-consent-icon { display: grid; place-items: center; width: 1.625rem; height: 1.625rem; border-radius: .45rem; background: #ede8fa; color: #5b4b9a; flex: none; }
    .fi-body.fi-panel-participant .collectiva-consent-icon svg { width: 1rem; height: 1rem; }
    .fi-body.fi-panel-participant .collectiva-consent-heading h2 { font-size: .9375rem; font-weight: 700; line-height: 1.3; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-consent-tag { padding: .1rem .45rem; border-radius: 999px; background: #fef3c7; color: #92400e; font-size: .6875rem; font-weight: 700; letter-spacing: .02em; }
    .fi-body.fi-panel-participant .collectiva-consent-copy p { margin-top: .35rem; font-size: .8125rem; line-height: 1.45; color: #56506b; }
    .fi-body.fi-panel-participant .collectiva-consent-control { display: grid; gap: .45rem; }
    .fi-body.fi-panel-participant .collectiva-consent-checkbox { display: flex; align-items: flex-start; gap: .625rem; padding: .625rem .8rem; border: 1px solid #dcd4f0; border-radius: .65rem; background: #f8f6fd; cursor: pointer; font-size: .8125rem; font-weight: 600; line-height: 1.4; color: #2b2345; transition: border-color 150ms ease, background-color 150ms ease; }
    .fi-body.fi-panel-participant .collectiva-consent-checkbox:hover { border-color: #b7a8e2; background: #f3effc; }
    .fi-body.fi-panel-participant .collectiva-consent-checkbox:has(input:checked) { border-color: #5b4b9a; background: #efeafb; }
    .fi-body.fi-panel-participant .collectiva-consent-checkbox input { width: 1rem; height: 1rem; margin-top: .125rem; flex: none; accent-color: #5b4b9a; border-radius: .25rem; cursor: pointer; }
    .fi-body.fi-panel-participant .collectiva-consent-checkbox input:focus-visible { outline: 2px solid #fbb83b; outline-offset: 2px; }
    .fi-body.fi-panel-participant .collectiva-consent-error { display: flex; align-items: center; gap: .375rem; padding: .45rem .65rem; border-radius: .5rem; background: #fef2f2; border: 1px solid #fecaca; color: #991b1b; font-size: .78rem; font-weight: 600; }
    .fi-body.fi-panel-participant .collectiva-consent-error svg { width: 1rem; height: 1rem; flex: none; }
    .dark .fi-body.fi-panel-participant .collectiva-consent-section { border-color: #3d3457; }
    .dark .fi-body.fi-panel-participant .collectiva-consent-icon { background: #31274a; color: #d5c8f7; }
    .dark .fi-body.fi-panel-participant .collectiva-consent-heading h2 { color: #f3effc; }
    .dark .fi-body.fi-panel-participant .collectiva-consent-tag { background: #45351a; color: #fcd34d; }
    .dark .fi-body.fi-panel-participant .collectiva-consent-copy p { color: #c0b9d5; }
    .dark .fi-body.fi-panel-participant .collectiva-consent-checkbox { background: #262138; border-color: #463c65; color: #f3effc; }
    .dark .fi-body.fi-panel-participant .collectiva-consent-checkbox:hover { background: #2d2742; border-color: #6d5ea1; }
    .dark .fi-body.fi-panel-participant .collectiva-consent-checkbox:has(input:checked) { background: #332952; border-color: #9e8be0; }
    .dark .fi-body.fi-panel-participant .collectiva-consent-error { background: #3c1f24; border-color: #7f2e39; color: #fecaca; }
    .fi-body.fi-panel-participant .collectiva-history-banner { display: flex; align-items: center; justify-content: space-between; gap: 1rem; overflow: hidden; min-height: 9rem; padding: 1.5rem 2rem; border-radius: 1rem; background: linear-gradient(120deg, #e6e1f5, #cdd6fa); color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-history-banner h2 { font-size: 1.5rem; font-weight: 800; }
    .fi-body.fi-panel-participant .collectiva-history-banner p { max-width: 32rem; margin-top: .4rem; line-height: 1.5; }
    .fi-body.fi-panel-participant .collectiva-history-banner img { width: 9rem; max-height: 8rem; object-fit: contain; }
    .fi-body.fi-panel-participant .collectiva-information-hero { display: flex; align-items: center; justify-content: space-between; min-height: 9rem; padding: 1.5rem 2rem; overflow: hidden; border-radius: 1rem; background: linear-gradient(120deg, #37265f, #5b4b9a); color: white; }
    .fi-body.fi-panel-participant .collectiva-information-hero span { display: block; font-weight: 700; font-size: .8rem; }
    .fi-body.fi-panel-participant .collectiva-information-hero strong { display: block; margin-top: .5rem; font-size: clamp(1.3rem, 3vw, 2rem); font-weight: 800; line-height: 1.1; }
    .fi-body.fi-panel-participant .collectiva-information-hero img { width: 10rem; max-height: 9rem; object-fit: contain; }
    .fi-body.fi-panel-participant .collectiva-information-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; }
    @media (min-width: 64rem) { .fi-body.fi-panel-participant .collectiva-information-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .fi-body.fi-panel-participant .collectiva-information-list { display: grid; gap: .8rem; }
    .fi-body.fi-panel-participant .collectiva-information-list > :is(a, div) { display: grid; gap: .2rem; padding-bottom: .6rem; border-bottom: 1px solid #e6e1f5; }
    .fi-body.fi-panel-participant .collectiva-information-list span { color: #526168; font-size: .8rem; }
    .fi-body.fi-panel-participant .collectiva-information-list .collectiva-information-link { color: #5b4b9a; font-weight: 700; border: 0; }
    .fi-body.fi-panel-participant .collectiva-information-guides { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: .75rem; }
    .fi-body.fi-panel-participant .collectiva-information-guides a { display: flex; justify-content: space-between; gap: .5rem; padding: 1rem; border-radius: .75rem; background: #f4f1fa; color: #37265f; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-information-note { padding: 1rem; border-radius: .75rem; background: #e6e1f5; color: #37265f; line-height: 1.5; }
    .fi-body.fi-panel-participant .collectiva-information-note p { margin-top: .4rem; }
    .fi-body.fi-panel-participant .collectiva-information-heading { font-size: 1.25rem; font-weight: 800; }
    @media (max-width: 40rem) { .fi-body.fi-panel-participant .collectiva-history-banner { padding: 1.25rem; } .fi-body.fi-panel-participant .collectiva-history-banner img { width: 5rem; } }
    .fi-body.fi-panel-participant .collectiva-profile-layout { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.25rem; align-items: start; }
    .fi-body.fi-panel-participant .collectiva-profile-banner { display: flex; align-items: center; justify-content: space-between; gap: 1rem; overflow: hidden; min-height: 6rem; padding: 1rem 1.5rem; border-radius: 1rem; background: linear-gradient(110deg, #f1eefb, #cdd6fa); color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-profile-banner strong { font-size: 1.2rem; font-weight: 800; }
    .fi-body.fi-panel-participant .collectiva-profile-banner p { margin-top: .3rem; }
    .fi-body.fi-panel-participant .collectiva-profile-banner img { width: 7rem; max-height: 5rem; object-fit: contain; }
    .fi-body.fi-panel-participant .collectiva-profile-card { display: grid; justify-items: center; gap: .75rem; padding: 1.5rem; border: 1px solid #e6e1f5; border-radius: 1rem; background: white; text-align: center; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-profile-avatar { display: grid; place-items: center; width: 9rem; height: 9rem; border: 4px solid white; outline: 1px solid #d8d2ee; border-radius: 50%; object-fit: cover; background: #e6e1f5; color: #5b4b9a; font-size: 3rem; font-weight: 800; }
    .collectiva-profile-photo-editor { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: start; gap: .875rem; padding: 1rem; background: #f8f6fc; border: 1px solid #e6e1f5; border-radius: .875rem; }
    .fi-body.fi-panel-participant .collectiva-profile-photo-editor .collectiva-profile-avatar { width: 3.5rem; height: 3.5rem; border-width: 2px; font-size: 1.375rem; }
    .collectiva-profile-photo-copy { display: grid; gap: .25rem; overflow-wrap: anywhere; }
    .collectiva-profile-photo-copy h3 { font-size: .9375rem; font-weight: 700; color: #37265f; }
    .collectiva-profile-photo-copy > p, .collectiva-profile-photo-picker small { font-size: .8125rem; line-height: 1.45; color: #625b76; }
    .collectiva-profile-photo-picker, .collectiva-profile-photo-copy [data-selected-file] { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
    .collectiva-profile-photo-picker label { position: relative; cursor: pointer; }
    .collectiva-profile-photo-picker input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
    .collectiva-profile-photo-picker label:focus-within { outline: 2px solid #5b4b9a; outline-offset: 2px; }
    .collectiva-profile-editor .fi-modal-footer .fi-btn.fi-color-primary { background: #5b4b9a; color: white; }
    .dark .collectiva-profile-photo-editor { background: #262138; border-color: #463c65; }
    .dark .collectiva-profile-photo-copy h3 { color: #ede8fa; }
    .dark .collectiva-profile-photo-copy > p, .dark .collectiva-profile-photo-picker small { color: #c8bfe2; }
    .fi-body.fi-panel-participant .collectiva-profile-details { min-width: 0; }
    .fi-body.fi-panel-participant .collectiva-profile-actions { display: flex; justify-content: flex-end; margin-top: 1rem; }
    .fi-body.fi-panel-participant .collectiva-profile-photo-link { color: #5b4b9a; font-size: .875rem; font-weight: 700; text-decoration: underline; }
    .dark .fi-body.fi-panel-participant .collectiva-profile-photo-link { color: #d3c9ef; }
    .fi-body.fi-panel-participant .collectiva-profile-card span { padding: .25rem .75rem; border-radius: 999px; background: #e6e1f5; font-size: .8rem; }
    .fi-body.fi-panel-participant .collectiva-profile-card p { border-top: 1px solid #e6e1f5; padding-top: 1rem; font-size: .875rem; line-height: 1.5; }
    @media (min-width: 64rem) { .fi-body.fi-panel-participant .collectiva-profile-layout { grid-template-columns: 16rem minmax(0, 1fr); } }
    .dark .fi-body.fi-panel-participant .collectiva-profile-card { background: #222231; color: #f5f3fb; border-color: #433a58; }
    .dark .fi-body.fi-panel-participant .collectiva-profile-card span { color: #37265f; }
    .dark .fi-body.fi-panel-participant .fi-page-header-heading { color: #e6e1f5; }
    .fi-body.fi-panel-participant .collectiva-settings-grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 21rem), 1fr));
        gap: 1.25rem;
        align-items: start;
    }
    .fi-body.fi-panel-participant .collectiva-help-list { display: grid; gap: 1rem; }
    .fi-body.fi-panel-participant .collectiva-registration-summary { display: grid; gap: 1.25rem; padding: 1.5rem; border: 1px solid #e6e1f5; border-radius: 1rem; background: white; }
    .fi-body.fi-panel-participant .collectiva-registration-heading { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: .75rem; }
    .fi-body.fi-panel-participant .collectiva-registration-heading span, .fi-body.fi-panel-participant .collectiva-registration-meta span { display: block; font-size: .8rem; color: #526168; }
    .fi-body.fi-panel-participant .collectiva-registration-heading h2 { color: #37265f; font-size: 1.3rem; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-registration-meta { display: flex; flex-wrap: wrap; gap: 1rem 3rem; }
    .fi-body.fi-panel-participant .collectiva-registration-meta small, .fi-body.fi-panel-participant .collectiva-registration-journey small { display: block; font-size: .8rem; }
    .fi-body.fi-panel-participant .collectiva-registration-journey { display: flex; flex-wrap: wrap; gap: 1rem 2rem; }
    .fi-body.fi-panel-participant .collectiva-registration-journey li { display: flex; align-items: center; gap: .5rem; }
    .fi-body.fi-panel-participant .collectiva-registration-journey li > span { display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 50%; background: #e6e1f5; color: #37265f; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-status-history { border-left: 2px solid #d7d1e8; padding-left: 1rem; }
    .fi-body.fi-panel-participant :is(.collectiva-checklist, .collectiva-guide-content details) summary { cursor: pointer; font-weight: 700; }
    .fi-body.fi-panel-participant :is(.collectiva-checklist, .collectiva-guide-content details) ul { display: grid; gap: .4rem; margin-top: .75rem; padding-left: 1.25rem; list-style: disc; }
    .fi-body.fi-panel-participant .collectiva-guide-nav { display: flex; flex-wrap: wrap; gap: .5rem; }
    .fi-body.fi-panel-participant .collectiva-guide-nav a { padding: .6rem .8rem; border: 1px solid #d7d1e8; border-radius: .7rem; color: #5b4b9a; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-guide-list, .fi-body.fi-panel-participant .collectiva-guide-content { display: grid; gap: 1rem; }
    .fi-body.fi-panel-participant .collectiva-guide-content details { padding: .75rem 0; border-top: 1px solid #e6e1f5; }
    .fi-body.fi-panel-participant .collectiva-guide-content a { color: #5b4b9a; text-decoration: underline; font-weight: 600; }
    .fi-body.fi-panel-participant .collectiva-theme-options { display: flex; flex-wrap: wrap; gap: .75rem; }
    .fi-body.fi-panel-participant .collectiva-theme-options button { display: grid; gap: .5rem; min-width: 6rem; padding: .65rem; text-align: left; border: 1px solid #d7d1e8; border-radius: .75rem; font-weight: 600; }
    .fi-body.fi-panel-participant .collectiva-theme-options button[aria-pressed="true"] { outline: 2px solid #5b4b9a; outline-offset: 1px; }
    .fi-body.fi-panel-participant .collectiva-theme-preview { display: block; width: 5rem; height: 2.5rem; border: 1px solid #c9c3d9; border-radius: .35rem; }
    .fi-body.fi-panel-participant .collectiva-theme-preview.is-light { background: linear-gradient(90deg, #e6e1f5 30%, white 30%); }
    .fi-body.fi-panel-participant .collectiva-theme-preview.is-dark { background: linear-gradient(90deg, #37265f 30%, #222231 30%); }
    .fi-body.fi-panel-participant .collectiva-theme-preview.is-system { background: linear-gradient(90deg, #e6e1f5 50%, #222231 50%); }
    .dark .fi-body.fi-panel-participant .collectiva-registration-summary { background: #222231; border-color: #433a58; }
    .dark .fi-body.fi-panel-participant :is(.collectiva-registration-heading h2, .collectiva-guide-nav a, .collectiva-guide-content a) { color: #e6e1f5; }
    .dark .fi-body.fi-panel-participant :is(.collectiva-registration-heading span, .collectiva-registration-meta span) { color: #c9c3d9; }
    .fi-body.fi-panel-participant :is(.collectiva-guide-nav a, .collectiva-theme-options button, .collectiva-checklist summary, .collectiva-guide-content summary):focus-visible { outline: 3px solid #fbb83b; outline-offset: 2px; }
    .fi-body.fi-panel-participant .collectiva-detail-intro { display: flex; flex-wrap: wrap; gap: 1rem; align-items: center; justify-content: space-between; line-height: 1.6; }
    .fi-body.fi-panel-participant .collectiva-detail-intro > div { flex: 1 1 20rem; }
    .fi-body.fi-panel-participant .collectiva-detail-intro img { width: 10rem; max-width: 100%; height: auto; }
    .fi-body.fi-panel-participant .collectiva-detail-list { display: grid; gap: .75rem; padding-left: 1.2rem; list-style: disc; line-height: 1.5; }
    .fi-body.fi-panel-participant .collectiva-help-list details { padding: .75rem 0; border-bottom: 1px solid #e6e1f5; }
    .fi-body.fi-panel-participant .collectiva-help-list details:last-child { border-bottom: 0; }
    .fi-body.fi-panel-participant .collectiva-help-list summary { cursor: pointer; font-weight: 600; }
    .fi-body.fi-panel-participant .collectiva-help-list details p { margin-top: .75rem; line-height: 1.6; }
    .fi-body.fi-panel-participant .collectiva-help-list a { display: inline-block; margin-top: .5rem; color: #5b4b9a; text-decoration: underline; }
    .dark .fi-body.fi-panel-participant .collectiva-help-list a { color: #d3c9ef; }
    .fi-body.fi-panel-participant .collectiva-filter-button { padding: .6rem 1rem; border: 1px solid #d7d1e8; border-radius: .75rem; font-weight: 600; }
    .fi-body.fi-panel-participant .collectiva-filter-button[aria-pressed="true"] { background: #5b4b9a; color: white; border-color: #5b4b9a; }
    .fi-body.fi-panel-participant .collectiva-agenda-group { display: grid; gap: .75rem; }
    .fi-body.fi-panel-participant .collectiva-agenda-group h2 { color: #5b4b9a; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-agenda-item { display: grid; gap: .4rem; padding: 1rem 1.25rem; border: 1px solid #e6e1f5; border-left: 4px solid #5b4b9a; border-radius: .75rem; background: white; }
    .fi-body.fi-panel-participant .collectiva-agenda-item p { font-size: .875rem; }
    .dark .fi-body.fi-panel-participant .collectiva-agenda-item { background: #222231; border-color: #514675; }
    .fi-body.fi-panel-participant .collectiva-information-filters { display: flex; flex-wrap: wrap; gap: 1rem; }
    .fi-body.fi-panel-participant .collectiva-information-filters label { display: grid; gap: .35rem; flex: 1 1 15rem; font-weight: 600; font-size: .875rem; }
    .fi-body.fi-panel-participant .collectiva-information-filters :is(input, select) { width: 100%; border: 1px solid #bdb5d3; border-radius: .65rem; padding: .65rem .75rem; background: white; color: #22353b; }
    .dark .fi-body.fi-panel-participant .collectiva-information-filters :is(input, select) { background: #222231; color: white; }
    .fi-body.fi-panel-participant :is(.collectiva-filter-button, .collectiva-information-filters input, .collectiva-information-filters select):focus-visible { outline: 3px solid #fbb83b; outline-offset: 2px; }
    .fi-body.fi-panel-participant .collectiva-competition-layout { container-type: inline-size; }
    .fi-body.fi-panel-participant .collectiva-competition-grid { display: grid; grid-template-columns: minmax(0, 1fr); grid-auto-rows: 1fr; gap: 1rem; align-items: stretch; }
    @container (min-width: 38rem) {
        .fi-body.fi-panel-participant .collectiva-competition-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @container (min-width: 55rem) {
        .fi-body.fi-panel-participant .collectiva-competition-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }
    .fi-body.fi-panel-participant .collectiva-competition-grid.collectiva-competition-grid--single { grid-template-columns: minmax(0, 26rem); }
    .fi-body.fi-panel-participant .collectiva-competition-card { height: 100%; display: flex; flex-direction: column; border: 1px solid #e4dff2; box-shadow: 0 1px 3px rgba(55, 38, 95, .05), 0 6px 16px rgba(55, 38, 95, .04); transition: transform 180ms ease, box-shadow 180ms ease, border-color 180ms ease; }
    .fi-body.fi-panel-participant .collectiva-competition-card:hover { transform: translateY(-2px); border-color: #c5b8eb; box-shadow: 0 8px 22px rgba(55, 38, 95, .09); }
    .fi-body.fi-panel-participant .collectiva-competition-selected { border-color: #399a6d; box-shadow: 0 0 0 1px #399a6d, 0 8px 20px rgba(57, 154, 109, .12); }
    .fi-body.fi-panel-participant .collectiva-competition-card > .fi-section-content-ctn,
    .fi-body.fi-panel-participant .collectiva-competition-card > .fi-section-content-ctn > .fi-section-content { flex: 1; display: flex; flex-direction: column; }
    .fi-body.fi-panel-participant .collectiva-card-media { position: relative; display: grid; place-items: center; height: 9.25rem; padding: .65rem .75rem .35rem; border-radius: .75rem; background: radial-gradient(circle at 50% 62%, #ffffff 0%, #f3effc 72%, #ebe3fa 100%); border: 1px solid #ece6f8; overflow: hidden; }
    .fi-body.fi-panel-participant .collectiva-competition-selected .collectiva-card-media { background: radial-gradient(circle at 50% 62%, #ffffff 0%, #edf9f3 75%, #dcf3e7 100%); border-color: #c8ebd9; }
    .fi-body.fi-panel-participant .collectiva-competition-art { display: block; width: 100%; height: 100%; object-fit: contain; transition: transform 220ms ease; }
    .fi-body.fi-panel-participant .collectiva-competition-card:hover .collectiva-competition-art { transform: scale(1.03); }
    .fi-body.fi-panel-participant .collectiva-competition-art-fallback { display: grid; place-items: center; width: 3.25rem; height: 3.25rem; border-radius: .75rem; background: #e6e1f5; color: #5b4b9a; }
    .fi-body.fi-panel-participant .collectiva-competition-art-fallback svg { width: 1.75rem; height: 1.75rem; }
    .fi-body.fi-panel-participant .collectiva-section-content { display: grid; gap: 1rem; margin-top: 1rem; line-height: 1.6; }
    .fi-body.fi-panel-participant .collectiva-competition-card .collectiva-card-body { flex: 1; display: flex; flex-direction: column; gap: .5rem; margin-top: .875rem; line-height: 1.5; }
    .fi-body.fi-panel-participant .collectiva-competition-card .fi-badge { width: max-content; max-width: 100%; justify-self: start; }
    .fi-body.fi-panel-participant .collectiva-next-step .fi-badge,
    .fi-body.fi-panel-participant .collectiva-section-content .fi-badge { width: max-content; max-width: 100%; justify-self: start; }
    .fi-body.fi-panel-participant .fi-section { min-width: 0; }
    .fi-body.fi-panel-participant .fi-section-content { min-width: 0; overflow-wrap: anywhere; }
    .fi-body.fi-panel-participant .collectiva-card-heading { display: flex; flex-wrap: wrap; align-items: start; justify-content: space-between; gap: .5rem; }
    .fi-body.fi-panel-participant .collectiva-card-heading h2 { font-size: 1.0625rem; line-height: 1.3; font-weight: 700; letter-spacing: -.015em; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-next-title { font-size: 1.25rem; line-height: 1.35; font-weight: 700; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-card-desc { font-size: .8125rem; line-height: 1.48; color: #5b5570; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow: hidden; }
    .fi-body.fi-panel-participant .collectiva-card-footer { margin-top: auto; padding-top: .375rem; display: flex; flex-direction: column; gap: .625rem; }
    .fi-body.fi-panel-participant .collectiva-card-facts { display: grid; gap: .45rem; padding: .6rem .75rem; border-radius: .65rem; background: #f8f6fc; border: 1px solid #ece7f7; }
    .fi-body.fi-panel-participant .collectiva-card-fact { display: flex; align-items: baseline; justify-content: space-between; gap: .5rem; }
    .fi-body.fi-panel-participant .collectiva-card-fact--roster { flex-direction: column; align-items: flex-start; gap: .125rem; padding-bottom: .4rem; border-bottom: 1px solid #e9e3f6; }
    .fi-body.fi-panel-participant .collectiva-card-fact dt { font-size: .6875rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #67607d; }
    .fi-body.fi-panel-participant .collectiva-card-fact dd { font-size: .8125rem; font-weight: 600; line-height: 1.35; color: #241c3d; overflow-wrap: anywhere; }
    @container (min-width: 38rem) { .fi-body.fi-panel-participant .collectiva-card-fact--roster dd { min-height: 2.2rem; } }
    .fi-body.fi-panel-participant .collectiva-card-fact dd.is-free { color: #15803d; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-choose-page .collectiva-information-link { display: inline-flex; align-items: center; gap: .3rem; width: fit-content; font-size: .8125rem; font-weight: 600; color: #5b4b9a; transition: color 150ms ease, gap 150ms ease; }
    .fi-body.fi-panel-participant .collectiva-choose-page .collectiva-information-link:hover { color: #37265f; gap: .45rem; text-decoration: underline; text-underline-offset: 3px; }
    .fi-body.fi-panel-participant .collectiva-choose-page .collectiva-information-link:focus-visible { outline: 3px solid #fbb83b; outline-offset: 2px; border-radius: .25rem; }
    .fi-body.fi-panel-participant .collectiva-card-cta { display: grid; gap: .45rem; }
    .fi-body.fi-panel-participant .collectiva-selected-note { font-size: .78rem; font-weight: 600; color: #166534; }
    .fi-body.fi-panel-participant .collectiva-competition-card .collectiva-card-action { width: 100%; justify-content: center; background: #5b4b9a; color: white; min-height: 2.45rem; border-radius: .625rem; font-weight: 700; font-size: .84rem; letter-spacing: -.01em; white-space: normal; text-align: center; box-shadow: 0 1px 2px rgba(55, 38, 95, .14); }
    .fi-body.fi-panel-participant .collectiva-unavailable { padding: .6rem .75rem; border-radius: .625rem; background: #f4f1fa; border: 1px solid #e6dff5; color: #4c4366; font-size: .78rem; line-height: 1.4; }
    .fi-body.fi-panel-participant .collectiva-actions { display: flex; flex-wrap: wrap; gap: .75rem; }
    .fi-body.fi-panel-participant .collectiva-next-step { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
    .fi-body.fi-panel-participant .collectiva-next-step > div { display: grid; gap: .75rem; }
    .fi-body.fi-panel-participant .collectiva-next-step img { flex: none; max-width: 25%; height: auto; }
    .fi-body.fi-panel-participant .collectiva-next-recommendation { font-weight: 600; }
    .fi-body.fi-panel-participant .collectiva-eyebrow { font-size: .75rem; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: #5b4b9a; }
    .fi-body.fi-panel-participant .collectiva-wizard-guidance { display: grid; gap: .75rem; line-height: 1.6; }
    .fi-body.fi-panel-participant .collectiva-wizard-guidance ul { list-style: disc; padding-left: 1.25rem; }
    .fi-body.fi-panel-participant .collectiva-wizard-guidance a { color: #5b4b9a; font-weight: 700; text-decoration: underline; }
    .fi-body.fi-panel-participant:has(.collectiva-wizard-page) { background: #f8f9fc; }
    .fi-body.fi-panel-participant .fi-page:has(.collectiva-wizard-page) .fi-page-header-main-ctn,
    .fi-body.fi-panel-participant .fi-page:has(.collectiva-documents-stack) .fi-page-header-main-ctn { max-width: 72rem; margin-inline: auto; gap: 1.125rem; padding-block: 1.25rem 2.5rem; }
    .fi-body.fi-panel-participant .fi-page:has(.collectiva-wizard-page) .fi-header-heading { font-size: clamp(1.45rem, 2.2vw, 1.85rem); font-weight: 700; letter-spacing: -.025em; color: #37265f; }
    .fi-body.fi-panel-participant .fi-page:has(.collectiva-wizard-page) .fi-header-subheading { margin-top: .25rem; max-width: 46rem; font-size: .925rem; line-height: 1.5; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-wizard-page { display: grid; gap: 1rem; width: 100%; min-width: 0; overflow-wrap: anywhere; container-type: inline-size; }
    .fi-body.fi-panel-participant .collectiva-wizard-header-banner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem 1.5rem; padding: 1rem 1.25rem; border: 1px solid #e5e7eb; border-radius: 1rem; background: #ffffff; box-shadow: 0 1px 2px rgba(16, 24, 40, .04); }
    .fi-body.fi-panel-participant .collectiva-wizard-banner-main { display: flex; align-items: center; gap: .875rem; flex: 1 1 18rem; }
    .fi-body.fi-panel-participant .collectiva-wizard-banner-mascot { display: grid; place-items: center; width: 4rem; height: 4rem; flex: none; padding: .35rem; border-radius: .875rem; border: 1px solid #e6e1f5; background: radial-gradient(circle at 50% 60%, #ffffff 0%, #f3effc 100%); }
    .fi-body.fi-panel-participant .collectiva-wizard-banner-mascot img { width: 100%; height: 100%; object-fit: contain; }
    .fi-body.fi-panel-participant .collectiva-wizard-banner-mascot svg { width: 1.75rem; height: 1.75rem; color: #5b4b9a; }
    .fi-body.fi-panel-participant .collectiva-wizard-banner-badges { display: flex; flex-wrap: wrap; align-items: center; gap: .45rem; }
    .fi-body.fi-panel-participant .collectiva-wizard-edition-pill { padding: .15rem .55rem; border-radius: 999px; background: #e6e1f5; color: #37265f; font-size: .72rem; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-wizard-banner-copy h2 { margin-top: .25rem; font-size: 1.125rem; font-weight: 700; line-height: 1.25; letter-spacing: -.015em; color: #22353b; }
    .fi-body.fi-panel-participant .collectiva-wizard-reg-code { margin-top: .15rem; font-size: .8125rem; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-wizard-reg-code strong { color: #37265f; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-wizard-banner-facts { display: grid; grid-template-columns: repeat(2, minmax(0, auto)); gap: .75rem 1.5rem; padding: .625rem 1rem; border-radius: .75rem; border: 1px solid #ece8f7; background: #f8f7fc; }
    .fi-body.fi-panel-participant .collectiva-wizard-banner-facts dt { font-size: .6875rem; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-wizard-banner-facts dd { margin-top: .125rem; font-size: .84rem; font-weight: 600; color: #22353b; }
    .fi-body.fi-panel-participant .collectiva-wizard-banner-facts dd.is-free { color: #15803d; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-wizard-revision-alert { display: flex; align-items: flex-start; gap: .65rem; padding: .85rem 1rem; border-radius: .875rem; border: 1px solid #fcd34d; background: #fffbeb; color: #78350f; font-size: .84rem; line-height: 1.45; }
    .fi-body.fi-panel-participant .collectiva-wizard-revision-alert svg { width: 1.25rem; height: 1.25rem; flex: none; margin-top: .1rem; color: #d97706; }
    .fi-body.fi-panel-participant .collectiva-wizard-revision-alert strong { display: block; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-form { gap: 0; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard.fi-contained { border: 1px solid #e5e7eb; border-radius: 1rem 1rem 0 0; box-shadow: 0 1px 2px rgba(16, 24, 40, .04); overflow: hidden; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header { display: grid; grid-auto-flow: row; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 0; overflow: visible; border-bottom: 1px solid #e5e7eb; background: #fafafd; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step { display: flex !important; min-width: 0; justify-content: center; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step-separator { display: none; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step-btn { flex-direction: column; width: 100%; min-width: 0; padding: .65rem .2rem; gap: .3rem; justify-content: center; text-align: center; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step-icon-ctn { width: 1.875rem; height: 1.875rem; flex: none; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step-number { font-size: .75rem; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step-text { width: auto; max-width: 100%; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step-label { font-size: .8rem; font-weight: 600; }
    @container (max-width: 23rem) {
        .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step.fi-active .fi-sc-wizard-header-step-icon-ctn { background: #5b4b9a; border-color: #5b4b9a; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step.fi-active .fi-sc-wizard-header-step-number { color: #ffffff; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step.fi-active .fi-sc-wizard-header-step-label { color: #37265f; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step.fi-completed .fi-sc-wizard-header-step-icon-ctn { background: #37265f; border-color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step.fi-completed .fi-sc-wizard-header-step-label { color: #22353b; }
    @container (min-width: 40rem) {
        .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step-btn { flex-direction: row; padding: .85rem .5rem; gap: .5rem; }
        .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step.fi-active::before { content: ''; position: absolute; inset-inline: 1rem; bottom: 0; height: 2.5px; border-radius: 999px; background: #5b4b9a; }
        .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step:not(:last-child)::after { content: ''; position: absolute; right: 0; top: 50%; width: 1px; height: 1.5rem; transform: translateY(-50%); background: #e5e7eb; }
    }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-step.fi-active { padding: .875rem; }
    @media (min-width: 48rem) { .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-step.fi-active { padding: 1.5rem; } }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-step .fi-section { border: 1px solid #e5e7eb; border-radius: .875rem; box-shadow: none; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-step .fi-section-header { padding: .875rem 1.25rem; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-step .fi-section-header-heading { font-size: 1rem; font-weight: 700; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-step .fi-section-content { padding: 1.125rem 1.25rem; }
    .fi-body.fi-panel-participant .collectiva-wizard-page :is(.fi-input-wrp, .fi-select-input) { min-height: 2.625rem; border-radius: .625rem; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-footer { padding: 1rem 1.25rem; border-top: 1px solid #e5e7eb; background: #ffffff; flex-wrap: wrap; gap: .75rem; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-footer .fi-btn { min-height: 2.5rem; padding-inline: 1.125rem; border-radius: .625rem; font-weight: 600; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-form > .fi-sc-actions,
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-form > .fi-ac { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: .75rem; padding: .75rem 1.25rem; border: 1px solid #e5e7eb; border-top: 0; border-radius: 0 0 1rem 1rem; background: #f8f9fc; }
    @media (min-width: 48rem) {
        .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-footer { padding: 1rem 1.5rem; }
        .fi-body.fi-panel-participant .collectiva-wizard-page .fi-form > .fi-sc-actions,
        .fi-body.fi-panel-participant .collectiva-wizard-page .fi-form > .fi-ac { padding: .75rem 1.5rem; }
    }
    .fi-body.fi-panel-participant .collectiva-leader-docs-block { display: grid; gap: .875rem; margin-top: .5rem; padding-top: 1rem; border-top: 1px solid #e5e7eb; }
    .fi-body.fi-panel-participant .collectiva-leader-docs-head h3 { font-size: .9375rem; font-weight: 700; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-leader-docs-head p { margin-top: .15rem; font-size: .8125rem; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-contextual-docs-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: .875rem; }
    @media (min-width: 48rem) { .fi-body.fi-panel-participant .collectiva-contextual-docs-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .fi-body.fi-panel-participant .collectiva-roster-overview { display: grid; gap: .875rem; }
    .fi-body.fi-panel-participant .collectiva-roster-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); gap: .75rem; }
    .fi-body.fi-panel-participant .collectiva-roster-stat-card { display: grid; gap: .15rem; padding: .875rem 1rem; border: 1px solid #e5e7eb; border-radius: .875rem; background: #ffffff; }
    .fi-body.fi-panel-participant .collectiva-roster-stat-label { font-size: .75rem; font-weight: 600; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-roster-stat-value { font-size: 1.25rem; font-weight: 700; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-roster-stat-card small { font-size: .75rem; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-leader-summary-card { display: grid; gap: .75rem; padding: .875rem 1rem; border: 1px solid #dcd4f0; border-radius: .875rem; background: #faf8fe; }
    .fi-body.fi-panel-participant .collectiva-leader-summary-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; }
    .fi-body.fi-panel-participant .collectiva-leader-summary-top h3 { margin-top: .25rem; font-size: 1rem; font-weight: 700; color: #22353b; }
    .fi-body.fi-panel-participant .collectiva-leader-summary-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr)); gap: .625rem 1rem; }
    .fi-body.fi-panel-participant .collectiva-leader-summary-facts dt { font-size: .6875rem; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-leader-summary-facts dd { font-size: .84rem; font-weight: 600; color: #22353b; }
    .fi-body.fi-panel-participant .collectiva-step-jump-btn { padding: .35rem .7rem; border: 1px solid #d4cbe9; border-radius: .5rem; background: #ffffff; color: #5b4b9a; font-size: .78rem; font-weight: 600; }
    .fi-body.fi-panel-participant .collectiva-step-jump-btn:hover { background: #f3effc; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-ta-ctn { border: 1px solid #e5e7eb; border-radius: .875rem; box-shadow: none; overflow: hidden; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-ta-content-grid { padding: 1rem; gap: 1rem; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-ta-record { display: flex; flex-direction: column; justify-content: space-between; border: 1px solid #e5e7eb; border-radius: .875rem; background: #ffffff; padding: 0; overflow: hidden; box-shadow: 0 1px 2px rgba(16, 24, 40, .03); }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-ta-record:has(.collectiva-member-card--substitute) { border-color: #d8cef0; background: #fcfbff; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-ta-record-content { padding: 1rem; }
    .fi-body.fi-panel-participant .collectiva-wizard-page .fi-ta-actions { padding: .65rem 1rem; border-top: 1px solid #e5e7eb; background: #fafafd; gap: .5rem; }
    .fi-body.fi-panel-participant .collectiva-member-card,
    .fi-body.fi-panel-participant .collectiva-advisor-card { display: grid; gap: .875rem; }
    .fi-body.fi-panel-participant .collectiva-member-title-wrap h3 { margin-top: .3rem; font-size: 1rem; font-weight: 700; color: #22353b; }
    .fi-body.fi-panel-participant .collectiva-member-role-pill { display: inline-flex; align-items: center; padding: .15rem .55rem; border-radius: 999px; font-size: .72rem; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-member-role-pill.is-leader { background: #5b4b9a; color: #ffffff; }
    .fi-body.fi-panel-participant .collectiva-member-role-pill.is-member { background: #e6e1f5; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-member-role-pill.is-substitute { background: #fef3c7; color: #92400e; }
    .fi-body.fi-panel-participant .collectiva-member-role-pill.is-advisor { background: #e0f2fe; color: #075985; }
    .fi-body.fi-panel-participant .collectiva-member-meta-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .625rem .875rem; padding: .75rem; border-radius: .65rem; border: 1px solid #eef0f4; background: #f8f9fc; }
    @media (max-width: 30rem) { .fi-body.fi-panel-participant .collectiva-member-meta-grid { grid-template-columns: 1fr; } }
    .fi-body.fi-panel-participant .collectiva-member-meta-grid dt { font-size: .6875rem; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-member-meta-grid dd { margin-top: .1rem; font-size: .82rem; font-weight: 600; color: #22353b; overflow-wrap: anywhere; }
    .fi-body.fi-panel-participant .collectiva-member-docs { display: grid; gap: .65rem; }
    .fi-body.fi-panel-participant .collectiva-upload-card { display: grid; gap: .75rem; }
    .fi-body.fi-panel-participant .collectiva-upload-card--compact { padding: .75rem; border: 1px solid #e5e7eb; border-radius: .75rem; background: #ffffff; gap: .625rem; }
    .fi-body.fi-panel-participant .collectiva-upload-head { display: grid; gap: .2rem; }
    .fi-body.fi-panel-participant .collectiva-upload-title-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .4rem; }
    .fi-body.fi-panel-participant .collectiva-upload-title-row h4 { font-size: .875rem; font-weight: 700; color: #22353b; }
    .fi-body.fi-panel-participant .collectiva-req-pill { padding: .125rem .5rem; border-radius: 999px; font-size: .6875rem; font-weight: 700; }
    .fi-body.fi-panel-participant .collectiva-req-pill.is-required { background: #e6e1f5; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-req-pill.is-optional { background: #f3f4f6; color: #4b5563; }
    .fi-body.fi-panel-participant .collectiva-upload-desc { font-size: .8rem; line-height: 1.45; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-upload-meta { display: flex; flex-wrap: wrap; gap: .35rem; font-size: .75rem; font-weight: 600; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-doc-list { display: grid; gap: .5rem; }
    .fi-body.fi-panel-participant .collectiva-doc-item { display: grid; gap: .5rem; padding: .75rem; border: 1px solid #e5e7eb; border-radius: .75rem; background: #f8f9fc; }
    .fi-body.fi-panel-participant .collectiva-doc-item-main { display: flex; align-items: center; gap: .55rem; }
    .fi-body.fi-panel-participant .collectiva-doc-file-icon { display: grid; place-items: center; width: 2rem; height: 2rem; flex: none; border-radius: .5rem; background: #e6e1f5; color: #5b4b9a; }
    .fi-body.fi-panel-participant .collectiva-doc-file-icon svg { width: 1.1rem; height: 1.1rem; }
    .fi-body.fi-panel-participant .collectiva-doc-file-info { display: grid; min-width: 0; }
    .fi-body.fi-panel-participant .collectiva-doc-file-info strong { font-size: .82rem; font-weight: 700; color: #22353b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .fi-body.fi-panel-participant .collectiva-doc-owner { font-size: .74rem; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-doc-badges { display: flex; flex-wrap: wrap; gap: .4rem; }
    .fi-body.fi-panel-participant .collectiva-doc-review-note { font-size: .78rem; color: #b45309; }
    .fi-body.fi-panel-participant .collectiva-doc-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; }
    .fi-body.fi-panel-participant .collectiva-doc-link { display: inline-flex; align-items: center; gap: .3rem; font-size: .78rem; font-weight: 600; color: #5b4b9a; }
    .fi-body.fi-panel-participant .collectiva-doc-link svg { width: .95rem; height: .95rem; }
    .fi-body.fi-panel-participant .collectiva-doc-link:hover { text-decoration: underline; }
    .fi-body.fi-panel-participant .collectiva-doc-delete { font-size: .78rem; font-weight: 600; color: #dc2626; margin-left: auto; }
    .fi-body.fi-panel-participant .collectiva-doc-delete:hover { text-decoration: underline; }
    .fi-body.fi-panel-participant .collectiva-replace-toggle { width: fit-content; padding: .35rem .75rem; border: 1px solid #d1d5db; border-radius: .5rem; background: #ffffff; color: #37265f; font-size: .78rem; font-weight: 600; }
    .fi-body.fi-panel-participant .collectiva-replace-toggle:hover { background: #f3effc; border-color: #c4b5fd; }
    .fi-body.fi-panel-participant [data-collectiva-upload] { display: grid; gap: .625rem; margin-top: .25rem; }
    .fi-body.fi-panel-participant .collectiva-upload-select-label { display: grid; gap: .3rem; font-size: .8rem; font-weight: 600; color: #22353b; }
    .fi-body.fi-panel-participant [data-collectiva-upload] select { width: 100%; min-width: 0; min-height: 2.5rem; border: 1px solid #d1d5db; border-radius: .625rem; padding: .45rem .75rem; background: #ffffff; color: #22353b; font-size: .84rem; }
    .fi-body.fi-panel-participant .collectiva-dropzone { position: relative; display: flex; align-items: center; gap: .75rem; padding: .85rem 1rem; border: 1.5px dashed #cbd5e1; border-radius: .75rem; background: #f8f9fc; cursor: pointer; transition: border-color 150ms ease, background-color 150ms ease; }
    .fi-body.fi-panel-participant .collectiva-dropzone:focus-within { outline: 2px solid #5b4b9a; outline-offset: 2px; }
    .fi-body.fi-panel-participant .collectiva-dropzone:hover,
    .fi-body.fi-panel-participant .collectiva-dropzone.is-dragover { border-color: #5b4b9a; background: #f3effc; }
    .fi-body.fi-panel-participant .collectiva-dropzone.is-disabled { opacity: .6; cursor: not-allowed; }
    .fi-body.fi-panel-participant .collectiva-dropzone-input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; }
    .fi-body.fi-panel-participant .collectiva-dropzone-icon { display: grid; place-items: center; width: 2.25rem; height: 2.25rem; flex: none; border-radius: .625rem; background: #e6e1f5; color: #5b4b9a; }
    .fi-body.fi-panel-participant .collectiva-dropzone-icon svg { width: 1.2rem; height: 1.2rem; }
    .fi-body.fi-panel-participant .collectiva-dropzone-copy { display: grid; gap: .1rem; }
    .fi-body.fi-panel-participant .collectiva-dropzone-copy strong { font-size: .82rem; font-weight: 700; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-dropzone-copy span { font-size: .74rem; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-selected-file { display: flex; align-items: center; gap: .5rem; padding: .45rem .65rem; border-radius: .55rem; border: 1px solid #d9d1f3; background: #f5f2fc; font-size: .78rem; }
    .fi-body.fi-panel-participant .collectiva-selected-file-icon svg { width: .95rem; height: .95rem; color: #5b4b9a; }
    .fi-body.fi-panel-participant .collectiva-selected-name { flex: 1; font-weight: 600; color: #22353b; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .fi-body.fi-panel-participant .collectiva-selected-size { font-weight: 600; color: #5b4b9a; flex: none; }
    .fi-body.fi-panel-participant [data-collectiva-upload] [hidden] { display: none; }
    .fi-body.fi-panel-participant .collectiva-upload-progress { display: flex; align-items: center; gap: .625rem; }
    .fi-body.fi-panel-participant [data-collectiva-upload] progress { width: 100%; height: .45rem; accent-color: #5b4b9a; }
    .fi-body.fi-panel-participant .collectiva-upload-percent { font-size: .75rem; font-weight: 700; color: #5b4b9a; min-width: 2.5rem; text-align: right; }
    .fi-body.fi-panel-participant .collectiva-upload-message { font-size: .78rem; font-weight: 600; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-upload-message:empty { display: none; }
    .fi-body.fi-panel-participant .collectiva-upload-message[data-state="error"] { color: #b91c1c; }
    .fi-body.fi-panel-participant .collectiva-upload-message[data-state="success"] { color: #15803d; }
    .fi-body.fi-panel-participant .collectiva-document-actions { display: flex; flex-wrap: wrap; align-items: center; gap: .625rem; }
    .fi-body.fi-panel-participant [data-collectiva-upload] [data-upload-submit] { min-height: 2.25rem; padding: .45rem .95rem; border-radius: .55rem; background: #5b4b9a; color: #ffffff; font-size: .8125rem; font-weight: 600; }
    .fi-body.fi-panel-participant [data-collectiva-upload] [data-upload-submit]:hover:not(:disabled) { background: #4a3b84; }
    .fi-body.fi-panel-participant [data-collectiva-upload] [data-upload-cancel] { font-size: .8rem; font-weight: 600; color: #dc2626; }
    .fi-body.fi-panel-participant [data-collectiva-upload] :is(input, select, button):focus-visible,
    .fi-body.fi-panel-participant .collectiva-wizard-guidance a:focus-visible { outline: 3px solid #fbb83b; outline-offset: 2px; }
    .fi-body.fi-panel-participant .collectiva-documents-stack { display: grid; gap: .875rem; }
    .fi-body.fi-panel-participant .collectiva-docs-intro-inner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 1rem; }
    .fi-body.fi-panel-participant .collectiva-docs-intro-inner h2 { font-size: 1.05rem; font-weight: 700; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-docs-intro-inner p { margin-top: .2rem; font-size: .84rem; color: #667085; max-width: 40rem; }
    .fi-body.fi-panel-participant .collectiva-docs-intro-meta { display: grid; gap: .15rem; font-size: .8rem; }
    .fi-body.fi-panel-participant .collectiva-docs-intro-meta span { color: #667085; }
    .fi-body.fi-panel-participant .collectiva-member-completeness-chips { display: flex; flex-wrap: wrap; gap: .4rem; margin-bottom: .75rem; }
    .fi-body.fi-panel-participant .collectiva-completeness-chip { padding: .2rem .55rem; border-radius: 999px; font-size: .74rem; font-weight: 600; }
    .fi-body.fi-panel-participant .collectiva-completeness-chip.is-done { background: #dcfce7; color: #166534; }
    .fi-body.fi-panel-participant .collectiva-completeness-chip.is-pending { background: #f3f4f6; color: #4b5563; }
    .fi-body.fi-panel-participant .collectiva-doc-group { display: grid; gap: .875rem; }
    .fi-body.fi-panel-participant .collectiva-doc-group-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .75rem; }
    .fi-body.fi-panel-participant .collectiva-segmented-tabs { display: inline-flex; flex-wrap: wrap; gap: .25rem; padding: .25rem; border-radius: .65rem; background: #f3f4f6; border: 1px solid #e5e7eb; }
    .fi-body.fi-panel-participant .collectiva-segmented-tab { padding: .4rem .75rem; border-radius: .45rem; font-size: .78rem; font-weight: 600; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-segmented-tab.is-active { background: #ffffff; color: #37265f; box-shadow: 0 1px 2px rgba(16, 24, 40, .06); }
    .fi-body.fi-panel-participant .collectiva-doc-group-panel { display: grid; gap: .875rem; padding-top: .5rem; border-top: 1px solid #e5e7eb; }
    .fi-body.fi-panel-participant .collectiva-sonic-switcher { display: grid; gap: .875rem; }
    .fi-body.fi-panel-participant .collectiva-sonic-methods { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; }
    @media (min-width: 40rem) { .fi-body.fi-panel-participant .collectiva-sonic-methods { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .fi-body.fi-panel-participant .collectiva-sonic-method-card { display: flex; align-items: center; gap: .75rem; padding: .85rem 1rem; border: 1.5px solid #e5e7eb; border-radius: .75rem; background: #ffffff; text-align: left; cursor: pointer; transition: border-color 150ms ease, background-color 150ms ease; }
    .fi-body.fi-panel-participant .collectiva-sonic-method-card.is-active { border-color: #5b4b9a; background: #f5f2fc; }
    .fi-body.fi-panel-participant .collectiva-sonic-method-icon { display: grid; place-items: center; width: 2.25rem; height: 2.25rem; flex: none; border-radius: .6rem; background: #e6e1f5; color: #5b4b9a; }
    .fi-body.fi-panel-participant .collectiva-sonic-method-icon svg { width: 1.2rem; height: 1.2rem; }
    .fi-body.fi-panel-participant .collectiva-sonic-method-copy { display: grid; gap: .1rem; }
    .fi-body.fi-panel-participant .collectiva-sonic-method-copy strong { font-size: .875rem; font-weight: 700; color: #22353b; }
    .fi-body.fi-panel-participant .collectiva-sonic-method-copy small { font-size: .75rem; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-finalization-card { display: grid; gap: 1rem; padding: 1.25rem; border: 1px solid #e5e7eb; border-radius: .875rem; background: #ffffff; }
    .fi-body.fi-panel-participant .collectiva-finalization-header { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: .75rem; }
    .fi-body.fi-panel-participant .collectiva-finalization-header h3 { margin-top: .2rem; font-size: 1.05rem; font-weight: 700; color: #22353b; }
    .fi-body.fi-panel-participant .collectiva-finalization-score { display: flex; align-items: baseline; gap: .45rem; }
    .fi-body.fi-panel-participant .collectiva-finalization-score strong { font-size: 1.5rem; font-weight: 700; color: #5b4b9a; }
    .fi-body.fi-panel-participant .collectiva-finalization-score span { font-size: .8rem; font-weight: 600; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-progress-track { width: 100%; height: .55rem; border-radius: 999px; background: #ece8f6; overflow: hidden; }
    .fi-body.fi-panel-participant .collectiva-progress-fill { height: 100%; border-radius: 999px; background: #5b4b9a; transition: width 240ms ease; }
    .fi-body.fi-panel-participant .collectiva-progress-fill.is-complete { background: #16a34a; }
    .fi-body.fi-panel-participant .collectiva-checklist-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: .55rem; }
    @media (min-width: 48rem) { .fi-body.fi-panel-participant .collectiva-checklist-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    .fi-body.fi-panel-participant .collectiva-checklist-item { display: flex; align-items: center; gap: .65rem; padding: .65rem .8rem; border-radius: .65rem; border: 1px solid #e5e7eb; background: #f8f9fc; }
    .fi-body.fi-panel-participant .collectiva-checklist-item.is-complete { border-color: #bbf7d0; background: #f0fdf4; }
    .fi-body.fi-panel-participant .collectiva-checklist-icon { display: grid; place-items: center; flex: none; }
    .fi-body.fi-panel-participant .collectiva-checklist-icon svg { width: 1.2rem; height: 1.2rem; }
    .fi-body.fi-panel-participant .collectiva-checklist-item.is-complete .collectiva-checklist-icon { color: #16a34a; }
    .fi-body.fi-panel-participant .collectiva-checklist-item.is-incomplete .collectiva-checklist-icon { color: #d97706; }
    .fi-body.fi-panel-participant .collectiva-checklist-copy { display: grid; flex: 1; min-width: 0; }
    .fi-body.fi-panel-participant .collectiva-checklist-copy strong { font-size: .8125rem; font-weight: 600; color: #22353b; }
    .fi-body.fi-panel-participant .collectiva-checklist-copy span { font-size: .74rem; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-checklist-jump { flex: none; font-size: .75rem; font-weight: 700; color: #5b4b9a; white-space: nowrap; }
    .fi-body.fi-panel-participant .collectiva-checklist-jump:hover { text-decoration: underline; }
    .fi-body.fi-panel-participant .collectiva-final-doc-summary { display: grid; gap: .625rem; padding-top: .875rem; border-top: 1px solid #e5e7eb; }
    .fi-body.fi-panel-participant .collectiva-final-doc-head { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
    .fi-body.fi-panel-participant .collectiva-final-doc-head h4 { font-size: .875rem; font-weight: 700; color: #37265f; }
    .fi-body.fi-panel-participant .collectiva-final-doc-head span { font-size: .75rem; font-weight: 600; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-final-doc-list { display: grid; gap: .45rem; }
    .fi-body.fi-panel-participant .collectiva-final-doc-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .5rem; padding: .6rem .75rem; border: 1px solid #e5e7eb; border-radius: .65rem; background: #fafafd; }
    .fi-body.fi-panel-participant .collectiva-final-doc-name { display: grid; min-width: 0; }
    .fi-body.fi-panel-participant .collectiva-final-doc-name strong { font-size: .8125rem; font-weight: 600; color: #22353b; }
    .fi-body.fi-panel-participant .collectiva-final-doc-name span { font-size: .74rem; color: #667085; overflow-wrap: anywhere; }
    .fi-body.fi-panel-participant .collectiva-inline-muted-note { font-size: .8125rem; color: #667085; }
    .fi-body.fi-panel-participant .collectiva-inline-alert { padding: .7rem .9rem; border-radius: .65rem; border: 1px solid #fde68a; background: #fffbeb; color: #92400e; font-size: .8125rem; font-weight: 600; }
    .dark .fi-body.fi-panel-participant:has(.collectiva-wizard-page) { background: #101018; }
    .dark .fi-body.fi-panel-participant .fi-page:has(.collectiva-wizard-page) .fi-header-heading { color: #f3effc; }
    .dark .fi-body.fi-panel-participant .fi-page:has(.collectiva-wizard-page) .fi-header-subheading { color: #bcb6d1; }
    .dark .fi-body.fi-panel-participant .collectiva-wizard-header-banner,
    .dark .fi-body.fi-panel-participant .collectiva-roster-stat-card,
    .dark .fi-body.fi-panel-participant .collectiva-finalization-card,
    .dark .fi-body.fi-panel-participant .collectiva-upload-card--compact { background: #1d1d2a; border-color: #36304b; }
    .dark .fi-body.fi-panel-participant .collectiva-wizard-banner-mascot { background: #26203a; border-color: #413761; }
    .dark .fi-body.fi-panel-participant .collectiva-wizard-edition-pill { background: #31274a; color: #e6e1f5; }
    .dark .fi-body.fi-panel-participant .collectiva-wizard-banner-copy h2,
    .dark .fi-body.fi-panel-participant .collectiva-roster-stat-value,
    .dark .fi-body.fi-panel-participant .collectiva-leader-summary-top h3,
    .dark .fi-body.fi-panel-participant .collectiva-member-title-wrap h3,
    .dark .fi-body.fi-panel-participant .collectiva-upload-title-row h4,
    .dark .fi-body.fi-panel-participant .collectiva-doc-file-info strong,
    .dark .fi-body.fi-panel-participant .collectiva-finalization-header h3,
    .dark .fi-body.fi-panel-participant .collectiva-checklist-copy strong,
    .dark .fi-body.fi-panel-participant .collectiva-final-doc-name strong,
    .dark .fi-body.fi-panel-participant .collectiva-sonic-method-copy strong { color: #f5f3fb; }
    .dark .fi-body.fi-panel-participant .collectiva-wizard-reg-code,
    .dark .fi-body.fi-panel-participant .collectiva-wizard-banner-facts dt,
    .dark .fi-body.fi-panel-participant .collectiva-roster-stat-label,
    .dark .fi-body.fi-panel-participant .collectiva-roster-stat-card small,
    .dark .fi-body.fi-panel-participant .collectiva-leader-summary-facts dt,
    .dark .fi-body.fi-panel-participant .collectiva-member-meta-grid dt,
    .dark .fi-body.fi-panel-participant .collectiva-upload-desc,
    .dark .fi-body.fi-panel-participant .collectiva-upload-meta,
    .dark .fi-body.fi-panel-participant .collectiva-doc-owner,
    .dark .fi-body.fi-panel-participant .collectiva-checklist-copy span,
    .dark .fi-body.fi-panel-participant .collectiva-final-doc-name span,
    .dark .fi-body.fi-panel-participant .collectiva-sonic-method-copy small,
    .dark .fi-body.fi-panel-participant .collectiva-inline-muted-note { color: #b8b2cd; }
    .dark .fi-body.fi-panel-participant .collectiva-wizard-reg-code strong,
    .dark .fi-body.fi-panel-participant .collectiva-wizard-banner-facts dd,
    .dark .fi-body.fi-panel-participant .collectiva-leader-summary-facts dd,
    .dark .fi-body.fi-panel-participant .collectiva-member-meta-grid dd,
    .dark .fi-body.fi-panel-participant .collectiva-selected-name,
    .dark .fi-body.fi-panel-participant .collectiva-upload-select-label { color: #f3effc; }
    .dark .fi-body.fi-panel-participant .collectiva-wizard-banner-facts,
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-ta-record,
    .dark .fi-body.fi-panel-participant .collectiva-member-meta-grid,
    .dark .fi-body.fi-panel-participant .collectiva-doc-item,
    .dark .fi-body.fi-panel-participant .collectiva-final-doc-row,
    .dark .fi-body.fi-panel-participant .collectiva-checklist-item { background: #242133; border-color: #3a3450; }
    .dark .fi-body.fi-panel-participant .collectiva-checklist-item.is-complete { background: #192d25; border-color: #2c5a46; }
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard.fi-contained,
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-step .fi-section,
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-ta-ctn,
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-ta-record { border-color: #36304b; }
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header,
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-footer,
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-form > .fi-sc-actions,
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-form > .fi-ac,
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-ta-actions { background: #191924; border-color: #36304b; }
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step.fi-completed .fi-sc-wizard-header-step-label,
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-header-step.fi-active .fi-sc-wizard-header-step-label,
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-step .fi-section-header-heading,
    .dark .fi-body.fi-panel-participant .collectiva-leader-docs-head h3,
    .dark .fi-body.fi-panel-participant .collectiva-final-doc-head h4,
    .dark .fi-body.fi-panel-participant .collectiva-docs-intro-inner h2 { color: #e6e1f5; }
    .dark .fi-body.fi-panel-participant .collectiva-leader-summary-card,
    .dark .fi-body.fi-panel-participant .collectiva-wizard-page .fi-ta-record:has(.collectiva-member-card--substitute) { background: #241f36; border-color: #463a68; }
    .dark .fi-body.fi-panel-participant .collectiva-dropzone { background: #1f1c2e; border-color: #463d63; }
    .dark .fi-body.fi-panel-participant .collectiva-dropzone:focus-within { outline-color: #cbbdf6; }
    .dark .fi-body.fi-panel-participant .collectiva-dropzone:hover,
    .dark .fi-body.fi-panel-participant .collectiva-dropzone.is-dragover { background: #2a2440; border-color: #9e8be0; }
    .dark .fi-body.fi-panel-participant .collectiva-dropzone-copy strong,
    .dark .fi-body.fi-panel-participant .collectiva-doc-link,
    .dark .fi-body.fi-panel-participant .collectiva-checklist-jump,
    .dark .fi-body.fi-panel-participant .collectiva-step-jump-btn { color: #d5c8f7; }
    .dark .fi-body.fi-panel-participant .collectiva-replace-toggle,
    .dark .fi-body.fi-panel-participant .collectiva-step-jump-btn { background: #27223a; border-color: #463c65; }
    .dark .fi-body.fi-panel-participant .collectiva-segmented-tabs { background: #1f1c2e; border-color: #3b3356; }
    .dark .fi-body.fi-panel-participant .collectiva-segmented-tab.is-active { background: #31274a; color: #f5f3fb; }
    .dark .fi-body.fi-panel-participant .collectiva-sonic-method-card { background: #1f1c2e; border-color: #3b3356; }
    .dark .fi-body.fi-panel-participant .collectiva-sonic-method-card.is-active { background: #2b2345; border-color: #9e8be0; }
    .dark .fi-body.fi-panel-participant .collectiva-competition-card { border-color: #3a3254; }
    .dark .fi-body.fi-panel-participant .collectiva-competition-card:hover { border-color: #6b5aa0; }
    .dark .fi-body.fi-panel-participant .collectiva-competition-selected { border-color: #399a6d; }
    .dark .fi-body.fi-panel-participant .collectiva-card-media { background: radial-gradient(circle at 50% 62%, #2f2846 0%, #241e38 78%, #1d182d 100%); border-color: #3a3154; }
    .dark .fi-body.fi-panel-participant .collectiva-competition-selected .collectiva-card-media { background: radial-gradient(circle at 50% 62%, #253a34 0%, #1d2c28 80%, #192421 100%); border-color: #2f5b4a; }
    .dark .fi-body.fi-panel-participant .collectiva-competition-art-fallback { background: #31274a; color: #d5c8f7; }
    .dark .fi-body.fi-panel-participant .collectiva-intro,
    .dark .fi-body.fi-panel-participant .collectiva-footnote,
    .dark .fi-body.fi-panel-participant .collectiva-card-fact dt { color: #b8c1c5; }
    .dark .fi-body.fi-panel-participant .collectiva-card-heading h2,
    .dark .fi-body.fi-panel-participant .collectiva-next-title,
    .dark .fi-body.fi-panel-participant .collectiva-eyebrow { color: #e6e1f5; }
    .dark .fi-body.fi-panel-participant .collectiva-card-desc { color: #c0b9d5; }
    .dark .fi-body.fi-panel-participant .collectiva-card-facts { background: #262138; border-color: #3b3256; }
    .dark .fi-body.fi-panel-participant .collectiva-card-fact--roster { border-bottom-color: #3b3256; }
    .dark .fi-body.fi-panel-participant .collectiva-card-fact dd { color: #f3effc; }
    .dark .fi-body.fi-panel-participant .collectiva-card-fact dd.is-free { color: #6ee7b7; }
    .dark .fi-body.fi-panel-participant .collectiva-choose-page .collectiva-information-link { color: #cbbdf6; }
    .dark .fi-body.fi-panel-participant .collectiva-choose-page .collectiva-information-link:hover { color: #ede8fa; }
    .dark .fi-body.fi-panel-participant .collectiva-selected-note { color: #86efac; }
    .dark .fi-body.fi-panel-participant .collectiva-unavailable { background: #2a2439; border-color: #41375b; color: #e6e1f5; }
    .dark .fi-body.fi-panel-participant [data-collectiva-upload] :is(input, select) { background: #222231; color: #f5f3fb; border-color: #746b8f; }
    .dark .fi-body.fi-panel-participant .collectiva-wizard-guidance a { color: #d3c9ef; }
    @media (max-width: 390px) {
        .fi-body.fi-panel-participant .collectiva-next-step img { display: none; }
        .fi-body.fi-panel-participant .collectiva-wizard-banner-facts { width: 100%; grid-template-columns: repeat(2, minmax(0, 1fr)); }
        .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-footer > div { flex: 1 1 auto; }
        .fi-body.fi-panel-participant .collectiva-wizard-page .fi-sc-wizard-footer .fi-btn { width: 100%; justify-content: center; }
        .fi-body.fi-panel-participant .collectiva-wizard-page .fi-form > .fi-sc-actions .fi-btn,
        .fi-body.fi-panel-participant .collectiva-wizard-page .fi-form > .fi-ac .fi-btn { width: 100%; justify-content: center; }
    }
    @media (prefers-reduced-motion: reduce) {
        .fi-body.fi-panel-participant .collectiva-competition-card,
        .fi-body.fi-panel-participant .collectiva-competition-art,
        .fi-body.fi-panel-participant .collectiva-consent-checkbox,
        .fi-body.fi-panel-participant .collectiva-choose-page .collectiva-information-link,
        .fi-body.fi-panel-participant .collectiva-dropzone,
        .fi-body.fi-panel-participant .collectiva-sonic-method-card,
        .fi-body.fi-panel-participant .collectiva-progress-fill { transition: none; }
    }
    .collectiva-dashboard { --db-ink: #17142a; --db-muted: #625d79; --db-line: #e3def2; --db-surface: #fff; --db-soft: #f0ebfc; display: grid; gap: 1.25rem; color: var(--db-ink); }
    .collectiva-dashboard * { min-width: 0; }
    .collectiva-dashboard a:focus-visible, .collectiva-dashboard button:focus-visible { outline: 3px solid #fbb83b; outline-offset: 3px; }
    .collectiva-dashboard-welcome { display: grid; gap: .25rem; padding: .1rem .2rem; }
    .collectiva-dashboard-welcome h1 { font-size: clamp(1.5rem, 2.4vw, 2rem); line-height: 1.25; font-weight: 800; letter-spacing: -.035em; }
    .collectiva-dashboard-welcome p { color: var(--db-muted); line-height: 1.5; }
    .collectiva-dashboard-hero { position: relative; isolation: isolate; display: flex; align-items: center; min-height: 11rem; overflow: hidden; border-radius: 1rem; background: radial-gradient(circle at 76% 18%, #8f1eae 0, transparent 28%), linear-gradient(115deg, #292067 2%, #372081 55%, #6f31bb 100%); color: #fff; }
    .collectiva-dashboard-hero::before { position: absolute; z-index: -1; inset: 0; content: ''; opacity: .3; background-image: linear-gradient(90deg, transparent 97%, #b5e8f2 100%), linear-gradient(0deg, transparent 97%, #b5e8f2 100%); background-size: 4.5rem 4.5rem; transform: perspective(12rem) rotateX(12deg); }
    .collectiva-dashboard-hero::after { position: absolute; right: 14%; top: -3rem; width: 14rem; height: 14rem; border: 1px solid #d9b9ff80; border-radius: 50%; box-shadow: 0 0 0 2rem #a776dc24, 0 0 0 4rem #a776dc18; content: ''; }
    .collectiva-dashboard-hero-copy { position: relative; z-index: 2; padding: 1.5rem clamp(1.5rem, 5vw, 4rem); }
    .collectiva-dashboard-hero-copy p { margin-bottom: .3rem; font-weight: 800; }
    .collectiva-dashboard-hero-copy strong { font-family: 'Archivo Black', sans-serif; font-size: clamp(1.6rem, 3vw, 2.7rem); line-height: 1.05; letter-spacing: -.04em; }
    .collectiva-dashboard-hero-copy span { display: block; width: 5rem; height: .25rem; margin-top: .85rem; border-radius: 1rem; background: #d6adff; }
    .collectiva-dashboard-hero img { position: absolute; z-index: 1; right: 2%; bottom: -25%; width: min(43%, 26rem); height: 150%; object-fit: contain; object-position: bottom right; filter: drop-shadow(0 0 1.2rem #a269e9); }
    .collectiva-dashboard-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1.25rem; }
    .collectiva-dashboard-card { display: flex; flex-direction: column; min-height: 13rem; overflow: hidden; border: 1px solid var(--db-line); border-radius: 1rem; background: var(--db-surface); box-shadow: 0 .2rem .5rem #37265f0d; }
    .collectiva-dashboard-card h2 { display: flex; align-items: center; gap: .65rem; padding: .9rem 1.1rem; border-bottom: 1px solid var(--db-line); color: #37265f; font-size: 1rem; font-weight: 800; }
    .collectiva-dashboard-card h2 > svg { width: 1.4rem; height: 1.4rem; flex: none; color: #7046c3; }
    .collectiva-dashboard-card h2 > a { margin-left: auto; color: #5b4b9a; font-size: .8rem; font-weight: 700; white-space: nowrap; }
    .collectiva-dashboard-card-body { display: flex; flex: 1; flex-direction: column; gap: .8rem; padding: 1rem 1.15rem; }
    .collectiva-dashboard-registration-top { display: flex; align-items: center; gap: .8rem; }
    .collectiva-dashboard-competition-art { width: 3.2rem; height: 3.2rem; flex: none; object-fit: contain; }
    .collectiva-dashboard-registration-name { display: grid; gap: .1rem; flex: 1; }
    .collectiva-dashboard-registration-name strong, .collectiva-dashboard-agenda > strong { font-size: 1.15rem; font-weight: 800; }
    .collectiva-dashboard-registration-name span { color: var(--db-muted); }
    .collectiva-dashboard-registration-top .fi-badge { width: max-content; flex: none; }
    .collectiva-dashboard-code { display: flex; flex-wrap: wrap; align-items: center; gap: .3rem .7rem; margin-top: auto; color: var(--db-muted); font-size: .8rem; }
    .collectiva-dashboard-code strong { color: var(--db-ink); overflow-wrap: anywhere; }
    .collectiva-dashboard-code button { color: #5b4b9a; font-weight: 800; text-decoration: underline; }
    .collectiva-dashboard-progress-label { display: flex; justify-content: space-between; font-size: .8rem; }
    .collectiva-dashboard progress { width: 100%; height: .45rem; accent-color: #5b4b9a; }
    .collectiva-dashboard-note { border-left: 3px solid #fbb83b; padding: .35rem .65rem; background: #fff8e9; font-size: .8rem; line-height: 1.5; }
    .collectiva-dashboard-card-link { display: flex; justify-content: center; align-items: center; gap: .7rem; width: 100%; margin-top: auto; padding: .5rem .7rem; border-radius: .55rem; background: var(--db-soft); color: #4b2a9a; font-size: .85rem; font-weight: 800; text-align: center; }
    .collectiva-dashboard-card-link:hover, .collectiva-dashboard-quick a:hover { background: #ded3f8; }
    .collectiva-dashboard-card-link span { font-size: 1.15rem; line-height: 1; }
    .collectiva-dashboard-agenda > p { display: flex; align-items: center; gap: .45rem; color: var(--db-muted); }
    .collectiva-dashboard-agenda > p svg { width: 1.1rem; height: 1.1rem; flex: none; }
    .collectiva-dashboard-journey { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .4rem; margin: .25rem 0; text-align: center; }
    .collectiva-dashboard-journey li { display: grid; justify-items: center; align-content: start; gap: .25rem; font-size: .8rem; }
    .collectiva-dashboard-journey-dot { display: grid; place-items: center; width: 2rem; height: 2rem; border-radius: 50%; background: #e6e1f5; color: #5b4b9a; font-weight: 800; }
    .collectiva-dashboard-journey li.is-done .collectiva-dashboard-journey-dot { background: #399a6d; color: #fff; }
    .collectiva-dashboard-journey li.is-rejected .collectiva-dashboard-journey-dot { background: #bd3b45; }
    .collectiva-dashboard-journey small { color: var(--db-muted); font-size: .72rem; }
    .collectiva-dashboard-announcements { gap: 0; }
    .collectiva-dashboard-announcements > a { display: flex; align-items: center; gap: .65rem; padding: .5rem 0; border-bottom: 1px solid var(--db-line); }
    .collectiva-dashboard-announcements > a:last-child { border-bottom: 0; }
    .collectiva-dashboard-announcements > a > svg { width: 1.35rem; height: 1.35rem; flex: none; color: #7046c3; }
    .collectiva-dashboard-announcements > a > span:nth-child(2) { display: grid; gap: .1rem; flex: 1; }
    .collectiva-dashboard-announcements strong { font-size: .85rem; line-height: 1.3; }
    .collectiva-dashboard-announcements small { color: var(--db-muted); font-size: .74rem; }
    .collectiva-dashboard-quick { display: grid; gap: .75rem; }
    .collectiva-dashboard-quick h2 { font-size: 1.1rem; font-weight: 800; }
    .collectiva-dashboard-quick nav { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: .8rem; }
    .collectiva-dashboard-quick a { display: flex; align-items: center; gap: .65rem; padding: .85rem 1rem; border: 1px solid var(--db-line); border-radius: .9rem; background: #f2eefc; font-size: .82rem; font-weight: 800; line-height: 1.3; }
    .collectiva-dashboard-quick svg { width: 1.5rem; height: 1.5rem; flex: none; color: #7953c8; }
    .dark .collectiva-dashboard { --db-ink: #f5f3fb; --db-muted: #bbb5d1; --db-line: #49405f; --db-surface: #222231; --db-soft: #33284e; }
    .dark .collectiva-dashboard-card h2 { color: #e6e1f5; }
    .dark .collectiva-dashboard-card h2 > a, .dark .collectiva-dashboard-code button, .dark .collectiva-dashboard-card-link { color: #d7baff; }
    .dark .collectiva-dashboard-note { background: #3d3328; }
    .dark .collectiva-dashboard-quick a { background: #2a2439; }
    .dark .collectiva-dashboard-card-link:hover, .dark .collectiva-dashboard-quick a:hover { background: #453367; }
    @media (max-width: 1050px) { .collectiva-dashboard-quick nav { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
    @media (max-width: 760px) { .collectiva-dashboard-grid { grid-template-columns: 1fr; } .collectiva-dashboard-hero img { right: -8%; width: 52%; } }
    @media (max-width: 560px) { .collectiva-dashboard-hero { min-height: 10rem; } .collectiva-dashboard-hero-copy { padding: 1.2rem; } .collectiva-dashboard-hero-copy strong { font-size: 1.45rem; } .collectiva-dashboard-hero img { right: -16%; width: 65%; opacity: .75; } .collectiva-dashboard-quick nav { grid-template-columns: repeat(2, minmax(0, 1fr)); } .collectiva-dashboard-registration-top { flex-wrap: wrap; } }
    @media (max-width: 390px) { .collectiva-dashboard-journey { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; } .collectiva-dashboard-quick nav { grid-template-columns: 1fr; } }
</style>
