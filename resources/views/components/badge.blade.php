@props(['color' => 'primary'])
@php
    $tone = match ($color) {
        'primary', 'teal' => 'bg-primary/10 text-primary',
        'red' => 'bg-red-50 text-red-700',
        default => 'bg-surface text-muted',
    };
@endphp
<span {{ $attributes->class(['badge', $tone]) }}>{{ $slot }}</span>
