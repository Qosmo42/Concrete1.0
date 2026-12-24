@php
    $registration = $this->getRecord();
    $checklist = app(\App\Support\RegistrationChecklist::class)->items($registration);
    $complete = collect($checklist)->where('complete', true)->count();
    $agenda = $registration->competition->event->timelines()
        ->where(fn ($query) => $query->whereNull('competition_id')->orWhere('competition_id', $registration->competition_id))
        ->where('starts_at', '>=', now())->orderBy('starts_at')->first();
    $withdrawnAt = $registration->status === \App\Enums\RegistrationStatus::Withdrawn
        ? $registration->statusHistory->firstWhere('to_status', \App\Enums\RegistrationStatus::Withdrawn->value)?->created_at : null;
    $steps = [
        ['Pendaftaran dibuat', $registration->created_at],
        ['Dikirim', $registration->submitted_at],
        [$registration->status === \App\Enums\RegistrationStatus::Withdrawn ? 'Mengundurkan diri' : 'Keputusan', $withdrawnAt ?? $registration->reviewed_at],
    ];
@endphp
<section class="collectiva-registration-summary" aria-label="Ringkasan pendaftaran">
    <div class="collectiva-registration-heading">
        <div><span>Kompetisi</span><h2>{{ $registration->competition->name }}</h2><p>{{ $registration->team_name ?: 'Nama tim belum diisi' }}</p></div>
        <x-filament::badge :color="$registration->status->getColor()">{{ $registration->status->getLabel() }}</x-filament::badge>
    </div>
    <div class="collectiva-registration-meta">
        <p><span>Kelengkapan</span><strong>{{ $complete }}/{{ count($checklist) }}</strong></p>
        <p><span>Agenda berikutnya</span><strong>{{ $agenda?->title ?? 'Belum diumumkan' }}</strong>@if ($agenda?->starts_at)<small>{{ $agenda->starts_at->timezone('Asia/Jakarta')->translatedFormat('d M Y') }} WIB</small>@endif</p>
    </div>
    <ol class="collectiva-registration-journey" aria-label="Perjalanan pendaftaran">
        @foreach ($steps as [$label, $date])
            <li><span aria-hidden="true">{{ $date ? '✓' : $loop->iteration }}</span><div><strong>{{ $label }}</strong><small>{{ $date?->timezone('Asia/Jakarta')->translatedFormat('d M Y') ?? 'Menunggu' }}</small></div></li>
        @endforeach
    </ol>
    <details class="collectiva-checklist"><summary>Lihat kelengkapan persyaratan</summary><p>Ringkasan ini membantu pemeriksaan awal. Sistem memeriksa seluruh persyaratan saat pendaftaran dikirim.</p><ul>@foreach ($checklist as $item)<li>{{ $item['complete'] ? '✓' : '○' }} {{ $item['label'] }} — {{ $item['complete'] ? 'Lengkap' : 'Belum lengkap' }}</li>@endforeach</ul></details>
</section>
