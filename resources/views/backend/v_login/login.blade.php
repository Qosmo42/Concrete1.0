<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <link rel="icon" type="image/svg+xml" href="{{ asset('image/favicon.svg') }}">
    <title>{{ $judul }} — Rakita</title>
    @vite(['resources/css/app.css', 'resources/js/app.js'])
</head>
<body class="bg-surface">
    <main class="mx-auto grid min-h-screen max-w-4xl content-start bg-white md:grid-cols-[1fr_minmax(0,26rem)] md:items-start md:gap-14 md:bg-transparent md:px-6 md:pt-24">
        <header class="border-b border-border px-5 py-4 md:border-b-0 md:px-0 md:py-6">
            <a href="{{ url('/') }}" class="inline-flex rounded-md"><img src="{{ asset('image/logo_text.svg') }}" alt="Rakita" width="112" height="26"></a>
            <p class="mt-3 text-sm text-muted md:mt-5">Kelola toko, produk, dan pesanan Rakita.</p>
        </header>
        <section aria-labelledby="judul-login" class="w-full bg-white px-5 py-6 md:rounded-lg md:border md:border-border md:p-6">
            <h1 id="judul-login" class="mb-4 text-xl font-semibold">Masuk ke dashboard</h1>

            @if (session('error'))
                <p role="alert" class="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{{ session('error') }}</p>
            @endif

            <form action="{{ route('backend.login.store') }}" method="post" class="space-y-4">
                @csrf
                <x-input name="email" type="email" label="Email" :value="old('email')" autocomplete="username" required />
                <x-input name="password" type="password" label="Kata sandi" autocomplete="current-password" required />
                <x-button type="submit" class="w-full">Masuk</x-button>
            </form>
        </section>
    </main>
</body>
</html>
