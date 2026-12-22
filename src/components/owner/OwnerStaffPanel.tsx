import React, { useMemo, useState } from 'react';
import {
  Banknote,
  CalendarMinus,
  Edit3,
  Plus,
  Trash2,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import type {
  CafeSettings,
  ExpenseRecord,
  PaymentTransaction,
  StaffAdvanceEntry,
  StaffLeaveEntry,
  StaffMember,
  StaffSalaryPayment,
} from '../../types/models';
import { dbHelpers, generateId, removeDocument, saveDocument } from '../../services/database';
import { calculateStaffPayroll } from '../../lib/payroll';
import { formatMoney } from '../../lib/formatters';

interface OwnerStaffPanelProps {
  cafeId: string;
  settings: CafeSettings;
  staffMembers: StaffMember[];
  payments: PaymentTransaction[];
  onToast: (msg: string, type?: 'success' | 'error') => void;
}

const ROLES: StaffMember['roleTitle'][] = ['Barista', 'Cashier', 'Kitchen Staff', 'Manager'];

async function syncStaffAccounts(
  cafeId: string,
  staff: StaffMember,
  existingPayments: PaymentTransaction[]
) {
  const calc = calculateStaffPayroll(staff);
  const now = new Date().toISOString();
  const payId = `pay_staff_pay_${staff.id}`;
  const recId = `pay_staff_rec_${staff.id}`;
  const tasks: Promise<unknown>[] = [];

  // 1. Sync Staff Salary Payable
  const existingPay = existingPayments.find((p) => p.id === payId);
  if (calc.remainingPayable > 0) {
    const payableDoc: PaymentTransaction = {
      id: payId,
      cafeId,
      type: 'payable',
      method: 'bank_transfer',
      status: 'pending',
      amount: calc.remainingPayable,
      partyName: `Staff Salary · ${staff.name}`,
      reference: staff.phone || staff.roleTitle,
      note: `Base ${calc.baseSalary} − Unpaid Leave (${calc.unpaidLeaveDays}d: ${calc.unpaidLeaveDeduction}) − Advance (${calc.totalAdvances}) − Paid (${calc.totalSalaryPaid})`,
      createdAt: existingPay?.createdAt || now,
      updatedAt: now,
    };
    tasks.push(saveDocument('payments', payId, payableDoc));
  } else if (existingPay) {
    if (calc.totalSalaryPaid > 0 || calc.totalAdvances > 0 || calc.unpaidLeaveDeduction > 0) {
      tasks.push(
        saveDocument('payments', payId, {
          ...existingPay,
          amount: 0,
          status: 'completed',
          note: `Settled for ${staff.name}`,
          updatedAt: now,
        })
      );
    } else {
      tasks.push(removeDocument('payments', payId).catch(() => {}));
    }
  }

  // 2. Sync Staff Advance Receivable (if advance + deductions exceed base salary)
  const existingRec = existingPayments.find((p) => p.id === recId);
  if (calc.receivableFromStaff > 0) {
    const recDoc: PaymentTransaction = {
      id: recId,
      cafeId,
      type: 'receivable',
      method: 'cash',
      status: 'pending',
      amount: calc.receivableFromStaff,
      partyName: `Staff Receivable · ${staff.name}`,
      reference: staff.phone || staff.roleTitle,
      note: `Advance / deductions exceeded base salary (${calc.baseSalary})`,
      createdAt: existingRec?.createdAt || now,
      updatedAt: now,
    };
    tasks.push(saveDocument('payments', recId, recDoc));
  } else if (existingRec) {
    tasks.push(removeDocument('payments', recId).catch(() => {}));
  }

  await Promise.all(tasks);
}

export const OwnerStaffPanel: React.FC<OwnerStaffPanelProps> = ({
  cafeId,
  settings,
  staffMembers,
  payments,
  onToast,
}) => {
  const sym = settings.currencySymbol || '₹';
  const todayIso = new Date().toISOString().slice(0, 10);
  const currentMonth = todayIso.slice(0, 7);

  // Add / Edit Staff Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [roleTitle, setRoleTitle] = useState<StaffMember['roleTitle']>('Barista');
  const [baseSalary, setBaseSalary] = useState('15000');
  const [workingDays, setWorkingDays] = useState('30');
  const [paidLeavesAllowed, setPaidLeavesAllowed] = useState('2');

  // Action Modals (Leave / Advance / Pay Salary)
  const [actionModal, setActionModal] = useState<
    { type: 'leave' | 'advance' | 'pay'; staff: StaffMember } | null
  >(null);
  const [leaveDate, setLeaveDate] = useState(todayIso);
  const [leaveDays, setLeaveDays] = useState('1');
  const [leaveType, setLeaveType] = useState<'paid' | 'unpaid'>('unpaid');
  const [leaveNote, setLeaveNote] = useState('');

  const [moneyAmount, setMoneyAmount] = useState('');
  const [moneyDate, setMoneyDate] = useState(todayIso);
  const [moneyMethod, setMoneyMethod] = useState<'cash' | 'online' | 'bank_transfer'>('cash');
  const [moneyNote, setMoneyNote] = useState('');

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const totals = useMemo(() => {
    return staffMembers.reduce(
      (acc, st) => {
        const c = calculateStaffPayroll(st);
        return {
          base: acc.base + c.baseSalary,
          unpaidDed: acc.unpaidDed + c.unpaidLeaveDeduction,
          advances: acc.advances + c.totalAdvances,
          paid: acc.paid + c.totalSalaryPaid,
          payable: acc.payable + c.remainingPayable,
          receivable: acc.receivable + c.receivableFromStaff,
        };
      },
      { base: 0, unpaidDed: 0, advances: 0, paid: 0, payable: 0, receivable: 0 }
    );
  }, [staffMembers]);

  const openAddStaff = () => {
    setEditingStaff(null);
    setName('');
    setPhone('');
    setEmail('');
    setRoleTitle('Barista');
    setBaseSalary('15000');
    setWorkingDays('30');
    setPaidLeavesAllowed('2');
    setFormOpen(true);
  };

  const openEditStaff = (st: StaffMember) => {
    setEditingStaff(st);
    setName(st.name);
    setPhone(st.phone || '');
    setEmail(st.email || '');
    setRoleTitle(st.roleTitle);
    setBaseSalary(String(st.baseSalary ?? 15000));
    setWorkingDays(String(st.workingDaysPerMonth ?? 30));
    setPaidLeavesAllowed(String(st.paidLeavesAllowed ?? 2));
    setFormOpen(true);
  };

  const handleSaveStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !phone.trim()) {
      onToast('Enter staff name and phone number.', 'error');
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const record: StaffMember = {
        id: editingStaff?.id || generateId('staff'),
        cafeId,
        name: name.trim(),
        phone: phone.trim(),
        email: email.trim(),
        roleTitle,
        permissions: editingStaff?.permissions || ['orders', 'kot', 'pos'],
        active: editingStaff?.active ?? true,
        baseSalary: Math.max(0, Number(baseSalary) || 0),
        workingDaysPerMonth: Math.max(1, Number(workingDays) || 30),
        paidLeavesAllowed: Math.max(0, Number(paidLeavesAllowed) || 0),
        leaves: editingStaff?.leaves || [],
        advances: editingStaff?.advances || [],
        salaryPayments: editingStaff?.salaryPayments || [],
        createdAt: editingStaff?.createdAt || now,
        updatedAt: now,
      };
      await dbHelpers.saveStaff(record);
      await syncStaffAccounts(cafeId, record, payments);
      setFormOpen(false);
      onToast(
        editingStaff
          ? `Updated ${record.name} & synced salary payable.`
          : `Added ${record.name} to staff payroll.`
      );
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Unable to save staff member.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteStaff = async (st: StaffMember) => {
    await Promise.all([
      dbHelpers.deleteStaff(st.id),
      removeDocument('payments', `pay_staff_pay_${st.id}`).catch(() => {}),
      removeDocument('payments', `pay_staff_rec_${st.id}`).catch(() => {}),
    ]);
    onToast(`Removed ${st.name} from staff.`);
  };

  const openLeaveModal = (staff: StaffMember) => {
    const calc = calculateStaffPayroll(staff);
    setLeaveDate(todayIso);
    setLeaveDays('1');
    setLeaveType(calc.paidLeavesUsed < calc.paidLeavesAllowed ? 'paid' : 'unpaid');
    setLeaveNote('');
    setActionModal({ type: 'leave', staff });
  };

  const openAdvanceModal = (staff: StaffMember) => {
    setMoneyAmount('');
    setMoneyDate(todayIso);
    setMoneyMethod('cash');
    setMoneyNote('');
    setActionModal({ type: 'advance', staff });
  };

  const openPaySalaryModal = (staff: StaffMember) => {
    const calc = calculateStaffPayroll(staff);
    setMoneyAmount(calc.remainingPayable > 0 ? String(calc.remainingPayable) : '');
    setMoneyDate(todayIso);
    setMoneyMethod('bank_transfer');
    setMoneyNote(`${currentMonth} salary`);
    setActionModal({ type: 'pay', staff });
  };

  const handleAddLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    const daysNum = Math.max(0.5, Number(leaveDays) || 0);
    if (daysNum <= 0) {
      onToast('Enter valid leave days.', 'error');
      return;
    }
    setSaving(true);
    try {
      const staff = actionModal.staff;
      const entry: StaffLeaveEntry = {
        id: generateId('lv'),
        date: leaveDate,
        days: daysNum,
        type: leaveType,
        note: leaveNote.trim() || undefined,
        createdAt: new Date().toISOString(),
      };
      const updated: StaffMember = {
        ...staff,
        leaves: [entry, ...(staff.leaves || [])],
        updatedAt: new Date().toISOString(),
      };
      await dbHelpers.saveStaff(updated);
      await syncStaffAccounts(cafeId, updated, payments);
      setActionModal(null);
      setExpandedId(staff.id);
      const calc = calculateStaffPayroll(updated);
      onToast(
        `Added ${daysNum} ${leaveType} leave day(s) for ${staff.name}. Net payable: ${formatMoney(calc.remainingPayable, sym)}.`
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddAdvance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    const amt = Math.max(0, Number(moneyAmount) || 0);
    if (amt <= 0) {
      onToast('Enter a valid advance amount.', 'error');
      return;
    }
    setSaving(true);
    try {
      const staff = actionModal.staff;
      const now = new Date().toISOString();
      const expenseId = generateId('exp');
      const expRecord: ExpenseRecord = {
        id: expenseId,
        cafeId,
        category: 'Staff',
        description: `Salary Advance — ${staff.name}${moneyNote.trim() ? ` (${moneyNote.trim()})` : ''}`,
        amount: amt,
        date: moneyDate,
        paymentMethod: moneyMethod,
        createdAt: now,
      };
      const advEntry: StaffAdvanceEntry = {
        id: generateId('adv'),
        date: moneyDate,
        amount: amt,
        method: moneyMethod,
        note: moneyNote.trim() || undefined,
        expenseId,
        createdAt: now,
      };
      const updated: StaffMember = {
        ...staff,
        advances: [advEntry, ...(staff.advances || [])],
        updatedAt: now,
      };
      await Promise.all([dbHelpers.saveExpense(expRecord), dbHelpers.saveStaff(updated)]);
      await syncStaffAccounts(cafeId, updated, payments);
      setActionModal(null);
      setExpandedId(staff.id);
      onToast(`Recorded ${formatMoney(amt, sym)} advance for ${staff.name} & updated expenses/accounts.`);
    } finally {
      setSaving(false);
    }
  };

  const handlePaySalary = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    const amt = Math.max(0, Number(moneyAmount) || 0);
    if (amt <= 0) {
      onToast('Enter a valid salary payment amount.', 'error');
      return;
    }
    setSaving(true);
    try {
      const staff = actionModal.staff;
      const now = new Date().toISOString();
      const expenseId = generateId('exp');
      const expRecord: ExpenseRecord = {
        id: expenseId,
        cafeId,
        category: 'Staff',
        description: `Salary Paid — ${staff.name}${moneyNote.trim() ? ` (${moneyNote.trim()})` : ''}`,
        amount: amt,
        date: moneyDate,
        paymentMethod: moneyMethod,
        createdAt: now,
      };
      const payEntry: StaffSalaryPayment = {
        id: generateId('sal'),
        date: moneyDate,
        month: moneyDate.slice(0, 7),
        amount: amt,
        method: moneyMethod,
        note: moneyNote.trim() || undefined,
        expenseId,
        createdAt: now,
      };
      const updated: StaffMember = {
        ...staff,
        salaryPayments: [payEntry, ...(staff.salaryPayments || [])],
        updatedAt: now,
      };
      await Promise.all([dbHelpers.saveExpense(expRecord), dbHelpers.saveStaff(updated)]);
      await syncStaffAccounts(cafeId, updated, payments);
      setActionModal(null);
      setExpandedId(staff.id);
      onToast(`Paid ${formatMoney(amt, sym)} salary to ${staff.name} & updated expenses/payables.`);
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveLeave = async (staff: StaffMember, leaveId: string) => {
    const updated: StaffMember = {
      ...staff,
      leaves: (staff.leaves || []).filter((l) => l.id !== leaveId),
      updatedAt: new Date().toISOString(),
    };
    await dbHelpers.saveStaff(updated);
    await syncStaffAccounts(cafeId, updated, payments);
    onToast('Leave entry removed & salary recalculated.');
  };

  const handleRemoveAdvance = async (staff: StaffMember, adv: StaffAdvanceEntry) => {
    const updated: StaffMember = {
      ...staff,
      advances: (staff.advances || []).filter((a) => a.id !== adv.id),
      updatedAt: new Date().toISOString(),
    };
    await Promise.all([
      dbHelpers.saveStaff(updated),
      adv.expenseId ? dbHelpers.deleteExpense(adv.expenseId).catch(() => {}) : Promise.resolve(),
    ]);
    await syncStaffAccounts(cafeId, updated, payments);
    onToast('Advance removed & expenses/accounts updated.');
  };

  const handleRemoveSalaryPayment = async (staff: StaffMember, sp: StaffSalaryPayment) => {
    const updated: StaffMember = {
      ...staff,
      salaryPayments: (staff.salaryPayments || []).filter((x) => x.id !== sp.id),
      updatedAt: new Date().toISOString(),
    };
    await Promise.all([
      dbHelpers.saveStaff(updated),
      sp.expenseId ? dbHelpers.deleteExpense(sp.expenseId).catch(() => {}) : Promise.resolve(),
    ]);
    await syncStaffAccounts(cafeId, updated, payments);
    onToast('Salary payment removed & payables recalculated.');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white border border-[#E8DFD3] rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-xl font-semibold text-[#2C1E16]">
            Staff Management & Monthly Payroll
          </h3>
          <p className="text-xs text-[#8B654B] mt-0.5">
            Track base salaries, free (paid) leaves, extra unpaid leaves, and salary advances.
            Payables, receivables, and staff expenses sync automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={openAddStaff}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold hover:bg-[#2C1E16] cursor-pointer"
        >
          <UserPlus className="w-4 h-4" />
          Add Staff Member
        </button>
      </div>

      {/* Payroll KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Base Payroll', value: formatMoney(totals.base, sym) },
          { label: 'Unpaid Deductions', value: formatMoney(totals.unpaidDed, sym), tone: 'text-[#9B3426]' },
          { label: 'Advances Taken', value: formatMoney(totals.advances, sym), tone: 'text-[#7A4419]' },
          { label: 'Salary Paid', value: formatMoney(totals.paid, sym), tone: 'text-[#2E6F4E]' },
          { label: 'Net Payable Due', value: formatMoney(totals.payable, sym), tone: 'text-[#4A2E1B]' },
          { label: 'Staff Receivables', value: formatMoney(totals.receivable, sym), tone: 'text-[#9B3426]' },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-[#E8DFD3] rounded-xl p-3.5">
            <p className="text-[11px] text-[#8B654B]">{kpi.label}</p>
            <p className={`font-mono text-base font-semibold mt-1 tabular-nums ${kpi.tone || 'text-[#2C1E16]'}`}>
              {kpi.value}
            </p>
          </div>
        ))}
      </div>

      {/* Staff List */}
      {staffMembers.length === 0 ? (
        <div className="bg-white border border-[#E8DFD3] rounded-2xl p-10 text-center space-y-3">
          <p className="font-display text-lg font-semibold text-[#2C1E16]">No staff added yet</p>
          <p className="text-xs text-[#8B654B] max-w-md mx-auto">
            Add your cafe staff with their phone number, base monthly salary, and free paid leaves
            to automatically deduct extra unpaid leaves and advances.
          </p>
          <button
            type="button"
            onClick={openAddStaff}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add First Staff Member
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {staffMembers.map((st) => {
            const c = calculateStaffPayroll(st);
            const expanded = expandedId === st.id;
            return (
              <div
                key={st.id}
                className="bg-white border border-[#E8DFD3] rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-display text-lg font-semibold text-[#2C1E16]">
                        {st.name}
                      </h4>
                      <span className="text-xs font-semibold text-[#6B472E]">· {st.roleTitle}</span>
                    </div>
                    <p className="text-xs text-[#8B654B] font-mono mt-0.5">
                      {st.phone || 'No number'} · Per day rate: {formatMoney(c.perDayRate, sym)} ({c.workingDays}d)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openLeaveModal(st)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#EAD4BA] bg-[#FFF9F2] text-[#7A4419] text-xs font-semibold hover:bg-[#FCEFD9] cursor-pointer"
                    >
                      <CalendarMinus className="w-3.5 h-3.5" />
                      Add Leave
                    </button>
                    <button
                      type="button"
                      onClick={() => openAdvanceModal(st)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E8DFD3] bg-[#FAF6F0] text-[#4A2E1B] text-xs font-semibold hover:bg-[#F2EAE0] cursor-pointer"
                    >
                      <Wallet className="w-3.5 h-3.5" />
                      Add Advance
                    </button>
                    <button
                      type="button"
                      onClick={() => openPaySalaryModal(st)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] cursor-pointer"
                    >
                      <Banknote className="w-3.5 h-3.5" />
                      Pay Salary
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditStaff(st)}
                      aria-label={`Edit ${st.name}`}
                      className="p-1.5 rounded-lg border border-[#E8DFD3] text-[#4A2E1B] hover:bg-[#FAF6F0] cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteStaff(st)}
                      aria-label={`Remove ${st.name}`}
                      className="p-1.5 rounded-lg border border-[#E7B8B2] text-[#9B3426] hover:bg-[#FFF5F5] cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Per-Staff Live Breakdown */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-3 border-t border-[#F2EAE0] text-xs">
                  <div>
                    <p className="text-[#8B654B]">Base Salary</p>
                    <p className="font-mono font-semibold text-[#2C1E16] mt-0.5 tabular-nums">
                      {formatMoney(c.baseSalary, sym)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#8B654B]">Free (Paid) Leaves</p>
                    <p className="font-mono font-semibold text-[#2E6F4E] mt-0.5 tabular-nums">
                      {c.paidLeavesUsed} / {c.paidLeavesAllowed} days
                    </p>
                  </div>
                  <div>
                    <p className="text-[#8B654B]">Extra Unpaid Leave</p>
                    <p className="font-mono font-semibold text-[#9B3426] mt-0.5 tabular-nums">
                      {c.unpaidLeaveDays}d (−{formatMoney(c.unpaidLeaveDeduction, sym)})
                    </p>
                  </div>
                  <div>
                    <p className="text-[#8B654B]">Advance Taken</p>
                    <p className="font-mono font-semibold text-[#7A4419] mt-0.5 tabular-nums">
                      −{formatMoney(c.totalAdvances, sym)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#8B654B]">Salary Paid</p>
                    <p className="font-mono font-semibold text-[#2E6F4E] mt-0.5 tabular-nums">
                      {formatMoney(c.totalSalaryPaid, sym)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#8B654B]">
                      {c.receivableFromStaff > 0 ? 'Receivable from Staff' : 'Net Payable Due'}
                    </p>
                    <p
                      className={`font-mono font-semibold mt-0.5 tabular-nums ${
                        c.receivableFromStaff > 0 ? 'text-[#9B3426]' : 'text-[#2C1E16]'
                      }`}
                    >
                      {formatMoney(
                        c.receivableFromStaff > 0 ? c.receivableFromStaff : c.remainingPayable,
                        sym
                      )}
                    </p>
                  </div>
                </div>

                {/* Expandable History Log */}
                <button
                  type="button"
                  onClick={() => setExpandedId(expanded ? null : st.id)}
                  className="text-xs font-semibold text-[#4A2E1B] hover:underline cursor-pointer"
                >
                  {expanded
                    ? 'Hide leave, advance & payment history ↑'
                    : `View history (${(st.leaves?.length || 0)} leaves · ${(st.advances?.length || 0)} advances · ${(st.salaryPayments?.length || 0)} payments) ↓`}
                </button>

                {expanded && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-[#F2EAE0] text-xs">
                    {/* Leaves */}
                    <div className="bg-[#FAF6F0] rounded-xl p-3 space-y-2">
                      <p className="font-semibold text-[#2C1E16]">Leaves Log</p>
                      {(st.leaves || []).length === 0 ? (
                        <p className="text-[#8B654B]">No leaves recorded.</p>
                      ) : (
                        (st.leaves || []).map((lv) => (
                          <div key={lv.id} className="flex items-start justify-between gap-2 bg-white rounded-lg p-2 border border-[#E8DFD3]">
                            <div>
                              <p className="font-semibold text-[#2C1E16]">
                                {lv.days}d · {lv.type === 'paid' ? 'Paid' : 'Unpaid'}
                              </p>
                              <p className="text-[11px] text-[#8B654B]">
                                {lv.date}{lv.note ? ` · ${lv.note}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveLeave(st, lv.id)}
                              className="text-[#9B3426] font-semibold cursor-pointer"
                            >
                              ×
                            </button>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Advances */}
                    <div className="bg-[#FAF6F0] rounded-xl p-3 space-y-2">
                      <p className="font-semibold text-[#2C1E16]">Advances Taken</p>
                      {(st.advances || []).length === 0 ? (
                        <p className="text-[#8B654B]">No advances taken.</p>
                      ) : (
                        (st.advances || []).map((adv) => (
                          <div key={adv.id} className="flex items-start justify-between gap-2 bg-white rounded-lg p-2 border border-[#E8DFD3]">
                            <div>
                              <p className="font-mono font-semibold text-[#7A4419]">
                                {formatMoney(adv.amount, sym)} ({adv.method.toUpperCase()})
                              </p>
                              <p className="text-[11px] text-[#8B654B]">
                                {adv.date}{adv.note ? ` · ${adv.note}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveAdvance(st, adv)}
                              className="text-[#9B3426] font-semibold cursor-pointer"
                            >
                              ×
                            </button>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Salary Payments */}
                    <div className="bg-[#FAF6F0] rounded-xl p-3 space-y-2">
                      <p className="font-semibold text-[#2C1E16]">Salary Payments</p>
                      {(st.salaryPayments || []).length === 0 ? (
                        <p className="text-[#8B654B]">No salary paid yet.</p>
                      ) : (
                        (st.salaryPayments || []).map((sp) => (
                          <div key={sp.id} className="flex items-start justify-between gap-2 bg-white rounded-lg p-2 border border-[#E8DFD3]">
                            <div>
                              <p className="font-mono font-semibold text-[#2E6F4E]">
                                {formatMoney(sp.amount, sym)} ({sp.method.toUpperCase()})
                              </p>
                              <p className="text-[11px] text-[#8B654B]">
                                {sp.date}{sp.note ? ` · ${sp.note}` : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRemoveSalaryPayment(st, sp)}
                              className="text-[#9B3426] font-semibold cursor-pointer"
                            >
                              ×
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add / Edit Staff Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F140E]/55 p-4">
          <div className="w-full max-w-lg bg-[#FAF6F0] rounded-2xl border border-[#E8DFD3] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-white border-b border-[#E8DFD3] flex items-center justify-between">
              <h3 className="font-display text-xl font-semibold text-[#2C1E16]">
                {editingStaff ? `Edit ${editingStaff.name}` : 'Add Staff Member'}
              </h3>
              <button type="button" onClick={() => setFormOpen(false)} className="p-1.5 rounded-lg text-[#6B472E]">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSaveStaff} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">Staff Name *</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Rohan Verma"
                    className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">Phone Number *</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">Role</label>
                  <select
                    value={roleTitle}
                    onChange={(e) => setRoleTitle(e.target.value as StaffMember['roleTitle'])}
                    className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>{r}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">Email (optional)</label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="staff@cafe.in"
                    className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#2E6F4E] mb-1">
                    Base Monthly Salary ({sym}) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={baseSalary}
                    onChange={(e) => setBaseSalary(e.target.value)}
                    className="w-full rounded-lg bg-white border border-[#CFE4D7] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                    Working Days / Month
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={workingDays}
                    onChange={(e) => setWorkingDays(e.target.value)}
                    className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#2E6F4E] mb-1">
                    Number of Free (Paid) Leaves per Month
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={31}
                    value={paidLeavesAllowed}
                    onChange={(e) => setPaidLeavesAllowed(e.target.value)}
                    className="w-full rounded-lg bg-white border border-[#CFE4D7] px-3 py-2 text-sm font-mono"
                  />
                  <p className="text-[11px] text-[#8B654B] mt-1">
                    Per-day deduction for extra unpaid leave:{' '}
                    <span className="font-mono font-semibold text-[#2C1E16]">
                      {formatMoney(
                        (Number(baseSalary) || 0) / Math.max(1, Number(workingDays) || 30),
                        sym
                      )}
                      /day
                    </span>
                  </p>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#6B472E]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold hover:bg-[#23593D] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save Staff Member'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Action Modal: Leave / Advance / Pay Salary */}
      {actionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1F140E]/55 p-4">
          <div className="w-full max-w-md bg-[#FAF6F0] rounded-2xl border border-[#E8DFD3] shadow-2xl overflow-hidden">
            <div className="px-5 py-4 bg-white border-b border-[#E8DFD3] flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#2C1E16]">
                {actionModal.type === 'leave'
                  ? `Add Leave — ${actionModal.staff.name}`
                  : actionModal.type === 'advance'
                  ? `Add Advance — ${actionModal.staff.name}`
                  : `Pay Salary — ${actionModal.staff.name}`}
              </h3>
              <button type="button" onClick={() => setActionModal(null)} className="p-1.5 rounded-lg text-[#6B472E]">
                <X className="w-5 h-5" />
              </button>
            </div>

            {actionModal.type === 'leave' ? (
              <form onSubmit={handleAddLeave} className="p-5 space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#6B472E] mb-1">Leave Date</label>
                    <input
                      type="date"
                      value={leaveDate}
                      onChange={(e) => setLeaveDate(e.target.value)}
                      className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#6B472E] mb-1">Days</label>
                    <input
                      type="number"
                      min={0.5}
                      step="0.5"
                      value={leaveDays}
                      onChange={(e) => setLeaveDays(e.target.value)}
                      className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-xs font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">Leave Type</label>
                  <select
                    value={leaveType}
                    onChange={(e) => setLeaveType(e.target.value as 'paid' | 'unpaid')}
                    className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm"
                  >
                    <option value="unpaid">Extra Leave (Unpaid — deducts from salary)</option>
                    <option value="paid">Free Leave (uses paid leave allowance)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">Reason / Note</label>
                  <input
                    type="text"
                    value={leaveNote}
                    onChange={(e) => setLeaveNote(e.target.value)}
                    placeholder="Optional note"
                    className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setActionModal(null)} className="px-4 py-2 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#6B472E]">Cancel</button>
                  <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-[#4A2E1B] text-[#FAF6F0] text-xs font-semibold cursor-pointer">
                    {saving ? 'Saving...' : 'Save Leave'}
                  </button>
                </div>
              </form>
            ) : (
              <form
                onSubmit={actionModal.type === 'advance' ? handleAddAdvance : handlePaySalary}
                className="p-5 space-y-3.5"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#6B472E] mb-1">
                      Amount ({sym}) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={moneyAmount}
                      onChange={(e) => setMoneyAmount(e.target.value)}
                      className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#6B472E] mb-1">Date</label>
                    <input
                      type="date"
                      value={moneyDate}
                      onChange={(e) => setMoneyDate(e.target.value)}
                      className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-xs font-mono"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">Payment Mode</label>
                  <select
                    value={moneyMethod}
                    onChange={(e) => setMoneyMethod(e.target.value as 'cash' | 'online' | 'bank_transfer')}
                    className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm"
                  >
                    <option value="cash">Cash</option>
                    <option value="online">UPI / Online</option>
                    <option value="bank_transfer">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#6B472E] mb-1">Note</label>
                  <input
                    type="text"
                    value={moneyNote}
                    onChange={(e) => setMoneyNote(e.target.value)}
                    placeholder={actionModal.type === 'advance' ? 'e.g. Mid-month advance' : 'e.g. Dec 2026 salary'}
                    className="w-full rounded-lg bg-white border border-[#E8DFD3] px-3 py-2 text-sm"
                  />
                </div>
                <p className="text-[11px] text-[#2E6F4E]">
                  Automatically logs a Staff expense and recalculates Payables & Receivables.
                </p>
                <div className="flex justify-end gap-2 pt-2">
                  <button type="button" onClick={() => setActionModal(null)} className="px-4 py-2 rounded-lg border border-[#E8DFD3] text-xs font-semibold text-[#6B472E]">Cancel</button>
                  <button type="submit" disabled={saving} className="px-5 py-2 rounded-lg bg-[#2E6F4E] text-white text-xs font-semibold cursor-pointer">
                    {saving ? 'Saving...' : actionModal.type === 'advance' ? 'Save Advance' : 'Record Salary Payment'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
