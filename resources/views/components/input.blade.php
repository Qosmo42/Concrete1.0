@props(['label' => null, 'name', 'id' => null, 'type' => 'text', 'error' => null])
@php
    $id ??= $name;
    $message = $error ?: $errors->first($name);
    $isPassword = $type === 'password';
    $description = trim($attributes->get('aria-describedby', '') . ($message ? ' ' . $id . '-error' : ''));
@endphp
<div>
    @if ($label)
        <label for="{{ $id }}" class="mb-1 block text-sm font-medium">{{ $label }}</label>
    @endif
    <div @class(['relative' => $isPassword])>
        <input id="{{ $id }}" name="{{ $name }}" type="{{ $type }}"
            @if ($description !== '') aria-describedby="{{ $description }}" @endif
            @if ($message) aria-invalid="true" @endif
            {{ $attributes->except($message ? ['aria-describedby', 'aria-invalid'] : ['aria-describedby'])->class(['form-field', 'pr-11' => $isPassword]) }}>
        @if ($isPassword)
            <button type="button" data-password-toggle class="password-toggle" aria-label="Tampilkan isian: {{ $label ?? 'kata sandi' }}" aria-pressed="false" aria-controls="{{ $id }}" @disabled($attributes->get('disabled') !== null && $attributes->get('disabled') !== false)>
                <svg class="password-eye-open" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/>
                </svg>
                <svg class="password-eye-closed" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="m3 3 18 18M10.6 6.1 12 6c6.4 0 10 6 10 6a16 16 0 0 1-3.4 3.6M6.1 7.8A17 17 0 0 0 2 12s3.6 6 10 6a12 12 0 0 0 3.9-.7"/>
                </svg>
            </button>
        @endif
    </div>
    @if ($message)
        <p id="{{ $id }}-error" class="mt-1 text-xs text-red-700">{{ $message }}</p>
    @endif
</div>
