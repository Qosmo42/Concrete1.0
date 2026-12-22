@component('layouts.storefront', ['judul' => 'Masuk pembeli'])
    <section aria-labelledby="judul-masuk" class="mx-auto max-w-md rounded-md border border-border bg-white p-5 sm:p-7">
        <h1 id="judul-masuk" class="text-2xl font-bold tracking-tight">Masuk sebagai pembeli</h1>
        <form action="{{ route('customer.login.store') }}" method="post" class="mt-5 space-y-4">
            @csrf
            <x-input name="email" type="email" label="Email" :value="old('email')" autocomplete="username" required maxlength="255" />
            <x-input name="password" type="password" label="Kata sandi" autocomplete="current-password" required maxlength="72" />
            <x-button type="submit" class="w-full">Masuk</x-button>
        </form>
        <p class="mt-5 border-t border-border pt-4 text-sm text-muted">Belum punya akun? <a href="{{ route('customer.register') }}" class="font-medium text-primary hover:underline">Daftar sebagai pembeli</a></p>
    </section>
@endcomponent
