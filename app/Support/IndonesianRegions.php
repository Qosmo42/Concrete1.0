<?php

namespace App\Support;

use RuntimeException;

class IndonesianRegions
{
    /** @return array<string, string> */
    public function provinces(): array
    {
        return collect($this->rows('provinces.csv'))->mapWithKeys(fn (array $row): array => [$row[0] => $row[1]])->all();
    }

    /** @return array<string, string> */
    public function regencies(string $provinceCode): array
    {
        return collect($this->rows('regencies.csv'))->filter(fn (array $row): bool => $row[1] === $provinceCode)
            ->mapWithKeys(fn (array $row): array => [$row[0] => $row[2]])->all();
    }

    public function contains(string $provinceCode, string $regencyCode): bool
    {
        return array_key_exists($provinceCode, $this->provinces()) && array_key_exists($regencyCode, $this->regencies($provinceCode));
    }

    /** @return list<array<int, string>> */
    private function rows(string $filename): array
    {
        $file = fopen(resource_path('data/indonesia-regions/'.$filename), 'rb');
        if ($file === false) {
            throw new RuntimeException('Indonesian region data is unavailable.');
        }
        $rows = [];
        fgetcsv($file, escape: '');
        while (($row = fgetcsv($file, escape: '')) !== false) {
            if (count($row) < 2 || in_array(null, $row, true)) {
                fclose($file);
                throw new RuntimeException('Indonesian region data is invalid.');
            }
            $rows[] = $row;
        }
        fclose($file);

        return $rows;
    }
}
