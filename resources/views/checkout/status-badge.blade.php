@php
    [$label, $color] = match ($status) {
        'menunggu' => ['Menunggu pembayaran', 'gray'],
        'dibayar' => ['Dibayar', 'primary'],
        'gagal' => ['Gagal', 'red'],
        'diproses' => ['Diproses', 'gray'],
        'dikirim' => ['Dikirim', 'primary'],
        'selesai' => ['Selesai', 'gray'],
        'dibatalkan' => ['Dibatalkan', 'red'],
    };
@endphp
<x-badge :color="$color">{{ $label }}</x-badge>
