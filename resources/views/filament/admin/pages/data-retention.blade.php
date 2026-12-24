<x-filament-panels::page>
    <p>Penutupan resmi memulai batas retensi 30 hari. Pratinjau dibuat tanpa data pribadi. Tinjau kebutuhan pemrosesan lanjutan dan legal hold sebelum menyetujui pelaksanaan.</p>
    <div class="overflow-x-auto rounded-lg border border-gray-200 bg-white p-4">
        <table class="w-full text-left text-sm">
            <thead><tr><th class="p-2">Edisi</th><th class="p-2">Batas retensi</th><th class="p-2">Status</th><th class="p-2">Pratinjau</th><th class="p-2">Hasil</th></tr></thead>
            <tbody>
                @foreach ($this->rows() as $row)
                    <tr class="border-t">
                        <td class="p-2">{{ $row->name }} (#{{ $row->id }})</td>
                        <td class="p-2">{{ \Illuminate\Support\Carbon::parse($row->officially_closed_at)->addDays(30)->timezone('Asia/Jakarta')->format('d M Y H:i') }} WIB</td>
                        <td class="p-2">{{ ['preparing' => 'Persiapan', 'previewed' => 'Pratinjau', 'approved' => 'Disetujui', 'running' => 'Berjalan', 'held' => 'Sebagian tertahan', 'completed' => 'Selesai', 'failed' => 'Gagal'][$row->status ?? 'preparing'] ?? 'Perlu pemeriksaan' }}</td>
                        <td class="p-2">@foreach ((array) json_decode($row->preview ?? '{}', true) as $label => $count) {{ ['registrations' => 'Pendaftaran', 'members' => 'Anggota', 'documents' => 'Dokumen', 'upload_sessions' => 'Sesi unggah', 'active_holds' => 'Legal hold', 'accounts_for_review' => 'Akun perlu evaluasi'][$label] ?? 'Lainnya' }}: {{ $count }}<br> @endforeach</td>
                        <td class="p-2">
                            @if ($row->report)
                                @php $report = json_decode($row->report, true); @endphp
                                Dihapus: {{ $report['registrations_deleted_this_run'] ?? 0 }} pendaftaran, {{ $report['files_deleted_this_run'] ?? 0 }} berkas.<br>
                                Verifikasi: {{ ($report['verified'] ?? false) ? 'Lulus' : 'Belum lulus' }}.
                            @endif
                            @if ($row->failure) Gagal; periksa laporan teknis. @endif
                        </td>
                    </tr>
                @endforeach
            </tbody>
        </table>
    </div>
    <div class="overflow-x-auto rounded-lg border border-gray-200 bg-white p-4">
        <h2 class="mb-2 font-semibold">Legal hold aktif</h2>
        <table class="w-full text-left text-sm">
            <thead><tr><th class="p-2">ID</th><th class="p-2">Edisi</th><th class="p-2">ID pendaftaran</th><th class="p-2">Penanggung jawab</th><th class="p-2">Evaluasi</th></tr></thead>
            <tbody>
                @foreach ($this->holds() as $hold)
                    <tr class="border-t"><td class="p-2">{{ $hold->id }}</td><td class="p-2">{{ $hold->event_name }}</td>
                        <td class="p-2">{{ $hold->registration_id }}</td><td class="p-2">{{ $hold->custodian }}</td>
                        <td class="p-2">{{ $hold->review_at }} @if (\Illuminate\Support\Carbon::parse($hold->review_at)->isPast()) — evaluasi jatuh tempo @endif</td></tr>
                @endforeach
            </tbody>
        </table>
    </div>
    <div class="overflow-x-auto rounded-lg border border-gray-200 bg-white p-4">
        <h2 class="mb-2 font-semibold">Permintaan penghapusan</h2>
        <table class="w-full text-left text-sm">
            <thead><tr><th class="p-2">ID</th><th class="p-2">Edisi</th><th class="p-2">Diterima</th><th class="p-2">Keputusan</th><th class="p-2">Diproses</th><th class="p-2">Tanggapan</th></tr></thead>
            <tbody>
                @foreach ($this->requests() as $request)
                    <tr class="border-t"><td class="p-2">{{ $request->id }}</td><td class="p-2">{{ $request->event_name }}</td>
                        <td class="p-2">{{ $request->received_at }}</td><td class="p-2">{{ ['pending' => 'Menunggu penilaian', 'approved' => 'Disetujui', 'restricted' => 'Ditunda', 'rejected' => 'Ditolak'][$request->decision] ?? 'Perlu pemeriksaan' }}</td>
                        <td class="p-2">{{ $request->processed_at ? 'Ya' : 'Belum' }}</td><td class="p-2">{{ $request->response_reference ? 'Tercatat' : 'Belum' }}</td></tr>
                @endforeach
            </tbody>
        </table>
    </div>
</x-filament-panels::page>
