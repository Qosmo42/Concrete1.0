<?php

namespace App\Support;

use InvalidArgumentException;

class OfficialCompetitionContent
{
    /** @param array<mixed> $content */
    public static function fingerprint(array $content): string
    {
        $normalize = function (array $value) use (&$normalize): array {
            if (! array_is_list($value)) {
                ksort($value);
            }
            foreach ($value as $key => $item) {
                if (is_array($item)) {
                    $value[$key] = $normalize($item);
                }
            }

            return $value;
        };

        return hash('sha256', json_encode($normalize($content), JSON_THROW_ON_ERROR));
    }

    /** @return array<string, array<string, mixed>> */
    public static function definitions(): array
    {
        return [
            'plai-flaghunt' => [
                'sections' => [
                    ['id' => 'journey', 'title' => 'Perjalanan kompetisimu', 'items' => ['Pendaftaran tim', 'Technical Meeting luring dan pemeriksaan laptop', 'Dua sesi tantangan', 'Penyusunan dan pengumpulan write-up', 'Presentasi tiga tim teratas dan penjurian']],
                    ['id' => 'rules', 'title' => 'Aturan main', 'items' => ['Bawa laptop dengan aplikasi yang siap digunakan secara luring. Sistem operasi bebas.', 'Penggunaan AI, termasuk AI lokal, dilarang saat kompetisi.', 'Write-up wajib dikumpulkan setelah kompetisi. Peserta diberi waktu 30 menit untuk menyusunnya. Peserta yang tidak mengumpulkan dinyatakan gugur.', 'Jika skor sama, peringkat ditentukan berdasarkan jumlah tantangan yang diselesaikan, lalu waktu tercepat mencapai skor akhir.']],
                ],
                'judging' => [],
            ],
            'plaithon' => [
                'sections' => [
                    ['id' => 'themes', 'title' => 'Pilih tantanganmu', 'items' => ['Pengelolaan sampah', 'Pengolahan limbah', 'Pemantauan kualitas udara']],
                    ['id' => 'journey', 'title' => 'Perjalanan kompetisimu', 'items' => ['Pendaftaran dan pengumpulan proposal', 'Webinar PLAITHON', 'Seleksi proposal dan pengumuman sepuluh finalis', 'Technical Meeting daring', 'Presentasi dan demonstrasi prototipe di final']],
                    ['id' => 'rules', 'title' => 'Aturan main', 'items' => ['Proposal menjelaskan masalah, calon pengguna, solusi, dan rencana teknologi.', 'Finalis mendapat 10 menit presentasi dan demonstrasi serta 5 menit tanya jawab.', 'Penggunaan AI harus dicatat beserta alat, tujuan, masukan, keluaran yang relevan, pengembangan sendiri dan cara verifikasi. Tim yang tidak menggunakan AI menyertakan pernyataan singkat.']],
                ],
                'judging' => [self::stage('final', 'Penilaian final', [['innovation', 'Inovasi dan kreativitas', 30], ['impact', 'Manfaat dan dampak', 25], ['technology', 'Implementasi teknologi', 20], ['presentation', 'Presentasi', 15], ['ux', 'Antarmuka dan pengalaman pengguna', 10]])],
            ],
            'plai-clash' => [
                'sections' => [
                    ['id' => 'journey', 'title' => 'Perjalanan kompetisimu', 'items' => ['Pendaftaran tim', 'Technical Meeting daring yang diikuti kapten', 'Verifikasi identitas pemain', 'Kualifikasi daring', 'Turnamen sistem gugur di auditorium', 'Verifikasi hasil dan penghargaan']],
                    ['id' => 'rules', 'title' => 'Aturan main', 'items' => ['Lima pemain termasuk kapten dalam satu tim.', 'Bagan pertandingan menyesuaikan jumlah peserta.']],
                ],
                'judging' => [],
            ],
            'plai-sonic' => [
                'sections' => [
                    ['id' => 'journey', 'title' => 'Perjalanan kompetisimu', 'items' => ['Pendaftaran dan pengumpulan tautan Google Drive audisi video', 'Seleksi audisi dan pengumuman sepuluh finalis', 'Technical Meeting daring', 'Konfirmasi final dan penampilan langsung', 'Penjurian dan penghargaan']],
                    ['id' => 'rules', 'title' => 'Aturan main', 'items' => ['Rekaman audisi dapat dibuat secara mandiri atau di BMD Music.', 'Jika nilai final sama, bandingkan nilai vokal dan instrumen, kemudian teknik dan musikalitas. Jika masih sama, juri bermusyawarah.']],
                ],
                'judging' => [
                    self::stage('audition', 'Audisi video', [['vocal', 'Vokal dan penguasaan instrumen', 25], ['technique', 'Teknik dan musikalitas', 30], ['teamwork', 'Kekompakan dan harmonisasi', 20], ['creativity', 'Kreativitas dan aransemen', 15], ['interpretation', 'Interpretasi lagu', 10]]),
                    self::stage('final', 'Final panggung', [['vocal', 'Vokal dan penguasaan instrumen', 30], ['technique', 'Teknik dan musikalitas', 25], ['teamwork', 'Kekompakan dan harmonisasi', 20], ['creativity', 'Kreativitas dan aransemen', 15], ['stage', 'Penguasaan panggung', 10]]),
                ],
            ],
        ];
    }

    /**
     * @param  list<array{string, string, int}>  $criteria
     * @return array{id: string, title: string, finalized: bool, criteria: list<array{id: string, label: string, weight: int}>}
     */
    private static function stage(string $id, string $title, array $criteria): array
    {
        return ['id' => $id, 'title' => $title, 'finalized' => true, 'criteria' => array_map(fn (array $item): array => ['id' => $item[0], 'label' => $item[1], 'weight' => $item[2]], $criteria)];
    }

    /**
     * @param  array<string, mixed>  $content
     *
     * @phpstan-assert array{sections: list<array{id: string, title: string, items: list<string>}>, judging: list<array{id: string, title: string, finalized: bool, criteria: list<array{id: string, label: string, weight: int}>}>} $content
     */
    public static function validate(array $content): void
    {
        $rules = [
            'sections' => ['required', 'array'], 'sections.*.id' => ['required', 'string', 'distinct'],
            'sections.*.title' => ['required', 'string'], 'sections.*.items' => ['required', 'array'], 'sections.*.items.*' => ['required', 'string'],
            'judging' => ['present', 'array'], 'judging.*.id' => ['required', 'string', 'distinct'],
            'judging.*.title' => ['required', 'string'], 'judging.*.finalized' => ['required', 'boolean'],
            'judging.*.criteria' => ['required', 'array', 'min:1'], 'judging.*.criteria.*.id' => ['required', 'string'],
            'judging.*.criteria.*.label' => ['required', 'string'], 'judging.*.criteria.*.weight' => ['required', 'integer', 'min:0', 'max:100'],
        ];
        validator($content, $rules)->validate();
        if (! array_is_list($content['sections']) || ! array_is_list($content['judging'])) {
            throw new InvalidArgumentException('Content sections and judging stages must be ordered lists.');
        }
        foreach ($content['sections'] as $section) {
            if (! array_is_list($section['items'])) {
                throw new InvalidArgumentException('Content items must be an ordered list.');
            }
        }
        foreach ($content['judging'] as $stage) {
            if (! is_bool($stage['finalized']) || ! array_is_list($stage['criteria'])) {
                throw new InvalidArgumentException('Judging stages must have a boolean status and ordered criteria.');
            }
            foreach ($stage['criteria'] as $criterion) {
                if (! is_int($criterion['weight'])) {
                    throw new InvalidArgumentException('Judging weights must be whole numbers.');
                }
            }
            $ids = array_column($stage['criteria'], 'id');
            if (count($ids) !== count(array_unique($ids)) || ($stage['finalized'] && array_sum(array_column($stage['criteria'], 'weight')) !== 100)) {
                throw new InvalidArgumentException('Judging criteria must have unique identifiers and finalized weights must total 100%.');
            }
        }
    }
}
