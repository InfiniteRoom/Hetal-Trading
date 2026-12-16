import React, { useState, useMemo, useEffect } from 'react';
import axios from 'axios';
import { FiPlus, FiTrash2, FiLoader, FiRotateCcw, FiSearch, FiCalendar, FiFileText } from 'react-icons/fi';
import { getTodayDateString } from '@/lib/dateUtils';
import { toTitleCase } from '@/lib/formatters';

export interface PurchaseReturnItemForm {
  id: string;
  productId: string;
  quantity: number;
  purchasePrice?: number;
  discountPercent?: number;
  discount?: number;
}

interface PurchaseReturnModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  vendors: any[];
  products: any[];
  initialVendorId?: string | number | null;
  purchases?: any[];
}

export default function PurchaseReturnModal({
  isOpen,
  onClose,
  onSuccess,
  vendors = [],
  products = [],
  initialVendorId = null,
  purchases = [],
}: PurchaseReturnModalProps) {
  const [selectedDate, setSelectedDate] = useState<string>(getTodayDateString());
  const [vendorId, setVendorId] = useState<string>('');
  const [vendorSearchTerm, setVendorSearchTerm] = useState<string>('');
  const [isVendorDropdownOpen, setIsVendorDropdownOpen] = useState(false);

  const [creditNoteNumber, setCreditNoteNumber] = useState<string>('');
  const [originalBillNumber, setOriginalBillNumber] = useState<string>('');
  const [reason, setReason] = useState<string>('');

  const [returnItems, setReturnItems] = useState<PurchaseReturnItemForm[]>([
    { id: '1', productId: '', quantity: 1, purchasePrice: undefined, discountPercent: 0 },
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

  // Set initial vendor if passed
  useEffect(() => {
    if (initialVendorId) {
      setVendorId(String(initialVendorId));
      const found = vendors.find((v) => v.id === Number(initialVendorId));
      if (found) {
        setVendorSearchTerm(found.name);
      }
    }
  }, [initialVendorId, vendors, isOpen]);

  // Suggest a default Credit Note number if blank
  useEffect(() => {
    if (isOpen && !creditNoteNumber) {
      const randomSuffix = Math.floor(1000 + Math.random() * 9000);
      setCreditNoteNumber(`CN-${Date.now().toString().slice(-4)}-${randomSuffix}`);
    }
  }, [isOpen, creditNoteNumber]);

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

  const filteredVendors = useMemo(() => {
    if (!vendorSearchTerm) return vendors;
    const lower = vendorSearchTerm.toLowerCase();
    return vendors.filter(
      (v) =>
        v.name?.toLowerCase().includes(lower) ||
        v.mobileNumber?.toLowerCase().includes(lower) ||
        v.address?.toLowerCase().includes(lower)
    );
  }, [vendors, vendorSearchTerm]);

  // Optional past purchase references for selected vendor
  const vendorPastPurchases = useMemo(() => {
    if (!vendorId) return [];
    const vId = Number(vendorId);
    return purchases
      .filter((p) => p.vendorId === vId)
      .slice(0, 10);
  }, [purchases, vendorId]);

  const totals = useMemo(() => {
    const sub = returnItems.reduce((acc, curr) => {
      const prod = products?.find((p) => p.id === Number(curr.productId));
      const price =
        curr.purchasePrice !== undefined
          ? Number(curr.purchasePrice)
          : prod
          ? prod.purchasePrice || 0
          : 0;
      const baseAmount = price * (Number(curr.quantity) || 0);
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
  }, [returnItems, billExtraCharges, billExtraGstRate, products]);

  const handleAddItem = () => {
    setReturnItems((prev) => [
      ...prev,
      { id: Date.now().toString(), productId: '', quantity: 1, purchasePrice: undefined, discountPercent: 0 },
    ]);
  };

  const handleRemoveItem = (id: string) => {
    if (returnItems.length <= 1) return;
    setReturnItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleItemChange = (id: string, field: keyof PurchaseReturnItemForm, value: any) => {
    setReturnItems((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          const updated = { ...item, [field]: value };
          if (field === 'productId') {
            const selectedProd = products?.find((p) => p.id === Number(value));
            if (selectedProd) {
              updated.purchasePrice = selectedProd.purchasePrice || 0;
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
    setError('');

    if (!vendorId) {
      setError('Please select a vendor supplier');
      return;
    }

    if (!creditNoteNumber.trim()) {
      setError('Please enter a Credit Note (CN) number');
      return;
    }

    const validItems = returnItems.filter((i) => i.productId && Number(i.quantity) > 0);
    if (validItems.length === 0) {
      setError('Please add at least one product with a return quantity > 0');
      return;
    }

    try {
      setIsSubmitting(true);
      await axios.post('/api/purchases/returns', {
        creditNoteNumber: creditNoteNumber.trim(),
        originalBillNumber: originalBillNumber.trim() || undefined,
        vendorId: Number(vendorId),
        department: 'GST',
        date: selectedDate,
        items: validItems.map((item) => {
          const prod = products?.find((p) => p.id === Number(item.productId));
          return {
            productId: Number(item.productId),
            quantity: Number(item.quantity),
            purchasePrice: item.purchasePrice !== undefined ? Number(item.purchasePrice) : prod?.purchasePrice || 0,
            discountPercent: Number(item.discountPercent) || 0,
            gstRate: prod?.gstRate || 18,
          };
        }),
        extraCharges: Number(billExtraCharges) || 0,
        extraGstRate: Number(billExtraGstRate) || 18,
        reason: reason.trim(),
      });

      onSuccess();
      onClose();
    } catch (err: any) {
      console.error('Record Purchase Return Error:', err);
      setError(err.response?.data?.error || err.message || 'Failed to record purchase return credit note');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-zinc-950/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-zinc-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200/80 flex items-center justify-between bg-zinc-50/60">
          <div className="flex items-center space-x-3">
            <div className="p-2 rounded-xl bg-amber-500/10 text-amber-600 border border-amber-500/20">
              <FiRotateCcw className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-zinc-900 flex items-center gap-2">
                <span>Record Purchase Return</span>
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200">
                  Credit Note (CN)
                </span>
              </h3>
              <p className="text-xs text-zinc-500 mt-0.5">
                Return defected goods to vendor. Decrements store stock & lowers vendor outstanding balance.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 p-2 rounded-xl transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Content Form */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          {error && (
            <div className="bg-rose-50 text-rose-800 p-3.5 rounded-xl text-xs font-semibold border border-rose-200/80 flex items-center justify-between">
              <span>{error}</span>
              <button type="button" onClick={() => setError('')} className="text-rose-500 hover:text-rose-700 ml-2">
                ✕
              </button>
            </div>
          )}

          {/* Return Date & Original Bill Reference */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Date */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                Return Date
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-400">
                  <FiCalendar className="h-3.5 w-3.5" />
                </span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-medium text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/10 focus:border-amber-500"
                  required
                />
              </div>
            </div>

            {/* Credit Note (CN) Number */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                Credit Note (CN) Bill # <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-400">
                  <FiFileText className="h-3.5 w-3.5" />
                </span>
                <input
                  type="text"
                  placeholder="e.g. CN-1002"
                  value={creditNoteNumber}
                  onChange={(e) => setCreditNoteNumber(e.target.value)}
                  className="w-full pl-9 pr-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-bold text-zinc-900 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/10 focus:border-amber-500"
                  required
                />
              </div>
            </div>
          </div>

          {/* Vendor Supplier & Original Reference */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Vendor Selector */}
            <div className="relative">
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                Vendor Supplier <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-400">
                  <FiSearch className="h-3.5 w-3.5" />
                </span>
                <input
                  type="text"
                  placeholder="Search vendor name or mobile..."
                  value={vendorSearchTerm}
                  onChange={(e) => {
                    setVendorSearchTerm(e.target.value);
                    setIsVendorDropdownOpen(true);
                  }}
                  onFocus={() => setIsVendorDropdownOpen(true)}
                  className="w-full pl-9 pr-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-medium text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/10 focus:border-amber-500"
                />
              </div>

              {isVendorDropdownOpen && (
                <>
                  <div className="fixed inset-0 z-20" onClick={() => setIsVendorDropdownOpen(false)} />
                  <div className="absolute left-0 right-0 mt-1 max-h-56 overflow-y-auto bg-white border border-zinc-200 rounded-xl shadow-xl z-30 divide-y divide-zinc-100">
                    {filteredVendors.length === 0 ? (
                      <div className="p-3 text-xs text-zinc-400 text-center">No vendors found</div>
                    ) : (
                      filteredVendors.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setVendorId(String(v.id));
                            setVendorSearchTerm(v.name);
                            setIsVendorDropdownOpen(false);
                          }}
                          className={`w-full text-left px-3.5 py-2 hover:bg-zinc-50 flex items-center justify-between text-xs transition-colors ${
                            vendorId === String(v.id) ? 'bg-amber-50 font-bold text-amber-900' : 'text-zinc-800'
                          }`}
                        >
                          <div>
                            <div className="font-semibold">{v.name}</div>
                            <div className="text-[10px] text-zinc-400 truncate max-w-xs">{v.address}</div>
                          </div>
                          <span className="text-[10px] font-mono text-zinc-500">{v.mobileNumber}</span>
                        </button>
                      ))
                    )}
                  </div>
                </>
              )}
            </div>

            {/* Original Purchase Bill / Reference (Optional) */}
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                Original Purchase Bill Ref <span className="text-zinc-400 font-normal">(Optional)</span>
              </label>
              <input
                type="text"
                placeholder="e.g. PO-8821 or Bill #45"
                value={originalBillNumber}
                onChange={(e) => setOriginalBillNumber(e.target.value)}
                className="w-full px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-medium text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/10 focus:border-amber-500"
              />
            </div>
          </div>

          {/* Reason for Return */}
          <div>
            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
              Defect Reason / Return Remarks <span className="text-zinc-400 font-normal">(Optional)</span>
            </label>
            <input
              type="text"
              placeholder="e.g. Damaged packing, fabric defects, wrong shade received..."
              value={reason}
              onChange={(e) => setReason(toTitleCase(e.target.value))}
              className="w-full px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-medium text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/10 focus:border-amber-500"
            />
          </div>

          {/* Returned Items Table */}
          <div className="border border-zinc-200 rounded-xl overflow-visible bg-white shadow-2xs">
            <div className="px-4 py-2.5 bg-zinc-50/80 border-b border-zinc-200/80 rounded-t-xl flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-zinc-700">
                Returned Products ({returnItems.length})
              </span>
              <button
                type="button"
                onClick={handleAddItem}
                className="inline-flex items-center text-xs font-bold text-amber-700 hover:text-amber-800 bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded-lg border border-amber-200/80 transition-colors cursor-pointer"
              >
                <FiPlus className="mr-1 h-3.5 w-3.5" /> Add Product
              </button>
            </div>

            <div className="divide-y divide-zinc-100">
              {returnItems.map((item, idx) => {
                const selectedProd = products?.find((p) => p.id === Number(item.productId));
                const itemRate =
                  item.purchasePrice !== undefined
                    ? Number(item.purchasePrice)
                    : selectedProd
                    ? selectedProd.purchasePrice || 0
                    : 0;
                const base = itemRate * (Number(item.quantity) || 0);
                const gstRate = selectedProd ? selectedProd.gstRate || 18 : 18;
                const raw = base + base * (gstRate / 100);
                const discAmt = raw * ((Number(item.discountPercent) || 0) / 100);
                const itemTotal = Math.max(0, raw - discAmt);

                return (
                  <div key={item.id} className="p-3 sm:p-4 bg-white hover:bg-zinc-50/40 transition-colors space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-zinc-800 flex items-center gap-1.5">
                        <span className="w-5 h-5 rounded-full bg-[#0B2747] text-white flex items-center justify-center text-[10px]">
                          {idx + 1}
                        </span>
                        <span>Item #{idx + 1}</span>
                        {selectedProd && (
                          <span className="text-[10px] font-mono text-zinc-500 bg-zinc-100 px-1.5 py-0.5 rounded">
                            #{selectedProd.hsnCode} | Stock: {selectedProd.inventory || 0} {selectedProd.unit}
                          </span>
                        )}
                      </span>
                      {returnItems.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="text-rose-500 hover:text-rose-700 p-1 rounded-md hover:bg-rose-50 transition-colors cursor-pointer"
                          title="Remove item"
                        >
                          <FiTrash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                      {/* Product Selector */}
                      <div className="sm:col-span-5 relative">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                          Product
                        </label>
                        <div className="relative">
                          <input
                            type="text"
                            placeholder="Select product..."
                            value={
                              productSearchTerms[item.id] !== undefined
                                ? productSearchTerms[item.id]
                                : selectedProd
                                ? `${selectedProd.name} (#${selectedProd.hsnCode})`
                                : ''
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              setProductSearchTerms((prev) => ({ ...prev, [item.id]: val }));
                              setActiveProductDropdownRowId(item.id);
                              setDropdownPos(calculateDropdownPos(e.currentTarget));
                            }}
                            onFocus={(e) => {
                              setActiveProductDropdownRowId(item.id);
                              setDropdownPos(calculateDropdownPos(e.currentTarget));
                            }}
                            className="w-full px-2.5 py-1.5 border border-zinc-200 rounded-lg text-xs font-semibold text-zinc-900 bg-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                          />
                        </div>

                        {activeProductDropdownRowId === item.id && (
                          <>
                            <div
                              className="fixed inset-0 z-40"
                              onClick={() => {
                                setActiveProductDropdownRowId(null);
                                setDropdownPos(null);
                              }}
                            />
                            <div
                              style={
                                dropdownPos
                                  ? {
                                      position: 'fixed',
                                      left: dropdownPos.left,
                                      width: dropdownPos.width,
                                      maxHeight: dropdownPos.maxHeight || 220,
                                      ...(dropdownPos.openUp
                                        ? { bottom: window.innerHeight - (dropdownPos.rectTop ?? dropdownPos.top) + 4 }
                                        : { top: dropdownPos.top }),
                                    }
                                  : undefined
                              }
                              className={`${
                                dropdownPos ? '' : 'absolute left-0 right-0 mt-1 max-h-52'
                              } overflow-y-auto bg-white border border-zinc-200 rounded-xl shadow-2xl z-50 divide-y divide-zinc-100`}
                            >
                              {(() => {
                                const search = (productSearchTerms[item.id] || '').toLowerCase();
                                const matchingProducts = filteredProducts.filter((p) => {
                                  if (!search) return true;
                                  return (
                                    p.name.toLowerCase().includes(search) ||
                                    p.hsnCode.toLowerCase().includes(search)
                                  );
                                });
                                if (matchingProducts.length === 0) {
                                  return (
                                    <div className="px-3 py-3 text-xs text-zinc-400 text-center">
                                      No matching products found
                                    </div>
                                  );
                                }
                                return matchingProducts.map((p) => (
                                  <button
                                    key={p.id}
                                    type="button"
                                    onClick={() => {
                                      handleItemChange(item.id, 'productId', String(p.id));
                                      setProductSearchTerms((prev) => ({
                                        ...prev,
                                        [item.id]: `${p.name} (#${p.hsnCode})`,
                                      }));
                                      setActiveProductDropdownRowId(null);
                                      setDropdownPos(null);
                                    }}
                                    className={`w-full text-left px-3 py-2 hover:bg-zinc-50 flex items-center justify-between text-xs transition-colors cursor-pointer ${
                                      item.productId === String(p.id) ? 'bg-amber-50 font-bold text-amber-900' : 'text-zinc-800'
                                    }`}
                                  >
                                    <div>
                                      <div className="font-semibold">{p.name}</div>
                                      <div className="text-[10px] text-zinc-400 font-mono">
                                        #{p.hsnCode} • In Stock: {p.inventory || 0} {p.unit}
                                      </div>
                                    </div>
                                    <div className="text-right">
                                      <span className="text-[11px] font-bold text-zinc-700">₹{p.purchasePrice}</span>
                                    </div>
                                  </button>
                                ));
                              })()}
                            </div>
                          </>
                        )}
                      </div>

                      {/* Quantity */}
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                          Return Qty {selectedProd ? `(${selectedProd.unit})` : ''}
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={item.quantity}
                          onChange={(e) => handleItemChange(item.id, 'quantity', parseFloat(e.target.value) || 0)}
                          className="w-full px-2.5 py-1.5 border border-zinc-200 rounded-lg text-xs font-semibold text-zinc-900 bg-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                          required
                        />
                      </div>

                      {/* Purchase Rate */}
                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                          Rate (₹)
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={itemRate}
                          onChange={(e) =>
                            handleItemChange(item.id, 'purchasePrice', parseFloat(e.target.value) || 0)
                          }
                          className="w-full px-2.5 py-1.5 border border-zinc-200 rounded-lg text-xs font-semibold text-zinc-900 bg-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                        />
                      </div>

                      {/* Discount % */}
                      <div className="sm:col-span-1">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                          Disc %
                        </label>
                        <input
                          type="number"
                          step="0.1"
                          min="0"
                          max="100"
                          value={item.discountPercent || 0}
                          onChange={(e) =>
                            handleItemChange(item.id, 'discountPercent', parseFloat(e.target.value) || 0)
                          }
                          className="w-full px-2 py-1.5 border border-zinc-200 rounded-lg text-xs font-semibold text-zinc-900 bg-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                        />
                      </div>

                      {/* Row Total */}
                      <div className="sm:col-span-2 text-right">
                        <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
                          Item Total
                        </label>
                        <div className="px-2 py-1.5 bg-zinc-50 border border-zinc-200 rounded-lg font-mono font-bold text-xs text-zinc-900">
                          ₹{itemTotal.toFixed(2)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Extra Charges & Extra GST */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                Shipping Charges / Deductions (₹)
              </label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={billExtraCharges}
                onChange={(e) => setBillExtraCharges(parseFloat(e.target.value) || 0)}
                className="w-full px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-medium text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/10 focus:border-amber-500"
                placeholder="0.00"
              />
            </div>
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1">
                Shipping Charges GST Rate (%)
              </label>
              <select
                value={billExtraGstRate}
                onChange={(e) => setBillExtraGstRate(parseFloat(e.target.value) || 0)}
                className="w-full px-3 py-1.5 border border-zinc-200 rounded-xl text-xs font-medium text-zinc-800 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500/10 focus:border-amber-500"
              >
                <option value={0}>0% (No GST)</option>
                <option value={5}>5%</option>
                <option value={12}>12%</option>
                <option value={18}>18%</option>
                <option value={28}>28%</option>
              </select>
            </div>
          </div>

          {/* Totals Summary Box */}
          <div className="bg-amber-950/90 text-white rounded-xl p-4 space-y-2">
            <div className="flex justify-between items-center text-xs text-amber-200/80">
              <span>Products Subtotal (inc. GST & Disc):</span>
              <span className="font-mono font-semibold">₹{totals.sub.toFixed(2)}</span>
            </div>
            {totals.extra > 0 && (
              <div className="flex justify-between items-center text-xs text-amber-200/80">
                <span>Shipping Charges (+ {totals.extraGstRate}% GST):</span>
                <span className="font-mono font-semibold">+ ₹{totals.extra.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between items-center pt-2 border-t border-amber-800/80 text-sm font-bold">
              <span className="uppercase tracking-wider text-xs text-amber-300">
                Total Credit Note (CN) Amount:
              </span>
              <span className="font-mono text-lg text-amber-300">₹{totals.grand.toFixed(2)}</span>
            </div>
            <p className="text-[11px] text-amber-200/60 pt-1">
              * This amount will be subtracted from the vendor's outstanding due balance and reduce inventory count.
            </p>
          </div>

          {/* Form Actions */}
          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-zinc-100">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-zinc-600 hover:text-zinc-900 border border-zinc-200 hover:bg-zinc-50 rounded-xl transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="flex items-center px-5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:bg-zinc-300 rounded-xl shadow-sm transition-all cursor-pointer"
            >
              {isSubmitting ? (
                <>
                  <FiLoader className="mr-2 h-4 w-4 animate-spin" /> Recording Credit Note...
                </>
              ) : (
                <>
                  <FiRotateCcw className="mr-1.5 h-4 w-4" /> Record Credit Note ({totals.grand > 0 ? `₹${totals.grand}` : ''})
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

