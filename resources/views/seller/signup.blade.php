@component('layouts.storefront', ['judul' => 'Daftar penjual'])
    <section aria-labelledby="judul-daftar-penjual" class="mx-auto max-w-2xl rounded-md border border-border bg-white p-5 sm:p-7">
        <h1 id="judul-daftar-penjual" class="text-2xl font-bold tracking-tight sm:text-3xl">Daftar sebagai penjual</h1>

        @if ($akunAdmin)
            <p role="status" class="mt-3 text-sm text-muted">Akun admin tidak bisa jadi penjual.</p>
            <a href="{{ route('backend.beranda') }}" class="mt-4 inline-block text-sm font-medium text-primary hover:underline">Kembali ke dasbor admin</a>
        @else
            <p class="mt-2 text-sm text-muted">Isi data akun dan toko. Rakita akan meninjau pengajuan sebelum tokomu tampil di katalog.</p>

            <form method="POST" action="{{ route('seller.signup.store') }}" enctype="multipart/form-data" class="mt-6 space-y-6">
                @csrf
                <fieldset>
                    <legend class="mb-3 text-lg font-semibold">Akun penjual</legend>
                    <div class="grid gap-4 sm:grid-cols-2">
                        <x-input name="nama" label="Nama lengkap" :value="old('nama')" autocomplete="name" required maxlength="255" />
                        <x-input name="email" type="email" label="Email" :value="old('email')" autocomplete="email" required maxlength="255" />
                        <x-input name="password" type="password" label="Kata sandi (min. 8 karakter)" autocomplete="new-password" required minlength="8" maxlength="72" />
                        <x-input name="password_confirmation" type="password" label="Ulangi kata sandi" autocomplete="new-password" required />
                        <x-input name="hp" type="tel" label="Nomor HP" :value="old('hp')" autocomplete="tel" required minlength="10" maxlength="13" />
                    </div>
                </fieldset>

                <fieldset class="w-full">
                    <legend class="mb-3 w-full border-t border-border pt-5 text-lg font-semibold">Informasi toko</legend>
                    <div class="space-y-4">
                        @include('storefront.partials.shop-fields')
                    </div>
                </fieldset>

                <x-button type="submit" class="w-full sm:w-auto">Daftar dan ajukan toko</x-button>
            </form>
            <p class="mt-5 border-t border-border pt-4 text-sm text-muted">Sudah punya akun penjual? <a href="{{ route('backend.login') }}" class="font-medium text-primary hover:underline">Masuk</a></p>
        @endif
    </section>
@endcomponent
