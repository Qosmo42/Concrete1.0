@if (session('success'))
    <p class="mb-4 rounded-md border border-border bg-white px-4 py-3 text-sm text-ink" role="status">{{ session('success') }}</p>
@endif
