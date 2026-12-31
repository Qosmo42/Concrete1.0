import { useEffect, useRef, useState } from 'react';
import { cleanBarcode } from './barcodeUtils';

export type ScannerConnectionMode = 'keyboard_wedge' | 'web_serial';
export type ScannerSuffixMode = 'auto' | 'enter' | 'tab' | 'none';
export type PrinterConnectionMode = 'browser_print' | 'web_usb' | 'web_serial';
export type PrinterPaperFormat = '80mm' | '58mm' | 'a4';

export interface ShopDeviceSettings {
    scanner: {
        enabled: boolean;
        connectionMode: ScannerConnectionMode;
        deviceName: string;
        suffixMode: ScannerSuffixMode;
        maxKeystrokeGapMs: number;
        minBarcodeLength: number;
        dedupeWindowMs: number;
        stripPrefix: string;
        stripSuffix: string;
        autoFocusPosInput: boolean;
        beepEnabled: boolean;
        beepVolume: number;
        baudRate: number;
        lastVerifiedAt: string | null;
        lastVerifiedBarcode: string | null;
        lastDetectedSpeedMs: number | null;
        lastDetectedTerminator: string | null;
    };
    printer: {
        enabled: boolean;
        connectionMode: PrinterConnectionMode;
        deviceName: string;
        paperFormat: PrinterPaperFormat;
        autoPrintAfterSale: boolean;
        copies: number;
        showLogo: boolean;
        showBarcode: boolean;
        footerMessage: string;
        baudRate: number;
        lastVerifiedAt: string | null;
    };
}

export const SHOP_DEVICE_SETTINGS_KEY = 'bee2bix_shop_device_settings_v1';
export const DEVICE_SETTINGS_EVENT = 'bee2bix:shop-device-settings-changed';
export const SERIAL_BARCODE_EVENT = 'bee2bix:serial-barcode-scan';

export const DEFAULT_SHOP_DEVICE_SETTINGS: ShopDeviceSettings = {
    scanner: {
        enabled: true,
        connectionMode: 'keyboard_wedge',
        deviceName: 'USB / Bluetooth HID Barcode Scanner',
        suffixMode: 'auto',
        maxKeystrokeGapMs: 140,
        minBarcodeLength: 4,
        dedupeWindowMs: 220,
        stripPrefix: '',
        stripSuffix: '',
        autoFocusPosInput: true,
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
        deviceName: 'Default System Receipt / Invoice Printer',
        paperFormat: '80mm',
        autoPrintAfterSale: false,
        copies: 1,
        showLogo: true,
        showBarcode: true,
        footerMessage: 'Thank you for shopping with us!',
        baudRate: 9600,
        lastVerifiedAt: null,
    },
};

export function loadDeviceSettings(): ShopDeviceSettings {
    try {
        const raw = localStorage.getItem(SHOP_DEVICE_SETTINGS_KEY);
        if (!raw) return structuredCloneSafe(DEFAULT_SHOP_DEVICE_SETTINGS);
        const parsed = JSON.parse(raw) as Partial<ShopDeviceSettings>;
        return {
            scanner: {
                ...DEFAULT_SHOP_DEVICE_SETTINGS.scanner,
                ...(parsed.scanner || {}),
            },
            printer: {
                ...DEFAULT_SHOP_DEVICE_SETTINGS.printer,
                ...(parsed.printer || {}),
            },
        };
    } catch {
        return structuredCloneSafe(DEFAULT_SHOP_DEVICE_SETTINGS);
    }
}

export function saveDeviceSettings(next: ShopDeviceSettings): ShopDeviceSettings {
    try {
        localStorage.setItem(SHOP_DEVICE_SETTINGS_KEY, JSON.stringify(next));
        window.dispatchEvent(new CustomEvent(DEVICE_SETTINGS_EVENT, { detail: next }));
    } catch {
        // Ignore storage quota errors
    }
    return next;
}

export function resetDeviceSettings(): ShopDeviceSettings {
    const fresh = structuredCloneSafe(DEFAULT_SHOP_DEVICE_SETTINGS);
    return saveDeviceSettings(fresh);
}

function structuredCloneSafe<T>(obj: T): T {
    return JSON.parse(JSON.stringify(obj)) as T;
}

export function useDeviceSettings(): [
    ShopDeviceSettings,
    (updater: ShopDeviceSettings | ((prev: ShopDeviceSettings) => ShopDeviceSettings)) => void,
] {
    const [settings, setSettings] = useState<ShopDeviceSettings>(() => loadDeviceSettings());

    useEffect(() => {
        const onCustom = (e: Event) => {
            const detail = (e as CustomEvent<ShopDeviceSettings>).detail;
            if (detail) {
                setSettings(detail);
            } else {
                setSettings(loadDeviceSettings());
            }
        };
        const onStorage = (e: StorageEvent) => {
            if (e.key === SHOP_DEVICE_SETTINGS_KEY) {
                setSettings(loadDeviceSettings());
            }
        };
        window.addEventListener(DEVICE_SETTINGS_EVENT, onCustom);
        window.addEventListener('storage', onStorage);
        return () => {
            window.removeEventListener(DEVICE_SETTINGS_EVENT, onCustom);
            window.removeEventListener('storage', onStorage);
        };
    }, []);

    const update = (
        updater: ShopDeviceSettings | ((prev: ShopDeviceSettings) => ShopDeviceSettings)
    ) => {
        setSettings((prev) => {
            const next = typeof updater === 'function' ? updater(prev) : updater;
            saveDeviceSettings(next);
            return next;
        });
    };

    return [settings, update];
}

/**
 * Cleans raw barcode string using both universal normalizer and any user-configured
 * scanner prefix / suffix strippers from Device Management.
 */
export function cleanBarcodeWithSettings(
    raw: string | null | undefined,
    settings?: ShopDeviceSettings
): string {
    if (!raw) return '';
    let working = raw;
    const prefix = settings?.scanner.stripPrefix?.trim();
    const suffix = settings?.scanner.stripSuffix?.trim();

    if (prefix && working.startsWith(prefix)) {
        working = working.slice(prefix.length);
    }
    if (suffix && working.endsWith(suffix)) {
        working = working.slice(0, working.length - suffix.length);
    }

    return cleanBarcode(working);
}

export interface BarcodeAnalysis {
    symbology: string;
    checkDigitValid: boolean | null;
    countryHint: string | null;
}

export function analyzeBarcode(cleaned: string): BarcodeAnalysis {
    if (!cleaned) {
        return { symbology: 'Empty', checkDigitValid: null, countryHint: null };
    }
    if (/^SHP-\d+$/i.test(cleaned)) {
        return { symbology: 'Bee2Bix Shop Code', checkDigitValid: null, countryHint: null };
    }
    if (/^POS-\d+/i.test(cleaned) || /^INV-/i.test(cleaned) || /^ORD-/i.test(cleaned)) {
        return { symbology: 'Bee2Bix Code 128 Document', checkDigitValid: null, countryHint: null };
    }
    if (/^\d{13}$/.test(cleaned)) {
        const valid = verifyGtinCheckDigit(cleaned);
        const countryHint = cleaned.startsWith('479')
            ? 'Sri Lanka (GS1 479)'
            : cleaned.startsWith('890')
              ? 'India (GS1 890)'
              : cleaned.startsWith('69')
                ? 'China (GS1 69x)'
                : null;
        return { symbology: 'EAN-13', checkDigitValid: valid, countryHint };
    }
    if (/^\d{12}$/.test(cleaned)) {
        return { symbology: 'UPC-A', checkDigitValid: verifyGtinCheckDigit(cleaned), countryHint: null };
    }
    if (/^\d{8}$/.test(cleaned)) {
        return { symbology: 'EAN-8', checkDigitValid: verifyGtinCheckDigit(cleaned), countryHint: null };
    }
    if (/^\d{14}$/.test(cleaned)) {
        return { symbology: 'ITF-14 / GTIN-14', checkDigitValid: verifyGtinCheckDigit(cleaned), countryHint: null };
    }
    if (/^\d{4,11}$/.test(cleaned)) {
        return { symbology: 'Numeric / Internal SKU', checkDigitValid: null, countryHint: null };
    }
    return { symbology: 'Code 128 / Alphanumeric', checkDigitValid: null, countryHint: null };
}

function verifyGtinCheckDigit(digits: string): boolean {
    const nums = digits.split('').map(Number);
    const check = nums[nums.length - 1];
    let sum = 0;
    const bodyLen = nums.length - 1;
    for (let i = 0; i < bodyLen; i++) {
        const fromRight = bodyLen - 1 - i;
        sum += nums[i] * (fromRight % 2 === 0 ? 3 : 1);
    }
    const expected = (10 - (sum % 10)) % 10;
    return expected === check;
}

export function buildReceiptPrintUrl(
    receiptUrl: string,
    settings: ShopDeviceSettings,
    overrideFormat?: PrinterPaperFormat,
    autoPrint = true
): string {
    const format = overrideFormat || settings.printer.paperFormat || '80mm';
    const layoutParam =
        format === 'a4' ? 'a4' : format === '58mm' ? 'thermal58' : 'thermal';
    const params = new URLSearchParams();
    params.set('layout', layoutParam);
    if (autoPrint) params.set('print', '1');
    if (!settings.printer.showLogo) params.set('logo', '0');
    if (!settings.printer.showBarcode) params.set('barcode', '0');
    if (settings.printer.footerMessage.trim()) {
        params.set('footer', settings.printer.footerMessage.trim());
    }
    const separator = receiptUrl.includes('?') ? '&' : '?';
    return `${receiptUrl}${separator}${params.toString()}`;
}

export interface HardwareScannerOptions {
    enabled: boolean;
    settings: ShopDeviceSettings;
    onScan: (rawCode: string, meta: { terminator: string; avgGapMs: number | null }) => void;
}

/**
 * Bulletproof Capture-Phase Hardware Barcode Scanner Listener.
 * - Uses refs so React state updates (e.g. adding items to POS bill) NEVER wipe an in-progress scan buffer.
 * - Runs in capture phase so focused buttons (+, Cash, Clear Bill, Complete Sale) cannot hijack scanner Enter keys.
 * - Supports Enter, NumpadEnter, Tab, Ctrl+J (LF), No-Enter pause, and Web Serial broadcast events.
 */
export function useHardwareBarcodeScanner({
    enabled,
    settings,
    onScan,
}: HardwareScannerOptions): void {
    const enabledRef = useRef(enabled);
    const settingsRef = useRef(settings);
    const onScanRef = useRef(onScan);

    enabledRef.current = enabled;
    settingsRef.current = settings;
    onScanRef.current = onScan;

    const bufferRef = useRef('');
    const lastKeyTimeRef = useRef(0);
    const keyGapsRef = useRef<number[]>([]);
    const flushTimerRef = useRef<number | null>(null);

    useEffect(() => {
        const clearFlushTimer = () => {
            if (flushTimerRef.current !== null) {
                window.clearTimeout(flushTimerRef.current);
                flushTimerRef.current = null;
            }
        };

        const flushBuffer = (terminator: string) => {
            clearFlushTimer();
            const raw = bufferRef.current;
            const gaps = keyGapsRef.current;
            bufferRef.current = '';
            keyGapsRef.current = [];
            lastKeyTimeRef.current = 0;

            const cfg = settingsRef.current;
            const cleaned = cleanBarcodeWithSettings(raw, cfg);
            const minLen = Math.max(4, cfg.scanner.minBarcodeLength || 4);

            if (cleaned.length >= minLen) {
                const avgGapMs =
                    gaps.length > 0
                        ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length)
                        : null;
                onScanRef.current(raw, { terminator, avgGapMs });
            }
        };

        const onWindowKeyDown = (e: KeyboardEvent) => {
            const cfg = settingsRef.current;
            if (!enabledRef.current || !cfg.scanner.enabled) return;

            const target = e.target as HTMLElement | null;
            const tag = target?.tagName?.toLowerCase();

            // Do not hijack typing inside editable form fields (they have their own handlers)
            if (
                tag === 'input' ||
                tag === 'textarea' ||
                tag === 'select' ||
                target?.isContentEditable
            ) {
                return;
            }

            const now = Date.now();
            const maxGap = Math.max(50, Math.min(350, cfg.scanner.maxKeystrokeGapMs || 140));
            const minLen = Math.max(4, cfg.scanner.minBarcodeLength || 4);
            const suffixMode = cfg.scanner.suffixMode || 'auto';

            // Handle Ctrl+J (ASCII LF 0x0A) emitted by some USB/RS232 barcode scanners
            const isCtrlJ = e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'j';
            const isEnter = e.key === 'Enter' || e.code === 'NumpadEnter' || isCtrlJ;
            const isTab = e.key === 'Tab';

            if (isEnter || isTab) {
                const acceptThisTerminator =
                    suffixMode === 'auto' ||
                    (suffixMode === 'enter' && isEnter) ||
                    (suffixMode === 'tab' && isTab);

                if (acceptThisTerminator && bufferRef.current.length >= minLen) {
                    // Prevent focused buttons (Cash, +, Clear Bill, Complete Sale) from firing!
                    e.preventDefault();
                    e.stopPropagation();
                    flushBuffer(isCtrlJ ? 'Ctrl+J (LF)' : isTab ? 'Tab' : 'Enter');
                } else {
                    clearFlushTimer();
                    bufferRef.current = '';
                    keyGapsRef.current = [];
                }
                return;
            }

            if (e.ctrlKey || e.altKey || e.metaKey) return;

            // Ignore pure modifier keys (Shift, CapsLock, etc.) without resetting the buffer!
            if (
                e.key === 'Shift' ||
                e.key === 'CapsLock' ||
                e.key === 'Alt' ||
                e.key === 'Control' ||
                e.key === 'Meta'
            ) {
                return;
            }

            if (e.key.length === 1) {
                const gap = lastKeyTimeRef.current > 0 ? now - lastKeyTimeRef.current : 0;
                if (lastKeyTimeRef.current > 0 && gap > maxGap) {
                    bufferRef.current = '';
                    keyGapsRef.current = [];
                } else if (lastKeyTimeRef.current > 0) {
                    keyGapsRef.current.push(gap);
                }

                // If a button is focused and a fast scanner burst is underway, block spacebar from clicking it
                if (tag === 'button' && e.key === ' ' && bufferRef.current.length >= 2) {
                    e.preventDefault();
                    e.stopPropagation();
                }

                bufferRef.current += e.key;
                lastKeyTimeRef.current = now;

                clearFlushTimer();
                // Auto-flush for No-Enter scanners (or Auto mode when scanner has no Enter/Tab suffix)
                if (suffixMode === 'auto' || suffixMode === 'none') {
                    const noEnterWait = Math.max(150, Math.min(320, maxGap + 40));
                    flushTimerRef.current = window.setTimeout(() => {
                        const rawLen = cleanBarcodeWithSettings(bufferRef.current, cfg).length;
                        // Require at least 6 chars OR rapid scanner speed (avg gap < 70ms with >= minLen)
                        const gaps = keyGapsRef.current;
                        const avgGap =
                            gaps.length > 0
                                ? gaps.reduce((a, b) => a + b, 0) / gaps.length
                                : 999;
                        if (rawLen >= Math.max(6, minLen) || (rawLen >= minLen && avgGap <= 65)) {
                            flushBuffer('No-Enter (Auto)');
                        } else {
                            bufferRef.current = '';
                            keyGapsRef.current = [];
                        }
                    }, noEnterWait);
                }
            }
        };

        const onSerialScan = (e: Event) => {
            if (!enabledRef.current || !settingsRef.current.scanner.enabled) return;
            const code = (e as CustomEvent<{ code: string }>).detail?.code;
            if (code) {
                onScanRef.current(code, { terminator: 'Web Serial COM', avgGapMs: null });
            }
        };

        // Capture phase (true) ensures we intercept before any focused button's click/keydown!
        window.addEventListener('keydown', onWindowKeyDown, true);
        window.addEventListener(SERIAL_BARCODE_EVENT, onSerialScan);

        return () => {
            window.removeEventListener('keydown', onWindowKeyDown, true);
            window.removeEventListener(SERIAL_BARCODE_EVENT, onSerialScan);
            clearFlushTimer();
        };
    }, []);
}

/**
 * Opens a clean Bee2Bix Printer Calibration & Alignment Test Page formatted for
 * 80mm thermal, 58mm thermal, or A4 laser/inkjet printers and invokes window.print().
 */
export function openHardwareTestPrintWindow(
    portalName: string,
    businessName: string,
    printer: ShopDeviceSettings['printer']
): boolean {
    const win = window.open('', '_blank', 'width=860,height=720');
    if (!win) return false;

    const isA4 = printer.paperFormat === 'a4';
    const is58 = printer.paperFormat === '58mm';
    const widthCss = isA4 ? '760px' : is58 ? '220px' : '310px';
    const pageWidth = isA4 ? '210mm' : is58 ? '58mm' : '80mm';
    const nowText = new Date().toLocaleString();
    const esc = (s: string) =>
        s
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');

    // Simple visual test barcode bars (Code-style pattern)
    const testBars = [2, 1, 2, 3, 1, 1, 2, 2, 1, 3, 1, 2, 2, 1, 1, 3, 2, 1, 2, 2, 1, 1, 3, 2, 1, 2, 1, 2, 3, 1, 2];
    let x = 8;
    const rects = testBars
        .map((w, idx) => {
            const width = w * 2;
            const out = idx % 2 === 0 ? `<rect x="${x}" y="0" width="${width}" height="42" fill="#142B3B" />` : '';
            x += width;
            return out;
        })
        .join('');

    win.document.open();
    win.document.write(`<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Bee2Bix Printer Test — ${esc(printer.paperFormat.toUpperCase())}</title>
<style>
    * { box-sizing: border-box; }
    body { margin: 0; padding: 20px 12px; background: #EAF0F3; font-family: 'Segoe UI', system-ui, sans-serif; color: #0D1E2A; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .bar { max-width: ${widthCss}; margin: 0 auto 12px; display: flex; justify-content: space-between; gap: 8px; }
    .btn { padding: 7px 14px; border-radius: 8px; border: 1px solid #cbd5e1; background: #fff; font-weight: 700; font-size: 12px; cursor: pointer; }
    .btn-gold { background: #F5B942; border-color: #D99C24; color: #0D1E2A; }
    .sheet { max-width: ${widthCss}; margin: 0 auto; background: #fff; border: 1px dashed #94a3b8; border-radius: 10px; padding: ${is58 ? '10px 8px' : isA4 ? '28px 32px' : '14px 12px'}; }
    .head { text-align: center; border-bottom: 1.5px dashed #cbd5e1; padding-bottom: 8px; margin-bottom: 10px; }
    .title { font-size: ${is58 ? '14px' : isA4 ? '22px' : '17px'}; font-weight: 800; color: #142B3B; margin: 0; }
    .sub { font-size: ${is58 ? '10px' : '11.5px'}; color: #475569; margin-top: 3px; }
    .badge { display: inline-block; margin-top: 6px; padding: 3px 9px; border-radius: 99px; background: #142B3B; color: #F5B942; font-size: 10px; font-weight: 800; letter-spacing: 0.05em; }
    .row { display: flex; justify-content: space-between; font-size: ${is58 ? '10px' : '12px'}; padding: 3px 0; border-bottom: 1px dotted #e2e8f0; gap: 8px; }
    .ruler { margin: 12px 0; border: 1px solid #142B3B; padding: 4px; text-align: center; font-size: 10px; font-weight: 700; background: #F8FAFC; }
    .bc { text-align: center; margin: 10px 0; padding: 8px; border: 1px solid #e2e8f0; border-radius: 8px; }
    .foot { text-align: center; font-size: ${is58 ? '9.5px' : '11px'}; color: #475569; margin-top: 10px; padding-top: 8px; border-top: 1.5px dashed #cbd5e1; }
    @media print {
        body { background: #fff; padding: 0; }
        .bar { display: none !important; }
        .sheet { border: none; border-radius: 0; max-width: ${pageWidth}; width: 100%; }
        @page { margin: ${isA4 ? '10mm' : '2mm'}; }
    }
</style>
</head>
<body>
    <div class="bar">
        <button class="btn btn-gold" onclick="window.print()">Print Now</button>
        <button class="btn" onclick="window.close()">Close</button>
    </div>
    <div class="sheet">
        <div class="head">
            <h1 class="title">${esc(businessName || 'Bee2Bix Platform')}</h1>
            <div class="sub">${esc(portalName)} • Hardware Print Test</div>
            <div class="badge">PRINTER CONNECTED • ${esc(printer.paperFormat.toUpperCase())}</div>
        </div>
        <div class="row"><span>Printer Label</span><strong>${esc(printer.deviceName || 'System Default')}</strong></div>
        <div class="row"><span>Mode</span><strong>${esc(printer.connectionMode.replace('_', ' ').toUpperCase())}</strong></div>
        <div class="row"><span>Paper Format</span><strong>${esc(printer.paperFormat.toUpperCase())}</strong></div>
        <div class="row"><span>Show Logo</span><strong>${printer.showLogo ? 'ON' : 'OFF'}</strong></div>
        <div class="row"><span>Show Barcode</span><strong>${printer.showBarcode ? 'ON' : 'OFF'}</strong></div>
        <div class="row"><span>Test Time</span><strong>${esc(nowText)}</strong></div>
        <div class="ruler">◄─── ${esc(printer.paperFormat.toUpperCase())} MARGIN &amp; ALIGNMENT CHECK ───►</div>
        ${
            printer.showBarcode
                ? `<div class="bc">
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x + 8} 42" style="width:100%;max-width:210px;height:40px;">${rects}</svg>
            <div style="font-family:monospace;font-size:11px;font-weight:700;letter-spacing:0.12em;margin-top:4px;">BEE2BIX-PRINT-OK</div>
        </div>`
                : ''
        }
        <div class="foot">
            <strong>${esc(printer.footerMessage || 'Thank you for using Bee2Bix!')}</strong><br />
            If edges and text are clear, your printer is ready for live billing &amp; invoicing.
        </div>
    </div>
    <script>window.addEventListener('load', function(){ setTimeout(function(){ window.print(); }, 250); });</script>
</body>
</html>`);
    win.document.close();
    return true;
}
