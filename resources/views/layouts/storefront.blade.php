<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>{{ $judul ?? 'Katalog' }} — Rakita</title>
    @vite(['resources/css/app.css', 'resources/js/app.js'])
    @livewireStyles
</head>
<body class="flex min-h-screen flex-col bg-surface text-ink">
    <a href="#konten-utama" class="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-3 focus:z-50 focus:bg-white focus:px-4 focus:py-2">Lompat ke konten</a>

    @if ($catalogPage ?? false)
        {{-- ProductCatalog renders the header inside its root to keep the search on the same Livewire component. --}}
        {{ $slot }}
    @else
        @include('storefront.partials.header')
        <main id="konten-utama" tabindex="-1" class="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
            @include('storefront.partials.flash')
            {{ $slot }}
        </main>
    @endif

    <footer class="mt-8 border-t border-border bg-white text-sm">
        <div class="mx-auto flex max-w-7xl flex-wrap items-baseline justify-between gap-x-8 gap-y-4 px-4 py-5 sm:px-6">
            <p class="text-muted">&copy; {{ date('Y') }} Rakita</p>
            <nav aria-label="Navigasi kaki halaman">
                <ul class="flex flex-wrap gap-x-5 gap-y-2">
                    <li><a href="{{ route('storefront.home') }}#katalog" class="hover:text-primary hover:underline">Katalog produk</a></li>
                    <li><a href="{{ route('track-order') }}" class="hover:text-primary hover:underline">Lacak pesanan</a></li>
                    <li><a href="{{ route('seller.signup') }}" class="hover:text-primary hover:underline">Jadi penjual</a></li>
                </ul>
            </nav>
        </div>
    </footer>

    @livewireScripts
</body>
</html>
