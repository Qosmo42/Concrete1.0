<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="icon" type="image/svg+xml" href="{{ asset('image/favicon.svg') }}">
    <title>{{ $judul ?? 'Dashboard' }} — Rakita</title>
    @vite(['resources/css/app.css', 'resources/js/app.js'])
    @livewireStyles
</head>
<body class="min-h-screen bg-surface">
    @php
        $user = auth()->user();
        $admin = $user->isAdmin();
        $home = $admin ? 'backend.beranda' : 'seller.dashboard';
        $links = $admin ? [
            [$home, $home, 'Ringkasan'],
            ['backend.toko.index', 'backend.toko.*', 'Toko'],
            ['backend.pesanan.index', 'backend.pesanan.*', 'Pesanan'],
            ['backend.kupon.index', 'backend.kupon.*', 'Kupon'],
            ['backend.produk.index', 'backend.produk.*', 'Produk'],
            ['backend.kategori.index', 'backend.kategori.*', 'Kategori'],
            ['backend.user.index', 'backend.user.*', 'Pengguna'],
            ['backend.laporan.formproduk', 'backend.laporan.*produk', 'Laporan produk'],
            ['backend.laporan.formuser', 'backend.laporan.*user', 'Laporan pengguna'],
        ] : [[$home, 'seller.dashboard', 'Ringkasan toko']];

        if (! $admin) {
            if ($user->toko?->isApproved()) {
                $links[] = ['backend.produk.index', 'backend.produk.*', 'Produk Saya'];
            } elseif (! $user->toko) {
                $links[] = ['seller.register', 'seller.register*', 'Daftarkan toko'];
            }
            $links[] = ['seller.pesanan', 'seller.pesanan', 'Pesanan Masuk'];
        }
    @endphp
    <a href="#konten" class="sr-only focus:not-sr-only focus:absolute focus:z-30 focus:m-2 focus:bg-white focus:p-2">Langsung ke konten</a>
    <div class="min-h-screen md:grid md:grid-cols-[12rem_minmax(0,1fr)]">
        <aside class="grid grid-cols-[1fr_auto] items-center border-b border-border bg-white md:sticky md:top-0 md:flex md:h-screen md:flex-col md:items-stretch md:border-b-0 md:border-r">
            <a href="{{ route($home) }}" class="mx-3 flex h-14 items-center self-start rounded-md px-2 md:mx-2">
                <img src="{{ asset('image/logo_text.svg') }}" width="92" height="22" alt="Rakita">
            </a>
            <nav aria-label="Navigasi dashboard" class="col-span-2 row-start-2 flex gap-1 overflow-x-auto px-2 pb-2 md:flex-1 md:flex-col md:overflow-y-auto">
                @foreach ($links as [$route, $active, $label])
                    <a href="{{ route($route) }}" @if (request()->routeIs($active)) aria-current="page" @endif
                        class="whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium text-muted hover:bg-surface hover:text-ink focus-visible:-outline-offset-2 aria-[current=page]:bg-primary/10 aria-[current=page]:text-primary">
                        {{ $label }}
                    </a>
                @endforeach
            </nav>
            <div class="col-start-2 row-start-1 px-3 md:border-t md:border-border md:p-3">
                <p class="mb-1 hidden truncate px-2 text-sm font-medium md:block" title="{{ $user->nama }}">{{ $user->nama }}</p>
                <form method="POST" action="{{ route('backend.logout') }}">
                    @csrf
                    <button type="submit" class="rounded-md px-2 py-1.5 text-sm font-medium text-muted hover:bg-surface hover:text-ink">Keluar</button>
                </form>
            </div>
        </aside>
        <div class="min-w-0">
            <header class="border-b border-border bg-white px-4 py-3 md:px-6">
                <h1 class="text-lg font-semibold leading-7">{{ $judul ?? 'Dashboard' }}</h1>
            </header>
            <main id="konten" class="mx-auto w-full max-w-7xl px-4 py-5 md:px-6" tabindex="-1">
                @if (session('success'))
                    <p role="status" class="mb-4 rounded-md border border-border bg-white px-3 py-2 text-sm">{{ session('success') }}</p>
                @endif
                @if (session('error'))
                    <p role="alert" class="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{{ session('error') }}</p>
                @endif
                {{ $slot }}
            </main>
        </div>
    </div>
    @livewireScripts
</body>
</html>
