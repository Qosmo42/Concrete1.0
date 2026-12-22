import { FormEvent, useMemo, useState } from 'react';
import { Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { CLASS_LIST, ClassName, Member, PaymentStatus } from '../types';
import { formatDateID, formatRupiah, getTodayISO } from '../utils/format';

interface MembersViewProps {
  members: Member[];
  onAddMember: (data: Omit<Member, 'id'>) => void;
  onUpdateMember: (id: string, data: Omit<Member, 'id'>) => void;
  onDeleteMember: (member: Member) => void;
}

type ClassFilter = 'Semua' | ClassName;
type StatusFilter = 'semua' | PaymentStatus;

export function MembersView({
  members,
  onAddMember,
  onUpdateMember,
  onDeleteMember,
}: MembersViewProps) {
  const [classFilter, setClassFilter] = useState<ClassFilter>('Semua');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('semua');
  const [searchQuery, setSearchQuery] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [name, setName] = useState('');
  const [className, setClassName] = useState<ClassName>('Kelas A');
  const [duesAmount, setDuesAmount] = useState('20000');
  const [status, setStatus] = useState<PaymentStatus>('belum');
  const [paymentDate, setPaymentDate] = useState(getTodayISO());
  const [formError, setFormError] = useState('');

  const classCounts = useMemo(() => {
    const counts: Record<ClassFilter, number> = {
      Semua: members.length,
      'Kelas A': 0,
      'Kelas B': 0,
      'Kelas C': 0,
    };
    members.forEach((m) => {
      counts[m.className] += 1;
    });
    return counts;
  }, [members]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return members.filter((m) => {
      if (classFilter !== 'Semua' && m.className !== classFilter) return false;
      if (statusFilter !== 'semua' && m.status !== statusFilter) return false;
      if (q && !m.name.toLowerCase().includes(q) && !m.className.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [members, classFilter, statusFilter, searchQuery]);

  const openAddModal = () => {
    setEditingMember(null);
    setName('');
    setClassName(classFilter === 'Semua' ? 'Kelas A' : classFilter);
    setDuesAmount('20000');
    setStatus('belum');
    setPaymentDate(getTodayISO());
    setFormError('');
    setModalOpen(true);
  };

  const openEditModal = (member: Member) => {
    setEditingMember(member);
    setName(member.name);
    setClassName(member.className);
    setDuesAmount(String(member.duesAmount));
    setStatus(member.status);
    setPaymentDate(member.paymentDate ?? getTodayISO());
    setFormError('');
    setModalOpen(true);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    const parsedAmount = Number(duesAmount);

    if (!trimmedName) {
      setFormError('Nama anggota wajib diisi.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('Nominal iuran harus lebih dari Rp0.');
      return;
    }

    const payload: Omit<Member, 'id'> = {
      name: trimmedName,
      className,
      duesAmount: parsedAmount,
      status,
      paymentDate: status === 'lunas' ? paymentDate || getTodayISO() : undefined,
    };

    if (editingMember) {
      onUpdateMember(editingMember.id, payload);
    } else {
      onAddMember(payload);
    }

    setModalOpen(false);
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-[#EBF3FC] p-1">
            {(['Semua', ...CLASS_LIST] as ClassFilter[]).map((cls) => {
              const active = classFilter === cls;
              return (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setClassFilter(cls)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-white text-[#0F2547] shadow-sm'
                      : 'text-slate-600 hover:text-[#0F2547]'
                  }`}
                >
                  {cls} ({classCounts[cls]})
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg bg-[#0F2547] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#163360] whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Tambah Anggota
          </button>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama anggota..."
              aria-label="Cari nama anggota"
              className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white pr-4 pl-10 text-sm text-slate-900 placeholder:text-slate-400 focus:border-[#1E447D]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            aria-label="Filter status pembayaran"
            className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-3.5 text-sm text-slate-700 sm:w-48"
          >
            <option value="semua">Semua Status</option>
            <option value="lunas">Sudah Bayar (Lunas)</option>
            <option value="belum">Belum Bayar</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <p className="text-xs font-medium text-slate-500">
            Menampilkan{' '}
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {filteredMembers.length}
            </span>{' '}
            dari{' '}
            <span className="font-mono font-semibold text-slate-900 tabular-nums">
              {members.length}
            </span>{' '}
            anggota
          </p>
        </div>

        {filteredMembers.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              Tidak ada data anggota yang cocok.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Coba ubah filter kelas, status, atau kata kunci pencarian.
            </p>
          </div>
        ) : (
          <div className="max-h-[620px] overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 border-b border-slate-200 bg-[#F8FAFC] text-xs font-medium text-slate-500">
                <tr>
                  <th className="w-12 px-5 py-3">No</th>
                  <th className="px-4 py-3">Nama Anggota</th>
                  <th className="px-4 py-3">Kelas</th>
                  <th className="px-4 py-3 text-right">Nominal Iuran</th>
                  <th className="px-4 py-3">Status Pembayaran</th>
                  <th className="px-4 py-3">Tanggal Bayar</th>
                  <th className="px-5 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMembers.map((member, idx) => (
                  <tr key={member.id} className="hover:bg-slate-50/70">
                    <td className="px-5 py-3 font-mono text-xs text-slate-500 tabular-nums">
                      {idx + 1}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                      {member.name}
                    </td>
                    <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                      {member.className}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-sm text-slate-800 whitespace-nowrap tabular-nums">
                      {formatRupiah(member.duesAmount)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`text-xs font-semibold ${
                          member.status === 'lunas'
                            ? 'text-emerald-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {member.status === 'lunas' ? 'Sudah Bayar' : 'Belum Bayar'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 whitespace-nowrap tabular-nums">
                      {member.status === 'lunas' ? formatDateID(member.paymentDate) : '-'}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(member)}
                          className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-[#EBF3FC] hover:text-[#0F2547]"
                          aria-label={`Edit ${member.name}`}
                          title="Edit"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteMember(member)}
                          className="rounded-lg p-2 text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600"
                          aria-label={`Hapus ${member.name}`}
                          title="Hapus"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="member-modal-title"
        >
          <div
            className="fixed inset-0 bg-[#0A1931]/50"
            onClick={() => setModalOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-lg">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <h3
                id="member-modal-title"
                className="text-base font-semibold text-slate-900"
              >
                {editingMember ? 'Edit Data Anggota' : 'Tambah Anggota Kelas'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                aria-label="Tutup form anggota"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="member-name"
                  className="mb-1.5 block text-xs font-medium text-slate-700"
                >
                  Nama Lengkap
                </label>
                <input
                  id="member-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Budi Santoso"
                  className="min-h-[40px] w-full rounded-lg border border-slate-200 px-3.5 text-sm text-slate-900 placeholder:text-slate-400"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="member-class"
                    className="mb-1.5 block text-xs font-medium text-slate-700"
                  >
                    Kelas
                  </label>
                  <select
                    id="member-class"
                    value={className}
                    onChange={(e) => setClassName(e.target.value as ClassName)}
                    className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
                  >
                    {CLASS_LIST.map((cls) => (
                      <option key={cls} value={cls}>
                        {cls}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="member-dues"
                    className="mb-1.5 block text-xs font-medium text-slate-700"
                  >
                    Nominal Iuran (Rp)
                  </label>
                  <input
                    id="member-dues"
                    type="number"
                    min="1000"
                    step="1000"
                    value={duesAmount}
                    onChange={(e) => setDuesAmount(e.target.value)}
                    className="min-h-[40px] w-full rounded-lg border border-slate-200 px-3.5 font-mono text-sm text-slate-900 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="member-status"
                    className="mb-1.5 block text-xs font-medium text-slate-700"
                  >
                    Status Pembayaran
                  </label>
                  <select
                    id="member-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as PaymentStatus)}
                    className="min-h-[40px] w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900"
                  >
                    <option value="belum">Belum Bayar</option>
                    <option value="lunas">Sudah Bayar (Lunas)</option>
                  </select>
                </div>

                {status === 'lunas' && (
                  <div>
                    <label
                      htmlFor="member-pay-date"
                      className="mb-1.5 block text-xs font-medium text-slate-700"
                    >
                      Tanggal Bayar
                    </label>
                    <input
                      id="member-pay-date"
                      type="date"
                      value={paymentDate}
                      onChange={(e) => setPaymentDate(e.target.value)}
                      className="min-h-[40px] w-full rounded-lg border border-slate-200 px-3 font-mono text-sm text-slate-900 tabular-nums"
                    />
                  </div>
                )}
              </div>

              {formError && (
                <p className="text-xs font-medium text-red-600">{formError}</p>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[40px] rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="min-h-[40px] rounded-lg bg-[#0F2547] px-4 py-2 text-sm font-medium text-white hover:bg-[#163360]"
                >
                  {editingMember ? 'Simpan Perubahan' : 'Simpan Anggota'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
