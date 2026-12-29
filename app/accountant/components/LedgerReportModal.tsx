import React from 'react';
import { FiX, FiPrinter } from 'react-icons/fi';
import { useBankDetails, BankDepartmentDetails } from '@/hooks/useBankDetails';
import { formatCurrency, formatAmount } from '@/lib/formatters';

interface LedgerReportModalProps {
  client: any;
  sales: any[];
  ledgers: any[];
  totalInvoiced: number;
  totalReceived: number;
  totalDuePayment: number;
  department?: string;
  onClose: () => void;
}

const LedgerReportModal: React.FC<LedgerReportModalProps> = ({
  client,
  sales,
  ledgers,
  totalInvoiced,
  totalReceived,
  totalDuePayment,
  department,
  onClose,
}) => {
  const { bankDetails } = useBankDetails();
  const sharedBankDetails = bankDetails.gst;

  const handlePrint = () => {
    const debitsRows = sales.length > 0 ? sales.map((s) => {
      const effectiveReceived = Math.round(s.isPaid ? (s.amount + s.extraCharges) : (s.receivedAmount || 0));
      const totalDebit = Math.round(s.amount + s.extraCharges);
      const outstanding = Math.max(0, Math.round(totalDebit - effectiveReceived));
      const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24)));
      // Credit term limit commented out: show total days elapsed since bill creation date
      // const limitDays = client?.maxDueDays || s.client?.maxDueDays || 30;
      // const daysElapsed = s.isPaid ? 0 : Math.max(0, totalDays - limitDays);
      const daysElapsed = s.isPaid ? 0 : totalDays;
      const isOverdue = !s.isPaid && daysElapsed > 0;

      return (
        '<tr>' +
        '<td>' + new Date(s.date).toLocaleDateString('en-IN') + '</td>' +
        '<td style="font-weight:700;font-family:monospace;">' + s.billNumber + '</td>' +
        '<td>' + (s.product?.name || '-') + '</td>' +
        '<td style="text-align:right;font-family:monospace;">' + s.quantity + '</td>' +
        '<td style="text-align:right;font-weight:600;font-family:monospace;">\u20b9' + formatAmount(totalDebit) + '</td>' +
        '<td style="text-align:right;font-family:monospace;">\u20b9' + formatAmount(effectiveReceived) + '</td>' +
        '<td style="text-align:right;font-weight:700;font-family:monospace;color:#dc2626;">' + (outstanding > 0 ? ('\u20b9' + formatAmount(outstanding)) : '-') + '</td>' +
        '<td style="text-align:center;font-weight:700;font-family:monospace;color:' + (isOverdue ? '#dc2626' : '#666') + ';">' + (!s.isPaid ? (daysElapsed + ' day(s)') : '-') + '</td>' +
        '<td style="text-align:center;font-weight:800;">' + (s.isPaid ? 'PAID' : 'DUE') + '</td>' +
        '</tr>'
      );
    }).join('') : '<tr><td colspan="9" style="text-align:center;color:#888;font-style:italic;">No invoices found</td></tr>';

    const filteredLedgers = department ? ledgers.filter((l: any) => l.department === department) : ledgers;
    const creditsRows = filteredLedgers.length > 0 ? filteredLedgers.map((l) => (
      '<tr>' +
      '<td>' + new Date(l.date).toLocaleString('en-IN') + '</td>' +
      '<td style="text-align:right;font-weight:700;font-family:monospace;color:#059669;">\u20b9' + formatAmount(l.amount) + '</td>' +
      '<td>' + (l.summary || '-') + '</td>' +
      '<td>' + (l.user?.name || l.operator?.name || 'Unknown') + '</td>' +
      '</tr>'
    )).join('') : '<tr><td colspan="4" style="text-align:center;color:#888;font-style:italic;">No payments recorded</td></tr>';

    const renderPaymentCardHtml = (details: BankDepartmentDetails) => {
      const qrUrl = window.location.origin + (details.qrPath || '/HT-QR.png');
      return (
        '<div style="border:1px solid #cbd5e1;border-radius:8px;padding:12px;background:#f8fafc;display:flex;gap:14px;align-items:center;">' +
        '<div style="width:110px;height:110px;flex-shrink:0;border:1px solid #e2e8f0;border-radius:8px;background:#fff;display:flex;align-items:center;justify-content:center;overflow:hidden;padding:4px;box-shadow:0 1px 3px rgba(0,0,0,0.05);">' +
        '<img src="' + qrUrl + '" style="width:100%;height:100%;object-fit:contain;" alt="Payment QR Code" onerror="this.onerror=null;this.src=\'' + window.location.origin + '/HT-QR.png\';" />' +
        '</div>' +
        '<div style="flex:1;font-size:10.5px;line-height:1.45;color:#1e293b;">' +
        '<div style="font-weight:800;font-size:11.5px;color:#0B2747;text-transform:uppercase;margin-bottom:6px;letter-spacing:0.5px;border-bottom:1.5px solid #e2e8f0;padding-bottom:3px;">Bank &amp; UPI Payment Details</div>' +
        '<div style="margin-bottom:2px;"><strong style="color:#475569;">Bank Name:</strong> ' + details.bankName + '</div>' +
        '<div style="margin-bottom:2px;"><strong style="color:#475569;">A/C Number:</strong> <span style="font-family:monospace;font-weight:800;color:#0f172a;font-size:11px;">' + details.accountNumber + '</span></div>' +
        '<div style="margin-bottom:2px;"><strong style="color:#475569;">IFSC Code:</strong> <span style="font-family:monospace;font-weight:700;">' + details.ifscCode + '</span></div>' +
        '<div style="margin-bottom:2px;"><strong style="color:#475569;">A/C Name:</strong> ' + details.accountName + '</div>' +
        '<div><strong style="color:#475569;">UPI ID:</strong> <span style="font-family:monospace;font-weight:700;color:#3b82f6;">' + details.upiId + '</span></div>' +
        '</div>' +
        '</div>'
      );
    };

    const paymentCardsHtml = renderPaymentCardHtml(sharedBankDetails);

    const docTitle = `Statement_${client.name.replace(/\s+/g, '_')}_${new Date().toISOString().slice(0, 10)}`;

    const headerHtml =
      '<div class="header"><div class="brand-wrapper"><img src="' + window.location.origin + '/logo-icon.png" class="brand-logo" alt="Hetal Trading Co. Logo" /><div><div class="brand-title">Customer Invoice Report</div><div class="meta-date">Generated on: ' + new Date().toLocaleString('en-IN') + '</div></div></div>' +
      '<div class="company-info"><strong>Hetal Trading Co.</strong><br/>Paints &bull; Water Tanks &bull; Hardware</div></div>';

    const footerHtml =
      '<div style="margin-top:20px;padding-top:10px;border-top:1px solid #e5e7eb;text-align:center;font-size:10px;color:#9ca3af;font-weight:600;">Hetal Trading Co. \u00b7 Paints \u2022 Water Tanks \u2022 Hardware \u00b7 Generated on ' + new Date().toLocaleString('en-IN') + '</div>';

    const reportHtml =
      '<!DOCTYPE html><html><head><meta charset="utf-8"/>' +
      '<title>' + docTitle + '</title>' +
      '<style>' +
      '* { box-sizing:border-box;margin:0;padding:0; }' +
      '@page { size: A4 portrait; margin: 0; }' +
      'html, body { font-family:Arial,Helvetica,sans-serif;color:#111;background:#fff;padding:12mm 14mm;font-size:11px;margin:0;height:auto !important;min-height:0 !important;-webkit-print-color-adjust: exact; print-color-adjust: exact; }' +
      '.header { display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #e5e7eb;padding-bottom:12px;margin-bottom:16px; }' +
      '.brand-wrapper { display:flex;align-items:center;gap:12px; }' +
      '.brand-logo { height:44px;width:44px;object-fit:contain;border-radius:8px;background:#fff;border:1px solid #e5e7eb;padding:2px; }' +
      '.brand-title { font-size:20px;font-weight:900;text-transform:uppercase;color:#111;line-height:1.1; }' +
      '.meta-date { font-size:11px;color:#666;margin-top:2px; }' +
      '.company-info { text-align:right;font-size:11px;color:#555; }' +
      '.summary-grid { display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:16px; }' +
      '.summary-box { background:#f9fafb;border:1px solid #e5e7eb;border-radius:8px;padding:10px 12px; }' +
      '.summary-label { font-size:9px;font-weight:800;text-transform:uppercase;color:#888;display:block;margin-bottom:2px;letter-spacing:0.5px; }' +
      '.summary-val { font-size:13px;font-weight:800;color:#111; }' +
      '.due-box { grid-column:span 4;background:#EBF6FC;border:1px solid #BAE6FD;border-radius:8px;padding:12px 16px;display:flex;justify-content:space-between;align-items:center; }' +
      '.due-label { font-size:11px;font-weight:800;text-transform:uppercase;color:#0B2747;letter-spacing:0.5px; }' +
      '.due-val { font-size:20px;font-weight:900;color:#dc2626;font-family:monospace; }' +
      '.section-title { font-size:12px;font-weight:900;text-transform:uppercase;letter-spacing:0.5px;margin-top:16px;margin-bottom:8px;border-bottom:1px solid #e5e7eb;padding-bottom:4px;color:#111; }' +
      'table { width:100%;border-collapse:collapse;table-layout:fixed;margin-bottom:16px;font-size:10px; }' +
      'thead th { background:#f4f4f5;padding:6px 8px;font-size:9px;font-weight:700;text-transform:uppercase;color:#555;text-align:left;border-bottom:1px solid #e5e7eb; }' +
      'tbody td { padding:6px 8px;border-bottom:1px solid #f4f4f5;color:#222; }' +
      '.payment-section { margin-top:20px;border-top:2px dashed #cbd5e1;padding-top:14px;page-break-inside:avoid; }' +
      '</style></head><body>' +
      headerHtml +
      '<div class="summary-grid">' +
      '<div class="summary-box"><span class="summary-label">Customer Name</span><span class="summary-val">' + client.name + '</span>' + (client.gstNumber ? '<div style="font-size:10px;color:#475569;font-family:monospace;margin-top:2px;">GSTIN: ' + client.gstNumber + '</div>' : '') + '</div>' +
      '<div class="summary-box"><span class="summary-label">Mobile</span><span class="summary-val">' + client.mobileNumber + '</span></div>' +
      '<div class="summary-box"><span class="summary-label">Total Invoiced (Debits)</span><span class="summary-val">\u20b9' + formatAmount(totalInvoiced) + '</span></div>' +
      '<div class="summary-box"><span class="summary-label">Total Received (Credits)</span><span class="summary-val">\u20b9' + formatAmount(totalReceived) + '</span></div>' +
      '<div class="due-box"><span class="due-label">Total Due Payment</span><span class="due-val">\u20b9' + formatAmount(totalDuePayment) + '</span></div>' +
      '</div>' +
      '<div class="section-title">Debits (Invoices)</div>' +
      '<table><thead><tr><th style="width:11%;">Date</th><th style="width:9%;">Bill No</th><th style="width:24%;">Product</th><th style="width:7%;text-align:right;">Qty (m)</th><th style="width:11%;text-align:right;">Debit (₹)</th><th style="width:11%;text-align:right;">Received (₹)</th><th style="width:11%;text-align:right;">Outst. (₹)</th><th style="width:10%;text-align:center;">Days Elapsed</th><th style="width:6%;text-align:center;">Status</th></tr></thead>' +
      '<tbody>' + debitsRows + '</tbody></table>' +
      '<div class="section-title">Credits (Payments Received)</div>' +
      '<table><thead><tr><th style="width:20%;">Date</th><th style="width:15%;text-align:right;">Amount (₹)</th><th style="width:45%;">Summary Notes</th><th style="width:20%;">Recorded By</th></tr></thead>' +
      '<tbody>' + creditsRows + '</tbody></table>' +
      '<div class="payment-section">' +
      '<div class="section-title" style="margin-top:0;">Payment / Bank Transfer Details</div>' +
      paymentCardsHtml +
      '</div>' +
      footerHtml +
      '</body></html>';

    // Use a hidden iframe so printing is never blocked by browser popup blockers
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const frameDoc = iframe.contentWindow?.document;
    if (!frameDoc || !iframe.contentWindow) {
      iframe.remove();
      return;
    }

    const originalTitle = document.title;
    let hasPrinted = false;

    const cleanup = () => {
      document.title = originalTitle;
      setTimeout(() => {
        if (iframe.parentNode) {
          iframe.parentNode.removeChild(iframe);
        }
      }, 1000);
    };

    const triggerPrint = () => {
      if (hasPrinted) return;
      hasPrinted = true;
      try {
        document.title = docTitle;
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
      } catch (err) {
        console.error('Failed to print report:', err);
      } finally {
        cleanup();
      }
    };

    frameDoc.open();
    frameDoc.write(reportHtml);
    frameDoc.close();

    // Wait for images (logo / QR) to finish loading, with a safety timeout so print always opens
    const images = Array.from(frameDoc.querySelectorAll('img'));
    if (images.length === 0) {
      setTimeout(triggerPrint, 100);
    } else {
      let remaining = images.length;
      const done = () => {
        remaining -= 1;
        if (remaining <= 0) {
          setTimeout(triggerPrint, 100);
        }
      };
      images.forEach((img) => {
        if (img.complete) {
          done();
        } else {
          img.addEventListener('load', done, { once: true });
          img.addEventListener('error', done, { once: true });
        }
      });
      setTimeout(triggerPrint, 800);
    }
  };

  const renderModalBankCard = (details: BankDepartmentDetails) => {
    return (
      <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/40 flex flex-col sm:flex-row gap-4 items-center">
        <div className="w-24 h-24 flex-shrink-0 bg-white border border-zinc-200 rounded-xl p-2 flex items-center justify-center shadow-xs overflow-hidden">
          <img
            src={details.qrPath || '/HT-QR.png'}
            alt="Payment QR Code"
            className="w-full h-full object-contain"
            onError={(e) => {
              (e.target as HTMLElement).setAttribute('src', '/HT-QR.png');
            }}
          />
        </div>
        <div className="flex-1 w-full text-xs space-y-1.5">
          <div className="flex justify-between items-center border-b border-zinc-200 pb-1 mb-1">
            <h4 className="font-black uppercase tracking-wider text-xs text-[#0B2747]">Bank &amp; UPI Payment Details</h4>
            <span className="text-[10px] text-zinc-400 font-semibold uppercase">Scan QR or Pay via Bank</span>
          </div>

          <div className="space-y-1 text-zinc-700">
            <div><strong className="text-zinc-500">Bank Name:</strong> {details.bankName}</div>
            <div><strong className="text-zinc-500">Account Number:</strong> <span className="font-mono font-black text-zinc-900 bg-white px-1.5 py-0.5 rounded border border-zinc-200 text-xs">{details.accountNumber}</span></div>
            <div><strong className="text-zinc-500">IFSC Code:</strong> <span className="font-mono font-bold text-zinc-800">{details.ifscCode}</span></div>
            <div><strong className="text-zinc-500">Account Name:</strong> {details.accountName}</div>
            <div><strong className="text-zinc-500">UPI ID:</strong> <span className="font-mono font-bold text-[#1BA8E6]">{details.upiId}</span></div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="p-6 border-b border-zinc-200 bg-zinc-50 flex justify-between items-center">
          <div className="flex items-center space-x-3">
            <img src="/logo-icon.png" alt="Hetal Trading Co. Logo" className="h-10 w-10 rounded-xl border border-zinc-200 bg-white p-0.5 object-contain shadow-xs flex-shrink-0" />
            <div>
              <h2 className="text-xl font-bold text-zinc-900">
                Invoice Report • {client.name}
              </h2>
              <p className="text-xs text-zinc-500 mt-1">
                Hetal Trading Co. • Mobile: {client.mobileNumber} • Address: {client.address}{client.gstNumber ? ` • GSTIN: ${client.gstNumber}` : ''}
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-2">
            <button
              onClick={handlePrint}
              className="flex items-center space-x-1.5 px-3 py-1.5 bg-[#0B2747] hover:bg-[#1BA8E6] text-white rounded-xl text-xs font-bold transition-all shadow-sm cursor-pointer"
            >
              <FiPrinter className="h-4 w-4" />
              <span>Print Report</span>
            </button>
            <button onClick={onClose} className="p-1.5 text-zinc-400 hover:text-zinc-600 rounded-xl hover:bg-zinc-200/50 transition-colors">
              <FiX className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-zinc-50 p-4 rounded-xl border border-zinc-200/80">
              <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider block">Total Invoiced (Debits)</span>
              <span className="text-lg font-extrabold text-zinc-900 font-mono mt-0.5 block">{formatCurrency(totalInvoiced)}</span>
            </div>
            <div className="bg-zinc-50 p-4 rounded-xl border border-zinc-200/80">
              <span className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider block">Total Received (Credits)</span>
              <span className="text-lg font-extrabold text-emerald-600 font-mono mt-0.5 block">{formatCurrency(totalReceived)}</span>
            </div>
            <div className="bg-rose-50/50 p-4 rounded-xl border border-rose-100">
              <span className="text-[10px] text-rose-500 font-bold uppercase tracking-wider block">Total Due Payment</span>
              <span className="text-lg font-extrabold text-rose-700 font-mono mt-0.5 block">{formatCurrency(totalDuePayment)}</span>
            </div>
          </div>

          {/* Debits Section */}
          <div>
            <h3 className="text-base font-black text-zinc-800 uppercase tracking-wide mb-3 border-b border-zinc-200 pb-2">Debits (Invoices Issued)</h3>
            {sales.length > 0 ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[11px] table-fixed border-collapse">
                  <thead className="bg-zinc-50 text-zinc-500 font-semibold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="px-1.5 py-2 border-b border-zinc-200 w-[11%]">Date</th>
                      <th className="px-1.5 py-2 border-b border-zinc-200 w-[9%]">Bill No</th>
                      <th className="px-1.5 py-2 border-b border-zinc-200 w-[24%]">Product</th>
                      <th className="px-1.5 py-2 border-b border-zinc-200 text-right w-[7%]">Qty (m)</th>
                      <th className="px-1.5 py-2 border-b border-zinc-200 text-right w-[11%]">Debit (₹)</th>
                      <th className="px-1.5 py-2 border-b border-zinc-200 text-right w-[11%]">Received (₹)</th>
                      <th className="px-1.5 py-2 border-b border-zinc-200 text-right w-[11%]">Outst. (₹)</th>
                      <th className="px-1.5 py-2 border-b border-zinc-200 text-center w-[10%]">Days Elapsed</th>
                      <th className="px-1.5 py-2 border-b border-zinc-200 text-center w-[6%]">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {sales.map((s: any, i: number) => {
                      const effectiveReceived = Math.round(s.isPaid ? (s.amount + s.extraCharges) : (s.receivedAmount || 0));
                      const totalDebit = Math.round(s.amount + s.extraCharges);
                      const outstanding = Math.max(0, Math.round(totalDebit - effectiveReceived));
                      const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24)));
                      // Credit term limit commented out: show total days elapsed since bill creation date
                      // const limitDays = client?.maxDueDays || s.client?.maxDueDays || 30;
                      // const daysElapsed = s.isPaid ? 0 : Math.max(0, totalDays - limitDays);
                      const daysElapsed = s.isPaid ? 0 : totalDays;
                      const isOverdue = !s.isPaid && daysElapsed > 0;
                      const isBulk = s.billNumber.startsWith('BULK') || (s.product?.name || '').toLowerCase().includes('bulk');

                      return (
                        <tr key={i} className="text-zinc-800">
                          <td className="px-1.5 py-1.5">{new Date(s.date).toLocaleDateString('en-IN')}</td>
                          <td className="px-1.5 py-1.5 font-medium font-mono">{isBulk ? '-' : s.billNumber}</td>
                          <td className="px-1.5 py-1.5 truncate" title={isBulk ? 'Bulk Monthly Sale' : s.product?.name}>
                            {isBulk ? 'Bulk Monthly Sale' : s.product?.name}
                          </td>
                          <td className="px-1.5 py-1.5 text-right font-mono">{isBulk ? '-' : s.quantity}</td>
                          <td className="px-1.5 py-1.5 text-right font-medium font-mono">{formatCurrency(totalDebit)}</td>
                          <td className="px-1.5 py-1.5 text-right font-mono">{formatCurrency(effectiveReceived)}</td>
                          <td className="px-1.5 py-1.5 text-right font-medium font-mono text-rose-600">{outstanding > 0 ? formatCurrency(outstanding) : '-'}</td>
                          <td className={`px-1.5 py-1.5 text-center font-bold font-mono ${isOverdue ? 'text-rose-600' : 'text-zinc-500'}`}>
                            {isOverdue ? `${daysElapsed} day(s)` : '-'}
                          </td>
                          <td className="px-1.5 py-1.5 text-center font-bold">{s.isPaid ? 'PAID' : 'DUE'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-zinc-500 italic">No invoices found for this client.</p>
            )}
          </div>

          {/* Credits Section */}
          <div className="mb-4">
            <h3 className="text-base font-black text-zinc-800 uppercase tracking-wide mb-3 border-b border-zinc-200 pb-2">Credits (Payments Received)</h3>
            {(() => {
              const filteredLedgers = department ? ledgers.filter((l: any) => l.department === department) : ledgers;
              return filteredLedgers.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-[11px] table-fixed border-collapse">
                  <thead className="bg-zinc-50 text-zinc-500 font-semibold uppercase tracking-wider text-[10px]">
                    <tr>
                      <th className="px-1.5 py-2 border-b border-zinc-200 w-[20%]">Date</th>
                      <th className="px-1.5 py-2 border-b border-zinc-200 text-right w-[15%]">Amount (₹)</th>
                      <th className="px-1.5 py-2 border-b border-zinc-200 w-[45%]">Summary Notes</th>
                      <th className="px-1.5 py-2 border-b border-zinc-200 w-[20%]">Recorded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {filteredLedgers.map((l: any, i: number) => {
                      const isReturn = (l.summary || '').includes('[Product Return]');
                      return (
                        <tr key={i} className={`text-zinc-800 ${isReturn ? 'bg-amber-50/30' : ''}`}>
                          <td className="px-1.5 py-1.5">{new Date(l.date).toLocaleString('en-IN')}</td>
                          <td className={`px-1.5 py-1.5 text-right font-medium font-mono ${isReturn ? 'text-amber-600' : 'text-emerald-600'}`}>
                            {formatCurrency(l.amount)}
                          </td>
                          <td className="px-1.5 py-1.5 whitespace-normal break-words">
                            {isReturn && (
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[9px] font-black uppercase bg-amber-100 text-amber-800 border border-amber-200 mr-1.5">
                                Product Return
                              </span>
                            )}
                            {l.summary ? (isReturn ? l.summary.replace('[Product Return]', '').trim() : l.summary) : '-'}
                          </td>
                          <td className="px-1.5 py-1.5">{l.user?.name || l.operator?.name || 'Unknown'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              ) : (
                  <p className="text-sm text-zinc-500 italic">No payments recorded for this client.</p>
                );
              })()}
          </div>

          {/* Payment & Bank Details Section (Placed at the end of report content) */}
          <div className="pt-4 border-t-2 border-dashed border-zinc-200 bg-zinc-50/50 p-4 rounded-2xl">
            <h3 className="text-base font-black text-zinc-800 uppercase tracking-wide mb-3">
              Payment / Bank Transfer Details
            </h3>
            {renderModalBankCard(sharedBankDetails)}
          </div>
        </div>
      </div>
    </div>
  );
};

export default LedgerReportModal;

