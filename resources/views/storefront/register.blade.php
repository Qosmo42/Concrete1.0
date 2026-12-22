@component('layouts.storefront', ['judul' => 'Daftar pembeli'])
    <section aria-labelledby="judul-daftar" class="mx-auto max-w-md rounded-md border border-border bg-white p-5 sm:p-7">
        <h1 id="judul-daftar" class="text-2xl font-bold tracking-tight">Daftar sebagai pembeli</h1>
        <form action="{{ route('customer.register.store') }}" method="post" class="mt-5 space-y-4">
            @csrf
            <x-input name="nama" label="Nama" :value="old('nama')" autocomplete="name" required maxlength="255" />
            <x-input name="email" type="email" label="Email" :value="old('email')" autocomplete="email" required maxlength="255" />
            <x-input name="password" type="password" label="Kata sandi (min. 8 karakter)" autocomplete="new-password" required minlength="8" maxlength="72" />
            <x-input name="password_confirmation" type="password" label="Ulangi kata sandi" autocomplete="new-password" required />
            <x-button type="submit" class="w-full">Daftar</x-button>
        </form>
        <p class="mt-5 border-t border-border pt-4 text-sm text-muted">Sudah punya akun? <a href="{{ route('customer.login') }}" class="font-medium text-primary hover:underline">Masuk</a></p>
    </section>
@endcomponent
