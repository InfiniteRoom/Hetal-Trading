import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';
import { Role } from '@prisma/client';
import { syncClientPayments } from '@/lib/paymentSync';
import { parseDateAsNoonUtc } from '@/lib/dateUtils';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Restrict to ADMIN and ACCOUNTANT
    if (
      currentUser.role !== Role.ADMIN &&
      currentUser.role !== Role.ACCOUNTANT
    ) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const { clientId, amount, date, summary, targetBillNumber } = await req.json();
    const department = 'GST';
    const paymentAmount = Number(amount);

    if (!clientId || isNaN(paymentAmount) || paymentAmount <= 0) {
      return NextResponse.json(
        { error: 'Valid Client ID and positive payment amount are required' },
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

    // Build filter for unpaid bills (Target specific bill if selected, or default FIFO oldest bill first)
    const unpaidSalesWhere: any = {
      clientId: Number(clientId),
      isPaid: false,
    };

    if (targetBillNumber && targetBillNumber !== 'ALL' && targetBillNumber !== 'OLDEST') {
      unpaidSalesWhere.billNumber = targetBillNumber;
    } else {
      unpaidSalesWhere.product = {
        productFrom: department,
      };
    }

    // Fetch unpaid bills ordered by date asc (oldest first)
    const unpaidSales = await prisma.sales.findMany({
      where: unpaidSalesWhere,
      orderBy: {
        date: 'asc',
      },
    });

    // Run in a transaction
    const transactionResult = await prisma.$transaction(async (tx) => {
      let remainingPayment = paymentAmount;
      const allocatedNotes: string[] = [];
      const seenBillNums = new Set<string>();

      for (const sale of unpaidSales) {
        const saleTotal = sale.amount + sale.extraCharges;
        const alreadyPaid = (sale as any).receivedAmount || 0;
        const remainingDue = Math.max(0, saleTotal - alreadyPaid);

        if (remainingDue <= 0) continue;

        const billNum = (sale as any).billNumber;

        if (remainingPayment >= remainingDue) {
          remainingPayment -= remainingDue;
          if (billNum && !seenBillNums.has(billNum)) {
            allocatedNotes.push(`Cleared #${billNum}`);
            seenBillNums.add(billNum);
          }
        } else {
          if (billNum && !seenBillNums.has(billNum)) {
            allocatedNotes.push(`Reduced #${billNum} (by ₹${remainingPayment})`);
            seenBillNums.add(billNum);
          }
          remainingPayment = 0;
        }

        if (remainingPayment <= 0) {
          break;
        }
      }

      const generatedSummary = allocatedNotes.length > 0
        ? `${summary ? summary + ' | ' : ''}${allocatedNotes.join(', ')}`
        : summary || 'Recorded Payment Received';

      // Create Ledger record of type CREDIT
      const ledgerEntry = await (tx as any).ledger.create({
        data: {
          type: 'CREDIT',
          clientId: Number(clientId),
          amount: paymentAmount,
          department,
          date: date ? parseDateAsNoonUtc(date) : new Date(),
          summary: generatedSummary,
          createdBy: currentUser.id,
        },
      });

      // Record Audit Log inside the transaction
      await tx.auditLog.create({
        data: {
          userId: currentUser.id,
          action: 'RECORD_CLIENT_PAYMENT',
          meta: {
            clientId: Number(clientId),
            clientName: client.name,
            paymentAmount,
            date: date ? parseDateAsNoonUtc(date) : new Date(),
            summary: summary || '',
          },
        },
      });

      return { ledgerEntry, remainingPayment };
    }, { maxWait: 10000, timeout: 30000 });

    // Trigger full FIFO payment sync across all sales for this client
    await syncClientPayments(Number(clientId));

    return NextResponse.json({
      message: 'Payment allocated successfully',
      allocatedAmount: paymentAmount,
      remainingUnallocated: transactionResult.remainingPayment,
    });
  } catch (error: any) {
    console.error('Record payment error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to allocate client payment' },
      { status: 500 }
    );
  }
}
