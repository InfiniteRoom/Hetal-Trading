'use client';

import React, { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { FiPlus, FiSearch, FiEdit, FiTrash2, FiLoader, FiDollarSign, FiCalendar } from 'react-icons/fi';
import { toTitleCase, formatCurrency } from '@/lib/formatters';
import { getTodayDateString, toYYYYMMDD, formatDateShort } from '@/lib/dateUtils';
import { useAppDialog } from '@/components/AppDialogProvider';

interface ShopExpense {
  id: number;
  date: string;
  name: string;
  amount: number;
  createdAt?: string;
}

export default function ExpensesTab() {
  const queryClient = useQueryClient();
  const { showConfirm, showAlert } = useAppDialog();

  const [searchQuery, setSearchQuery] = useState('');
  const [monthFilter, setMonthFilter] = useState('ALL');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ShopExpense | null>(null);
  const [form, setForm] = useState({
    date: getTodayDateString(),
    name: '',
    amount: '',
  });
  const [formError, setFormError] = useState('');

  const { data: expenses = [], isLoading } = useQuery<ShopExpense[]>({
    queryKey: ['shop-expenses'],
    queryFn: async () => {
      const res = await axios.get('/api/expenses');
      return res.data;
    },
    staleTime: 0,
    refetchOnMount: 'always',
  });

  const createMutation = useMutation({
    mutationFn: async (payload: { date: string; name: string; amount: number }) => {
      const res = await axios.post('/api/expenses', payload);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shop-expenses'] });
      setIsModalOpen(false);
      setEditingExpense(null);
      setForm({ date: getTodayDateString(), name: '', amount: '' });
      setFormError('');
    },
    onError: (err: any) => {
      setFormError(err.response?.data?.error || 'Failed to save expense');
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (payload: { id: number; date: string; name: string; amount: number }) => {
      const res = await axios.put('/api/expenses', payload);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shop-expenses'] });
      setIsModalOpen(false);
      setEditingExpense(null);
      setForm({ date: getTodayDateString(), name: '', amount: '' });
      setFormError('');
    },
    onError: (err: any) => {
      setFormError(err.response?.data?.error || 'Failed to update expense');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await axios.delete(`/api/expenses?id=${id}`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['shop-expenses'] });
    },
    onError: (err: any) => {
      void showAlert({
        title: 'Delete Failed',
        message: err.response?.data?.error || 'Failed to delete expense',
        variant: 'error',
      });
    },
  });

  const availableMonths = useMemo(() => {
    const map = new Map<string, string>();
    expenses.forEach((exp) => {
      if (!exp.date) return;
      const d = new Date(exp.date);
      if (isNaN(d.getTime())) return;
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleString('default', { month: 'long', year: 'numeric' });
      map.set(key, label);
    });
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [expenses]);

  const filteredExpenses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return expenses.filter((exp) => {
      if (monthFilter !== 'ALL') {
        const d = new Date(exp.date);
        const key = !isNaN(d.getTime())
          ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
          : '';
        if (key !== monthFilter) return false;
      }
      if (!q) return true;
      return (
        exp.name.toLowerCase().includes(q) ||
        formatDateShort(exp.date).toLowerCase().includes(q)
      );
    });
  }, [expenses, searchQuery, monthFilter]);

  const totalFilteredAmount = useMemo(
    () => filteredExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0),
    [filteredExpenses]
  );

  const currentMonthTotal = useMemo(() => {
    const now = new Date();
    const currKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return expenses
      .filter((e) => {
        const d = new Date(e.date);
        return !isNaN(d.getTime()) && `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` === currKey;
      })
      .reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
  }, [expenses]);

  const handleOpenAdd = () => {
    setEditingExpense(null);
    setForm({ date: getTodayDateString(), name: '', amount: '' });
    setFormError('');
    setIsModalOpen(true);
  };

  const handleOpenEdit = (exp: ShopExpense) => {
    setEditingExpense(exp);
    setForm({
      date: exp.date ? toYYYYMMDD(exp.date) : getTodayDateString(),
      name: exp.name,
      amount: String(exp.amount),
    });
    setFormError('');
    setIsModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = toTitleCase(form.name.trim());
    const amountVal = Number(form.amount);
    if (!form.date) {
      setFormError('Please select a date');
      return;
    }
    if (!cleanedName) {
      setFormError('Please enter an expense name');
      return;
    }
    if (isNaN(amountVal) || amountVal <= 0) {
      setFormError('Please enter a valid amount greater than 0');
      return;
    }

    setFormError('');
    if (editingExpense) {
      updateMutation.mutate({
        id: editingExpense.id,
        date: form.date,
        name: cleanedName,
        amount: amountVal,
      });
    } else {
      createMutation.mutate({
        date: form.date,
        name: cleanedName,
        amount: amountVal,
      });
    }
  };

  const handleDelete = async (exp: ShopExpense) => {
    const confirmed = await showConfirm({
      title: 'Delete Expense',
      message: `Are you sure you want to delete "${exp.name}" (${formatCurrency(exp.amount)})?`,
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (confirmed) {
      deleteMutation.mutate(exp.id);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm p-5 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Showing Expenses</span>
            <p className="text-2xl font-black text-[#0B2747] mt-1 font-mono">{formatCurrency(totalFilteredAmount)}</p>
            <p className="text-[11px] text-zinc-400 mt-0.5 font-medium">{filteredExpenses.length} entries</p>
          </div>
          <div className="p-3 bg-[#0B2747]/5 text-[#0B2747] rounded-2xl">
            <FiDollarSign className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm p-5 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">This Month</span>
            <p className="text-2xl font-black text-[#1BA8E6] mt-1 font-mono">{formatCurrency(currentMonthTotal)}</p>
            <p className="text-[11px] text-zinc-400 mt-0.5 font-medium">Current month shop expenses</p>
          </div>
          <div className="p-3 bg-[#1BA8E6]/10 text-[#1BA8E6] rounded-2xl">
            <FiCalendar className="h-5 w-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm p-5 flex items-center justify-between">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Quick Action</span>
            <p className="text-xs text-zinc-500 mt-1 font-medium">Record electricity, rent, tea, or other shop bills.</p>
          </div>
          <button
            type="button"
            onClick={handleOpenAdd}
            className="flex items-center px-4 py-2.5 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] rounded-xl shadow-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <FiPlus className="mr-1.5 h-4 w-4" /> Add Expense
          </button>
        </div>
      </div>

      {/* Expenses Table */}
      <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
        <div className="p-5 border-b border-zinc-100 flex flex-wrap items-center justify-between gap-4 bg-zinc-50/30">
          <div>
            <h3 className="text-sm font-extrabold text-[#0B2747] uppercase tracking-wider">Shop Expense Logs</h3>
            <p className="text-xs text-zinc-400 mt-0.5 font-medium">Track day-to-day operational expenses of the shop.</p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="px-3 py-2 border border-zinc-200 rounded-xl text-xs font-semibold text-zinc-700 bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/15 focus:border-[#1BA8E6] cursor-pointer"
            >
              <option value="ALL">All Months</option>
              {availableMonths.map(([key, label]) => (
                <option key={key} value={key}>{label}</option>
              ))}
            </select>

            <div className="relative">
              <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-400">
                <FiSearch className="h-4 w-4" />
              </span>
              <input
                type="text"
                placeholder="Search expense..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10 pr-4 py-2 border border-zinc-200 rounded-xl text-xs w-56 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/15 focus:border-[#1BA8E6] text-zinc-800 bg-white font-medium"
              />
            </div>

            <button
              type="button"
              onClick={handleOpenAdd}
              className="flex items-center px-4 py-2 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] rounded-xl shadow-xs transition-colors cursor-pointer whitespace-nowrap"
            >
              <FiPlus className="mr-1.5 h-3.5 w-3.5" /> Add Expense
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="p-14 text-center text-zinc-400 flex flex-col items-center justify-center">
            <FiLoader className="animate-spin h-6 w-6 mb-2 text-[#1BA8E6]" />
            <span className="text-xs font-semibold text-zinc-500">Loading expenses...</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
              <thead className="bg-zinc-50 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                <tr>
                  <th className="px-5 py-3">Date</th>
                  <th className="px-5 py-3">Expense Name</th>
                  <th className="px-5 py-3 text-right">Amount</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                {filteredExpenses.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="px-6 py-12 text-center text-zinc-500 font-semibold text-xs">
                      {searchQuery ? `No expenses found matching "${searchQuery}"` : 'No shop expenses recorded yet.'}
                    </td>
                  </tr>
                ) : (
                  filteredExpenses.map((exp) => (
                    <tr key={exp.id} className="hover:bg-zinc-50/40 transition-colors">
                      <td className="px-5 py-3.5 text-xs font-semibold text-zinc-500 whitespace-nowrap">
                        {formatDateShort(exp.date)}
                      </td>
                      <td className="px-5 py-3.5 font-bold text-zinc-900">
                        {exp.name}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-extrabold text-zinc-900 text-xs">
                        {formatCurrency(exp.amount)}
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(exp)}
                            className="text-[#1BA8E6] hover:text-indigo-800 p-1 border border-zinc-200 hover:border-indigo-200 rounded-lg transition-colors cursor-pointer bg-white"
                            title="Edit expense"
                          >
                            <FiEdit className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(exp)}
                            className="text-rose-600 hover:text-rose-800 p-1 border border-zinc-200 hover:border-rose-200 rounded-lg transition-colors cursor-pointer bg-white"
                            title="Delete expense"
                          >
                            <FiTrash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Expense Popup Form */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-2xl border border-zinc-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-6 py-4 border-b border-zinc-100 flex items-center justify-between bg-zinc-50/50">
              <h3 className="text-sm font-extrabold text-[#0B2747] uppercase tracking-wider">
                {editingExpense ? 'Edit Expense' : 'Add Expense'}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="text-zinc-400 hover:text-zinc-700 text-xl font-bold leading-none cursor-pointer"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {formError && (
                <div className="bg-rose-50 text-rose-800 p-3 rounded-xl text-xs font-semibold border border-rose-100">
                  {formError}
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Date
                </label>
                <input
                  type="date"
                  value={form.date}
                  onChange={(e) => setForm({ ...form, date: e.target.value })}
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/15 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Expense Name
                </label>
                <input
                  type="text"
                  autoFocus
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: toTitleCase(e.target.value) })}
                  placeholder="e.g. Electricity Bill"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/15 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                  required
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                  Amount (₹)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0.01"
                  value={form.amount}
                  onChange={(e) => {
                    if (e.target.value !== '' && Number(e.target.value) < 0) return;
                    setForm({ ...form, amount: e.target.value });
                  }}
                  placeholder="e.g. 1500"
                  className="w-full px-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/15 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono bg-white"
                  required
                />
              </div>

              <div className="pt-3 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 border border-zinc-200 hover:bg-zinc-50 text-zinc-600 text-xs font-bold rounded-xl transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createMutation.isPending || updateMutation.isPending}
                  className="px-5 py-2 bg-[#0B2747] hover:bg-[#1BA8E6] disabled:bg-zinc-300 text-white text-xs font-bold rounded-xl shadow-sm transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  {createMutation.isPending || updateMutation.isPending ? (
                    <FiLoader className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FiPlus className="h-3.5 w-3.5" />
                  )}
                  {editingExpense ? 'Update Expense' : 'Save Expense'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
