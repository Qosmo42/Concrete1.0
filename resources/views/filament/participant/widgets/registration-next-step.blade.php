<x-filament-widgets::widget>
    @php
        $status = $registration?->status;
        $canContinue = in_array($status, [\App\Enums\RegistrationStatus::Draft, \App\Enums\RegistrationStatus::RevisionRequired], true);
        $terminal = in_array($status, [\App\Enums\RegistrationStatus::Approved, \App\Enums\RegistrationStatus::Rejected, \App\Enums\RegistrationStatus::Withdrawn], true);
        $requirementsComplete = $registration && $checklist !== [] && $completedCount === count($checklist);
        $lastDocumentAt = $registration?->documents->filter(fn ($document) => $document->upload_status === 'uploaded' && $document->security_status === 'clean')->max('uploaded_at');
        $withdrawnAt = $status === \App\Enums\RegistrationStatus::Withdrawn
            ? $registration?->statusHistory->firstWhere('to_status', \App\Enums\RegistrationStatus::Withdrawn->value)?->created_at : null;
        $journey = [
            ['label' => 'Daftar', 'done' => (bool) $registration, 'date' => $registration?->created_at],
            ['label' => $status === \App\Enums\RegistrationStatus::Approved ? 'Dokumen dikirim' : 'Dokumen', 'done' => $status === \App\Enums\RegistrationStatus::Approved ? $registration?->submitted_at !== null : $requirementsComplete, 'date' => $status === \App\Enums\RegistrationStatus::Approved ? $registration?->submitted_at : ($requirementsComplete ? $lastDocumentAt : null)],
            ['label' => 'Dikirim', 'done' => $registration?->submitted_at !== null, 'date' => $registration?->submitted_at],
            ['label' => $status === \App\Enums\RegistrationStatus::Withdrawn ? 'Dibatalkan' : 'Keputusan', 'done' => $terminal, 'date' => $withdrawnAt ?? ($terminal ? $registration?->reviewed_at : null)],
        ];
        $competitionArt = match ($registration?->competition?->slug) {
            'plai-flaghunt' => 'ctf-hero.png', 'plaithon' => 'hackathon-hero.png',
            'plai-clash' => 'mlbb-hero.png', 'plai-sonic' => 'band-hero.png', default => null,
        };
    @endphp

    <div class="collectiva-dashboard">
        <header class="collectiva-dashboard-welcome">
            <h1>Selamat datang, {{ str(auth()->user()?->name ?? 'Peserta')->before(' ') }}! <span aria-hidden="true">👋</span></h1>
            <p>Pantau pendaftaran tim, jadwal kegiatan, dan informasi terbaru PLAI COLLECTIVA di sini.</p>
        </header>

        <section class="collectiva-dashboard-hero" aria-label="PLAI COLLECTIVA">
            <div class="collectiva-dashboard-hero-copy">
                <p>{{ $event?->name ?? 'PLAI COLLECTIVA' }}</p>
                <strong>PLAY TOGETHER.<br>PLAI FOREVER.</strong>
                <span aria-hidden="true"></span>
            </div>
            <img src="{{ asset('images/collectiva/mascot/helpful.png') }}" alt="" loading="eager" />
        </section>

        <div class="collectiva-dashboard-grid">
            <section class="collectiva-dashboard-card" aria-labelledby="dashboard-registration-title">
                <h2 id="dashboard-registration-title"><x-filament::icon icon="heroicon-o-trophy" /> Pendaftaran Saya</h2>
                <div class="collectiva-dashboard-card-body collectiva-dashboard-registration">
                    @if ($registration)
                        <div class="collectiva-dashboard-registration-top">
                            @if ($competitionArt)<img class="collectiva-dashboard-competition-art" src="{{ asset('images/collectiva/competitions/'.$competitionArt) }}" alt="" />@endif
                            <div class="collectiva-dashboard-registration-name"><strong>{{ $registration->competition->name }}</strong><span>Tim: {{ $registration->team_name ?: 'Belum diberi nama' }}</span></div>
                            <x-filament::badge :color="$status->getColor()">{{ $status->getLabel() }}</x-filament::badge>
                        </div>
                        <p class="collectiva-dashboard-code">No. pendaftaran <strong>{{ $registration->registration_code }}</strong><button type="button" x-data="{}" data-code="{{ $registration->registration_code }}" x-on:click="navigator.clipboard.writeText($el.dataset.code)" aria-label="Salin nomor pendaftaran">Salin</button></p>
                        @if ($canContinue && $checklist !== [])
                            <p class="collectiva-dashboard-progress-label">Kelengkapan <strong>{{ $completedCount }}/{{ count($checklist) }}</strong></p>
                            <progress max="{{ count($checklist) }}" value="{{ $completedCount }}" aria-label="Kelengkapan persyaratan"></progress>
                        @endif
                        @if ($status === \App\Enums\RegistrationStatus::RevisionRequired && $registration->review_notes)
                            <p class="collectiva-dashboard-note">Arahan panitia: {{ $registration->review_notes }}</p>
                        @endif
                        @if ($status === \App\Enums\RegistrationStatus::Approved && ! $requirementsComplete)
                            <p class="collectiva-dashboard-note">Beberapa persyaratan saat ini belum lengkap menurut data tersimpan. Keputusan panitia tetap tercatat sebagai diterima.</p>
                        @endif
                        <a class="collectiva-dashboard-card-link" href="{{ $registrationUrl }}">{{ $canContinue ? 'Lanjutkan Pendaftaran' : 'Lihat Detail Pendaftaran' }} <span aria-hidden="true">→</span></a>
                    @else
                        <p>Belum ada pendaftaran untuk edisi aktif. Pilih kompetisi untuk memulai timmu.</p>
                        <a class="collectiva-dashboard-card-link" href="{{ \App\Filament\Participant\Pages\ChooseCompetition::getUrl() }}">Pilih Kompetisi <span aria-hidden="true">→</span></a>
                    @endif
                </div>
            </section>

            <section class="collectiva-dashboard-card" aria-labelledby="dashboard-agenda-title">
                <h2 id="dashboard-agenda-title"><x-filament::icon icon="heroicon-o-calendar-days" /> Agenda Berikutnya</h2>
                <div class="collectiva-dashboard-card-body collectiva-dashboard-agenda">
                    @if ($nextAgenda)
                        <strong>{{ $nextAgenda->title }}</strong>
                        <p><x-filament::icon icon="heroicon-o-calendar-days" /> {{ $nextAgenda->starts_at->timezone('Asia/Jakarta')->translatedFormat('d F Y') }}</p>
                        @if ($nextAgenda->competition)<p>{{ $nextAgenda->competition->name }}</p>@endif
                    @else
                        <strong>Belum ada agenda mendatang</strong>
                        <p>Jadwal resmi akan muncul di sini setelah tersedia.</p>
                    @endif
                    <a class="collectiva-dashboard-card-link" href="{{ \App\Filament\Participant\Pages\ActivitySchedule::getUrl() }}">Lihat Jadwal <span aria-hidden="true">→</span></a>
                </div>
            </section>

            <section class="collectiva-dashboard-card" aria-labelledby="dashboard-journey-title">
                <h2 id="dashboard-journey-title"><x-filament::icon icon="heroicon-o-clock" /> Perjalanan Pendaftaran</h2>
                <div class="collectiva-dashboard-card-body">
                    <ol class="collectiva-dashboard-journey">
                        @foreach ($journey as $step)
                            <li class="{{ $step['done'] ? 'is-done' : '' }} {{ $step['label'] === 'Keputusan' && $status === \App\Enums\RegistrationStatus::Rejected ? 'is-rejected' : '' }}">
                                <span class="collectiva-dashboard-journey-dot" aria-hidden="true">{{ $step['done'] ? '✓' : $loop->iteration }}</span>
                                <strong>{{ $step['label'] }}</strong>
                                <small>{{ $step['date']?->timezone('Asia/Jakarta')->translatedFormat('d M Y') ?? 'Menunggu' }}</small>
                            </li>
                        @endforeach
                    </ol>
                    @if ($registration && $canContinue)<p class="collectiva-dashboard-note">{{ $nextStep }} @if ($status === \App\Enums\RegistrationStatus::RevisionRequired && $registration->competition->revision_deadline_at) Batas revisi: {{ $registration->competition->revision_deadline_at->timezone('Asia/Jakarta')->translatedFormat('d M Y H:i') }} WIB. @endif</p>@endif
                </div>
            </section>

            <section class="collectiva-dashboard-card" aria-labelledby="dashboard-announcements-title">
                <h2 id="dashboard-announcements-title"><x-filament::icon icon="heroicon-o-megaphone" /> Pengumuman Terbaru <a href="{{ \App\Filament\Participant\Pages\ParticipantAnnouncements::getUrl() }}">Lihat Semua <span aria-hidden="true">→</span></a></h2>
                <div class="collectiva-dashboard-card-body collectiva-dashboard-announcements">
                    @forelse ($announcements as $announcement)
                        <a href="{{ \App\Filament\Participant\Pages\ParticipantAnnouncementDetail::getUrl(['announcement' => $announcement->slug]) }}">
                            <x-filament::icon icon="heroicon-o-document-text" />
                            <span><strong>{{ $announcement->title }}</strong><small>{{ $announcement->category->definition()['label'] }} · {{ $announcement->published_at?->timezone('Asia/Jakarta')->translatedFormat('d M Y') }}</small></span>
                            <span aria-hidden="true">›</span>
                        </a>
                    @empty
                        <p>Belum ada pengumuman resmi yang dipublikasikan.</p>
                    @endforelse
                </div>
            </section>
        </div>

        <section class="collectiva-dashboard-quick" aria-labelledby="dashboard-quick-title">
            <h2 id="dashboard-quick-title">Akses Cepat</h2>
            <nav aria-label="Akses cepat peserta">
                @if ($registration)
                    <a href="{{ $registrationUrl }}"><x-filament::icon icon="heroicon-o-user-group" /> Tim Saya</a>
                    <a href="{{ \App\Filament\Participant\Resources\RegistrationResource::getUrl('documents', ['record' => $registration]) }}"><x-filament::icon icon="heroicon-o-document-text" /> Dokumen Saya</a>
                @else
                    <a href="{{ \App\Filament\Participant\Pages\ChooseCompetition::getUrl() }}"><x-filament::icon icon="heroicon-o-trophy" /> Pilih Kompetisi</a>
                @endif
                <a href="{{ \App\Filament\Participant\Pages\ActivitySchedule::getUrl() }}"><x-filament::icon icon="heroicon-o-calendar-days" /> Jadwal Kegiatan</a>
                <a href="{{ \App\Filament\Participant\Pages\CompetitionGuide::getUrl() }}"><x-filament::icon icon="heroicon-o-book-open" /> Panduan Lomba</a>
                <a href="{{ \App\Filament\Participant\Pages\HelpCenter::getUrl() }}"><x-filament::icon icon="heroicon-o-question-mark-circle" /> Pusat Bantuan</a>
            </nav>
        </section>
    </div>
</x-filament-widgets::widget>
