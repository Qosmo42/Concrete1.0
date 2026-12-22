<header class="border-b border-border bg-white md:sticky md:top-0 md:z-30">
    <div class="mx-auto grid max-w-7xl grid-cols-[auto_1fr] items-center gap-x-3 gap-y-3 px-4 pb-2 pt-3 sm:px-6 md:grid-cols-[auto_minmax(12rem,1fr)_auto] md:gap-x-7 md:gap-y-2">
        <a href="{{ route('storefront.home') }}" class="w-fit text-2xl font-bold leading-none tracking-tight text-primary">Rakita</a>

        @if ($catalogSearch ?? false)
            <div class="relative col-span-2 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1">
                <label for="cari-produk" class="sr-only">Cari produk di Rakita</label>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true" class="pointer-events-none absolute left-3 top-3 h-5 w-5 text-muted"><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/></svg>
                <input id="cari-produk" type="search" wire:model.live="search" placeholder="Cari produk" class="h-11 w-full scroll-mt-24 rounded-md border border-border bg-surface py-2 pl-10 pr-3 text-base placeholder:text-muted md:text-sm">
            </div>
        @else
            <a href="{{ route('storefront.home') }}#cari-produk" class="col-span-2 row-start-2 flex min-h-11 max-w-xl items-center gap-2 rounded-md border border-border bg-surface px-3 text-sm text-muted hover:border-primary hover:text-primary md:col-span-1 md:col-start-2 md:row-start-1">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true" class="h-5 w-5"><circle cx="10.5" cy="10.5" r="5.5"/><path d="m15 15 4 4"/></svg>
                Cari di katalog
            </a>
        @endif

        <div class="col-start-2 row-start-1 flex items-center justify-end gap-3 md:col-start-3 md:gap-4">
            @livewire('cart-indicator')
            @auth('customer')
                <span class="hidden max-w-[10rem] truncate text-sm text-muted lg:block">{{ auth('customer')->user()->nama }}</span>
                <form method="post" action="{{ route('customer.logout') }}">
                    @csrf
                    <button type="submit" class="min-h-10 text-sm font-medium hover:text-primary hover:underline">Keluar</button>
                </form>
            @else
                <a href="{{ route('customer.login') }}" class="inline-flex min-h-10 items-center rounded-md border border-border px-3 text-sm font-medium hover:border-primary hover:text-primary">Masuk</a>
            @endauth
        </div>

        <nav aria-label="Navigasi utama" class="col-span-full row-start-3 flex flex-wrap gap-x-5 gap-y-1 text-sm md:row-start-2">
            <a href="{{ route('storefront.home') }}#katalog" class="py-1.5 font-medium hover:text-primary hover:underline" @if ($catalogSearch ?? false) aria-current="page" @endif>Katalog</a>
            <a href="{{ route('track-order') }}" class="py-1.5 hover:text-primary hover:underline" @if (request()->routeIs('track-order')) aria-current="page" @endif>Lacak pesanan</a>
            <a href="{{ route('seller.signup') }}" class="py-1.5 hover:text-primary hover:underline" @if (request()->routeIs('seller.signup')) aria-current="page" @endif>Jadi penjual</a>
        </nav>
    </div>
</header>
