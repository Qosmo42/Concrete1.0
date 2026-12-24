<?php

namespace Tests\Support;

final class SyntheticPdf
{
    public static function bytes(int $trailingPadding = 0, ?string $embeddedFile = null): string
    {
        $content = "BT /F1 12 Tf 72 720 Td (Synthetic test document) Tj ET\n";
        $objects = [
            '<< /Type /Catalog /Pages 2 0 R'.($embeddedFile === null ? '' : ' /Names << /EmbeddedFiles << /Names [(synthetic.bin) 6 0 R] >> >>').' >>',
            '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
            '<< /Length '.strlen($content)." >>\nstream\n".$content.'endstream',
        ];
        if ($embeddedFile !== null) {
            $objects[] = '<< /Type /Filespec /F (synthetic.bin) /EF << /F 7 0 R >> >>';
            $objects[] = '<< /Type /EmbeddedFile /Subtype /application#2Foctet-stream /Length '.strlen($embeddedFile)." >>\nstream\n".$embeddedFile."\nendstream";
        }

        $pdf = "%PDF-1.7\n%\xE2\xE3\xCF\xD3\n";
        $offsets = [0];
        foreach ($objects as $index => $object) {
            $offsets[] = strlen($pdf);
            $pdf .= ($index + 1)." 0 obj\n".$object."\nendobj\n";
        }
        $xref = strlen($pdf);
        $pdf .= 'xref'."\n0 ".(count($objects) + 1)."\n0000000000 65535 f \n";
        foreach (array_slice($offsets, 1) as $offset) {
            $pdf .= sprintf("%010d 00000 n \n", $offset);
        }
        $pdf .= 'trailer'."\n<< /Size ".(count($objects) + 1).' /Root 1 0 R >>'."\nstartxref\n".$xref."\n%%EOF\n";

        if ($trailingPadding > 0) {
            $pdf .= '%'.str_repeat('x', $trailingPadding);
        }

        return $pdf;
    }
}
