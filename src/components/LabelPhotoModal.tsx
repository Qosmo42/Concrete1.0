import { useRef, useState } from "react";
import { AlertCircle, Camera, Loader2, Settings, X } from "lucide-react";
import { resizeImageFileToJpegBase64 } from "../lib/imageResize";
import { scanNutritionLabel } from "../lib/gemini";
import { ConfirmFoodSheet, type ConfirmFoodDraft } from "./ConfirmFoodSheet";

interface LabelPhotoModalProps {
  geminiApiKey: string;
  onClose: () => void;
  onOpenSettings: () => void;
  onLogFood: (draft: ConfirmFoodDraft & { saveToLibrary: boolean }) => void;
}

export function LabelPhotoModal({
  geminiApiKey,
  onClose,
  onOpenSettings,
  onLogFood,
}: LabelPhotoModalProps) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ConfirmFoodDraft | null>(null);

  const hasKey = geminiApiKey.trim().length > 0;

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setLoading(true);
    try {
      const base64 = await resizeImageFileToJpegBase64(file, 1000, 0.82);
      const scanned = await scanNutritionLabel(geminiApiKey, base64);
      setDraft({
        name: scanned.productName,
        kcalPer100g: scanned.kcalPer100g,
        proteinPer100g: scanned.proteinPer100g,
        carbsPer100g: scanned.carbsPer100g,
        fatPer100g: scanned.fatPer100g,
        grams: scanned.servingGrams,
        source: "ai-label",
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read label.");
    } finally {
      setLoading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center">
      <div className="max-h-[92dvh] w-full max-w-[480px] overflow-x-hidden overflow-y-auto rounded-t-2xl bg-white p-4 pb-8 sm:rounded-2xl">
        {draft ? (
          <ConfirmFoodSheet
            title="Confirm Label Values"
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
                AI Nutrition Label Scan
              </h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#E2E5E0] bg-white text-[#5A6260]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {!hasKey ? (
              <div className="space-y-3 rounded-xl border border-[#E2E5E0] bg-[#F5F6F4] p-4">
                <div className="text-sm font-semibold text-[#0E1111]">
                  Gemini API key required
                </div>
                <p className="text-xs leading-relaxed text-[#5A6260]">
                  Add your Google AI Studio Gemini key in Settings to read nutrition labels from photos. Your key stays only on this device.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#111414] px-3.5 py-2.5 text-xs font-semibold text-white"
                >
                  <Settings className="h-3.5 w-3.5" />
                  Open Settings
                </button>
              </div>
            ) : (
              <>
                <p className="text-xs leading-relaxed text-[#5A6260]">
                  Take a clear photo of the nutrition table on any package. The image is resized on your phone before Gemini Flash extracts per-100g kcal and macros for you to confirm.
                </p>

                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => void handleFileChange(e)}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => fileRef.current?.click()}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#E64815] px-4 py-4 text-sm font-semibold text-white active:bg-[#CC3E10] disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Reading label...
                    </>
                  ) : (
                    <>
                      <Camera className="h-4 w-4" />
                      Take or Choose Label Photo
                    </>
                  )}
                </button>
              </>
            )}

            {error && (
              <div className="flex items-start gap-2 rounded-xl border border-[#F2C6C6] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
