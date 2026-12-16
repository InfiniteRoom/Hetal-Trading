import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';
import { Role, Department } from '@prisma/client';
import { syncClientPayments } from '@/lib/paymentSync';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ACCOUNTANT) {
      return NextResponse.json(
        { error: 'Forbidden: Only authorized roles can record bulk monthly entries' },
        { status: 403 }
      );
    }

    const { clientId, month, totalAmount, receivedAmount } = await req.json();
    const department = 'GST';

    const parsedClientId = Number(clientId);
    const parsedTotalAmount = Math.round(Number(totalAmount));
    const parsedReceivedAmount = receivedAmount ? Math.round(Number(receivedAmount)) : 0;

    if (!parsedClientId || isNaN(parsedClientId)) {
      return NextResponse.json({ error: 'Valid Client ID is required' }, { status: 400 });
    }

    if (!month) {
      return NextResponse.json({ error: 'Month of sale is required' }, { status: 400 });
    }

    if (isNaN(parsedTotalAmount) || parsedTotalAmount <= 0) {
      return NextResponse.json({ error: 'Total amount of month sale must be greater than 0' }, { status: 400 });
    }

    // Bulk entry uses standard GST department

    // Check client exists
    const client = await prisma.client.findUnique({
      where: { id: parsedClientId },
    });
    if (!client) {
      return NextResponse.json({ error: 'Client not found' }, { status: 404 });
    }

    // Find or create dedicated bulk product spec for this department
    const serialCode = `BULK-${department}`;
    let product = await prisma.product.findFirst({
      where: { hsnCode: serialCode },
    });

    if (!product) {
      product = await prisma.product.create({
        data: {
          hsnCode: serialCode,
          name: `Bulk Monthly Entry`,
          purchasePrice: 0,
          sellingPrice: 0,
          productFrom: department as Department,
          unit: 'lot',
          inventory: 99999,
        },
      });
    }

    const dateObj = new Date(`${month}-01T00:00:00.000Z`);
    // Ensure billNumber is globally unique per client and per entry
    const baseBillNumber = `BULK-${month.replace('-', '')}-${department}-C${parsedClientId}`;
    let billNumber = baseBillNumber;
    let counter = 1;
    while (await prisma.sales.findFirst({ where: { billNumber } })) {
      counter++;
      billNumber = `${baseBillNumber}-${counter}`;
    }
    const isPaid = parsedReceivedAmount >= parsedTotalAmount;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Create Sales Record
      const sale = await tx.sales.create({
        data: {
          date: dateObj,
          billNumber,
          productId: product.id,
          clientId: parsedClientId,
          quantity: 1,
          amount: parsedTotalAmount,
          extraCharges: 0,
          createdBy: currentUser.id,
          isPaid,
          receivedAmount: Math.min(parsedReceivedAmount, parsedTotalAmount),
        },
        include: {
          client: true,
          product: true,
        },
      });

      // 2. If received amount > 0, create CREDIT Ledger entry
      let ledgerEntry = null;
      if (parsedReceivedAmount > 0) {
        const roleStr = currentUser.role === Role.ADMIN ? 'admin' : currentUser.role.toLowerCase();
        ledgerEntry = await (tx as any).ledger.create({
          data: {
            type: 'CREDIT',
            clientId: parsedClientId,
            department: department as Department,
            amount: parsedReceivedAmount,
            date: dateObj,
            summary: `mark as paid by ${roleStr} | Bill #${billNumber} (Bulk Monthly Payment for ${month})`,
            createdBy: currentUser.id,
          },
        });
      }

      // 3. Audit Log
      await tx.auditLog.create({
        data: {
          userId: currentUser.id,
          action: 'BULK_MONTHLY_ENTRY_CREATED',
          meta: {
            clientId: parsedClientId,
            clientName: client.name,
            month,
            totalAmount: parsedTotalAmount,
            receivedAmount: parsedReceivedAmount,
            department,
            billNumber,
          },
        },
      });

      return { sale, ledgerEntry };
    }, { maxWait: 10000, timeout: 30000 });

    // Auto-sync payment allocations across all bills for this client
    await syncClientPayments(parsedClientId);

    return NextResponse.json({
      message: 'Bulk monthly entry recorded successfully',
      data: result,
    });
  } catch (error: any) {
    console.error('Bulk entry error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to record bulk entry' },
      { status: 500 }
    );
  }
}

export async function PUT(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ACCOUNTANT) {
      return NextResponse.json(
        { error: 'Forbidden: Only authorized roles can modify bulk monthly entries' },
        { status: 403 }
      );
    }

    const { saleId, originalBillNumber, clientId, month, totalAmount, receivedAmount } = await req.json();
    const department = 'GST';

    const parsedSaleId = saleId ? Number(saleId) : null;
    const parsedClientId = Number(clientId);
    const parsedTotalAmount = Math.round(Number(totalAmount));
    const parsedReceivedAmount = receivedAmount ? Math.round(Number(receivedAmount)) : 0;

    if (!originalBillNumber && !parsedSaleId) {
      return NextResponse.json({ error: 'Original Bill Number or Sale ID is required for editing bulk entry' }, { status: 400 });
    }

    if (!parsedClientId || isNaN(parsedClientId)) {
      return NextResponse.json({ error: 'Valid Client ID is required' }, { status: 400 });
    }

    if (!month) {
      return NextResponse.json({ error: 'Month of sale is required' }, { status: 400 });
    }

    if (isNaN(parsedTotalAmount) || parsedTotalAmount <= 0) {
      return NextResponse.json({ error: 'Total amount of month sale must be greater than 0' }, { status: 400 });
    }

    // Bulk entry uses standard GST department

    // Check client exists
    const client = await prisma.client.findUnique({
      where: { id: parsedClientId },
    });
    if (!client) {
      return NextResponse.json({ error: 'Client not found' }, { status: 404 });
    }

    // Find or create dedicated bulk product spec for this department
    const serialCode = `BULK-${department}`;
    let product = await prisma.product.findFirst({
      where: { hsnCode: serialCode },
    });

    if (!product) {
      product = await prisma.product.create({
        data: {
          hsnCode: serialCode,
          name: `Bulk Monthly Entry`,
          purchasePrice: 0,
          sellingPrice: 0,
          productFrom: department as Department,
          unit: 'lot',
          inventory: 99999,
        },
      });
    }

    const dateObj = new Date(`${month}-01T00:00:00.000Z`);
    const isPaid = parsedReceivedAmount >= parsedTotalAmount;

    await prisma.$transaction(async (tx) => {
      // 1. Find the specific bulk sale for this client
      let mainSale = null;
      if (parsedSaleId) {
        mainSale = await tx.sales.findUnique({
          where: { id: parsedSaleId },
        });
      }
      if (!mainSale && originalBillNumber) {
        mainSale = await tx.sales.findFirst({
          where: {
            billNumber: originalBillNumber,
            clientId: parsedClientId,
          },
        });
      }

      if (!mainSale) {
        throw new Error(`Bulk sale record for client #${parsedClientId} not found`);
      }

      // Generate a clean, unique bill number if not already properly formatted
      const baseBillNumber = `BULK-${month.replace('-', '')}-${department}-C${parsedClientId}`;
      let newBillNumber = baseBillNumber;
      if (mainSale.billNumber && mainSale.billNumber.startsWith(baseBillNumber)) {
        newBillNumber = mainSale.billNumber;
      } else {
        let counter = 1;
        while (await tx.sales.findFirst({ where: { billNumber: newBillNumber, id: { not: mainSale.id } } })) {
          counter++;
          newBillNumber = `${baseBillNumber}-${counter}`;
        }
      }

      // Update the main bulk sale record - NEVER delete any other sales!
      await tx.sales.update({
        where: { id: mainSale.id },
        data: {
          date: dateObj,
          billNumber: newBillNumber,
          productId: product.id,
          clientId: parsedClientId,
          quantity: 1,
          amount: parsedTotalAmount,
          extraCharges: 0,
          isPaid,
          receivedAmount: Math.min(parsedReceivedAmount, parsedTotalAmount),
        },
      });

      // 2. Update or create CREDIT Ledger entry
      const roleStr = currentUser.role === Role.ADMIN ? 'admin' : currentUser.role.toLowerCase();
      const existingLedger = await (tx as any).ledger.findFirst({
        where: {
          clientId: parsedClientId,
          type: 'CREDIT',
          OR: [
            originalBillNumber ? { summary: { contains: originalBillNumber } } : undefined,
            mainSale.billNumber ? { summary: { contains: mainSale.billNumber } } : undefined,
            { summary: { contains: newBillNumber } },
          ].filter(Boolean),
        },
      });

      if (parsedReceivedAmount > 0) {
        if (existingLedger) {
          await (tx as any).ledger.update({
            where: { id: existingLedger.id },
            data: {
              clientId: parsedClientId,
              department: department as Department,
              amount: parsedReceivedAmount,
              date: dateObj,
              summary: `mark as paid by ${roleStr} | Bill #${newBillNumber} (Bulk Monthly Payment for ${month})`,
            },
          });
        } else {
          await (tx as any).ledger.create({
            data: {
              type: 'CREDIT',
              clientId: parsedClientId,
              department: department as Department,
              amount: parsedReceivedAmount,
              date: dateObj,
              summary: `mark as paid by ${roleStr} | Bill #${newBillNumber} (Bulk Monthly Payment for ${month})`,
              createdBy: currentUser.id,
            },
          });
        }
      } else if (existingLedger) {
        await (tx as any).ledger.delete({
          where: { id: existingLedger.id },
        });
      }

      // 3. Audit Log
      await tx.auditLog.create({
        data: {
          userId: currentUser.id,
          action: 'BULK_MONTHLY_ENTRY_UPDATED',
          meta: {
            originalBillNumber,
            newBillNumber,
            clientId: parsedClientId,
            clientName: client.name,
            month,
            totalAmount: parsedTotalAmount,
            receivedAmount: parsedReceivedAmount,
            department,
          },
        },
      });
    }, { maxWait: 10000, timeout: 30000 });

    // Auto-sync payment allocations across all bills for this client
    await syncClientPayments(parsedClientId);

    return NextResponse.json({
      message: 'Bulk monthly entry updated successfully',
    });
  } catch (error: any) {
    console.error('Update bulk entry error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update bulk entry' },
      { status: 500 }
    );
  }
}
