import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
    AlertTriangle,
    Barcode,
    CheckCircle2,
    Cpu,
    Printer,
    RefreshCw,
    RotateCcw,
    Save,
    Sliders,
    Usb,
    Volume2,
    Zap,
} from 'lucide-react';
import { matchesBarcode, playPosScanBeep } from './barcodeUtils';
import {
    PrinterConnectionMode,
    PrinterPaperFormat,
    SERIAL_BARCODE_EVENT,
    ScannerConnectionMode,
    ScannerSuffixMode,
    ShopDeviceSettings,
    analyzeBarcode,
    cleanBarcodeWithSettings,
    openHardwareTestPrintWindow,
    resetDeviceSettings,
    useDeviceSettings,
} from './deviceSettings';
import { PosProduct, formatLkr, formatQty } from './types';

interface ShopDeviceManagementTabProps {
    shopName: string;
    products: PosProduct[];
    showToast: (type: 'success' | 'error', text: string) => void;
    onGoToPos?: () => void;
}

interface ScanTestRecord {
    id: number;
    at: string;
    raw: string;
    cleaned: string;
    terminator: string;
    avgGapMs: number | null;
    symbology: string;
    checkDigitValid: boolean | null;
    countryHint: string | null;
    matchedProduct: PosProduct | null;
}

interface BrowserSerialPort {
    open: (opts: { baudRate: number }) => Promise<void>;
    close: () => Promise<void>;
    getInfo?: () => { usbVendorId?: number; usbProductId?: number };
    readable?: ReadableStream<Uint8Array>;
    writable?: WritableStream<Uint8Array>;
}

interface BrowserUsbDevice {
    productName?: string;
    manufacturerName?: string;
    vendorId: number;
    productId: number;
}

export function ShopDeviceManagementTab({
    shopName,
    products,
    showToast,
    onGoToPos,
}: ShopDeviceManagementTabProps) {
    const [settings, setSettings] = useDeviceSettings();
    const [draft, setDraft] = useState<ShopDeviceSettings>(settings);

    useEffect(() => {
        setDraft(settings);
    }, [settings]);

    // Live Scanner Test Pad state
    const testInputRef = useRef<HTMLInputElement>(null);
    const [testInput, setTestInput] = useState('');
    const [testPadFocused, setTestPadFocused] = useState(false);
    const [scanHistory, setScanHistory] = useState<ScanTestRecord[]>([]);
    const testKeyTimesRef = useRef<number[]>([]);
    const testNoEnterTimerRef = useRef<number | null>(null);

    // Web Serial / WebUSB Live Hardware Probe state
    const serialSupported = typeof navigator !== 'undefined' && 'serial' in navigator;
    const usbSupported = typeof navigator !== 'undefined' && 'usb' in navigator;

    const [serialScannerConnected, setSerialScannerConnected] = useState(false);
    const [serialScannerInfo, setSerialScannerInfo] = useState<string | null>(null);
    const serialScannerPortRef = useRef<BrowserSerialPort | null>(null);
    const serialReaderRef = useRef<ReadableStreamDefaultReader<Uint8Array> | null>(null);

    const [usbPrinterInfo, setUsbPrinterInfo] = useState<string | null>(null);
    const [serialPrinterConnected, setSerialPrinterConnected] = useState(false);
    const [serialPrinterInfo, setSerialPrinterInfo] = useState<string | null>(null);
    const serialPrinterPortRef = useRef<BrowserSerialPort | null>(null);
    const [sendingEscPos, setSendingEscPos] = useState(false);

    const recordTestScan = useCallback(
        (rawInput: string, terminator: string, explicitAvgGap?: number | null) => {
            const cleaned = cleanBarcodeWithSettings(rawInput, draft);
            if (!cleaned) return;

            let avgGapMs: number | null = explicitAvgGap ?? null;
            if (avgGapMs === null && testKeyTimesRef.current.length >= 2) {
                const times = testKeyTimesRef.current;
                const gaps: number[] = [];
                for (let i = 1; i < times.length; i++) {
                    const g = times[i] - times[i - 1];
                    if (g >= 0 && g < 1500) gaps.push(g);
                }
                if (gaps.length > 0) {
                    avgGapMs = Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length);
                }
            }
            testKeyTimesRef.current = [];

            const analysis = analyzeBarcode(cleaned);
            const qLower = cleaned.toLowerCase();
            const matchedProduct =
                products.find(
                    (p) =>
                        matchesBarcode(p.barcode, cleaned) ||
                        (p.product_code && p.product_code.trim().toLowerCase() === qLower)
                ) || null;

            const record: ScanTestRecord = {
                id: Date.now(),
                at: new Date().toLocaleTimeString(),
                raw: rawInput,
                cleaned,
                terminator,
                avgGapMs,
                symbology: analysis.symbology,
                checkDigitValid: analysis.checkDigitValid,
                countryHint: analysis.countryHint,
                matchedProduct,
            };

            setScanHistory((prev) => [record, ...prev].slice(0, 6));
            setTestInput('');

            if (draft.scanner.beepEnabled) {
                playPosScanBeep(true, draft.scanner.beepVolume);
            }

            // Persist verification metadata immediately
            const updated: ShopDeviceSettings = {
                ...draft,
                scanner: {
                    ...draft.scanner,
                    lastVerifiedAt: new Date().toISOString(),
                    lastVerifiedBarcode: cleaned,
                    lastDetectedSpeedMs: avgGapMs,
                    lastDetectedTerminator: terminator,
                },
            };
            setDraft(updated);
            setSettings(updated);
            showToast(
                'success',
                matchedProduct
                    ? `Scanner OK! Matched "${matchedProduct.name}" (${cleaned}).`
                    : `Scanner OK! Read barcode "${cleaned}" (${analysis.symbology}).`
            );
        },
        [draft, products, setSettings, showToast]
    );

    const handleTestKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        const isCtrlJ = e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'j';
        const isEnter = e.key === 'Enter' || e.code === 'NumpadEnter' || isCtrlJ;
        const isTab = e.key === 'Tab';

        if (isEnter || isTab) {
            const liveVal = e.currentTarget.value;
            if (!liveVal.trim()) return;
            e.preventDefault();
            if (testNoEnterTimerRef.current !== null) {
                window.clearTimeout(testNoEnterTimerRef.current);
                testNoEnterTimerRef.current = null;
            }
            recordTestScan(liveVal, isCtrlJ ? 'Ctrl+J (LF)' : isTab ? 'Tab' : 'Enter');
            return;
        }

        if (e.key.length === 1 && !e.ctrlKey && !e.altKey && !e.metaKey) {
            testKeyTimesRef.current.push(Date.now());
        }
    };

    // Auto-detect No-Enter scans inside the live test pad
    useEffect(() => {
        const cleaned = cleanBarcodeWithSettings(testInput, draft);
        if (cleaned.length < Math.max(4, draft.scanner.minBarcodeLength || 4)) return;

        // Only auto-trigger if typed/scanned quickly (hardware burst) or after brief settle
        const times = testKeyTimesRef.current;
        const isFastBurst =
            times.length >= 4 &&
            (times[times.length - 1] - times[0]) / Math.max(1, times.length - 1) <=
                Math.max(120, draft.scanner.maxKeystrokeGapMs);

        if (!isFastBurst) return;

        testNoEnterTimerRef.current = window.setTimeout(() => {
            testNoEnterTimerRef.current = null;
            recordTestScan(testInput, 'No-Enter (Auto Pause)');
        }, Math.max(180, draft.scanner.maxKeystrokeGapMs + 50));

        return () => {
            if (testNoEnterTimerRef.current !== null) {
                window.clearTimeout(testNoEnterTimerRef.current);
                testNoEnterTimerRef.current = null;
            }
        };
    }, [testInput, draft, recordTestScan]);

    // Connect Serial Barcode Scanner (Web Serial API)
    const connectSerialScanner = async () => {
        if (!serialSupported) {
            showToast('error', 'Web Serial API requires Google Chrome or Microsoft Edge on desktop.');
            return;
        }
        try {
            const navSerial = (navigator as unknown as {
                serial: { requestPort: () => Promise<BrowserSerialPort> };
            }).serial;
            const port = await navSerial.requestPort();
            await port.open({ baudRate: draft.scanner.baudRate || 9600 });
            serialScannerPortRef.current = port;
            const info = port.getInfo?.();
            const label = info?.usbVendorId
                ? `COM Port (VID: 0x${info.usbVendorId.toString(16).toUpperCase()}, PID: 0x${(info.usbProductId || 0).toString(16).toUpperCase()})`
                : 'Connected Serial COM Port';
            setSerialScannerInfo(label);
            setSerialScannerConnected(true);
            showToast('success', `Serial barcode scanner connected (${label}).`);

            // Background read loop broadcasting scans to POS & Test Pad
            if (port.readable) {
                const reader = port.readable.getReader();
                serialReaderRef.current = reader;
                const decoder = new TextDecoder();
                let lineBuf = '';
                (async () => {
                    try {
                        while (true) {
                            const { value, done } = await reader.read();
                            if (done) break;
                            if (value) {
                                lineBuf += decoder.decode(value, { stream: true });
                                const parts = lineBuf.split(/[\r\n]+/);
                                lineBuf = parts.pop() || '';
                                for (const part of parts) {
                                    const trimmed = part.trim();
                                    if (trimmed.length >= 4) {
                                        window.dispatchEvent(
                                            new CustomEvent(SERIAL_BARCODE_EVENT, {
                                                detail: { code: trimmed },
                                            })
                                        );
                                        recordTestScan(trimmed, 'Web Serial COM', 0);
                                    }
                                }
                            }
                        }
                    } catch {
                        // Reader closed
                    }
                })();
            }
        } catch (err) {
            if ((err as Error)?.name !== 'NotFoundError') {
                showToast('error', `Could not open serial scanner port: ${(err as Error)?.message || 'Permission denied'}`);
            }
        }
    };

    const disconnectSerialScanner = async () => {
        try {
            if (serialReaderRef.current) {
                await serialReaderRef.current.cancel();
                serialReaderRef.current.releaseLock();
                serialReaderRef.current = null;
            }
            if (serialScannerPortRef.current) {
                await serialScannerPortRef.current.close();
                serialScannerPortRef.current = null;
            }
        } catch {
            // Ignore close errors
        }
        setSerialScannerConnected(false);
        setSerialScannerInfo(null);
        showToast('success', 'Serial barcode scanner disconnected.');
    };

    // Detect USB Printer (WebUSB probe)
    const detectUsbPrinter = async () => {
        if (!usbSupported) {
            showToast('error', 'WebUSB device detection requires Chrome or Edge over HTTPS/localhost.');
            return;
        }
        try {
            const navUsb = (navigator as unknown as {
                usb: { requestDevice: (opts: { filters: Array<Record<string, number>> }) => Promise<BrowserUsbDevice> };
            }).usb;
            // Class 7 = USB Printer Class
            const device = await navUsb.requestDevice({ filters: [{ classCode: 7 }] });
            const label =
                [device.manufacturerName, device.productName].filter(Boolean).join(' ') ||
                `USB Printer (VID 0x${device.vendorId.toString(16).toUpperCase()})`;
            setUsbPrinterInfo(label);
            const updated: ShopDeviceSettings = {
                ...draft,
                printer: {
                    ...draft.printer,
                    deviceName: label,
                    connectionMode: 'web_usb',
                    lastVerifiedAt: new Date().toISOString(),
                },
            };
            setDraft(updated);
            setSettings(updated);
            showToast('success', `Detected USB Printer: ${label}`);
        } catch (err) {
            if ((err as Error)?.name !== 'NotFoundError') {
                showToast('error', `USB printer detection failed: ${(err as Error)?.message || 'No USB printer selected'}`);
            }
        }
    };

    // Connect Serial Thermal Printer & Send ESC/POS test print
    const connectSerialPrinter = async () => {
        if (!serialSupported) {
            showToast('error', 'Web Serial API requires Google Chrome or Microsoft Edge on desktop.');
            return;
        }
        try {
            const navSerial = (navigator as unknown as {
                serial: { requestPort: () => Promise<BrowserSerialPort> };
            }).serial;
            const port = await navSerial.requestPort();
            await port.open({ baudRate: draft.printer.baudRate || 9600 });
            serialPrinterPortRef.current = port;
            const info = port.getInfo?.();
            const label = info?.usbVendorId
                ? `Serial Printer (VID 0x${info.usbVendorId.toString(16).toUpperCase()})`
                : 'Serial Thermal Printer (COM)';
            setSerialPrinterInfo(label);
            setSerialPrinterConnected(true);
            showToast('success', `Connected to ${label}.`);
        } catch (err) {
            if ((err as Error)?.name !== 'NotFoundError') {
                showToast('error', `Could not connect serial printer: ${(err as Error)?.message || 'Cancelled'}`);
            }
        }
    };

    const sendEscPosTestPrint = async () => {
        const port = serialPrinterPortRef.current;
        if (!port?.writable) {
            showToast('error', 'Connect a Serial ESC/POS thermal printer first.');
            return;
        }
        setSendingEscPos(true);
        try {
            const writer = port.writable.getWriter();
            const enc = new TextEncoder();
            const init = new Uint8Array([0x1b, 0x40]); // ESC @ initialize
            const center = new Uint8Array([0x1b, 0x61, 0x01]); // Center align
            const boldOn = new Uint8Array([0x1b, 0x45, 0x01]);
            const boldOff = new Uint8Array([0x1b, 0x45, 0x00]);
            const left = new Uint8Array([0x1b, 0x61, 0x00]);
            const cut = new Uint8Array([0x1d, 0x56, 0x42, 0x00]); // GS V B 0 partial cut

            await writer.write(init);
            await writer.write(center);
            await writer.write(boldOn);
            await writer.write(enc.encode(`${shopName || 'BEE2BIX SHOP'}\n`));
            await writer.write(boldOff);
            await writer.write(enc.encode('BEE2BIX HARDWARE TEST PRINT\n'));
            await writer.write(enc.encode('--------------------------------\n'));
            await writer.write(left);
            await writer.write(enc.encode(`Printer: ${draft.printer.deviceName}\n`));
            await writer.write(enc.encode(`Paper  : ${draft.printer.paperFormat.toUpperCase()}\n`));
            await writer.write(enc.encode(`Date   : ${new Date().toLocaleString()}\n`));
            await writer.write(enc.encode('Status : CONNECTED & READY\n'));
            await writer.write(enc.encode('--------------------------------\n'));
            await writer.write(center);
            await writer.write(enc.encode(`${draft.printer.footerMessage || 'Thank you!'}\n\n\n\n`));
            await writer.write(cut);
            writer.releaseLock();

            const updated: ShopDeviceSettings = {
                ...draft,
                printer: { ...draft.printer, lastVerifiedAt: new Date().toISOString() },
            };
            setDraft(updated);
            setSettings(updated);
            showToast('success', 'ESC/POS test receipt sent directly to serial thermal printer!');
        } catch (err) {
            showToast('error', `ESC/POS test failed: ${(err as Error)?.message || 'Write error'}`);
        } finally {
            setSendingEscPos(false);
        }
    };

    const handleSave = () => {
        setSettings(draft);
        showToast('success', 'Device settings saved and applied to POS, Stock & Catalog!');
    };

    const handleReset = () => {
        const fresh = resetDeviceSettings();
        setDraft(fresh);
        showToast('success', 'Device settings restored to recommended defaults.');
    };

    const handleBrowserTestPrint = () => {
        setSettings(draft);
        const ok = openHardwareTestPrintWindow('Shop Owner POS Portal', shopName, draft.printer);
        if (!ok) {
            showToast('error', 'Browser blocked the print popup. Please allow popups for this site.');
            return;
        }
        const updated: ShopDeviceSettings = {
            ...draft,
            printer: { ...draft.printer, lastVerifiedAt: new Date().toISOString() },
        };
        setDraft(updated);
        setSettings(updated);
        showToast('success', `Opened ${draft.printer.paperFormat.toUpperCase()} printer test page.`);
    };

    const latestScan = scanHistory[0] || null;
    const needsSpeedCalibration =
        latestScan?.avgGapMs !== null &&
        latestScan?.avgGapMs !== undefined &&
        latestScan.avgGapMs > draft.scanner.maxKeystrokeGapMs - 20;

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <div className="inline-flex items-center gap-1.5 rounded-full bg-navy/5 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-navy/70">
                        <Cpu className="h-3.5 w-3.5 text-honey-dark" />
                        <span>Hardware &amp; Peripherals</span>
                    </div>
                    <h1 className="mt-1 font-heading text-2xl font-extrabold text-navy sm:text-3xl">
                        Device Management
                    </h1>
                    <p className="mt-0.5 text-sm text-navy/65">
                        Configure, calibrate, and test your Barcode Reader and Receipt / Invoice Printer for POS Counter Billing, Stock, and Catalog.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {onGoToPos && (
                        <button
                            type="button"
                            onClick={onGoToPos}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-navy/15 bg-white px-3.5 py-2 font-heading text-xs font-bold text-navy hover:border-honey"
                        >
                            <Zap className="h-3.5 w-3.5 text-honey-dark" />
                            <span>Open POS Billing</span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={handleReset}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-navy/15 bg-white px-3.5 py-2 font-heading text-xs font-bold text-navy hover:border-rose-400 hover:text-rose-700"
                    >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>Reset Defaults</span>
                    </button>
                    <button
                        type="button"
                        onClick={handleSave}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 font-heading text-xs font-extrabold text-honey shadow-xs hover:bg-navy-light"
                    >
                        <Save className="h-3.5 w-3.5" />
                        <span>Save Settings</span>
                    </button>
                </div>
            </div>

            {/* Live Hardware Status Banner */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-navy/10 bg-white p-4 shadow-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-navy text-honey">
                            <Barcode className="h-6 w-6" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h2 className="font-heading text-sm font-extrabold text-navy truncate">
                                    Barcode Reader
                                </h2>
                                <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                        !draft.scanner.enabled
                                            ? 'bg-rose-50 text-rose-700'
                                            : draft.scanner.lastVerifiedAt || serialScannerConnected
                                              ? 'bg-emerald-50 text-emerald-700'
                                              : 'bg-amber-50 text-amber-800'
                                    }`}
                                >
                                    <span
                                        className={`h-1.5 w-1.5 rounded-full ${
                                            !draft.scanner.enabled
                                                ? 'bg-rose-500'
                                                : draft.scanner.lastVerifiedAt || serialScannerConnected
                                                  ? 'bg-emerald-500'
                                                  : 'bg-amber-500'
                                        }`}
                                    />
                                    {!draft.scanner.enabled
                                        ? 'Disabled'
                                        : serialScannerConnected
                                          ? 'Serial Connected'
                                          : draft.scanner.lastVerifiedAt
                                            ? 'Verified'
                                            : 'Ready (Not Tested)'}
                                </span>
                            </div>
                            <p className="text-xs text-navy/60 truncate">
                                {draft.scanner.deviceName} • Gap {draft.scanner.maxKeystrokeGapMs}ms • Mode:{' '}
                                {draft.scanner.suffixMode.toUpperCase()}
                            </p>
                            {draft.scanner.lastVerifiedAt && (
                                <p className="mt-0.5 text-[11px] text-emerald-700 font-medium truncate">
                                    Last test: {draft.scanner.lastVerifiedBarcode} (
                                    {draft.scanner.lastDetectedTerminator || 'OK'}
                                    {draft.scanner.lastDetectedSpeedMs !== null
                                        ? `, ${draft.scanner.lastDetectedSpeedMs}ms/char`
                                        : ''}
                                    )
                                </p>
                            )}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={() => testInputRef.current?.focus()}
                        className="shrink-0 rounded-xl bg-honey px-3 py-2 font-heading text-xs font-extrabold text-navy-dark hover:bg-honey-light"
                    >
                        Test Scan
                    </button>
                </div>

                <div className="rounded-2xl border border-navy/10 bg-white p-4 shadow-xs flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-honey/25 text-navy">
                            <Printer className="h-6 w-6 text-navy" />
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2">
                                <h2 className="font-heading text-sm font-extrabold text-navy truncate">
                                    Receipt &amp; Invoice Printer
                                </h2>
                                <span
                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                        !draft.printer.enabled
                                            ? 'bg-rose-50 text-rose-700'
                                            : draft.printer.lastVerifiedAt || serialPrinterConnected || usbPrinterInfo
                                              ? 'bg-emerald-50 text-emerald-700'
                                              : 'bg-amber-50 text-amber-800'
                                    }`}
                                >
                                    <span
                                        className={`h-1.5 w-1.5 rounded-full ${
                                            !draft.printer.enabled
                                                ? 'bg-rose-500'
                                                : draft.printer.lastVerifiedAt || serialPrinterConnected || usbPrinterInfo
                                                  ? 'bg-emerald-500'
                                                  : 'bg-amber-500'
                                        }`}
                                    />
                                    {!draft.printer.enabled
                                        ? 'Disabled'
                                        : serialPrinterConnected
                                          ? 'Serial Connected'
                                          : draft.printer.lastVerifiedAt
                                            ? 'Verified'
                                            : 'Ready (Not Tested)'}
                                </span>
                            </div>
                            <p className="text-xs text-navy/60 truncate">
                                {draft.printer.deviceName} • Paper: {draft.printer.paperFormat.toUpperCase()}
                                {draft.printer.autoPrintAfterSale ? ' • Auto-Print ON' : ''}
                            </p>
                            {draft.printer.lastVerifiedAt && (
                                <p className="mt-0.5 text-[11px] text-emerald-700 font-medium truncate">
                                    Last test print: {new Date(draft.printer.lastVerifiedAt).toLocaleString()}
                                </p>
                            )}
                        </div>
                    </div>
                    <button
                        type="button"
                        onClick={handleBrowserTestPrint}
                        className="shrink-0 rounded-xl bg-navy px-3 py-2 font-heading text-xs font-bold text-white hover:bg-navy-light"
                    >
                        Test Print
                    </button>
                </div>
            </div>

            {/* Main Two-Column Hardware Configuration Grid */}
            <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
                {/* ==================== BARCODE READER PANEL ==================== */}
                <div className="rounded-2xl border border-navy/15 bg-white shadow-xs overflow-hidden flex flex-col">
                    <div className="bg-navy px-5 py-4 text-white flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                            <Barcode className="h-5 w-5 text-honey" />
                            <div>
                                <h3 className="font-heading text-base font-extrabold">
                                    Barcode Reader Settings &amp; Live Tester
                                </h3>
                                <p className="text-[11px] text-light-grey/75">
                                    Supports USB HID, 2.4GHz Wireless, Bluetooth &amp; COM Serial Scanners
                                </p>
                            </div>
                        </div>
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold">
                            <input
                                type="checkbox"
                                checked={draft.scanner.enabled}
                                onChange={(e) =>
                                    setDraft((prev) => ({
                                        ...prev,
                                        scanner: { ...prev.scanner, enabled: e.target.checked },
                                    }))
                                }
                                className="h-4 w-4 rounded accent-honey"
                            />
                            <span>Enabled</span>
                        </label>
                    </div>

                    <div className="p-5 space-y-5 flex-1">
                        {/* Live Scanner Diagnostic Test Box */}
                        <div
                            className={`rounded-2xl border-2 p-4 transition ${
                                testPadFocused
                                    ? 'border-honey bg-amber-50/40 ring-2 ring-honey/25'
                                    : 'border-dashed border-navy/20 bg-[#F8FAFC]'
                            }`}
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                <span className="font-heading text-xs font-extrabold uppercase tracking-wider text-navy flex items-center gap-1.5">
                                    <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                    Live Hardware Connection Test
                                </span>
                                <span className="text-[11px] font-semibold text-navy/60">
                                    {testPadFocused
                                        ? 'Listening — scan any product barcode now!'
                                        : 'Click box below & pull scanner trigger'}
                                </span>
                            </div>

                            <div className="flex items-center gap-2">
                                <input
                                    ref={testInputRef}
                                    type="text"
                                    autoComplete="off"
                                    value={testInput}
                                    onFocus={() => setTestPadFocused(true)}
                                    onBlur={() => setTestPadFocused(false)}
                                    onChange={(e) => setTestInput(e.target.value)}
                                    onKeyDown={handleTestKeyDown}
                                    placeholder="Click here and scan a barcode with your scanner..."
                                    className="w-full rounded-xl border border-navy/20 bg-white px-3.5 py-2.5 font-mono text-sm font-bold text-navy outline-none focus:border-navy"
                                />
                                <button
                                    type="button"
                                    onClick={() => {
                                        if (testInput.trim()) {
                                            recordTestScan(testInput, 'Manual Check');
                                        } else {
                                            testInputRef.current?.focus();
                                        }
                                    }}
                                    className="shrink-0 rounded-xl bg-navy px-3.5 py-2.5 font-heading text-xs font-bold text-honey hover:bg-navy-light"
                                >
                                    Check
                                </button>
                            </div>

                            {latestScan && (
                                <div className="mt-3 rounded-xl border border-emerald-200 bg-white p-3 space-y-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex items-center gap-2">
                                            <span className="rounded-lg bg-emerald-100 px-2 py-0.5 font-mono text-xs font-extrabold text-emerald-900">
                                                {latestScan.cleaned}
                                            </span>
                                            <span className="rounded-full bg-navy/10 px-2 py-0.5 text-[10.5px] font-bold text-navy">
                                                {latestScan.symbology}
                                                {latestScan.countryHint ? ` • ${latestScan.countryHint}` : ''}
                                            </span>
                                            {latestScan.checkDigitValid !== null && (
                                                <span
                                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                                        latestScan.checkDigitValid
                                                            ? 'bg-emerald-50 text-emerald-700'
                                                            : 'bg-rose-50 text-rose-700'
                                                    }`}
                                                >
                                                    {latestScan.checkDigitValid ? 'Check Digit Valid' : 'Invalid Check Digit'}
                                                </span>
                                            )}
                                        </div>
                                        <span className="text-[11px] font-semibold text-navy/60">
                                            {latestScan.terminator}
                                            {latestScan.avgGapMs !== null ? ` • ${latestScan.avgGapMs}ms/char` : ''}
                                        </span>
                                    </div>

                                    {latestScan.matchedProduct ? (
                                        <div className="flex items-center justify-between rounded-lg bg-emerald-50/70 px-3 py-2 text-xs">
                                            <div>
                                                <span className="font-bold text-emerald-900">
                                                    POS Match Found: {latestScan.matchedProduct.name}
                                                </span>
                                                <span className="ml-2 text-emerald-800/80">
                                                    ({latestScan.matchedProduct.product_code || 'No Code'})
                                                </span>
                                            </div>
                                            <div className="font-heading font-extrabold text-navy">
                                                {formatLkr(latestScan.matchedProduct.retail_price)} • Qty:{' '}
                                                {formatQty(latestScan.matchedProduct.stock_quantity)}
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="rounded-lg bg-amber-50 px-3 py-1.5 text-[11px] text-amber-900">
                                            Scanner works properly! Barcode <strong>{latestScan.cleaned}</strong> is not linked to any item in your current shop stock yet.
                                        </div>
                                    )}

                                    {needsSpeedCalibration && latestScan.avgGapMs !== null && (
                                        <div className="flex items-center justify-between gap-2 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
                                            <span className="flex items-center gap-1.5">
                                                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                                                Your scanner speed ({latestScan.avgGapMs}ms/char) is close to your current gap limit ({draft.scanner.maxKeystrokeGapMs}ms).
                                            </span>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    const calibrated = Math.min(300, Math.max(180, latestScan.avgGapMs! + 70));
                                                    const updated: ShopDeviceSettings = {
                                                        ...draft,
                                                        scanner: { ...draft.scanner, maxKeystrokeGapMs: calibrated },
                                                    };
                                                    setDraft(updated);
                                                    setSettings(updated);
                                                    showToast('success', `Calibrated scanner gap threshold to ${calibrated}ms.`);
                                                }}
                                                className="shrink-0 rounded-lg bg-rose-700 px-2.5 py-1 font-bold text-white hover:bg-rose-800"
                                            >
                                                Auto-Calibrate
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}

                            {scanHistory.length > 1 && (
                                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                    <span className="text-[10px] font-bold uppercase text-navy/50">Recent:</span>
                                    {scanHistory.slice(1).map((item) => (
                                        <span
                                            key={item.id}
                                            className="rounded-md bg-white border border-navy/10 px-2 py-0.5 font-mono text-[10.5px] text-navy/75"
                                        >
                                            {item.cleaned} ({item.at})
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Scanner Settings Form */}
                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                            <div className="sm:col-span-2">
                                <label className="mb-1 block text-xs font-bold text-navy">
                                    Scanner Name / Model
                                </label>
                                <input
                                    type="text"
                                    value={draft.scanner.deviceName}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            scanner: { ...prev.scanner, deviceName: e.target.value },
                                        }))
                                    }
                                    placeholder="e.g. Honeywell 1900g / Symbol LS2208 / Bluetooth Scanner"
                                    className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm text-navy outline-none focus:border-honey"
                                />
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-bold text-navy">
                                    Connection Mode
                                </label>
                                <select
                                    value={draft.scanner.connectionMode}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            scanner: {
                                                ...prev.scanner,
                                                connectionMode: e.target.value as ScannerConnectionMode,
                                            },
                                        }))
                                    }
                                    className="w-full rounded-xl border border-navy/15 bg-white px-3 py-2 text-sm text-navy outline-none focus:border-honey"
                                >
                                    <option value="keyboard_wedge">USB / Bluetooth HID (Plug &amp; Play)</option>
                                    <option value="web_serial">USB COM / Serial Port (Web Serial)</option>
                                </select>
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-bold text-navy">
                                    Scanner Terminator / Suffix
                                </label>
                                <select
                                    value={draft.scanner.suffixMode}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            scanner: {
                                                ...prev.scanner,
                                                suffixMode: e.target.value as ScannerSuffixMode,
                                            },
                                        }))
                                    }
                                    className="w-full rounded-xl border border-navy/15 bg-white px-3 py-2 text-sm text-navy outline-none focus:border-honey"
                                >
                                    <option value="auto">Auto-Detect (Enter, Tab, LF &amp; No-Enter)</option>
                                    <option value="enter">Enter / Carriage Return Only</option>
                                    <option value="tab">Tab Suffix Only</option>
                                    <option value="none">No-Enter (Auto Pause Detection)</option>
                                </select>
                            </div>

                            {draft.scanner.connectionMode === 'web_serial' && (
                                <div className="sm:col-span-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3 flex flex-wrap items-center justify-between gap-2">
                                    <div className="text-xs text-sky-950">
                                        <div className="font-bold flex items-center gap-1.5">
                                            <Usb className="h-4 w-4 text-sky-700" />
                                            Web Serial COM Port Scanner
                                        </div>
                                        <div className="text-[11px] text-sky-800/80">
                                            {serialScannerConnected
                                                ? `Active: ${serialScannerInfo}`
                                                : serialSupported
                                                  ? 'Click Connect to pair a COM/RS232/USB-Serial barcode scanner.'
                                                  : 'Web Serial is not supported in this browser (use Chrome/Edge).'}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <select
                                            value={draft.scanner.baudRate}
                                            onChange={(e) =>
                                                setDraft((prev) => ({
                                                    ...prev,
                                                    scanner: { ...prev.scanner, baudRate: Number(e.target.value) },
                                                }))
                                            }
                                            className="rounded-lg border border-sky-300 bg-white px-2 py-1.5 text-xs font-bold text-navy"
                                        >
                                            {[9600, 19200, 38400, 57600, 115200].map((b) => (
                                                <option key={b} value={b}>
                                                    {b} baud
                                                </option>
                                            ))}
                                        </select>
                                        {serialScannerConnected ? (
                                            <button
                                                type="button"
                                                onClick={disconnectSerialScanner}
                                                className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700"
                                            >
                                                Disconnect
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                onClick={connectSerialScanner}
                                                disabled={!serialSupported}
                                                className="rounded-lg bg-navy px-3 py-1.5 text-xs font-bold text-honey hover:bg-navy-light disabled:opacity-40"
                                            >
                                                Connect Port
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}

                            <div className="sm:col-span-2">
                                <div className="mb-1 flex items-center justify-between">
                                    <label className="text-xs font-bold text-navy">
                                        Max Character Gap Speed ({draft.scanner.maxKeystrokeGapMs} ms)
                                    </label>
                                    <div className="flex gap-1">
                                        {[
                                            ['Fast USB', 90],
                                            ['Standard', 140],
                                            ['Bluetooth', 220],
                                        ].map(([label, ms]) => (
                                            <button
                                                key={label as string}
                                                type="button"
                                                onClick={() =>
                                                    setDraft((prev) => ({
                                                        ...prev,
                                                        scanner: { ...prev.scanner, maxKeystrokeGapMs: ms as number },
                                                    }))
                                                }
                                                className={`rounded-md px-2 py-0.5 text-[10px] font-bold border ${
                                                    draft.scanner.maxKeystrokeGapMs === ms
                                                        ? 'border-navy bg-navy text-honey'
                                                        : 'border-navy/15 bg-white text-navy/70 hover:border-honey'
                                                }`}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                </div>
                                <input
                                    type="range"
                                    min={60}
                                    max={300}
                                    step={10}
                                    value={draft.scanner.maxKeystrokeGapMs}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            scanner: { ...prev.scanner, maxKeystrokeGapMs: Number(e.target.value) },
                                        }))
                                    }
                                    className="w-full accent-navy"
                                />
                                <p className="text-[10.5px] text-navy/55">
                                    If a wireless/Bluetooth scanner sometimes drops scans, increase this to 180–240 ms.
                                </p>
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-bold text-navy">
                                    Min Barcode Length (digits)
                                </label>
                                <input
                                    type="number"
                                    min={4}
                                    max={14}
                                    value={draft.scanner.minBarcodeLength}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            scanner: {
                                                ...prev.scanner,
                                                minBarcodeLength: Math.max(4, Math.min(14, Number(e.target.value || 4))),
                                            },
                                        }))
                                    }
                                    className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm font-bold text-navy outline-none focus:border-honey"
                                />
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-bold text-navy">
                                    Double-Scan Guard (ms)
                                </label>
                                <input
                                    type="number"
                                    min={0}
                                    max={1000}
                                    step={20}
                                    value={draft.scanner.dedupeWindowMs}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            scanner: {
                                                ...prev.scanner,
                                                dedupeWindowMs: Math.max(0, Math.min(1000, Number(e.target.value || 0))),
                                            },
                                        }))
                                    }
                                    className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm font-bold text-navy outline-none focus:border-honey"
                                />
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-bold text-navy">
                                    Strip Custom Prefix (Optional)
                                </label>
                                <input
                                    type="text"
                                    value={draft.scanner.stripPrefix}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            scanner: { ...prev.scanner, stripPrefix: e.target.value },
                                        }))
                                    }
                                    placeholder="e.g. * or #"
                                    className="w-full rounded-xl border border-navy/15 px-3 py-2 font-mono text-sm text-navy outline-none focus:border-honey"
                                />
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-bold text-navy">
                                    Strip Custom Suffix (Optional)
                                </label>
                                <input
                                    type="text"
                                    value={draft.scanner.stripSuffix}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            scanner: { ...prev.scanner, stripSuffix: e.target.value },
                                        }))
                                    }
                                    placeholder="e.g. *"
                                    className="w-full rounded-xl border border-navy/15 px-3 py-2 font-mono text-sm text-navy outline-none focus:border-honey"
                                />
                            </div>
                        </div>

                        {/* Toggles & Audio Test */}
                        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-[#F8FAFC] p-3 border border-navy/10">
                            <div className="flex flex-wrap items-center gap-4">
                                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-navy">
                                    <input
                                        type="checkbox"
                                        checked={draft.scanner.autoFocusPosInput}
                                        onChange={(e) =>
                                            setDraft((prev) => ({
                                                ...prev,
                                                scanner: { ...prev.scanner, autoFocusPosInput: e.target.checked },
                                            }))
                                        }
                                        className="h-4 w-4 rounded accent-navy"
                                    />
                                    <span>Auto-Focus POS Search</span>
                                </label>

                                <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-navy">
                                    <input
                                        type="checkbox"
                                        checked={draft.scanner.beepEnabled}
                                        onChange={(e) =>
                                            setDraft((prev) => ({
                                                ...prev,
                                                scanner: { ...prev.scanner, beepEnabled: e.target.checked },
                                            }))
                                        }
                                        className="h-4 w-4 rounded accent-navy"
                                    />
                                    <span>Scan Beep Sound</span>
                                </label>
                            </div>

                            <button
                                type="button"
                                onClick={() => playPosScanBeep(true, draft.scanner.beepVolume || 0.08)}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-navy/15 bg-white px-2.5 py-1.5 text-xs font-bold text-navy hover:border-honey"
                            >
                                <Volume2 className="h-3.5 w-3.5 text-honey-dark" />
                                <span>Test Beep</span>
                            </button>
                        </div>
                    </div>
                </div>

                {/* ==================== PRINTER SETTINGS PANEL ==================== */}
                <div className="rounded-2xl border border-navy/15 bg-white shadow-xs overflow-hidden flex flex-col">
                    <div className="bg-navy px-5 py-4 text-white flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                            <Printer className="h-5 w-5 text-honey" />
                            <div>
                                <h3 className="font-heading text-base font-extrabold">
                                    Printer Settings &amp; Hardware Test
                                </h3>
                                <p className="text-[11px] text-light-grey/75">
                                    80mm / 58mm Thermal POS Printers &amp; A4 Laser / Inkjet Printers
                                </p>
                            </div>
                        </div>
                        <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold">
                            <input
                                type="checkbox"
                                checked={draft.printer.enabled}
                                onChange={(e) =>
                                    setDraft((prev) => ({
                                        ...prev,
                                        printer: { ...prev.printer, enabled: e.target.checked },
                                    }))
                                }
                                className="h-4 w-4 rounded accent-honey"
                            />
                            <span>Enabled</span>
                        </label>
                    </div>

                    <div className="p-5 space-y-5 flex-1">
                        {/* Printer Live Test Actions */}
                        <div className="rounded-2xl border-2 border-dashed border-navy/20 bg-[#F8FAFC] p-4 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-heading text-xs font-extrabold uppercase tracking-wider text-navy flex items-center gap-1.5">
                                    <Sliders className="h-4 w-4 text-honey-dark" />
                                    Printer Connection &amp; Calibration Test
                                </span>
                                <span className="rounded-full bg-navy/10 px-2.5 py-0.5 text-[10.5px] font-bold text-navy">
                                    Format: {draft.printer.paperFormat.toUpperCase()}
                                </span>
                            </div>

                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={handleBrowserTestPrint}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-honey px-4 py-2.5 font-heading text-xs font-extrabold text-navy-dark shadow-xs hover:bg-honey-light"
                                >
                                    <Printer className="h-4 w-4" />
                                    <span>Print {draft.printer.paperFormat.toUpperCase()} Test Page</span>
                                </button>

                                <button
                                    type="button"
                                    onClick={detectUsbPrinter}
                                    disabled={!usbSupported}
                                    className="inline-flex items-center gap-1.5 rounded-xl border border-navy/15 bg-white px-3.5 py-2.5 font-heading text-xs font-bold text-navy hover:border-honey disabled:opacity-40"
                                >
                                    <Usb className="h-4 w-4 text-navy" />
                                    <span>Detect USB Printer</span>
                                </button>
                            </div>

                            {usbPrinterInfo && (
                                <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs font-semibold text-emerald-800 flex items-center gap-2">
                                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                                    <span>USB Device Detected: {usbPrinterInfo}</span>
                                </div>
                            )}

                            <p className="text-[11px] text-navy/60">
                                Prints a Bee2Bix alignment ruler, business header, and sample barcode to verify margins and print clarity on your connected printer.
                            </p>
                        </div>

                        {/* Printer Config Form */}
                        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                            <div className="sm:col-span-2">
                                <label className="mb-1 block text-xs font-bold text-navy">
                                    Printer Name / Label
                                </label>
                                <input
                                    type="text"
                                    value={draft.printer.deviceName}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            printer: { ...prev.printer, deviceName: e.target.value },
                                        }))
                                    }
                                    placeholder="e.g. Xprinter XP-80C / Epson TM-T82 / HP LaserJet"
                                    className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm text-navy outline-none focus:border-honey"
                                />
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-bold text-navy">
                                    Connection Mode
                                </label>
                                <select
                                    value={draft.printer.connectionMode}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            printer: {
                                                ...prev.printer,
                                                connectionMode: e.target.value as PrinterConnectionMode,
                                            },
                                        }))
                                    }
                                    className="w-full rounded-xl border border-navy/15 bg-white px-3 py-2 text-sm text-navy outline-none focus:border-honey"
                                >
                                    <option value="browser_print">System Print Driver (USB / Wi-Fi / LAN)</option>
                                    <option value="web_usb">USB Thermal Printer (WebUSB Probe)</option>
                                    <option value="web_serial">Serial / COM Thermal (ESC/POS Direct)</option>
                                </select>
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-bold text-navy">
                                    Default Paper Size
                                </label>
                                <select
                                    value={draft.printer.paperFormat}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            printer: {
                                                ...prev.printer,
                                                paperFormat: e.target.value as PrinterPaperFormat,
                                            },
                                        }))
                                    }
                                    className="w-full rounded-xl border border-navy/15 bg-white px-3 py-2 text-sm text-navy outline-none focus:border-honey"
                                >
                                    <option value="80mm">80mm Thermal POS Receipt</option>
                                    <option value="58mm">58mm Mini Thermal Receipt</option>
                                    <option value="a4">A4 Full Invoice Sheet</option>
                                </select>
                            </div>

                            {draft.printer.connectionMode === 'web_serial' && (
                                <div className="sm:col-span-2 rounded-xl border border-sky-200 bg-sky-50/70 p-3 flex flex-wrap items-center justify-between gap-2">
                                    <div className="text-xs text-sky-950">
                                        <div className="font-bold">Direct ESC/POS Serial Printer</div>
                                        <div className="text-[11px] text-sky-800/80">
                                            {serialPrinterConnected
                                                ? `Connected: ${serialPrinterInfo}`
                                                : 'Connect COM port to send direct ESC/POS thermal test receipt.'}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <select
                                            value={draft.printer.baudRate}
                                            onChange={(e) =>
                                                setDraft((prev) => ({
                                                    ...prev,
                                                    printer: { ...prev.printer, baudRate: Number(e.target.value) },
                                                }))
                                            }
                                            className="rounded-lg border border-sky-300 bg-white px-2 py-1.5 text-xs font-bold text-navy"
                                        >
                                            {[9600, 19200, 38400, 57600, 115200].map((b) => (
                                                <option key={b} value={b}>
                                                    {b} baud
                                                </option>
                                            ))}
                                        </select>
                                        <button
                                            type="button"
                                            onClick={connectSerialPrinter}
                                            disabled={!serialSupported}
                                            className="rounded-lg bg-navy px-3 py-1.5 text-xs font-bold text-honey hover:bg-navy-light disabled:opacity-40"
                                        >
                                            {serialPrinterConnected ? 'Change Port' : 'Connect'}
                                        </button>
                                        {serialPrinterConnected && (
                                            <button
                                                type="button"
                                                onClick={sendEscPosTestPrint}
                                                disabled={sendingEscPos}
                                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                                            >
                                                {sendingEscPos && <RefreshCw className="h-3 w-3 animate-spin" />}
                                                <span>ESC/POS Test</span>
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}

                            <div className="sm:col-span-2">
                                <label className="mb-1 block text-xs font-bold text-navy">
                                    Receipt Footer Message
                                </label>
                                <input
                                    type="text"
                                    value={draft.printer.footerMessage}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            printer: { ...prev.printer, footerMessage: e.target.value },
                                        }))
                                    }
                                    placeholder="Thank you for shopping with us!"
                                    className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm text-navy outline-none focus:border-honey"
                                />
                            </div>
                        </div>

                        {/* Printer Toggles */}
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 rounded-xl bg-[#F8FAFC] p-3 border border-navy/10">
                            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-navy">
                                <input
                                    type="checkbox"
                                    checked={draft.printer.autoPrintAfterSale}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            printer: { ...prev.printer, autoPrintAfterSale: e.target.checked },
                                        }))
                                    }
                                    className="h-4 w-4 rounded accent-navy"
                                />
                                <span>Auto-Print on Bill</span>
                            </label>

                            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-navy">
                                <input
                                    type="checkbox"
                                    checked={draft.printer.showLogo}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            printer: { ...prev.printer, showLogo: e.target.checked },
                                        }))
                                    }
                                    className="h-4 w-4 rounded accent-navy"
                                />
                                <span>Print Shop Logo</span>
                            </label>

                            <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-semibold text-navy">
                                <input
                                    type="checkbox"
                                    checked={draft.printer.showBarcode}
                                    onChange={(e) =>
                                        setDraft((prev) => ({
                                            ...prev,
                                            printer: { ...prev.printer, showBarcode: e.target.checked },
                                        }))
                                    }
                                    className="h-4 w-4 rounded accent-navy"
                                />
                                <span>Print Bill Barcode</span>
                            </label>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}
