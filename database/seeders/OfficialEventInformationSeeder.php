<?php

namespace Database\Seeders;

use App\Enums\CompetitionStatus;
use App\Enums\EventStatus;
use App\Models\Event;
use App\Models\Timeline;
use App\Support\OfficialCompetitionContent;
use Illuminate\Database\Seeder;

class OfficialEventInformationSeeder extends Seeder
{
    public function run(): void
    {
        $event = Event::query()->firstOrCreate(
            ['year' => 2027],
            self::eventDefinition(),
        );

        $competitionDefinitions = self::competitionDefinitions();

        $competitions = [];
        foreach ($competitionDefinitions as $slug => $definition) {
            $competitions[$slug] = $event->competitions()->firstOrCreate(
                ['slug' => $slug],
                [
                    ...$definition,
                    'status' => CompetitionStatus::Draft,
                ],
            );
            if ($competitions[$slug]->wasRecentlyCreated) {
                $content = OfficialCompetitionContent::definitions()[$slug];
                OfficialCompetitionContent::validate($content);
                $competitions[$slug]->forceFill([
                    'public_content' => $content,
                    'content_sync_fingerprint' => OfficialCompetitionContent::fingerprint($content),
                ])->save();
            }
        }

        $schedule = self::timelineDefinitions();

        foreach ($schedule as $key => $item) {
            $competition = $item['competition'] === null ? null : $competitions[$item['competition']];
            unset($item['competition']);

            $timeline = Timeline::query()->where('event_id', $event->id)->where('sync_key', $key)->first();
            if ($timeline === null && Timeline::query()->where('event_id', $event->id)->whereNull('sync_key')->where('title', $item['title'])->exists()) {
                continue;
            }
            $timeline ??= Timeline::query()->firstOrCreate(
                [
                    'event_id' => $event->id,
                    'sync_key' => $key,
                ],
                [
                    ...$item,
                    'event_id' => $event->id,
                    'competition_id' => $competition?->id,
                    'sync_key' => $key,
                ],
            );
            if ($timeline->wasRecentlyCreated) {
                $timeline->forceFill(['sync_fingerprint' => $timeline->fresh()->syncFingerprint()])->save();
            }
        }
    }

    /** @return array<string, mixed> */
    public static function eventDefinition(): array
    {
        return [
            'name' => 'PLAI COLLECTIVA 2027',
            'slug' => 'plai-collectiva-2027',
            'organizer' => 'Politeknik Artificial Intelligence Budi Mulia Dua',
            'description' => 'PLAI COLLECTIVA 2027 menghadirkan PLAI FLAGHUNT (Capture The Flag), PLAI CLASH (Mobile Legends), PLAITHON (Hackathon), dan PLAI SONIC (Band) untuk pelajar SMA, SMK, MA, dan sederajat. Play Together, PLAI Forever. Pendaftaran dijadwalkan pada 10 Desember 2026–10 Januari 2027. Informasi lengkap akan diumumkan oleh panitia.',
            'venue' => 'Politeknik Artificial Intelligence Budi Mulia Dua',
            'start_at' => '2027-01-14 00:00:00+07:00',
            'end_at' => '2027-01-17 00:00:00+07:00',
            'status' => EventStatus::Draft,
        ];
    }

    /** @return array<string, array<string, mixed>> */
    public static function timelineDefinitions(): array
    {
        $schedule = [
            [
                'competition' => null,
                'title' => 'Pembukaan pendaftaran',
                'description' => 'Pendaftaran seluruh perlombaan dibuka pukul 00.00 WIB.',
                'starts_at' => '2026-12-10 00:00:00+07:00',
                'ends_at' => null,
                'location' => null,
                'sort_order' => 1,
            ],
            [
                'competition' => 'plaithon',
                'title' => 'Webinar Hackathon',
                'description' => 'Webinar PLAITHON terbuka untuk umum. Jam dan tautan belum diumumkan.',
                'starts_at' => '2027-01-07 00:00:00+07:00',
                'ends_at' => null,
                'location' => null,
                'sort_order' => 2,
            ],
            [
                'competition' => null,
                'title' => 'Pendaftaran ditutup',
                'description' => 'Pendaftaran seluruh perlombaan ditutup pukul 00.00 WIB. Pengiriman pada atau setelah batas ini tidak diterima.',
                'starts_at' => '2027-01-10 00:00:00+07:00',
                'ends_at' => null,
                'location' => null,
                'sort_order' => 3,
            ],
            [
                'competition' => null,
                'title' => 'Pengumuman 10 finalis',
                'description' => 'Pengumuman 10 finalis PLAITHON dan 10 finalis PLAI SONIC. Jam belum diumumkan.',
                'starts_at' => '2027-01-11 00:00:00+07:00',
                'ends_at' => '2027-01-11 00:00:00+07:00',
                'location' => null,
                'sort_order' => 4,
            ],
            [
                'competition' => 'plaithon',
                'title' => 'Rapat teknis PLAITHON',
                'description' => 'Rapat teknis daring PLAITHON. Jam dan tautan belum diumumkan.',
                'starts_at' => '2027-01-12 00:00:00+07:00',
                'ends_at' => '2027-01-12 00:00:00+07:00',
                'location' => 'Daring',
                'sort_order' => 5,
            ],
            [
                'competition' => 'plai-clash',
                'title' => 'Rapat teknis PLAI CLASH',
                'description' => 'Technical Meeting Online PLAI CLASH. Jam dan tautan belum diumumkan.',
                'starts_at' => '2027-01-12 00:00:00+07:00',
                'ends_at' => '2027-01-12 00:00:00+07:00',
                'location' => 'Daring',
                'sort_order' => 6,
            ],
            [
                'competition' => 'plai-sonic',
                'title' => 'Rapat teknis PLAI SONIC',
                'description' => 'Technical Meeting Online PLAI SONIC. Jam dan tautan belum diumumkan.',
                'starts_at' => '2027-01-12 00:00:00+07:00',
                'ends_at' => '2027-01-12 00:00:00+07:00',
                'location' => 'Daring',
                'sort_order' => 7,
            ],
            [
                'competition' => 'plai-flaghunt',
                'title' => 'Rapat teknis PLAI FLAGHUNT',
                'description' => 'Technical Meeting Offline, penyerahan laptop, dan warming up PLAI FLAGHUNT. Jam belum diumumkan.',
                'starts_at' => '2027-01-13 00:00:00+07:00',
                'ends_at' => '2027-01-13 00:00:00+07:00',
                'location' => 'Luring',
                'sort_order' => 8,
            ],
            [
                'competition' => null,
                'title' => 'Opening Ceremony',
                'description' => 'Hari ke-1 PLAI COLLECTIVA 2027. Jam belum diumumkan.',
                'starts_at' => '2027-01-14 00:00:00+07:00',
                'ends_at' => '2027-01-14 00:00:00+07:00',
                'location' => null,
                'sort_order' => 9,
            ],
            [
                'competition' => 'plai-flaghunt',
                'title' => 'Kompetisi PLAI FLAGHUNT',
                'description' => 'Hari ke-1: kompetisi PLAI FLAGHUNT. Jam mulai dan selesai belum diumumkan.',
                'starts_at' => '2027-01-14 00:00:00+07:00',
                'ends_at' => '2027-01-14 00:00:00+07:00',
                'location' => null,
                'sort_order' => 10,
            ],
            [
                'competition' => 'plai-clash',
                'title' => 'Babak Utama PLAI CLASH',
                'description' => 'Hari ke-3: babak utama Mobile Legends. Jam mulai dan selesai belum diumumkan.',
                'starts_at' => '2027-01-16 00:00:00+07:00',
                'ends_at' => '2027-01-16 00:00:00+07:00',
                'location' => 'Auditorium PLAI BMD',
                'sort_order' => 12,
            ],
            [
                'competition' => 'plaithon',
                'title' => 'Presentasi dan Demo PLAITHON',
                'description' => 'Hari ke-2: presentasi dan demonstrasi PLAITHON. Jam mulai dan selesai belum diumumkan.',
                'starts_at' => '2027-01-15 00:00:00+07:00',
                'ends_at' => '2027-01-15 00:00:00+07:00',
                'location' => null,
                'sort_order' => 11,
            ],
            [
                'competition' => 'plai-sonic',
                'title' => 'Penampilan 10 Finalis PLAI SONIC',
                'description' => 'Hari ke-4: penampilan 10 finalis PLAI SONIC. Jam mulai dan selesai belum diumumkan.',
                'starts_at' => '2027-01-17 00:00:00+07:00',
                'ends_at' => '2027-01-17 00:00:00+07:00',
                'location' => null,
                'sort_order' => 13,
            ],
            [
                'competition' => null,
                'title' => 'Awarding Day',
                'description' => 'Hari ke-4: penghargaan bagi pemenang. Jam belum diumumkan.',
                'starts_at' => '2027-01-17 00:00:00+07:00',
                'ends_at' => '2027-01-17 00:00:00+07:00',
                'location' => null,
                'sort_order' => 14,
            ],
        ];

        return array_combine(['registration_open', 'plaithon_webinar', 'registration_close', 'finalists_announcement', 'plaithon_technical_meeting', 'clash_technical_meeting', 'sonic_technical_meeting', 'flaghunt_technical_meeting', 'opening_ceremony', 'flaghunt_competition', 'clash_competition', 'plaithon_final', 'sonic_final', 'awarding'], $schedule);
    }

    /** @return array<string, array<string, mixed>> */
    public static function competitionDefinitions(): array
    {
        $definitions = [
            'plai-flaghunt' => [
                'name' => 'PLAI FLAGHUNT',
                'short_description' => 'Kompetisi Capture The Flag (CTF) di bidang keamanan siber.',
                'description' => 'Tim beranggotakan 2–3 peserta memecahkan tantangan keamanan digital dan mengumpulkan flag. Rapat teknis luring pada 13 Januari 2027 dan kompetisi pada 14 Januari 2027. Peserta membawa laptop dengan aplikasi yang siap digunakan secara luring. Sistem operasi bebas. AI, termasuk AI lokal, dilarang selama lomba. Write-up wajib dikumpulkan dalam waktu 30 menit. Tiga tim teratas mempresentasikan proses penyelesaiannya. Jika skor sama, peringkat ditentukan berdasarkan jumlah tantangan selesai, lalu waktu tercepat mencapai skor akhir. Bobot penilaian write-up akan diumumkan panitia.',
                'competition_starts_at' => '2027-01-14 00:00:00+07:00',
                'competition_ends_at' => '2027-01-14 00:00:00+07:00',
                'sort_order' => 1,
            ],
            'plai-clash' => [
                'name' => 'PLAI CLASH',
                'short_description' => 'Kompetisi Mobile Legends dengan format eliminasi.',
                'description' => 'Kompetisi Mobile Legends menggunakan sistem gugur dengan lima pemain per tim, termasuk kapten. Kapten mengikuti rapat teknis daring pada 12 Januari 2027. Kualifikasi berlangsung daring, sedangkan babak utama berlangsung pada 16 Januari 2027 di auditorium. Bagan pertandingan mengikuti jumlah tim yang mendaftar.',
                'competition_starts_at' => '2027-01-16 00:00:00+07:00',
                'competition_ends_at' => '2027-01-16 00:00:00+07:00',
                'sort_order' => 2,
            ],
            'plaithon' => [
                'name' => 'PLAITHON',
                'short_description' => 'Kompetisi Hackathon dengan tahap awal pengumpulan proposal.',
                'description' => "Tim beranggotakan 2–5 peserta mengembangkan solusi teknologi untuk pengelolaan sampah, pengolahan limbah, atau pemantauan kualitas udara. Proposal menjelaskan masalah, calon pengguna, solusi, dan rencana teknologi. Webinar pada 7 Januari, pengumuman sepuluh finalis pada 11 Januari, rapat teknis daring pada 12 Januari, dan final pada 15 Januari 2027.\n\nFinalis mempresentasikan dan mendemonstrasikan prototipe selama 10 menit, dilanjutkan tanya jawab 5 menit. Penilaian meliputi inovasi dan kreativitas 30%, manfaat dan dampak 25%, implementasi teknologi 20%, presentasi 15%, dan antarmuka serta pengalaman pengguna 10%.\n\nAI boleh membantu pengembangan. Catat alat, tujuan, masukan dan keluaran yang relevan, pekerjaan tim, serta cara verifikasi. Tim yang tidak menggunakan AI menyertakan pernyataan singkat.",
                'competition_starts_at' => '2027-01-15 00:00:00+07:00',
                'competition_ends_at' => '2027-01-15 00:00:00+07:00',
                'sort_order' => 3,
            ],
            'plai-sonic' => [
                'name' => 'PLAI SONIC',
                'short_description' => 'Kompetisi band dengan tahap awal pengumpulan video rekaman.',
                'description' => "Band beranggotakan 3–8 personel mengikuti audisi video melalui tautan Google Drive sebelum pendaftaran ditutup pada 10 Januari. Video dapat direkam secara mandiri atau di BMD Music. Sepuluh finalis diumumkan pada 11 Januari, mengikuti rapat teknis daring 12 Januari, dan tampil langsung pada 17 Januari 2027.\n\nPenilaian audisi: vokal dan penguasaan instrumen 25%, teknik dan musikalitas 30%, kekompakan dan harmonisasi 20%, kreativitas dan aransemen 15%, interpretasi lagu 10%. Penilaian final: vokal dan penguasaan instrumen 30%, teknik dan musikalitas 25%, kekompakan dan harmonisasi 20%, kreativitas dan aransemen 15%, penguasaan panggung 10%. Jika nilai final seri, juri membandingkan nilai vokal dan instrumen, lalu teknik dan musikalitas. Jika masih sama, juri bermusyawarah.",
                'competition_starts_at' => '2027-01-17 00:00:00+07:00',
                'competition_ends_at' => '2027-01-17 00:00:00+07:00',
                'sort_order' => 4,
            ],
        ];

        return array_map(static fn (array $definition): array => [
            ...$definition,
            'registration_opens_at' => '2026-12-10 00:00:00+07:00',
            'registration_closes_at' => '2027-01-10 00:00:00+07:00',
        ], $definitions);
    }
}
