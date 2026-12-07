'use client';

import React, { useState, useEffect } from 'react';
import { FiX, FiCheck, FiLoader, FiCreditCard } from 'react-icons/fi';
import { useBankDetails, BankDepartmentDetails } from '@/hooks/useBankDetails';
import { toTitleCase } from '@/lib/formatters';

interface BankDetailsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function BankDetailsModal({ isOpen, onClose }: BankDetailsModalProps) {
  const { bankDetails, updateBankDetails, isUpdating } = useBankDetails();
  const [formState, setFormState] = useState<BankDepartmentDetails>(bankDetails.gst);
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setFormState(bankDetails.gst);
      setStatusMsg(null);
    }
  }, [isOpen, bankDetails]);

  if (!isOpen) return null;

  const updateField = (field: keyof BankDepartmentDetails, value: string) => {
    setFormState((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);
    try {
      await updateBankDetails({ gst: formState, expense: formState });
      setStatusMsg({ type: 'success', text: 'Bank details updated successfully.' });
      setTimeout(() => {
        onClose();
      }, 600);
    } catch (err) {
      console.error('Failed to save bank details:', err);
      setStatusMsg({ type: 'error', text: 'Failed to save bank details. Please try again.' });
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-6 py-4 border-b border-zinc-200 bg-zinc-50 flex justify-between items-center">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-[#0B2747] text-white">
              <FiCreditCard className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-zinc-900">Bank Details</h2>
              <p className="text-xs text-zinc-500">
                Manage payment &amp; QR details displayed on invoices, quotations, and ledger reports.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-zinc-400 hover:text-zinc-600 rounded-xl hover:bg-zinc-200/50 transition-colors cursor-pointer"
          >
            <FiX className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSave} className="flex-1 flex flex-col overflow-hidden">
          <div className="p-6 overflow-y-auto space-y-4 flex-1">
            {statusMsg && (
              <div
                className={`px-4 py-2.5 rounded-xl text-xs font-semibold border ${
                  statusMsg.type === 'success'
                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    : 'bg-rose-50 text-rose-700 border-rose-200'
                }`}
              >
                {statusMsg.text}
              </div>
            )}

            <div className="p-4 rounded-xl border border-[#1BA8E6]/30 bg-zinc-50/50 space-y-4">
              <div className="flex items-center justify-between border-b border-zinc-200/80 pb-2">
                <span className="text-xs font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#E6F5FC] text-[#0B2747]">
                  Payment &amp; QR Details
                </span>
                <div className="w-12 h-12 bg-white border border-zinc-200 rounded-lg p-1 flex items-center justify-center overflow-hidden">
                  <img
                    src={formState.qrPath || '/HT-QR.png'}
                    alt="Payment QR"
                    className="w-full h-full object-contain"
                    onError={(e) => {
                      (e.target as HTMLImageElement).src = '/HT-QR.png';
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                    Bank Name
                  </label>
                  <input
                    type="text"
                    value={formState.bankName}
                    onChange={(e) => updateField('bankName', toTitleCase(e.target.value))}
                    placeholder="e.g. IDBI Bank"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl bg-white font-medium text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                    A/C Number
                  </label>
                  <input
                    type="text"
                    value={formState.accountNumber}
                    onChange={(e) => updateField('accountNumber', e.target.value)}
                    placeholder="e.g. 1089102000000213"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl bg-white font-mono font-bold text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                    IFSC Code
                  </label>
                  <input
                    type="text"
                    value={formState.ifscCode}
                    onChange={(e) => updateField('ifscCode', e.target.value.toUpperCase())}
                    placeholder="e.g. IBKL0001089"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl bg-white font-mono text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                    A/C Name
                  </label>
                  <input
                    type="text"
                    value={formState.accountName}
                    onChange={(e) => updateField('accountName', toTitleCase(e.target.value))}
                    placeholder="e.g. Hetal Trading Co."
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl bg-white font-medium text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                    UPI ID
                  </label>
                  <input
                    type="text"
                    value={formState.upiId}
                    onChange={(e) => updateField('upiId', e.target.value)}
                    placeholder="e.g. 1000240217000099.9428480067@idbi"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl bg-white font-mono text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6]"
                    required
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                    QR Image Path
                  </label>
                  <input
                    type="text"
                    value={formState.qrPath}
                    onChange={(e) => updateField('qrPath', e.target.value)}
                    placeholder="e.g. /HT-QR.png"
                    className="w-full px-3 py-2 border border-zinc-200 rounded-xl bg-white font-mono text-zinc-800 focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6]"
                    required
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="px-6 py-4 border-t border-zinc-200 bg-zinc-50 flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 border border-zinc-300 hover:bg-zinc-100 text-zinc-700 text-sm font-semibold rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isUpdating}
              className="flex items-center px-5 py-2 bg-[#0B2747] hover:bg-[#1BA8E6] text-white text-sm font-semibold rounded-xl shadow-sm transition-colors cursor-pointer disabled:opacity-50"
            >
              {isUpdating ? (
                <FiLoader className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <FiCheck className="mr-2 h-4 w-4" />
              )}
              {isUpdating ? 'Saving...' : 'Save Bank Details'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
