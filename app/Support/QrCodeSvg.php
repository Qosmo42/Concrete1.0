<?php

namespace App\Support;

/**
 * Lightweight, zero-dependency ISO/IEC 18004 QR Code SVG generator (Byte mode, ECC Level L, Versions 1–4).
 * Supports payloads up to 78 bytes — ideal for Bee2Bix Delivery Verification QR codes.
 */
class QrCodeSvg
{
    /** @var array<int, array{size: int, dataCodewords: int, ecCodewords: int, align: array<int, int>}> */
    private const VERSIONS = [
        1 => ['size' => 21, 'dataCodewords' => 19, 'ecCodewords' => 7, 'align' => []],
        2 => ['size' => 25, 'dataCodewords' => 34, 'ecCodewords' => 10, 'align' => [6, 18]],
        3 => ['size' => 29, 'dataCodewords' => 55, 'ecCodewords' => 15, 'align' => [6, 22]],
        4 => ['size' => 33, 'dataCodewords' => 80, 'ecCodewords' => 20, 'align' => [6, 26]],
    ];

    public static function toSvg(string $text, int $pxSize = 112, string $darkColor = '#142B3B'): string
    {
        $bytes = array_values(unpack('C*', $text) ?: []);
        $len = count($bytes);

        $version = 4;
        foreach (self::VERSIONS as $v => $spec) {
            if ($len <= $spec['dataCodewords'] - 2) {
                $version = $v;
                break;
            }
        }
        if ($len > self::VERSIONS[4]['dataCodewords'] - 2) {
            $bytes = array_slice($bytes, 0, self::VERSIONS[4]['dataCodewords'] - 2);
            $len = count($bytes);
        }

        $spec = self::VERSIONS[$version];
        $size = $spec['size'];

        // 1. Encode Byte mode bitstream (0100 + 8-bit length + bytes + terminator + pad)
        $bits = [];
        self::pushBits($bits, 0b0100, 4);
        self::pushBits($bits, $len, 8);
        foreach ($bytes as $b) {
            self::pushBits($bits, $b, 8);
        }
        $maxBits = $spec['dataCodewords'] * 8;
        self::pushBits($bits, 0, min(4, $maxBits - count($bits)));
        while (count($bits) % 8 !== 0) {
            $bits[] = 0;
        }
        $codewords = [];
        for ($i = 0; $i < count($bits); $i += 8) {
            $val = 0;
            for ($j = 0; $j < 8; $j++) {
                $val = ($val << 1) | $bits[$i + $j];
            }
            $codewords[] = $val;
        }
        $padBytes = [0xEC, 0x11];
        $pIdx = 0;
        while (count($codewords) < $spec['dataCodewords']) {
            $codewords[] = $padBytes[$pIdx % 2];
            $pIdx++;
        }

        // 2. Append Reed-Solomon ECC codewords
        $ec = self::rsCompute($codewords, $spec['ecCodewords']);
        $allCodewords = array_merge($codewords, $ec);

        // 3. Build matrix & function patterns
        $matrix = array_fill(0, $size, array_fill(0, $size, 0));
        $isFunc = array_fill(0, $size, array_fill(0, $size, false));

        self::drawFinder($matrix, $isFunc, 0, 0, $size);
        self::drawFinder($matrix, $isFunc, $size - 7, 0, $size);
        self::drawFinder($matrix, $isFunc, 0, $size - 7, $size);

        // Timing patterns
        for ($i = 8; $i < $size - 8; $i++) {
            $bit = ($i % 2 === 0) ? 1 : 0;
            self::setFunc($matrix, $isFunc, 6, $i, $bit);
            self::setFunc($matrix, $isFunc, $i, 6, $bit);
        }

        // Alignment pattern (Versions 2-4)
        if (! empty($spec['align'])) {
            $c = $spec['align'][1];
            for ($dy = -2; $dy <= 2; $dy++) {
                for ($dx = -2; $dx <= 2; $dx++) {
                    $dist = max(abs($dx), abs($dy));
                    self::setFunc($matrix, $isFunc, $c + $dx, $c + $dy, $dist === 1 ? 0 : 1);
                }
            }
        }

        // Reserve format info areas + dark module
        for ($i = 0; $i <= 8; $i++) {
            if ($i !== 6) {
                $isFunc[8][$i] = true;
                $isFunc[$i][8] = true;
            }
        }
        for ($i = $size - 8; $i < $size; $i++) {
            $isFunc[8][$i] = true;
            $isFunc[$i][8] = true;
        }
        self::setFunc($matrix, $isFunc, 8, $size - 8, 1);

        // 4. Place data bits zig-zag upward/downward + apply Mask 0 ((r + c) % 2 === 0)
        $bitStream = [];
        foreach ($allCodewords as $cw) {
            for ($b = 7; $b >= 0; $b--) {
                $bitStream[] = ($cw >> $b) & 1;
            }
        }
        $bitIdx = 0;
        $upward = true;
        for ($right = $size - 1; $right >= 1; $right -= 2) {
            if ($right === 6) {
                $right = 5;
            }
            for ($vert = 0; $vert < $size; $vert++) {
                $y = $upward ? ($size - 1 - $vert) : $vert;
                for ($dx = 0; $dx < 2; $dx++) {
                    $x = $right - $dx;
                    if (! $isFunc[$y][$x]) {
                        $bit = $bitStream[$bitIdx] ?? 0;
                        $bitIdx++;
                        if ((($y + $x) % 2) === 0) {
                            $bit ^= 1;
                        }
                        $matrix[$y][$x] = $bit;
                    }
                }
            }
            $upward = ! $upward;
        }

        // 5. Write Format Information for ECC Level L (01) + Mask 0 (000) -> 0x77C4 (111011111000100)
        $fmt = 0b111011111000100;
        for ($i = 0; $i <= 5; $i++) {
            $matrix[$i][8] = ($fmt >> $i) & 1;
        }
        $matrix[7][8] = ($fmt >> 6) & 1;
        $matrix[8][8] = ($fmt >> 7) & 1;
        $matrix[8][7] = ($fmt >> 8) & 1;
        for ($i = 9; $i < 15; $i++) {
            $matrix[8][14 - $i] = ($fmt >> $i) & 1;
        }
        for ($i = 0; $i < 8; $i++) {
            $matrix[8][$size - 1 - $i] = ($fmt >> $i) & 1;
        }
        for ($i = 8; $i < 15; $i++) {
            $matrix[$size - 15 + $i][8] = ($fmt >> $i) & 1;
        }

        // 6. Render compact SVG path
        $quiet = 2;
        $viewSize = $size + ($quiet * 2);
        $path = '';
        for ($y = 0; $y < $size; $y++) {
            for ($x = 0; $x < $size; $x++) {
                if ($matrix[$y][$x] === 1) {
                    $px = $x + $quiet;
                    $py = $y + $quiet;
                    $path .= "M{$px},{$py}h1v1h-1z";
                }
            }
        }

        return '<svg xmlns="http://www.w3.org/2000/svg" width="' . $pxSize . '" height="' . $pxSize . '" viewBox="0 0 ' . $viewSize . ' ' . $viewSize . '" shape-rendering="crispEdges">'
            . '<rect width="100%" height="100%" fill="#ffffff" rx="2"/>'
            . '<path d="' . $path . '" fill="' . htmlspecialchars($darkColor, ENT_QUOTES, 'UTF-8') . '"/>'
            . '</svg>';
    }

    /** @param array<int, int> $bits */
    private static function pushBits(array &$bits, int $val, int $len): void
    {
        for ($i = $len - 1; $i >= 0; $i--) {
            $bits[] = ($val >> $i) & 1;
        }
    }

    private static function setFunc(array &$matrix, array &$isFunc, int $x, int $y, int $val): void
    {
        $matrix[$y][$x] = $val;
        $isFunc[$y][$x] = true;
    }

    private static function drawFinder(array &$matrix, array &$isFunc, int $ox, int $oy, int $size): void
    {
        for ($dy = -1; $dy <= 7; $dy++) {
            for ($dx = -1; $dx <= 7; $dx++) {
                $x = $ox + $dx;
                $y = $oy + $dy;
                if ($x < 0 || $y < 0 || $x >= $size || $y >= $size) {
                    continue;
                }
                $inOuter = $dx >= 0 && $dx <= 6 && $dy >= 0 && $dy <= 6;
                $dist = max(abs($dx - 3), abs($dy - 3));
                $val = ($inOuter && $dist !== 2) ? 1 : 0;
                self::setFunc($matrix, $isFunc, $x, $y, $val);
            }
        }
    }

    /**
     * @param array<int, int> $data
     * @return array<int, int>
     */
    private static function rsCompute(array $data, int $degree): array
    {
        $gen = [1];
        $root = 1;
        for ($i = 0; $i < $degree; $i++) {
            $next = array_fill(0, count($gen) + 1, 0);
            for ($j = 0; $j < count($gen); $j++) {
                $next[$j] ^= $gen[$j];
                $next[$j + 1] ^= self::gfMul($gen[$j], $root);
            }
            $gen = $next;
            $root = self::gfMul($root, 2);
        }

        $rem = array_fill(0, $degree, 0);
        foreach ($data as $b) {
            $factor = $b ^ array_shift($rem);
            $rem[] = 0;
            for ($i = 0; $i < $degree; $i++) {
                $rem[$i] ^= self::gfMul($gen[$i + 1], $factor);
            }
        }

        return $rem;
    }

    private static function gfMul(int $x, int $y): int
    {
        $z = 0;
        for ($i = 7; $i >= 0; $i--) {
            $z = ($z << 1) ^ ((($z >> 7) & 1) * 0x11D);
            $z ^= (($y >> $i) & 1) * $x;
        }

        return $z;
    }
}
