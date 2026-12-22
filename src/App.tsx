import { useCallback, useEffect, useMemo, useState } from 'react';
import { Menu } from 'lucide-react';
import { AttendanceView } from './components/AttendanceView';
import { ConfirmModal } from './components/ConfirmModal';
import { DashboardView } from './components/DashboardView';
import { DuesRecapView } from './components/DuesRecapView';
import { ExpenseView } from './components/ExpenseView';
import { IncomeView } from './components/IncomeView';
import { MembersView } from './components/MembersView';
import { ReportView } from './components/ReportView';
import { Sidebar } from './components/Sidebar';
import { ToastContainer } from './components/Toast';
import {
  INITIAL_ATTENDANCE,
  INITIAL_MEMBERS,
  INITIAL_TRANSACTIONS,
} from './data/seedData';
import {
  AttendanceMap,
  AttendanceStatus,
  ExpenseCategory,
  Member,
  PageKey,
  ToastMessage,
  Transaction,
} from './types';
import { generateId, getTodayISO } from './utils/format';

const STORAGE_KEYS = {
  members: 'kaskelas_members_v1',
  transactions: 'kaskelas_transactions_v1',
  attendance: 'kaskelas_attendance_v1',
} as const;

const PAGE_META: Record<PageKey, { title: string; subtitle: string }> = {
  dashboard: {
    title: 'Dashboard',
    subtitle: 'Ringkasan saldo kas, iuran anggota, dan absensi kelas',
  },
  anggota: {
    title: 'Data Anggota Kelas',
    subtitle: 'Kelola daftar siswa Kelas A, B, dan C beserta nominal iuran',
  },
  absensi: {
    title: 'Absensi Siswa',
    subtitle: 'Catat kehadiran harian dengan opsi centang lengkap per kelas',
  },
  pemasukan: {
    title: 'Pencatatan Pemasukan',
    subtitle: 'Setiap pemasukan otomatis menambah saldo kas kelas',
  },
  pengeluaran: {
    title: 'Pencatatan Pengeluaran',
    subtitle: 'Setiap pengeluaran otomatis mengurangi saldo kas kelas',
  },
  'rekap-iuran': {
    title: 'Rekap Pembayaran Iuran',
    subtitle: 'Pantau siswa yang sudah dan belum membayar beserta persentase',
  },
  laporan: {
    title: 'Laporan Keuangan',
    subtitle: 'Filter, cari, dan cetak laporan kas kelas secara lengkap',
  },
};

function loadFromStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

interface ConfirmState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  destructive: boolean;
  onConfirm: () => void;
}

export default function App() {
  const [activePage, setActivePage] = useState<PageKey>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [members, setMembers] = useState<Member[]>(() =>
    loadFromStorage<Member[]>(STORAGE_KEYS.members, INITIAL_MEMBERS)
  );
  const [transactions, setTransactions] = useState<Transaction[]>(() =>
    loadFromStorage<Transaction[]>(STORAGE_KEYS.transactions, INITIAL_TRANSACTIONS)
  );
  const [attendance, setAttendance] = useState<AttendanceMap>(() =>
    loadFromStorage<AttendanceMap>(STORAGE_KEYS.attendance, INITIAL_ATTENDANCE)
  );

  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState>({
    open: false,
    title: '',
    description: '',
    confirmLabel: 'Hapus',
    destructive: true,
    onConfirm: () => {},
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.members, JSON.stringify(members));
    } catch {
      // Ignore quota errors
    }
  }, [members]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEYS.transactions,
        JSON.stringify(transactions)
      );
    } catch {
      // Ignore quota errors
    }
  }, [transactions]);

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEYS.attendance, JSON.stringify(attendance));
    } catch {
      // Ignore quota errors
    }
  }, [attendance]);

  const showToast = useCallback(
    (message: string, variant: ToastMessage['variant'] = 'success') => {
      const id = generateId('toast');
      setToasts((prev) => [...prev, { id, message, variant }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3400);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const closeConfirm = () => {
    setConfirmState((prev) => ({ ...prev, open: false }));
  };

  // Rumus saldo akhir = Total Pemasukan - Total Pengeluaran
  const { totalIncome, totalExpense, balance } = useMemo(() => {
    let income = 0;
    let expense = 0;
    transactions.forEach((tx) => {
      if (tx.type === 'pemasukan') income += tx.amount;
      else expense += tx.amount;
    });
    return {
      totalIncome: income,
      totalExpense: expense,
      balance: income - expense,
    };
  }, [transactions]);

  // --- Member handlers ---
  const handleAddMember = (data: Omit<Member, 'id'>) => {
    const newMember: Member = { ...data, id: generateId('m') };
    setMembers((prev) => [...prev, newMember]);

    if (newMember.status === 'lunas') {
      const payDate = newMember.paymentDate || getTodayISO();
      const duesTx: Transaction = {
        id: generateId('tx-dues'),
        type: 'pemasukan',
        date: payDate,
        sourceOrTitle: newMember.name,
        description: `Iuran Kas Bulan Ini (${newMember.className})`,
        amount: newMember.duesAmount,
        memberId: newMember.id,
      };
      setTransactions((prev) => [duesTx, ...prev]);
    }

    showToast(`Anggota "${newMember.name}" berhasil ditambahkan.`);
  };

  const handleUpdateMember = (id: string, data: Omit<Member, 'id'>) => {
    const previous = members.find((m) => m.id === id);
    setMembers((prev) => prev.map((m) => (m.id === id ? { ...data, id } : m)));

    if (previous) {
      if (previous.status === 'belum' && data.status === 'lunas') {
        const duesTx: Transaction = {
          id: generateId('tx-dues'),
          type: 'pemasukan',
          date: data.paymentDate || getTodayISO(),
          sourceOrTitle: data.name,
          description: `Iuran Kas Bulan Ini (${data.className})`,
          amount: data.duesAmount,
          memberId: id,
        };
        setTransactions((prev) => [duesTx, ...prev]);
      } else if (previous.status === 'lunas' && data.status === 'belum') {
        setTransactions((prev) =>
          prev.filter((t) => !(t.type === 'pemasukan' && t.memberId === id))
        );
      } else if (data.status === 'lunas') {
        setTransactions((prev) =>
          prev.map((t) =>
            t.type === 'pemasukan' && t.memberId === id
              ? {
                  ...t,
                  date: data.paymentDate || t.date,
                  sourceOrTitle: data.name,
                  description: `Iuran Kas Bulan Ini (${data.className})`,
                  amount: data.duesAmount,
                }
              : t
          )
        );
      }
    }

    showToast(`Data anggota "${data.name}" berhasil diperbarui.`);
  };

  const requestDeleteMember = (member: Member) => {
    setConfirmState({
      open: true,
      title: 'Hapus Anggota Kelas?',
      description: `Data "${member.name}" (${member.className}) beserta catatan absensinya akan dihapus. Riwayat transaksi kas sebelumnya tetap tersimpan.`,
      confirmLabel: 'Ya, Hapus',
      destructive: true,
      onConfirm: () => {
        setMembers((prev) => prev.filter((m) => m.id !== member.id));
        setAttendance((prev) => {
          const next: AttendanceMap = {};
          Object.keys(prev).forEach((date) => {
            const copy = { ...prev[date] };
            delete copy[member.id];
            next[date] = copy;
          });
          return next;
        });
        closeConfirm();
        showToast(`Anggota "${member.name}" telah dihapus.`, 'info');
      },
    });
  };

  // --- Dues quick handlers ---
  const handleMarkPaid = (member: Member, paymentDate: string) => {
    setMembers((prev) =>
      prev.map((m) =>
        m.id === member.id ? { ...m, status: 'lunas', paymentDate } : m
      )
    );
    setTransactions((prev) => {
      const hasLinked = prev.some(
        (t) => t.type === 'pemasukan' && t.memberId === member.id
      );
      if (hasLinked) return prev;
      return [
        {
          id: generateId('tx-dues'),
          type: 'pemasukan',
          date: paymentDate,
          sourceOrTitle: member.name,
          description: `Iuran Kas Bulan Ini (${member.className})`,
          amount: member.duesAmount,
          memberId: member.id,
        },
        ...prev,
      ];
    });
    showToast(`Pembayaran iuran "${member.name}" dicatat dan menambah saldo kas.`);
  };

  const requestMarkUnpaid = (member: Member) => {
    setConfirmState({
      open: true,
      title: 'Batalkan Pembayaran Iuran?',
      description: `Status "${member.name}" akan diubah menjadi Belum Bayar dan transaksi iuran terkait akan dihapus dari pemasukan kas.`,
      confirmLabel: 'Ya, Batalkan',
      destructive: true,
      onConfirm: () => {
        setMembers((prev) =>
          prev.map((m) =>
            m.id === member.id
              ? { ...m, status: 'belum', paymentDate: undefined }
              : m
          )
        );
        setTransactions((prev) =>
          prev.filter((t) => !(t.type === 'pemasukan' && t.memberId === member.id))
        );
        closeConfirm();
        showToast(`Pembayaran "${member.name}" dibatalkan.`, 'info');
      },
    });
  };

  // --- Transaction handlers ---
  const handleSaveIncome = (
    data: {
      date: string;
      sourceOrTitle: string;
      description: string;
      amount: number;
      memberId?: string;
      markMemberPaid?: boolean;
    },
    editingId?: string
  ) => {
    if (editingId) {
      setTransactions((prev) =>
        prev.map((t) =>
          t.id === editingId
            ? {
                ...t,
                date: data.date,
                sourceOrTitle: data.sourceOrTitle,
                description: data.description,
                amount: data.amount,
                memberId: data.memberId,
              }
            : t
        )
      );
      showToast('Data pemasukan berhasil diperbarui.');
    } else {
      const newTx: Transaction = {
        id: generateId('tx-in'),
        type: 'pemasukan',
        date: data.date,
        sourceOrTitle: data.sourceOrTitle,
        description: data.description,
        amount: data.amount,
        memberId: data.memberId,
      };
      setTransactions((prev) => [newTx, ...prev]);
      showToast('Pemasukan berhasil disimpan. Saldo kas otomatis bertambah.');
    }

    if (data.memberId && data.markMemberPaid) {
      setMembers((prev) =>
        prev.map((m) =>
          m.id === data.memberId
            ? { ...m, status: 'lunas', paymentDate: data.date }
            : m
        )
      );
    }
  };

  const handleSaveExpense = (
    data: {
      date: string;
      sourceOrTitle: string;
      description: string;
      category: ExpenseCategory;
      amount: number;
    },
    editingId?: string
  ) => {
    if (editingId) {
      setTransactions((prev) =>
        prev.map((t) =>
          t.id === editingId
            ? {
                ...t,
                date: data.date,
                sourceOrTitle: data.sourceOrTitle,
                description: data.description,
                category: data.category,
                amount: data.amount,
              }
            : t
        )
      );
      showToast('Data pengeluaran berhasil diperbarui.');
    } else {
      const newTx: Transaction = {
        id: generateId('tx-out'),
        type: 'pengeluaran',
        date: data.date,
        sourceOrTitle: data.sourceOrTitle,
        description: data.description,
        category: data.category,
        amount: data.amount,
      };
      setTransactions((prev) => [newTx, ...prev]);
      showToast('Pengeluaran berhasil disimpan. Saldo kas otomatis berkurang.');
    }
  };

  const requestDeleteTransaction = (tx: Transaction) => {
    const label = tx.type === 'pemasukan' ? 'Pemasukan' : 'Pengeluaran';
    setConfirmState({
      open: true,
      title: `Hapus ${label}?`,
      description: `Transaksi "${tx.sourceOrTitle}" akan dihapus dan saldo kas akan dihitung ulang secara otomatis.${
        tx.memberId && tx.type === 'pemasukan'
          ? ' Status pembayaran anggota terkait juga akan disesuaikan.'
          : ''
      }`,
      confirmLabel: 'Ya, Hapus',
      destructive: true,
      onConfirm: () => {
        const remaining = transactions.filter((t) => t.id !== tx.id);
        setTransactions(remaining);

        if (tx.memberId && tx.type === 'pemasukan') {
          const stillHasPayment = remaining.some(
            (t) => t.type === 'pemasukan' && t.memberId === tx.memberId
          );
          if (!stillHasPayment) {
            setMembers((prev) =>
              prev.map((m) =>
                m.id === tx.memberId
                  ? { ...m, status: 'belum', paymentDate: undefined }
                  : m
              )
            );
          }
        }
        closeConfirm();
        showToast(`Transaksi ${label.toLowerCase()} telah dihapus.`, 'info');
      },
    });
  };

  // --- Attendance handlers ---
  const handleSetAttendance = (
    date: string,
    memberId: string,
    status: AttendanceStatus | null
  ) => {
    setAttendance((prev) => {
      const currentDay = { ...(prev[date] ?? {}) };
      if (status === null) {
        delete currentDay[memberId];
      } else {
        currentDay[memberId] = status;
      }
      return { ...prev, [date]: currentDay };
    });
  };

  const handleMarkAllPresent = (
    date: string,
    memberIds: string[],
    classLabel: string
  ) => {
    setAttendance((prev) => {
      const currentDay = { ...(prev[date] ?? {}) };
      memberIds.forEach((id) => {
        currentDay[id] = 'hadir';
      });
      return { ...prev, [date]: currentDay };
    });
    showToast(`Semua siswa ${classLabel} ditandai Hadir.`);
  };

  const requestClearAttendanceDate = (
    date: string,
    memberIds: string[],
    classLabel: string
  ) => {
    setConfirmState({
      open: true,
      title: 'Reset Absensi Tanggal Ini?',
      description: `Seluruh centang absensi ${classLabel} pada tanggal ${date} akan dikosongkan.`,
      confirmLabel: 'Ya, Reset',
      destructive: true,
      onConfirm: () => {
        setAttendance((prev) => {
          const currentDay = { ...(prev[date] ?? {}) };
          memberIds.forEach((id) => {
            delete currentDay[id];
          });
          return { ...prev, [date]: currentDay };
        });
        closeConfirm();
        showToast(`Absensi ${classLabel} tanggal ${date} telah direset.`, 'info');
      },
    });
  };

  // --- Reset Demo Data ---
  const requestResetDemo = () => {
    setConfirmState({
      open: true,
      title: 'Reset ke Data Contoh?',
      description:
        'Semua perubahan Anda akan dikembalikan ke data awal: 90 siswa (Kelas A 30, Kelas B 30, Kelas C 30), contoh transaksi, dan contoh absensi.',
      confirmLabel: 'Reset Data',
      destructive: false,
      onConfirm: () => {
        setMembers(INITIAL_MEMBERS);
        setTransactions(INITIAL_TRANSACTIONS);
        setAttendance(INITIAL_ATTENDANCE);
        closeConfirm();
        showToast('Data contoh berhasil dipulihkan.', 'info');
      },
    });
  };

  const currentMeta = PAGE_META[activePage];

  return (
    <div className="min-h-screen bg-[#F4F7FB] text-slate-900">
      <Sidebar
        activePage={activePage}
        onNavigate={setActivePage}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onResetDemo={requestResetDemo}
      />

      <div className="lg:pl-64">
        {/* Compact responsive header */}
        <header className="no-print sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 lg:hidden"
                aria-label="Buka menu navigasi"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="min-w-0">
                <h1 className="truncate text-lg font-bold tracking-tight text-[#0F2547]">
                  {currentMeta.title}
                </h1>
                <p className="hidden truncate text-xs text-slate-500 sm:block">
                  {currentMeta.subtitle}
                </p>
              </div>
            </div>

            <div className="hidden shrink-0 text-right sm:block">
              <p className="text-[11px] font-medium text-slate-500">Saldo Kas Saat Ini</p>
              <p className="font-mono text-sm font-semibold text-[#0F2547] tabular-nums">
                {new Intl.NumberFormat('id-ID', {
                  style: 'currency',
                  currency: 'IDR',
                  minimumFractionDigits: 0,
                }).format(balance)}
              </p>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {activePage === 'dashboard' && (
            <DashboardView
              members={members}
              transactions={transactions}
              attendance={attendance}
              totalIncome={totalIncome}
              totalExpense={totalExpense}
              balance={balance}
              onNavigate={setActivePage}
            />
          )}

          {activePage === 'anggota' && (
            <MembersView
              members={members}
              onAddMember={handleAddMember}
              onUpdateMember={handleUpdateMember}
              onDeleteMember={requestDeleteMember}
            />
          )}

          {activePage === 'absensi' && (
            <AttendanceView
              members={members}
              attendance={attendance}
              onSetAttendance={handleSetAttendance}
              onMarkAllPresent={handleMarkAllPresent}
              onClearDate={requestClearAttendanceDate}
            />
          )}

          {activePage === 'pemasukan' && (
            <IncomeView
              members={members}
              transactions={transactions}
              onSaveIncome={handleSaveIncome}
              onDeleteTransaction={requestDeleteTransaction}
            />
          )}

          {activePage === 'pengeluaran' && (
            <ExpenseView
              transactions={transactions}
              onSaveExpense={handleSaveExpense}
              onDeleteTransaction={requestDeleteTransaction}
            />
          )}

          {activePage === 'rekap-iuran' && (
            <DuesRecapView
              members={members}
              onMarkPaid={handleMarkPaid}
              onMarkUnpaid={requestMarkUnpaid}
            />
          )}

          {activePage === 'laporan' && (
            <ReportView
              members={members}
              transactions={transactions}
              totalIncome={totalIncome}
              totalExpense={totalExpense}
              balance={balance}
            />
          )}
        </main>
      </div>

      <ConfirmModal
        open={confirmState.open}
        title={confirmState.title}
        description={confirmState.description}
        confirmLabel={confirmState.confirmLabel}
        destructive={confirmState.destructive}
        onConfirm={confirmState.onConfirm}
        onCancel={closeConfirm}
      />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
