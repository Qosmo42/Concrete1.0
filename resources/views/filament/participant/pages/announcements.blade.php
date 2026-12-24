<x-filament-panels::page>
    <p>Informasi resmi yang telah dipublikasikan untuk edisi aktif.</p>
    <div class="collectiva-information-filters">
        <label>Cari pengumuman<input type="search" wire:model.live.debounce.300ms="search" placeholder="Cari judul pengumuman" /></label>
        <label>Kategori<select wire:model.live="category"><option value="">Semua kategori</option>@foreach (\App\Enums\AnnouncementCategory::cases() as $category)<option value="{{ $category->value }}">{{ $category->definition()['label'] }}</option>@endforeach</select></label>
    </div>
    <div class="grid gap-4 lg:grid-cols-2">
        @forelse ($announcements as $announcement)
            <x-filament::section>
                <div class="flex flex-wrap gap-2"><x-filament::badge color="info">{{ $announcement->category->definition()['label'] }}</x-filament::badge>@if ($announcement->competition)<x-filament::badge color="gray">{{ $announcement->competition->name }}</x-filament::badge>@endif</div>
                <h2 class="mt-3 font-semibold">{{ $announcement->title }}</h2>
                <p class="text-sm">{{ $announcement->published_at?->timezone('Asia/Jakarta')->translatedFormat('d F Y') }}</p>
                @if ($announcement->summary)<p>{{ $announcement->summary }}</p>@endif
                <x-filament::button tag="a" :href="\App\Filament\Participant\Pages\ParticipantAnnouncementDetail::getUrl(['announcement' => $announcement->slug])" color="primary">Baca pengumuman</x-filament::button>
            </x-filament::section>
        @empty
            <x-filament::section heading="Belum ada pengumuman">Pengumuman resmi akan muncul di sini setelah dipublikasikan.</x-filament::section>
        @endforelse
    </div>
</x-filament-panels::page>
