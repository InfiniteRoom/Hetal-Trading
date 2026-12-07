import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';

export const dynamic = 'force-dynamic';

const DEFAULT_BANK_DETAILS = {
  gst: {
    bankName: 'IDBI Bank',
    accountNumber: '1089102000000213',
    ifscCode: 'IBKL0001089',
    accountName: 'Hetal Trading Co.',
    upiId: '1000240217000099.9428480067@idbi',
    qrPath: '/HT-QR.png',
  },
  expense: {
    bankName: 'IDBI Bank',
    accountNumber: '1089102000000213',
    ifscCode: 'IBKL0001089',
    accountName: 'Hetal Trading Co.',
    upiId: '1000240217000099.9428480067@idbi',
    qrPath: '/HT-QR.png',
  },
};

let isTableInitialized = true;

async function ensureBankTableExists() {
  if (isTableInitialized) return;
  try {
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "BankDetails" (
        "id" INTEGER PRIMARY KEY DEFAULT 1,
        "gst_bank_name" TEXT DEFAULT 'IDBI Bank',
        "gst_account_number" TEXT DEFAULT '1089102000000213',
        "gst_ifsc_code" TEXT DEFAULT 'IBKL0001089',
        "gst_account_name" TEXT DEFAULT 'Hetal Trading Co.',
        "gst_upi_id" TEXT DEFAULT '1000240217000099.9428480067@idbi',
        "gst_qr_path" TEXT DEFAULT '/HT-QR.png',
        "expense_bank_name" TEXT DEFAULT 'IDBI Bank',
        "expense_account_number" TEXT DEFAULT '1089102000000213',
        "expense_ifsc_code" TEXT DEFAULT 'IBKL0001089',
        "expense_account_name" TEXT DEFAULT 'Hetal Trading Co.',
        "expense_upi_id" TEXT DEFAULT '1000240217000099.9428480067@idbi',
        "expense_qr_path" TEXT DEFAULT '/HT-QR.png',
        "updated_at" TIMESTAMP WITH TIME ZONE DEFAULT NOW()
      );
    `);

    await prisma.$executeRawUnsafe(`
      INSERT INTO "BankDetails" (
        id, gst_bank_name, gst_account_number, gst_ifsc_code, gst_account_name, gst_upi_id, gst_qr_path,
        expense_bank_name, expense_account_number, expense_ifsc_code, expense_account_name, expense_upi_id, expense_qr_path
      ) VALUES (
        1, 'IDBI Bank', '1089102000000213', 'IBKL0001089', 'Hetal Trading Co.', '1000240217000099.9428480067@idbi', '/HT-QR.png',
        'IDBI Bank', '1089102000000213', 'IBKL0001089', 'Hetal Trading Co.', '1000240217000099.9428480067@idbi', '/HT-QR.png'
      ) ON CONFLICT (id) DO NOTHING;
    `);

    isTableInitialized = true;
  } catch (err) {
    console.warn('BankDetails table init note:', err);
  }
}

function formatBankRow(row: any) {
  if (!row) return DEFAULT_BANK_DETAILS;
  return {
    gst: {
      bankName: row.gst_bank_name || row.gstBankName || DEFAULT_BANK_DETAILS.gst.bankName,
      accountNumber: row.gst_account_number || row.gstAccountNumber || DEFAULT_BANK_DETAILS.gst.accountNumber,
      ifscCode: row.gst_ifsc_code || row.gstIfscCode || DEFAULT_BANK_DETAILS.gst.ifscCode,
      accountName: row.gst_account_name || row.gstAccountName || DEFAULT_BANK_DETAILS.gst.accountName,
      upiId: row.gst_upi_id || row.gstUpiId || DEFAULT_BANK_DETAILS.gst.upiId,
      qrPath: row.gst_qr_path || row.gstQrPath || DEFAULT_BANK_DETAILS.gst.qrPath,
    },
    expense: {
      bankName: row.expense_bank_name || row.expenseBankName || DEFAULT_BANK_DETAILS.expense.bankName,
      accountNumber: row.expense_account_number || row.expenseAccountNumber || DEFAULT_BANK_DETAILS.expense.accountNumber,
      ifscCode: row.expense_ifsc_code || row.expenseIfscCode || DEFAULT_BANK_DETAILS.expense.ifscCode,
      accountName: row.expense_account_name || row.expenseAccountName || DEFAULT_BANK_DETAILS.expense.accountName,
      upiId: row.expense_upi_id || row.expenseUpiId || DEFAULT_BANK_DETAILS.expense.upiId,
      qrPath: row.expense_qr_path || row.expenseQrPath || DEFAULT_BANK_DETAILS.expense.qrPath,
    },
  };
}

export async function GET(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    await ensureBankTableExists();

    const db = prisma as any;
    let row: any = null;

    if (db.bankDetails) {
      try {
        row = await db.bankDetails.findUnique({ where: { id: 1 } });
      } catch (e) {
        row = null;
      }
    }

    if (!row) {
      const rows = await prisma.$queryRawUnsafe<any[]>('SELECT * FROM "BankDetails" WHERE id = 1 LIMIT 1');
      if (rows && rows.length > 0) {
        row = rows[0];
      }
    }

    return NextResponse.json(formatBankRow(row));
  } catch (error: any) {
    console.error('Error fetching bank details:', error);
    return NextResponse.json(DEFAULT_BANK_DETAILS);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (currentUser.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Forbidden: Only admins can edit universal bank details' }, { status: 403 });
    }

    await ensureBankTableExists();

    const body = await req.json();
    const { gst, expense } = body;

    const gstBankName = gst?.bankName || DEFAULT_BANK_DETAILS.gst.bankName;
    const gstAccountNumber = gst?.accountNumber || DEFAULT_BANK_DETAILS.gst.accountNumber;
    const gstIfscCode = gst?.ifscCode || DEFAULT_BANK_DETAILS.gst.ifscCode;
    const gstAccountName = gst?.accountName || DEFAULT_BANK_DETAILS.gst.accountName;
    const gstUpiId = gst?.upiId || DEFAULT_BANK_DETAILS.gst.upiId;
    const gstQrPath = gst?.qrPath || DEFAULT_BANK_DETAILS.gst.qrPath;

    const expenseBankName = expense?.bankName || DEFAULT_BANK_DETAILS.expense.bankName;
    const expenseAccountNumber = expense?.accountNumber || DEFAULT_BANK_DETAILS.expense.accountNumber;
    const expenseIfscCode = expense?.ifscCode || DEFAULT_BANK_DETAILS.expense.ifscCode;
    const expenseAccountName = expense?.accountName || DEFAULT_BANK_DETAILS.expense.accountName;
    const expenseUpiId = expense?.upiId || DEFAULT_BANK_DETAILS.expense.upiId;
    const expenseQrPath = expense?.qrPath || DEFAULT_BANK_DETAILS.expense.qrPath;

    const db = prisma as any;
    let updated: any = null;

    if (db.bankDetails) {
      try {
        updated = await db.bankDetails.upsert({
          where: { id: 1 },
          update: {
            gstBankName,
            gstAccountNumber,
            gstIfscCode,
            gstAccountName,
            gstUpiId,
            gstQrPath,
            expenseBankName,
            expenseAccountNumber,
            expenseIfscCode,
            expenseAccountName,
            expenseUpiId,
            expenseQrPath,
          },
          create: {
            id: 1,
            gstBankName,
            gstAccountNumber,
            gstIfscCode,
            gstAccountName,
            gstUpiId,
            gstQrPath,
            expenseBankName,
            expenseAccountNumber,
            expenseIfscCode,
            expenseAccountName,
            expenseUpiId,
            expenseQrPath,
          },
        });
      } catch (e) {
        updated = null;
      }
    }

    if (!updated) {
      await prisma.$executeRawUnsafe(
        `INSERT INTO "BankDetails" (
          id, gst_bank_name, gst_account_number, gst_ifsc_code, gst_account_name, gst_upi_id, gst_qr_path,
          expense_bank_name, expense_account_number, expense_ifsc_code, expense_account_name, expense_upi_id, expense_qr_path, updated_at
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, NOW())
        ON CONFLICT (id) DO UPDATE SET
          gst_bank_name = EXCLUDED.gst_bank_name,
          gst_account_number = EXCLUDED.gst_account_number,
          gst_ifsc_code = EXCLUDED.gst_ifsc_code,
          gst_account_name = EXCLUDED.gst_account_name,
          gst_upi_id = EXCLUDED.gst_upi_id,
          gst_qr_path = EXCLUDED.gst_qr_path,
          expense_bank_name = EXCLUDED.expense_bank_name,
          expense_account_number = EXCLUDED.expense_account_number,
          expense_ifsc_code = EXCLUDED.expense_ifsc_code,
          expense_account_name = EXCLUDED.expense_account_name,
          expense_upi_id = EXCLUDED.expense_upi_id,
          expense_qr_path = EXCLUDED.expense_qr_path,
          updated_at = NOW()`,
        1, gstBankName, gstAccountNumber, gstIfscCode, gstAccountName, gstUpiId, gstQrPath,
        expenseBankName, expenseAccountNumber, expenseIfscCode, expenseAccountName, expenseUpiId, expenseQrPath
      );
    }

    try {
      if (db.auditLog) {
        await db.auditLog.create({
          data: {
            userId: currentUser.id,
            action: 'UPDATE_BANK_DETAILS',
            meta: { gst: { gstBankName, gstAccountNumber }, expense: { expenseBankName, expenseAccountNumber } },
          },
        });
      }
    } catch (auditErr) {
      // Ignore audit log error if table not ready
    }

    const responseData = {
      gst: {
        bankName: gstBankName,
        accountNumber: gstAccountNumber,
        ifscCode: gstIfscCode,
        accountName: gstAccountName,
        upiId: gstUpiId,
        qrPath: gstQrPath,
      },
      expense: {
        bankName: expenseBankName,
        accountNumber: expenseAccountNumber,
        ifscCode: expenseIfscCode,
        accountName: expenseAccountName,
        upiId: expenseUpiId,
        qrPath: expenseQrPath,
      },
    };

    return NextResponse.json(responseData);
  } catch (error: any) {
    console.error('Error updating bank details:', error);
    return NextResponse.json({ error: error.message || 'Failed to update bank details' }, { status: 500 });
  }
}
