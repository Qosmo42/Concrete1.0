@component('layouts.dashboard', ['judul' => 'Daftarkan Toko'])
    <section class="max-w-2xl rounded-md border border-border bg-white p-5 sm:p-7" aria-label="Informasi toko">
        <p class="mb-5 text-sm text-muted">Isi informasi toko. Rakita akan meninjau pengajuan sebelum tokomu tampil di katalog.</p>
        <form method="POST" action="{{ route('seller.register.store') }}" enctype="multipart/form-data" class="space-y-4">
            @csrf
            @include('storefront.partials.shop-fields')
            <x-button type="submit" class="w-full sm:w-auto">Ajukan toko</x-button>
        </form>
    </section>
@endcomponent
