@php
    $isOwner = \App\Support\DistributorContext::isDistributorOwner();
    $deviceMgmtUrl = $isOwner ? \App\Filament\Distributor\Pages\DeviceManagement::getUrl() : null;
    $hasQuery = filled($this->searchQuery ?? '');
@endphp

<div
    class="bee-prod-search-bar"
    x-data="beeDistributorProductSearch()"
    x-on:livewire:navigating.window="destroy()"
>
    <style>
        .bee-prod-search-bar {
            background: #ffffff;
            border: 1.5px solid #dce5ea;
            border-radius: 0.95rem;
            padding: 0.75rem 0.95rem;
            box-shadow: 0 3px 12px -6px rgba(20, 43, 59, 0.12);
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 0.75rem;
            transition: border-color 150ms ease, box-shadow 150ms ease;
        }
        .bee-prod-search-bar:focus-within {
            border-color: #F5B942;
            box-shadow: 0 0 0 3px rgba(245, 185, 66, 0.22);
        }
        .bee-prod-search-wrap {
            position: relative;
            flex: 1 1 320px;
            min-width: 220px;
            display: flex;
            align-items: center;
            gap: 0.65rem;
        }
        .bee-prod-barcode-ico {
            flex-shrink: 0;
            width: 1.3rem;
            height: 1.3rem;
            color: #D99C24;
        }
        .bee-prod-search-input {
            width: 100%;
            border: none;
            background: transparent;
            color: #142B3B;
            font-family: 'Lexend', ui-sans-serif, system-ui, sans-serif;
            font-size: 0.9rem;
            font-weight: 500;
            padding: 0.25rem 0;
            outline: none;
        }
        .bee-prod-search-input::placeholder {
            color: #94a3b8;
            font-weight: 400;
        }
        .bee-prod-clear-btn {
            flex-shrink: 0;
            border: none;
            background: #f1f5f9;
            color: #475569;
            width: 1.75rem;
            height: 1.75rem;
            border-radius: 9999px;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
            font-size: 1rem;
            line-height: 1;
            transition: background 150ms, color 150ms;
        }
        .bee-prod-clear-btn:hover {
            background: #142B3B;
            color: #F5B942;
        }
        .bee-prod-right-meta {
            display: flex;
            flex-wrap: wrap;
            align-items: center;
            gap: 0.5rem;
        }
        .bee-prod-scan-pill {
            display: inline-flex;
            align-items: center;
            gap: 0.4rem;
            padding: 0.32rem 0.7rem;
            border-radius: 9999px;
            border: 1px solid #e2e8f0;
            background: #f8fafc;
            color: #142B3B;
            font-family: 'Saira', ui-sans-serif, system-ui, sans-serif;
            font-size: 0.72rem;
            font-weight: 700;
            text-decoration: none;
            white-space: nowrap;
            transition: border-color 150ms, background 150ms;
        }
        .bee-prod-scan-pill:hover {
            border-color: #F5B942;
            background: #fffbeb;
        }
        .bee-prod-dot {
            width: 0.48rem;
            height: 0.48rem;
            border-radius: 9999px;
            background: #10b981;
            box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.2);
        }
        .bee-prod-dot-off {
            background: #f43f5e;
            box-shadow: 0 0 0 3px rgba(244, 63, 94, 0.18);
        }
        .bee-prod-last-scan {
            display: inline-flex;
            align-items: center;
            gap: 0.35rem;
            padding: 0.28rem 0.65rem;
            border-radius: 9999px;
            background: #ecfdf5;
            border: 1px solid #a7f3d0;
            color: #065f46;
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 0.72rem;
            font-weight: 700;
            white-space: nowrap;
        }
    </style>

    <div class="bee-prod-search-wrap">
        <svg class="bee-prod-barcode-ico" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2">
            <path stroke-linecap="round" stroke-linejoin="round" d="M3 5v14M7 5v14M10 5v14M14 5v14M17 5v14M21 5v14" />
        </svg>

        <input
            x-ref="searchInput"
            type="text"
            autocomplete="off"
            wire:model.live.debounce.220ms="searchQuery"
            @keydown="onInputKeyDown($event)"
            @paste="onInputPaste($event)"
            @input="onInputChange($event)"
            placeholder="Scan barcode (hands-free or here), or search by product name, product code, or barcode..."
            class="bee-prod-search-input"
            aria-label="Search products by name, product code, or barcode"
        />

        @if ($hasQuery)
            <button
                type="button"
                wire:click="clearSearch"
                @click="lastScanned = ''; $nextTick(() => $refs.searchInput?.focus())"
                class="bee-prod-clear-btn"
                title="Clear search"
                aria-label="Clear search"
            >
                &times;
            </button>
        @endif
    </div>

    <div class="bee-prod-right-meta">
        <template x-if="lastScanned">
            <span class="bee-prod-last-scan">
                <span>✓ Scanned:</span>
                <span x-text="lastScanned"></span>
            </span>
        </template>

        @if ($deviceMgmtUrl)
            <a
                href="{{ $deviceMgmtUrl }}"
                class="bee-prod-scan-pill"
                title="Configure Barcode Reader in Device Management"
            >
                <span class="bee-prod-dot" :class="scannerEnabled ? '' : 'bee-prod-dot-off'"></span>
                <span x-text="scannerEnabled ? 'Scanner Ready' : 'Scanner Off'"></span>
            </a>
        @else
            <span class="bee-prod-scan-pill">
                <span class="bee-prod-dot" :class="scannerEnabled ? '' : 'bee-prod-dot-off'"></span>
                <span x-text="scannerEnabled ? 'Scanner Ready' : 'Scanner Off'"></span>
            </span>
        @endif
    </div>
</div>

@once
<script>
    window.beeDistributorProductSearch = function () {
        const STORAGE_KEY = 'bee2bix_distributor_device_settings_v1';

        const readCfg = () => {
            try {
                const raw = localStorage.getItem(STORAGE_KEY);
                const parsed = raw ? JSON.parse(raw) : {};
                return {
                    enabled: parsed?.scanner?.enabled !== false,
                    suffixMode: parsed?.scanner?.suffixMode || 'auto',
                    maxKeystrokeGapMs: Math.max(50, Math.min(350, Number(parsed?.scanner?.maxKeystrokeGapMs || 140))),
                    minBarcodeLength: Math.max(4, Math.min(14, Number(parsed?.scanner?.minBarcodeLength || 4))),
                    dedupeWindowMs: Math.max(0, Math.min(1000, Number(parsed?.scanner?.dedupeWindowMs ?? 220))),
                    stripPrefix: String(parsed?.scanner?.stripPrefix || '').trim(),
                    stripSuffix: String(parsed?.scanner?.stripSuffix || '').trim(),
                    beepEnabled: parsed?.scanner?.beepEnabled !== false,
                    beepVolume: Number(parsed?.scanner?.beepVolume ?? 0.08),
                };
            } catch {
                return {
                    enabled: true,
                    suffixMode: 'auto',
                    maxKeystrokeGapMs: 140,
                    minBarcodeLength: 4,
                    dedupeWindowMs: 220,
                    stripPrefix: '',
                    stripSuffix: '',
                    beepEnabled: true,
                    beepVolume: 0.08,
                };
            }
        };

        const cleanBarcode = (raw, cfg) => {
            if (!raw) return '';
            let v = String(raw).replace(/[\x00-\x1F\x7F\uFEFF\u200B-\u200D]+/g, '').trim();
            if (!v) return '';
            if (cfg.stripPrefix && v.startsWith(cfg.stripPrefix)) {
                v = v.slice(cfg.stripPrefix.length);
            }
            if (cfg.stripSuffix && v.endsWith(cfg.stripSuffix)) {
                v = v.slice(0, v.length - cfg.stripSuffix.length);
            }
            if (/^\][A-Za-z][0-9A-Za-z]/.test(v)) {
                v = v.slice(3);
            }
            v = v.replace(/\s+/g, '');
            const g1 = v.match(/^\(01\)(\d{14})/);
            if (g1) return g1[1].startsWith('0') ? g1[1].slice(1) : g1[1];
            if (v.length > 16) {
                const rawGs1 = v.match(/^01(\d{14})/);
                if (rawGs1) return rawGs1[1].startsWith('0') ? rawGs1[1].slice(1) : rawGs1[1];
            }
            return v;
        };

        const playBeep = (cfg) => {
            if (!cfg.beepEnabled || cfg.beepVolume <= 0) return;
            try {
                const Ctx = window.AudioContext || window.webkitAudioContext;
                if (!Ctx) return;
                const ctx = new Ctx();
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = 1480;
                gain.gain.setValueAtTime(Math.min(0.25, Math.max(0.01, cfg.beepVolume)), ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.085);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start();
                osc.stop(ctx.currentTime + 0.09);
                osc.onended = () => ctx.close().catch(() => {});
            } catch {}
        };

        return {
            scannerEnabled: true,
            lastScanned: '',
            _buffer: '',
            _lastKeyTime: 0,
            _keyGaps: [],
            _flushTimer: null,
            _inputNoEnterTimer: null,
            _inputKeyTimes: [],
            _lastAppliedCode: '',
            _lastAppliedAt: 0,
            _boundKeyDown: null,
            _boundSerial: null,
            _initialized: false,

            init() {
                if (this._initialized) return;
                this._initialized = true;

                // Ensure any stale global listener from a previous Livewire render is removed first
                if (typeof window.__beeDistProdSearchCleanup === 'function') {
                    window.__beeDistProdSearchCleanup();
                }

                this.scannerEnabled = readCfg().enabled;
                this._boundKeyDown = (e) => this.onWindowKeyDown(e);
                this._boundSerial = (e) => {
                    const code = e?.detail?.code;
                    if (code) this.applyScan(code);
                };
                window.addEventListener('keydown', this._boundKeyDown, true);
                window.addEventListener('bee2bix:dist-serial-barcode-scan', this._boundSerial);

                window.__beeDistProdSearchCleanup = () => this.destroy();
            },

            destroy() {
                if (this._boundKeyDown) {
                    window.removeEventListener('keydown', this._boundKeyDown, true);
                    this._boundKeyDown = null;
                }
                if (this._boundSerial) {
                    window.removeEventListener('bee2bix:dist-serial-barcode-scan', this._boundSerial);
                    this._boundSerial = null;
                }
                clearTimeout(this._flushTimer);
                clearTimeout(this._inputNoEnterTimer);
                this._initialized = false;
            },

            applyScan(raw) {
                const cfg = readCfg();
                this.scannerEnabled = cfg.enabled;
                const cleaned = cleanBarcode(raw, cfg);
                if (!cleaned) return;

                const now = Date.now();
                if (cfg.dedupeWindowMs > 0 && this._lastAppliedCode === cleaned.toLowerCase() && (now - this._lastAppliedAt) < cfg.dedupeWindowMs) {
                    return;
                }
                this._lastAppliedCode = cleaned.toLowerCase();
                this._lastAppliedAt = now;

                this.lastScanned = cleaned;
                if (this.$refs.searchInput) {
                    this.$refs.searchInput.value = cleaned;
                }
                playBeep(cfg);
                this.$wire.applyScannedSearch(cleaned);
            },

            onInputKeyDown(e) {
                const cfg = readCfg();
                this.scannerEnabled = cfg.enabled;

                const isCtrlJ = e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'j';
                const isEnter = e.key === 'Enter' || e.code === 'NumpadEnter' || isCtrlJ;
                const isTab = e.key === 'Tab';

                if (isEnter || isTab) {
                    const liveVal = e.currentTarget.value;
                    if (!liveVal.trim()) return;
                    e.preventDefault();
                    clearTimeout(this._inputNoEnterTimer);
                    this._inputKeyTimes = [];
                    this.applyScan(liveVal);
                    return;
                }

                if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
                    this._inputKeyTimes.push(Date.now());
                    if (this._inputKeyTimes.length > 40) this._inputKeyTimes.shift();
                }
            },

            onInputChange(e) {
                const cfg = readCfg();
                if (!cfg.enabled) return;
                if (cfg.suffixMode === 'enter' || cfg.suffixMode === 'tab') return;

                const liveVal = e.currentTarget.value;
                const cleaned = cleanBarcode(liveVal, cfg);
                clearTimeout(this._inputNoEnterTimer);
                if (!cleaned) {
                    this.lastScanned = '';
                    this._inputKeyTimes = [];
                    return;
                }
                if (cleaned.length < Math.max(6, cfg.minBarcodeLength)) return;

                const times = this._inputKeyTimes;
                if (times.length >= 4) {
                    const avg = (times[times.length - 1] - times[0]) / Math.max(1, times.length - 1);
                    if (avg <= cfg.maxKeystrokeGapMs) {
                        this._inputNoEnterTimer = setTimeout(() => {
                            this._inputKeyTimes = [];
                            if (this.$refs.searchInput && this.$refs.searchInput.value === liveVal) {
                                this.applyScan(liveVal);
                            }
                        }, Math.max(160, cfg.maxKeystrokeGapMs + 45));
                    }
                }
            },

            onInputPaste(e) {
                const cfg = readCfg();
                if (!cfg.enabled) return;
                const pasted = e.clipboardData?.getData('text') || '';
                const cleaned = cleanBarcode(pasted, cfg);
                if (cleaned.length >= cfg.minBarcodeLength && /^[0-9A-Za-z\-_]+$/.test(cleaned)) {
                    e.preventDefault();
                    this.applyScan(pasted);
                }
            },

            onWindowKeyDown(e) {
                const cfg = readCfg();
                this.scannerEnabled = cfg.enabled;
                if (!cfg.enabled) return;

                const target = e.target;
                const tag = target?.tagName?.toLowerCase();
                if (
                    tag === 'input' ||
                    tag === 'textarea' ||
                    tag === 'select' ||
                    target?.isContentEditable
                ) {
                    return;
                }

                // Do not intercept while a Filament modal dialog is open
                if (document.querySelector('.fi-modal-window')) {
                    return;
                }

                const now = Date.now();
                const isCtrlJ = e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'j';
                const isEnter = e.key === 'Enter' || e.code === 'NumpadEnter' || isCtrlJ;
                const isTab = e.key === 'Tab';

                if (isEnter || isTab) {
                    const accept =
                        cfg.suffixMode === 'auto' ||
                        (cfg.suffixMode === 'enter' && isEnter) ||
                        (cfg.suffixMode === 'tab' && isTab);

                    if (accept && this._buffer.length >= cfg.minBarcodeLength) {
                        e.preventDefault();
                        e.stopPropagation();
                        clearTimeout(this._flushTimer);
                        const raw = this._buffer;
                        this._buffer = '';
                        this._keyGaps = [];
                        this._lastKeyTime = 0;
                        this.applyScan(raw);
                    } else {
                        clearTimeout(this._flushTimer);
                        this._buffer = '';
                        this._keyGaps = [];
                        this._lastKeyTime = 0;
                    }
                    return;
                }

                if (e.ctrlKey || e.altKey || e.metaKey) return;
                if (['Shift', 'CapsLock', 'Alt', 'Control', 'Meta'].includes(e.key)) return;

                if (e.key.length === 1) {
                    const gap = this._lastKeyTime > 0 ? now - this._lastKeyTime : 0;
                    if (this._lastKeyTime > 0 && gap > cfg.maxKeystrokeGapMs) {
                        this._buffer = '';
                        this._keyGaps = [];
                    } else if (this._lastKeyTime > 0) {
                        this._keyGaps.push(gap);
                    }

                    if (tag === 'button' && e.key === ' ' && this._buffer.length >= 2) {
                        e.preventDefault();
                        e.stopPropagation();
                    }

                    this._buffer += e.key;
                    this._lastKeyTime = now;

                    clearTimeout(this._flushTimer);
                    if (cfg.suffixMode === 'auto' || cfg.suffixMode === 'none') {
                        this._flushTimer = setTimeout(() => {
                            const raw = this._buffer;
                            const gaps = this._keyGaps;
                            this._buffer = '';
                            this._keyGaps = [];
                            this._lastKeyTime = 0;
                            const cleaned = cleanBarcode(raw, cfg);
                            const avgGap = gaps.length ? (gaps.reduce((a, b) => a + b, 0) / gaps.length) : 999;
                            if (cleaned.length >= Math.max(6, cfg.minBarcodeLength) || (cleaned.length >= cfg.minBarcodeLength && avgGap <= 65)) {
                                this.applyScan(raw);
                            }
                        }, Math.max(160, cfg.maxKeystrokeGapMs + 45));
                    }
                }
            },
        };
    };
</script>
@endonce
