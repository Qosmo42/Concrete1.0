/**
 * Universal Barcode Normalizer & Matcher for Bee2Bix Web POS & Bill Verification.
 * Handles:
 * - Leading/trailing/internal spaces, tabs, CR/LF, BOM, and GS1 control chars (\x1D)
 * - AIM Symbology Identifiers emitted by hardware scanners (]E0, ]C1, ]A0, ]d2, ]Q3)
 * - GS1-128 / GS1 DataMatrix strings containing (01)<14-digit GTIN>
 * - UPC-A (12-digit) <-> EAN-13 (13-digit) <-> ITF-14 (14-digit) leading-zero differences
 */
export function cleanBarcode(raw: string | null | undefined): string {
    if (!raw) return '';

    // Strip ASCII control chars (CR, LF, TAB, GS \x1D, etc.) and invisible zero-width/BOM chars
    let value = raw.replace(/[\x00-\x1F\x7F\uFEFF\u200B-\u200D]+/g, '').trim();
    if (!value) return '';

    // Strip AIM Symbology Identifier prefix (e.g. ]E0, ]C1, ]A0, ]I0, ]d2, ]Q3)
    if (/^\][A-Za-z][0-9A-Za-z]/.test(value)) {
        value = value.slice(3);
    }

    // Preserve structured QR payloads with pipes (e.g. BEE2BIX-DELIVERY|ORD-...|OTP)
    if (value.includes('|')) {
        return value
            .split('|')
            .map((p) => p.replace(/\s+/g, '').trim())
            .join('|');
    }

    // Strip all spaces inside barcode (some scanners/labels insert spaces between digit groups)
    const compact = value.replace(/\s+/g, '');
    if (!compact) return '';

    // Extract GTIN from GS1-128 / DataMatrix: (01)04792140000014... or 010479214000001417...
    const parenGs1 = compact.match(/^\(01\)(\d{14})/);
    if (parenGs1) {
        return parenGs1[1].startsWith('0') ? parenGs1[1].slice(1) : parenGs1[1];
    }
    if (compact.length > 16) {
        const rawGs1 = compact.match(/^01(\d{14})/);
        if (rawGs1) {
            return rawGs1[1].startsWith('0') ? rawGs1[1].slice(1) : rawGs1[1];
        }
    }

    return compact;
}

export function barcodeCandidates(raw: string | null | undefined): string[] {
    const cleaned = cleanBarcode(raw);
    if (!cleaned) return [];

    const set = new Set<string>([cleaned, cleaned.toLowerCase()]);

    if (/^\d{8,14}$/.test(cleaned)) {
        if (cleaned.length === 12) {
            set.add(`0${cleaned}`);
            set.add(`00${cleaned}`);
        } else if (cleaned.length === 13) {
            set.add(`0${cleaned}`);
            if (cleaned.startsWith('0')) {
                set.add(cleaned.slice(1));
            }
        } else if (cleaned.length === 14 && cleaned.startsWith('0')) {
            const ean13 = cleaned.slice(1);
            set.add(ean13);
            if (ean13.startsWith('0')) {
                set.add(ean13.slice(1));
            }
        }
    }

    return Array.from(set);
}

export function matchesBarcode(
    stored: string | null | undefined,
    scannedRaw: string | null | undefined
): boolean {
    if (!stored || !scannedRaw) return false;
    const storedCandidates = new Set(barcodeCandidates(stored));
    if (storedCandidates.size === 0) return false;
    for (const c of barcodeCandidates(scannedRaw)) {
        if (storedCandidates.has(c)) return true;
    }
    return false;
}

/** Plays a crisp, subtle POS barcode scan confirmation beep via Web Audio API. */
export function playPosScanBeep(success = true, volume = 0.08): void {
    try {
        if (volume <= 0) return;
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = success ? 1480 : 340;
        gain.gain.setValueAtTime(Math.min(0.25, Math.max(0.01, volume)), ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + (success ? 0.085 : 0.18));
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + (success ? 0.09 : 0.19));
        osc.onended = () => {
            ctx.close().catch(() => {});
        };
    } catch {
        // Ignore if browser blocks audio before first gesture
    }
}
