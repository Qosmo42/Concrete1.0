<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Dokumen legal belum tersedia</title>
</head>
<body>
    <main>
        <h1>Dokumen legal belum tersedia</h1>
        <p>Dokumen legal yang berlaku belum diterbitkan. Fitur yang memproses data peserta sementara tidak tersedia. Silakan hubungi panitia dan coba lagi nanti.</p>
        <p><a href="{{ route('privacy') }}">Kebijakan Privasi</a> · <a href="{{ route('terms') }}">Ketentuan Layanan</a> · <a href="{{ route('home') }}">Beranda</a></p>
        <form method="post" action="{{ route('logout') }}">
            @csrf
            <button type="submit">Keluar</button>
        </form>
    </main>
</body>
</html>
