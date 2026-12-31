import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import {
    AlertTriangle,
    ArrowDownRight,
    ArrowUpRight,
    Barcode,
    Boxes,
    ChevronDown,
    ChevronUp,
    Edit3,
    GitMerge,
    History,
    Layers,
    Loader2,
    Package,
    RefreshCw,
    Save,
    ShoppingBag,
    Tag,
    X,
} from 'lucide-react';
import {
    cleanBarcode,
    matchesBarcode,
    playPosScanBeep,
} from './barcodeUtils';
import {
    cleanBarcodeWithSettings,
    useDeviceSettings,
    useHardwareBarcodeScanner,
} from './deviceSettings';
import {
    ShopStockProduct,
    ShopStockSummary,
    formatLkr,
    formatQty,
} from './types';

interface ShopStockTabProps {
    loading: boolean;
    summary: ShopStockSummary | null;
    products: ShopStockProduct[];
    onRefresh: () => Promise<void>;
    onReorderFromDistributor: (distributorId: number, searchTerm: string) => void;
    showToast: (type: 'success' | 'error', text: string) => void;
}

type StockFilter = 'all' | 'low' | 'multi' | 'no_barcode';

export function ShopStockTab({
    loading,
    summary,
    products,
    onRefresh,
    onReorderFromDistributor,
    showToast,
}: ShopStockTabProps) {
    const [search, setSearch] = useState('');
    const [filter, setFilter] = useState<StockFilter>('all');
    const [expandedId, setExpandedId] = useState<number | null>(null);

    // Movement modal state
    const [moveProduct, setMoveProduct] = useState<ShopStockProduct | null>(null);
    const [moveType, setMoveType] = useState<'sale' | 'damage' | 'stock_in' | 'adjustment'>('sale');
    const [moveQty, setMoveQty] = useState('1');
    const [movePrice, setMovePrice] = useState('');
    const [moveNotes, setMoveNotes] = useState('');
    const [savingMove, setSavingMove] = useState(false);

    // Edit modal state
    const [editProduct, setEditProduct] = useState<ShopStockProduct | null>(null);
    const [editName, setEditName] = useState('');
    const [editProductCode, setEditProductCode] = useState('');
    const [editBarcode, setEditBarcode] = useState('');
    const [editBaseUnitLabel, setEditBaseUnitLabel] = useState('');
    const [editRetailPrice, setEditRetailPrice] = useState('0');
    const [editDiscountPerItem, setEditDiscountPerItem] = useState('0');
    const [editAllowSubUnit, setEditAllowSubUnit] = useState(false);
    const [editSubUnitName, setEditSubUnitName] = useState('');
    const [editSubUnitsPerUnit, setEditSubUnitsPerUnit] = useState('12');
    const [editSubUnitPrice, setEditSubUnitPrice] = useState('0');
    const [editSubUnitDiscount, setEditSubUnitDiscount] = useState('0');
    const [editAllowPack, setEditAllowPack] = useState(false);
    const [editPackName, setEditPackName] = useState('Box');
    const [editUnitsPerPack, setEditUnitsPerPack] = useState('30');
    const [editPackPrice, setEditPackPrice] = useState('0');
    const [editPackDiscount, setEditPackDiscount] = useState('0');
    const [editLowAlert, setEditLowAlert] = useState('5');
    const [editNotes, setEditNotes] = useState('');
    const [savingEdit, setSavingEdit] = useState(false);

    // Merge modal state
    const [mergeOpen, setMergeOpen] = useState(false);
    const [mergeSourceId, setMergeSourceId] = useState<string>('');
    const [mergeTargetId, setMergeTargetId] = useState<string>('');
    const [savingMerge, setSavingMerge] = useState(false);

    const [deviceSettings] = useDeviceSettings();
    const stockSearchRef = useRef<HTMLInputElement>(null);
    const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
    const noEnterTimerRef = useRef<number | null>(null);

    const filteredProducts = useMemo(() => {
        const q = search.trim().toLowerCase();
        const cleanedQ = cleanBarcodeWithSettings(search, deviceSettings);
        return products.filter((p) => {
            if (filter === 'low' && !p.is_low_stock) return false;
            if (filter === 'multi' && p.linked_distributors.length < 2) return false;
            if (filter === 'no_barcode' && p.barcode) return false;

            if (!q) return true;
            return (
                p.name.toLowerCase().includes(q) ||
                (p.product_code || '').toLowerCase().includes(q) ||
                (p.barcode || '').toLowerCase().includes(q) ||
                (cleanedQ.length >= 4 && matchesBarcode(p.barcode, cleanedQ)) ||
                (p.brand_name || '').toLowerCase().includes(q) ||
                (p.category_name || '').toLowerCase().includes(q) ||
                p.linked_distributors.some((d) =>
                    d.distributor_name.toLowerCase().includes(q)
                )
            );
        });
    }, [products, search, filter, deviceSettings]);

    const applyScannedStockBarcode = useCallback(
        (rawInput: string, notifyNotFound = false) => {
            const cleaned = cleanBarcodeWithSettings(rawInput, deviceSettings);
            if (!cleaned) return;

            const now = Date.now();
            const qLower = cleaned.toLowerCase();
            const dedupeMs = Math.max(0, Number(deviceSettings.scanner.dedupeWindowMs ?? 220));
            if (
                dedupeMs > 0 &&
                lastScanRef.current.code === qLower &&
                now - lastScanRef.current.at < dedupeMs
            ) {
                return;
            }

            const matched = products.find(
                (p) =>
                    matchesBarcode(p.barcode, cleaned) ||
                    (p.product_code && p.product_code.trim().toLowerCase() === qLower)
            );

            setFilter('all');
            setSearch(cleaned);

            if (matched) {
                lastScanRef.current = { code: qLower, at: now };
                setExpandedId(matched.id);
                if (deviceSettings.scanner.beepEnabled) {
                    playPosScanBeep(true, deviceSettings.scanner.beepVolume);
                }
                showToast('success', `Found "${matched.name}" in My Shop Stock.`);
            } else if (notifyNotFound) {
                if (deviceSettings.scanner.beepEnabled) {
                    playPosScanBeep(false, deviceSettings.scanner.beepVolume);
                }
                showToast('error', `No stock product matched barcode "${cleaned}".`);
            }
        },
        [products, deviceSettings, showToast]
    );

    const handleStockSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
        const isCtrlJ = e.ctrlKey && !e.altKey && !e.metaKey && e.key.toLowerCase() === 'j';
        const isEnter = e.key === 'Enter' || e.code === 'NumpadEnter' || isCtrlJ;
        const isTab = e.key === 'Tab';
        if (!isEnter && !isTab) return;

        const liveVal = e.currentTarget.value;
        const cleaned = cleanBarcodeWithSettings(liveVal, deviceSettings);
        if (!cleaned) return;
        e.preventDefault();
        if (noEnterTimerRef.current !== null) {
            window.clearTimeout(noEnterTimerRef.current);
            noEnterTimerRef.current = null;
        }
        applyScannedStockBarcode(liveVal, isEnter);
    };

    // No-Enter hardware barcode scanner support inside the My Stock search box
    useEffect(() => {
        if (!deviceSettings.scanner.enabled) return;
        const suffixMode = deviceSettings.scanner.suffixMode || 'auto';
        if (suffixMode === 'enter' || suffixMode === 'tab') return;

        const cleaned = cleanBarcodeWithSettings(search, deviceSettings);
        const minLen = Math.max(4, deviceSettings.scanner.minBarcodeLength || 4);
        if (cleaned.length < minLen) return;

        const exact = products.find((p) => matchesBarcode(p.barcode, cleaned));
        if (!exact) return;

        const settleMs = Math.max(140, Math.min(280, (deviceSettings.scanner.maxKeystrokeGapMs || 140) + 40));
        noEnterTimerRef.current = window.setTimeout(() => {
            noEnterTimerRef.current = null;
            if (search !== cleaned) {
                setSearch(cleaned);
            }
            if (expandedId !== exact.id) {
                setExpandedId(exact.id);
                if (deviceSettings.scanner.beepEnabled) {
                    playPosScanBeep(true, deviceSettings.scanner.beepVolume);
                }
            }
        }, settleMs);

        return () => {
            if (noEnterTimerRef.current !== null) {
                window.clearTimeout(noEnterTimerRef.current);
                noEnterTimerRef.current = null;
            }
        };
    }, [search, products, expandedId, deviceSettings]);

    // Global Hands-Free Capture-Phase Hardware Barcode Scanner listener while viewing My Shop Stock
    useHardwareBarcodeScanner({
        enabled: !moveProduct && !editProduct && !mergeOpen,
        settings: deviceSettings,
        onScan: (rawCode) => {
            applyScannedStockBarcode(rawCode, true);
        },
    });

    const openMoveModal = (product: ShopStockProduct) => {
        setMoveProduct(product);
        setMoveType('sale');
        setMoveQty('1');
        setMovePrice(product.retail_price > 0 ? String(product.retail_price) : '');
        setMoveNotes('');
    };

    const openEditModal = (product: ShopStockProduct) => {
        setEditProduct(product);
        setEditName(product.name);
        setEditProductCode(product.product_code || '');
        setEditBarcode(product.barcode || '');
        setEditBaseUnitLabel(product.base_unit_label || 'Unit');
        setEditRetailPrice(String(product.retail_price || 0));
        setEditDiscountPerItem(String(product.discount_per_item || 0));
        setEditAllowSubUnit(Boolean(product.allow_sub_unit_sale));
        setEditSubUnitName(product.sub_unit_name || '');
        setEditSubUnitsPerUnit(
            product.sub_units_per_unit && product.sub_units_per_unit > 1
                ? String(product.sub_units_per_unit)
                : '12'
        );
        setEditSubUnitPrice(String(product.sub_unit_retail_price || 0));
        setEditSubUnitDiscount(String(product.sub_unit_discount || 0));
        setEditAllowPack(Boolean(product.allow_pack_sale));
        setEditPackName(product.pack_name || 'Box');
        setEditUnitsPerPack(
            product.units_per_pack && product.units_per_pack > 1
                ? String(product.units_per_pack)
                : '30'
        );
        setEditPackPrice(String(product.pack_retail_price || 0));
        setEditPackDiscount(String(product.pack_discount || 0));
        setEditLowAlert(String(product.low_stock_alert ?? 5));
        setEditNotes(product.notes || '');
    };

    const openMergeModal = (preselectedSource?: ShopStockProduct) => {
        if (products.length < 2) {
            showToast('error', 'You need at least 2 products in My Stock to merge duplicates.');
            return;
        }
        const sourceId = preselectedSource ? String(preselectedSource.id) : String(products[0].id);
        const defaultTarget = products.find((p) => String(p.id) !== sourceId);
        setMergeSourceId(sourceId);
        setMergeTargetId(defaultTarget ? String(defaultTarget.id) : '');
        setMergeOpen(true);
    };

    const handleSaveMovement = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!moveProduct || savingMove) return;

        setSavingMove(true);
        try {
            const { data } = await axios.post(`/shop/api/stock/${moveProduct.id}/movement`, {
                type: moveType,
                quantity: Number(moveQty),
                unit_price: movePrice !== '' ? Number(movePrice) : null,
                notes: moveNotes.trim() || null,
            });
            if (data?.ok) {
                showToast('success', data.message || 'Shop stock updated!');
                setMoveProduct(null);
                await onRefresh();
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                showToast(
                    'error',
                    error.response?.data?.message || 'Could not update shop stock.'
                );
            }
        } finally {
            setSavingMove(false);
        }
    };

    const handleSaveEdit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!editProduct || savingEdit) return;

        setSavingEdit(true);
        try {
            const { data } = await axios.patch(`/shop/api/stock/${editProduct.id}`, {
                name: editName.trim(),
                product_code: editProductCode.trim() || null,
                barcode: editBarcode.trim() || null,
                base_unit_label: editBaseUnitLabel.trim() || null,
                retail_price: Number(editRetailPrice || 0),
                discount_per_item: Number(editDiscountPerItem || 0),
                allow_sub_unit_sale: editAllowSubUnit,
                sub_unit_name: editAllowSubUnit ? editSubUnitName.trim() : null,
                sub_units_per_unit: editAllowSubUnit ? Number(editSubUnitsPerUnit || 12) : 1,
                sub_unit_retail_price: editAllowSubUnit ? Number(editSubUnitPrice || 0) : 0,
                sub_unit_discount: editAllowSubUnit ? Number(editSubUnitDiscount || 0) : 0,
                allow_pack_sale: editAllowPack,
                pack_name: editAllowPack ? editPackName.trim() : null,
                units_per_pack: editAllowPack ? Number(editUnitsPerPack || 12) : 1,
                pack_retail_price: editAllowPack ? Number(editPackPrice || 0) : 0,
                pack_discount: editAllowPack ? Number(editPackDiscount || 0) : 0,
                low_stock_alert: Number(editLowAlert || 0),
                notes: editNotes.trim() || null,
            });
            if (data?.ok) {
                showToast('success', data.message || 'Product details saved!');
                setEditProduct(null);
                await onRefresh();
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                const errorsObj = error.response?.data?.errors as Record<string, string[]> | undefined;
                const firstErr = errorsObj ? Object.values(errorsObj)[0]?.[0] : undefined;
                showToast(
                    'error',
                    error.response?.data?.message || firstErr || 'Could not update product.'
                );
            }
        } finally {
            setSavingEdit(false);
        }
    };

    const handleMergeSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId || savingMerge) {
            return;
        }

        setSavingMerge(true);
        try {
            const { data } = await axios.post('/shop/api/stock/merge', {
                source_product_id: Number(mergeSourceId),
                target_product_id: Number(mergeTargetId),
            });
            if (data?.ok) {
                showToast('success', data.message || 'Products merged!');
                setMergeOpen(false);
                await onRefresh();
            }
        } catch (error) {
            if (axios.isAxiosError(error)) {
                showToast(
                    'error',
                    error.response?.data?.message || 'Could not merge selected products.'
                );
            }
        } finally {
            setSavingMerge(false);
        }
    };

    return (
        <>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="font-heading text-2xl font-extrabold text-navy sm:text-3xl">
                        My Shop Stock
                    </h1>
                    <p className="mt-0.5 text-sm text-navy/65">
                        Auto-stocked from delivered orders. Same barcodes merge across distributors automatically; merge unbarcoded duplicates in one click.
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="button"
                        onClick={() => openMergeModal()}
                        disabled={products.length < 2}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-navy/15 bg-white px-3.5 py-2 font-heading text-xs font-bold text-navy shadow-xs transition hover:border-honey hover:bg-amber-50/40 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                        <GitMerge className="h-3.5 w-3.5 text-honey-dark" />
                        <span>Merge Duplicates</span>
                    </button>

                    <button
                        type="button"
                        onClick={() => onRefresh()}
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-3.5 py-2 font-heading text-xs font-bold text-white shadow-xs transition hover:bg-navy-light disabled:opacity-50"
                    >
                        <RefreshCw className={`h-3.5 w-3.5 text-honey ${loading ? 'animate-spin' : ''}`} />
                        <span>Sync Stock</span>
                    </button>
                </div>
            </div>

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                <div className="rounded-2xl border border-navy/10 bg-white p-5 shadow-xs">
                    <div className="text-xs font-semibold uppercase tracking-wide text-navy/55">
                        Products on Shelf
                    </div>
                    <div className="mt-2 font-heading text-3xl font-extrabold text-navy">
                        {summary?.total_products ?? 0}
                    </div>
                    <div className="mt-1 text-xs font-medium text-sky-700">
                        {summary?.multi_distributor_count ?? 0} supplied by multiple distributors
                    </div>
                </div>

                <div className="rounded-2xl border border-navy/10 bg-white p-5 shadow-xs">
                    <div className="text-xs font-semibold uppercase tracking-wide text-navy/55">
                        Total Units in Stock
                    </div>
                    <div className="mt-2 font-heading text-3xl font-extrabold text-navy">
                        {formatQty(summary?.total_units ?? 0)}
                    </div>
                    <div className="mt-1 text-xs text-navy/60">
                        Across all active order batches
                    </div>
                </div>

                <div className="rounded-2xl border border-navy/10 bg-white p-5 shadow-xs">
                    <div className="text-xs font-semibold uppercase tracking-wide text-navy/55">
                        Stock Value (Buying Cost)
                    </div>
                    <div className="mt-2 font-heading text-2xl font-extrabold text-emerald-700">
                        {formatLkr(summary?.stock_value_cost ?? 0)}
                    </div>
                    <div className="mt-1 text-xs text-navy/60">
                        Calculated batch-wise (FIFO)
                    </div>
                </div>

                <button
                    type="button"
                    onClick={() => setFilter(filter === 'low' ? 'all' : 'low')}
                    className={`rounded-2xl border p-5 text-left shadow-xs transition ${
                        (summary?.low_stock_count ?? 0) > 0
                            ? 'border-amber-300 bg-amber-50/70 hover:border-amber-400'
                            : 'border-navy/10 bg-white hover:border-honey'
                    }`}
                >
                    <div className="text-xs font-semibold uppercase tracking-wide text-navy/60">
                        Low Stock Alerts
                    </div>
                    <div
                        className={`mt-2 font-heading text-3xl font-extrabold ${
                            (summary?.low_stock_count ?? 0) > 0 ? 'text-amber-700' : 'text-navy'
                        }`}
                    >
                        {summary?.low_stock_count ?? 0}
                    </div>
                    <div className="mt-1 text-xs font-medium text-amber-800">
                        Click to filter items needing re-order
                    </div>
                </button>
            </div>

            {/* Search & Filter Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-navy/10 bg-white p-3.5 shadow-xs">
                <div className="relative flex-1 min-w-[220px]">
                    <Barcode className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-honey-dark" />
                    <input
                        ref={stockSearchRef}
                        type="text"
                        autoComplete="off"
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onKeyDown={handleStockSearchKeyDown}
                        placeholder="Scan product barcode (Auto-Enter or No-Enter), type shop code, or search..."
                        className="w-full rounded-xl border border-navy/15 bg-[#F8FAFC] py-2 pl-10 pr-9 text-sm text-navy outline-none focus:border-honey focus:bg-white"
                    />
                    {search && (
                        <button
                            type="button"
                            onClick={() => {
                                setSearch('');
                                stockSearchRef.current?.focus();
                            }}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-navy/45 hover:bg-light-grey hover:text-navy"
                        >
                            <X className="h-3.5 w-3.5" />
                        </button>
                    )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                    {(
                        [
                            ['all', 'All Items'],
                            ['low', 'Low Stock'],
                            ['multi', 'Multi-Distributor'],
                            ['no_barcode', 'No Barcode'],
                        ] as Array<[StockFilter, string]>
                    ).map(([key, label]) => (
                        <button
                            key={key}
                            type="button"
                            onClick={() => setFilter(key)}
                            className={`rounded-xl px-3 py-1.5 font-heading text-xs font-bold transition ${
                                filter === key
                                    ? 'bg-navy text-white'
                                    : 'border border-navy/10 bg-[#F8FAFC] text-navy/75 hover:border-honey'
                            }`}
                        >
                            {label}
                        </button>
                    ))}
                </div>
            </div>

            {/* Stock Product List */}
            {loading ? (
                <div className="flex justify-center py-16">
                    <Loader2 className="h-6 w-6 animate-spin text-honey-dark" />
                </div>
            ) : filteredProducts.length === 0 ? (
                <div className="rounded-2xl border border-navy/10 bg-white p-12 text-center">
                    <Boxes className="mx-auto h-11 w-11 text-navy/25" />
                    <h2 className="mt-3 font-heading text-lg font-bold text-navy">
                        {products.length === 0
                            ? 'No Shop Stock Yet'
                            : 'No Products Match This Filter'}
                    </h2>
                    <p className="mt-1 text-sm text-navy/60">
                        {products.length === 0
                            ? 'Once your wholesale orders are marked as Delivered / Received, items will appear here automatically with batch costs.'
                            : 'Try clearing your search or switching back to All Items.'}
                    </p>
                </div>
            ) : (
                <div className="space-y-4">
                    {filteredProducts.map((product) => {
                        const isExpanded = expandedId === product.id;
                        const bestDistributor = product.linked_distributors.find((d) => d.can_order)
                            ?? product.linked_distributors[0];

                        return (
                            <div
                                key={product.id}
                                className={`overflow-hidden rounded-2xl border bg-white shadow-xs transition ${
                                    product.is_low_stock
                                        ? 'border-amber-300'
                                        : 'border-navy/10 hover:border-honey/80'
                                }`}
                            >
                                <div className="p-4 sm:p-5">
                                    <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                                        {/* Left: Product Info */}
                                        <div className="flex items-start gap-3.5 min-w-0 flex-1">
                                            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl border border-light-grey bg-[#F4F7F9] p-1.5">
                                                {product.image ? (
                                                    <img
                                                        src={product.image}
                                                        alt={product.name}
                                                        className="max-h-full max-w-full object-contain"
                                                    />
                                                ) : (
                                                    <Package className="h-7 w-7 text-navy/25" />
                                                )}
                                            </div>

                                            <div className="min-w-0 flex-1">
                                                <div className="flex flex-wrap items-center gap-1.5">
                                                    <h3 className="font-heading text-base font-extrabold text-navy">
                                                        {product.name}
                                                    </h3>
                                                    {product.product_code && (
                                                        <span className="rounded-md bg-navy px-2 py-0.5 font-mono text-[10px] font-bold text-honey">
                                                            {product.product_code}
                                                        </span>
                                                    )}
                                                    {product.size_with_dimension && (
                                                        <span className="rounded bg-light-grey px-2 py-0.5 text-[11px] font-semibold text-navy/75">
                                                            {product.size_with_dimension}
                                                        </span>
                                                    )}
                                                    {product.barcode ? (
                                                        <span className="inline-flex items-center gap-1 rounded-full bg-navy/5 px-2 py-0.5 font-mono text-[10px] font-semibold text-navy/75">
                                                            <Barcode className="h-3 w-3 text-honey-dark" />
                                                            {product.barcode}
                                                        </span>
                                                    ) : (
                                                        <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                                                            No Barcode
                                                        </span>
                                                    )}
                                                </div>

                                                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-navy/60">
                                                    <span>{product.category_name}</span>
                                                    {product.brand_name && (
                                                        <>
                                                            <span>•</span>
                                                            <span className="font-semibold text-sky-800">
                                                                {product.brand_name}
                                                            </span>
                                                        </>
                                                    )}
                                                    <span>•</span>
                                                    <span>{product.batches.length} batch(es)</span>
                                                </div>

                                                {/* Linked Distributors (Multi-Distributor Price Compare) */}
                                                {product.linked_distributors.length > 0 && (
                                                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                                        {product.linked_distributors.map((d, idx) => (
                                                            <button
                                                                key={`${d.distributor_id}-${d.distributor_product_id}`}
                                                                type="button"
                                                                disabled={!d.can_order}
                                                                onClick={() =>
                                                                    onReorderFromDistributor(
                                                                        d.distributor_id,
                                                                        d.distributor_product_name || product.name
                                                                    )
                                                                }
                                                                title={`Re-order from ${d.distributor_name}`}
                                                                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                                                                    idx === 0 && product.linked_distributors.length > 1
                                                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                                                                        : 'border-navy/15 bg-[#F8FAFC] text-navy hover:border-honey'
                                                                } disabled:opacity-60`}
                                                            >
                                                                <span>{d.distributor_name}</span>
                                                                {d.wholesale_price > 0 && (
                                                                    <span className="font-heading font-bold">
                                                                        {formatLkr(d.wholesale_price)}
                                                                    </span>
                                                                )}
                                                                {idx === 0 && product.linked_distributors.length > 1 && (
                                                                    <span className="rounded bg-emerald-600 px-1 py-0.5 text-[9px] font-extrabold uppercase text-white">
                                                                        Best
                                                                    </span>
                                                                )}
                                                            </button>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </div>

                                        {/* Right: Stock Level + Cost/Retail + Actions */}
                                        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-light-grey pt-3 lg:border-t-0 lg:pt-0">
                                            {/* Pricing Box */}
                                            <div className="text-left sm:text-right">
                                                <div className="text-[11px] text-navy/60">
                                                    Last Cost:{' '}
                                                    <strong className="text-navy">
                                                        {formatLkr(product.last_buying_cost)}
                                                    </strong>
                                                </div>
                                                <div className="text-xs font-bold text-navy">
                                                    Retail (MRP):{' '}
                                                    {product.retail_price > 0 ? (
                                                        <span className="text-navy">
                                                            {formatLkr(product.retail_price)}
                                                        </span>
                                                    ) : (
                                                        <button
                                                            type="button"
                                                            onClick={() => openEditModal(product)}
                                                            className="text-honey-dark underline"
                                                        >
                                                            Set price
                                                        </button>
                                                    )}
                                                </div>
                                                {product.discount_per_item > 0 && (
                                                    <div className="text-[11px] font-semibold text-amber-700">
                                                        Discount: -{formatLkr(product.discount_per_item)} /{' '}
                                                        {(product.base_unit_label || 'unit').toLowerCase() === 'unit'
                                                            ? 'item'
                                                            : product.base_unit_label}
                                                    </div>
                                                )}
                                                {product.allow_sub_unit_sale && product.sub_unit_name && (
                                                    <div className="text-[11px] font-semibold text-sky-700">
                                                        Loose: {formatLkr(product.sub_unit_retail_price ?? 0)} / {product.sub_unit_name} (
                                                        {formatQty(product.sub_units_per_unit ?? 1)} per {product.base_unit_label || 'Unit'})
                                                    </div>
                                                )}
                                                {product.profit_per_unit !== null && (
                                                    <div
                                                        className={`text-[11px] font-bold ${
                                                            product.profit_per_unit >= 0
                                                                ? 'text-emerald-700'
                                                                : 'text-rose-700'
                                                        }`}
                                                    >
                                                        Margin: {product.profit_per_unit >= 0 ? '+' : ''}
                                                        {formatLkr(product.profit_per_unit)} / unit
                                                    </div>
                                                )}
                                            </div>

                                            {/* Shelf Stock Pill */}
                                            <div
                                                className={`min-w-[104px] rounded-xl border px-3.5 py-2 text-center ${
                                                    product.stock_quantity <= 0
                                                        ? 'border-rose-200 bg-rose-50 text-rose-700'
                                                        : product.is_low_stock
                                                          ? 'border-amber-300 bg-amber-50 text-amber-800'
                                                          : 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                                }`}
                                            >
                                                <div className="font-heading text-lg font-extrabold leading-tight">
                                                    {product.allow_sub_unit_sale && product.stock_breakdown
                                                        ? product.stock_breakdown
                                                        : formatQty(product.stock_quantity)}
                                                </div>
                                                <div className="mt-1 text-[10px] font-bold uppercase tracking-wide">
                                                    {product.stock_quantity <= 0
                                                        ? 'Out of Stock'
                                                        : product.is_low_stock
                                                          ? `Low (≤ ${formatQty(product.low_stock_alert)})`
                                                          : product.allow_sub_unit_sale
                                                            ? 'On Shelf'
                                                            : (product.base_unit_label || 'unit').toLowerCase() === 'unit'
                                                              ? 'Units on Shelf'
                                                              : `${product.base_unit_label} on Shelf`}
                                                </div>
                                            </div>
                                        </div>
                                    </div>

                                    {/* Action Bar */}
                                    <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-light-grey pt-3">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <button
                                                type="button"
                                                onClick={() => openMoveModal(product)}
                                                className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-3 py-1.5 font-heading text-xs font-bold text-white transition hover:bg-navy-light"
                                            >
                                                <ArrowDownRight className="h-3.5 w-3.5 text-honey" />
                                                <span>Sale / Stock Out</span>
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => openEditModal(product)}
                                                className="inline-flex items-center gap-1.5 rounded-xl border border-navy/15 bg-white px-3 py-1.5 font-heading text-xs font-bold text-navy transition hover:border-honey"
                                            >
                                                <Edit3 className="h-3.5 w-3.5 text-honey-dark" />
                                                <span>Edit Price / Alert</span>
                                            </button>

                                            {products.length >= 2 && (
                                                <button
                                                    type="button"
                                                    onClick={() => openMergeModal(product)}
                                                    className="inline-flex items-center gap-1.5 rounded-xl border border-navy/15 bg-white px-3 py-1.5 font-heading text-xs font-bold text-navy transition hover:border-honey"
                                                >
                                                    <GitMerge className="h-3.5 w-3.5 text-honey-dark" />
                                                    <span>Merge</span>
                                                </button>
                                            )}

                                            {bestDistributor && bestDistributor.can_order && (
                                                <button
                                                    type="button"
                                                    onClick={() =>
                                                        onReorderFromDistributor(
                                                            bestDistributor.distributor_id,
                                                            bestDistributor.distributor_product_name || product.name
                                                        )
                                                    }
                                                    className="inline-flex items-center gap-1.5 rounded-xl bg-honey px-3 py-1.5 font-heading text-xs font-extrabold text-navy-dark transition hover:bg-honey-light"
                                                >
                                                    <ShoppingBag className="h-3.5 w-3.5" />
                                                    <span>Re-order ({bestDistributor.distributor_name})</span>
                                                </button>
                                            )}
                                        </div>

                                        <button
                                            type="button"
                                            onClick={() => setExpandedId(isExpanded ? null : product.id)}
                                            className="inline-flex items-center gap-1.5 rounded-xl bg-[#F4F7F9] px-3 py-1.5 font-heading text-xs font-bold text-navy transition hover:bg-light-grey"
                                        >
                                            <Layers className="h-3.5 w-3.5 text-honey-dark" />
                                            <span>Batches &amp; History</span>
                                            {isExpanded ? (
                                                <ChevronUp className="h-3.5 w-3.5" />
                                            ) : (
                                                <ChevronDown className="h-3.5 w-3.5" />
                                            )}
                                        </button>
                                    </div>
                                </div>

                                {/* Expanded Batch-Wise & Movement History Panel */}
                                {isExpanded && (
                                    <div className="border-t border-light-grey bg-[#F8FAFC] p-4 sm:p-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
                                        {/* Batches by Distributor / Order */}
                                        <div>
                                            <h4 className="mb-2.5 flex items-center gap-1.5 font-heading text-xs font-extrabold uppercase tracking-wide text-navy">
                                                <Layers className="h-3.5 w-3.5 text-honey-dark" />
                                                <span>Distributor &amp; Order Batches (FIFO)</span>
                                            </h4>
                                            <div className="overflow-x-auto rounded-xl border border-navy/10 bg-white">
                                                <table className="w-full text-left text-xs">
                                                    <thead className="bg-[#F4F7F9] text-[10px] font-bold uppercase text-navy/65">
                                                        <tr>
                                                            <th className="px-3 py-2">Distributor / Order</th>
                                                            <th className="px-3 py-2">Date</th>
                                                            <th className="px-3 py-2 text-right">Buy Cost</th>
                                                            <th className="px-3 py-2 text-right">Left / Rcvd</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody className="divide-y divide-light-grey">
                                                        {product.batches.map((b) => (
                                                            <tr key={b.id}>
                                                                <td className="px-3 py-2">
                                                                    <div className="font-semibold text-navy">
                                                                        {b.distributor_name}
                                                                    </div>
                                                                    <div className="text-[10px] text-navy/55">
                                                                        {b.order_number}
                                                                    </div>
                                                                </td>
                                                                <td className="px-3 py-2 text-navy/70">
                                                                    {b.received_date}
                                                                </td>
                                                                <td className="px-3 py-2 text-right font-semibold text-navy">
                                                                    {formatLkr(b.unit_cost)}
                                                                </td>
                                                                <td className="px-3 py-2 text-right">
                                                                    <span
                                                                        className={`rounded-full px-2 py-0.5 font-heading text-[11px] font-bold ${
                                                                            b.remaining_quantity > 0
                                                                                ? 'bg-emerald-50 text-emerald-700'
                                                                                : 'bg-light-grey text-navy/50'
                                                                        }`}
                                                                    >
                                                                        {formatQty(b.remaining_quantity)} / {formatQty(b.received_quantity)}
                                                                    </span>
                                                                </td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>

                                        {/* Recent Movements */}
                                        <div>
                                            <h4 className="mb-2.5 flex items-center gap-1.5 font-heading text-xs font-extrabold uppercase tracking-wide text-navy">
                                                <History className="h-3.5 w-3.5 text-honey-dark" />
                                                <span>Recent Stock Movements</span>
                                            </h4>
                                            <div className="space-y-1.5 rounded-xl border border-navy/10 bg-white p-3 max-h-60 overflow-y-auto">
                                                {product.recent_movements.length === 0 ? (
                                                    <div className="py-4 text-center text-xs text-navy/50">
                                                        No stock movements recorded yet.
                                                    </div>
                                                ) : (
                                                    product.recent_movements.map((m) => {
                                                        const isPositive = m.quantity_change > 0;
                                                        const isMerge = m.type === 'merge';
                                                        return (
                                                            <div
                                                                key={m.id}
                                                                className="flex items-center justify-between gap-2 rounded-lg bg-[#FAFBFD] px-2.5 py-2 text-xs"
                                                            >
                                                                <div className="min-w-0">
                                                                    <div className="flex items-center gap-1.5">
                                                                        <span
                                                                            className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                                                                isMerge
                                                                                    ? 'bg-sky-100 text-sky-800'
                                                                                    : isPositive
                                                                                      ? 'bg-emerald-100 text-emerald-800'
                                                                                      : 'bg-amber-100 text-amber-800'
                                                                            }`}
                                                                        >
                                                                            {m.type.replace('_', ' ')}
                                                                        </span>
                                                                        <span className="truncate font-medium text-navy">
                                                                            {m.notes || m.reference}
                                                                        </span>
                                                                    </div>
                                                                    <div className="mt-0.5 text-[10px] text-navy/50">
                                                                        {m.created_at}
                                                                    </div>
                                                                </div>
                                                                {!isMerge && (
                                                                    <span
                                                                        className={`inline-flex shrink-0 items-center font-heading text-xs font-extrabold ${
                                                                            isPositive
                                                                                ? 'text-emerald-700'
                                                                                : 'text-rose-700'
                                                                        }`}
                                                                    >
                                                                        {isPositive ? (
                                                                            <ArrowUpRight className="h-3.5 w-3.5" />
                                                                        ) : (
                                                                            <ArrowDownRight className="h-3.5 w-3.5" />
                                                                        )}
                                                                        {isPositive ? '+' : ''}
                                                                        {formatQty(m.quantity_change)}
                                                                    </span>
                                                                )}
                                                            </div>
                                                        );
                                                    })
                                                )}
                                            </div>
                                        </div>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* ==================== MODAL 1: SALE / STOCK-OUT / ADJUSTMENT ==================== */}
            {moveProduct && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div
                        className="fixed inset-0 bg-navy-dark/60 backdrop-blur-xs"
                        onClick={() => setMoveProduct(null)}
                    />
                    <form
                        onSubmit={handleSaveMovement}
                        className="relative z-50 w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl"
                    >
                        <div className="flex items-center justify-between bg-navy px-5 py-4 text-white">
                            <div>
                                <h3 className="font-heading text-base font-extrabold">
                                    Update Shelf Stock
                                </h3>
                                <p className="text-xs text-light-grey/80">{moveProduct.name}</p>
                            </div>
                            <button
                                type="button"
                                onClick={() => setMoveProduct(null)}
                                className="rounded-lg p-1 text-white/80 hover:bg-white/10"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            <div className="rounded-xl bg-[#F4F7F9] px-3.5 py-2.5 text-xs text-navy flex items-center justify-between">
                                <span>Current Shelf Stock</span>
                                <strong className="font-heading text-sm text-navy">
                                    {formatQty(moveProduct.stock_quantity)} units
                                </strong>
                            </div>

                            <div>
                                <label className="mb-1.5 block text-xs font-bold uppercase tracking-wide text-navy/70">
                                    Movement Type
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                    {(
                                        [
                                            ['sale', 'Daily Sale (Out)'],
                                            ['damage', 'Damage / Expired'],
                                            ['stock_in', 'Manual Stock-In'],
                                            ['adjustment', 'Stock-Out Adjust'],
                                        ] as const
                                    ).map(([type, label]) => (
                                        <button
                                            key={type}
                                            type="button"
                                            onClick={() => {
                                                setMoveType(type);
                                                if (type === 'sale') {
                                                    setMovePrice(
                                                        moveProduct.retail_price > 0
                                                            ? String(moveProduct.retail_price)
                                                            : ''
                                                    );
                                                } else if (type === 'stock_in') {
                                                    setMovePrice(
                                                        moveProduct.last_buying_cost > 0
                                                            ? String(moveProduct.last_buying_cost)
                                                            : ''
                                                    );
                                                }
                                            }}
                                            className={`rounded-xl border px-3 py-2 font-heading text-xs font-bold transition ${
                                                moveType === type
                                                    ? 'border-navy bg-navy text-white'
                                                    : 'border-navy/15 bg-white text-navy hover:border-honey'
                                            }`}
                                        >
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div className="grid grid-cols-2 gap-3">
                                <div>
                                    <label className="mb-1 block text-xs font-semibold text-navy/75">
                                        Quantity (Units) *
                                    </label>
                                    <input
                                        type="number"
                                        required
                                        min="0.01"
                                        step="any"
                                        max={moveType === 'stock_in' ? undefined : moveProduct.stock_quantity}
                                        value={moveQty}
                                        onChange={(e) => setMoveQty(e.target.value)}
                                        className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm font-bold text-navy outline-none focus:border-honey"
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-xs font-semibold text-navy/75">
                                        {moveType === 'sale'
                                            ? 'Retail Price / Unit'
                                            : moveType === 'stock_in'
                                              ? 'Buying Cost / Unit'
                                              : 'Unit Value (Optional)'}
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={movePrice}
                                        onChange={(e) => setMovePrice(e.target.value)}
                                        placeholder="LKR"
                                        className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm text-navy outline-none focus:border-honey"
                                    />
                                </div>
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-semibold text-navy/75">
                                    Notes (Optional)
                                </label>
                                <input
                                    type="text"
                                    value={moveNotes}
                                    onChange={(e) => setMoveNotes(e.target.value)}
                                    placeholder={
                                        moveType === 'sale'
                                            ? 'e.g. Today counter sales'
                                            : 'Reason or reference...'
                                    }
                                    className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm text-navy outline-none focus:border-honey"
                                />
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setMoveProduct(null)}
                                    className="rounded-xl border border-navy/15 px-4 py-2 font-heading text-xs font-bold text-navy hover:bg-light-grey"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={savingMove}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 font-heading text-xs font-bold text-white hover:bg-navy-light disabled:opacity-50"
                                >
                                    {savingMove ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin text-honey" />
                                    ) : (
                                        <Save className="h-3.5 w-3.5 text-honey" />
                                    )}
                                    <span>Save Movement</span>
                                </button>
                            </div>
                        </div>
                    </form>
                </div>
            )}

            {/* ==================== MODAL 2: EDIT PRICE / ALERT / BARCODE ==================== */}
            {editProduct && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div
                        className="fixed inset-0 bg-navy-dark/60 backdrop-blur-xs"
                        onClick={() => setEditProduct(null)}
                    />
                    <form
                        onSubmit={handleSaveEdit}
                        className="relative z-50 max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-2xl"
                    >
                        <div className="flex items-center justify-between bg-navy px-5 py-4 text-white">
                            <h3 className="font-heading text-base font-extrabold flex items-center gap-2">
                                <Tag className="h-4 w-4 text-honey" />
                                <span>Edit Shop Product</span>
                            </h3>
                            <button
                                type="button"
                                onClick={() => setEditProduct(null)}
                                className="rounded-lg p-1 text-white/80 hover:bg-white/10"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            <div>
                                <label className="mb-1 block text-xs font-semibold text-navy/75">
                                    Product Name (Your Shop Display Name) *
                                </label>
                                <input
                                    type="text"
                                    required
                                    value={editName}
                                    onChange={(e) => setEditName(e.target.value)}
                                    className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm text-navy outline-none focus:border-honey"
                                />
                            </div>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                    <label className="mb-1 block text-xs font-semibold text-navy/75">
                                        Shop Product Code
                                    </label>
                                    <input
                                        type="text"
                                        value={editProductCode}
                                        onChange={(e) => setEditProductCode(e.target.value)}
                                        placeholder="e.g. SHP-0001 or EGB500"
                                        className="w-full rounded-xl border border-navy/15 px-3 py-2 font-mono text-sm font-semibold uppercase text-navy outline-none focus:border-honey"
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-xs font-semibold text-navy/75">
                                        Barcode (Auto-Merge Key)
                                    </label>
                                    <input
                                        type="text"
                                        autoComplete="off"
                                        value={editBarcode}
                                        onChange={(e) => setEditBarcode(e.target.value)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter') {
                                                e.preventDefault();
                                                setEditBarcode((prev) => cleanBarcode(prev));
                                            }
                                        }}
                                        onBlur={() => setEditBarcode((prev) => cleanBarcode(prev))}
                                        placeholder="Scan or type factory barcode"
                                        className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm text-navy outline-none focus:border-honey"
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <div>
                                    <label className="mb-1 block text-xs font-semibold text-navy/75">
                                        Retail Price (LKR)
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        required
                                        value={editRetailPrice}
                                        onChange={(e) => setEditRetailPrice(e.target.value)}
                                        className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm font-bold text-navy outline-none focus:border-honey"
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-xs font-semibold text-navy/75">
                                        Discount / Item (LKR)
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="0.01"
                                        value={editDiscountPerItem}
                                        onChange={(e) => setEditDiscountPerItem(e.target.value)}
                                        placeholder="0.00"
                                        className="w-full rounded-xl border border-honey/70 bg-amber-50/40 px-3 py-2 text-sm font-bold text-navy outline-none focus:border-navy"
                                    />
                                </div>
                                <div>
                                    <label className="mb-1 block text-xs font-semibold text-navy/75">
                                        Low Stock Alert
                                    </label>
                                    <input
                                        type="number"
                                        min="0"
                                        step="1"
                                        required
                                        value={editLowAlert}
                                        onChange={(e) => setEditLowAlert(e.target.value)}
                                        className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm font-bold text-navy outline-none focus:border-honey"
                                    />
                                </div>
                            </div>

                            {/* Main Unit & Loose / Sub-Unit Selling Configuration */}
                            <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3.5 space-y-3">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <label className="flex items-center gap-2 cursor-pointer">
                                        <input
                                            type="checkbox"
                                            checked={editAllowSubUnit}
                                            onChange={(e) => {
                                                setEditAllowSubUnit(e.target.checked);
                                                if (e.target.checked) setEditAllowPack(false);
                                            }}
                                            className="h-4 w-4 rounded accent-navy"
                                        />
                                        <span className="font-heading text-xs font-extrabold text-navy">
                                            Sell Loose / Sub-Units at POS (e.g. Card &rarr; Tablets)
                                        </span>
                                    </label>
                                    <div className="w-28">
                                        <input
                                            type="text"
                                            value={editBaseUnitLabel}
                                            onChange={(e) => setEditBaseUnitLabel(e.target.value)}
                                            placeholder="Main Unit (Card)"
                                            title="Main Unit Label (e.g. Card, kg, Strip, Unit)"
                                            className="w-full rounded-lg border border-navy/15 bg-white px-2 py-1 text-[11px] font-bold text-navy outline-none focus:border-honey"
                                        />
                                    </div>
                                </div>

                                {editAllowSubUnit && (
                                    <>
                                        <div className="flex flex-wrap gap-1.5">
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setEditBaseUnitLabel('Card');
                                                    setEditSubUnitName('Tablet');
                                                    setEditSubUnitsPerUnit('12');
                                                }}
                                                className="rounded-lg border border-sky-200 bg-white px-2 py-1 text-[10px] font-bold text-navy hover:border-honey"
                                            >
                                                Preset: Card &rarr; 12 Tablets
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setEditBaseUnitLabel('Strip');
                                                    setEditSubUnitName('Sachet');
                                                    setEditSubUnitsPerUnit('10');
                                                }}
                                                className="rounded-lg border border-sky-200 bg-white px-2 py-1 text-[10px] font-bold text-navy hover:border-honey"
                                            >
                                                Preset: Strip &rarr; 10 Sachets
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    setEditBaseUnitLabel('kg');
                                                    setEditSubUnitName('g');
                                                    setEditSubUnitsPerUnit('1000');
                                                }}
                                                className="rounded-lg border border-sky-200 bg-white px-2 py-1 text-[10px] font-bold text-navy hover:border-honey"
                                            >
                                                Preset: 1 kg &rarr; 1000 g
                                            </button>
                                        </div>

                                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                                            <div>
                                                <label className="mb-1 block text-[10px] font-bold uppercase text-navy/70">
                                                    Sub-Unit Name *
                                                </label>
                                                <input
                                                    type="text"
                                                    required={editAllowSubUnit}
                                                    value={editSubUnitName}
                                                    onChange={(e) => setEditSubUnitName(e.target.value)}
                                                    placeholder="Tablet"
                                                    className="w-full rounded-lg border border-navy/15 bg-white px-2.5 py-1.5 text-xs font-bold text-navy outline-none focus:border-honey"
                                                />
                                            </div>
                                            <div>
                                                <label className="mb-1 block text-[10px] font-bold uppercase text-navy/70">
                                                    Per {editBaseUnitLabel || 'Unit'} *
                                                </label>
                                                <input
                                                    type="number"
                                                    required={editAllowSubUnit}
                                                    min="2"
                                                    step="1"
                                                    value={editSubUnitsPerUnit}
                                                    onChange={(e) => setEditSubUnitsPerUnit(e.target.value)}
                                                    className="w-full rounded-lg border border-navy/15 bg-white px-2.5 py-1.5 text-xs font-bold text-navy outline-none focus:border-honey"
                                                />
                                            </div>
                                            <div>
                                                <label className="mb-1 block text-[10px] font-bold uppercase text-navy/70">
                                                    Price / {editSubUnitName || 'Sub'}
                                                </label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    value={editSubUnitPrice}
                                                    onChange={(e) => setEditSubUnitPrice(e.target.value)}
                                                    className="w-full rounded-lg border border-navy/15 bg-white px-2.5 py-1.5 text-xs font-bold text-navy outline-none focus:border-honey"
                                                />
                                            </div>
                                            <div>
                                                <label className="mb-1 block text-[10px] font-bold uppercase text-navy/70">
                                                    Disc / {editSubUnitName || 'Sub'}
                                                </label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    value={editSubUnitDiscount}
                                                    onChange={(e) => setEditSubUnitDiscount(e.target.value)}
                                                    className="w-full rounded-lg border border-navy/15 bg-white px-2.5 py-1.5 text-xs font-bold text-navy outline-none focus:border-honey"
                                                />
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>

                            {/* Sell by Full Pack / Box / Case Configuration */}
                            <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 space-y-3">
                                <label className="flex items-center gap-2 cursor-pointer">
                                    <input
                                        type="checkbox"
                                        checked={editAllowPack}
                                        onChange={(e) => {
                                            setEditAllowPack(e.target.checked);
                                            if (e.target.checked) {
                                                setEditAllowSubUnit(false);
                                                if (!editBaseUnitLabel || editBaseUnitLabel.toLowerCase() === editPackName.toLowerCase()) {
                                                    setEditBaseUnitLabel('Unit');
                                                }
                                            }
                                        }}
                                        className="h-4 w-4 rounded accent-navy"
                                    />
                                    <span className="font-heading text-xs font-extrabold text-navy">
                                        Sell by Full Box / Pack at POS (e.g. Unit &amp; Full Box of 30)
                                    </span>
                                </label>

                                {editAllowPack && (
                                    <>
                                        <div className="flex flex-wrap gap-1.5">
                                            {[
                                                ['Box', '30'],
                                                ['Box', '12'],
                                                ['Case', '24'],
                                                ['Pack', '10'],
                                            ].map(([label, qty]) => (
                                                <button
                                                    key={`${label}-${qty}`}
                                                    type="button"
                                                    onClick={() => {
                                                        setEditBaseUnitLabel('Unit');
                                                        setEditPackName(label);
                                                        setEditUnitsPerPack(qty);
                                                        const unitP = Number(editRetailPrice || 0);
                                                        if (unitP > 0 && Number(editPackPrice || 0) <= 0) {
                                                            setEditPackPrice(String(Math.round(unitP * Number(qty) * 100) / 100));
                                                        }
                                                    }}
                                                    className="rounded-lg border border-amber-200 bg-white px-2 py-1 text-[10px] font-bold text-navy hover:border-honey"
                                                >
                                                    Preset: {label} ({qty} units)
                                                </button>
                                            ))}
                                        </div>

                                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                                            <div>
                                                <label className="mb-1 block text-[10px] font-bold uppercase text-navy/70">
                                                    Pack Name *
                                                </label>
                                                <input
                                                    type="text"
                                                    required={editAllowPack}
                                                    value={editPackName}
                                                    onChange={(e) => setEditPackName(e.target.value)}
                                                    placeholder="Box"
                                                    className="w-full rounded-lg border border-navy/15 bg-white px-2.5 py-1.5 text-xs font-bold text-navy outline-none focus:border-honey"
                                                />
                                            </div>
                                            <div>
                                                <label className="mb-1 block text-[10px] font-bold uppercase text-navy/70">
                                                    Units / {editPackName || 'Pack'} *
                                                </label>
                                                <input
                                                    type="number"
                                                    required={editAllowPack}
                                                    min="2"
                                                    step="1"
                                                    value={editUnitsPerPack}
                                                    onChange={(e) => setEditUnitsPerPack(e.target.value)}
                                                    className="w-full rounded-lg border border-navy/15 bg-white px-2.5 py-1.5 text-xs font-bold text-navy outline-none focus:border-honey"
                                                />
                                            </div>
                                            <div>
                                                <label className="mb-1 block text-[10px] font-bold uppercase text-navy/70">
                                                    Price / {editPackName || 'Pack'}
                                                </label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    value={editPackPrice}
                                                    onChange={(e) => setEditPackPrice(e.target.value)}
                                                    placeholder="Auto (Unit × Qty)"
                                                    className="w-full rounded-lg border border-navy/15 bg-white px-2.5 py-1.5 text-xs font-bold text-navy outline-none focus:border-honey"
                                                />
                                            </div>
                                            <div>
                                                <label className="mb-1 block text-[10px] font-bold uppercase text-navy/70">
                                                    Disc / {editPackName || 'Pack'}
                                                </label>
                                                <input
                                                    type="number"
                                                    min="0"
                                                    step="0.01"
                                                    value={editPackDiscount}
                                                    onChange={(e) => setEditPackDiscount(e.target.value)}
                                                    className="w-full rounded-lg border border-navy/15 bg-white px-2.5 py-1.5 text-xs font-bold text-navy outline-none focus:border-honey"
                                                />
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-semibold text-navy/75">
                                    Shelf Notes (Optional)
                                </label>
                                <textarea
                                    rows={2}
                                    value={editNotes}
                                    onChange={(e) => setEditNotes(e.target.value)}
                                    placeholder="e.g. Aisle 2 / Top shelf"
                                    className="w-full rounded-xl border border-navy/15 px-3 py-2 text-sm text-navy outline-none focus:border-honey"
                                />
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setEditProduct(null)}
                                    className="rounded-xl border border-navy/15 px-4 py-2 font-heading text-xs font-bold text-navy hover:bg-light-grey"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={savingEdit}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-navy px-4 py-2 font-heading text-xs font-bold text-white hover:bg-navy-light disabled:opacity-50"
                                >
                                    {savingEdit ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin text-honey" />
                                    ) : (
                                        <Save className="h-3.5 w-3.5 text-honey" />
                                    )}
                                    <span>Save Changes</span>
                                </button>
                            </div>
                        </div>
                    </form>
                </div>
            )}

            {/* ==================== MODAL 3: MERGE DUPLICATE PRODUCTS ==================== */}
            {mergeOpen && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
                    <div
                        className="fixed inset-0 bg-navy-dark/60 backdrop-blur-xs"
                        onClick={() => setMergeOpen(false)}
                    />
                    <form
                        onSubmit={handleMergeSubmit}
                        className="relative z-50 w-full max-w-lg overflow-hidden rounded-2xl bg-white shadow-2xl"
                    >
                        <div className="flex items-center justify-between bg-navy px-5 py-4 text-white">
                            <h3 className="font-heading text-base font-extrabold flex items-center gap-2">
                                <GitMerge className="h-4 w-4 text-honey" />
                                <span>Merge Duplicate Products</span>
                            </h3>
                            <button
                                type="button"
                                onClick={() => setMergeOpen(false)}
                                className="rounded-lg p-1 text-white/80 hover:bg-white/10"
                            >
                                <X className="h-5 w-5" />
                            </button>
                        </div>

                        <div className="p-5 space-y-4">
                            <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                                <div>
                                    Use this when two distributors list the same physical item under different names or without matching barcodes. All stock batches and distributor links will combine permanently — future deliveries from <strong>both</strong> distributors will auto-merge into the Master Product!
                                </div>
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-navy/75">
                                    1. Duplicate Product (Will Be Merged &amp; Removed) *
                                </label>
                                <select
                                    required
                                    value={mergeSourceId}
                                    onChange={(e) => setMergeSourceId(e.target.value)}
                                    className="w-full rounded-xl border border-navy/15 bg-white px-3 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                >
                                    {products.map((p) => (
                                        <option key={p.id} value={String(p.id)}>
                                            {p.product_code ? `[${p.product_code}] ` : ''}
                                            {p.name} ({formatQty(p.stock_quantity)} units
                                            {p.barcode ? ` • ${p.barcode}` : ' • No Barcode'})
                                        </option>
                                    ))}
                                </select>
                            </div>

                            <div>
                                <label className="mb-1 block text-xs font-bold uppercase tracking-wide text-navy/75">
                                    2. Master Product (Keep This Name &amp; Combine Stock Here) *
                                </label>
                                <select
                                    required
                                    value={mergeTargetId}
                                    onChange={(e) => setMergeTargetId(e.target.value)}
                                    className="w-full rounded-xl border border-navy/15 bg-white px-3 py-2.5 text-sm text-navy outline-none focus:border-honey"
                                >
                                    {products
                                        .filter((p) => String(p.id) !== mergeSourceId)
                                        .map((p) => (
                                            <option key={p.id} value={String(p.id)}>
                                                {p.product_code ? `[${p.product_code}] ` : ''}
                                                {p.name} ({formatQty(p.stock_quantity)} units
                                                {p.barcode ? ` • ${p.barcode}` : ' • No Barcode'})
                                            </option>
                                        ))}
                                </select>
                            </div>

                            <div className="flex justify-end gap-2 pt-2">
                                <button
                                    type="button"
                                    onClick={() => setMergeOpen(false)}
                                    className="rounded-xl border border-navy/15 px-4 py-2 font-heading text-xs font-bold text-navy hover:bg-light-grey"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={
                                        savingMerge ||
                                        !mergeSourceId ||
                                        !mergeTargetId ||
                                        mergeSourceId === mergeTargetId
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-honey px-4 py-2 font-heading text-xs font-extrabold text-navy-dark hover:bg-honey-light disabled:opacity-50"
                                >
                                    {savingMerge ? (
                                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                        <GitMerge className="h-3.5 w-3.5" />
                                    )}
                                    <span>Merge Products Permanently</span>
                                </button>
                            </div>
                        </div>
                    </form>
                </div>
            )}
        </>
    );
}
