'use client';

import React, { useState, useMemo, useEffect } from 'react';
import { 
  FiPlus, 
  FiTrash2, 
  FiPrinter, 
  FiRefreshCw, 
  FiCalendar, 
  FiSearch,
  FiUser,
  FiPhone,
  FiMapPin,
  FiX,
  FiSave,
  FiCopy,
  FiEdit2,
  FiFileText,
  FiCheck,
  FiClock
} from 'react-icons/fi';
import { useBankDetails } from '@/hooks/useBankDetails';
import { toTitleCase } from '@/lib/formatters';
import { useAppDialog } from '@/components/AppDialogProvider';

interface Product {
  id: number;
  hsnCode: string;
  name: string;
  purchasePrice: number;
  sellingPrice: number;
  gstRate: number;
  unit: string;
  productFrom: 'GST' | 'Expense';
  inventory: number;
}

interface QuotationItem {
  id: string;
  productName: string;
  size: string;
  quantity: number;
  unit: string;
  mrp: number; // Rate per unit
  discount: number; // Flat discount
  imageUrl: string; // Client-side Base64 image data
}

interface SavedQuotation {
  id: number;
  quoteNumber: string;
  date: string;
  customerName: string;
  mobileNumber: string;
  address: string;
  department: 'GST' | 'Expense';
  subtotal: number;
  totalDiscount: number;
  extraCharges?: number;
  grandTotal: number;
  items: QuotationItem[];
  createdAt: string;
}

interface QuotationTabProps {
  products: Product[];
}

export default function QuotationTab({ products = [] }: QuotationTabProps) {
  const { bankDetails } = useBankDetails();
  const { showConfirm, showAlert } = useAppDialog();
  // Customer details state
  const [customer, setCustomer] = useState({
    name: '',
    mobileNumber: '',
    address: '',
    date: new Date().toISOString().split('T')[0],
  });

  // Company Selection (Branding & Logo header)
  const [companyDept, setCompanyDept] = useState<'GST' | 'Expense'>('GST');

  // Quotation items state
  const [items, setItems] = useState<QuotationItem[]>([
    { id: '1', productName: '', size: '', quantity: 1, unit: 'mtr', mrp: 0, discount: 0, imageUrl: '' }
  ]);

  // Autocomplete and search state
  const [activeDropdownRowId, setActiveDropdownRowId] = useState<string | null>(null);
  const [rowSearchText, setRowSearchText] = useState('');

  // Persistent Quotations History state
  const [savedQuotations, setSavedQuotations] = useState<SavedQuotation[]>([]);
  const [isLoadingQuotations, setIsLoadingQuotations] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [editingQuoteId, setEditingQuoteId] = useState<number | null>(null);
  const [extraCharges, setExtraCharges] = useState<number>(0);
  const [activeQuoteNo, setActiveQuoteNo] = useState<string | null>(null);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Fetch saved quotations history
  const fetchQuotations = async () => {
    try {
      setIsLoadingQuotations(true);
      const res = await fetch('/api/quotations');
      if (res.ok) {
        const data = await res.json();
        setSavedQuotations(data);
      }
    } catch (err) {
      console.error('Failed to fetch quotations history:', err);
    } finally {
      setIsLoadingQuotations(false);
    }
  };

  useEffect(() => {
    fetchQuotations();
  }, []);

  // Filter products by active company department for autocomplete suggestions
  const deptProducts = useMemo(() => {
    return products.filter((p) => p.productFrom === companyDept).sort((a, b) => {
      const nameComp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
      if (nameComp !== 0) return nameComp;
      return a.hsnCode.localeCompare(b.hsnCode, undefined, { numeric: true, sensitivity: 'base' });
    });
  }, [products, companyDept]);

  // Filter products by row search text
  const filteredSuggestions = useMemo(() => {
    if (!rowSearchText) return deptProducts.slice(0, 10);
    return deptProducts.filter((p) =>
      p.name.toLowerCase().includes(rowSearchText.toLowerCase()) ||
      p.hsnCode.toLowerCase().includes(rowSearchText.toLowerCase())
    ).slice(0, 10);
  }, [deptProducts, rowSearchText]);

  // Add a new empty row
  const addRow = () => {
    const nextId = (Math.max(0, ...items.map((i) => parseInt(i.id) || 0)) + 1).toString();
    setItems([
      ...items,
      { id: nextId, productName: '', size: '', quantity: 1, unit: 'mtr', mrp: 0, discount: 0, imageUrl: '' }
    ]);
  };

  // Remove a row
  const removeRow = (id: string) => {
    if (items.length === 1) {
      setItems([{ id: '1', productName: '', size: '', quantity: 1, unit: 'mtr', mrp: 0, discount: 0, imageUrl: '' }]);
      return;
    }
    setItems(items.filter((item) => item.id !== id));
  };

  // Update a field in a specific row
  const updateRow = (id: string, field: keyof QuotationItem, value: any) => {
    setItems((prevItems) =>
      prevItems.map((item) => {
        if (item.id === id) {
          return { ...item, [field]: value };
        }
        return item;
      })
    );
  };

  // Reset the entire form
  const clearForm = () => {
    setCustomer({
      name: '',
      mobileNumber: '',
      address: '',
      date: new Date().toISOString().split('T')[0],
    });
    setItems([{ id: '1', productName: '', size: '', quantity: 1, unit: 'mtr', mrp: 0, discount: 0, imageUrl: '' }]);
    setRowSearchText('');
    setActiveDropdownRowId(null);
    setEditingQuoteId(null);
    setActiveQuoteNo(null);
    setExtraCharges(0);
  };

  // Calculate totals
  const subtotal = useMemo(() => {
    return items.reduce((sum, item) => sum + (item.quantity * item.mrp), 0);
  }, [items]);

  const totalDiscount = useMemo(() => {
    return items.reduce((sum, item) => {
      const raw = item.quantity * item.mrp;
      const discPercent = Number(item.discount) || 0;
      return sum + (raw * (discPercent / 100));
    }, 0);
  }, [items]);

  const grandTotal = useMemo(() => {
    return Math.max(0, subtotal - totalDiscount + (extraCharges || 0));
  }, [subtotal, totalDiscount, extraCharges]);

  // Save quotation to backend database
  const handleSaveQuotation = async (isNewCopy: boolean = false) => {
    if (!customer.name.trim()) {
      await showAlert({ title: 'Missing Customer Name', message: 'Please enter a Customer Name before saving.', variant: 'warning' });
      return null;
    }

    try {
      setIsSaving(true);
      const payload = {
        id: isNewCopy ? undefined : editingQuoteId || undefined,
        quoteNumber: isNewCopy || !activeQuoteNo ? `QT-${customer.date.replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}` : activeQuoteNo,
        date: customer.date,
        customerName: customer.name,
        mobileNumber: customer.mobileNumber,
        address: customer.address,
        department: companyDept,
        extraCharges: extraCharges || 0,
        items: items.map((item) => ({
          productName: item.productName || 'Custom Product',
          size: item.size,
          quantity: item.quantity,
          unit: item.unit,
          mrp: item.mrp,
          discount: item.discount,
          imageUrl: item.imageUrl,
        })),
      };

      const res = await fetch('/api/quotations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = await res.json();
        await showAlert({ title: 'Save Failed', message: err.error || 'Failed to save quotation', variant: 'error' });
        return null;
      }

      const saved = await res.json();
      setEditingQuoteId(saved.id);
      setActiveQuoteNo(saved.quoteNumber);
      
      const msg = isNewCopy 
        ? `Quotation duplicated & saved as #${saved.quoteNumber}!` 
        : (editingQuoteId ? `Quotation #${saved.quoteNumber} updated!` : `Quotation #${saved.quoteNumber} created and saved!`);
      setSaveSuccessMsg(msg);
      setTimeout(() => setSaveSuccessMsg(''), 4500);

      fetchQuotations();
      return saved;
    } catch (err) {
      console.error('Error saving quotation:', err);
      await showAlert({ title: 'Save Failed', message: 'Failed to save quotation.', variant: 'error' });
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  // Load quotation from history for editing or copying
  const loadQuotation = (quote: SavedQuotation, copyAsNew: boolean = false) => {
    setCompanyDept(quote.department || 'GST');
    setExtraCharges(Number(quote.extraCharges) || 0);
    setCustomer({
      name: quote.customerName || '',
      mobileNumber: quote.mobileNumber || '',
      address: quote.address || '',
      date: quote.date ? new Date(quote.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
    });

    if (quote.items && quote.items.length > 0) {
      setItems(
        quote.items.map((it, idx) => ({
          id: (idx + 1).toString(),
          productName: it.productName || '',
          size: it.size || '',
          quantity: Number(it.quantity) || 1,
          unit: it.unit || 'mtr',
          mrp: Number(it.mrp) || 0,
          discount: Number(it.discount) || 0,
          imageUrl: it.imageUrl || '',
        }))
      );
    }

    if (copyAsNew) {
      setEditingQuoteId(null);
      setActiveQuoteNo(null);
      setSaveSuccessMsg(`Quotation #${quote.quoteNumber} items copied into form! Modify as needed and click Save.`);
      setTimeout(() => setSaveSuccessMsg(''), 5000);
    } else {
      setEditingQuoteId(quote.id);
      setActiveQuoteNo(quote.quoteNumber);
      setSaveSuccessMsg(`Loaded Quotation #${quote.quoteNumber} for editing.`);
      setTimeout(() => setSaveSuccessMsg(''), 4000);
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Delete quotation from history
  const deleteQuotation = async (id: number, quoteNumber: string) => {
    const confirmed = await showConfirm({
      title: 'Delete Quotation',
      message: `Are you sure you want to delete quotation #${quoteNumber}?`,
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (!confirmed) return;
    try {
      const res = await fetch(`/api/quotations?id=${id}`, { method: 'DELETE' });
      if (res.ok) {
        if (editingQuoteId === id) {
          clearForm();
        }
        fetchQuotations();
      }
    } catch (err) {
      console.error('Failed to delete quotation:', err);
    }
  };

  // Helper to export PDF window
  const exportPDFHelper = (custData: any, dept: 'GST' | 'Expense', itemsList: QuotationItem[], extraChargesVal: number = 0, quoteNum?: string) => {
    const printWindow = window.open('', '_blank');
    if (!printWindow) {
      void showAlert({
        title: 'Pop-up Blocked',
        message: 'Pop-up blocker is preventing PDF export. Please allow popups for this site.',
        variant: 'warning',
      });
      return;
    }

    const deptName = dept === 'GST' ? 'Hetal Trading Co. (GST)' : 'Hetal Trading Co. (Expense)';
    const quoteNo = quoteNum || `Q-${custData.date.replace(/-/g, '')}-${new Date().toLocaleTimeString('en-US', { hour12: false }).replace(/:/g, '').substring(0, 4)}`;

    // Build row elements
    let itemRows = '';
    itemsList.forEach((item, idx) => {
      const rawTotal = item.quantity * item.mrp;
      const discPercent = Number(item.discount) || 0;
      const discountVal = rawTotal * (discPercent / 100);
      const rowNet = Math.max(0, rawTotal - discountVal);

      itemRows += `
        <tr>
          <td style="text-align: center; font-size: 12px; color: #555; vertical-align: middle;">${idx + 1}</td>
          <td style="text-align: center; vertical-align: middle; padding: 6px;">
            ${item.imageUrl ? `<img src="${item.imageUrl}" style="width: 230px; height: 130px; object-fit: cover; border-radius: 4px; border: 1px solid #e5e7eb; display: block; margin: 0 auto;" />` : `<div style="font-size: 10px; color: #9ca3af;">No Image</div>`}
          </td>
          <td style="font-weight: 700; font-size: 13px; color: #111; vertical-align: middle;">${item.productName}</td>
          <td style="text-align: center; font-size: 12px; color: #555; vertical-align: middle;">${item.size || '-'}</td>
          <td style="text-align: right; font-weight: 700; font-size: 12px; vertical-align: middle;">${item.quantity} ${item.unit}</td>
          <td style="text-align: right; font-mono; font-size: 12px; vertical-align: middle;">₹${Math.round(item.mrp)}</td>
          <td style="text-align: right; font-mono; font-size: 12px; vertical-align: middle;">₹${Math.round(rawTotal)}</td>
          <td style="text-align: right; font-mono; font-size: 12px; color: #dc2626; font-weight: 600; vertical-align: middle;">${discPercent > 0 ? `${discPercent}% (₹${Math.round(discountVal)})` : '0%'}</td>
          <td style="text-align: right; font-mono; font-weight: 700; font-size: 12px; color: #111; vertical-align: middle;">₹${Math.round(rowNet)}</td>
        </tr>
      `;
    });

    const sub = Math.round(itemsList.reduce((sum, item) => sum + (item.quantity * item.mrp), 0));
    const disc = Math.round(itemsList.reduce((sum, item) => {
      const raw = item.quantity * item.mrp;
      const discPercent = Number(item.discount) || 0;
      return sum + (raw * (discPercent / 100));
    }, 0));
    const net = Math.max(0, Math.round(sub - disc + (extraChargesVal || 0)));

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Quotation - ${custData.name}</title>
        <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Outfit:wght@500;700;850;900&display=swap" rel="stylesheet">
        <style>
          body {
            font-family: 'Inter', sans-serif;
            color: #1f2937;
            margin: 0;
            padding: 30px;
            background: #ffffff;
            -webkit-print-color-adjust: exact;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 2px solid #e5e7eb;
            padding-bottom: 20px;
            margin-bottom: 25px;
          }
          .brand-wrapper {
            display: flex;
            align-items: center;
            gap: 12px;
          }
          .brand-logo {
            height: 48px;
            width: 48px;
            object-fit: contain;
            border-radius: 8px;
            background: #ffffff;
            border: 1px solid #e5e7eb;
            padding: 2px;
          }
          .brand-name {
            font-family: 'Outfit', sans-serif;
            font-size: 22px;
            font-weight: 900;
            color: #111827;
            text-transform: uppercase;
            letter-spacing: 0.5px;
          }
          .brand-sub {
            font-size: 11px;
            color: #6b7280;
            font-weight: 600;
            margin-top: 2px;
          }
          .meta-right {
            text-align: right;
          }
          .doc-title {
            font-family: 'Outfit', sans-serif;
            font-size: 24px;
            font-weight: 900;
            color: #0B2747;
            text-transform: uppercase;
            letter-spacing: 1px;
          }
          .meta-row {
            font-size: 11px;
            color: #6b7280;
            margin-top: 3px;
          }
          .client-section {
            display: flex;
            justify-content: space-between;
            background: #f9fafb;
            border: 1px solid #e5e7eb;
            border-radius: 12px;
            padding: 16px 20px;
            margin-bottom: 25px;
          }
          .client-title {
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            color: #9ca3af;
            letter-spacing: 0.5px;
            margin-bottom: 4px;
          }
          .client-name {
            font-size: 15px;
            font-weight: 800;
            color: #111827;
          }
          .client-detail {
            font-size: 12px;
            color: #4b5563;
            margin-top: 4px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 30px;
          }
          th {
            background: #f3f4f6;
            color: #4b5563;
            font-size: 10px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            padding: 10px 12px;
            border-bottom: 1px solid #e5e7eb;
          }
          td {
            padding: 12px;
            border-bottom: 1px solid #f3f4f6;
          }
          .totals-wrapper {
            display: flex;
            justify-content: flex-end;
          }
          .totals-card {
            width: 320px;
            background: #f9fafb;
            border: 1px solid #e5e7eb;
            border-radius: 12px;
            padding: 16px;
          }
          .total-line {
            display: flex;
            justify-content: space-between;
            font-size: 12px;
            color: #4b5563;
            margin-bottom: 8px;
            font-weight: 500;
          }
          .grand-net-line {
            display: flex;
            justify-content: space-between;
            font-size: 16px;
            font-weight: 900;
            color: #0B2747;
            border-top: 2px solid #e5e7eb;
            padding-top: 10px;
            margin-top: 8px;
          }
          .footer-note {
            margin-top: 40px;
            text-align: center;
            font-size: 11px;
            color: #9ca3af;
            border-top: 1px solid #f3f4f6;
            padding-top: 15px;
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div class="brand-wrapper">
            ${dept === 'Expense'
              ? `<div><div class="brand-name">Expense</div></div>`
              : `<img src="${window.location.origin}/logo-icon.png" class="brand-logo" alt="Hetal Trading Co. Logo" />
                 <div>
                   <div class="brand-name">Hetal Trading Co.</div>
                   <div class="brand-sub">Paints &bull; Water Tanks &bull; Hardware &middot; ${deptName}</div>
                 </div>`
            }
          </div>
          <div class="meta-right">
            <h1 class="doc-title">Quotation</h1>
            <div class="meta-row">Quote No: <strong>#${quoteNo}</strong></div>
            <div class="meta-row">Date: <strong>${custData.date}</strong></div>
          </div>
        </div>

        <div class="client-section">
          <div>
            <div class="client-title">Quotation Prepared For</div>
            <div class="client-name">${custData.name}</div>
            ${custData.address ? `<div class="client-detail">${custData.address}</div>` : ''}
          </div>
          <div style="text-align: right;">
            <div class="client-title">Contact Info</div>
            <div class="client-detail">Mobile: <strong>${custData.mobileNumber || 'N/A'}</strong></div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th style="width: 35px; text-align: center;">#</th>
              <th style="width: 250px; text-align: center;">Sample Image</th>
              <th>Product Specifications</th>
              <th style="width: 80px; text-align: center;">Size</th>
              <th style="width: 70px; text-align: right;">Qty</th>
              <th style="width: 90px; text-align: right;">MRP Rate</th>
              <th style="width: 90px; text-align: right;">Raw Total</th>
              <th style="width: 90px; text-align: right;">Discount (%)</th>
              <th style="width: 100px; text-align: right;">Row Net</th>
            </tr>
          </thead>
          <tbody>
            ${itemRows}
          </tbody>
        </table>

        <div class="totals-wrapper">
          <div class="totals-card">
            <div class="total-line">
              <span>Subtotal:</span>
              <span>₹${Math.round(sub)}</span>
            </div>
            <div class="total-line" style="color: #dc2626;">
              <span>Total Discount:</span>
              <span>- ₹${Math.round(disc)}</span>
            </div>
            ${extraChargesVal > 0 ? `
            <div class="total-line" style="color: #d97706;">
              <span>Extra Charges:</span>
              <span>+ ₹${Math.round(extraChargesVal)}</span>
            </div>
            ` : ''}
            <div class="grand-net-line">
              <span>Grand Net Total:</span>
              <span>₹${Math.round(net)}</span>
            </div>
          </div>
        ${(() => {
          const deptBank = bankDetails.gst;
          return `
          <div style="margin-top: 30px; border-top: 2px dashed #cbd5e1; padding-top: 16px; page-break-inside: avoid;">
            <div style="font-weight: 800; font-size: 11px; text-transform: uppercase; letter-spacing: 0.5px; color: #1e293b; margin-bottom: 8px;">
              Payment / Bank Transfer Details
            </div>
            <div style="border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px; background: #f8fafc; display: flex; gap: 14px; align-items: center;">
              <div style="width: 110px; height: 110px; flex-shrink: 0; border: 1px solid #e2e8f0; border-radius: 8px; background: #fff; display: flex; align-items: center; justify-content: center; overflow: hidden; padding: 4px;">
                <img src="${window.location.origin}${deptBank.qrPath}" style="width: 100%; height: 100%; object-fit: contain;" alt="QR Code" onerror="this.onerror=null;this.src='${window.location.origin}/HT-QR.png';" />
              </div>
              <div style="flex: 1; font-size: 11px; line-height: 1.5; color: #1e293b;">
                <div><strong>Bank Name:</strong> ${deptBank.bankName}</div>
                <div><strong>A/C Number:</strong> <span style="font-family: monospace; font-weight: 800; font-size: 12px; color: #0f172a;">${deptBank.accountNumber}</span></div>
                <div><strong>IFSC Code:</strong> <span style="font-family: monospace; font-weight: 700;">${deptBank.ifscCode}</span></div>
                <div><strong>A/C Name:</strong> ${deptBank.accountName}</div>
                <div><strong>UPI ID:</strong> <span style="font-family: monospace; font-weight: 700; color: #2563eb;">${deptBank.upiId}</span></div>
              </div>
            </div>
          </div>`;
        })()}

        <div class="footer-note">
          ${dept === 'Expense' ? '' : 'Hetal Trading Co. &bull; Paints &bull; Water Tanks &bull; Hardware &mdash; '}Thank you for considering our quote. This quotation is subject to terms and availability.
        </div>

        <script>
          window.onload = function() {
            window.print();
          };
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  // Print saved quotation directly from history
  const printSavedQuotation = (quote: SavedQuotation) => {
    const tempCustomer = {
      name: quote.customerName,
      mobileNumber: quote.mobileNumber,
      address: quote.address,
      date: quote.date ? new Date(quote.date).toISOString().split('T')[0] : new Date().toISOString().split('T')[0],
    };
    const tempDept = quote.department || 'GST';
    const tempItems = (quote.items || []).map((it, idx) => ({
      id: (idx + 1).toString(),
      productName: it.productName,
      size: it.size,
      quantity: it.quantity,
      unit: it.unit,
      mrp: it.mrp,
      discount: it.discount,
      imageUrl: it.imageUrl,
    }));
    exportPDFHelper(tempCustomer, tempDept, tempItems, Number(quote.extraCharges) || 0, quote.quoteNumber);
  };

  // Export PDF template & auto save
  const handleExportPDF = async () => {
    if (!customer.name.trim()) {
      await showAlert({ title: 'Missing Customer Name', message: 'Please enter a Customer Name before exporting.', variant: 'warning' });
      return;
    }

    // Auto save to database
    const saved = await handleSaveQuotation(false);
    exportPDFHelper(customer, companyDept, items, extraCharges || 0, saved?.quoteNumber || activeQuoteNo || undefined);
  };

  // Filter saved quotations by history search
  const filteredQuotations = useMemo(() => {
    if (!historySearch.trim()) return savedQuotations;
    const query = historySearch.toLowerCase();
    return savedQuotations.filter((q) =>
      q.customerName.toLowerCase().includes(query) ||
      q.quoteNumber.toLowerCase().includes(query) ||
      (q.mobileNumber && q.mobileNumber.includes(query))
    );
  }, [savedQuotations, historySearch]);

  return (
    <div className="space-y-8">
      {/* Top Notification Banner */}
      {saveSuccessMsg && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl flex justify-between items-center animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center space-x-2 text-emerald-800 text-sm font-bold">
            <FiCheck className="h-5 w-5 text-emerald-600 shrink-0" />
            <span>{saveSuccessMsg}</span>
          </div>
          <button onClick={() => setSaveSuccessMsg('')} className="text-emerald-500 hover:text-emerald-800">
            <FiX className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Editing Mode Banner */}
      {editingQuoteId && (
        <div className="p-3.5 bg-indigo-50 border border-indigo-200 rounded-2xl flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center space-x-2 text-indigo-900 text-xs font-bold">
            <FiEdit2 className="h-4 w-4 text-[#1BA8E6] shrink-0" />
            <span>Editing Saved Quotation <strong className="font-mono text-indigo-700">#{activeQuoteNo}</strong></span>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => handleSaveQuotation(true)}
              className="px-3 py-1.5 bg-white border border-indigo-200 hover:bg-indigo-100 text-indigo-700 text-xs font-bold rounded-xl transition-all cursor-pointer shadow-2xs flex items-center"
            >
              <FiCopy className="mr-1 h-3.5 w-3.5" /> Save as New Copy
            </button>
            <button
              type="button"
              onClick={clearForm}
              className="px-3 py-1.5 border border-zinc-200 hover:bg-zinc-100 text-zinc-600 text-xs font-bold rounded-xl transition-all cursor-pointer bg-white"
            >
              Cancel Edit
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* Quotation Customer Form (Left Column) */}
        <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm p-6 space-y-6">
          <div>
            <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Quotation Form</h3>
            <p className="text-xs text-zinc-400 mt-1">Collect customer information and pick a department.</p>
          </div>

          {/* Letterhead Company Selector */}
          <div className="space-y-2">
            <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500">
              Select Company Letterhead
            </label>
            <div className="flex p-1 bg-zinc-100/70 rounded-xl border border-zinc-200/60">
              <button
                type="button"
                onClick={() => {
                  setCompanyDept('GST');
                  setItems(items.map(item => ({ ...item, productName: '', mrp: 0 })));
                }}
                className={`flex-1 text-center py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  companyDept === 'GST'
                    ? 'bg-white text-zinc-900 shadow-sm border-b border-zinc-200'
                    : 'text-zinc-500 hover:text-zinc-700 hover:bg-zinc-200/50'
                }`}
              >
                Hetal Trading Co. (GST)
              </button>
              <button
                type="button"
                onClick={() => {
                  setCompanyDept('Expense');
                  setItems(items.map(item => ({ ...item, productName: '', mrp: 0 })));
                }}
                className={`flex-1 text-center py-1.5 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                  companyDept === 'Expense'
                    ? 'bg-white text-zinc-900 shadow-sm border-b border-zinc-200'
                    : 'text-zinc-500 hover:text-zinc-700 hover:bg-zinc-200/50'
                }`}
              >
                Hetal Trading Co. (Expense)
              </button>
            </div>
          </div>

          {/* Customer Details Form */}
          <div className="space-y-4 pt-2 border-t border-zinc-100">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                Quote Date
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-400">
                  <FiCalendar className="h-4 w-4" />
                </span>
                <input
                  type="date"
                  value={customer.date}
                  onChange={(e) => setCustomer({ ...customer, date: e.target.value })}
                  className="w-full pl-10 pr-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                Customer Name <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-400">
                  <FiUser className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  value={customer.name}
                  onChange={(e) => setCustomer({ ...customer, name: toTitleCase(e.target.value) })}
                  placeholder="Enter customer name..."
                  className="w-full pl-10 pr-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white"
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                Mobile Number
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-zinc-400">
                  <FiPhone className="h-4 w-4" />
                </span>
                <input
                  type="text"
                  value={customer.mobileNumber}
                  onChange={(e) => setCustomer({ ...customer, mobileNumber: e.target.value })}
                  placeholder="e.g. 9876543210"
                  className="w-full pl-10 pr-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 font-mono bg-white"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500 mb-1.5">
                Billing Address
              </label>
              <div className="relative">
                <span className="absolute inset-y-0 left-0 pl-3.5 pt-2.5 flex items-start pointer-events-none text-zinc-400">
                  <FiMapPin className="h-4 w-4" />
                </span>
                <textarea
                  value={customer.address}
                  onChange={(e) => setCustomer({ ...customer, address: toTitleCase(e.target.value) })}
                  placeholder="Enter client address (optional)..."
                  rows={2}
                  className="w-full pl-10 pr-3.5 py-2 border border-zinc-200 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-[#1BA8E6]/10 focus:border-[#1BA8E6] transition-colors font-medium text-zinc-800 bg-white resize-none"
                />
              </div>
            </div>
          </div>

          {/* Clear and Reset Actions */}
          <div className="flex pt-4 border-t border-zinc-100">
            <button
              type="button"
              onClick={clearForm}
              className="w-full flex items-center justify-center py-2 border border-zinc-200 hover:bg-zinc-50 text-zinc-500 text-xs font-bold rounded-xl transition-colors cursor-pointer text-center bg-white"
            >
              <FiRefreshCw className="mr-1.5 h-3.5 w-3.5" /> Clear / Reset Form
            </button>
          </div>
        </div>

        {/* Quotation Calculator Table (Right Column) */}
        <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden lg:col-span-2 flex flex-col">
          <div className="p-6 border-b border-zinc-100 bg-zinc-50/20 flex justify-between items-center">
            <div>
              <h3 className="text-sm font-bold text-zinc-900 uppercase tracking-wider">Quote Products list</h3>
              <p className="text-xs text-zinc-400 mt-1">Add items to quotation, manage rates, and set discounts.</p>
            </div>
            <button
              type="button"
              onClick={addRow}
              className="flex items-center px-3.5 py-1.5 text-xs font-bold text-[#1BA8E6] bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-all cursor-pointer"
            >
              <FiPlus className="mr-1 h-3.5 w-3.5" /> Add Row
            </button>
          </div>

          {/* Quotation Grid Table */}
          <div className="overflow-x-auto flex-1 max-h-[480px]">
            <table className="min-w-[1200px] w-full divide-y divide-zinc-100 text-left text-sm">
              <thead className="bg-zinc-50/30 text-zinc-500 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
                <tr>
                  <th className="px-4 py-3 text-center" style={{ width: '45px' }}>#</th>
                  <th className="px-4 py-3 text-center" style={{ width: '200px' }}>Image</th>
                  <th className="px-4 py-3">Product Specifications</th>
                  <th className="px-4 py-3" style={{ width: '110px' }}>Size</th>
                  <th className="px-4 py-3 text-right" style={{ width: '80px' }}>Qty</th>
                  <th className="px-4 py-3 text-center" style={{ width: '90px' }}>Unit</th>
                  <th className="px-4 py-3 text-right" style={{ width: '120px' }}>MRP Rate</th>
                  <th className="px-4 py-3 text-center" style={{ width: '125px' }}>Disc (%)</th>
                  <th className="px-4 py-3 text-right" style={{ width: '120px' }}>Row Net</th>
                  <th className="px-4 py-3 text-center" style={{ width: '50px' }}></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 bg-white">
                {items.map((item, index) => {
                  const isDropdownOpen = activeDropdownRowId === item.id;
                  const rawTotal = item.quantity * item.mrp;
                  const discPercent = Number(item.discount) || 0;
                  const discVal = rawTotal * (discPercent / 100);
                  const rowNet = Math.max(0, rawTotal - discVal);

                  return (
                    <tr key={item.id} className="hover:bg-zinc-50/10 transition-colors">
                      {/* Index */}
                      <td className="px-4 py-3 text-center text-xs font-bold text-zinc-400">
                        {index + 1}
                      </td>

                      {/* Product Image Uploader */}
                      <td className="px-4 py-3 text-center" style={{ width: '200px' }}>
                        {item.imageUrl ? (
                          <div className="relative inline-block">
                            <img src={item.imageUrl} alt="preview" className="w-44 h-24 object-cover rounded-lg border border-zinc-200" />
                            <button
                              type="button"
                              onClick={() => updateRow(item.id, 'imageUrl', '')}
                              className="absolute -top-2 -right-2 bg-rose-500 text-white rounded-full p-1 hover:bg-rose-600 transition-colors shadow-sm cursor-pointer"
                            >
                              <FiX className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <label className="flex flex-col items-center justify-center w-44 h-24 border border-dashed border-zinc-300 rounded-lg hover:bg-zinc-50 cursor-pointer transition-colors mx-auto">
                            <FiPlus className="h-5 w-5 text-zinc-400 mb-0.5" />
                            <span className="text-[9px] text-zinc-400 font-bold uppercase tracking-wider">Add Image</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0] || null;
                                if (file) {
                                  const reader = new FileReader();
                                  reader.onloadend = () => {
                                    updateRow(item.id, 'imageUrl', reader.result as string);
                                  };
                                  reader.readAsDataURL(file);
                                }
                              }}
                            />
                          </label>
                        )}
                      </td>

                      {/* Product Name Searchable Input */}
                      <td className="px-4 py-3 relative">
                        <input
                          type="text"
                          value={item.productName}
                          placeholder="Search catalog or type custom..."
                          onFocus={() => {
                            setActiveDropdownRowId(item.id);
                            setRowSearchText(item.productName);
                          }}
                          onChange={(e) => {
                            setRowSearchText(e.target.value);
                            updateRow(item.id, 'productName', e.target.value);
                          }}
                          onBlur={() => {
                            setTimeout(() => {
                              if (activeDropdownRowId === item.id) {
                                setActiveDropdownRowId(null);
                              }
                            }, 250);
                          }}
                          className="w-full px-2.5 py-1.5 border border-zinc-200 rounded-lg text-xs focus:outline-none focus:border-[#1BA8E6] font-semibold text-zinc-800 bg-white"
                        />

                        {/* Dropdown Suggestions */}
                        {isDropdownOpen && (
                          <div className="absolute left-4 right-4 mt-1.5 bg-white border border-zinc-200 rounded-xl shadow-2xl z-[150] max-h-40 overflow-y-auto divide-y divide-zinc-100 py-1">
                            {filteredSuggestions.length === 0 ? (
                              <div className="px-4 py-3 text-[10px] text-zinc-400 font-semibold italic text-center">
                                No matching product specs. Keep typing to use custom item.
                              </div>
                            ) : (
                              filteredSuggestions.map((prod) => (
                                <button
                                  key={prod.id}
                                  type="button"
                                  onMouseDown={() => {
                                    setItems((prevItems) =>
                                      prevItems.map((it) => {
                                        if (it.id === item.id) {
                                          return {
                                            ...it,
                                            productName: prod.name,
                                            unit: prod.unit || 'mtr',
                                            mrp: prod.sellingPrice || 0,
                                          };
                                        }
                                        return it;
                                      })
                                    );
                                    setRowSearchText(prod.name);
                                    setActiveDropdownRowId(null);
                                  }}
                                  className="w-full px-4 py-2 text-left text-xs hover:bg-indigo-50/70 text-zinc-800 transition-colors flex justify-between items-center font-semibold cursor-pointer"
                                >
                                  <span>{prod.name} <span className="text-[10px] font-mono text-zinc-400">#{prod.hsnCode}</span></span>
                                  <span className="text-[10px] text-[#1BA8E6] bg-indigo-50/50 px-1.5 py-0.5 rounded-md">₹{(prod.sellingPrice || 0).toFixed(2)} / {prod.unit}</span>
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </td>

                      {/* Size */}
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          value={item.size}
                          placeholder="e.g. 5x7"
                          onChange={(e) => updateRow(item.id, 'size', e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-zinc-200 rounded-lg text-xs focus:outline-none focus:border-[#1BA8E6] font-medium text-zinc-800 bg-white"
                        />
                      </td>

                      {/* Quantity */}
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          min="0.001"
                          step="any"
                          value={item.quantity}
                          onChange={(e) => updateRow(item.id, 'quantity', Math.max(0.001, Number(e.target.value)))}
                          className="w-full px-2 py-1.5 border border-zinc-200 rounded-lg text-xs focus:outline-none focus:border-[#1BA8E6] text-right font-bold text-zinc-800 bg-white font-mono"
                        />
                      </td>

                      {/* Unit */}
                      <td className="px-4 py-3">
                        <input
                          type="text"
                          value={item.unit}
                          placeholder="mtr"
                          onChange={(e) => updateRow(item.id, 'unit', e.target.value)}
                          className="w-full px-2.5 py-1.5 border border-zinc-200 rounded-lg text-xs focus:outline-none focus:border-[#1BA8E6] text-center font-semibold text-zinc-800 bg-white"
                        />
                      </td>

                      {/* MRP Rate */}
                      <td className="px-4 py-3">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={item.mrp || ''}
                          placeholder="0.00"
                          onChange={(e) => updateRow(item.id, 'mrp', Math.max(0, Number(e.target.value)))}
                          className="w-full px-2 py-1.5 border border-zinc-200 rounded-lg text-xs focus:outline-none focus:border-[#1BA8E6] text-right font-bold text-zinc-800 bg-white font-mono"
                        />
                      </td>

                      {/* Discount (%) */}
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-center space-x-1">
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="any"
                            value={item.discount === 0 ? '' : item.discount}
                            placeholder="0"
                            onChange={(e) => updateRow(item.id, 'discount', Math.min(100, Math.max(0, Number(e.target.value))))}
                            className="w-full px-2 py-1.5 border border-zinc-200 rounded-lg text-xs focus:outline-none focus:border-[#1BA8E6] text-center font-bold text-rose-600 bg-white font-mono"
                          />
                          <span className="text-xs font-bold text-zinc-400">%</span>
                        </div>
                      </td>

                      {/* Row Net Total */}
                      <td className="px-4 py-3 text-right font-mono font-bold text-zinc-900 text-xs">
                        ₹{rowNet.toFixed(2)}
                      </td>

                      {/* Remove Action */}
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => removeRow(item.id)}
                          className="text-zinc-400 hover:text-rose-600 p-1 rounded transition-colors cursor-pointer"
                          title="Remove row"
                        >
                          <FiTrash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Quotation Summary Card & Actions */}
          <div className="p-6 bg-zinc-50/50 border-t border-zinc-100 flex flex-wrap justify-between items-center gap-6">
            <div className="flex flex-wrap items-center space-x-6 gap-y-3 text-sm">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block mb-0.5">Subtotal</span>
                <span className="font-mono font-bold text-zinc-700">₹{subtotal.toFixed(2)}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-rose-400 block mb-0.5">Total Discount</span>
                <span className="font-mono font-bold text-rose-600">- ₹{totalDiscount.toFixed(2)}</span>
              </div>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-600 block mb-0.5">Extra Charges (₹)</span>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={extraCharges || ''}
                  placeholder="0.00"
                  onChange={(e) => setExtraCharges(Math.max(0, Number(e.target.value)))}
                  className="w-24 px-2.5 py-1 border border-zinc-300 rounded-lg text-xs font-bold font-mono text-zinc-900 focus:outline-none focus:border-[#1BA8E6] bg-white shadow-2xs"
                />
              </div>
              <div className="border-l border-zinc-200 pl-6">
                <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-400 block mb-0.5">Grand Net Total</span>
                <span className="font-mono font-extrabold text-[#1BA8E6] text-base">₹{grandTotal.toFixed(2)}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleSaveQuotation(false)}
                className="flex items-center justify-center px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:bg-zinc-300 text-white text-xs font-bold rounded-xl shadow transition-colors cursor-pointer flex-1 sm:flex-initial"
              >
                <FiSave className="mr-1.5 h-4 w-4" />
                {isSaving ? 'Saving...' : (editingQuoteId ? 'Update Saved Quotation' : 'Save Quotation')}
              </button>

              <button
                type="button"
                onClick={handleExportPDF}
                className="flex items-center justify-center px-6 py-2.5 bg-[#0B2747] hover:bg-[#1BA8E6] text-white text-xs font-bold rounded-xl shadow transition-colors cursor-pointer flex-1 sm:flex-initial"
              >
                <FiPrinter className="mr-1.5 h-4 w-4" /> Export PDF / Print
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Persistent Quotations History Table Section */}
      <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-sm overflow-hidden">
        <div className="p-6 border-b border-zinc-100 bg-zinc-50/20 flex flex-col md:flex-row justify-between md:items-center gap-4">
          <div>
            <div className="flex items-center space-x-2">
              <FiClock className="h-4 w-4 text-[#1BA8E6]" />
              <h3 className="text-base font-extrabold text-zinc-950 uppercase tracking-wider">Saved Quotations History</h3>
              <span className="px-2 py-0.5 bg-indigo-50 text-indigo-700 rounded-full text-xs font-bold font-mono">
                {savedQuotations.length}
              </span>
            </div>
            <p className="text-xs text-zinc-500 mt-1">View, search, copy & modify, edit, print, or delete previous quotations.</p>
          </div>

          {/* Search Input */}
          <div className="flex items-center space-x-3">
            <div className="relative w-full md:w-80">
              <span className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-zinc-500">
                <FiSearch className="h-4 w-4" />
              </span>
              <input
                type="text"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search customer, quote #, mobile..."
                className="w-full pl-9 pr-3.5 py-2 border border-indigo-200/80 rounded-xl text-xs font-semibold text-zinc-900 placeholder:text-zinc-500 placeholder:font-medium focus:outline-none focus:border-indigo-600 focus:ring-2 focus:ring-[#1BA8E6]/20 bg-white shadow-xs"
              />
            </div>
            <button
              onClick={fetchQuotations}
              className="p-2 border border-zinc-200 hover:bg-zinc-50 text-zinc-500 rounded-xl transition-colors cursor-pointer"
              title="Refresh History"
            >
              <FiRefreshCw className={`h-3.5 w-3.5 ${isLoadingQuotations ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* History Table */}
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-zinc-100 text-left text-sm">
            <thead className="bg-zinc-50/40 text-zinc-500 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-100">
              <tr>
                <th className="px-5 py-3.5">Quote #</th>
                <th className="px-5 py-3.5">Date</th>
                <th className="px-5 py-3.5">Customer Name</th>
                <th className="px-5 py-3.5">Mobile</th>
                <th className="px-4 py-3.5 text-center">Company</th>
                <th className="px-5 py-3.5 text-center">Sample Images</th>
                <th className="px-4 py-3.5 text-center">Items</th>
                <th className="px-5 py-3.5 text-right">Grand Total</th>
                <th className="px-5 py-3.5 text-center" style={{ width: '220px' }}>Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 bg-white text-zinc-800">
              {filteredQuotations.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-6 py-8 text-center text-xs text-zinc-400 italic">
                    {isLoadingQuotations ? 'Loading quotation history...' : (historySearch ? 'No matching quotations found.' : 'No saved quotations yet. Create and save a quotation above.')}
                  </td>
                </tr>
              ) : (
                filteredQuotations.map((quote) => {
                  const sampleImages = (quote.items || [])
                    .map((it: any) => it.imageUrl)
                    .filter((img: string) => Boolean(img) && img.trim().length > 0);

                  return (
                    <tr key={quote.id} className="hover:bg-zinc-50/40 transition-colors">
                      <td className="px-5 py-3.5 font-bold font-mono text-indigo-700 text-xs">
                        #{quote.quoteNumber}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-zinc-500 font-medium">
                        {quote.date ? new Date(quote.date).toLocaleDateString() : '-'}
                      </td>
                      <td className="px-5 py-3.5 font-bold text-zinc-900 text-xs">
                        {quote.customerName}
                      </td>
                      <td className="px-5 py-3.5 text-xs font-mono text-zinc-600">
                        {quote.mobileNumber || '-'}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          quote.department === 'Expense' ? 'bg-amber-50 text-amber-800 border border-amber-200' : 'bg-indigo-50 text-indigo-800 border border-indigo-200'
                        }`}>
                          {quote.department || 'GST'}
                        </span>
                      </td>

                      {/* Sample Images Column */}
                      <td className="px-5 py-3.5 text-center">
                        {sampleImages.length > 0 ? (
                          <div className="flex items-center justify-center -space-x-2 overflow-hidden">
                            {sampleImages.slice(0, 3).map((imgUrl: string, idx: number) => (
                              <img
                                key={idx}
                                src={imgUrl}
                                alt="sample preview"
                                className="w-10 h-10 object-cover rounded-lg border-2 border-white shadow-xs hover:scale-110 hover:z-10 transition-transform cursor-pointer"
                                title="Product sample image"
                              />
                            ))}
                            {sampleImages.length > 3 && (
                              <span className="flex items-center justify-center w-8 h-8 rounded-lg bg-zinc-100 text-zinc-600 text-[10px] font-bold border-2 border-white shadow-xs">
                                +{sampleImages.length - 3}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-[10px] text-zinc-400 font-medium italic">No image</span>
                        )}
                      </td>

                      <td className="px-4 py-3.5 text-center font-bold text-xs text-zinc-600">
                        {quote.items ? quote.items.length : 0} item(s)
                      </td>
                    <td className="px-6 py-3.5 text-right font-extrabold font-mono text-zinc-950 text-xs">
                      ₹{quote.grandTotal ? quote.grandTotal.toFixed(2) : '0.00'}
                    </td>
                    <td className="px-6 py-3.5 text-center">
                      <div className="flex items-center justify-center space-x-1.5">
                        {/* Copy & Modify Action */}
                        <button
                          onClick={() => loadQuotation(quote, true)}
                          className="flex items-center px-2.5 py-1 text-[11px] font-bold text-[#1BA8E6] bg-indigo-50 hover:bg-indigo-100 rounded-lg transition-colors cursor-pointer"
                          title="Copy products and details into form for new quote"
                        >
                          <FiCopy className="mr-1 h-3 w-3" /> Copy & Modify
                        </button>

                        {/* Edit Action */}
                        <button
                          onClick={() => loadQuotation(quote, false)}
                          className="p-1.5 text-zinc-500 hover:text-[#1BA8E6] hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer"
                          title="Edit this quotation"
                        >
                          <FiEdit2 className="h-3.5 w-3.5" />
                        </button>

                        {/* Print PDF Action */}
                        <button
                          onClick={() => printSavedQuotation(quote)}
                          className="p-1.5 text-zinc-500 hover:text-emerald-600 hover:bg-zinc-100 rounded-lg transition-colors cursor-pointer"
                          title="Print / Save PDF"
                        >
                          <FiPrinter className="h-3.5 w-3.5" />
                        </button>

                        {/* Delete Action */}
                        <button
                          onClick={() => deleteQuotation(quote.id, quote.quoteNumber)}
                          className="p-1.5 text-zinc-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          title="Delete quotation"
                        >
                          <FiTrash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
