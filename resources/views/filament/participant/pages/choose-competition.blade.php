<x-filament-panels::page>
    <div class="collectiva-choose-page">
        <div class="collectiva-participant-banner" role="note">
            <div class="collectiva-banner-rule">
                <span class="collectiva-banner-icon" aria-hidden="true">
                    <x-filament::icon icon="heroicon-o-information-circle" />
                </span>
                <div class="collectiva-banner-copy">
                    <strong>Satu Akun, Satu Tim, Satu Kompetisi</strong>
                    <p>Setiap akun dapat mengelola satu tim pada satu kompetisi di edisi aktif.</p>
                </div>
            </div>
            @if ($event)
                <div class="collectiva-banner-edition">
                    <span class="collectiva-banner-edition-label">Edisi Aktif</span>
                    <strong>{{ $event->name }}</strong>
                    @if ($event->start_at && $event->end_at)
                        <p>
                            <x-filament::icon icon="heroicon-o-calendar-days" aria-hidden="true" />
                            <span>Pelaksanaan: {{ $event->start_at->timezone('Asia/Jakarta')->translatedFormat('d M Y') }} – {{ $event->end_at->timezone('Asia/Jakarta')->translatedFormat('d M Y') }}</span>
                        </p>
                    @endif
                </div>
            @endif
        </div>

        @if (! $registration)
            <x-filament::section :compact="true" class="collectiva-consent-section">
                <div class="collectiva-consent-box">
                    <div class="collectiva-consent-copy">
                        <div class="collectiva-consent-heading">
                            <span class="collectiva-consent-icon" aria-hidden="true">
                                <x-filament::icon icon="heroicon-o-shield-check" />
                            </span>
                            <h2>Persetujuan melalui sekolah</h2>
                            <span class="collectiva-consent-tag">Wajib</span>
                        </div>
                        <p>Sebelum memasukkan data anggota tim, pastikan sekolah telah memfasilitasi persetujuan orang tua atau wali yang sah bagi peserta di bawah 18 tahun. Peserta dewasa menyetujui pemrosesan datanya sendiri.</p>
                    </div>
                    <div class="collectiva-consent-control">
                        <label class="collectiva-consent-checkbox">
                            <input type="checkbox" wire:model="schoolConsentConfirmed" />
                            <span>Saya mengonfirmasi persetujuan yang berlaku telah dipenuhi melalui sekolah.</span>
                        </label>
                        @error('schoolConsentConfirmed')
                            <p class="collectiva-consent-error" role="alert">
                                <x-filament::icon icon="heroicon-o-exclamation-circle" aria-hidden="true" />
                                <span>{{ $message }}</span>
                            </p>
                        @enderror
                    </div>
                </div>
            </x-filament::section>
        @endif

        <div class="collectiva-competition-layout">
            <div @class(['collectiva-competition-grid', 'collectiva-competition-grid--single' => $competitions->count() === 1])>
                @forelse ($competitions as $competition)
                    @php
                        $availability = $availabilityResolver->forCompetition($competition);
                        $isSelected = $registration && $registration->competition_id === $competition->id;
                        $art = \App\Support\ParticipantPortalContent::competitionArt($competition->slug);
                        $teamSize = \App\Support\ParticipantPortalContent::teamSizeLabel($competition);
                        $feeLabel = \App\Support\ParticipantPortalContent::feeLabel($competition);
                    @endphp
                    <x-filament::section :compact="true" @class(['collectiva-competition-card', 'collectiva-competition-selected' => $isSelected])>
                        <div class="collectiva-card-media">
                            @if ($art)
                                <img class="collectiva-competition-art" src="{{ asset('images/collectiva/competitions/'.$art) }}" alt="" loading="lazy" />
                            @else
                                <div class="collectiva-competition-art-fallback" aria-hidden="true">
                                    <x-filament::icon icon="heroicon-o-trophy" />
                                </div>
                            @endif
                        </div>

                        <div class="collectiva-card-body">
                            <div class="collectiva-card-status">
                                <x-filament::badge :color="$availability['available'] ? 'success' : 'gray'">
                                    {{ $availability['status'] }}
                                </x-filament::badge>
                            </div>

                            <div class="collectiva-card-heading">
                                <h2>{{ $competition->name }}</h2>
                            </div>

                            <p class="collectiva-card-desc">{{ $competition->short_description ?: 'Informasi kompetisi akan diumumkan oleh panitia.' }}</p>

                            <div class="collectiva-card-footer">
                                <dl class="collectiva-card-facts">
                                    <div class="collectiva-card-fact collectiva-card-fact--roster">
                                        <dt>Ukuran tim</dt>
                                        <dd>{{ $teamSize }}</dd>
                                    </div>
                                    <div class="collectiva-card-fact collectiva-card-fact--fee">
                                        <dt>Biaya</dt>
                                        <dd @class(['is-free' => $competition->registration_fee_idr === 0])>{{ $feeLabel }}</dd>
                                    </div>
                                </dl>

                                <a class="collectiva-information-link" href="{{ \App\Filament\Participant\Pages\CompetitionDetail::getUrl(['competition' => $competition->slug]) }}">
                                    <span>Lihat informasi kompetisi</span>
                                    <span aria-hidden="true">→</span>
                                </a>

                                <div class="collectiva-card-cta">
                                    @if ($registration)
                                        @if ($isSelected)
                                            <p class="collectiva-selected-note">Kompetisi pilihanmu · <strong>{{ $registration->status->getLabel() }}</strong></p>
                                            <x-filament::button tag="a" :href="\App\Filament\Participant\Resources\RegistrationResource::getUrl(auth()->user()->can('update', $registration) ? 'edit' : 'view', ['record' => $registration])" class="collectiva-card-action">
                                                {{ auth()->user()->can('update', $registration) ? 'Lanjutkan Pendaftaran' : 'Lihat Pendaftaran' }}
                                            </x-filament::button>
                                        @else
                                            <p class="collectiva-unavailable">Kamu sudah memilih kompetisi lain pada edisi ini.</p>
                                        @endif
                                    @elseif ($availability['available'])
                                        <x-filament::button type="button" wire:click="startRegistration({{ $competition->id }})" wire:loading.attr="disabled" wire:target="startRegistration" class="collectiva-card-action">
                                            Daftar Sekarang
                                        </x-filament::button>
                                    @else
                                        <p class="collectiva-unavailable" role="status">Pendaftaran belum tersedia untuk kompetisi ini. Periksa kembali halaman ini untuk pembaruan dari panitia.</p>
                                    @endif
                                </div>
                            </div>
                        </div>
                    </x-filament::section>
                @empty
                    <x-filament::section heading="Kompetisi belum tersedia" class="collectiva-empty-competitions">
                        Belum ada kompetisi yang dipublikasikan untuk edisi aktif. Silakan periksa kembali nanti.
                    </x-filament::section>
                @endforelse
            </div>
        </div>
    </div>
</x-filament-panels::page>
