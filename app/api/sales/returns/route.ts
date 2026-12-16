import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';
import { Role, Department } from '@prisma/client';
import { syncClientPayments } from '@/lib/paymentSync';
import { parseDateAsNoonUtc } from '@/lib/dateUtils';

export const dynamic = 'force-dynamic';

// GET list of sales returns
export async function GET(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const startDateParam = searchParams.get('startDate');
    const endDateParam = searchParams.get('endDate');
    const departmentParam = searchParams.get('department');
    const clientIdParam = searchParams.get('clientId');

    const filter: any = {};

    if (departmentParam === 'GST') {
      filter.department = Department.GST;
    }

    if (clientIdParam) {
      filter.clientId = Number(clientIdParam);
    }

    if (startDateParam || endDateParam) {
      filter.date = {};
      if (startDateParam) {
        filter.date.gte = new Date(startDateParam);
      }
      if (endDateParam) {
        const end = new Date(endDateParam);
        end.setHours(23, 59, 59, 999);
        filter.date.lte = end;
      }
    }

    const returns = await prisma.salesReturn.findMany({
      where: filter,
      include: {
        client: true,
        items: {
          include: {
            product: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            role: true,
          },
        },
        ledger: true,
      },
      orderBy: { date: 'desc' },
    });

    return NextResponse.json(returns);
  } catch (error: any) {
    console.error('Fetch sales returns error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch sales returns', details: error.message },
      { status: 500 }
    );
  }
}

// POST create sales return (Restock products + Credit Client Ledger)
export async function POST(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Restrict sales return creation strictly to ADMIN and ACCOUNTANT
    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ACCOUNTANT) {
      return NextResponse.json(
        { error: 'Forbidden: Only Admins or Accountants can record sales returns' },
        { status: 403 }
      );
    }

    const {
      returnBillNumber,
      originalBillNumber,
      clientId,
      date,
      items,
      extraCharges = 0,
      extraGstRate = 18,
    } = await req.json();
    const department = 'GST';

    if (!returnBillNumber || !clientId || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: 'Return bill number, customer ID, and at least one returned product item are required' },
        { status: 400 }
      );
    }

    // Verify client exists
    const client = await prisma.client.findUnique({
      where: { id: Number(clientId) },
    });
    if (!client) {
      return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
    }

    // Check if returnBillNumber already exists
    const existingReturn = await prisma.salesReturn.findFirst({
      where: { returnBillNumber },
    });
    if (existingReturn) {
      return NextResponse.json(
        { error: `Return bill number '${returnBillNumber}' already exists. Please use a unique return bill number.` },
        { status: 400 }
      );
    }

    // Pre-fetch and validate products
    const validatedItems: Array<{
      productId: number;
      productName: string;
      unit: string;
      qty: number;
      rate: number;
      gstRate: number;
      rawTotal: number;
      discPercent: number;
      discAmount: number;
      itemTotal: number;
    }> = [];

    for (const item of items) {
      const { productId, quantity, sellingPrice, discountPercent, discount } = item;
      const qtyVal = Number(quantity);

      if (!productId || isNaN(qtyVal) || qtyVal <= 0) {
        return NextResponse.json(
          { error: 'Invalid product selection or quantity value in return rows' },
          { status: 400 }
        );
      }

      const product = await prisma.product.findUnique({
        where: { id: Number(productId) },
      });

      if (!product) {
        return NextResponse.json(
          { error: `Product with ID ${productId} not found` },
          { status: 404 }
        );
      }

      const rate = sellingPrice !== undefined && sellingPrice !== null && !isNaN(Number(sellingPrice))
        ? Number(sellingPrice)
        : (product.sellingPrice || product.purchasePrice || 0);

      const baseAmount = rate * qtyVal;
      const gstRate = product.gstRate || 18;
      const rawTotal = baseAmount + baseAmount * (gstRate / 100);

      let discPercent = 0;
      if (discountPercent !== undefined && discountPercent !== null && !isNaN(Number(discountPercent))) {
        discPercent = Number(discountPercent);
      } else if (discount && rawTotal > 0) {
        discPercent = (Number(discount) / rawTotal) * 100;
      }
      const discAmount = rawTotal * (discPercent / 100);
      const itemTotal = Math.max(0, rawTotal - discAmount);

      validatedItems.push({
        productId: product.id,
        productName: product.name,
        unit: product.unit || 'mtr',
        qty: qtyVal,
        rate,
        gstRate,
        rawTotal: Number(rawTotal.toFixed(2)),
        discPercent: Number(discPercent.toFixed(2)),
        discAmount: Number(discAmount.toFixed(2)),
        itemTotal: Number(itemTotal.toFixed(2)),
      });
    }

    // Subtotal and Extra charges calculation
    const subtotal = validatedItems.reduce((acc, it) => acc + it.itemTotal, 0);
    const extraBase = Number(extraCharges) || 0;
    const extraGst = extraBase * ((Number(extraGstRate) || 0) / 100);
    const totalExtra = extraBase + extraGst;
    const grandTotal = Math.round(subtotal + totalExtra);

    const returnDate = date ? parseDateAsNoonUtc(date) : new Date();

    // Consolidate inventory increments by productId (return increases stock)
    const qtyMap = new Map<number, number>();
    for (const item of validatedItems) {
      qtyMap.set(item.productId, (qtyMap.get(item.productId) || 0) + item.qty);
    }

    // Summary description for ledger
    const itemSummary = validatedItems
      .map((it) => `${it.qty} ${it.unit} ${it.productName}`)
      .join(', ');
    const ledgerSummary = `[Product Return] Note: ${returnBillNumber}${
      originalBillNumber ? ` (Ref: ${originalBillNumber})` : ''
    } - ${itemSummary}`;

    // Execute transaction: restock product + create Ledger credit + create SalesReturn & items
    const result = await prisma.$transaction(
      async (tx) => {
        // 1. Restock inventory (increment stock for each returned item)
        await Promise.all(
          Array.from(qtyMap.entries()).map(([pId, qty]) =>
            tx.product.update({
              where: { id: pId },
              data: { inventory: { increment: qty } },
            })
          )
        );

        // 2. Create Ledger CREDIT entry to reduce customer's outstanding balance
        const ledgerEntry = await tx.ledger.create({
          data: {
            type: 'CREDIT',
            clientId: Number(clientId),
            department: Department.GST,
            amount: grandTotal,
            date: returnDate,
            summary: ledgerSummary,
            createdBy: currentUser.id,
          },
        });

        // 3. Create SalesReturn header and items
        const salesReturn = await tx.salesReturn.create({
          data: {
            returnBillNumber,
            originalBillNumber: originalBillNumber?.trim() || null,
            date: returnDate,
            clientId: Number(clientId),
            department: Department.GST,
            subtotal: Number(subtotal.toFixed(2)),
            extraCharges: Number(totalExtra.toFixed(2)),
            extraGstRate: Number(extraGstRate) || 18,
            totalAmount: grandTotal,
            createdBy: currentUser.id,
            ledgerId: ledgerEntry.id,
            items: {
              create: validatedItems.map((it) => ({
                productId: it.productId,
                quantity: it.qty,
                sellingPrice: it.rate,
                gstRate: it.gstRate,
                discountPercent: it.discPercent,
                discountAmount: it.discAmount,
                rawTotal: it.rawTotal,
                totalAmount: it.itemTotal,
              })),
            },
          },
          include: {
            client: true,
            items: {
              include: {
                product: true,
              },
            },
            ledger: true,
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                role: true,
              },
            },
          },
        });

        // 4. Create Audit Log
        await tx.auditLog.create({
          data: {
            userId: currentUser.id,
            action: 'CREATE_SALES_RETURN_SUCCESS',
            meta: {
              salesReturnId: salesReturn.id,
              returnBillNumber,
              originalBillNumber: originalBillNumber || null,
              clientId: Number(clientId),
              totalAmount: grandTotal,
              itemsCount: validatedItems.length,
            },
          },
        });

        return salesReturn;
      },
      { maxWait: 10000, timeout: 30000 }
    );

    // Sync client payments so the credit reduces outstanding dues across invoices
    await syncClientPayments(Number(clientId));

    return NextResponse.json(result, { status: 201 });
  } catch (error: any) {
    console.error('Create sales return error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to process sales return' },
      { status: 500 }
    );
  }
}

// DELETE sales return (Void return, reverse stock increment, remove ledger credit)
export async function DELETE(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ACCOUNTANT) {
      return NextResponse.json(
        { error: 'Forbidden: Only Admins or Accountants can delete sales returns' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const idParam = searchParams.get('id');
    const returnId = Number(idParam);

    if (!returnId || isNaN(returnId)) {
      return NextResponse.json({ error: 'Valid sales return ID required' }, { status: 400 });
    }

    const salesReturn = await prisma.salesReturn.findUnique({
      where: { id: returnId },
      include: {
        items: true,
      },
    });

    if (!salesReturn) {
      return NextResponse.json({ error: 'Sales return not found' }, { status: 404 });
    }

    const clientId = salesReturn.clientId;

    await prisma.$transaction(
      async (tx) => {
        // Reverse inventory (decrement stock by the returned quantities)
        for (const item of salesReturn.items) {
          await tx.product.update({
            where: { id: item.productId },
            data: { inventory: { decrement: item.quantity } },
          });
        }

        // Delete associated ledger entry if linked
        if (salesReturn.ledgerId) {
          await tx.ledger.deleteMany({
            where: { id: salesReturn.ledgerId },
          });
        }

        // Delete sales return (cascades to items)
        await tx.salesReturn.delete({
          where: { id: returnId },
        });

        // Audit Log
        await tx.auditLog.create({
          data: {
            userId: currentUser.id,
            action: 'DELETE_SALES_RETURN_SUCCESS',
            meta: {
              salesReturnId: returnId,
              returnBillNumber: salesReturn.returnBillNumber,
              clientId,
            },
          },
        });
      },
      { maxWait: 10000, timeout: 30000 }
    );

    // Re-sync client payments
    await syncClientPayments(clientId);

    return NextResponse.json({ message: 'Sales return deleted successfully' });
  } catch (error: any) {
    console.error('Delete sales return error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete sales return' },
      { status: 500 }
    );
  }
}

