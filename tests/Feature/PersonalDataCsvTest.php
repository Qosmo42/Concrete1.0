<?php

namespace Tests\Feature;

use App\Support\PersonalDataCsv;
use Tests\TestCase;

class PersonalDataCsvTest extends TestCase
{
    public function test_csv_preserves_unicode_and_quoted_values_and_neutralizes_formulas(): void
    {
        $values = ['name' => 'Dewi, "健康"', 'notes' => "Baris satu\nBaris dua", 'empty' => null,
            'formula' => '=1+1', 'spaced' => '  @SUM(1)', 'tab' => "\tvalue", 'phone' => '+628123', 'negative' => '-1'];
        $response = PersonalDataCsv::download(['profile' => [$values]], 'hai-data-pribadi.csv');
        ob_start();
        try {
            $response->sendContent();
            $csv = ob_get_contents();
        } finally {
            ob_end_clean();
        }
        $this->assertStringStartsWith("\xEF\xBB\xBF", $csv);
        $this->assertSame('text/csv; charset=UTF-8', $response->headers->get('Content-Type'));
        $this->assertStringContainsString('no-store', $response->headers->get('Cache-Control'));
        $stream = fopen('php://memory', 'w+');
        fwrite($stream, substr($csv, 3));
        rewind($stream);
        $this->assertSame(['Kategori', 'Nomor Rekaman', 'Kolom', 'Nilai'], fgetcsv($stream, escape: ''));
        foreach ($values as $field => $value) {
            $expected = in_array($field, ['formula', 'spaced', 'tab', 'phone', 'negative'], true) ? "'".$value : (string) $value;
            $this->assertSame(['profile', '1', $field, $expected], fgetcsv($stream, escape: ''));
        }
        $this->assertFalse(fgetcsv($stream, escape: ''));
        fclose($stream);
    }
}
