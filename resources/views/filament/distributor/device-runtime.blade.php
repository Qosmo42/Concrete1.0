@php
    $isDistributor = \App\Support\DistributorContext::isDistributorOwner();
@endphp

@if ($isDistributor)
<script>
    (function () {
        if (window.__bee2bixDistDeviceRuntime) return;
        window.__bee2bixDistDeviceRuntime = true;

        const KEY = 'bee2bix_distributor_device_settings_v1';
        const readCfg = () => {
            try {
                const raw = localStorage.getItem(KEY);
                return raw ? JSON.parse(raw) : null;
            } catch {
                return null;
            }
        };

        const cleanCode = (raw, cfg) => {
            if (!raw) return '';
            let v = String(raw).replace(/[\x00-\x1F\x7F\uFEFF\u200B-\u200D]+/g, '').trim();
            const pre = cfg?.scanner?.stripPrefix?.trim();
            const suf = cfg?.scanner?.stripSuffix?.trim();
            if (pre && v.startsWith(pre)) v = v.slice(pre.length);
            if (suf && v.endsWith(suf)) v = v.slice(0, v.length - suf.length);
            if (/^\][A-Za-z][0-9A-Za-z]/.test(v)) v = v.slice(3);
            v = v.replace(/\s+/g, '');
            const g1 = v.match(/^\(01\)(\d{14})/);
            if (g1) return g1[1].startsWith('0') ? g1[1].slice(1) : g1[1];
            return v;
        };

        const beep = (vol = 0.08) => {
            try {
                const Ctx = window.AudioContext || window.webkitAudioContext;
                if (!Ctx || vol <= 0) return;
                const ctx = new Ctx();
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = 1480;
                gain.gain.setValueAtTime(Math.min(0.25, vol), ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.085);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start();
                osc.stop(ctx.currentTime + 0.09);
                osc.onended = () => ctx.close().catch(() => {});
            } catch {}
        };

        // Enhance all Distributor barcode inputs (Products, PO, Direct GRN, Delivery OTP/QR) with saved Device Management settings
        let lastCode = '';
        let lastAt = 0;

        document.addEventListener('keydown', function (e) {
            const target = e.target;
            if (!target || target.tagName !== 'INPUT') return;
            const id = (target.id || '').toLowerCase();
            const name = (target.name || '').toLowerCase();
            const isBarcodeField = id.includes('barcode') || name.includes('barcode') || id.includes('otp') || name.includes('otp');
            if (!isBarcodeField) return;

            const cfg = readCfg();
            if (cfg && cfg.scanner && cfg.scanner.enabled === false) return;

            const isCtrlJ = e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'j';
            const isEnter = e.key === 'Enter' || e.code === 'NumpadEnter' || isCtrlJ;
            const isTab = e.key === 'Tab';
            const suffixMode = cfg?.scanner?.suffixMode || 'auto';
            const accept = (suffixMode === 'auto' && (isEnter || isTab))
                || (suffixMode === 'enter' && isEnter)
                || (suffixMode === 'tab' && isTab);

            if (!accept) return;

            if (isEnter && cfg?.scanner?.preventFormSubmitOnEnter !== false) {
                e.preventDefault();
            }

            const cleaned = cleanCode(target.value, cfg);
            const minLen = Math.max(4, Number(cfg?.scanner?.minBarcodeLength || 4));
            const dedupeMs = Math.max(0, Number(cfg?.scanner?.dedupeWindowMs ?? 220));
            const now = Date.now();

            if (cleaned && cleaned !== target.value) {
                target.value = cleaned;
                target.dispatchEvent(new Event('input', { bubbles: true }));
                target.dispatchEvent(new Event('change', { bubbles: true }));
            }
            if (cleaned.length >= minLen && cfg?.scanner?.beepEnabled !== false) {
                if (!(dedupeMs > 0 && lastCode === cleaned.toLowerCase() && (now - lastAt) < dedupeMs)) {
                    lastCode = cleaned.toLowerCase();
                    lastAt = now;
                    beep(cfg?.scanner?.beepVolume ?? 0.08);
                }
            }
        }, true);
    })();
</script>
@endif
