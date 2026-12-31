<x-filament-panels::page>
    @php
        $distributorName = $this->getDistributorName();
        $productsForTest = $this->getProductsForScannerTest();
    @endphp

    <style>
        .bee-dm-wrap { font-family: 'Lexend', ui-sans-serif, system-ui, sans-serif; color: #142B3B; }
        .bee-dm-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; margin-bottom: 1.25rem; }
        .bee-dm-btn { display: inline-flex; align-items: center; gap: 0.45rem; padding: 0.55rem 1rem; border-radius: 0.65rem; font-family: 'Saira', sans-serif; font-size: 0.8rem; font-weight: 700; cursor: pointer; border: 1px solid #cbd5e1; background: #fff; color: #142B3B; transition: all 0.15s; }
        .bee-dm-btn:hover { border-color: #F5B942; }
        .bee-dm-btn-navy { background: #142B3B; color: #F5B942; border-color: #142B3B; }
        .bee-dm-btn-navy:hover { background: #1E3F56; }
        .bee-dm-btn-gold { background: #F5B942; color: #0D1E2A; border-color: #D99C24; }
        .bee-dm-btn-gold:hover { background: #F8CB6E; }
        .bee-dm-status-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(290px, 1fr)); gap: 1rem; margin-bottom: 1.35rem; }
        .bee-dm-status-card { background: #fff; border: 1px solid #e2e8f0; border-radius: 1rem; padding: 1rem 1.15rem; display: flex; align-items: center; justify-content: space-between; gap: 0.85rem; box-shadow: 0 2px 10px -4px rgba(20,43,59,0.08); }
        .bee-dm-icon { width: 46px; height: 46px; border-radius: 0.75rem; display: flex; align-items: center; justify-content: center; flex-shrink: 0; font-size: 1.25rem; }
        .bee-dm-icon-navy { background: #142B3B; color: #F5B942; }
        .bee-dm-icon-gold { background: rgba(245,185,66,0.22); color: #142B3B; }
        .bee-dm-badge { display: inline-flex; align-items: center; gap: 0.35rem; padding: 0.15rem 0.55rem; border-radius: 999px; font-size: 0.68rem; font-weight: 700; }
        .bee-dm-badge-ok { background: #ecfdf5; color: #047857; }
        .bee-dm-badge-warn { background: #fffbeb; color: #b45309; }
        .bee-dm-badge-off { background: #fff1f2; color: #be123c; }
        .bee-dm-main-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(420px, 1fr)); gap: 1.25rem; }
        @media (max-width: 640px) { .bee-dm-main-grid { grid-template-columns: 1fr; } }
        .bee-dm-panel { background: #fff; border: 1px solid #dce5ea; border-radius: 1rem; overflow: hidden; box-shadow: 0 4px 16px -8px rgba(20,43,59,0.12); display: flex; flex-direction: column; }
        .bee-dm-panel-head { background: #142B3B; color: #fff; padding: 1rem 1.25rem; display: flex; align-items: center; justify-content: space-between; gap: 0.75rem; }
        .bee-dm-panel-title { font-family: 'Saira', sans-serif; font-size: 1rem; font-weight: 800; margin: 0; }
        .bee-dm-panel-sub { font-size: 0.72rem; color: #cbd5e1; margin-top: 2px; }
        .bee-dm-panel-body { padding: 1.25rem; display: flex; flex-direction: column; gap: 1rem; flex: 1; }
        .bee-dm-testbox { border: 2px dashed #cbd5e1; background: #f8fafc; border-radius: 0.9rem; padding: 0.95rem 1rem; transition: all 0.15s; }
        .bee-dm-testbox.active { border-color: #F5B942; background: #fffbeb; border-style: solid; }
        .bee-dm-form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.85rem; }
        @media (max-width: 640px) { .bee-dm-form-grid { grid-template-columns: 1fr; } }
        .bee-dm-col-2 { grid-column: span 2 / span 2; }
        @media (max-width: 640px) { .bee-dm-col-2 { grid-column: span 1 / span 1; } }
        .bee-dm-label { display: block; font-size: 0.74rem; font-weight: 700; color: #142B3B; margin-bottom: 0.3rem; }
        .bee-dm-input, .bee-dm-select { width: 100%; border: 1px solid #cbd5e1; border-radius: 0.65rem; padding: 0.5rem 0.75rem; font-size: 0.84rem; color: #142B3B; background: #fff; outline: none; }
        .bee-dm-input:focus, .bee-dm-select:focus { border-color: #F5B942; box-shadow: 0 0 0 3px rgba(245,185,66,0.2); }
        .bee-dm-toggles { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 0.75rem; padding: 0.75rem 0.9rem; font-size: 0.78rem; font-weight: 600; }
        .bee-dm-toast { position: fixed; right: 20px; bottom: 20px; z-index: 9999; padding: 0.75rem 1.1rem; border-radius: 0.85rem; font-size: 0.8rem; font-weight: 700; box-shadow: 0 12px 30px -8px rgba(13,30,42,0.35); border: 1.5px solid; }
        .bee-dm-toast-ok { background: #ecfdf5; color: #065f46; border-color: #6ee7b7; }
        .bee-dm-toast-err { background: #fff1f2; color: #9f1239; border-color: #fda4af; }
        .bee-dm-pill { padding: 0.2rem 0.55rem; border-radius: 0.45rem; border: 1px solid #cbd5e1; background: #fff; font-size: 0.68rem; font-weight: 700; cursor: pointer; color: #142B3B; }
        .bee-dm-pill.active { background: #142B3B; color: #F5B942; border-color: #142B3B; }
    </style>

    <div
        class="bee-dm-wrap"
        x-data="beeDistributorDeviceManager(@js($distributorName), @js($productsForTest))"
    >
        {{-- Toast --}}
        <div
            x-show="toast.text"
            x-transition
            class="bee-dm-toast"
            :class="toast.type === 'error' ? 'bee-dm-toast-err' : 'bee-dm-toast-ok'"
            x-text="toast.text"
            style="display: none;"
        ></div>

        {{-- Top Action Bar --}}
        <div class="bee-dm-top">
            <div style="font-size: 0.85rem; color: #475569;">
                Configure, calibrate, and test your <strong>Barcode Reader</strong> (Products, Purchase Orders &amp; Direct GRN) and <strong>Invoice / Slip Printer</strong>.
            </div>
            <div style="display: flex; flex-wrap: wrap; gap: 0.5rem;">
                <button type="button" class="bee-dm-btn" @click="resetDefaults()">
                    ↺ Reset Defaults
                </button>
                <button type="button" class="bee-dm-btn bee-dm-btn-navy" @click="saveSettings()">
                    ✓ Save Device Settings
                </button>
            </div>
        </div>

        {{-- Live Hardware Status Cards --}}
        <div class="bee-dm-status-grid">
            <div class="bee-dm-status-card">
                <div style="display: flex; align-items: center; gap: 0.85rem; min-width: 0;">
                    <div class="bee-dm-icon bee-dm-icon-navy">▤</div>
                    <div style="min-width: 0;">
                        <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                            <strong style="font-family: 'Saira', sans-serif; font-size: 0.95rem;">Barcode Reader</strong>
                            <span
                                class="bee-dm-badge"
                                :class="!cfg.scanner.enabled ? 'bee-dm-badge-off' : (serialScannerConnected || cfg.scanner.lastVerifiedAt ? 'bee-dm-badge-ok' : 'bee-dm-badge-warn')"
                                x-text="!cfg.scanner.enabled ? 'Disabled' : (serialScannerConnected ? 'Serial Connected' : (cfg.scanner.lastVerifiedAt ? 'Verified' : 'Ready (Not Tested)'))"
                            ></span>
                        </div>
                        <div style="font-size: 0.74rem; color: #64748b; margin-top: 2px;" x-text="cfg.scanner.deviceName + ' • Gap ' + cfg.scanner.maxKeystrokeGapMs + 'ms • ' + cfg.scanner.suffixMode.toUpperCase()"></div>
                        <div x-show="cfg.scanner.lastVerifiedAt" style="font-size: 0.71rem; color: #047857; font-weight: 600; margin-top: 2px;" x-text="'Last scan: ' + (cfg.scanner.lastVerifiedBarcode || '') + ' (' + (cfg.scanner.lastDetectedTerminator || 'OK') + ')'"></div>
                    </div>
                </div>
                <button type="button" class="bee-dm-btn bee-dm-btn-gold" @click="$refs.scanTestInput.focus()">
                    Test Scan
                </button>
            </div>

            <div class="bee-dm-status-card">
                <div style="display: flex; align-items: center; gap: 0.85rem; min-width: 0;">
                    <div class="bee-dm-icon bee-dm-icon-gold">🖨</div>
                    <div style="min-width: 0;">
                        <div style="display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap;">
                            <strong style="font-family: 'Saira', sans-serif; font-size: 0.95rem;">Invoice &amp; Slip Printer</strong>
                            <span
                                class="bee-dm-badge"
                                :class="!cfg.printer.enabled ? 'bee-dm-badge-off' : (serialPrinterConnected || usbPrinterInfo || cfg.printer.lastVerifiedAt ? 'bee-dm-badge-ok' : 'bee-dm-badge-warn')"
                                x-text="!cfg.printer.enabled ? 'Disabled' : (serialPrinterConnected ? 'Serial Connected' : (cfg.printer.lastVerifiedAt ? 'Verified' : 'Ready (Not Tested)'))"
                            ></span>
                        </div>
                        <div style="font-size: 0.74rem; color: #64748b; margin-top: 2px;" x-text="cfg.printer.deviceName + ' • Paper: ' + cfg.printer.paperFormat.toUpperCase()"></div>
                        <div x-show="cfg.printer.lastVerifiedAt" style="font-size: 0.71rem; color: #047857; font-weight: 600; margin-top: 2px;" x-text="'Last test print: ' + formatIso(cfg.printer.lastVerifiedAt)"></div>
                    </div>
                </div>
                <button type="button" class="bee-dm-btn bee-dm-btn-navy" @click="printTestPage()">
                    Test Print
                </button>
            </div>
        </div>

        {{-- Two-Column Configuration Panels --}}
        <div class="bee-dm-main-grid">
            {{-- BARCODE READER PANEL --}}
            <div class="bee-dm-panel">
                <div class="bee-dm-panel-head">
                    <div>
                        <h3 class="bee-dm-panel-title">Barcode Reader Settings &amp; Live Tester</h3>
                        <div class="bee-dm-panel-sub">USB HID, 2.4GHz Wireless, Bluetooth &amp; COM Serial Scanners</div>
                    </div>
                    <label style="display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.78rem; font-weight: 700; cursor: pointer;">
                        <input type="checkbox" x-model="cfg.scanner.enabled" style="accent-color: #F5B942; width: 1rem; height: 1rem;" />
                        <span>Enabled</span>
                    </label>
                </div>

                <div class="bee-dm-panel-body">
                    {{-- Live Hardware Test Pad --}}
                    <div class="bee-dm-testbox" :class="testFocused ? 'active' : ''">
                        <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4rem; margin-bottom: 0.5rem;">
                            <span style="font-family: 'Saira', sans-serif; font-size: 0.76rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; color: #142B3B;">
                                ✓ Live Hardware Connection Test
                            </span>
                            <span style="font-size: 0.71rem; color: #64748b;" x-text="testFocused ? 'Listening — scan any product barcode now!' : 'Click box below & pull scanner trigger'"></span>
                        </div>
                        <div style="display: flex; gap: 0.5rem;">
                            <input
                                x-ref="scanTestInput"
                                type="text"
                                autocomplete="off"
                                x-model="testInput"
                                @focus="testFocused = true"
                                @blur="testFocused = false"
                                @keydown="onTestKeyDown($event)"
                                placeholder="Click here and scan any product barcode..."
                                class="bee-dm-input"
                                style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-weight: 700;"
                            />
                            <button type="button" class="bee-dm-btn bee-dm-btn-navy" @click="manualCheckTest()">
                                Check
                            </button>
                        </div>

                        {{-- Latest Scan Result --}}
                        <template x-if="scanHistory.length > 0">
                            <div style="margin-top: 0.75rem; background: #fff; border: 1px solid #a7f3d0; border-radius: 0.7rem; padding: 0.75rem; font-size: 0.78rem;">
                                <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4rem;">
                                    <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem;">
                                        <span style="font-family: monospace; font-weight: 800; background: #d1fae5; color: #065f46; padding: 0.15rem 0.5rem; border-radius: 0.4rem;" x-text="scanHistory[0].cleaned"></span>
                                        <span style="background: #f1f5f9; color: #142B3B; padding: 0.15rem 0.5rem; border-radius: 999px; font-size: 0.7rem; font-weight: 700;" x-text="scanHistory[0].symbology + (scanHistory[0].countryHint ? ' • ' + scanHistory[0].countryHint : '')"></span>
                                        <template x-if="scanHistory[0].checkDigitValid !== null">
                                            <span
                                                style="padding: 0.15rem 0.5rem; border-radius: 999px; font-size: 0.68rem; font-weight: 700;"
                                                :style="scanHistory[0].checkDigitValid ? 'background:#ecfdf5;color:#047857;' : 'background:#fff1f2;color:#be123c;'"
                                                x-text="scanHistory[0].checkDigitValid ? 'Check Digit Valid' : 'Invalid Check Digit'"
                                            ></span>
                                        </template>
                                    </div>
                                    <span style="font-size: 0.71rem; color: #64748b;" x-text="scanHistory[0].terminator + (scanHistory[0].avgGapMs !== null ? ' • ' + scanHistory[0].avgGapMs + 'ms/char' : '')"></span>
                                </div>

                                <template x-if="scanHistory[0].matchedProduct">
                                    <div style="margin-top: 0.55rem; background: #ecfdf5; border-radius: 0.5rem; padding: 0.45rem 0.65rem; display: flex; justify-content: space-between; align-items: center; gap: 0.5rem;">
                                        <div>
                                            <strong style="color: #065f46;" x-text="'Catalog Match: ' + scanHistory[0].matchedProduct.name"></strong>
                                            <span style="color: #047857; font-size: 0.72rem;" x-text="scanHistory[0].matchedProduct.product_code ? ' (Code: ' + scanHistory[0].matchedProduct.product_code + ')' : ''"></span>
                                        </div>
                                        <strong style="font-family: 'Saira', sans-serif;" x-text="'LKR ' + Number(scanHistory[0].matchedProduct.wholesale_price || 0).toLocaleString(undefined, {minimumFractionDigits:2, maximumFractionDigits:2})"></strong>
                                    </div>
                                </template>

                                <template x-if="!scanHistory[0].matchedProduct">
                                    <div style="margin-top: 0.55rem; background: #fffbeb; color: #92400e; border-radius: 0.5rem; padding: 0.45rem 0.65rem; font-size: 0.73rem;">
                                        Scanner is working properly! Barcode <strong x-text="scanHistory[0].cleaned"></strong> is not yet assigned to a product in your catalog.
                                    </div>
                                </template>

                                <template x-if="scanHistory[0].avgGapMs !== null && scanHistory[0].avgGapMs > cfg.scanner.maxKeystrokeGapMs - 20">
                                    <div style="margin-top: 0.55rem; background: #fff1f2; color: #9f1239; border-radius: 0.5rem; padding: 0.45rem 0.65rem; display: flex; justify-content: space-between; align-items: center; gap: 0.5rem; font-size: 0.72rem;">
                                        <span x-text="'Scanner speed (' + scanHistory[0].avgGapMs + 'ms/char) is close to gap limit (' + cfg.scanner.maxKeystrokeGapMs + 'ms).'"></span>
                                        <button type="button" class="bee-dm-pill active" @click="autoCalibrateSpeed()">Auto-Calibrate</button>
                                    </div>
                                </template>
                            </div>
                        </template>

                        {{-- Recent Test Scans History --}}
                        <template x-if="scanHistory.length > 1">
                            <div style="margin-top: 0.65rem; display: flex; flex-wrap: wrap; align-items: center; gap: 0.35rem;">
                                <span style="font-size: 0.68rem; font-weight: 700; text-transform: uppercase; color: #64748b;">Recent:</span>
                                <template x-for="(item, idx) in scanHistory.slice(1)" :key="idx">
                                    <span
                                        style="background: #fff; border: 1px solid #dce5ea; border-radius: 0.4rem; padding: 0.15rem 0.45rem; font-family: monospace; font-size: 0.69rem; color: #334155;"
                                        x-text="item.cleaned + (item.at ? ' (' + item.at + ')' : '')"
                                    ></span>
                                </template>
                            </div>
                        </template>
                    </div>

                    {{-- Scanner Form Fields --}}
                    <div class="bee-dm-form-grid">
                        <div class="bee-dm-col-2">
                            <label class="bee-dm-label">Scanner Name / Model</label>
                            <input type="text" class="bee-dm-input" x-model="cfg.scanner.deviceName" placeholder="e.g. Honeywell 1900g / Symbol LS2208" />
                        </div>

                        <div>
                            <label class="bee-dm-label">Connection Mode</label>
                            <select class="bee-dm-select" x-model="cfg.scanner.connectionMode">
                                <option value="keyboard_wedge">USB / Bluetooth HID (Plug &amp; Play)</option>
                                <option value="web_serial">USB COM / Serial Port (Web Serial)</option>
                            </select>
                        </div>

                        <div>
                            <label class="bee-dm-label">Scanner Terminator / Suffix</label>
                            <select class="bee-dm-select" x-model="cfg.scanner.suffixMode">
                                <option value="auto">Auto-Detect (Enter, Tab, LF &amp; No-Enter)</option>
                                <option value="enter">Enter / Carriage Return Only</option>
                                <option value="tab">Tab Suffix Only</option>
                                <option value="none">No-Enter (Auto Pause)</option>
                            </select>
                        </div>

                        <template x-if="cfg.scanner.connectionMode === 'web_serial'">
                            <div class="bee-dm-col-2" style="background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 0.75rem; padding: 0.7rem 0.85rem; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem;">
                                <div style="font-size: 0.75rem; color: #0c4a6e;">
                                    <strong>Web Serial COM Port Scanner</strong>
                                    <div style="font-size: 0.7rem; opacity: 0.85;" x-text="serialScannerConnected ? ('Active: ' + serialScannerInfo) : (serialSupported ? 'Pair a COM/RS232/USB-Serial barcode scanner.' : 'Requires Chrome or Edge desktop.')"></div>
                                </div>
                                <div style="display: flex; align-items: center; gap: 0.45rem;">
                                    <select class="bee-dm-select" style="width: auto; padding: 0.35rem 0.55rem; font-size: 0.74rem;" x-model.number="cfg.scanner.baudRate">
                                        <option value="9600">9600 baud</option>
                                        <option value="19200">19200 baud</option>
                                        <option value="38400">38400 baud</option>
                                        <option value="57600">57600 baud</option>
                                        <option value="115200">115200 baud</option>
                                    </select>
                                    <button type="button" x-show="!serialScannerConnected" :disabled="!serialSupported" class="bee-dm-btn bee-dm-btn-navy" style="padding: 0.38rem 0.75rem;" @click="connectSerialScanner()">Connect Port</button>
                                    <button type="button" x-show="serialScannerConnected" class="bee-dm-btn" style="padding: 0.38rem 0.75rem; color: #be123c;" @click="disconnectSerialScanner()">Disconnect</button>
                                </div>
                            </div>
                        </template>

                        <div class="bee-dm-col-2">
                            <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 0.3rem;">
                                <label class="bee-dm-label" style="margin: 0;" x-text="'Max Character Gap Speed (' + cfg.scanner.maxKeystrokeGapMs + ' ms)'"></label>
                                <div style="display: flex; gap: 0.3rem;">
                                    <button type="button" class="bee-dm-pill" :class="cfg.scanner.maxKeystrokeGapMs == 90 ? 'active' : ''" @click="cfg.scanner.maxKeystrokeGapMs = 90">Fast USB</button>
                                    <button type="button" class="bee-dm-pill" :class="cfg.scanner.maxKeystrokeGapMs == 140 ? 'active' : ''" @click="cfg.scanner.maxKeystrokeGapMs = 140">Standard</button>
                                    <button type="button" class="bee-dm-pill" :class="cfg.scanner.maxKeystrokeGapMs == 220 ? 'active' : ''" @click="cfg.scanner.maxKeystrokeGapMs = 220">Bluetooth</button>
                                </div>
                            </div>
                            <input type="range" min="60" max="300" step="10" x-model.number="cfg.scanner.maxKeystrokeGapMs" style="width: 100%; accent-color: #142B3B;" />
                        </div>

                        <div>
                            <label class="bee-dm-label">Min Barcode Length (digits)</label>
                            <input type="number" min="4" max="14" class="bee-dm-input" style="font-weight: 700;" x-model.number="cfg.scanner.minBarcodeLength" />
                        </div>

                        <div>
                            <label class="bee-dm-label">Double-Scan Guard (ms)</label>
                            <input type="number" min="0" max="1000" step="20" class="bee-dm-input" style="font-weight: 700;" x-model.number="cfg.scanner.dedupeWindowMs" />
                        </div>

                        <div>
                            <label class="bee-dm-label">Strip Custom Prefix</label>
                            <input type="text" class="bee-dm-input" style="font-family: monospace;" x-model="cfg.scanner.stripPrefix" placeholder="Optional (e.g. *)" />
                        </div>

                        <div>
                            <label class="bee-dm-label">Strip Custom Suffix</label>
                            <input type="text" class="bee-dm-input" style="font-family: monospace;" x-model="cfg.scanner.stripSuffix" placeholder="Optional (e.g. *)" />
                        </div>
                    </div>

                    <div class="bee-dm-toggles">
                        <div style="display: flex; flex-wrap: wrap; gap: 1rem;">
                            <label style="display: inline-flex; align-items: center; gap: 0.4rem; cursor: pointer;">
                                <input type="checkbox" x-model="cfg.scanner.preventFormSubmitOnEnter" />
                                <span>Block Form Submit on Scan Enter</span>
                            </label>
                            <label style="display: inline-flex; align-items: center; gap: 0.4rem; cursor: pointer;">
                                <input type="checkbox" x-model="cfg.scanner.beepEnabled" />
                                <span>Scan Beep Sound</span>
                            </label>
                        </div>
                        <button type="button" class="bee-dm-btn" style="padding: 0.35rem 0.7rem; font-size: 0.74rem;" @click="playBeep(true)">
                            🔊 Test Beep
                        </button>
                    </div>
                </div>
            </div>

            {{-- PRINTER SETTINGS PANEL --}}
            <div class="bee-dm-panel">
                <div class="bee-dm-panel-head">
                    <div>
                        <h3 class="bee-dm-panel-title">Printer Settings &amp; Hardware Test</h3>
                        <div class="bee-dm-panel-sub">A4 Wholesale Invoice Printers, 80mm / 58mm Delivery Slip &amp; Thermal Printers</div>
                    </div>
                    <label style="display: inline-flex; align-items: center; gap: 0.4rem; font-size: 0.78rem; font-weight: 700; cursor: pointer;">
                        <input type="checkbox" x-model="cfg.printer.enabled" style="accent-color: #F5B942; width: 1rem; height: 1rem;" />
                        <span>Enabled</span>
                    </label>
                </div>

                <div class="bee-dm-panel-body">
                    {{-- Printer Test Box --}}
                    <div class="bee-dm-testbox">
                        <div style="display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.4rem; margin-bottom: 0.65rem;">
                            <span style="font-family: 'Saira', sans-serif; font-size: 0.76rem; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; color: #142B3B;">
                                🖨 Printer Connection &amp; Alignment Test
                            </span>
                            <span style="background: #e2e8f0; color: #142B3B; padding: 0.15rem 0.55rem; border-radius: 999px; font-size: 0.68rem; font-weight: 700;" x-text="'Format: ' + cfg.printer.paperFormat.toUpperCase()"></span>
                        </div>
                        <div style="display: flex; flex-wrap: wrap; gap: 0.5rem;">
                            <button type="button" class="bee-dm-btn bee-dm-btn-gold" @click="printTestPage()">
                                🖨 Print <span x-text="cfg.printer.paperFormat.toUpperCase()"></span> Test Page
                            </button>
                            <button type="button" class="bee-dm-btn" :disabled="!usbSupported" @click="detectUsbPrinter()">
                                🔌 Detect USB Printer
                            </button>
                        </div>
                        <template x-if="usbPrinterInfo">
                            <div style="margin-top: 0.65rem; background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; border-radius: 0.55rem; padding: 0.45rem 0.65rem; font-size: 0.74rem; font-weight: 600;">
                                ✓ USB Printer Detected: <span x-text="usbPrinterInfo"></span>
                            </div>
                        </template>
                        <div style="margin-top: 0.5rem; font-size: 0.72rem; color: #64748b;">
                            Prints a Bee2Bix calibration sheet with margin ruler, business header, and sample Code 128 barcode to verify your printer works cleanly.
                        </div>
                    </div>

                    {{-- Printer Config Form --}}
                    <div class="bee-dm-form-grid">
                        <div class="bee-dm-col-2">
                            <label class="bee-dm-label">Printer Name / Label</label>
                            <input type="text" class="bee-dm-input" x-model="cfg.printer.deviceName" placeholder="e.g. HP LaserJet Pro A4 / Epson TM-T82" />
                        </div>

                        <div>
                            <label class="bee-dm-label">Connection Mode</label>
                            <select class="bee-dm-select" x-model="cfg.printer.connectionMode">
                                <option value="browser_print">System Print Driver (USB / Wi-Fi / LAN)</option>
                                <option value="web_usb">USB Thermal Printer (WebUSB Probe)</option>
                                <option value="web_serial">Serial / COM Thermal (ESC/POS Direct)</option>
                            </select>
                        </div>

                        <div>
                            <label class="bee-dm-label">Default Paper Size</label>
                            <select class="bee-dm-select" x-model="cfg.printer.paperFormat">
                                <option value="a4">A4 Wholesale Invoice (Recommended)</option>
                                <option value="80mm">80mm Thermal Delivery Slip</option>
                                <option value="58mm">58mm Mini Thermal Slip</option>
                            </select>
                        </div>

                        <template x-if="cfg.printer.connectionMode === 'web_serial'">
                            <div class="bee-dm-col-2" style="background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 0.75rem; padding: 0.7rem 0.85rem; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.5rem;">
                                <div style="font-size: 0.75rem; color: #0c4a6e;">
                                    <strong>Direct ESC/POS Serial Printer</strong>
                                    <div style="font-size: 0.7rem; opacity: 0.85;" x-text="serialPrinterConnected ? ('Connected: ' + serialPrinterInfo) : 'Connect a COM port thermal printer to send direct ESC/POS test.'"></div>
                                </div>
                                <div style="display: flex; align-items: center; gap: 0.45rem;">
                                    <select class="bee-dm-select" style="width: auto; padding: 0.35rem 0.55rem; font-size: 0.74rem;" x-model.number="cfg.printer.baudRate">
                                        <option value="9600">9600 baud</option>
                                        <option value="19200">19200 baud</option>
                                        <option value="38400">38400 baud</option>
                                        <option value="115200">115200 baud</option>
                                    </select>
                                    <button type="button" :disabled="!serialSupported" class="bee-dm-btn bee-dm-btn-navy" style="padding: 0.38rem 0.75rem;" @click="connectSerialPrinter()" x-text="serialPrinterConnected ? 'Change Port' : 'Connect'"></button>
                                    <button type="button" x-show="serialPrinterConnected" class="bee-dm-btn" style="padding: 0.38rem 0.75rem; background: #059669; color: #fff; border-color: #059669;" @click="sendEscPosTest()">ESC/POS Test</button>
                                </div>
                            </div>
                        </template>

                        <div class="bee-dm-col-2">
                            <label class="bee-dm-label">Invoice / Slip Footer Note</label>
                            <input type="text" class="bee-dm-input" x-model="cfg.printer.footerMessage" placeholder="Thank you for partnering with us!" />
                        </div>
                    </div>

                    <div class="bee-dm-toggles">
                        <label style="display: inline-flex; align-items: center; gap: 0.4rem; cursor: pointer;">
                            <input type="checkbox" x-model="cfg.printer.autoPrintInvoice" />
                            <span>Auto-Print on Invoice Open</span>
                        </label>
                        <label style="display: inline-flex; align-items: center; gap: 0.4rem; cursor: pointer;">
                            <input type="checkbox" x-model="cfg.printer.showLogo" />
                            <span>Print Distributor Logo</span>
                        </label>
                        <label style="display: inline-flex; align-items: center; gap: 0.4rem; cursor: pointer;">
                            <input type="checkbox" x-model="cfg.printer.showBarcode" />
                            <span>Print Invoice Barcode</span>
                        </label>
                    </div>
                </div>
            </div>
        </div>
    </div>

    <script>
        window.beeDistributorDeviceManager = function beeDistributorDeviceManager(distributorName, catalogProducts) {
            const STORAGE_KEY = 'bee2bix_distributor_device_settings_v1';
            const DEFAULTS = {
                scanner: {
                    enabled: true,
                    connectionMode: 'keyboard_wedge',
                    deviceName: 'USB / Bluetooth HID Warehouse Scanner',
                    suffixMode: 'auto',
                    maxKeystrokeGapMs: 140,
                    minBarcodeLength: 4,
                    dedupeWindowMs: 220,
                    stripPrefix: '',
                    stripSuffix: '',
                    preventFormSubmitOnEnter: true,
                    beepEnabled: true,
                    beepVolume: 0.08,
                    baudRate: 9600,
                    lastVerifiedAt: null,
                    lastVerifiedBarcode: null,
                    lastDetectedSpeedMs: null,
                    lastDetectedTerminator: null,
                },
                printer: {
                    enabled: true,
                    connectionMode: 'browser_print',
                    deviceName: 'Default Office / Warehouse Printer',
                    paperFormat: 'a4',
                    autoPrintInvoice: false,
                    showLogo: true,
                    showBarcode: true,
                    footerMessage: 'Thank you for your wholesale business!',
                    baudRate: 9600,
                    lastVerifiedAt: null,
                },
            };

            return {
                distributorName,
                products: catalogProducts || [],
                cfg: JSON.parse(JSON.stringify(DEFAULTS)),
                toast: { type: 'success', text: '' },
                toastTimer: null,
                testInput: '',
                testFocused: false,
                testKeyTimes: [],
                testNoEnterTimer: null,
                scanHistory: [],
                serialSupported: typeof navigator !== 'undefined' && 'serial' in navigator,
                usbSupported: typeof navigator !== 'undefined' && 'usb' in navigator,
                serialScannerConnected: false,
                serialScannerInfo: '',
                serialScannerPort: null,
                serialReader: null,
                usbPrinterInfo: '',
                serialPrinterConnected: false,
                serialPrinterInfo: '',
                serialPrinterPort: null,

                init() {
                    try {
                        const raw = localStorage.getItem(STORAGE_KEY);
                        if (raw) {
                            const parsed = JSON.parse(raw);
                            this.cfg = {
                                scanner: { ...DEFAULTS.scanner, ...(parsed.scanner || {}) },
                                printer: { ...DEFAULTS.printer, ...(parsed.printer || {}) },
                            };
                        }
                    } catch {}
                },

                notify(type, text) {
                    this.toast = { type, text };
                    clearTimeout(this.toastTimer);
                    this.toastTimer = setTimeout(() => { this.toast.text = ''; }, 4200);
                },

                persist() {
                    try {
                        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.cfg));
                    } catch {}
                },

                saveSettings() {
                    this.persist();
                    this.notify('success', 'Distributor device settings saved!');
                },

                resetDefaults() {
                    this.cfg = JSON.parse(JSON.stringify(DEFAULTS));
                    this.persist();
                    this.notify('success', 'Restored recommended default hardware settings.');
                },

                formatIso(iso) {
                    if (!iso) return '';
                    try { return new Date(iso).toLocaleString(); } catch { return iso; }
                },

                playBeep(success = true) {
                    try {
                        const Ctx = window.AudioContext || window.webkitAudioContext;
                        if (!Ctx) return;
                        const ctx = new Ctx();
                        const osc = ctx.createOscillator();
                        const gain = ctx.createGain();
                        osc.type = 'sine';
                        osc.frequency.value = success ? 1480 : 340;
                        gain.gain.setValueAtTime(0.08, ctx.currentTime);
                        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (success ? 0.09 : 0.18));
                        osc.connect(gain);
                        gain.connect(ctx.destination);
                        osc.start();
                        osc.stop(ctx.currentTime + (success ? 0.095 : 0.19));
                        osc.onended = () => ctx.close().catch(() => {});
                    } catch {}
                },

                cleanCode(raw) {
                    if (!raw) return '';
                    let v = String(raw).replace(/[\x00-\x1F\x7F\uFEFF\u200B-\u200D]+/g, '').trim();
                    const pre = (this.cfg.scanner.stripPrefix || '').trim();
                    const suf = (this.cfg.scanner.stripSuffix || '').trim();
                    if (pre && v.startsWith(pre)) v = v.slice(pre.length);
                    if (suf && v.endsWith(suf)) v = v.slice(0, v.length - suf.length);
                    if (/^\][A-Za-z][0-9A-Za-z]/.test(v)) v = v.slice(3);
                    v = v.replace(/\s+/g, '');
                    const g1 = v.match(/^\(01\)(\d{14})/);
                    if (g1) return g1[1].startsWith('0') ? g1[1].slice(1) : g1[1];
                    return v;
                },

                barcodeCandidates(raw) {
                    const c = this.cleanCode(raw);
                    if (!c) return [];
                    const s = new Set([c, c.toLowerCase()]);
                    if (/^\d{8,14}$/.test(c)) {
                        if (c.length === 12) { s.add('0' + c); s.add('00' + c); }
                        else if (c.length === 13) { s.add('0' + c); if (c.startsWith('0')) s.add(c.slice(1)); }
                        else if (c.length === 14 && c.startsWith('0')) {
                            const e = c.slice(1); s.add(e); if (e.startsWith('0')) s.add(e.slice(1));
                        }
                    }
                    return Array.from(s);
                },

                verifyGtin(digits) {
                    const nums = digits.split('').map(Number);
                    const check = nums[nums.length - 1];
                    let sum = 0;
                    const body = nums.length - 1;
                    for (let i = 0; i < body; i++) {
                        sum += nums[i] * ((body - 1 - i) % 2 === 0 ? 3 : 1);
                    }
                    return ((10 - (sum % 10)) % 10) === check;
                },

                analyze(code) {
                    if (/^\d{13}$/.test(code)) {
                        const hint = code.startsWith('479') ? 'Sri Lanka (GS1 479)' : (code.startsWith('890') ? 'India (GS1 890)' : null);
                        return { symbology: 'EAN-13', checkDigitValid: this.verifyGtin(code), countryHint: hint };
                    }
                    if (/^\d{12}$/.test(code)) return { symbology: 'UPC-A', checkDigitValid: this.verifyGtin(code), countryHint: null };
                    if (/^\d{8}$/.test(code)) return { symbology: 'EAN-8', checkDigitValid: this.verifyGtin(code), countryHint: null };
                    if (/^\d{14}$/.test(code)) return { symbology: 'ITF-14', checkDigitValid: this.verifyGtin(code), countryHint: null };
                    if (/^\d{4,11}$/.test(code)) return { symbology: 'Numeric SKU', checkDigitValid: null, countryHint: null };
                    return { symbology: 'Code 128 / Alphanumeric', checkDigitValid: null, countryHint: null };
                },

                recordScan(raw, terminator, explicitGap = null) {
                    const cleaned = this.cleanCode(raw);
                    if (!cleaned) return;

                    let avgGapMs = explicitGap;
                    if (avgGapMs === null && this.testKeyTimes.length >= 2) {
                        const gaps = [];
                        for (let i = 1; i < this.testKeyTimes.length; i++) {
                            const g = this.testKeyTimes[i] - this.testKeyTimes[i - 1];
                            if (g >= 0 && g < 1500) gaps.push(g);
                        }
                        if (gaps.length) avgGapMs = Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length);
                    }
                    this.testKeyTimes = [];

                    const candSet = new Set(this.barcodeCandidates(cleaned));
                    const qLower = cleaned.toLowerCase();
                    const matchedProduct = this.products.find((p) => {
                        if (p.product_code && String(p.product_code).trim().toLowerCase() === qLower) return true;
                        if (!p.barcode) return false;
                        return this.barcodeCandidates(p.barcode).some((c) => candSet.has(c));
                    }) || null;

                    const info = this.analyze(cleaned);
                    this.scanHistory.unshift({
                        at: new Date().toLocaleTimeString(),
                        raw,
                        cleaned,
                        terminator,
                        avgGapMs,
                        symbology: info.symbology,
                        checkDigitValid: info.checkDigitValid,
                        countryHint: info.countryHint,
                        matchedProduct,
                    });
                    if (this.scanHistory.length > 6) this.scanHistory.pop();

                    this.testInput = '';
                    if (this.cfg.scanner.beepEnabled) this.playBeep(true);

                    this.cfg.scanner.lastVerifiedAt = new Date().toISOString();
                    this.cfg.scanner.lastVerifiedBarcode = cleaned;
                    this.cfg.scanner.lastDetectedSpeedMs = avgGapMs;
                    this.cfg.scanner.lastDetectedTerminator = terminator;
                    this.persist();

                    this.notify(
                        'success',
                        matchedProduct
                            ? 'Scanner OK! Matched "' + matchedProduct.name + '" (' + cleaned + ').'
                            : 'Scanner OK! Read barcode "' + cleaned + '" (' + info.symbology + ').'
                    );
                },

                onTestKeyDown(e) {
                    const isCtrlJ = e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'j';
                    const isEnter = e.key === 'Enter' || e.code === 'NumpadEnter' || isCtrlJ;
                    const isTab = e.key === 'Tab';

                    if (isEnter || isTab) {
                        const liveVal = e.currentTarget.value;
                        if (!liveVal.trim()) return;
                        e.preventDefault();
                        clearTimeout(this.testNoEnterTimer);
                        this.recordScan(liveVal, isCtrlJ ? 'Ctrl+J (LF)' : (isTab ? 'Tab' : 'Enter'));
                        return;
                    }

                    if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
                        const now = Date.now();
                        const prev = this.testKeyTimes.length ? this.testKeyTimes[this.testKeyTimes.length - 1] : 0;
                        if (prev > 0 && (now - prev) > Math.max(300, this.cfg.scanner.maxKeystrokeGapMs * 2)) {
                            this.testKeyTimes = [];
                        }
                        this.testKeyTimes.push(now);
                        clearTimeout(this.testNoEnterTimer);
                        const inputEl = e.currentTarget;
                        this.testNoEnterTimer = setTimeout(() => {
                            const minLen = Math.max(4, Number(this.cfg.scanner.minBarcodeLength || 4));
                            if (this.testKeyTimes.length >= minLen) {
                                const avg = (this.testKeyTimes[this.testKeyTimes.length - 1] - this.testKeyTimes[0]) / Math.max(1, this.testKeyTimes.length - 1);
                                if (avg <= Math.max(120, this.cfg.scanner.maxKeystrokeGapMs) && inputEl.value.trim().length >= minLen) {
                                    this.recordScan(inputEl.value, 'No-Enter (Auto Pause)');
                                }
                            }
                        }, Math.max(180, this.cfg.scanner.maxKeystrokeGapMs + 50));
                    }
                },

                manualCheckTest() {
                    if (this.testInput.trim()) {
                        this.recordScan(this.testInput, 'Manual Check');
                    } else {
                        this.$refs.scanTestInput.focus();
                    }
                },

                autoCalibrateSpeed() {
                    const latest = this.scanHistory[0];
                    if (!latest || latest.avgGapMs === null) return;
                    this.cfg.scanner.maxKeystrokeGapMs = Math.min(300, Math.max(180, latest.avgGapMs + 70));
                    this.persist();
                    this.notify('success', 'Calibrated scanner gap speed to ' + this.cfg.scanner.maxKeystrokeGapMs + 'ms.');
                },

                async connectSerialScanner() {
                    if (!this.serialSupported) return;
                    try {
                        const port = await navigator.serial.requestPort();
                        await port.open({ baudRate: Number(this.cfg.scanner.baudRate || 9600) });
                        this.serialScannerPort = port;
                        const info = port.getInfo ? port.getInfo() : {};
                        this.serialScannerInfo = info.usbVendorId
                            ? 'COM Port (VID 0x' + info.usbVendorId.toString(16).toUpperCase() + ')'
                            : 'Connected Serial COM Port';
                        this.serialScannerConnected = true;
                        this.notify('success', 'Serial barcode scanner connected.');

                        if (port.readable) {
                            const reader = port.readable.getReader();
                            this.serialReader = reader;
                            const decoder = new TextDecoder();
                            let buf = '';
                            (async () => {
                                try {
                                    while (true) {
                                        const { value, done } = await reader.read();
                                        if (done) break;
                                        buf += decoder.decode(value, { stream: true });
                                        const lines = buf.split(/[\r\n]+/);
                                        buf = lines.pop() || '';
                                        for (const line of lines) {
                                            if (line.trim().length >= 4) {
                                                window.dispatchEvent(new CustomEvent('bee2bix:dist-serial-barcode-scan', { detail: { code: line.trim() } }));
                                                this.recordScan(line.trim(), 'Web Serial COM', 0);
                                            }
                                        }
                                    }
                                } catch {}
                            })();
                        }
                    } catch (err) {
                        if (err && err.name !== 'NotFoundError') {
                            this.notify('error', 'Serial scanner error: ' + err.message);
                        }
                    }
                },

                async disconnectSerialScanner() {
                    try {
                        if (this.serialReader) { await this.serialReader.cancel(); this.serialReader.releaseLock(); this.serialReader = null; }
                        if (this.serialScannerPort) { await this.serialScannerPort.close(); this.serialScannerPort = null; }
                    } catch {}
                    this.serialScannerConnected = false;
                    this.serialScannerInfo = '';
                    this.notify('success', 'Serial barcode scanner disconnected.');
                },

                async detectUsbPrinter() {
                    if (!this.usbSupported) {
                        this.notify('error', 'WebUSB requires Chrome or Edge over HTTPS/localhost.');
                        return;
                    }
                    try {
                        const device = await navigator.usb.requestDevice({ filters: [{ classCode: 7 }] });
                        const label = [device.manufacturerName, device.productName].filter(Boolean).join(' ')
                            || ('USB Printer (VID 0x' + device.vendorId.toString(16).toUpperCase() + ')');
                        this.usbPrinterInfo = label;
                        this.cfg.printer.deviceName = label;
                        this.cfg.printer.connectionMode = 'web_usb';
                        this.cfg.printer.lastVerifiedAt = new Date().toISOString();
                        this.persist();
                        this.notify('success', 'Detected USB Printer: ' + label);
                    } catch (err) {
                        if (err && err.name !== 'NotFoundError') {
                            this.notify('error', 'USB printer detection failed: ' + err.message);
                        }
                    }
                },

                async connectSerialPrinter() {
                    if (!this.serialSupported) return;
                    try {
                        const port = await navigator.serial.requestPort();
                        await port.open({ baudRate: Number(this.cfg.printer.baudRate || 9600) });
                        this.serialPrinterPort = port;
                        const info = port.getInfo ? port.getInfo() : {};
                        this.serialPrinterInfo = info.usbVendorId
                            ? 'Serial Printer (VID 0x' + info.usbVendorId.toString(16).toUpperCase() + ')'
                            : 'Serial Thermal Printer';
                        this.serialPrinterConnected = true;
                        this.notify('success', 'Serial thermal printer connected.');
                    } catch (err) {
                        if (err && err.name !== 'NotFoundError') {
                            this.notify('error', 'Serial printer error: ' + err.message);
                        }
                    }
                },

                async sendEscPosTest() {
                    if (!this.serialPrinterPort || !this.serialPrinterPort.writable) {
                        this.notify('error', 'Connect a Serial thermal printer first.');
                        return;
                    }
                    try {
                        const writer = this.serialPrinterPort.writable.getWriter();
                        const enc = new TextEncoder();
                        await writer.write(new Uint8Array([0x1b, 0x40, 0x1b, 0x61, 0x01, 0x1b, 0x45, 0x01]));
                        await writer.write(enc.encode((this.distributorName || 'BEE2BIX DISTRIBUTOR') + '\n'));
                        await writer.write(new Uint8Array([0x1b, 0x45, 0x00]));
                        await writer.write(enc.encode('BEE2BIX PRINTER TEST\n--------------------------------\n'));
                        await writer.write(new Uint8Array([0x1b, 0x61, 0x00]));
                        await writer.write(enc.encode('Printer: ' + this.cfg.printer.deviceName + '\n'));
                        await writer.write(enc.encode('Format : ' + this.cfg.printer.paperFormat.toUpperCase() + '\n'));
                        await writer.write(enc.encode('Date   : ' + new Date().toLocaleString() + '\n'));
                        await writer.write(enc.encode('Status : CONNECTED & READY\n--------------------------------\n\n\n\n'));
                        await writer.write(new Uint8Array([0x1d, 0x56, 0x42, 0x00]));
                        writer.releaseLock();

                        this.cfg.printer.lastVerifiedAt = new Date().toISOString();
                        this.persist();
                        this.notify('success', 'ESC/POS test print sent directly to printer!');
                    } catch (err) {
                        this.notify('error', 'ESC/POS print failed: ' + err.message);
                    }
                },

                printTestPage() {
                    this.persist();
                    const p = this.cfg.printer;
                    const win = window.open('', '_blank', 'width=860,height=720');
                    if (!win) {
                        this.notify('error', 'Browser blocked the print popup. Please allow popups for this site.');
                        return;
                    }
                    const isA4 = p.paperFormat === 'a4';
                    const is58 = p.paperFormat === '58mm';
                    const wCss = isA4 ? '760px' : (is58 ? '220px' : '310px');
                    const pgW = isA4 ? '210mm' : (is58 ? '58mm' : '80mm');
                    const esc = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                    const bars = [2,1,2,3,1,1,2,2,1,3,1,2,2,1,1,3,2,1,2,2,1,1,3,2,1,2,1,2,3,1,2];
                    let x = 8;
                    const rects = bars.map((w, i) => {
                        const rw = w * 2;
                        const out = i % 2 === 0 ? `<rect x="${x}" y="0" width="${rw}" height="42" fill="#142B3B" />` : '';
                        x += rw;
                        return out;
                    }).join('');

                    win.document.open();
                    win.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8" /><title>Bee2Bix Printer Test</title>
<style>
*{box-sizing:border-box}body{margin:0;padding:20px 12px;background:#EAF0F3;font-family:'Segoe UI',system-ui,sans-serif;color:#0D1E2A;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.bar{max-width:${wCss};margin:0 auto 12px;display:flex;justify-content:space-between}.btn{padding:7px 14px;border-radius:8px;border:1px solid #cbd5e1;background:#fff;font-weight:700;font-size:12px;cursor:pointer}.btn-g{background:#F5B942;border-color:#D99C24}
.sheet{max-width:${wCss};margin:0 auto;background:#fff;border:1px dashed #94a3b8;border-radius:10px;padding:${is58 ? '10px 8px' : (isA4 ? '28px 32px' : '14px 12px')}}
.head{text-align:center;border-bottom:1.5px dashed #cbd5e1;padding-bottom:8px;margin-bottom:10px}.title{font-size:${is58 ? '14px' : (isA4 ? '22px' : '17px')};font-weight:800;color:#142B3B;margin:0}
.badge{display:inline-block;margin-top:6px;padding:3px 9px;border-radius:99px;background:#142B3B;color:#F5B942;font-size:10px;font-weight:800}
.row{display:flex;justify-content:space-between;font-size:${is58 ? '10px' : '12px'};padding:3px 0;border-bottom:1px dotted #e2e8f0}
.ruler{margin:12px 0;border:1px solid #142B3B;padding:4px;text-align:center;font-size:10px;font-weight:700;background:#F8FAFC}
.bc{text-align:center;margin:10px 0;padding:8px;border:1px solid #e2e8f0;border-radius:8px}
.foot{text-align:center;font-size:${is58 ? '9.5px' : '11px'};color:#475569;margin-top:10px;padding-top:8px;border-top:1.5px dashed #cbd5e1}
@media print{body{background:#fff;padding:0}.bar{display:none!important}.sheet{border:none;border-radius:0;max-width:${pgW};width:100%}@page{margin:${isA4 ? '10mm' : '2mm'}}}
</style></head><body>
<div class="bar"><button class="btn btn-g" onclick="window.print()">Print Now</button><button class="btn" onclick="window.close()">Close</button></div>
<div class="sheet">
<div class="head"><h1 class="title">${esc(this.distributorName)}</h1><div style="font-size:11px;color:#475569;margin-top:3px">Distributor Portal • Hardware Print Test</div><div class="badge">PRINTER CONNECTED • ${esc(p.paperFormat.toUpperCase())}</div></div>
<div class="row"><span>Printer Label</span><strong>${esc(p.deviceName)}</strong></div>
<div class="row"><span>Connection</span><strong>${esc(p.connectionMode.replace('_', ' ').toUpperCase())}</strong></div>
<div class="row"><span>Paper Format</span><strong>${esc(p.paperFormat.toUpperCase())}</strong></div>
<div class="row"><span>Test Time</span><strong>${esc(new Date().toLocaleString())}</strong></div>
<div class="ruler">◄─── ${esc(p.paperFormat.toUpperCase())} MARGIN &amp; ALIGNMENT CHECK ───►</div>
${p.showBarcode ? `<div class="bc"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x + 8} 42" style="width:100%;max-width:210px;height:40px;">${rects}</svg><div style="font-family:monospace;font-size:11px;font-weight:700;letter-spacing:0.12em;margin-top:4px;">BEE2BIX-DIST-OK</div></div>` : ''}
<div class="foot"><strong>${esc(p.footerMessage)}</strong><br/>Printer test page generated by Bee2Bix.</div>
</div></body></html>`);
                    win.document.close();
                    win.focus();
                    setTimeout(() => {
                        try { win.print(); } catch {}
                    }, 300);

                    this.cfg.printer.lastVerifiedAt = new Date().toISOString();
                    this.persist();
                    this.notify('success', 'Opened ' + p.paperFormat.toUpperCase() + ' printer test page.');
                },
            };
        };
    </script>
</x-filament-panels::page>
