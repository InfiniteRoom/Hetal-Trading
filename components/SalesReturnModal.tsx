import React, { useState, useMemo } from 'react';
import axios from 'axios';
import { FiPlus, FiTrash2, FiLoader, FiRotateCcw } from 'react-icons/fi';
import { getTodayDateString } from '@/lib/dateUtils';

export interface SalesReturnItemForm {
  id: string;
  productId: string;
  quantity: number;
  sellingPrice?: number;
  discountPercent?: number;
  discount?: number;
}

interface SalesReturnModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  clients: any[];
  products: any[];
}

export default function SalesReturnModal({
  isOpen,
  onClose,
  onSuccess,
  clients = [],
  products = [],
}: SalesReturnModalProps) {
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateString());
  const [billingClientId, setBillingClientId] = useState<string>('');
  const [clientSearchTerm, setClientSearchTerm] = useState<string>('');
  const [isClientDropdownOpen, setIsClientDropdownOpen] = useState(false);

  const [returnBillNumber, setReturnBillNumber] = useState<string>('');
  const [originalBillNumber, setOriginalBillNumber] = useState<string>('');

  const [billingItems, setBillingItems] = useState<SalesReturnItemForm[]>([
    { id: '1', productId: '', quantity: 1, sellingPrice: undefined, discountPercent: 0 },
  ]);

  const [billExtraCharges, setBillExtraCharges] = useState<number>(0);
  const [billExtraGstRate, setBillExtraGstRate] = useState<number>(18);

  const [activeProductDropdownRowId, setActiveProductDropdownRowId] = useState<string | null>(null);
  const [productSearchTerms, setProductSearchTerms] = useState<Record<string, string>>({});
  const [dropdownPos, setDropdownPos] = useState<{
    top: number;
    left: number;
    width: number;
    openUp: boolean;
    rectTop?: number;
    maxHeight?: number;
  } | null>(null);

  const [error, setError] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  const calculateDropdownPos = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;
    const openUp = spaceBelow < 220 && spaceAbove > spaceBelow;
    return {
      top: rect.bottom + 4,
      left: rect.left,
      width: Math.max(rect.width, 240),
      openUp,
      rectTop: rect.top,
      maxHeight: Math.min(openUp ? spaceAbove - 20 : spaceBelow - 20, 220),
    };
  };

  const filteredProducts = useMemo(() => {
    return (products || []).slice().sort((a, b) => {
      const nameComp = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      if (nameComp !== 0) return nameComp;
      return a.hsnCode.localeCompare(b.hsnCode, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [products]);

  const totals = useMemo(() => {
    const sub = billingItems.reduce((acc, curr) => {
      const prod = products?.find((p) => p.id === Number(curr.productId));
      const price =
        curr.sellingPrice !== undefined
          ? Number(curr.sellingPrice)
          : prod
          ? prod.sellingPrice || prod.purchasePrice || 0
          : 0;
      const baseAmount = price * curr.quantity;
      const gstRate = prod ? prod.gstRate || 18 : 18;
      const raw = baseAmount + baseAmount * (gstRate / 100);
      const discPercent =
        curr.discountPercent !== undefined
          ? Number(curr.discountPercent)
          : curr.discount
          ? raw > 0
            ? (curr.discount / raw) * 100
            : 0
          : 0;
      const discAmount = raw * (discPercent / 100);
      return acc + Math.max(0, raw - discAmount);
    }, 0);
    const extraBase = Number(billExtraCharges) || 0;
    const extraGstRate = Number(billExtraGstRate) || 0;
    const extraGstAmount = extraBase * (extraGstRate / 100);
    const extraTotal = extraBase + extraGstAmount;
    return {
      sub,
      extraBase,
      extraGstRate,
      extraGstAmount,
      extra: extraTotal,
      grand: Math.round(sub + extraTotal),
    };
  }, [billingItems, billExtraCharges, billExtraGstRate, products]);

  const addRow = () => {
    setBillingItems((prev) => [
      ...prev,
      {
        id: Date.now().toString(),
        productId: '',
        quantity: 1,
        sellingPrice: undefined,
        discountPercent: 0,
      },
    ]);
  };

  const deleteRow = (id: string) => {
    if (billingItems.length === 1) return;
    setBillingItems((prev) => prev.filter((it) => it.id !== id));
  };

  const handleRowChange = (id: string, field: keyof SalesReturnItemForm, value: any) => {
    setBillingItems((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          const updated = { ...item, [field]: value };
          if (field === 'productId') {
            const p = products?.find((prod) => prod.id === Number(value));
            if (p) {
              updated.sellingPrice = p.sellingPrice || p.purchasePrice || 0;
            }
          }
          return updated;
        }
        return item;
      })
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!billingClientId || !returnBillNumber || !selectedDate || billingItems.some((item) => !item.productId)) {
      setError('Please fill in Customer, Return Bill Number, Date, and select valid Products for all rows.');
      return;
    }

    setIsSubmitting(true);
    setError('');

    try {
      const payload = {
        returnBillNumber,
        originalBillNumber: originalBillNumber.trim() || undefined,
        clientId: Number(billingClientId),
        department: 'GST',
        date: selectedDate,
        extraCharges: Number(billExtraCharges) || 0,
        extraGstRate: Number(billExtraGstRate) || 18,
        items: billingItems.map((item) => {
          const prod = products?.find((p) => p.id === Number(item.productId));
          const price =
            item.sellingPrice !== undefined
              ? Number(item.sellingPrice)
              : prod
              ? prod.sellingPrice || prod.purchasePrice || 0
              : 0;
          return {
            productId: Number(item.productId),
            quantity: Number(item.quantity),
            sellingPrice: price,
            discountPercent: Number(item.discountPercent) || 0,
          };
        }),
      };

      await axios.post('/api/sales/returns', payload);
      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Sales return error:', err);
      setError(err.response?.data?.error || 'Failed to submit sales return');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-zinc-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl border border-zinc-100 shadow-2xl w-full max-w-7xl overflow-hidden animate-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col">
        {/* Modal Header */}
        <div className="p-5 border-b border-zinc-100 flex justify-between items-center bg-amber-50/50">
          <div className="flex items-center space-x-2.5">
            <div className="h-8 w-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-bold">
              <FiRotateCcw className="h-4 w-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">
                Sales Return Entry
              </h4>
              <p className="text-[10px] text-zinc-500 font-semibold mt-0.5">
                Record product returns from customer &bull; Restocks inventory and credits customer ledger
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-800 text-2xl font-bold transition-colors cursor-pointer focus:outline-none"
          >
            &times;
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="flex-1 flex flex-col overflow-hidden">
          <div
            className="p-6 space-y-6 overflow-y-auto flex-1 pb-6"
            onScroll={() => setActiveProductDropdownRowId(null)}
          >
            {error && (
              <div className="bg-rose-50 text-rose-800 p-3.5 rounded-xl text-xs font-semibold border border-rose-100">
                {error}
              </div>
            )}

            {/* Section 1: Transaction Params */}
            <div className="bg-zinc-50/30 p-5 rounded-2xl border border-zinc-200/50 space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                {/* Entry Date */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Entry Date
                  </label>
                  <input
                    type="date"
                    value={selectedDate}
                    onChange={(e) => setSelectedDate(e.target.value)}
                    className="w-full h-10 px-3 py-2 border border-zinc-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/10 focus:border-amber-500 transition-colors font-medium text-zinc-800"
                    required
                  />
                </div>

                {/* Client - Searchable Dropdown */}
                <div className="relative">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Select Customer
                  </label>
                  <input
                    type="text"
                    placeholder="Search customer by name..."
                    value={
                      isClientDropdownOpen
                        ? clientSearchTerm
                        : clients?.find((c) => c.id === Number(billingClientId))?.name || ''
                    }
                    onFocus={() => {
                      setIsClientDropdownOpen(true);
                      setClientSearchTerm('');
                    }}
                    onChange={(e) => setClientSearchTerm(e.target.value)}
                    onBlur={() => setTimeout(() => setIsClientDropdownOpen(false), 200)}
                    className="w-full h-10 px-3 py-2 border border-zinc-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/10 focus:border-amber-500 transition-colors font-medium text-zinc-800 placeholder-zinc-400"
                    required
                    readOnly={!isClientDropdownOpen && !!billingClientId}
                  />
                  {isClientDropdownOpen && (
                    <div className="absolute left-0 mt-1.5 w-full bg-white border border-zinc-200 rounded-xl shadow-2xl z-[200] max-h-52 overflow-y-auto divide-y divide-zinc-100 py-1 animate-in fade-in slide-in-from-top-1 duration-150">
                      {(clients || [])
                        .filter(
                          (c) =>
                            c.name.toLowerCase().includes(clientSearchTerm.toLowerCase()) ||
                            c.mobileNumber.includes(clientSearchTerm)
                        )
                        .map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onMouseDown={() => {
                              setBillingClientId(c.id.toString());
                              setClientSearchTerm('');
                              setIsClientDropdownOpen(false);
                            }}
                            className="w-full px-4 py-2.5 text-left text-xs font-semibold hover:bg-amber-50/70 text-zinc-800 hover:text-amber-900 transition-colors flex flex-col cursor-pointer"
                          >
                            <span className="font-bold text-zinc-900">{c.name}</span>
                            <span className="text-[10px] text-zinc-400 font-mono">{c.mobileNumber}</span>
                          </button>
                        ))}
                      {(clients || []).filter(
                        (c) =>
                          c.name.toLowerCase().includes(clientSearchTerm.toLowerCase()) ||
                          c.mobileNumber.includes(clientSearchTerm)
                      ).length === 0 && (
                        <div className="px-4 py-3 text-xs text-zinc-400 italic text-center">No matching clients</div>
                      )}
                    </div>
                  )}
                </div>

                {/* Return Bill Number */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Return Bill Number
                  </label>
                  <input
                    type="text"
                    value={returnBillNumber}
                    onChange={(e) => setReturnBillNumber(e.target.value)}
                    placeholder="e.g. RET-001 or CN-001..."
                    className="w-full h-10 px-3 py-2 border border-zinc-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/10 focus:border-amber-500 transition-colors font-mono font-bold text-zinc-800"
                    required
                  />
                </div>

                {/* Original Bill Number Reference (Optional) */}
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                    Original Bill No (Optional)
                  </label>
                  <input
                    type="text"
                    value={originalBillNumber}
                    onChange={(e) => setOriginalBillNumber(e.target.value)}
                    placeholder="Ref Sales Bill No..."
                    className="w-full h-10 px-3 py-2 border border-zinc-200 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/10 focus:border-amber-500 transition-colors font-mono text-zinc-800"
                  />
                </div>
              </div>
            </div>

            {/* Section 2: Items Table */}
            <div className="border border-zinc-200 rounded-2xl overflow-visible">
              <div className="p-4 border-b border-zinc-150 flex justify-between items-center bg-zinc-50/30">
                <div className="flex items-center space-x-2">
                  <span className="text-xs font-bold text-zinc-800 uppercase tracking-wider">
                    Sells Return Entry Grid Table
                  </span>
                </div>
                <button
                  type="button"
                  onClick={addRow}
                  className="flex items-center px-3 py-1.5 text-2xs font-bold text-amber-700 border border-amber-200 hover:bg-amber-50/50 rounded-lg transition-all bg-white shadow-2xs cursor-pointer"
                >
                  <FiPlus className="mr-1 h-3 w-3" /> Add Product
                </button>
              </div>

              <div className="overflow-visible">
                <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
                  <thead className="bg-zinc-50/40 text-zinc-600 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                    <tr>
                      <th className="px-4 py-3 w-[16%]">Product Specifications</th>
                      <th className="px-4 py-3 w-[8%]">HSN Code</th>
                      <th className="px-4 py-3 w-[6%] text-center font-semibold">GST %</th>
                      <th className="px-4 py-3 w-[9%] text-center font-semibold">Qty</th>
                      <th className="px-4 py-3 w-[11%] text-center font-semibold">Selling Price (₹)</th>
                      <th className="px-4 py-3 w-[10%] text-right font-semibold">Amount (₹)</th>
                      <th className="px-4 py-3 w-[9%] text-center font-semibold">Discount (%)</th>
                      <th className="px-4 py-3 w-[10%] text-right font-semibold">Discount (₹)</th>
                      <th className="px-4 py-3 w-[10%] text-right font-semibold">Raw Total</th>
                      <th className="px-4 py-3 w-[11%] text-right font-semibold">Discounted Total</th>
                      <th className="px-4 py-3 text-center w-[6%]">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 bg-white text-zinc-800">
                    {billingItems.map((item) => {
                      const selectedProduct = products?.find((p) => p.id === Number(item.productId));
                      const serial = selectedProduct?.hsnCode || '-';
                      const unit = selectedProduct?.unit || 'mtr';
                      const gstRate = selectedProduct?.gstRate ?? 18;
                      const defaultPrice = selectedProduct
                        ? selectedProduct.sellingPrice || selectedProduct.purchasePrice || 0
                        : 0;
                      const sellingPrice = item.sellingPrice !== undefined ? item.sellingPrice : defaultPrice;
                      const baseAmount = sellingPrice * item.quantity;
                      const rawTotal = baseAmount + baseAmount * (gstRate / 100);
                      const discPercent =
                        item.discountPercent !== undefined
                          ? Number(item.discountPercent)
                          : item.discount
                          ? rawTotal > 0
                            ? (item.discount / rawTotal) * 100
                            : 0
                          : 0;
                      const discountAmount = rawTotal * (discPercent / 100);
                      const discountedTotal = Math.max(0, rawTotal - discountAmount);

                      return (
                        <tr
                          key={item.id}
                          className="hover:bg-zinc-50/10 transition-all duration-150"
                          style={{
                            position: 'relative',
                            zIndex: activeProductDropdownRowId === item.id ? 50 : 1,
                          }}
                        >
                          <td className="px-4 py-3 relative overflow-visible">
                            <div className="relative">
                              <input
                                type="text"
                                placeholder="Search & choose product..."
                                value={
                                  activeProductDropdownRowId === item.id
                                    ? productSearchTerms[item.id] ?? ''
                                    : selectedProduct
                                    ? selectedProduct.name
                                    : ''
                                }
                                onFocus={(e) => {
                                  setDropdownPos(calculateDropdownPos(e.currentTarget));
                                  setActiveProductDropdownRowId(item.id);
                                  setProductSearchTerms((prev) => ({
                                    ...prev,
                                    [item.id]: selectedProduct ? selectedProduct.name : '',
                                  }));
                                }}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDropdownPos(calculateDropdownPos(e.currentTarget));
                                  setProductSearchTerms((prev) => ({ ...prev, [item.id]: val }));
                                }}
                                onBlur={() => {
                                  setTimeout(() => {
                                    setActiveProductDropdownRowId(null);
                                  }, 250);
                                }}
                                className="w-full px-3.5 py-2 border border-zinc-250 rounded-xl text-xs font-semibold text-zinc-950 bg-white placeholder-zinc-450 focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-all shadow-2xs"
                                required={!item.productId}
                              />
                              {activeProductDropdownRowId === item.id && dropdownPos && (
                                <div
                                  style={{
                                    position: 'fixed',
                                    top: dropdownPos.openUp ? 'auto' : `${dropdownPos.top}px`,
                                    bottom: dropdownPos.openUp
                                      ? `${window.innerHeight - (dropdownPos.rectTop ?? dropdownPos.top) + 4}px`
                                      : 'auto',
                                    left: `${dropdownPos.left}px`,
                                    width: `${dropdownPos.width}px`,
                                    maxHeight: `${dropdownPos.maxHeight || 160}px`,
                                    zIndex: 9999,
                                  }}
                                  className="bg-white border border-zinc-200 rounded-xl shadow-2xl overflow-y-auto divide-y divide-zinc-100 py-1 animate-in fade-in slide-in-from-top-1 duration-150"
                                >
                                  {filteredProducts
                                    .filter((p) => {
                                      const query = (productSearchTerms[item.id] || '').toLowerCase();
                                      return (
                                        !query ||
                                        p.name.toLowerCase().includes(query) ||
                                        p.hsnCode.toLowerCase().includes(query)
                                      );
                                    })
                                    .map((p) => (
                                      <button
                                        key={p.id}
                                        type="button"
                                        onMouseDown={() => {
                                          handleRowChange(item.id, 'productId', p.id.toString());
                                          setActiveProductDropdownRowId(null);
                                        }}
                                        className="w-full px-4 py-2.5 text-left text-xs font-semibold hover:bg-amber-50/70 text-zinc-800 hover:text-amber-900 transition-colors flex flex-col space-y-0.5 cursor-pointer"
                                      >
                                        <div className="flex justify-between items-center">
                                          <span className="font-bold text-zinc-900">{p.name}</span>
                                          <span className="font-mono text-[10px] text-zinc-400 font-bold uppercase">
                                            {p.hsnCode}
                                          </span>
                                        </div>
                                        <div className="flex justify-between items-center text-[10px] text-zinc-500">
                                          <span>
                                            ₹{p.purchasePrice.toFixed(2)} / {p.unit}
                                          </span>
                                          <span
                                            className={
                                              p.inventory > 0
                                                ? 'text-emerald-600 font-bold'
                                                : 'text-rose-600 font-bold'
                                            }
                                          >
                                            Stock: {p.inventory}
                                          </span>
                                        </div>
                                      </button>
                                    ))}
                                  {filteredProducts.filter((p) => {
                                    const query = (productSearchTerms[item.id] || '').toLowerCase();
                                    return (
                                      !query ||
                                      p.name.toLowerCase().includes(query) ||
                                      p.hsnCode.toLowerCase().includes(query)
                                    );
                                  }).length === 0 && (
                                    <div className="px-4 py-3 text-xs text-zinc-400 italic text-center font-medium">
                                      No matching products
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-zinc-500 font-mono font-medium text-xs">{serial}</td>
                          <td className="px-4 py-3 text-center font-semibold text-zinc-500 font-mono text-xs">
                            {gstRate}%
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-center space-x-1.5">
                              <input
                                type="number"
                                step="any"
                                min={0.001}
                                value={item.quantity}
                                onChange={(e) => handleRowChange(item.id, 'quantity', Number(e.target.value))}
                                className="w-16 px-2.5 py-1.5 border border-zinc-250 rounded-xl text-right text-xs font-bold text-zinc-950 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-colors shadow-2xs font-mono"
                                required
                              />
                              <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">
                                {unit}
                              </span>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-center space-x-1">
                              <span className="text-xs font-bold text-zinc-400">₹</span>
                              <input
                                type="number"
                                step="any"
                                min={0}
                                value={
                                  item.sellingPrice !== undefined
                                    ? item.sellingPrice === 0
                                      ? ''
                                      : item.sellingPrice
                                    : selectedProduct
                                    ? defaultPrice === 0
                                      ? ''
                                      : defaultPrice
                                    : ''
                                }
                                onChange={(e) => {
                                  const val = e.target.value === '' ? 0 : Number(e.target.value);
                                  handleRowChange(item.id, 'sellingPrice', val);
                                }}
                                placeholder={defaultPrice ? defaultPrice.toString() : '0.00'}
                                className="w-20 px-2.5 py-1.5 border border-zinc-250 rounded-xl text-right text-xs font-bold text-zinc-950 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-colors shadow-2xs font-mono"
                              />
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-zinc-700 font-mono text-xs">
                            ₹{baseAmount.toFixed(2)}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center justify-center space-x-1">
                              <input
                                type="number"
                                step="any"
                                min={0}
                                max={100}
                                value={
                                  item.discountPercent === undefined
                                    ? item.discount
                                      ? Number(((item.discount / (rawTotal || 1)) * 100).toFixed(2))
                                      : ''
                                    : item.discountPercent === 0
                                    ? ''
                                    : item.discountPercent
                                }
                                onChange={(e) => {
                                  const val = e.target.value === '' ? 0 : Number(e.target.value);
                                  handleRowChange(item.id, 'discountPercent', val);
                                }}
                                placeholder="0"
                                className="w-16 px-2 py-1.5 border border-zinc-250 rounded-xl text-center text-xs font-extrabold text-zinc-950 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/20 focus:border-amber-500 transition-colors shadow-2xs font-mono"
                              />
                              <span className="text-xs font-bold text-zinc-500">%</span>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-amber-600 font-mono text-xs">
                            ₹{discountAmount.toFixed(2)}
                          </td>
                          <td className="px-4 py-3 text-right font-semibold text-zinc-700 font-mono text-xs">
                            ₹{rawTotal.toFixed(2)}
                          </td>
                          <td className="px-4 py-3 text-right font-black text-amber-600 font-mono text-xs">
                            ₹{discountedTotal.toFixed(2)}
                          </td>
                          <td className="px-5 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => deleteRow(item.id)}
                              disabled={billingItems.length === 1}
                              className="text-red-500 hover:text-red-700 hover:bg-rose-50 disabled:bg-transparent disabled:text-zinc-350 p-1.5 rounded-xl transition-all cursor-pointer"
                            >
                              <FiTrash2 className="h-4.5 w-4.5 text-red-650" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={11} className="px-5 py-3">
                        <div className="flex flex-wrap justify-between items-center gap-3">
                          <button
                            type="button"
                            onClick={addRow}
                            className="flex items-center px-3 py-1.5 text-2xs font-bold text-amber-700 border border-amber-200 hover:bg-amber-50/50 rounded-lg transition-all bg-white shadow-2xs cursor-pointer"
                          >
                            <FiPlus className="mr-1 h-3 w-3" /> Add Product
                          </button>

                          <div className="flex flex-wrap items-center gap-4">
                            <div className="flex items-center space-x-2">
                              <span className="text-zinc-500 font-bold uppercase tracking-wider text-[10px]">
                                Shipping Charges (₹):
                              </span>
                              <input
                                type="number"
                                step="any"
                                min={0}
                                value={billExtraCharges === 0 ? '' : billExtraCharges}
                                onChange={(e) => setBillExtraCharges(Number(e.target.value))}
                                placeholder="0"
                                className="w-28 px-3 py-1.5 border border-zinc-200 rounded-xl text-right text-xs font-extrabold text-zinc-950 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/15 focus:border-amber-500 transition-colors shadow-2xs font-mono"
                              />
                            </div>

                            <div className="flex items-center space-x-2">
                              <span className="text-zinc-500 font-bold uppercase tracking-wider text-[10px]">
                                Shipping GST:
                              </span>
                              <select
                                value={billExtraGstRate}
                                onChange={(e) => setBillExtraGstRate(Number(e.target.value))}
                                className="px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-extrabold text-zinc-950 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/15 focus:border-amber-500 transition-colors shadow-2xs cursor-pointer font-mono"
                              >
                                <option value={18}>18% GST</option>
                                <option value={12}>12% GST</option>
                                <option value={5}>5% GST</option>
                                <option value={0}>0% GST</option>
                              </select>
                            </div>
                          </div>
                        </div>
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>

          {/* Modal Footer */}
          <div className="p-5 border-t border-zinc-150 bg-zinc-50/30 flex flex-col sm:flex-row justify-between items-center gap-4">
            <div className="flex flex-wrap items-center gap-5 text-xs text-zinc-500 font-medium">
              <div>
                <span>Subtotal: </span>
                <span className="font-bold text-zinc-800 font-mono">₹{totals.sub.toFixed(2)}</span>
              </div>
              <div>
                <span>Shipping Charges: </span>
                <span className="font-bold text-zinc-800 font-mono">₹{totals.extraBase.toFixed(2)}</span>
              </div>
              {totals.extraGstAmount > 0 && (
                <div>
                  <span>Shipping GST ({totals.extraGstRate}%): </span>
                  <span className="font-bold text-amber-600 font-mono">+₹{totals.extraGstAmount.toFixed(2)}</span>
                </div>
              )}
              <div>
                <span>Total Shipping: </span>
                <span className="font-bold text-amber-700 font-mono">₹{totals.extra.toFixed(2)}</span>
              </div>
            </div>

            <div className="flex items-center space-x-4">
              <div className="text-right">
                <span className="text-[10px] text-zinc-400 block font-bold uppercase tracking-wider">
                  Grand Return Total
                </span>
                <span className="text-xl font-black text-amber-600 font-mono">₹{totals.grand.toFixed(2)}</span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 border border-zinc-200 hover:bg-zinc-50 text-zinc-500 text-xs font-bold rounded-xl transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="flex items-center px-6 py-2.5 bg-gradient-to-r from-amber-600 to-amber-700 hover:from-amber-700 hover:to-amber-800 disabled:from-zinc-400 disabled:to-zinc-400 text-white font-bold text-sm rounded-xl shadow-md transition-all cursor-pointer"
              >
                {isSubmitting && <FiLoader className="mr-2 animate-spin" />}
                Save Return
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

