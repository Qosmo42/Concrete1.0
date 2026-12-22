<!DOCTYPE html>
<html lang="id">
<head>
    <meta charset="utf-8">
    <title>{{ $judul }}</title>
    <style>
        body { font-family: DejaVu Sans, sans-serif; font-size: 10pt; color: #2e2a26; }
        h1 { font-size: 18pt; margin-bottom: 4px; }
        table { border-collapse: collapse; width: 100%; }
        th, td { border: 1px solid #ddd; padding: 6px; text-align: left; }
        th { background: #f7f1e8; }
    </style>
</head>
<body>
    <h1>{{ $judul }} — Rakita</h1>
    <p>Periode: {{ $tanggalAwal }} s.d. {{ $tanggalAkhir }}</p>
    <table>
        <thead>
            <tr>
                <th>No.</th>
                <th>Nama</th>
                <th>Email</th>
                <th>Peran</th>
                <th>Status</th>
            </tr>
        </thead>
        <tbody>
            @forelse ($cetak as $row)
                <tr>
                    <td>{{ $loop->iteration }}</td>
                    <td>{{ $row->nama }}</td>
                    <td>{{ $row->email }}</td>
                    <td>{{ $row->isAdmin() ? 'Admin' : 'Seller' }}</td>
                    <td>{{ $row->status == 1 ? 'Aktif' : 'Nonaktif' }}</td>
                </tr>
            @empty
                <tr><td colspan="5">Tidak ada pengguna untuk periode ini.</td></tr>
            @endforelse
        </tbody>
    </table>
</body>
</html>
