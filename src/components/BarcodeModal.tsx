import { useEffect, useRef, useState } from "react";
import { Camera, Search, X, AlertCircle, Loader2 } from "lucide-react";
import type { FoodItem } from "../types";
import { lookupBarcode, searchOpenFoodFacts, type OffParsedProduct } from "../lib/openFoodFacts";
import { ConfirmFoodSheet, type ConfirmFoodDraft } from "./ConfirmFoodSheet";

interface BarcodeModalProps {
  savedFoods: FoodItem[];
  onClose: () => void;
  onLogFood: (draft: ConfirmFoodDraft & { saveToLibrary: boolean }) => void;
}

export function BarcodeModal({ savedFoods, onClose, onLogFood }: BarcodeModalProps) {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<OffParsedProduct[]>([]);
  const [draft, setDraft] = useState<ConfirmFoodDraft | null>(null);

  const scannerRef = useRef<{ stop: () => Promise<void>; clear: () => void } | null>(null);
  const mountedRef = useRef(true);
  const handlingRef = useRef(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (scannerRef.current) {
        scannerRef.current.stop().catch(() => {});
        scannerRef.current = null;
      }
    };
  }, []);

  async function stopCamera() {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
        scannerRef.current.clear();
      } catch {
        // ignore cleanup errors
      }
      scannerRef.current = null;
    }
    if (mountedRef.current) setCameraActive(false);
  }

  async function handleBarcodeFound(code: string) {
    // html5-qrcode fires the success callback ~10x per second; handle only the first hit
    if (handlingRef.current) return;
    handlingRef.current = true;
    try {
      await lookupAndOpen(code);
    } finally {
      handlingRef.current = false;
    }
  }

  async function lookupAndOpen(code: string) {
    await stopCamera();
    setError(null);

    // Check local cache first
    const cached = savedFoods.find((f) => f.barcode === code);
    if (cached) {
      setDraft({
        name: cached.name,
        brand: cached.brand,
        barcode: cached.barcode,
        kcalPer100g: cached.kcalPer100g,
        proteinPer100g: cached.proteinPer100g,
        carbsPer100g: cached.carbsPer100g,
        fatPer100g: cached.fatPer100g,
        grams: cached.defaultGrams,
        source: "barcode",
        existingFoodId: cached.id,
      });
      return;
    }

    setLoading(true);
    try {
      const product = await lookupBarcode(code);
      if (!mountedRef.current) return;
      if (!product) {
        setError(`Barcode ${code} not found in Open Food Facts. Try text search or Label Photo.`);
        return;
      }
      setDraft({
        name:
          product.brand && !product.name.toLowerCase().includes(product.brand.toLowerCase())
            ? `${product.brand} ${product.name}`
            : product.name,
        brand: product.brand,
        barcode: product.barcode || code,
        kcalPer100g: product.kcalPer100g,
        proteinPer100g: product.proteinPer100g,
        carbsPer100g: product.carbsPer100g,
        fatPer100g: product.fatPer100g,
        grams: product.defaultGrams,
        source: "barcode",
      });
    } catch (e) {
      if (mountedRef.current) {
        setError(e instanceof Error ? e.message : "Barcode lookup failed.");
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }

  async function startCamera() {
    setCameraError(null);
    setError(null);
    setCameraActive(true);
    // Allow container div to mount
    await new Promise((r) => setTimeout(r, 80));
    try {
      const { Html5Qrcode } = await import("html5-qrcode");
      const scanner = new Html5Qrcode("barcode-reader-slot");
      scannerRef.current = scanner;
      await scanner.start(
        { facingMode: "environment" },
        { fps: 10, qrbox: { width: 250, height: 130 } },
        (decodedText) => {
          void handleBarcodeFound(decodedText.trim());
        },
        () => {
          // ignore per-frame scan misses
        }
      );
    } catch (e) {
      scannerRef.current = null;
      if (mountedRef.current) {
        setCameraActive(false);
        const msg = e instanceof Error ? e.message : String(e);
        setCameraError(
          `Camera unavailable (${msg}). Camera scanning requires HTTPS on iPhone — use manual barcode or search below.`
        );
      }
    }
  }

  async function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setError(null);
    setResults([]);

    // Pure digits (8-14) -> treat as barcode lookup
    if (/^\d{8,14}$/.test(q)) {
      await handleBarcodeFound(q);
      return;
    }

    setLoading(true);
    try {
      const found = await searchOpenFoodFacts(q);
      if (!mountedRef.current) return;
      if (found.length === 0) {
        setError(`No Open Food Facts matches for "${q}".`);
      }
      setResults(found);
    } catch (err) {
      if (mountedRef.current) {
        setError(err instanceof Error ? err.message : "Search failed.");
      }
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="max-h-[92dvh] w-full max-w-[480px] overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white p-4 pb-8 sm:rounded-2xl">
        {draft ? (
          <ConfirmFoodSheet
            title="Confirm Scanned Food"
            initial={draft}
            onCancel={() => setDraft(null)}
            onConfirm={(res) => {
              onLogFood(res);
              onClose();
            }}
          />
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between border-b border-[#E2E5E0] pb-3">
              <h3 className="font-display text-lg font-bold tracking-tight text-[#0E1111]">
                Barcode &amp; Product Search
              </h3>
              <button
                type="button"
                onClick={() => {
                  void stopCamera();
                  onClose();
                }}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E5E0] bg-white text-[#5A6260]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!cameraActive ? (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#111414] px-4 py-3.5 text-sm font-semibold text-white active:bg-[#262B2B]"
              >
                <Camera className="h-4 w-4" />
                Start Rear Camera Scanner
              </button>
            ) : (
              <div className="space-y-2">
                <div
                  id="barcode-reader-slot"
                  className="overflow-hidden rounded-xl border border-[#E2E5E0] bg-[#111414]"
                />
                <button
                  type="button"
                  onClick={() => void stopCamera()}
                  className="w-full rounded-lg border border-[#D4D9D3] py-2 text-xs font-semibold text-[#5A6260]"
                >
                  Stop Camera
                </button>
              </div>
            )}

            {cameraError && (
              <div className="flex items-start gap-2 rounded-xl border border-[#F2C6C6] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{cameraError}</span>
              </div>
            )}

            <form onSubmit={(e) => void handleSearchSubmit(e)} className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#5A6260]">
                Manual Barcode or Grocery Search (Open Food Facts)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="EAN code or e.g. Tine Skyr"
                  className="min-w-0 flex-1 rounded-xl border border-[#D4D9D3] bg-white px-3.5 py-2.5 text-sm text-[#0E1111] focus:border-[#E64815] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={loading || !query.trim()}
                  className="flex items-center justify-center rounded-xl bg-[#E64815] px-4 text-sm font-semibold text-white active:bg-[#CC3E10] disabled:opacity-40"
                >
                  {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                </button>
              </div>
            </form>

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-[#F2C6C6] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {results.length > 0 && (
              <div className="divide-y divide-[#E2E5E0] overflow-hidden rounded-xl border border-[#E2E5E0]">
                {results.map((item, idx) => (
                  <button
                    key={`${item.barcode || item.name}-${idx}`}
                    type="button"
                    onClick={() =>
                      setDraft({
                        name:
                          item.brand && !item.name.toLowerCase().includes(item.brand.toLowerCase())
                            ? `${item.brand} ${item.name}`
                            : item.name,
                        brand: item.brand,
                        barcode: item.barcode,
                        kcalPer100g: item.kcalPer100g,
                        proteinPer100g: item.proteinPer100g,
                        carbsPer100g: item.carbsPer100g,
                        fatPer100g: item.fatPer100g,
                        grams: item.defaultGrams,
                        source: "barcode",
                      })
                    }
                    className="flex w-full items-center justify-between px-3.5 py-3 text-left active:bg-[#F5F6F4]"
                  >
                    <div className="min-w-0 pr-3">
                      <div className="truncate text-sm font-semibold text-[#0E1111]">
                        {item.name}
                      </div>
                      <div className="truncate text-xs text-[#5A6260]">
                        {item.brand ? `${item.brand} · ` : ""}P {item.proteinPer100g}g · C{" "}
                        {item.carbsPer100g}g · F {item.fatPer100g}g / 100g
                      </div>
                    </div>
                    <div className="shrink-0 font-mono-num text-sm font-bold text-[#0E1111]">
                      {item.kcalPer100g} <span className="text-[11px] font-normal text-[#5A6260]">kcal</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
