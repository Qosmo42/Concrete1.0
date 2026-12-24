import React, { useState } from 'react';
import { Card, Button, Badge, Input, Select, Modal, Tabs, StatCard, Avatar, Progress } from '../../components/ui';
import { DEMO_STUDENTS } from '../../lib/demo-data';
import { cn, formatCurrency } from '../../lib/utils';
import {
  DollarSign, Plus, Search, Download, Filter, CreditCard,
  TrendingUp, AlertTriangle, CheckCircle2, Clock, FileText,
  Receipt, ArrowUpRight, ArrowDownRight, Wallet
} from 'lucide-react';

export function FinancePage() {
  const [activeTab, setActiveTab] = useState('overview');

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">Finance</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Manage fees, invoices, and payments</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm"><Download size={14} /> Export</Button>
          <Button size="sm"><Plus size={14} /> Record Payment</Button>
        </div>
      </div>

      <Tabs
        tabs={[
          { id: 'overview', label: 'Overview' },
          { id: 'invoices', label: 'Invoices', count: 156 },
          { id: 'payments', label: 'Payments' },
          { id: 'fee-structures', label: 'Fee Structures' },
        ]}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === 'overview' && <FinanceOverview />}
      {activeTab === 'invoices' && <InvoicesTab />}
      {activeTab === 'payments' && <PaymentsTab />}
      {activeTab === 'fee-structures' && <FeeStructuresTab />}
    </div>
  );
}

function FinanceOverview() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard label="Total Collected" value="ETB 1,245,000" icon={<DollarSign size={20} />} color="emerald" trend={{ value: 12, positive: true }} />
        <StatCard label="Outstanding" value="ETB 245,000" icon={<AlertTriangle size={20} />} color="red" />
        <StatCard label="This Month" value="ETB 185,000" icon={<TrendingUp size={20} />} color="navy" trend={{ value: 8, positive: true }} />
        <StatCard label="Overdue" value="ETB 89,000" icon={<Clock size={20} />} color="amber" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Collection Summary</h3>
          <div className="space-y-4">
            {[
              { grade: 'Grade 9', collected: 420000, total: 450000 },
              { grade: 'Grade 10', collected: 520000, total: 580000 },
              { grade: 'Grade 11', collected: 180000, total: 200000 },
              { grade: 'Grade 12', collected: 125000, total: 160000 },
            ].map((item) => (
              <div key={item.grade}>
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm text-gray-700 dark:text-gray-300">{item.grade}</span>
                  <span className="text-xs text-gray-500">{Math.round((item.collected / item.total) * 100)}%</span>
                </div>
                <Progress value={item.collected} max={item.total} color={item.collected / item.total > 0.9 ? 'emerald' : item.collected / item.total > 0.7 ? 'navy' : 'amber'} />
              </div>
            ))}
          </div>
        </Card>

        <Card>
          <h3 className="text-base font-semibold text-gray-900 dark:text-white mb-4">Payment Methods</h3>
          <div className="space-y-3">
            {[
              { method: 'Telebirr', amount: 520000, percentage: 42, color: 'bg-emerald-500' },
              { method: 'Bank Transfer', amount: 445000, percentage: 36, color: 'bg-navy-500' },
              { method: 'Cash', amount: 218000, percentage: 18, color: 'bg-amber-500' },
              { method: 'Other', amount: 62000, percentage: 4, color: 'bg-gray-400' },
            ].map((item) => (
              <div key={item.method} className="flex items-center gap-3">
                <div className={cn('w-3 h-3 rounded-full', item.color)} />
                <span className="text-sm text-gray-700 dark:text-gray-300 flex-1">{item.method}</span>
                <span className="text-sm font-medium text-gray-900 dark:text-white">{formatCurrency(item.amount)}</span>
                <span className="text-xs text-gray-500 w-10 text-right">{item.percentage}%</span>
              </div>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function InvoicesTab() {
  const invoices = [
    { id: 'INV-001', student: 'Ahmed Mohammed', amount: 3500, paid: 3500, status: 'paid', due: '2026-01-15' },
    { id: 'INV-002', student: 'Sara Hassan', amount: 3500, paid: 3500, status: 'paid', due: '2026-01-15' },
    { id: 'INV-003', student: 'Dawit Tadesse', amount: 3500, paid: 2000, status: 'partial', due: '2026-01-15' },
    { id: 'INV-004', student: 'Hana Bekele', amount: 3500, paid: 0, status: 'overdue', due: '2025-12-15' },
    { id: 'INV-005', student: 'Yonas Girma', amount: 3500, paid: 0, status: 'overdue', due: '2025-11-15' },
    { id: 'INV-006', student: 'Meron Alemu', amount: 3500, paid: 3500, status: 'paid', due: '2026-01-15' },
    { id: 'INV-007', student: 'Kidus Worku', amount: 3500, paid: 0, status: 'pending', due: '2026-02-15' },
    { id: 'INV-008', student: 'Tigist Solomon', amount: 3500, paid: 1500, status: 'partial', due: '2026-01-15' },
  ];

  return (
    <Card padding={false}>
      <div className="p-4 border-b border-gray-100 dark:border-gray-800 flex gap-3">
        <div className="flex-1 relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input type="text" placeholder="Search invoices..." className="w-full pl-9 pr-3 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-surface-dark text-sm focus:outline-none focus:ring-2 focus:ring-navy-500 text-gray-900 dark:text-gray-100" />
        </div>
        <Select options={[
          { value: '', label: 'All Status' },
          { value: 'paid', label: 'Paid' },
          { value: 'partial', label: 'Partial' },
          { value: 'pending', label: 'Pending' },
          { value: 'overdue', label: 'Overdue' },
        ]} className="w-32" />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 dark:border-gray-800">
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Invoice</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Student</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase hidden sm:table-cell">Amount</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase hidden md:table-cell">Paid</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase hidden lg:table-cell">Due Date</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50 dark:divide-gray-800/50">
            {invoices.map((inv) => (
              <tr key={inv.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30">
                <td className="px-4 py-3 text-sm font-mono text-gray-600 dark:text-gray-400">{inv.id}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Avatar name={inv.student} size="sm" />
                    <span className="text-sm text-gray-900 dark:text-gray-100">{inv.student}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 hidden sm:table-cell">{formatCurrency(inv.amount)}</td>
                <td className="px-4 py-3 text-sm text-gray-700 dark:text-gray-300 hidden md:table-cell">{formatCurrency(inv.paid)}</td>
                <td className="px-4 py-3 text-sm text-gray-500 hidden lg:table-cell">{new Date(inv.due).toLocaleDateString()}</td>
                <td className="px-4 py-3">
                  <Badge variant={
                    inv.status === 'paid' ? 'success' :
                    inv.status === 'partial' ? 'warning' :
                    inv.status === 'overdue' ? 'danger' : 'default'
                  }>
                    {inv.status}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function PaymentsTab() {
  const payments = [
    { id: 'PAY-001', student: 'Ahmed Mohammed', amount: 3500, method: 'Telebirr', ref: 'TB-892341', date: '2026-03-14' },
    { id: 'PAY-002', student: 'Sara Hassan', amount: 3500, method: 'Bank', ref: 'BK-445566', date: '2026-03-14' },
    { id: 'PAY-003', student: 'Dawit Tadesse', amount: 2000, method: 'Cash', ref: '', date: '2026-03-13' },
    { id: 'PAY-004', student: 'Hana Bekele', amount: 3500, method: 'Telebirr', ref: 'TB-892100', date: '2026-03-13' },
    { id: 'PAY-005', student: 'Meron Alemu', amount: 3500, method: 'Bank', ref: 'BK-445500', date: '2026-03-12' },
  ];

  return (
    <Card padding={false}>
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-100 dark:border-gray-800">
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Payment ID</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Student</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase">Amount</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase hidden sm:table-cell">Method</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase hidden md:table-cell">Reference</th>
              <th className="text-left px-4 py-3 text-xs font-semibold text-gray-500 uppercase hidden lg:table-cell">Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50 dark:divide-gray-800/50">
            {payments.map((pay) => (
              <tr key={pay.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/30">
                <td className="px-4 py-3 text-sm font-mono text-gray-600 dark:text-gray-400">{pay.id}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <Avatar name={pay.student} size="sm" />
                    <span className="text-sm text-gray-900 dark:text-gray-100">{pay.student}</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-sm font-semibold text-emerald-600">{formatCurrency(pay.amount)}</td>
                <td className="px-4 py-3 hidden sm:table-cell">
                  <Badge variant="outline">{pay.method}</Badge>
                </td>
                <td className="px-4 py-3 text-sm text-gray-500 font-mono hidden md:table-cell">{pay.ref || '-'}</td>
                <td className="px-4 py-3 text-sm text-gray-500 hidden lg:table-cell">{new Date(pay.date).toLocaleDateString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function FeeStructuresTab() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      {[
        { grade: 'Grade 9', tuition: 25000, materials: 5000, total: 30000 },
        { grade: 'Grade 10', tuition: 30000, materials: 5000, total: 35000 },
        { grade: 'Grade 11', tuition: 35000, materials: 7000, total: 42000 },
        { grade: 'Grade 12', tuition: 38000, materials: 7000, total: 45000 },
      ].map((item) => (
        <Card key={item.grade}>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-base font-semibold text-gray-900 dark:text-white">{item.grade}</h3>
            <Button variant="ghost" size="sm"><FileText size={14} /></Button>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Tuition</span>
              <span className="text-gray-900 dark:text-gray-100">{formatCurrency(item.tuition)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-500">Materials</span>
              <span className="text-gray-900 dark:text-gray-100">{formatCurrency(item.materials)}</span>
            </div>
            <div className="flex justify-between text-sm pt-2 border-t border-gray-100 dark:border-gray-800">
              <span className="font-medium text-gray-700 dark:text-gray-300">Total</span>
              <span className="font-bold text-navy-600">{formatCurrency(item.total)}</span>
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}
