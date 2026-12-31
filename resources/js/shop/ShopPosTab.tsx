import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import {
    Barcode,
    CheckCircle2,
    Loader2,
    Minus,
    Package,
    Plus,
    Printer,
    Receipt,
    RefreshCw,
    Search,
    Sliders,
    Trash2,
    User,
    X,
} from 'lucide-react';
import {
    matchesBarcode,
    playPosScanBeep,
} from './barcodeUtils';
import {
    buildReceiptPrintUrl,
    cleanBarcodeWithSettings,
    useDeviceSettings,
    useHardwareBarcodeScanner,
} from './deviceSettings';
import {
    PosProduct,
    PosSaleRecord,
    formatLkr,
    formatQty,
} from './types';

interface BillLine {
    lineKey: string;
    product: PosProduct;
    soldAsSubUnit: boolean;
    soldAsPack: boolean;
    unitLabel: string;
    quantity: number;
    unitPrice: number;
    discountPerItem: number;
}

function hasSubUnitOption(product: PosProduct): boolean {
    return (
        Boolean(product.allow_sub_unit_sale) &&
        Boolean(product.sub_unit_name) &&
        Number(product.sub_units_per_unit || 1) > 1
    );
}

function hasPackOption(product: PosProduct): boolean {
    return (
        Boolean(product.allow_pack_sale) &&
        Boolean(product.pack_name) &&
        Number(product.units_per_pack || 1) > 1
    );
}

function isKgOrLitreProduct(product: PosProduct): 'kg' | 'l' | null {
    const base = (product.base_unit_label || '').trim().toLowerCase();
    if (base === 'kg') return 'kg';
    if (base === 'l' || base === 'litre' || base === 'liter') return 'l';
    return null;
}

interface ShopPosTabProps {
    loading: boolean;
    products: PosProduct[];
    onRefreshProducts: () => Promise<void>;
    onSaleCompleted: () => Promise<void>;
    onOpenDeviceManagement?: () => void;
    showToast: (type: 'success' | 'error', text: string) => void;
}

export function ShopPosTab({
    loading,
    products,
    onRefreshProducts,
    onSaleCompleted,
    onOpenDeviceManagement,
    showToast,
}: ShopPosTabProps) {
    const [deviceSettings] = useDeviceSettings();
    const searchRef = useRef<HTMLInputElement>(null);
    const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
    const noEnterTimerRef = useRef<number | null>(null);
    const [query, setQuery] = useState('');
    const [lines, setLines] = useState<BillLine[]>([]);
    const linesRef = useRef<BillLine[]>([]);
    linesRef.current = lines;
    const [lastScanBadge, setLastScanBadge] = useState<string | null>(null);

    const [customerName, setCustomerName] = useState('');
    const [customerPhone, setCustomerPhone] = useState('');
    const [paymentMethod, setPaymentMethod] = useState<'cash' | 'card' | 'bank_transfer' | 'credit'>('cash');
    const [billDiscount, setBillDiscount] = useState('0');
    const [amountTendered, setAmountTendered] = useState('');
    const [notes, setNotes] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const [completedSale, setCompletedSale] = useState<PosSaleRecord | null>(null);

    // Auto-focus POS barcode search bar on tab mount when enabled in Device Management
    useEffect(() => {
        if (deviceSettings.scanner.enabled && deviceSettings.scanner.autoFocusPosInput) {
            const t = window.setTimeout(() => searchRef.current?.focus(), 80);
            return () => window.clearTimeout(t);
        }
    }, [deviceSettings.scanner.enabled, deviceSettings.scanner.autoFocusPosInput]);

    const filteredProducts = useMemo(() => {
        const q = query.trim().toLowerCase();
        const cleanedQ = cleanBarcodeWithSettings(query, deviceSettings);
        if (!q) return products;
        return products.filter(
            (p) =>
                p.name.toLowerCase().includes(q) ||
                (p.product_code || '').toLowerCase().includes(q) ||
                (p.barcode || '').toLowerCase().includes(q) ||
                (cleanedQ.length >= 4 && matchesBarcode(p.barcode, cleanedQ)) ||
                (p.brand_name || '').toLowerCase().includes(q)
        );
    }, [products, query, deviceSettings]);

    const getProductBaseUsedInBill = (
        productId: number,
        excludeLineKey?: string,
        sourceLines: BillLine[] = linesRef.current
    ): number => {
        let used = 0;
        for (const l of sourceLines) {
            if (l.product.id !== productId || l.lineKey === excludeLineKey) continue;
            if (l.soldAsPack) {
                const packRatio = Math.max(1, Number(l.product.units_per_pack || 1));
                used += l.quantity * packRatio;
            } else if (l.soldAsSubUnit) {
                const ratio = Math.max(1, Number(l.product.sub_units_per_unit || 1));
                used += l.quantity / ratio;
            } else {
                used += l.quantity;
            }
        }
        return used;
    };

    const addProductToBill = useCallback(
        (product: PosProduct, soldAsSubUnit = false, soldAsPack = false): boolean => {
            if (product.stock_quantity <= 0) {
                showToast('error', `${product.name} is currently out of stock.`);
                return false;
            }

            const usePack = soldAsPack && hasPackOption(product);
            const useSub = !usePack && soldAsSubUnit && hasSubUnitOption(product);
            const lineKey = `${product.id}:${usePack ? 'pack' : useSub ? 'sub' : 'main'}`;
            const packRatio = usePack ? Math.max(1, Number(product.units_per_pack || 1)) : 1;
            const subRatio = useSub ? Math.max(1, Number(product.sub_units_per_unit || 1)) : 1;
            const unitLabel = usePack
                ? product.pack_name || 'Box'
                : useSub
                  ? product.sub_unit_name || 'Sub'
                  : product.base_unit_label || 'Unit';
            const stepBase = usePack ? packRatio : 1 / subRatio;

            // Validate against live linesRef so rapid back-to-back scans never read stale state
            const currentBaseUsed = getProductBaseUsedInBill(product.id, undefined, linesRef.current);
            if (currentBaseUsed + stepBase > product.stock_quantity + 0.0005) {
                showToast(
                    'error',
                    `Only ${product.stock_breakdown || formatQty(product.stock_quantity)} of ${product.name} available.`
                );
                return false;
            }

            const basePrice =
                product.retail_price > 0 ? product.retail_price : product.last_buying_cost;

            const defaultPrice = usePack
                ? Number(product.pack_retail_price || 0) > 0
                    ? Number(product.pack_retail_price)
                    : Math.round(basePrice * packRatio * 100) / 100
                : useSub
                  ? Number(product.sub_unit_retail_price || 0) > 0
                      ? Number(product.sub_unit_retail_price)
                      : Math.round((basePrice / subRatio) * 100) / 100
                  : basePrice;

            const defaultDiscPerItem = Math.min(
                defaultPrice,
                Math.max(
                    0,
                    Number(
                        usePack
                            ? product.pack_discount || 0
                            : useSub
                              ? product.sub_unit_discount || 0
                              : product.discount_per_item || 0
                    )
                )
            );

            setLines((prev) => {
                const existing = prev.find((l) => l.lineKey === lineKey);
                const next = existing
                    ? prev.map((l) =>
                          l.lineKey === lineKey ? { ...l, quantity: l.quantity + 1 } : l
                      )
                    : [
                          ...prev,
                          {
                              lineKey,
                              product,
                              soldAsSubUnit: useSub,
                              soldAsPack: usePack,
                              unitLabel,
                              quantity: 1,
                              unitPrice: defaultPrice,
                              discountPerItem: defaultDiscPerItem,
                          },
                      ];
                linesRef.current = next;
                return next;
            });

            return true;
        },
        [showToast]
    );

    const triggerScanBeep = useCallback(
        (success: boolean) => {
            if (!deviceSettings.scanner.beepEnabled) return;
            playPosScanBeep(success, deviceSettings.scanner.beepVolume);
        },
        [deviceSettings.scanner.beepEnabled, deviceSettings.scanner.beepVolume]
    );

    const processScannedCode = useCallback(
        (rawInput: string, allowSinglePartial = false, notifyNotFound = false): boolean => {
            const cleaned = cleanBarcodeWithSettings(rawInput, deviceSettings);
            if (!cleaned) return false;

            const now = Date.now();
            const dedupeMs = Math.max(0, Number(deviceSettings.scanner.dedupeWindowMs ?? 220));
            // Guard against duplicate Enter + No-Enter timer or hardware double-trigger
            if (
                dedupeMs > 0 &&
                lastScanRef.current.code === cleaned.toLowerCase() &&
                now - lastScanRef.current.at < dedupeMs
            ) {
                setQuery('');
                return true;
            }

            const qLower = cleaned.toLowerCase();

            // Priority 1: Universal barcode match (spaces, AIM prefixes, GS1-128, UPC-A <-> EAN-13)
            // or exact Shop Product Code match (e.g. SHP-0001)
            const exact = products.find(
                (p) =>
                    matchesBarcode(p.barcode, cleaned) ||
                    (p.product_code && p.product_code.trim().toLowerCase() === qLower)
            );

            if (exact) {
                lastScanRef.current = { code: qLower, at: now };
                const added = addProductToBill(exact);
                triggerScanBeep(added);
                if (added) {
                    setLastScanBadge(`${exact.name} (${cleaned})`);
                }
                setQuery('');
                if (deviceSettings.scanner.autoFocusPosInput) {
                    searchRef.current?.focus();
                }
                return true;
            }

            // Priority 2: On explicit Enter/Tab, if only 1 filtered product matches, add it directly
            if (allowSinglePartial) {
                const rawLower = rawInput.trim().toLowerCase();
                const partial = products.filter(
                    (p) =>
                        p.name.toLowerCase().includes(rawLower) ||
                        (p.product_code || '').toLowerCase().includes(rawLower) ||
                        (p.barcode || '').toLowerCase().includes(rawLower) ||
                        (p.brand_name || '').toLowerCase().includes(rawLower)
                );
                if (partial.length === 1) {
                    lastScanRef.current = { code: qLower, at: now };
                    const added = addProductToBill(partial[0]);
                    triggerScanBeep(added);
                    if (added) {
                        setLastScanBadge(`${partial[0].name}`);
                    }
                    setQuery('');
                    if (deviceSettings.scanner.autoFocusPosInput) {
                        searchRef.current?.focus();
                    }
                    return true;
                }
            }

            if (allowSinglePartial || notifyNotFound) {
                triggerScanBeep(false);
                showToast('error', `No product matched barcode "${cleaned}".`);
                setQuery('');
                if (deviceSettings.scanner.autoFocusPosInput) {
                    searchRef.current?.focus();
                }
            }

            return false;
        },
        [products, deviceSettings, addProductToBill, triggerScanBeep, showToast]
    );

    const handleScanEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
        // Support Enter, NumpadEnter, Tab, AND Ctrl+J (LF terminator used by some USB/RS232 scanners)
        const isCtrlJ = e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'j';
        const isEnter = e.key === 'Enter' || e.code === 'NumpadEnter' || isCtrlJ;
        const isTab = e.key === 'Tab';
        if (!isEnter && !isTab) return;

        // Read LIVE DOM value so React state batching NEVER drops the last 1-3 scanned digits!
        const liveVal = e.currentTarget.value;
        const cleaned = cleanBarcodeWithSettings(liveVal, deviceSettings);
        if (!cleaned) return;

        e.preventDefault();
        if (noEnterTimerRef.current !== null) {
            window.clearTimeout(noEnterTimerRef.current);
            noEnterTimerRef.current = null;
        }
        processScannedCode(liveVal, isEnter, true);
    };

    const handleScanPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
        const pasted = e.clipboardData.getData('text');
        const cleaned = cleanBarcodeWithSettings(pasted, deviceSettings);
        if (cleaned.length >= Math.max(4, deviceSettings.scanner.minBarcodeLength || 4)) {
            const matched = products.find(
                (p) =>
                    matchesBarcode(p.barcode, cleaned) ||
                    (p.product_code && p.product_code.trim().toLowerCase() === cleaned.toLowerCase())
            );
            if (matched) {
                e.preventDefault();
                processScannedCode(pasted, false, false);
            }
        }
    };

    // Support NO-ENTER scanners inside the search bar (including 6-digit barcodes like 113859)
    useEffect(() => {
        if (!deviceSettings.scanner.enabled) return;
        const suffixMode = deviceSettings.scanner.suffixMode || 'auto';
        if (suffixMode === 'enter' || suffixMode === 'tab') return;

        const cleaned = cleanBarcodeWithSettings(query, deviceSettings);
        const minLen = Math.max(4, deviceSettings.scanner.minBarcodeLength || 4);
        if (cleaned.length < minLen) return;

        const exactBarcodeMatch = products.find(
            (p) =>
                matchesBarcode(p.barcode, cleaned) ||
                (p.product_code && p.product_code.trim().toLowerCase() === cleaned.toLowerCase())
        );
        if (!exactBarcodeMatch) return;

        const settleMs = Math.max(140, Math.min(280, (deviceSettings.scanner.maxKeystrokeGapMs || 140) + 40));
        noEnterTimerRef.current = window.setTimeout(() => {
            noEnterTimerRef.current = null;
            processScannedCode(query, false, false);
        }, settleMs);

        return () => {
            if (noEnterTimerRef.current !== null) {
                window.clearTimeout(noEnterTimerRef.current);
                noEnterTimerRef.current = null;
            }
        };
    }, [query, products, deviceSettings, processScannedCode]);

    // Global Hands-Free Capture-Phase Hardware Barcode Scanner Listener
    // Persists across React re-renders and prevents focused buttons from stealing Enter keys!
    useHardwareBarcodeScanner({
        enabled: !completedSale,
        settings: deviceSettings,
        onScan: (rawCode) => {
            processScannedCode(rawCode, false, true);
        },
    });

    const updateLine = (
        lineKey: string,
        patch: Partial<Pick<BillLine, 'quantity' | 'unitPrice' | 'discountPerItem'>>
    ) => {
        setLines((prev) =>
            prev.map((line) => {
                if (line.lineKey !== lineKey) return line;
                const ratio = line.soldAsSubUnit
                    ? Math.max(1, Number(line.product.sub_units_per_unit || 1))
                    : 1;
                const otherBaseUsed = getProductBaseUsedInBill(
                    line.product.id,
                    line.lineKey,
                    prev
                );
                const remainingBase = Math.max(0, line.product.stock_quantity - otherBaseUsed);
                const maxAllowedQty = line.soldAsPack
                    ? Math.max(
                          1,
                          Math.floor(
                              (remainingBase + 0.0005) /
                                  Math.max(1, Number(line.product.units_per_pack || 1))
                          )
                      )
                    : Math.max(
                          0.001,
                          Math.round(remainingBase * ratio * 1000) / 1000
                      );

                const nextQty =
                    patch.quantity !== undefined
                        ? Math.max(0.001, Math.min(patch.quantity, maxAllowedQty))
                        : line.quantity;
                const nextPrice =
                    patch.unitPrice !== undefined ? Math.max(0, patch.unitPrice) : line.unitPrice;
                const nextDiscPerItem =
                    patch.discountPerItem !== undefined
                        ? Math.max(0, Math.min(patch.discountPerItem, nextPrice))
                        : Math.min(line.discountPerItem, nextPrice);

                return {
                    ...line,
                    quantity: nextQty,
                    unitPrice: nextPrice,
                    discountPerItem: nextDiscPerItem,
                };
            })
        );
    };

    const removeLine = (lineKey: string) => {
        setLines((prev) => prev.filter((l) => l.lineKey !== lineKey));
    };

    const totals = useMemo(() => {
        let subtotal = 0;
        let lineDiscounts = 0;
        let totalQty = 0;

        for (const l of lines) {
            const gross = l.quantity * l.unitPrice;
            const lineDisc = Math.min(gross, l.quantity * l.discountPerItem);
            subtotal += gross;
            lineDiscounts += lineDisc;
            totalQty += l.quantity;
        }

        const extraDisc = Math.max(0, Number(billDiscount || 0));
        const cappedExtra = Math.min(extraDisc, Math.max(0, subtotal - lineDiscounts));
        const totalDiscount = lineDiscounts + cappedExtra;
        const grandTotal = Math.max(0, subtotal - totalDiscount);
        const tendered =
            paymentMethod === 'cash'
                ? amountTendered !== ''
                    ? Math.max(0, Number(amountTendered))
                    : grandTotal
                : grandTotal;
        const change = paymentMethod === 'cash' ? Math.max(0, tendered - grandTotal) : 0;

        return {
            subtotal: Math.round(subtotal * 100) / 100,
            totalDiscount: Math.round(totalDiscount * 100) / 100,
            grandTotal: Math.round(grandTotal * 100) / 100,
            totalQty: Math.round(totalQty * 100) / 100,
            change: Math.round(change * 100) / 100,
            tendered: Math.round(tendered * 100) / 100,
        };
    }, [lines, billDiscount, paymentMethod, amountTendered]);

    const clearBill = () => {
        setLines([]);
        setCustomerName('');
        setCustomerPhone('');
        setPaymentMethod('cash');
        setBillDiscount('0');
        setAmountTendered('');
        setNotes('');
        searchRef.current?.focus();
    };

    const handleCompleteSale = async () => {
        if (lines.length === 0 || submitting) return;

        if (
            paymentMethod === 'cash' &&
            amountTendered !== '' &&
            Number(amountTendered) < totals.grandTotal
        ) {
            showToast('error', 'Cash tendered is less than the grand total.');
            return;
        }

        setSubmitting(true);
        try {
            const { data } = await axios.post('/shop/api/pos/sales', {
                customer_name: customerName.trim() || null,
                customer_phone: customerPhone.trim() || null,
                payment_method: paymentMethod,
                discount_amount: Math.max(0, Number(billDiscount || 0)),
                amount_tendered:
                    paymentMethod === 'cash' && amountTendered !== ''
                        ? Number(amountTendered)
                        : totals.grandTotal,
                notes: notes.trim() || null,
                items: lines.map((l) => ({
                    shop_product_id: l.product.id,
                    sold_as_sub_unit: l.soldAsSubUnit,
                    sold_as_pack: l.soldAsPack,
                    quantity: l.quantity,
                    unit_price: l.unitPrice,
                    discount_amount: Math.round(l.discountPerItem * l.quantity * 100) / 100,
                })),
            });

            if (data?.ok && data.sale) {
                setCompletedSale(data.sale);
                clearBill();
                showToast('success', data.message || 'POS bill completed!');
                if (deviceSettings.printer.enabled && deviceSettings.printer.autoPrintAfterSale) {
                    const autoUrl = buildReceiptPrintUrl(data.sale.receipt_url, deviceSettings);
                    window.open(autoUrl, '_blank', 'noopener,noreferrer');
                }
                await onSaleCompleted();
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                showToast(
                    'error',
                    error.response?.data?.message || 'Could not complete POS sale.'
                );
            }
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="font-heading text-2xl font-extrabold text-navy sm:text-3xl">
                        POS Counter Billing
                    </h1>
                    <p className="mt-0.5 text-sm text-navy/65">
                        Scan a barcode, type a Shop Product Code, or search by name. Selling prices load automatically and can be adjusted per bill.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    {onOpenDeviceManagement && (
                        <button
                            type="button"
                            onClick={onOpenDeviceManagement}
                            className="inline-flex items-center gap-1.5 rounded-xl border border-navy/15 bg-white px-3 py-2 font-heading text-xs font-bold text-navy shadow-xs hover:border-honey"
                            title="Configure Barcode Reader & Printer"
                        >
                            <span
                                className={`h-2 w-2 rounded-full ${
                                    deviceSettings.scanner.enabled ? 'bg-emerald-500' : 'bg-rose-400'
                                }`}
                            />
                            <Sliders className="h-3.5 w-3.5 text-honey-dark" />
                            <span>
                                {deviceSettings.scanner.enabled ? 'Scanner Ready' : 'Scanner Off'}
                            </span>
                        </button>
                    )}
                    <button
                        type="button"
                        onClick={() => onRefreshProducts()}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-navy/15 bg-white px-3.5 py-2 font-heading text-xs font-bold text-navy shadow-xs hover:border-honey"
                    >
                        <RefreshCw className={`h-3.5 w-3.5 text-honey-dark ${loading ? 'animate-spin' : ''}`} />
                        <span>Refresh Stock</span>
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12 items-start">
                {/* LEFT: Scanner & Product Picker (7 cols) */}
                <div className="xl:col-span-7 space-y-4">
                    {/* Barcode / Code / Name Scanner Input */}
                    <div className="rounded-2xl border-2 border-navy/15 bg-white p-3.5 shadow-xs focus-within:border-honey">
                        <div className="relative flex items-center gap-2">
                            <Barcode className="h-5 w-5 shrink-0 text-honey-dark" />
                            <input
                                ref={searchRef}
                                type="text"
                                autoComplete="off"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                onKeyDown={handleScanEnter}
                                onPaste={handleScanPaste}
                                placeholder="Scan any barcode (hands-free or here), type SHP-0001, or search product..."
                                className="w-full bg-transparent py-1 text-sm font-medium text-navy outline-none placeholder:text-navy/45"
                            />
                            {lastScanBadge && !query && (
                                <span className="hidden sm:inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[10.5px] font-bold text-emerald-700">
                                    <CheckCircle2 className="h-3 w-3" />
                                    <span className="max-w-[160px] truncate">{lastScanBadge}</span>
                                </span>
                            )}
                            {query && (
                                <button
                                    type="button"
                                    onClick={() => setQuery('')}
                                    className="rounded-lg p-1 text-navy/45 hover:bg-light-grey hover:text-navy"
                                >
                                    <X className="h-4 w-4" />
                                </button>
                            )}
                        </div>
                    </div>

                    {loading ? (
                        <div className="flex justify-center py-16">
                            <Loader2 className="h-6 w-6 animate-spin text-honey-dark" />
                        </div>
                    ) : filteredProducts.length === 0 ? (
                        <div className="rounded-2xl border border-navy/10 bg-white p-10 text-center text-sm text-navy/60">
                            <Search className="mx-auto h-9 w-9 text-navy/25 mb-2" />
                            No shop stock products found. Deliver wholesale orders first or clear your search.
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                            {filteredProducts.map((product) => {
                                const outOfStock = product.stock_quantity <= 0;
                                const subEnabled = hasSubUnitOption(product);
                                const packEnabled = !subEnabled && hasPackOption(product);
                                const dualOption = subEnabled || packEnabled;
                                const mainInBill = lines.find(
                                    (l) => l.lineKey === `${product.id}:main`
                                );
                                const subInBill = lines.find(
                                    (l) => l.lineKey === `${product.id}:sub`
                                );
                                const packInBill = lines.find(
                                    (l) => l.lineKey === `${product.id}:pack`
                                );
                                const anyInBill = Boolean(mainInBill || subInBill || packInBill);
                                const priceDisplay =
                                    product.retail_price > 0
                                        ? product.retail_price
                                        : product.last_buying_cost;
                                const packUnits = Math.max(1, Number(product.units_per_pack || 1));
                                const packPriceDisplay =
                                    Number(product.pack_retail_price || 0) > 0
                                        ? Number(product.pack_retail_price)
                                        : Math.round(priceDisplay * packUnits * 100) / 100;
                                const canSellPack =
                                    !outOfStock && product.stock_quantity + 0.0005 >= packUnits;
                                const baseLabel = product.base_unit_label || 'Unit';

                                return (
                                    <div
                                        key={product.id}
                                        className={`group flex flex-col justify-between rounded-2xl border bg-white p-3.5 text-left shadow-xs transition ${
                                            anyInBill
                                                ? 'border-honey ring-2 ring-honey/35'
                                                : 'border-navy/10 hover:border-honey hover:shadow-md'
                                        } ${outOfStock ? 'opacity-50' : ''}`}
                                    >
                                        <div
                                            onClick={() => !outOfStock && addProductToBill(product, false)}
                                            className={outOfStock ? 'cursor-not-allowed' : 'cursor-pointer'}
                                        >
                                            <div className="flex items-start justify-between gap-2">
                                                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F4F7F9] p-1">
                                                    {product.image ? (
                                                        <img
                                                            src={product.image}
                                                            alt={product.name}
                                                            className="max-h-full max-w-full object-contain"
                                                        />
                                                    ) : (
                                                        <Package className="h-5 w-5 text-navy/25" />
                                                    )}
                                                </div>
                                                <span
                                                    className={`rounded-full px-2 py-0.5 text-[10px] font-bold text-right ${
                                                        outOfStock
                                                            ? 'bg-rose-50 text-rose-700'
                                                            : product.stock_quantity <= product.low_stock_alert
                                                              ? 'bg-amber-50 text-amber-800'
                                                              : 'bg-emerald-50 text-emerald-700'
                                                    }`}
                                                >
                                                    {dualOption && product.stock_breakdown
                                                        ? product.stock_breakdown
                                                        : isKgOrLitreProduct(product)
                                                          ? `${formatQty(product.stock_quantity)} ${baseLabel}`
                                                          : `Qty: ${formatQty(product.stock_quantity)}`}
                                                </span>
                                            </div>

                                            <div className="mt-2.5 flex flex-wrap items-center gap-1">
                                                {product.product_code && (
                                                    <span className="rounded bg-navy px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-honey">
                                                        {product.product_code}
                                                    </span>
                                                )}
                                                {product.barcode && (
                                                    <span className="truncate font-mono text-[9.5px] text-navy/55">
                                                        {product.barcode}
                                                    </span>
                                                )}
                                            </div>

                                            <div className="mt-1 font-heading text-xs font-extrabold text-navy line-clamp-2 group-hover:text-navy-light">
                                                {product.name}
                                            </div>
                                        </div>

                                        <div className="mt-3 border-t border-light-grey pt-2 space-y-2">
                                            <div className="flex items-center justify-between gap-1">
                                                <div>
                                                    <div className="font-heading text-sm font-extrabold text-navy">
                                                        {formatLkr(priceDisplay)}
                                                        {(dualOption || isKgOrLitreProduct(product)) && (
                                                            <span className="text-[10px] font-normal text-navy/60">
                                                                {' '}/ {baseLabel}
                                                            </span>
                                                        )}
                                                    </div>
                                                    {subEnabled ? (
                                                        <div className="text-[10px] font-bold text-sky-700">
                                                            {formatLkr(product.sub_unit_retail_price ?? 0)} / {product.sub_unit_name}
                                                        </div>
                                                    ) : packEnabled ? (
                                                        <div className="text-[10px] font-bold text-amber-700">
                                                            {formatLkr(packPriceDisplay)} / {product.pack_name} ({formatQty(packUnits)})
                                                        </div>
                                                    ) : product.discount_per_item > 0 ? (
                                                        <div className="text-[9.5px] font-bold text-emerald-700">
                                                            -{formatLkr(product.discount_per_item)} disc/item
                                                        </div>
                                                    ) : product.retail_price <= 0 ? (
                                                        <div className="text-[9.5px] font-semibold text-amber-700">
                                                            Cost fallback (edit on bill)
                                                        </div>
                                                    ) : null}
                                                </div>

                                                {!dualOption && (
                                                    <button
                                                        type="button"
                                                        disabled={outOfStock}
                                                        onClick={() => addProductToBill(product, false, false)}
                                                        className="flex h-7 min-w-[28px] items-center justify-center rounded-lg bg-navy px-2 font-heading text-[11px] font-extrabold text-honey hover:bg-honey hover:text-navy-dark transition disabled:opacity-40"
                                                    >
                                                        {mainInBill ? `×${formatQty(mainInBill.quantity)}` : <Plus className="h-3.5 w-3.5" />}
                                                    </button>
                                                )}
                                            </div>

                                            {subEnabled && (
                                                <div className="grid grid-cols-2 gap-1.5">
                                                    <button
                                                        type="button"
                                                        disabled={outOfStock}
                                                        onClick={() => addProductToBill(product, false, false)}
                                                        className="rounded-lg bg-navy px-2 py-1.5 font-heading text-[10.5px] font-bold text-white hover:bg-navy-light disabled:opacity-40"
                                                    >
                                                        + {baseLabel}
                                                        {mainInBill ? ` (${formatQty(mainInBill.quantity)})` : ''}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={outOfStock}
                                                        onClick={() => addProductToBill(product, true, false)}
                                                        className="rounded-lg bg-honey px-2 py-1.5 font-heading text-[10.5px] font-extrabold text-navy-dark hover:bg-honey-light disabled:opacity-40"
                                                    >
                                                        + {product.sub_unit_name}
                                                        {subInBill ? ` (${formatQty(subInBill.quantity)})` : ''}
                                                    </button>
                                                </div>
                                            )}

                                            {packEnabled && (
                                                <div className="grid grid-cols-2 gap-1.5">
                                                    <button
                                                        type="button"
                                                        disabled={outOfStock}
                                                        onClick={() => addProductToBill(product, false, false)}
                                                        className="rounded-lg bg-navy px-2 py-1.5 font-heading text-[10.5px] font-bold text-white hover:bg-navy-light disabled:opacity-40"
                                                    >
                                                        + {baseLabel}
                                                        {mainInBill ? ` (${formatQty(mainInBill.quantity)})` : ''}
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={!canSellPack}
                                                        onClick={() => addProductToBill(product, false, true)}
                                                        className="rounded-lg bg-honey px-2 py-1.5 font-heading text-[10.5px] font-extrabold text-navy-dark hover:bg-honey-light disabled:opacity-40"
                                                    >
                                                        + {product.pack_name}
                                                        {packInBill ? ` (${formatQty(packInBill.quantity)})` : ''}
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>

                {/* RIGHT: Active Customer Bill Panel (5 cols) */}
                <div className="xl:col-span-5 overflow-hidden rounded-2xl border border-navy/15 bg-white shadow-sm sticky top-20">
                    <div className="flex items-center justify-between bg-navy px-4 py-3.5 text-white">
                        <div className="flex items-center gap-2">
                            <Receipt className="h-4 w-4 text-honey" />
                            <h2 className="font-heading text-sm font-extrabold">
                                Current Customer Bill ({lines.length})
                            </h2>
                        </div>
                        {lines.length > 0 && (
                            <button
                                type="button"
                                onClick={clearBill}
                                className="rounded-lg bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-light-grey hover:bg-rose-500/80 hover:text-white"
                            >
                                Clear Bill
                            </button>
                        )}
                    </div>

                    {/* Bill Items */}
                    <div className="max-h-[340px] overflow-y-auto divide-y divide-light-grey px-4">
                        {lines.length === 0 ? (
                            <div className="py-12 text-center text-xs text-navy/55">
                                Scan or click products on the left to start billing a customer.
                            </div>
                        ) : (
                            lines.map((line) => {
                                const lineDiscountTotal = Math.min(
                                    line.quantity * line.unitPrice,
                                    line.quantity * line.discountPerItem
                                );
                                const lineTotal = Math.max(
                                    0,
                                    line.quantity * line.unitPrice - lineDiscountTotal
                                );
                                const weightType = !line.soldAsSubUnit
                                    ? isKgOrLitreProduct(line.product)
                                    : null;
                                const isDefaultUnit =
                                    !line.soldAsSubUnit &&
                                    line.unitLabel.trim().toLowerCase() === 'unit';
                                return (
                                    <div key={line.lineKey} className="py-3 space-y-2">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <div className="flex items-center gap-1.5">
                                                    <span className="font-heading text-xs font-extrabold text-navy truncate">
                                                        {line.product.name}
                                                    </span>
                                                    {!isDefaultUnit && (
                                                        <span
                                                            className={`shrink-0 rounded px-1.5 py-0.5 font-heading text-[9.5px] font-extrabold uppercase ${
                                                                line.soldAsSubUnit
                                                                    ? 'bg-honey text-navy-dark'
                                                                    : 'bg-navy/10 text-navy'
                                                            }`}
                                                        >
                                                            {line.unitLabel}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-[10px] text-navy/55">
                                                    {line.product.product_code ? `${line.product.product_code} • ` : ''}
                                                    Shelf: {line.product.stock_breakdown || formatQty(line.product.stock_quantity)}
                                                </div>
                                            </div>
                                            <button
                                                type="button"
                                                onClick={() => removeLine(line.lineKey)}
                                                className="text-rose-500 hover:text-rose-700"
                                                aria-label="Remove line"
                                            >
                                                <Trash2 className="h-3.5 w-3.5" />
                                            </button>
                                        </div>

                                        {/* Quick-Weight Chips for Bulk kg / L products */}
                                        {weightType && (
                                            <div className="flex flex-wrap gap-1">
                                                {(
                                                    weightType === 'kg'
                                                        ? [
                                                              [0.1, '100g'],
                                                              [0.25, '250g'],
                                                              [0.5, '500g'],
                                                              [1, '1kg'],
                                                              [2, '2kg'],
                                                          ]
                                                        : [
                                                              [0.1, '100ml'],
                                                              [0.25, '250ml'],
                                                              [0.5, '500ml'],
                                                              [1, '1L'],
                                                          ]
                                                ).map(([val, lbl]) => (
                                                    <button
                                                        key={lbl as string}
                                                        type="button"
                                                        onClick={() =>
                                                            updateLine(line.lineKey, {
                                                                quantity: val as number,
                                                            })
                                                        }
                                                        className={`rounded-md border px-2 py-0.5 text-[10px] font-bold transition ${
                                                            Math.abs(line.quantity - (val as number)) < 0.001
                                                                ? 'border-navy bg-navy text-honey'
                                                                : 'border-navy/15 bg-white text-navy hover:border-honey'
                                                        }`}
                                                    >
                                                        {lbl}
                                                    </button>
                                                ))}
                                            </div>
                                        )}

                                        <div className="grid grid-cols-12 gap-1.5 items-end">
                                            {/* Qty Stepper */}
                                            <div className="col-span-3">
                                                <label className="mb-0.5 block text-[9.5px] font-bold uppercase text-navy/60">
                                                    {isDefaultUnit ? 'Qty' : `Qty (${line.unitLabel})`}
                                                </label>
                                                <div className="flex items-center overflow-hidden rounded-lg border border-navy/15 bg-[#FAFBFD]">
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            line.quantity <= 1
                                                                ? removeLine(line.lineKey)
                                                                : updateLine(line.lineKey, {
                                                                      quantity: line.quantity - 1,
                                                                  })
                                                        }
                                                        className="flex h-7 w-5 shrink-0 items-center justify-center text-navy hover:bg-honey/40"
                                                    >
                                                        <Minus className="h-3 w-3" />
                                                    </button>
                                                    <input
                                                        type="number"
                                                        min="0.001"
                                                        step="any"
                                                        value={line.quantity}
                                                        onChange={(e) =>
                                                            updateLine(line.lineKey, {
                                                                quantity: Number(e.target.value || 1),
                                                            })
                                                        }
                                                        className="h-7 w-full min-w-0 bg-transparent text-center font-heading text-xs font-bold text-navy outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={() =>
                                                            updateLine(line.lineKey, {
                                                                quantity: line.quantity + 1,
                                                            })
                                                        }
                                                        className="flex h-7 w-5 shrink-0 items-center justify-center text-navy hover:bg-honey/40"
                                                    >
                                                        <Plus className="h-3 w-3" />
                                                    </button>
                                                </div>
                                            </div>

                                            {/* Editable Selling Price */}
                                            <div className="col-span-3">
                                                <label className="mb-0.5 block text-[9.5px] font-bold uppercase text-honey-dark">
                                                    Price (LKR)
                                                </label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    value={line.unitPrice}
                                                    onChange={(e) =>
                                                        updateLine(line.lineKey, {
                                                            unitPrice: Number(e.target.value || 0),
                                                        })
                                                    }
                                                    className="h-7 w-full rounded-lg border border-honey/70 bg-amber-50/40 px-1.5 text-right font-heading text-xs font-bold text-navy outline-none focus:border-navy"
                                                />
                                            </div>

                                            {/* Editable Discount per Item */}
                                            <div className="col-span-3">
                                                <label className="mb-0.5 block text-[9.5px] font-bold uppercase text-emerald-700">
                                                    {isDefaultUnit ? 'Disc / Item' : `Disc / ${line.unitLabel}`}
                                                </label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    max={line.unitPrice}
                                                    value={line.discountPerItem}
                                                    onChange={(e) =>
                                                        updateLine(line.lineKey, {
                                                            discountPerItem: Number(e.target.value || 0),
                                                        })
                                                    }
                                                    placeholder="0"
                                                    className="h-7 w-full rounded-lg border border-emerald-300 bg-emerald-50/40 px-1.5 text-right font-heading text-xs font-bold text-emerald-800 outline-none focus:border-navy"
                                                />
                                            </div>

                                            {/* Line Total */}
                                            <div className="col-span-3 text-right">
                                                <label className="mb-0.5 block text-[9.5px] font-bold uppercase text-navy/60">
                                                    Line Total
                                                </label>
                                                <div className="h-7 flex items-center justify-end font-heading text-xs font-extrabold text-navy">
                                                    {formatLkr(lineTotal)}
                                                </div>
                                            </div>
                                        </div>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    {/* Customer + Payment + Totals Footer */}
                    <div className="border-t border-light-grey bg-[#F8FAFC] p-4 space-y-3">
                        {/* Optional Walk-in Customer */}
                        <div className="grid grid-cols-2 gap-2">
                            <div className="relative">
                                <User className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-navy/40" />
                                <input
                                    type="text"
                                    value={customerName}
                                    onChange={(e) => setCustomerName(e.target.value)}
                                    placeholder="Customer name (optional)"
                                    className="w-full rounded-xl border border-navy/15 bg-white py-1.5 pl-8 pr-2.5 text-xs text-navy outline-none focus:border-honey"
                                />
                            </div>
                            <input
                                type="tel"
                                value={customerPhone}
                                onChange={(e) => setCustomerPhone(e.target.value)}
                                placeholder="Phone (optional)"
                                className="w-full rounded-xl border border-navy/15 bg-white px-2.5 py-1.5 text-xs text-navy outline-none focus:border-honey"
                            />
                        </div>

                        {/* Payment Method */}
                        <div className="grid grid-cols-4 gap-1.5">
                            {(
                                [
                                    ['cash', 'Cash'],
                                    ['card', 'Card'],
                                    ['bank_transfer', 'Bank/QR'],
                                    ['credit', 'Credit'],
                                ] as const
                            ).map(([method, label]) => (
                                <button
                                    key={method}
                                    type="button"
                                    onClick={() => setPaymentMethod(method)}
                                    className={`rounded-xl border py-1.5 font-heading text-[11px] font-bold transition ${
                                        paymentMethod === method
                                            ? 'border-navy bg-navy text-honey'
                                            : 'border-navy/15 bg-white text-navy hover:border-honey'
                                    }`}
                                >
                                    {label}
                                </button>
                            ))}
                        </div>

                        {/* Discount & Cash Tendered */}
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className="mb-0.5 block text-[10px] font-bold uppercase text-navy/65">
                                    Bill Discount (LKR)
                                </label>
                                <input
                                    type="number"
                                    min="0"
                                    step="0.01"
                                    value={billDiscount}
                                    onChange={(e) => setBillDiscount(e.target.value)}
                                    className="w-full rounded-xl border border-navy/15 bg-white px-3 py-1.5 text-xs font-bold text-navy outline-none focus:border-honey"
                                />
                            </div>
                            {paymentMethod === 'cash' ? (
                                <div>
                                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-navy/65">
                                        Cash Given (LKR)
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={amountTendered}
                                        onChange={(e) => setAmountTendered(e.target.value)}
                                        placeholder={String(totals.grandTotal)}
                                        className="w-full rounded-xl border border-navy/15 bg-white px-3 py-1.5 text-xs font-bold text-navy outline-none focus:border-honey"
                                    />
                                </div>
                            ) : (
                                <div>
                                    <label className="mb-0.5 block text-[10px] font-bold uppercase text-navy/65">
                                        Bill Note
                                    </label>
                                    <input
                                        type="text"
                                        value={notes}
                                        onChange={(e) => setNotes(e.target.value)}
                                        placeholder="Optional reference..."
                                        className="w-full rounded-xl border border-navy/15 bg-white px-3 py-1.5 text-xs text-navy outline-none focus:border-honey"
                                    />
                                </div>
                            )}
                        </div>

                        {/* Quick Cash Buttons */}
                        {paymentMethod === 'cash' && totals.grandTotal > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                                {[totals.grandTotal, 500, 1000, 2000, 5000].map((amt, i) => (
                                    <button
                                        key={`${amt}-${i}`}
                                        type="button"
                                        onClick={() => setAmountTendered(String(amt))}
                                        className="rounded-lg border border-navy/15 bg-white px-2.5 py-1 text-[10.5px] font-bold text-navy hover:border-honey hover:bg-amber-50"
                                    >
                                        {i === 0 ? 'Exact' : `LKR ${amt.toLocaleString()}`}
                                    </button>
                                ))}
                            </div>
                        )}

                        {/* Totals Summary */}
                        <div className="rounded-xl bg-navy p-3.5 text-white space-y-1">
                            <div className="flex justify-between text-[11px] text-light-grey/80">
                                <span>Subtotal ({formatQty(totals.totalQty)} units)</span>
                                <span>{formatLkr(totals.subtotal)}</span>
                            </div>
                            {totals.totalDiscount > 0 && (
                                <div className="flex justify-between text-[11px] text-emerald-300">
                                    <span>Discount</span>
                                    <span>- {formatLkr(totals.totalDiscount)}</span>
                                </div>
                            )}
                            <div className="flex items-center justify-between border-t border-white/15 pt-1.5 font-heading text-lg font-extrabold">
                                <span>GRAND TOTAL</span>
                                <span className="text-honey">{formatLkr(totals.grandTotal)}</span>
                            </div>
                            {paymentMethod === 'cash' && (
                                <div className="flex justify-between text-xs font-semibold text-emerald-300">
                                    <span>Balance / Change</span>
                                    <span>{formatLkr(totals.change)}</span>
                                </div>
                            )}
                        </div>

                        <button
                            type="button"
                            disabled={lines.length === 0 || submitting}
                            onClick={handleCompleteSale}
                            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-honey px-4 py-3 font-heading text-sm font-extrabold text-navy-dark shadow-sm transition hover:bg-honey-light disabled:cursor-not-allowed disabled:opacity-45"
                        >
                            {submitting ? (
                                <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                                <CheckCircle2 className="h-4 w-4" />
                            )}
                            <span>Complete Sale &amp; Generate Bill</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* ==================== COMPLETED BILL & BARCODE RECEIPT MODAL ==================== */}
            {completedSale && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div
                        className="fixed inset-0 bg-navy-dark/65 backdrop-blur-xs"
                        onClick={() => setCompletedSale(null)}
                    />
                    <div className="relative z-50 w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
                        <div className="bg-navy px-5 py-4 text-white flex items-center justify-between">
                            <div className="flex items-center gap-2">
                                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                                <div>
                                    <h3 className="font-heading text-base font-extrabold">
                                        Bill Generated!
                                    </h3>
                                    <p className="text-xs text-honey">{completedSale.bill_number}</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={() => setCompletedSale(null)}
                                className="rounded-lg p-1 text-white/80 hover:bg-white/10"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#F4F7F9] p-3.5 text-center">
                                <div>
                                    <div className="text-[10px] font-bold uppercase text-navy/60">
                                        Bill Total
                                    </div>
                                    <div className="font-heading text-lg font-extrabold text-navy">
                                        {formatLkr(completedSale.total_amount)}
                                    </div>
                                </div>
                                <div>
                                    <div className="text-[10px] font-bold uppercase text-navy/60">
                                        {completedSale.payment_method === 'cash'
                                            ? 'Balance / Change'
                                            : 'Payment Method'}
                                    </div>
                                    <div className="font-heading text-lg font-extrabold text-emerald-700">
                                        {completedSale.payment_method === 'cash'
                                            ? formatLkr(completedSale.change_amount)
                                            : completedSale.payment_method.replace('_', ' ').toUpperCase()}
                                    </div>
                                </div>
                            </div>

                            {completedSale.barcode_svg && (
                                <div className="rounded-xl border border-navy/10 bg-[#FAFBFD] p-3 text-center">
                                    <div
                                        className="mx-auto max-w-[260px]"
                                        dangerouslySetInnerHTML={{ __html: completedSale.barcode_svg }}
                                    />
                                    <div className="mt-1 font-mono text-xs font-bold tracking-widest text-navy">
                                        {completedSale.bill_number}
                                    </div>
                                </div>
                            )}

                            <div className="grid grid-cols-2 gap-2.5">
                                <a
                                    href={buildReceiptPrintUrl(
                                        completedSale.receipt_url,
                                        deviceSettings,
                                        deviceSettings.printer.paperFormat === '58mm' ? '58mm' : '80mm'
                                    )}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-navy px-3.5 py-2.5 font-heading text-xs font-bold text-white hover:bg-navy-light"
                                >
                                    <Printer className="h-4 w-4 text-honey" />
                                    <span>
                                        Print {deviceSettings.printer.paperFormat === '58mm' ? '58mm' : '80mm'} Bill
                                    </span>
                                </a>
                                <a
                                    href={buildReceiptPrintUrl(
                                        completedSale.receipt_url,
                                        deviceSettings,
                                        'a4'
                                    )}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-honey px-3.5 py-2.5 font-heading text-xs font-extrabold text-navy-dark hover:bg-honey-light"
                                >
                                    <Printer className="h-4 w-4" />
                                    <span>Print A4 Invoice</span>
                                </a>
                            </div>

                            <button
                                type="button"
                                onClick={() => setCompletedSale(null)}
                                className="w-full rounded-xl border border-navy/15 py-2 font-heading text-xs font-bold text-navy hover:bg-light-grey"
                            >
                                Start Next Customer Bill
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
}
