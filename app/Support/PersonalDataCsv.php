<?php

namespace App\Support;

use Symfony\Component\HttpFoundation\StreamedResponse;

class PersonalDataCsv
{
    public static function download(array $sections, string $filename): StreamedResponse
    {
        return response()->streamDownload(function () use ($sections): void {
            $output = fopen('php://output', 'wb');
            fwrite($output, "\xEF\xBB\xBF");
            fputcsv($output, ['Kategori', 'Nomor Rekaman', 'Kolom', 'Nilai'], escape: '', eol: "\r\n");
            foreach ($sections as $category => $records) {
                $number = 0;
                foreach ($records as $record) {
                    $number++;
                    foreach ((array) $record as $field => $value) {
                        $value = (string) ($value ?? '');
                        if (preg_match('/^[\s\p{Z}\x{FEFF}]*[=+@-]|^[\t\r\n]/u', $value)) {
                            $value = "'".$value;
                        }
                        fputcsv($output, [$category, $number, $field, $value], escape: '', eol: "\r\n");
                    }
                }
            }
            fclose($output);
        }, $filename, ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'no-store', 'X-Content-Type-Options' => 'nosniff']);
    }
}
