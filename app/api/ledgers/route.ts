import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';
import { Role } from '@prisma/client';
import { syncClientPayments } from '@/lib/paymentSync';
import { parseDateAsNoonUtc } from '@/lib/dateUtils';

export const dynamic = 'force-dynamic';

// GET list of ledger records
export async function GET(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Accessible by ADMIN and ACCOUNTANT
    if (
      currentUser.role !== Role.ADMIN &&
      currentUser.role !== Role.ACCOUNTANT
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const clientIdParam = searchParams.get('clientId');

    const filter: any = {};
    if (clientIdParam) {
      filter.clientId = Number(clientIdParam);
    }



    const ledgers = await (prisma as any).ledger.findMany({
      where: filter,
      include: {
        client: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
      },
      orderBy: { date: 'desc' },
    });

    return NextResponse.json(ledgers);
  } catch (error: any) {
    console.error('Fetch ledgers error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch ledger logs', details: error.message },
      { status: 500 }
    );
  }
}

// POST create manual ledger entry (CREDIT/DEBIT)
export async function POST(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ACCOUNTANT) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { type, clientId, amount, date, summary } = await req.json();
    const department = 'GST';
    const ledgerAmount = Math.round(Number(amount));

    if (!type || !clientId || isNaN(ledgerAmount) || ledgerAmount <= 0) {
      return NextResponse.json(
        { error: 'Transaction type, valid Client ID, and positive amount are required' },
        { status: 400 }
      );
    }

    if (type !== 'CREDIT' && type !== 'DEBIT') {
      return NextResponse.json(
        { error: 'Type must be either CREDIT or DEBIT' },
        { status: 400 }
      );
    }

    // Verify client exists
    const client = await prisma.client.findUnique({
      where: { id: Number(clientId) },
    });
    if (!client) {
      return NextResponse.json({ error: 'Client not found' }, { status: 404 });
    }

    // Perform database transaction
    const result = await prisma.$transaction(async (tx) => {
      // 1. Create Ledger record
      const ledgerEntry = await (tx as any).ledger.create({
        data: {
          type,
          clientId: Number(clientId),
          amount: ledgerAmount,
          department,
          date: date ? parseDateAsNoonUtc(date) : new Date(),
          summary: summary || '',
          createdBy: currentUser.id,
        },
        include: {
          client: true,
        },
      });

      let updatedSalesCount = 0;

      // 2. If it's a CREDIT (payment received from client), allocate to unpaid sales
      if (type === 'CREDIT') {
        const unpaidSales = await tx.sales.findMany({
          where: {
            clientId: Number(clientId),
            isPaid: false,
            product: {
              productFrom: department,
            },
          },
          orderBy: {
            date: 'asc',
          },
        });

        let remainingPayment = ledgerAmount;

        for (const sale of unpaidSales) {
          const saleTotal = sale.amount + sale.extraCharges;
          const alreadyPaid = (sale as any).receivedAmount || 0;
          const remainingDue = Math.max(0, saleTotal - alreadyPaid);

          if (remainingDue <= 0) {
            await tx.sales.update({
              where: { id: sale.id },
              data: { isPaid: true },
            });
            continue;
          }

          if (remainingPayment >= remainingDue) {
            await tx.sales.update({
              where: { id: sale.id },
              data: {
                receivedAmount: saleTotal,
                isPaid: true,
              } as any,
            });
            updatedSalesCount++;
            remainingPayment -= remainingDue;
          } else {
            await tx.sales.update({
              where: { id: sale.id },
              data: {
                receivedAmount: alreadyPaid + remainingPayment,
                isPaid: false,
              } as any,
            });
            updatedSalesCount++;
            remainingPayment = 0;
          }

          if (remainingPayment <= 0) {
            break;
          }
        }
      }

      // 3. Create Audit Log
      await tx.auditLog.create({
        data: {
          userId: currentUser.id,
          action: type === 'CREDIT' ? 'LEDGER_RECORD_CREDIT' : 'LEDGER_RECORD_DEBIT',
          meta: {
            ledgerId: ledgerEntry.id,
            clientId: Number(clientId),
            clientName: client.name,
            amount: ledgerAmount,
            date: date ? parseDateAsNoonUtc(date) : new Date(),
            summary: summary || '',
            allocatedSalesCount: updatedSalesCount,
          },
        },
      });

      return ledgerEntry;
    }, { maxWait: 10000, timeout: 30000 });

    // Sync client payments to update invoice allocations consistently
    await syncClientPayments(Number(clientId));

    return NextResponse.json({
      message: 'Ledger entry recorded successfully',
      ledger: result,
    });
  } catch (error: any) {
    console.error('Create ledger error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to record ledger entry' },
      { status: 500 }
    );
  }
}

// PUT update ledger entry (edit payment log)
export async function PUT(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (
      currentUser.role !== Role.ADMIN &&
      currentUser.role !== Role.ACCOUNTANT
    ) {
      return NextResponse.json({ error: 'Forbidden: Admin or Accountant access required' }, { status: 403 });
    }

    const { id, amount, date, summary } = await req.json();
    const department = 'GST';
    const ledgerId = Number(id);
    const ledgerAmount = Math.round(Number(amount));

    if (!ledgerId || isNaN(ledgerId)) {
      return NextResponse.json({ error: 'Valid ledger ID required' }, { status: 400 });
    }

    const existingLedger = await prisma.ledger.findUnique({
      where: { id: ledgerId },
    });

    if (!existingLedger) {
      return NextResponse.json({ error: 'Ledger entry not found' }, { status: 404 });
    }

    const updateData: any = {};
    if (!isNaN(ledgerAmount) && ledgerAmount > 0) {
      updateData.amount = ledgerAmount;
    }
    if (date) {
      updateData.date = parseDateAsNoonUtc(date);
    }
    if (summary !== undefined) {
      updateData.summary = summary;
    }
    if (department) {
      updateData.department = department;
    }

    const updatedLedger = await prisma.ledger.update({
      where: { id: ledgerId },
      data: updateData,
    });

    // Re-sync client payments across all sales automatically
    if (existingLedger.clientId) {
      await syncClientPayments(existingLedger.clientId);
    }

    // Create Audit Log
    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'LEDGER_UPDATE_SUCCESS',
        meta: {
          ledgerId: updatedLedger.id,
          clientId: existingLedger.clientId,
          oldAmount: existingLedger.amount,
          newAmount: updatedLedger.amount,
        },
      },
    });

    return NextResponse.json(updatedLedger);
  } catch (error: any) {
    console.error('Update ledger error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update ledger entry' },
      { status: 500 }
    );
  }
}

// DELETE ledger entry (delete payment log)
export async function DELETE(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (currentUser.role !== Role.ADMIN) {
      return NextResponse.json({ error: 'Forbidden: Only Administrators can delete payment logs' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const idParam = searchParams.get('id');
    const ledgerId = Number(idParam);

    if (!ledgerId || isNaN(ledgerId)) {
      return NextResponse.json({ error: 'Valid ledger ID required' }, { status: 400 });
    }

    const existingLedger = await prisma.ledger.findUnique({
      where: { id: ledgerId },
    });

    if (!existingLedger) {
      return NextResponse.json({ error: 'Ledger entry not found' }, { status: 404 });
    }

    await prisma.ledger.delete({
      where: { id: ledgerId },
    });

    // Re-sync client payments across all sales automatically
    if (existingLedger.clientId) {
      await syncClientPayments(existingLedger.clientId);
    }

    // Create Audit Log
    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'LEDGER_DELETE_SUCCESS',
        meta: {
          ledgerId,
          clientId: existingLedger.clientId,
          amount: existingLedger.amount,
        },
      },
    });

    return NextResponse.json({ message: 'Ledger entry deleted successfully' });
  } catch (error: any) {
    console.error('Delete ledger error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete ledger entry' },
      { status: 500 }
    );
  }
}
