import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { formatCurrency, toTitleCase } from '@/lib/formatters';
import { formatDateShort } from '@/lib/dateUtils';
import { 
  FiPlus, 
  FiLoader, 
  FiSearch, 
  FiDollarSign, 
  FiCalendar, 
  FiFileText, 
  FiTrash2, 
  FiFilter,
  FiArrowUpRight,
  FiArrowDownLeft,
  FiUser
} from 'react-icons/fi';

interface ClientData {
  id: number;
  name: string;
  mobileNumber: string;
  address: string;
}

interface LedgersTabProps {
  clients: ClientData[];
}

interface LedgerEntry {
  id: number;
  type: 'CREDIT' | 'DEBIT';
  clientId: number;
  client: ClientData;
  amount: number;
  date: string;
  summary: string;
  user: {
    name: string;
    email: string;
  };
}

export default function LedgersTab({ clients = [] }: LedgersTabProps) {
  const queryClient = useQueryClient();
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [filterClient, setFilterClient] = useState<string>('ALL');
  const [filterType, setFilterType] = useState<string>('ALL');

  // Form states
  const [type, setType] = useState<'CREDIT' | 'DEBIT'>('CREDIT');
  const [paymentType, setPaymentType] = useState<'Cash' | 'Bank Transfer' | 'UPI'>('Cash');
  const [clientId, setClientId] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [date, setDate] = useState<string>(() => new Date().toISOString().split('T')[0]);
  const [summary, setSummary] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [success, setSuccess] = useState<string>('');

  // Fetch Ledger Records
  const { data: ledgers = [], isLoading } = useQuery<LedgerEntry[]>({
    queryKey: ['ledgers', filterClient],
    queryFn: async () => {
      const url = filterClient !== 'ALL' 
        ? `/api/ledgers?clientId=${filterClient}` 
        : '/api/ledgers';
      const res = await axios.get(url);
      return res.data;
    },
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
  });

  // Create Ledger Mutation
  const createLedgerMutation = useMutation({
    mutationFn: async (data: any) => {
      const res = await axios.post('/api/ledgers', data);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['ledgers'] });
      queryClient.invalidateQueries({ queryKey: ['sales-history'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client-ledgers'] });
      setSuccess('Invoice entry recorded and client account updated!');
      setError('');
      setAmount('');
      setSummary('');
      setType('CREDIT');
      setClientId('');
      setDate(new Date().toISOString().split('T')[0]);
      setTimeout(() => {
        setSuccess('');
        setIsModalOpen(false);
      }, 2000);
    },
    onError: (err: any) => {
      setError(err.response?.data?.error || 'Failed to record invoice transaction');
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clientId) {
      setError('Please select a customer');
      return;
    }
    const val = Math.round(Number(amount));
    if (isNaN(val) || val <= 0) {
      setError('Please enter a valid positive amount');
      return;
    }
    const finalSummary = (type === 'CREDIT')
      ? (summary.trim() ? `[${paymentType}] ${summary.trim()}` : `[${paymentType}]`)
      : summary;

    createLedgerMutation.mutate({
      type,
      clientId: Number(clientId),
      amount: val,
      department: 'GST',
      date,
      summary: finalSummary,
    });
  };

  // Filter ledgers locally by type
  const filteredLedgers = ledgers.filter((l) => {
    if (filterType !== 'ALL' && l.type !== filterType) return false;
    return true;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Toolbar card */}
      <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-sm flex flex-col sm:flex-row gap-4 items-center justify-between">
        <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
          {/* Client Filter */}
          <div className="flex items-center space-x-2">
            <span className="text-2xs font-bold text-zinc-400 uppercase tracking-wider">Client:</span>
            <select
              value={filterClient}
              onChange={(e) => setFilterClient(e.target.value)}
              className="px-3 py-1.5 border border-zinc-200 rounded-xl text-xs bg-white text-zinc-800 font-semibold focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-all cursor-pointer"
            >
              <option value="ALL">All Customers</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          {/* Type Filter */}
          <div className="flex items-center space-x-2">
            <span className="text-2xs font-bold text-zinc-400 uppercase tracking-wider">Type:</span>
            <select
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="px-3 py-1.5 border border-zinc-200 rounded-xl text-xs bg-white text-zinc-800 font-semibold focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-all cursor-pointer"
            >
              <option value="ALL">All Entries</option>
              <option value="CREDIT">CREDIT (Payments)</option>
              <option value="DEBIT">DEBIT (Adjustments)</option>
            </select>
          </div>
        </div>

        <button
          onClick={() => {
            setIsModalOpen(true);
            setError('');
            setSuccess('');
          }}
          className="flex items-center px-4 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-xs font-bold rounded-xl transition-all shadow-md cursor-pointer border border-transparent w-full sm:w-auto justify-center"
        >
          <FiPlus className="mr-1.5 h-4 w-4" /> Add Invoice Transaction
        </button>
      </div>

      {/* List Table */}
      <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-zinc-150 flex justify-between items-center bg-zinc-50/20">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Manual Invoice Register</h3>
            <p className="text-xs text-zinc-500 mt-1">Detailed list of manually added credit/debit records for customer accounts.</p>
          </div>
        </div>

        {isLoading ? (
          <div className="p-12 text-center text-zinc-400">
            <FiLoader className="animate-spin h-6 w-6 mx-auto mb-2 text-indigo-500" />
            <span className="text-xs font-semibold text-zinc-500">Loading invoice logs...</span>
          </div>
        ) : filteredLedgers.length === 0 ? (
          <div className="p-12 text-center text-zinc-500 text-sm font-semibold">
            No manual ledger entries found for this selection.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
              <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                <tr>
                  <th className="px-3 py-2">Date</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2 text-center">Type</th>
                  <th className="px-3 py-2 text-right">Amount</th>
                  <th className="px-3 py-2">Summary / Details</th>
                  <th className="px-3 py-2">Recorded By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 bg-white text-zinc-700">
                {filteredLedgers.map((item) => (
                  <tr key={item.id} className="hover:bg-zinc-50/10 transition-colors">
                    <td className="px-3 py-2 text-zinc-500 font-mono text-xs">
                      {formatDateShort(item.date)}
                    </td>
                    <td className="px-3 py-2 font-bold text-zinc-900">{item.client.name}</td>
                    <td className="px-3 py-2 text-center">
                      <span className={`inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-[9px] font-bold uppercase border ${
                        item.type === 'CREDIT'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                          : 'bg-rose-100 text-rose-800 border-rose-200'
                      }`}>
                        {item.type === 'CREDIT' ? (
                          <>
                            <FiArrowDownLeft className="h-2.5 w-2.5 text-emerald-600" />
                            <span>CREDIT</span>
                          </>
                        ) : (
                          <>
                            <FiArrowUpRight className="h-2.5 w-2.5 text-rose-600" />
                            <span>DEBIT</span>
                          </>
                        )}
                      </span>
                    </td>
                    <td className={`px-3 py-2 text-right font-bold font-mono text-xs ${
                      item.type === 'CREDIT' ? 'text-emerald-700' : 'text-zinc-900'
                    }`}>
                      {formatCurrency(item.amount)}
                    </td>
                    <td className="px-3 py-2 text-zinc-600 max-w-xs truncate" title={item.summary}>
                      {item.summary?.includes('[Product Return]') && (
                        <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-amber-100 text-amber-800 border border-amber-200 mr-1.5">
                          Product Return
                        </span>
                      )}
                      {item.summary ? (item.summary.includes('[Product Return]') ? item.summary.replace('[Product Return]', '').trim() : item.summary) : <span className="text-zinc-400 italic text-2xs">No notes provided</span>}
                    </td>
                    <td className="px-3 py-2 text-zinc-500 text-xs">
                      <span className="flex items-center space-x-1">
                        <FiUser className="h-3 w-3 text-zinc-400" />
                        <span>{item.user?.name || 'Operator'}</span>
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Ledger Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-zinc-950/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-zinc-200 max-w-md w-full overflow-hidden animate-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="p-5 border-b border-zinc-150 flex justify-between items-center bg-zinc-50/50">
              <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Record Invoice Entry</h3>
              <button
                onClick={() => setIsModalOpen(false)}
                className="text-zinc-450 hover:text-zinc-700 hover:bg-zinc-100 p-1.5 rounded-lg transition-all"
              >
                &times;
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              {error && (
                <div className="p-3 text-xs bg-rose-50 text-rose-800 rounded-xl border border-rose-250/50 font-semibold">
                  {error}
                </div>
              )}
              {success && (
                <div className="p-3 text-xs bg-emerald-50 text-emerald-800 rounded-xl border border-emerald-250/50 font-semibold">
                  {success}
                </div>
              )}

              {/* Type Select */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-zinc-450 uppercase tracking-wider block">Transaction Type</label>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => setType('CREDIT')}
                    className={`py-2 px-3 text-xs font-bold rounded-xl border transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
                      type === 'CREDIT'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300 ring-2 ring-emerald-500/5'
                        : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
                    }`}
                  >
                    <FiArrowDownLeft className="h-3.5 w-3.5" />
                    <span>CREDIT (Payment Recd)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setType('DEBIT')}
                    className={`py-2 px-3 text-xs font-bold rounded-xl border transition-all flex items-center justify-center space-x-1.5 cursor-pointer ${
                      type === 'DEBIT'
                        ? 'bg-rose-50 text-rose-800 border-rose-300 ring-2 ring-rose-500/5'
                        : 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50'
                    }`}
                  >
                    <FiArrowUpRight className="h-3.5 w-3.5" />
                    <span>DEBIT (Charge/Adjust)</span>
                  </button>
                </div>
              </div>

              {/* Payment Type (For CREDIT) */}
              {type === 'CREDIT' && (
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-zinc-450 uppercase tracking-wider block">Payment Type / Mode</label>
                  <select
                    value={paymentType}
                    onChange={(e) => setPaymentType(e.target.value as 'Cash' | 'Bank Transfer' | 'UPI')}
                    className="w-full px-3.5 py-2 border border-zinc-250 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] bg-white font-semibold text-zinc-800 transition-all cursor-pointer"
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="UPI">UPI</option>
                  </select>
                </div>
              )}

              {/* Client Select */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-zinc-450 uppercase tracking-wider block">Select Customer</label>
                <select
                  value={clientId}
                  onChange={(e) => setClientId(e.target.value)}
                  className="w-full px-3.5 py-2 border border-zinc-250 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] bg-white font-medium text-zinc-800 transition-all cursor-pointer"
                >
                  <option value="">-- Choose Customer --</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.name} ({c.mobileNumber})</option>
                  ))}
                </select>
              </div>

              {/* Amount */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-zinc-450 uppercase tracking-wider block">Transaction Amount (₹)</label>
                <div className="relative">
                  <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-400 font-bold text-xs">₹</span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="0.00"
                    value={amount}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val !== '' && Number(val) < 0) return;
                      setAmount(val);
                    }}
                    className="w-full pl-7 pr-3.5 py-2 border border-zinc-250 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] bg-white font-semibold text-zinc-800 transition-all"
                  />
                </div>
              </div>

              {/* Date */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-zinc-450 uppercase tracking-wider block">Transaction Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3.5 py-2 border border-zinc-250 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] bg-white font-semibold text-zinc-800 transition-all cursor-pointer"
                />
              </div>

              {/* Summary / Notes */}
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-zinc-450 uppercase tracking-wider block">Summary / Details</label>
                <textarea
                  rows={3}
                  placeholder="e.g. Received partial cash payment for statement balance..."
                  value={summary}
                  onChange={(e) => setSummary(toTitleCase(e.target.value))}
                  className="w-full px-3.5 py-2 border border-zinc-250 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] bg-white font-medium text-zinc-800 transition-all resize-none"
                />
              </div>

              {/* Action Buttons */}
              <div className="flex space-x-3 pt-3 border-t border-zinc-150">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2 text-xs font-bold text-zinc-700 bg-white border border-zinc-300 hover:bg-zinc-50 rounded-xl transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createLedgerMutation.isPending}
                  className="flex-1 py-2 text-xs font-bold text-white bg-[#0B2747] hover:bg-[#1BA8E6] disabled:opacity-50 rounded-xl shadow transition-all cursor-pointer"
                >
                  {createLedgerMutation.isPending ? 'Saving...' : 'Record Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
