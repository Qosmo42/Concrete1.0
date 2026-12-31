<?php

namespace App\Support;

/**
 * Normalizes and matches barcodes across all real-world retail/wholesale formats
 * and hardware scanner quirks:
 * - Leading/trailing/internal spaces, tabs, CR/LF, and invisible control/GS1 bytes (\x1D)
 * - AIM Symbology Identifier prefixes (]E0, ]E4, ]C0, ]C1, ]A0, ]I0, ]d2, ]Q3)
 * - GS1-128 / GS1 DataMatrix strings carrying AI (01)<14-digit GTIN>
 * - UPC-A (12-digit) <-> EAN-13 (13-digit) <-> ITF-14 (14-digit) leading-zero differences
 * - Code 128 / Code 39 / EAN-8 / QR payloads
 */
final class BarcodeNormalizer
{
    public static function clean(?string $raw): ?string
    {
        if ($raw === null) {
            return null;
        }

        // 1. Strip BOM, zero-width chars, and ASCII control chars (CR, LF, TAB, GS \x1D, etc.)
        $value = preg_replace('/[\x00-\x1F\x7F\x{FEFF}\x{200B}-\x{200D}]+/u', '', $raw) ?? '';
        $value = trim($value);

        if ($value === '') {
            return null;
        }

        // 2. Strip AIM Symbology Identifier prefix if scanner emits it (e.g. ]E0, ]C1, ]A0, ]Q3)
        if (preg_match('/^\][A-Za-z][0-9A-Za-z]/', $value)) {
            $value = substr($value, 3);
        }

        // 3. Preserve structured QR payloads (e.g. BEE2BIX-DELIVERY|ORD-...|123456)
        if (str_contains($value, '|')) {
            $cleanedParts = array_map(
                static fn (string $part): string => preg_replace('/\s+/', '', trim($part)) ?? trim($part),
                explode('|', $value),
            );

            return implode('|', $cleanedParts);
        }

        // 4. Remove all internal & external spaces (e.g. "479 214000 0014" -> "4792140000014")
        $compact = preg_replace('/\s+/', '', $value) ?? '';

        if ($compact === '') {
            return null;
        }

        // 5. Extract GTIN from GS1-128 / GS1 DataMatrix (e.g. "(01)04792140000014..." or "010479214000001417...")
        $gtin = self::extractGs1Gtin($compact);
        if ($gtin !== null) {
            return $gtin;
        }

        return $compact;
    }

    /**
     * Generates all equivalent barcode lookup candidates so scanners that drop/add
     * a leading zero (UPC-A 12 <-> EAN-13 13 <-> ITF-14 14) or emit GS1-128 still match.
     *
     * @return list<string>
     */
    public static function candidates(?string $raw): array
    {
        $clean = self::clean($raw);
        if ($clean === null || $clean === '') {
            return [];
        }

        $set = [$clean];

        if (strtoupper($clean) !== $clean) {
            $set[] = strtoupper($clean);
        }
        if (strtolower($clean) !== $clean) {
            $set[] = strtolower($clean);
        }

        // Numeric barcode equivalence (UPC-A 12 <-> EAN-13 13 <-> ITF-14 14)
        if (preg_match('/^\d{8,14}$/', $clean)) {
            $len = strlen($clean);

            if ($len === 12) {
                $set[] = '0' . $clean;       // UPC-A -> EAN-13
                $set[] = '00' . $clean;      // UPC-A -> GTIN-14 / ITF-14
            } elseif ($len === 13) {
                $set[] = '0' . $clean;       // EAN-13 -> GTIN-14 / ITF-14
                if (str_starts_with($clean, '0')) {
                    $set[] = substr($clean, 1); // EAN-13 with leading 0 -> UPC-A
                }
            } elseif ($len === 14) {
                if (str_starts_with($clean, '0')) {
                    $ean13 = substr($clean, 1);
                    $set[] = $ean13;
                    if (str_starts_with($ean13, '0')) {
                        $set[] = substr($ean13, 1);
                    }
                }
            }
        }

        return array_values(array_unique($set));
    }

    private static function extractGs1Gtin(string $compact): ?string
    {
        // Parenthesized human-readable GS1: (01)04792140000014...
        if (preg_match('/^\(01\)(\d{14})/', $compact, $m)) {
            return self::normalizeGtin14($m[1]);
        }

        // Raw GS1-128 / GS1 DataMatrix: 01 + 14-digit GTIN + extra AI data (length > 16)
        if (strlen($compact) > 16 && preg_match('/^01(\d{14})/', $compact, $m)) {
            return self::normalizeGtin14($m[1]);
        }

        return null;
    }

    private static function normalizeGtin14(string $gtin14): string
    {
        if (str_starts_with($gtin14, '0')) {
            return substr($gtin14, 1); // Standard 13-digit EAN-13
        }

        return $gtin14;
    }
}
