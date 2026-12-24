<x-filament-panels::page>
    <p>Dokumen efektif untuk akun peserta. Isi ditampilkan dari versi dokumen yang telah diterbitkan.</p>
    <x-filament::section id="privacy" heading="Kebijakan Privasi · {{ $policyVersion }}">
        @if ($policy)<pre class="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed">{{ $policy }}</pre>@else<p>Dokumen belum diterbitkan. Hubungi panitia.</p>@endif
    </x-filament::section>
    <x-filament::section id="terms" heading="Ketentuan Layanan · {{ $termsVersion }}">
        @if ($terms)<pre class="whitespace-pre-wrap break-words font-sans text-sm leading-relaxed">{{ $terms }}</pre>@else<p>Dokumen belum diterbitkan. Hubungi panitia.</p>@endif
    </x-filament::section>
</x-filament-panels::page>
