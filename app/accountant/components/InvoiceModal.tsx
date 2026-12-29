'use client';

import React from 'react';
import * as XLSX from 'xlsx';
import { exportInvoiceModalExcel } from '@/lib/excelExport';
import { FiX, FiPrinter, FiFileText } from 'react-icons/fi';
import { useBankDetails } from '@/hooks/useBankDetails';
import { formatCurrency, formatAmount } from '@/lib/formatters';

interface SaleItem {
  id: number;
  billNumber: string;
  date: string;
  quantity: number;
  amount: number;
  extraCharges: number;
  receivedAmount?: number;
  isPaid?: boolean;
  client: {
    name: string;
    mobileNumber: string;
    address: string;
    state: string;
    pincode: string;
    gstNumber?: string | null;
    maxDueDays: number;
  };
  product: {
    name: string;
    hsnCode: string;
    purchasePrice: number;
    sellingPrice?: number;
    gstRate?: number;
    unit: string;
    productFrom: 'GST' | 'Expense';
  };
}

interface InvoiceModalProps {
  sales: SaleItem[];
  onClose: () => void;
}

export default function InvoiceModal({ sales, onClose }: InvoiceModalProps) {
  const { bankDetails } = useBankDetails();
  if (!sales || sales.length === 0) return null;

  const firstSale = sales[0];
  const client = firstSale.client;
  const billNumber = firstSale.billNumber;
  const billDate = new Date(firstSale.date).toLocaleDateString('en-IN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const department = firstSale.product.productFrom;
  const deptBankDetails = bankDetails.gst;

  const isFirstBulk = firstSale.billNumber.startsWith('BULK') || (firstSale.product?.name || '').toLowerCase().includes('bulk');
  const displayBillNumber = isFirstBulk ? 'Bulk Monthly Entry' : `#${firstSale.billNumber}`;

  const subtotal = Math.round(sales.reduce((acc, item) => acc + item.amount, 0));
  const totalExtra = Math.round(sales.reduce((acc, item) => acc + item.extraCharges, 0));
  const grandTotal = Math.round(subtotal + totalExtra);
  const totalReceived = Math.round(sales.reduce((acc, item) => acc + (item.receivedAmount || 0), 0));
  const totalDue = Math.max(0, Math.round(grandTotal - totalReceived));

  // Round to 2 decimal places for exact Tax Invoice GST breakdown
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const formatRate = (rate: number) => (Number.isInteger(rate) ? String(rate) : String(round2(rate)));
  const formatInr2 = (n: number) =>
    n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  // Break down GST-inclusive line amounts into Taxable Amount + CGST (half) + SGST (half) grouped by GST rate
  const gstBuckets = new Map<number, { rate: number; halfRate: number; taxable: number; cgst: number; sgst: number }>();
  let totalTaxableAmount = 0;

  sales.forEach((item) => {
    const isItemBulk =
      item.billNumber.startsWith('BULK') || (item.product?.name || '').toLowerCase().includes('bulk');
    const gstRate =
      item.product.productFrom === 'Expense' || isItemBulk ? 0 : (item.product.gstRate ?? 18);
    const lineAmount = item.amount || 0;

    if (gstRate > 0 && lineAmount > 0) {
      const taxable = round2(lineAmount / (1 + gstRate / 100));
      const totalGst = round2(lineAmount - taxable);
      const cgst = round2(totalGst / 2);
      const sgst = round2(totalGst - cgst);
      const halfRate = round2(gstRate / 2);

      totalTaxableAmount = round2(totalTaxableAmount + taxable);

      const existing = gstBuckets.get(gstRate);
      if (existing) {
        existing.taxable = round2(existing.taxable + taxable);
        existing.cgst = round2(existing.cgst + cgst);
        existing.sgst = round2(existing.sgst + sgst);
      } else {
        gstBuckets.set(gstRate, { rate: gstRate, halfRate, taxable, cgst, sgst });
      }
    } else {
      totalTaxableAmount = round2(totalTaxableAmount + lineAmount);
    }
  });

  const taxBreakdown = Array.from(gstBuckets.values()).sort((a, b) => a.rate - b.rate);
  const totalCgst = round2(taxBreakdown.reduce((acc, b) => acc + b.cgst, 0));
  const totalSgst = round2(taxBreakdown.reduce((acc, b) => acc + b.sgst, 0));
  const roundedSubtotalCheck = round2(totalTaxableAmount + totalCgst + totalSgst);
  if (Math.abs(subtotal - roundedSubtotalCheck) > 0 && Math.abs(subtotal - roundedSubtotalCheck) < 2) {
    totalTaxableAmount = round2(totalTaxableAmount + (subtotal - roundedSubtotalCheck));
  }

  const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(firstSale.date).getTime()) / (1000 * 60 * 60 * 24)));
  // Credit term limit commented out: show total days elapsed since bill creation date
  // const limitDays = client.maxDueDays || 30;
  // const daysElapsed = firstSale.isPaid ? 0 : Math.max(0, totalDays - limitDays);
  const daysElapsed = firstSale.isPaid ? 0 : totalDays;

  const handlePrint = () => {
    const itemRows = sales
      .map((item) => {
        const isItemBulk = item.billNumber.startsWith('BULK') || (item.product?.name || '').toLowerCase().includes('bulk');
        const sellingPrice = Math.round(item.product.sellingPrice || item.product.purchasePrice || 0);
        const gstRate = item.product.productFrom === 'Expense' ? 0 : (item.product.gstRate ?? 18);
        const baseAmount = Math.round(sellingPrice * item.quantity);
        const rawTotal = Math.round(baseAmount + baseAmount * (gstRate / 100));
        const discount = Math.max(0, Math.round(rawTotal - item.amount));
        const rowTotal = Math.round(item.amount + item.extraCharges);

        if (isItemBulk) {
          return (
            '<tr>' +
            '<td><div style="font-weight:700;color:#111;">Bulk Monthly Sale</div></td>' +
            '<td class="right">-</td>' +
            '<td class="right">-</td>' +
            '<td class="right">-</td>' +
            '<td class="right">-</td>' +
            '<td class="right">-</td>' +
            '<td class="right" style="font-weight:700;color:#18181b;">\u20b9' + Math.round(item.amount) + '</td>' +
            '<td class="right">-</td>' +
            '<td class="right" style="font-weight:900;">\u20b9' + Math.round(rowTotal) + '</td>' +
            '</tr>'
          );
        }

        const unitLabel = item.product.unit ? item.product.unit.trim() : '';
        const qtyDisplay = unitLabel ? item.quantity + ' / ' + unitLabel : String(item.quantity);

        return (
          '<tr>' +
          '<td><div style="font-weight:700;color:#111;">' + item.product.name + '</div>' +
          '<div style="font-size:10px;color:#888;">HSN: ' + item.product.hsnCode + '</div>' +
          '</td>' +
          '<td class="right">' + gstRate + '%</td>' +
          '<td class="right" style="font-weight:700;">' + qtyDisplay + '</td>' +
          '<td class="right" style="color:#555;">\u20b9' + Math.round(baseAmount) + '</td>' +
          '<td class="right" style="color:#555;">\u20b9' + Math.round(rawTotal) + '</td>' +
          '<td class="right" style="color:#e11d48;">\u20b9' + Math.round(discount) + '</td>' +
          '<td class="right" style="font-weight:700;color:#18181b;">\u20b9' + Math.round(item.amount) + '</td>' +
          '<td class="right" style="color:#555;">\u20b9' + Math.round(item.extraCharges) + '</td>' +
          '<td class="right" style="font-weight:900;">\u20b9' + Math.round(rowTotal) + '</td>' +
          '</tr>'
        );
      })
      .join('');

    const headerHtml =
      '<div class="header">' +
      '<div class="header-top-mantra">|| શ્રી આદિનાથાય નમઃ ||</div>' +
      '<div class="header-row">' +
      '<div class="header-left">' +
      '<div class="brand-wrapper"><img src="' + window.location.origin + '/logo-icon.png" class="brand-logo" alt="Hetal Trading Co. Logo"/>' +
      '<div class="brand-info"><h1>Hetal Trading Co.</h1><p>Paints &bull; Water Tanks &bull; Hardware</p></div></div>' +
      '<div class="tax-invoice-label">Tax Invoice</div>' +
      '<div class="gstin-label">GSTIN: 24AGWPD0844K127</div>' +
      '</div>' +
      '<div class="meta-right">' +
      '<div class="bill-no">Bill No: ' + billNumber + '</div>' +
      '<div class="bill-date">Date: ' + billDate + '</div>' +
      '<div class="shop-mobile">Mo. No. : 9428480067, 8734021915</div>' +
      '</div>' +
      '</div>' +
      '</div>';

    const footerHtml =
      '<div class="footer">Hetal Trading Co. \u00b7 Paints \u2022 Water Tanks \u2022 Hardware \u00b7 Generated on ' + new Date().toLocaleString('en-IN') + '</div>';

    const printWindow = window.open('', '_blank', 'width=900,height=750');
    if (!printWindow) return;

    printWindow.document.write(
      '<!DOCTYPE html><html><head><meta charset="utf-8"/>' +
      '<title>Invoice - ' + billNumber + '</title>' +
      '<style>' +
      '* { box-sizing:border-box;margin:0;padding:0; }' +
      '@page { size: A4 portrait; margin: 0; }' +
      'html, body { font-family:Arial,Helvetica,sans-serif;color:#111;background:#fff;padding:8mm 10mm;margin:0;font-size:11px;width:100%;height:auto !important;min-height:0 !important;-webkit-print-color-adjust: exact; print-color-adjust: exact; }' +
      '.header { border-bottom:2px solid #e5e7eb;padding-bottom:10px;margin-bottom:12px; }' +
      '.header-top-mantra { text-align:center;font-size:12px;font-weight:700;color:#0B2747;margin-bottom:8px;letter-spacing:0.3px; }' +
      '.header-row { display:flex;justify-content:space-between;align-items:flex-start;gap:12px; }' +
      '.header-left { display:flex;flex-direction:column;gap:3px; }' +
      '.brand-wrapper { display:flex;align-items:center;gap:10px; }' +
      '.brand-logo { height:44px;width:44px;object-fit:contain;border-radius:8px;background:#fff;border:1px solid #e5e7eb;padding:2px; }' +
      '.brand-info h1 { font-size:19px;font-weight:900;letter-spacing:-0.5px;color:#111;line-height:1; }' +
      '.brand-info p { font-size:9.5px;font-weight:700;letter-spacing:1px;color:#0B2747;text-transform:uppercase;margin-top:3px; }' +
      '.tax-invoice-label { font-size:11.5px;font-weight:800;color:#0B2747;text-transform:uppercase;letter-spacing:0.6px;margin-top:4px; }' +
      '.gstin-label { font-size:10.5px;font-weight:700;color:#374151; }' +
      '.meta-right { text-align:right; }' +
      '.bill-no { font-size:13.5px;font-weight:800;color:#111; }' +
      '.bill-date { font-size:10.5px;color:#666;margin-top:2px; }' +
      '.shop-mobile { font-size:10.5px;font-weight:600;color:#374151;margin-top:2px; }' +
      '.client-box { display:flex;justify-content:space-between;background:#f9fafb;border:1px solid #f3f4f6;border-radius:8px;padding:10px 12px;margin-bottom:14px; }' +
      '.client-label { font-size:9.5px;font-weight:700;color:#9ca3af;text-transform:uppercase;letter-spacing:0.5px;margin-bottom:3px; }' +
      '.client-name { font-size:13.5px;font-weight:800;color:#111; }' +
      '.client-addr { font-size:10.5px;color:#4b5563;margin-top:2px; }' +
      '.client-meta { text-align:right;font-size:10.5px;color:#4b5563; }' +
      '.client-meta p { margin-top:2px; }' +
      'table { width:100%;border-collapse:collapse;table-layout:fixed;margin-bottom:14px; }' +
      'th { background:#f9fafb;padding:7px 5px;font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:0.3px;color:#6b7280;border-bottom:1px solid #e5e7eb;text-align:left;word-wrap:break-word; }' +
      'th.right, td.right { text-align:right; }' +
      'td { padding:7px 5px;border-bottom:1px solid #f3f4f6;font-size:10.5px;vertical-align:top;word-wrap:break-word;overflow-wrap:break-word; }' +
      '.totals { display:flex;justify-content:flex-end;margin-top:8px; }' +
      '.totals-box { width:240px; }' +
      '.totals-row { display:flex;justify-content:space-between;padding:4px 0;font-size:11px;color:#4b5563; }' +
      '.totals-row.grand { border-top:2px solid #111;padding-top:7px;margin-top:4px;font-size:13.5px;font-weight:900;color:#111; }' +
      '.totals-row.grand .grand-amount { font-size:14.5px; }' +
      '.payment-section { margin-top:16px;border-top:2px dashed #cbd5e1;padding-top:12px;page-break-inside:avoid; }' +
      '.payment-card { border:1px solid #cbd5e1;border-radius:8px;padding:10px 12px;background:#f8fafc;display:flex;gap:12px;align-items:center; }' +
      '.footer { margin-top:14px;padding-top:8px;border-top:1px solid #e5e7eb;text-align:center;font-size:9.5px;color:#9ca3af;font-weight:600; }' +
      '</style></head><body>' +
      headerHtml +
      '<div class="client-box"><div><div class="client-label">Billed To:<\/div><div class="client-name">' + client.name + '<\/div><div class="client-addr">' + client.address + '<\/div><div class="client-addr">' + client.state + ' - ' + client.pincode + '<\/div><\/div>' +
      // Days Elapsed intentionally hidden on printed/downloaded Tax Invoice (kept visible in invoice tables)
      '<div class="client-meta"><p><strong>Mobile:<\/strong> ' + client.mobileNumber + '<\/p>' + (client.gstNumber ? '<p style="font-family:monospace;"><strong>GSTIN:<\/strong> ' + client.gstNumber + '<\/p>' : '') + '<\/div><\/div>' +
      '<table><thead><tr><th style="width:22%;">Product Name / HSN Code<\/th><th class="right" style="width:7%;">GST %<\/th><th class="right" style="width:10%;">Qty<\/th><th class="right" style="width:10%;">Amount<\/th><th class="right" style="width:10%;">Raw Total<\/th><th class="right" style="width:9%;">Discount<\/th><th class="right" style="width:11%;">Disc. Total<\/th><th class="right" style="width:10%;">Extra<\/th><th class="right" style="width:11%;">Row Total<\/th><\/tr><\/thead>' +
      '<tbody>' + itemRows + '<\/tbody><\/table>' +
      '<div class="totals"><div class="totals-box">' +
      (taxBreakdown.length > 0
        ? '<div class="totals-row"><span>Taxable Amount (Before GST):<\/span><span>\u20b9' + formatInr2(totalTaxableAmount) + '<\/span><\/div>' +
          taxBreakdown
            .map(
              (b) =>
                '<div class="totals-row"><span>CGST (' + formatRate(b.halfRate) + '%):<\/span><span>\u20b9' + formatInr2(b.cgst) + '<\/span><\/div>' +
                '<div class="totals-row"><span>SGST (' + formatRate(b.halfRate) + '%):<\/span><span>\u20b9' + formatInr2(b.sgst) + '<\/span><\/div>'
            )
            .join('') +
          '<div class="totals-row" style="border-top:1px dashed #d1d5db;padding-top:5px;margin-top:2px;"><span>Subtotal (Incl. GST):<\/span><span>\u20b9' + formatAmount(subtotal) + '<\/span><\/div>'
        : '<div class="totals-row"><span>Subtotal:<\/span><span>\u20b9' + formatAmount(subtotal) + '<\/span><\/div>') +
      '<div class="totals-row"><span>Total Shipping Charges:<\/span><span>\u20b9' + formatAmount(totalExtra) + '<\/span><\/div>' +
      '<div class="totals-row" style="font-weight:700;color:#111;"><span>Grand Total:<\/span><span>\u20b9' + formatAmount(grandTotal) + '<\/span><\/div>' +
      '<div class="totals-row"><span>Received Amount:<\/span><span style="color:#059669;font-weight:700;">\u20b9' + formatAmount(totalReceived) + '<\/span><\/div>' +
      '<div class="totals-row grand"><span>Remaining Due:<\/span><span class="grand-amount" style="color:#dc2626;">\u20b9' + formatAmount(totalDue) + '<\/span><\/div>' +
      '<\/div><\/div>' +
      '<div class="payment-section">' +
      '<div style="font-weight:800;font-size:11px;text-transform:uppercase;letter-spacing:0.5px;color:#1e293b;margin-bottom:8px;">Payment / Bank Transfer Details</div>' +
      '<div class="payment-card">' +
      '<div style="width:110px;height:110px;flex-shrink:0;border:1px solid #e2e8f0;border-radius:8px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:4px;">' +
      '<img src="' + window.location.origin + deptBankDetails.qrPath + '" style="width:100%;height:100%;object-fit:contain;" alt="QR Code" onerror="this.onerror=null;this.src=\'' + window.location.origin + '/HT-QR.png\';" />' +
      '</div>' +
      '<div style="flex:1;font-size:11px;line-height:1.5;color:#1e293b;">' +
      '<div><strong>Bank Name:</strong> ' + deptBankDetails.bankName + '</div>' +
      '<div><strong>A/C Number:</strong> <span style="font-family:monospace;font-weight:800;font-size:12px;color:#0f172a;">' + deptBankDetails.accountNumber + '</span></div>' +
      '<div><strong>IFSC Code:</strong> <span style="font-family:monospace;font-weight:700;">' + deptBankDetails.ifscCode + '</span></div>' +
      '<div><strong>A/C Name:</strong> ' + deptBankDetails.accountName + '</div>' +
      '<div><strong>UPI ID:</strong> <span style="font-family:monospace;font-weight:700;color:#2563eb;">' + deptBankDetails.upiId + '</span></div>' +
      '</div>' +
      '</div>' +
      '</div>' +
      footerHtml +
      '<script>window.onload=function(){window.print();};<\/script>' +
      '<\/body><\/html>'
    );
    printWindow.document.close();
  };

  const handleExportExcel = () => {
    exportInvoiceModalExcel(
      billNumber,
      client,
      sales,
      subtotal,
      totalExtra,
      grandTotal,
      totalReceived,
      totalDue,
      department,
      `Invoice_${billNumber}_${client.name.replace(/\s+/g, '_')}.xlsx`
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-6 border-b border-zinc-200 bg-zinc-50">
          <div className="text-center text-xs font-bold text-[#0B2747] mb-3">
            || શ્રી આદિનાથાય નમઃ ||
          </div>
          <div className="flex justify-between items-start gap-4">
            <div className="flex items-start space-x-3">
              <img src="/logo-icon.png" alt="Hetal Trading Co. Logo" className="h-10 w-10 rounded-xl border border-zinc-200 bg-white p-0.5 object-contain shadow-xs flex-shrink-0" />
              <div>
                <h2 className="text-xl font-bold text-zinc-900">Hetal Trading Co.</h2>
                <div className="mt-1 space-y-0.5">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-[#0B2747]">Tax Invoice</div>
                  <div className="text-xs font-semibold text-zinc-700">GSTIN: 24AGWPD0844K127</div>
                </div>
              </div>
            </div>
            <div className="flex items-start gap-4">
              <div className="text-right text-xs">
                <div className="font-bold text-zinc-900">Bill No: {billNumber}</div>
                <div className="text-zinc-500">Date: {billDate}</div>
                <div className="font-medium text-zinc-700">Mo. No. : 9428480067, 8734021915</div>
              </div>
              <button onClick={onClose} className="p-2 text-zinc-400 hover:text-zinc-600 rounded-xl hover:bg-zinc-200/50 transition-colors">
                <FiX className="h-5 w-5" />
              </button>
            </div>
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          <div className="bg-zinc-50 p-4 rounded-xl border border-zinc-200/80 flex flex-wrap justify-between gap-4">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-zinc-400">Customer Details</div>
              <div className="text-base font-bold text-zinc-900 mt-0.5">{client.name}</div>
              <div className="text-xs text-zinc-600">{client.address}, {client.state} - {client.pincode}</div>
            </div>
            <div className="text-right text-xs text-zinc-600 space-y-1">
              <div><strong className="text-zinc-800">Mobile:</strong> {client.mobileNumber}</div>
              {client.gstNumber && (
                <div className="font-semibold text-zinc-700 font-mono">
                  <strong className="text-zinc-800 font-sans">GSTIN:</strong> {client.gstNumber}
                </div>
              )}
            </div>
          </div>

          <div className="overflow-x-auto border border-zinc-200 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-zinc-50 text-zinc-500 font-bold uppercase tracking-wider text-[10px] border-b border-zinc-200">
                <tr>
                  <th className="px-3 py-2.5">Product Name</th>
                  <th className="px-3 py-2.5 text-right">GST %</th>
                  <th className="px-3 py-2.5 text-right">Qty</th>
                  <th className="px-3 py-2.5 text-right">Amount</th>
                  <th className="px-3 py-2.5 text-right">Raw Total</th>
                  <th className="px-3 py-2.5 text-right">Discount</th>
                  <th className="px-3 py-2.5 text-right">Discounted Total</th>
                  <th className="px-3 py-2.5 text-right">Extra</th>
                  <th className="px-3 py-2.5 text-right">Row Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200 bg-white">
                {sales.map((item) => {
                  const isItemBulk = item.billNumber.startsWith('BULK') || (item.product?.name || '').toLowerCase().includes('bulk');
                  const sellingPrice = Math.round(item.product.sellingPrice || item.product.purchasePrice || 0);
                  const gstRate = item.product.productFrom === 'Expense' ? 0 : (item.product.gstRate ?? 18);
                  const baseAmount = Math.round(sellingPrice * item.quantity);
                  const rawTotal = Math.round(baseAmount + baseAmount * (gstRate / 100));
                  const discount = Math.max(0, Math.round(rawTotal - item.amount));
                  const rowTotal = Math.round(item.amount + item.extraCharges);
                  return (
                    <tr key={item.id} className="hover:bg-zinc-50">
                      <td className="px-3 py-2 font-medium text-zinc-900">
                        {isItemBulk ? 'Bulk Monthly Sale' : item.product.name}
                        {!isItemBulk && <div className="text-[10px] text-zinc-400 font-mono">HSN: {item.product.hsnCode}</div>}
                      </td>
                      <td className="px-3 py-2 text-right text-zinc-400 font-mono text-xs">{isItemBulk ? '-' : `${gstRate}%`}</td>
                      <td className="px-3 py-2 text-right font-bold text-zinc-800 font-mono text-xs whitespace-nowrap">{isItemBulk ? '-' : (item.product.unit?.trim() ? `${item.quantity} / ${item.product.unit.trim()}` : item.quantity)}</td>
                      <td className="px-3 py-2 text-right text-zinc-400 font-mono text-xs">{isItemBulk ? '-' : formatCurrency(baseAmount)}</td>
                      <td className="px-3 py-2 text-right text-zinc-400 font-mono text-xs">{isItemBulk ? '-' : formatCurrency(rawTotal)}</td>
                      <td className="px-3 py-2 text-right text-zinc-400 font-mono text-xs">{isItemBulk ? '-' : formatCurrency(discount)}</td>
                      <td className="px-3 py-2 text-right font-bold text-zinc-900 font-mono text-xs">{formatCurrency(item.amount)}</td>
                      <td className="px-3 py-2 text-right text-zinc-400 font-mono text-xs">{isItemBulk ? '-' : formatCurrency(item.extraCharges)}</td>
                      <td className="px-3 py-2 text-right font-extrabold text-zinc-900 font-mono text-xs">{formatCurrency(rowTotal)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex justify-end pt-4">
            <div className="w-full max-w-xs space-y-2 text-sm text-zinc-600">
              {taxBreakdown.length > 0 ? (
                <>
                  <div className="flex justify-between">
                    <span>Taxable Amount (Before GST):</span>
                    <span className="font-medium text-zinc-900">₹{formatInr2(totalTaxableAmount)}</span>
                  </div>
                  {taxBreakdown.map((b) => (
                    <React.Fragment key={b.rate}>
                      <div className="flex justify-between text-xs text-zinc-600">
                        <span>CGST ({formatRate(b.halfRate)}%):</span>
                        <span className="font-medium text-zinc-900">₹{formatInr2(b.cgst)}</span>
                      </div>
                      <div className="flex justify-between text-xs text-zinc-600">
                        <span>SGST ({formatRate(b.halfRate)}%):</span>
                        <span className="font-medium text-zinc-900">₹{formatInr2(b.sgst)}</span>
                      </div>
                    </React.Fragment>
                  ))}
                  <div className="flex justify-between border-t border-dashed border-zinc-200 pt-2">
                    <span>Subtotal (Incl. GST):</span>
                    <span className="font-medium text-zinc-900">{formatCurrency(subtotal)}</span>
                  </div>
                </>
              ) : (
                <div className="flex justify-between">
                  <span>Subtotal:</span>
                  <span className="font-medium text-zinc-900">{formatCurrency(subtotal)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span>Total Shipping Charges:</span>
                <span className="font-medium text-zinc-900">{formatCurrency(totalExtra)}</span>
              </div>
              <div className="flex justify-between">
                <span>Grand Total:</span>
                <span className="font-bold text-zinc-900">{formatCurrency(grandTotal)}</span>
              </div>
              <div className="flex justify-between text-emerald-600 font-semibold">
                <span>Received Amount:</span>
                <span>{formatCurrency(totalReceived)}</span>
              </div>
              <div className="flex justify-between border-t border-zinc-200 pt-2.5 text-base font-extrabold text-zinc-950">
                <span>Remaining Due:</span>
                <span className="text-rose-650">{formatCurrency(totalDue)}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="p-6 border-t border-zinc-200 bg-zinc-50 flex flex-wrap justify-between items-center gap-3">
          <button onClick={onClose} className="px-4 py-2 border border-zinc-300 hover:bg-zinc-100 text-zinc-700 text-sm font-semibold rounded-lg transition-colors cursor-pointer">
            Close
          </button>
          <div className="flex space-x-3">
            <button onClick={handleExportExcel} className="flex items-center px-4 py-2 text-sm font-semibold text-zinc-700 bg-white border border-zinc-300 hover:bg-zinc-100 rounded-lg shadow-sm transition-colors cursor-pointer">
              <FiFileText className="mr-2 h-4 w-4" />
              Export Excel
            </button>
            <button onClick={handlePrint} className="flex items-center px-4 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg shadow-sm transition-colors cursor-pointer">
              <FiPrinter className="mr-2 h-4 w-4" />
              Print / Save PDF
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
