<x-filament-panels::page>
    <form wire:submit="create" class="space-y-6">
        {{ $this->form }}

        <div style="display: flex; justify-content: flex-end; gap: 0.75rem; margin-top: 1.5rem;">
            <x-filament::button
                type="submit"
                color="primary"
                icon="heroicon-o-check-circle"
            >
                Save Direct GRN &amp; Update Stock
            </x-filament::button>
        </div>
    </form>
</x-filament-panels::page>
