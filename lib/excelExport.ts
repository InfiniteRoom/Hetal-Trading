import ExcelJS from 'exceljs';
import { formatDate } from './dateUtils';

/**
 * Downloads an ExcelJS workbook in the browser.
 */
async function saveWorkbook(workbook: ExcelJS.Workbook, filename: string) {
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = window.URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  window.URL.revokeObjectURL(url);
}

/**
 * Configures print setup so Excel scales all columns to fit on 1 page width when printed.
 */
function configureWorksheetPrintSetup(worksheet: ExcelJS.Worksheet) {
  worksheet.pageSetup = {
    orientation: 'landscape',
    paperSize: 9, // A4
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0, // Fits all columns horizontally on 1 page width, rows flow naturally vertically
    margins: {
      left: 0.25,
      right: 0.25,
      top: 0.4,
      bottom: 0.4,
      header: 0.2,
      footer: 0.2,
    },
    horizontalCentered: true,
  };
}

/**
 * Auto-fits column widths based on maximum content length with minimum and maximum width bounds.
 */
function autoFitColumns(
  worksheet: ExcelJS.Worksheet,
  minWidths: { [key: number]: number } = {},
  maxWidths: { [key: number]: number } = {},
  startRow: number = 4
) {
  worksheet.columns.forEach((column, colIndex) => {
    let maxLen = 0;
    column.eachCell?.({ includeEmpty: true }, (cell) => {
      if (Number(cell.row) < startRow) return;
      const val = cell.value;
      let len = 0;
      if (val !== null && val !== undefined) {
        if (typeof val === 'object' && 'text' in val) {
          len = String(val.text).length;
        } else {
          len = String(val).length;
        }
      }
      if (len > maxLen) maxLen = len;
    });

    const colNum = colIndex + 1;
    const minW = minWidths[colNum] || 14;
    const maxW = maxWidths[colNum] || 36;
    let calcW = Math.max(maxLen + 4, minW);
    if (calcW > maxW) calcW = maxW;

    column.width = calcW;
  });
}

/**
 * Common cell border style
 */
const thinBorder: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'E2E8F0' } },
  left: { style: 'thin', color: { argb: 'E2E8F0' } },
  bottom: { style: 'thin', color: { argb: 'E2E8F0' } },
  right: { style: 'thin', color: { argb: 'E2E8F0' } },
};

/**
 * 1. Overall Dues Report Excel Exporter
 */
export async function exportOverallDuesReportExcel(
  exportRows: Array<{
    'Customer Name': string;
    'Mobile Number': string;
    'Address': string;
    'Outstanding Bills': number | string;
    'Total Due Payment (₹)': number | string;
    'Allowed Terms Limit': string;
    'Credit Status': string;
  }>,
  filename: string
) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Overall Dues Report');
  configureWorksheetPrintSetup(worksheet);

  // Title Banner
  const titleRow = worksheet.addRow(['HETAL TRADING CO. — CUSTOMER ACCOUNTS OVERALL DUES REPORT']);
  worksheet.mergeCells(1, 1, 1, 7);
  titleRow.height = 36;
  const titleCell = titleRow.getCell(1);
  titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1E1B4B' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };

  // Subtitle / Date
  const dateRow = worksheet.addRow([`Report Generated On: ${new Date().toLocaleString()}`]);
  worksheet.mergeCells(2, 1, 2, 7);
  dateRow.height = 22;
  const dateCell = dateRow.getCell(1);
  dateCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: '475569' } };
  dateCell.alignment = { vertical: 'middle', horizontal: 'center' };

  worksheet.addRow([]); // Blank row

  // Table Headers
  const headers = [
    'Customer Name',
    'Mobile Number',
    'Address',
    'Outstanding Bills',
    'Total Due Payment (₹)',
    // 'Allowed Terms Limit',
    'Credit Status',
  ];

  const headerRow = worksheet.addRow(headers);
  headerRow.height = 28;

  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '312E81' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder;
  });

  // Data Rows
  exportRows.forEach((row) => {
    const isTotalRow = row['Customer Name'] === 'TOTAL';
    const addedRow = worksheet.addRow([
      row['Customer Name'],
      row['Mobile Number'],
      row['Address'],
      row['Outstanding Bills'],
      row['Total Due Payment (₹)'],
      row['Allowed Terms Limit'],
      row['Credit Status'],
    ]);

    addedRow.height = isTotalRow ? 26 : 24;

    addedRow.eachCell((cell, colNumber) => {
      cell.border = thinBorder;
      cell.alignment = { vertical: 'middle', wrapText: true };

      if (isTotalRow) {
        cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '1E1B4B' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E0E7FF' } };
        cell.border = {
          top: { style: 'thin', color: { argb: '312E81' } },
          bottom: { style: 'double', color: { argb: '312E81' } },
          left: thinBorder.left,
          right: thinBorder.right,
        };
      }

      // Format currency columns (5, 6, 7)
      if ([5, 6, 7].includes(colNumber)) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        if (typeof cell.value === 'number') {
          cell.numFmt = '₹#,##0.00';
        }
      }

      // Format numeric column (4)
      if (colNumber === 4) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }

      // Format credit status column (9)
      if (colNumber === 9 && !isTotalRow) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        const status = String(cell.value).toUpperCase();
        if (status === 'OVERDUE') {
          cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '991B1B' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FEE2E2' } };
        } else if (status === 'DUE') {
          cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '9A3412' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEDD5' } };
        } else if (status === 'CLEARED') {
          cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '166534' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'DCFCE7' } };
        }
      }
    });
  });

  autoFitColumns(
    worksheet,
    {
      1: 24, // Customer Name
      2: 16, // Mobile
      3: 28, // Address
      4: 16, // Outstanding Bills
      5: 18, // GST Due
      6: 18, // Expense Due
      7: 20, // Total Due
      8: 18, // Terms Limit
      9: 14, // Status
    },
    {
      3: 32, // Max width for address column to keep print width compact
    }
  );

  await saveWorkbook(workbook, filename);
}

/**
 * 2. Client Ledger Report Excel Exporter
 */
export async function exportLedgerReportExcel(
  client: any,
  totalInvoiced: number,
  totalReceived: number,
  accountSummaryDue: number,
  clientSales: any[],
  filteredClientLedgers: any[],
  deptPrefix: string,
  filename: string
) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Invoice Report');
  configureWorksheetPrintSetup(worksheet);

  // Title Banner
  const titleText = `HETAL TRADING CO. — ${deptPrefix.trim() ? deptPrefix.trim() + ' ' : ''}CUSTOMER ACCOUNT STATEMENT & INVOICE REPORT`;
  const titleRow = worksheet.addRow([titleText]);
  worksheet.mergeCells(1, 1, 1, 11);
  titleRow.height = 36;
  const titleCell = titleRow.getCell(1);
  titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1E1B4B' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };

  worksheet.addRow([]); // Blank row

  // Account Summary Card Header
  const summaryHeaderRow = worksheet.addRow(['ACCOUNT SUMMARY']);
  worksheet.mergeCells(3, 1, 3, 4);
  summaryHeaderRow.height = 24;
  summaryHeaderRow.getCell(1).font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'FFFFFF' } };
  summaryHeaderRow.getCell(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '3730A3' } };
  summaryHeaderRow.getCell(1).alignment = { vertical: 'middle', horizontal: 'left' };

  const summaryItems = [
    ['Customer Name', client.name],
    ['Mobile Number', client.mobileNumber],
    ['Total Invoiced (Debits)', totalInvoiced],
    ['Total Received (Credits)', totalReceived],
    ['Total Due Payment', accountSummaryDue],
    ['Report Generated On', new Date().toLocaleString()],
  ];

  summaryItems.forEach(([label, val]) => {
    const row = worksheet.addRow([label, val]);
    row.height = 22;
    const cellA = row.getCell(1);
    const cellB = row.getCell(2);

    cellA.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '334155' } };
    cellA.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F8FAFC' } };
    cellA.border = thinBorder;
    cellB.border = thinBorder;

    if (typeof val === 'number') {
      cellB.numFmt = '₹#,##0.00';
      cellB.alignment = { vertical: 'middle', horizontal: 'left' };
      if (label === 'Total Due Payment') {
        cellB.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'DC2626' } };
        cellB.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FEE2E2' } };
      } else {
        cellB.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '0F172A' } };
      }
    } else {
      cellB.font = { name: 'Calibri', size: 11, color: { argb: '0F172A' } };
    }
  });

  worksheet.addRow([]); // Blank row
  worksheet.addRow([]); // Blank row

  // Debits Section Header
  const debitsHeaderRow = worksheet.addRow(['DEBITS (INVOICES)']);
  worksheet.mergeCells(12, 1, 12, 11);
  debitsHeaderRow.height = 28;
  const debitsHeaderCell = debitsHeaderRow.getCell(1);
  debitsHeaderCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFF' } };
  debitsHeaderCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1E293B' } };
  debitsHeaderCell.alignment = { vertical: 'middle', horizontal: 'left' };

  // Debits Column Headers
  const debitsCols = [
    'Date',
    'Bill Number',
    'Product',
    'Quantity (meter)',
    'Base Amount (₹)',
    'Shipping Charges (₹)',
    'Total Debit (₹)',
    'Received (₹)',
    'Outstanding (₹)',
    'Days Elapsed',
    'Status',
  ];

  const debitColsRow = worksheet.addRow(debitsCols);
  debitColsRow.height = 26;
  debitColsRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '475569' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder;
  });

  if (clientSales.length > 0) {
    clientSales.forEach((s) => {
      const totalDays = Math.max(0, Math.floor((new Date().getTime() - new Date(s.date).getTime()) / (1000 * 60 * 60 * 24)));
      // Credit term limit commented out: show total days elapsed since bill creation date
      // const limitDays = client?.maxDueDays || s.client?.maxDueDays || 30;
      // const days = s.isPaid ? 0 : Math.max(0, totalDays - limitDays);
      const days = s.isPaid ? 0 : totalDays;
      const effectiveReceived = s.isPaid ? (s.amount + s.extraCharges) : (s.receivedAmount || 0);
      const totalDebit = s.amount + s.extraCharges;
      const outstanding = Math.max(0, totalDebit - effectiveReceived);

      const dRow = worksheet.addRow([
        formatDate(s.date),
        s.billNumber,
        s.product?.name || '',
        s.quantity,
        s.amount,
        s.extraCharges,
        totalDebit,
        effectiveReceived,
        outstanding,
        days,
        s.isPaid ? 'PAID' : 'DUE',
      ]);
      dRow.height = 22;

      dRow.eachCell((cell, colIndex) => {
        cell.border = thinBorder;
        cell.alignment = { vertical: 'middle', wrapText: true };

        // Numbers & Currency
        if ([4, 5, 6, 7, 8, 9].includes(colIndex)) {
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          if (typeof cell.value === 'number') {
            cell.numFmt = '₹#,##0.00';
          }
        }

        // Days elapsed
        if (colIndex === 10) {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          if (typeof cell.value === 'number' && cell.value > 0) {
            cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'DC2626' } };
          }
        }

        // Status
        if (colIndex === 11) {
          cell.alignment = { vertical: 'middle', horizontal: 'center' };
          if (s.isPaid) {
            cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '166534' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'DCFCE7' } };
          } else {
            cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '991B1B' } };
            cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FEE2E2' } };
          }
        }
      });
    });
  } else {
    const emptyRow = worksheet.addRow(['No Debits Found']);
    worksheet.mergeCells(emptyRow.number, 1, emptyRow.number, 11);
    emptyRow.getCell(1).alignment = { horizontal: 'center' };
  }

  worksheet.addRow([]); // Blank row
  worksheet.addRow([]); // Blank row

  // Credits Section Header
  const creditsHeaderRow = worksheet.addRow(['CREDITS (PAYMENTS RECEIVED)']);
  worksheet.mergeCells(worksheet.lastRow!.number, 1, worksheet.lastRow!.number, 5);
  creditsHeaderRow.height = 28;
  const creditsHeaderCell = creditsHeaderRow.getCell(1);
  creditsHeaderCell.font = { name: 'Calibri', size: 13, bold: true, color: { argb: 'FFFFFF' } };
  creditsHeaderCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '047857' } };
  creditsHeaderCell.alignment = { vertical: 'middle', horizontal: 'left' };

  // Credits Column Headers
  const creditsCols = ['Date', 'Time', 'Amount (₹)', 'Summary / Notes', 'Recorded By'];
  const creditColsRow = worksheet.addRow(creditsCols);
  creditColsRow.height = 26;
  creditColsRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '059669' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder;
  });

  if (filteredClientLedgers.length > 0) {
    filteredClientLedgers.forEach((l) => {
      const cRow = worksheet.addRow([
        formatDate(l.date),
        new Date(l.date).toLocaleTimeString(),
        l.amount,
        l.summary || '-',
        l.user?.name || l.operator?.name || 'Unknown',
      ]);
      cRow.height = 22;

      cRow.eachCell((cell, colIndex) => {
        cell.border = thinBorder;
        cell.alignment = { vertical: 'middle', wrapText: true };

        if (colIndex === 3) {
          cell.alignment = { vertical: 'middle', horizontal: 'right' };
          cell.numFmt = '₹#,##0.00';
          cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '047857' } };
        }
      });
    });
  } else {
    const emptyRow = worksheet.addRow(['No Credits Found']);
    worksheet.mergeCells(emptyRow.number, 1, emptyRow.number, 5);
    emptyRow.getCell(1).alignment = { horizontal: 'center' };
  }

  autoFitColumns(
    worksheet,
    {
      1: 18,
      2: 16,
      3: 22,
      4: 25,
      5: 18,
      6: 16,
      7: 16,
      8: 16,
      9: 16,
      10: 14,
      11: 12,
    },
    {
      3: 28, // Product
      4: 30, // Summary
    }
  );

  await saveWorkbook(workbook, filename);
}

/**
 * 3. Client Statement Excel Exporter
 */
export async function exportStatementExcel(
  client: any,
  exportData: Array<{
    'Date': string;
    'Bill Number': string;
    'Product': string;
    'HSN Code': string;
    'Company': string;
    'Quantity': number;
    'Unit': string;
    'Amount (₹)': number;
    'Shipping Charges (₹)': number;
    'Total Invoice (₹)': number;
    'Days Outstanding': number;
    'Allowed Term (Days)': number;
    'Payment Status': string;
  }>,
  filename: string
) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Statement');
  configureWorksheetPrintSetup(worksheet);

  // Title Banner
  const titleRow = worksheet.addRow([`HETAL TRADING CO. — CLIENT ACCOUNT STATEMENT - ${client.name.toUpperCase()}`]);
  worksheet.mergeCells(1, 1, 1, 13);
  titleRow.height = 36;
  const titleCell = titleRow.getCell(1);
  titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1E1B4B' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };

  worksheet.addRow([]); // Blank row

  const headers = [
    'Date',
    'Bill Number',
    'Product',
    'HSN Code',
    'Company',
    'Quantity',
    'Unit',
    'Amount (₹)',
    'Shipping Charges (₹)',
    'Total Invoice (₹)',
    'Days Outstanding',
    'Allowed Term (Days)',
    'Payment Status',
  ];

  const headerRow = worksheet.addRow(headers);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '312E81' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder;
  });

  exportData.forEach((row) => {
    const addedRow = worksheet.addRow([
      row['Date'],
      row['Bill Number'],
      row['Product'],
      row['HSN Code'],
      row['Company'],
      row['Quantity'],
      row['Unit'],
      row['Amount (₹)'],
      row['Shipping Charges (₹)'],
      row['Total Invoice (₹)'],
      row['Days Outstanding'],
      row['Allowed Term (Days)'],
      row['Payment Status'],
    ]);
    addedRow.height = 22;

    addedRow.eachCell((cell, colIndex) => {
      cell.border = thinBorder;
      cell.alignment = { vertical: 'middle', wrapText: true };

      if ([8, 9, 10].includes(colIndex)) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        if (typeof cell.value === 'number') {
          cell.numFmt = '₹#,##0.00';
        }
      }

      if ([6, 11, 12].includes(colIndex)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }

      if (colIndex === 13) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
        if (row['Payment Status'] === 'PAID') {
          cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '166534' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'DCFCE7' } };
        } else {
          cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '991B1B' } };
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FEE2E2' } };
        }
      }
    });
  });

  autoFitColumns(
    worksheet,
    {
      1: 14,
      2: 16,
      3: 24,
      4: 14,
      5: 14,
      6: 12,
      7: 10,
      8: 16,
      9: 16,
      10: 18,
      11: 16,
      12: 16,
      13: 14,
    },
    {
      3: 28, // Product max width
    }
  );

  await saveWorkbook(workbook, filename);
}

/**
 * 4. Invoice Summary Modal Excel Exporter
 */
export async function exportInvoiceModalExcel(
  billNumber: string,
  client: any,
  items: any[],
  subtotal: number,
  totalExtra: number,
  grandTotal: number,
  totalReceived: number,
  totalDue: number,
  department: string,
  filename: string
) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Invoice Summary');
  configureWorksheetPrintSetup(worksheet);

  // Title Banner
  const titleRow = worksheet.addRow([`HETAL TRADING CO. — INVOICE #${billNumber}`]);
  worksheet.mergeCells(1, 1, 1, 12);
  titleRow.height = 36;
  const titleCell = titleRow.getCell(1);
  titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1E1B4B' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };

  worksheet.addRow([]);

  // Customer Info Banner
  const infoRow1 = worksheet.addRow(['Customer Name:', client.name, '', 'Mobile:', client.mobileNumber]);
  const infoRow2 = worksheet.addRow(['Address:', client.address || '-', '', 'Invoice Date:', items[0] ? formatDate(items[0].date) : '-']);
  infoRow1.height = 22;
  infoRow2.height = 22;

  infoRow1.getCell(1).font = { bold: true };
  infoRow1.getCell(4).font = { bold: true };
  infoRow2.getCell(1).font = { bold: true };
  infoRow2.getCell(4).font = { bold: true };

  worksheet.addRow([]); // Blank row

  // Table Headers
  const headers = [
    'Date',
    'Bill Number',
    'Customer Name',
    'Mobile',
    'Address',
    'Product Name',
    'HSN Code',
    'Quantity',
    'Unit',
    'Rate (₹)',
    'Shipping Charges (₹)',
    'Total Amount (₹)',
  ];

  const headerRow = worksheet.addRow(headers);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '312E81' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = thinBorder;
  });

  items.forEach((item) => {
    const itemTotal = (item.amount || (item.quantity * item.product.purchasePrice)) + item.extraCharges;
    const addedRow = worksheet.addRow([
      formatDate(item.date),
      billNumber,
      client.name,
      client.mobileNumber,
      client.address || '-',
      item.product.name,
      item.product.hsn_code || '-',
      item.quantity,
      item.product.unit,
      Math.round(item.product.purchasePrice),
      Math.round(item.extraCharges),
      Math.round(itemTotal),
    ]);
    addedRow.height = 22;

    addedRow.eachCell((cell, colIndex) => {
      cell.border = thinBorder;
      cell.alignment = { vertical: 'middle', wrapText: true };

      if ([11, 12, 13].includes(colIndex)) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        if (typeof cell.value === 'number') {
          cell.numFmt = '₹#,##0';
        }
      }
      if ([9, 10].includes(colIndex)) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });
  });

  worksheet.addRow([]); // Blank row

  // Totals Summary Block
  const summaryRows = [
    ['Subtotal (₹)', Math.round(subtotal)],
    ['Total Shipping Charges (₹)', Math.round(totalExtra)],
    ['Grand Total (₹)', Math.round(grandTotal)],
    ['Received Amount (₹)', Math.round(totalReceived)],
    ['Remaining Due (₹)', Math.round(totalDue)],
  ];

  summaryRows.forEach(([label, val]) => {
    const row = worksheet.addRow(['', '', '', '', '', '', '', '', '', '', '', label, val]);
    row.height = 24;

    const cellLabel = row.getCell(12);
    const cellVal = row.getCell(13);

    cellLabel.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '1E1B4B' } };
    cellLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F1F5F9' } };
    cellLabel.border = thinBorder;

    cellVal.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '0F172A' } };
    cellVal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'F1F5F9' } };
    cellVal.numFmt = '₹#,##0';
    cellVal.border = thinBorder;
    cellVal.alignment = { vertical: 'middle', horizontal: 'right' };

    if (label === 'Grand Total (₹)') {
      cellLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E0E7FF' } };
      cellVal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E0E7FF' } };
      cellVal.font = { name: 'Calibri', size: 12, bold: true, color: { argb: '312E81' } };
    }
    if (label === 'Remaining Due (₹)') {
      if ((val as number) > 0) {
        cellLabel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FEE2E2' } };
        cellVal.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FEE2E2' } };
        cellVal.font = { name: 'Calibri', size: 12, bold: true, color: { argb: 'DC2626' } };
      }
    }
  });

  autoFitColumns(
    worksheet,
    {
      1: 12,
      2: 14,
      3: 20,
      4: 14,
      5: 25,
      6: 12,
      7: 22,
      8: 14,
      9: 10,
      10: 8,
      11: 12,
      12: 20,
      13: 18,
    },
    {
      5: 28, // Address
      7: 26, // Product
    }
  );

  await saveWorkbook(workbook, filename);
}

/**
 * Exports Customer Accounts Dues table to Excel.
 */
export async function exportCustomerDuesToExcel(
  summaryList: Array<{
    client: any;
    pendingCount: number;
    gstDue?: number;
    expenseDue?: number;
    totalDue: number;
    hasOverdue: boolean;
  }>,
  _departmentFilter: string = 'ALL',
  filename: string = `Customer_Due_Payment_Data_${new Date().toISOString().slice(0, 10)}.xlsx`
) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Customer Dues Report');

  configureWorksheetPrintSetup(worksheet);

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'E2E8F0' } },
    left: { style: 'thin', color: { argb: 'E2E8F0' } },
    bottom: { style: 'thin', color: { argb: 'E2E8F0' } },
    right: { style: 'thin', color: { argb: 'E2E8F0' } },
  };

  // Header Banner
  const titleRow = worksheet.addRow(['HETAL TRADING CO. — CUSTOMER ACCOUNTS DUES REPORT']);
  titleRow.height = 36;
  worksheet.mergeCells('A1:G1');
  const titleCell = titleRow.getCell(1);
  titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1E1B4B' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };

  // Subtitle Metadata
  const subRow = worksheet.addRow([
    `Total Customers: ${summaryList.length}  |  Generated On: ${new Date().toLocaleString('en-IN')}`,
  ]);
  subRow.height = 20;
  worksheet.mergeCells('A2:G2');
  const subCell = subRow.getCell(1);
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: '475569' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'center' };

  worksheet.addRow([]); // Blank line

  // Column Headers
  const headers = [
    'S.No.',
    'Customer Name',
    'Mobile Number',
    'Outstanding Bills',
    'Total Due Payment (₹)',
    // 'Allowed Terms Limit',
    'Credit Status',
  ];
  const headerRow = worksheet.addRow(headers);
  headerRow.height = 26;

  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '312E81' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = thinBorder;
  });

  headerRow.getCell(2).alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.getCell(5).alignment = { vertical: 'middle', horizontal: 'right' };

  let totalOverallDueSum = 0;
  let totalBillsCountSum = 0;

  // Data Rows
  summaryList.forEach((item, index) => {
    totalOverallDueSum += item.totalDue;
    totalBillsCountSum += item.pendingCount;

    const statusStr = item.pendingCount === 0 ? 'CLEAR' : item.hasOverdue ? 'OVERDUE' : 'DUE';

    const row = worksheet.addRow([
      index + 1,
      item.client.name,
      item.client.mobileNumber || '-',
      item.pendingCount,
      item.totalDue,
      // `${item.client.maxDueDays || 30} Days`,
      statusStr,
    ]);
    row.height = 20;

    const isEven = index % 2 === 0;
    const bgHex = isEven ? 'FFFFFF' : 'F8FAFC';

    row.eachCell((cell, colIndex) => {
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10, color: { argb: '0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgHex } };

      if (colIndex === 1 || colIndex === 3 || colIndex === 4 || colIndex === 8 || colIndex === 9) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (colIndex === 2) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: '0F172A' } };
      } else if ([5, 6, 7].includes(colIndex)) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = '₹#,##0';
        cell.font = { name: 'Calibri', size: 10, bold: true, color: colIndex === 7 ? { argb: '1E1B4B' } : { argb: '334155' } };
      }

      if (colIndex === 9) {
        cell.font = { name: 'Calibri', size: 10, bold: true };
        if (statusStr === 'CLEAR') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'D1FAE5' } };
          cell.font.color = { argb: '065F46' };
        } else if (statusStr === 'OVERDUE') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE4E6' } };
          cell.font.color = { argb: '9F1239' };
        } else {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FEF3C7' } };
          cell.font.color = { argb: '92400E' };
        }
      }
    });
  });

  // Summary Row
  worksheet.addRow([]);
  const summaryRow = worksheet.addRow([
    '',
    'TOTAL OVERALL DUES',
    '',
    totalBillsCountSum,
    totalOverallDueSum,
    '',
    '',
  ]);
  summaryRow.height = 24;

  summaryRow.eachCell((cell, colIndex) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E0E7FF' } };
    cell.border = thinBorder;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '1E1B4B' } };

    if (colIndex === 2) {
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    } else if (colIndex === 4) {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    } else if (colIndex === 5) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.numFmt = '₹#,##0';
    }
  });

  autoFitColumns(
    worksheet,
    {
      1: 6,
      2: 32,
      3: 15,
      4: 16,
      5: 18,
      6: 18,
      7: 22,
      8: 18,
      9: 14,
    },
    {
      1: 8,
      2: 50,
    },
    4
  );

  await saveWorkbook(workbook, filename);
}


/**
 * 6. Exports Product Specifications & Inventory Catalog to Excel.
 */
export async function exportProductsToExcel(
  products: Array<{
    id: number;
    name: string;
    hsnCode: string;
    purchasePrice: number;
    sellingPrice?: number;
    gstRate?: number;
    unit?: string;
    productFrom?: string;
    inventory: number;
  }>,
  _departmentFilter: string = 'ALL',
  filename: string = `Products_Catalog_${new Date().toISOString().slice(0, 10)}.xlsx`
) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Products Catalog');

  configureWorksheetPrintSetup(worksheet);

  const thinBorder: Partial<ExcelJS.Borders> = {
    top: { style: 'thin', color: { argb: 'E2E8F0' } },
    left: { style: 'thin', color: { argb: 'E2E8F0' } },
    bottom: { style: 'thin', color: { argb: 'E2E8F0' } },
    right: { style: 'thin', color: { argb: 'E2E8F0' } },
  };

  // Title Banner
  const titleRow = worksheet.addRow(['HETAL TRADING CO. — PRODUCT INVENTORY & SPECIFICATIONS CATALOG']);
  titleRow.height = 36;
  worksheet.mergeCells('A1:J1');
  const titleCell = titleRow.getCell(1);
  titleCell.font = { name: 'Calibri', size: 16, bold: true, color: { argb: 'FFFFFF' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '1E1B4B' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'center' };

  // Subtitle Metadata
  const subRow = worksheet.addRow([
    `Total Products: ${products.length}  |  Generated On: ${new Date().toLocaleString('en-IN')}`,
  ]);
  subRow.height = 20;
  worksheet.mergeCells('A2:J2');
  const subCell = subRow.getCell(1);
  subCell.font = { name: 'Calibri', size: 10, italic: true, color: { argb: '475569' } };
  subCell.alignment = { vertical: 'middle', horizontal: 'center' };

  worksheet.addRow([]); // Blank line

  // Column Headers
  const headers = [
    'S.No.',
    'HSN Code',
    'Product Name',
    'Purchase Price (₹)',
    'Selling Price (₹)',
    'GST Rate (%)',
    'Stock Quantity',
    'Unit',
    'Total Asset Value (₹)',
    'Stock Status',
  ];
  const headerRow = worksheet.addRow(headers);
  headerRow.height = 26;

  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: '312E81' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center' };
    cell.border = thinBorder;
  });

  headerRow.getCell(3).alignment = { vertical: 'middle', horizontal: 'left' };
  headerRow.getCell(5).alignment = { vertical: 'middle', horizontal: 'right' };
  headerRow.getCell(6).alignment = { vertical: 'middle', horizontal: 'right' };
  headerRow.getCell(10).alignment = { vertical: 'middle', horizontal: 'right' };

  let totalQtySum = 0;
  let totalAssetValueSum = 0;

  // Data Rows
  products.forEach((p, index) => {
    const qty = p.inventory || 0;
    const pPrice = p.purchasePrice || 0;
    const sPrice = p.sellingPrice || 0;
    const assetValue = qty * pPrice;

    totalQtySum += qty;
    totalAssetValueSum += assetValue;

    const statusStr = qty <= 0 ? 'OUT OF STOCK' : qty < 10 ? 'LOW STOCK' : 'IN STOCK';

    const row = worksheet.addRow([
      index + 1,
      p.hsnCode,
      p.name,
      pPrice,
      sPrice,
      `${p.gstRate || 18}%`,
      qty,
      p.unit || 'mtr',
      assetValue,
      statusStr,
    ]);
    row.height = 20;

    const isEven = index % 2 === 0;
    const bgHex = isEven ? 'FFFFFF' : 'F8FAFC';

    row.eachCell((cell, colIndex) => {
      cell.border = thinBorder;
      cell.font = { name: 'Calibri', size: 10, color: { argb: '0F172A' } };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: bgHex } };

      if (colIndex === 1 || colIndex === 2 || colIndex === 4 || colIndex === 7 || colIndex === 8 || colIndex === 9 || colIndex === 11) {
        cell.alignment = { vertical: 'middle', horizontal: 'center' };
      } else if (colIndex === 3) {
        cell.alignment = { vertical: 'middle', horizontal: 'left' };
        cell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: '0F172A' } };
      } else if ([5, 6, 10].includes(colIndex)) {
        cell.alignment = { vertical: 'middle', horizontal: 'right' };
        cell.numFmt = '₹#,##0.00';
        cell.font = { name: 'Calibri', size: 10, bold: true, color: colIndex === 10 ? { argb: '1E1B4B' } : { argb: '334155' } };
      }

      if (colIndex === 11) {
        cell.font = { name: 'Calibri', size: 10, bold: true };
        if (statusStr === 'IN STOCK') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'D1FAE5' } };
          cell.font.color = { argb: '065F46' };
        } else if (statusStr === 'LOW STOCK') {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FEF3C7' } };
          cell.font.color = { argb: '92400E' };
        } else {
          cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE4E6' } };
          cell.font.color = { argb: '9F1239' };
        }
      }
    });
  });

  // Summary Row
  worksheet.addRow([]);
  const summaryRow = worksheet.addRow([
    '',
    '',
    'TOTAL PRODUCTS SUMMARY',
    `${products.length} Products`,
    '',
    '',
    totalQtySum,
    '',
    totalAssetValueSum,
    '',
  ]);
  summaryRow.height = 24;

  summaryRow.eachCell((cell, colIndex) => {
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'E0E7FF' } };
    cell.border = thinBorder;
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: '1E1B4B' } };

    if (colIndex === 3) {
      cell.alignment = { vertical: 'middle', horizontal: 'left' };
    } else if (colIndex === 4 || colIndex === 7) {
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
    } else if (colIndex === 9) {
      cell.alignment = { vertical: 'middle', horizontal: 'right' };
      cell.numFmt = '₹#,##0.00';
    }
  });

  autoFitColumns(
    worksheet,
    {
      1: 6,
      2: 16,
      3: 32,
      4: 14,
      5: 18,
      6: 18,
      7: 14,
      8: 16,
      9: 10,
      10: 22,
      11: 16,
    },
    {
      1: 8,
      3: 50,
    },
    4
  );

  await saveWorkbook(workbook, filename);
}
