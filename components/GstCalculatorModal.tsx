'use client';

import React, { useState, useMemo } from 'react';
import { FiPercent, FiCopy, FiCheck, FiRotateCcw } from 'react-icons/fi';

interface GstCalculatorModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const PRESET_GST_RATES = [3, 5, 12, 15, 18, 24, 29] as const;

export default function GstCalculatorModal({ isOpen, onClose }: GstCalculatorModalProps) {
  const [mode, setMode] = useState<'add' | 'deduct'>('deduct');
  const [amountInput, setAmountInput] = useState<string>('');
  const [selectedPreset, setSelectedPreset] = useState<number | null>(18);
  const [customRateInput, setCustomRateInput] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const effectiveGstRate = useMemo(() => {
    if (customRateInput.trim() !== '') {
      const parsed = Number(customRateInput);
      return isNaN(parsed) || parsed < 0 ? 0 : parsed;
    }
    return selectedPreset ?? 0;
  }, [customRateInput, selectedPreset]);

  const result = useMemo(() => {
    const amount = Number(amountInput);
    if (!amountInput || isNaN(amount) || amount <= 0) {
      return {
        originalAmount: 0,
        gstAmount: 0,
        cgst: 0,
        sgst: 0,
        finalAmount: 0,
      };
    }

    if (mode === 'add') {
      const gstAmount = amount * (effectiveGstRate / 100);
      const finalAmount = amount + gstAmount;
      return {
        originalAmount: amount,
        gstAmount,
        cgst: gstAmount / 2,
        sgst: gstAmount / 2,
        finalAmount,
      };
    } else {
      const finalAmount = amount / (1 + effectiveGstRate / 100);
      const gstAmount = amount - finalAmount;
      return {
        originalAmount: amount,
        gstAmount,
        cgst: gstAmount / 2,
        sgst: gstAmount / 2,
        finalAmount,
      };
    }
  }, [amountInput, mode, effectiveGstRate]);

  if (!isOpen) return null;

  const handleCopyFinal = async () => {
    if (result.finalAmount <= 0) return;
    try {
      await navigator.clipboard.writeText(result.finalAmount.toFixed(2));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Ignore clipboard errors if denied
    }
  };

  const handleReset = () => {
    setAmountInput('');
    setSelectedPreset(18);
    setCustomRateInput('');
    setMode('deduct');
    setCopied(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-xs p-3 sm:p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-zinc-200 w-full max-w-md max-h-[92dvh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="shrink-0 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-zinc-100 flex items-center justify-between bg-zinc-50/60">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-[#0B2747] text-white flex items-center justify-center shadow-xs shrink-0">
              <FiPercent className="h-4 w-4 text-[#1BA8E6]" />
            </div>
            <div>
              <h3 className="text-xs sm:text-sm font-extrabold text-[#0B2747] uppercase tracking-wider">GST Calculator</h3>
              <p className="text-[10px] sm:text-[11px] text-zinc-400 font-medium">Add or deduct GST tax instantly</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-700 text-2xl font-bold leading-none cursor-pointer p-1"
          >
            &times;
          </button>
        </div>

        <div className="p-4 sm:p-6 space-y-4 sm:space-y-5 overflow-y-auto flex-1">
          {/* Step 1: Mode Toggle */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
              Calculation Mode
            </label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-zinc-100 rounded-xl border border-zinc-200/80">
              <button
                type="button"
                onClick={() => setMode('add')}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  mode === 'add'
                    ? 'bg-[#0B2747] text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                + Add GST
              </button>
              <button
                type="button"
                onClick={() => setMode('deduct')}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  mode === 'deduct'
                    ? 'bg-[#0B2747] text-white shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                - Deduct GST
              </button>
            </div>
          </div>

          {/* Step 2: Amount Input */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
              {mode === 'add' ? 'Base Amount (Excl. GST) (₹)' : 'Total Amount (Incl. GST) (₹)'}
            </label>
            <input
              type="number"
              step="any"
              min="0"
              autoFocus
              value={amountInput}
              onChange={(e) => {
                if (e.target.value !== '' && Number(e.target.value) < 0) return;
                setAmountInput(e.target.value);
              }}
              placeholder="e.g. 1000"
              className="w-full px-4 py-2.5 border border-zinc-200 rounded-xl text-base font-bold text-zinc-900 font-mono bg-white focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/15 focus:border-[#1BA8E6] transition-colors"
            />
          </div>

          {/* Step 3: GST % Presets + Custom GST % */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                Select GST Percentage
              </label>
              <span className="text-[11px] font-bold text-[#1BA8E6] font-mono">
                Active: {effectiveGstRate}%
              </span>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {PRESET_GST_RATES.map((rate) => {
                const isSelected = customRateInput.trim() === '' && selectedPreset === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => {
                      setSelectedPreset(rate);
                      setCustomRateInput('');
                    }}
                    className={`py-2 rounded-xl text-xs font-extrabold font-mono border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#1BA8E6] text-white border-[#1BA8E6] shadow-xs'
                        : 'bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-[#1BA8E6]/50 hover:bg-sky-50/40'
                    }`}
                  >
                    {rate}%
                  </button>
                );
              })}

              <input
                type="number"
                step="any"
                min="0"
                max="100"
                value={customRateInput}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val !== '' && (Number(val) < 0 || Number(val) > 100)) return;
                  setCustomRateInput(val);
                  if (val.trim() !== '') {
                    setSelectedPreset(null);
                  } else {
                    setSelectedPreset(18);
                  }
                }}
                placeholder="Custom %"
                className={`px-2 py-2 rounded-xl text-xs font-extrabold font-mono text-center border focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/20 transition-colors ${
                  customRateInput.trim() !== ''
                    ? 'border-[#1BA8E6] bg-sky-50/50 text-[#0B2747]'
                    : 'border-zinc-200 bg-white text-zinc-800 placeholder:font-sans placeholder:font-semibold placeholder:text-zinc-400'
                }`}
              />
            </div>
          </div>

          {/* Step 4: Result Summary */}
          <div className="bg-[#0B2747] text-white rounded-2xl p-4 space-y-2 shadow-sm">
            <div className="flex justify-between items-center text-xs text-zinc-300 font-medium">
              <span>{mode === 'add' ? 'Base Amount:' : 'Original Amount (Incl. GST):'}</span>
              <span className="font-mono font-bold text-white">₹{result.originalAmount.toFixed(2)}</span>
            </div>

            <div className="flex justify-between items-center text-xs text-sky-300 font-medium">
              <span>CGST ({(effectiveGstRate / 2).toFixed(2).replace(/\.00$/, '')}%):</span>
              <span className="font-mono font-bold">
                {mode === 'add' ? '+' : '-'} ₹{result.cgst.toFixed(2)}
              </span>
            </div>

            <div className="flex justify-between items-center text-xs text-sky-300 font-medium">
              <span>SGST ({(effectiveGstRate / 2).toFixed(2).replace(/\.00$/, '')}%):</span>
              <span className="font-mono font-bold">
                {mode === 'add' ? '+' : '-'} ₹{result.sgst.toFixed(2)}
              </span>
            </div>

            <div className="flex justify-between items-center text-xs text-amber-300 font-semibold pt-1 border-t border-white/10">
              <span>Total GST Tax ({effectiveGstRate}%):</span>
              <span className="font-mono font-bold">
                {mode === 'add' ? '+' : '-'} ₹{result.gstAmount.toFixed(2)}
              </span>
            </div>

            <div className="pt-2.5 border-t border-white/15 flex items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-300 block">
                  {mode === 'add' ? 'Amount After Adding GST' : 'Amount After Deducting GST'}
                </span>
                <span className="text-2xl font-black font-mono text-emerald-400">
                  ₹{result.finalAmount.toFixed(2)}
                </span>
              </div>

              <button
                type="button"
                onClick={handleCopyFinal}
                disabled={result.finalAmount <= 0}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 text-xs font-bold text-white transition-colors cursor-pointer"
                title="Copy final amount"
              >
                {copied ? <FiCheck className="h-3.5 w-3.5 text-emerald-400" /> : <FiCopy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="flex justify-between items-center pt-1">
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-zinc-500 hover:text-zinc-800 hover:bg-zinc-100 rounded-xl transition-colors cursor-pointer"
            >
              <FiRotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
