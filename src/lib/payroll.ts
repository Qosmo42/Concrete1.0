import type { StaffMember } from '../types/models';

export interface StaffPayrollSummary {
  baseSalary: number;
  workingDays: number;
  perDayRate: number;
  paidLeavesAllowed: number;
  paidLeavesUsed: number;
  unpaidLeaveDays: number;
  unpaidLeaveDeduction: number;
  totalAdvances: number;
  totalSalaryPaid: number;
  netSalaryAfterDeductions: number; // max(0, base - unpaidLeave - advances)
  remainingPayable: number; // max(0, netSalaryAfterDeductions - totalSalaryPaid)
  receivableFromStaff: number; // max(0, unpaidLeave + advances + totalSalaryPaid - base)
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function calculateStaffPayroll(staff: StaffMember): StaffPayrollSummary {
  const baseSalary = Math.max(0, Number(staff.baseSalary) || 0);
  const workingDays = Math.max(1, Number(staff.workingDaysPerMonth) || 30);
  const perDayRate = baseSalary / workingDays;
  const paidLeavesAllowed = Math.max(0, Number(staff.paidLeavesAllowed) || 0);

  const leaves = staff.leaves || [];
  let requestedPaidDays = 0;
  let explicitUnpaidDays = 0;
  for (const entry of leaves) {
    const days = Math.max(0, Number(entry.days) || 0);
    if (entry.type === 'unpaid') {
      explicitUnpaidDays += days;
    } else {
      requestedPaidDays += days;
    }
  }

  const paidLeavesUsed = Math.min(requestedPaidDays, paidLeavesAllowed);
  const overflowUnpaidDays = Math.max(0, requestedPaidDays - paidLeavesAllowed);
  const unpaidLeaveDays = r2(explicitUnpaidDays + overflowUnpaidDays);
  const unpaidLeaveDeduction = r2(unpaidLeaveDays * perDayRate);

  const totalAdvances = r2(
    (staff.advances || []).reduce((sum, a) => sum + Math.max(0, Number(a.amount) || 0), 0)
  );
  const totalSalaryPaid = r2(
    (staff.salaryPayments || []).reduce((sum, p) => sum + Math.max(0, Number(p.amount) || 0), 0)
  );

  const rawNetAfterDeductions = r2(baseSalary - unpaidLeaveDeduction - totalAdvances);
  const netSalaryAfterDeductions = Math.max(0, rawNetAfterDeductions);

  const rawRemaining = r2(baseSalary - unpaidLeaveDeduction - totalAdvances - totalSalaryPaid);
  const remainingPayable = Math.max(0, rawRemaining);
  const receivableFromStaff = rawRemaining < 0 ? r2(Math.abs(rawRemaining)) : 0;

  return {
    baseSalary,
    workingDays,
    perDayRate: r2(perDayRate),
    paidLeavesAllowed,
    paidLeavesUsed: r2(paidLeavesUsed),
    unpaidLeaveDays,
    unpaidLeaveDeduction,
    totalAdvances,
    totalSalaryPaid,
    netSalaryAfterDeductions,
    remainingPayable,
    receivableFromStaff,
  };
}
