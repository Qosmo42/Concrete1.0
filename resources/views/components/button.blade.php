@props(['variant' => 'primary', 'type' => 'button'])
<button type="{{ $type }}" {{ $attributes->class(match ($variant) {
    'primary' => 'btn-primary',
    'danger' => 'btn-danger',
    default => 'btn-secondary',
}) }}>
    {{ $slot }}
</button>
