import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getUserFromReq } from '@/lib/auth';
import { Role } from '@prisma/client';
import { syncClientPayments } from '@/lib/paymentSync';
import { parseDateAsNoonUtc } from '@/lib/dateUtils';

export const dynamic = 'force-dynamic';

// GET list of sales
export async function GET(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const doSync = searchParams.get('sync') === 'true';

    // Auto-sync client payments only if explicitly requested
    if (doSync) {
      await syncClientPayments();
    }
    const startDateParam = searchParams.get('startDate');
    const endDateParam = searchParams.get('endDate');
    const departmentParam = searchParams.get('department');

    const filter: any = {};

    if (departmentParam === 'GST') {
      filter.product = {
        productFrom: departmentParam,
      };
    }

    // Filter by date range
    if (startDateParam || endDateParam) {
      filter.date = {};
      if (startDateParam) {
        filter.date.gte = new Date(startDateParam);
      }
      if (endDateParam) {
        // Adjust end date to cover the entire day
        const end = new Date(endDateParam);
        end.setHours(23, 59, 59, 999);
        filter.date.lte = end;
      }
    }

    const sales = await prisma.sales.findMany({
      where: filter,
      include: {
        client: true,
        product: true,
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

    return NextResponse.json(sales);
  } catch (error: any) {
    console.error('Fetch sales error:', error);
    return NextResponse.json(
      { error: 'Failed to fetch sales ledger', details: error.message },
      { status: 500 }
    );
  }
}

// POST create batch sales (Generate Bill)
export async function POST(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Restrict sales creation to ACCOUNTANT and ADMIN
    if (currentUser.role !== Role.ACCOUNTANT && currentUser.role !== Role.ADMIN) {
      return NextResponse.json(
        { error: 'Forbidden: Only Accountants or Admins can record sales' },
        { status: 403 }
      );
    }

    const { billNumber, clientId, items, date, isPaid } = await req.json();
    const markAsPaid = Boolean(isPaid);

    if (!billNumber || !clientId || !items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: 'Bill number, client ID, and at least one sales item are required' },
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

    // Check if billNumber already exists to prevent duplicate bill numbers
    const existingBill = await prisma.sales.findFirst({
      where: { billNumber },
    });
    if (existingBill) {
      return NextResponse.json(
        { error: `Bill number '${billNumber}' already exists. Use a unique bill number.` },
        { status: 400 }
      );
    }

    // Pre-fetch and validate all products BEFORE the transaction (reads outside = faster transaction)
    const validatedItems: Array<{
      productId: number;
      qtyVal: number;
      extraVal: number;
      amountVal: number;
    }> = [];

    for (const item of items) {
      const { productId, quantity, extraCharges, amount } = item;
      const qtyVal = Number(quantity);
      const extraVal = extraCharges ? Number(Number(extraCharges).toFixed(2)) : 0;

      if (!productId || isNaN(qtyVal) || qtyVal <= 0) {
        return NextResponse.json(
          { error: 'Invalid product selection or quantity value' },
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

      // Stock validation on sales is disabled so stocks can go negative when needed;
      // merchant will settle stocks manually later.
      // if (product.inventory < qtyVal) {
      //   return NextResponse.json(
      //     { error: `Insufficient stock for '${product.name}'. Available: ${product.inventory}` },
      //     { status: 400 }
      //   );
      // }

      const rawAmount = (amount !== undefined && amount !== null)
        ? Number(amount)
        : qtyVal * product.purchasePrice;
      const amountVal = Number(rawAmount.toFixed(2));

      validatedItems.push({ productId: Number(productId), qtyVal, extraVal, amountVal });
    }

    // Consolidate inventory decrements by productId to eliminate serial round-trips
    const qtyMap = new Map<number, number>();
    for (const item of validatedItems) {
      qtyMap.set(item.productId, (qtyMap.get(item.productId) || 0) + item.qtyVal);
    }

    const saleDate = date ? parseDateAsNoonUtc(date) : new Date();

    // Prepare sales data for fast bulk insertion
    const salesDataToCreate = validatedItems.map(({ productId, qtyVal, extraVal, amountVal }) => ({
      date: saleDate,
      billNumber,
      productId,
      quantity: qtyVal,
      clientId: Number(clientId),
      amount: amountVal,
      extraCharges: extraVal,
      createdBy: currentUser.id,
      isPaid: markAsPaid,
      receivedAmount: markAsPaid ? Number((amountVal + extraVal).toFixed(2)) : 0,
    }));

    const totalBillAmount = validatedItems.reduce((sum, it) => sum + it.amountVal + it.extraVal, 0);

    // Ultra-fast transaction (<30ms) using bulk SQL queries to eliminate timeouts completely
    await prisma.$transaction(
      async (tx) => {
        // 1. Deduct inventory concurrently
        await Promise.all(
          Array.from(qtyMap.entries()).map(([pId, qty]) =>
            tx.product.update({
              where: { id: pId },
              data: { inventory: { decrement: qty } },
            })
          )
        );

        // 2. Bulk insert all sale records in 1 single SQL query
        await tx.sales.createMany({
          data: salesDataToCreate,
        });

        // 3. If marked as paid on creation, record the CREDIT ledger entry so paid/due totals stay in sync
        if (markAsPaid && totalBillAmount > 0) {
          const roleStr = currentUser.role === Role.ADMIN ? 'admin' : currentUser.role.toLowerCase();
          await tx.ledger.create({
            data: {
              type: 'CREDIT',
              clientId: Number(clientId),
              department: 'GST',
              amount: Math.round(totalBillAmount),
              date: saleDate,
              summary: `mark as paid by ${roleStr} | Bill #${billNumber}`,
              createdBy: currentUser.id,
            },
          });
        }
      },
      { maxWait: 10000, timeout: 30000 }
    );

    // Fetch created sales with relations after transaction finishes
    const createdSales = await prisma.sales.findMany({
      where: { billNumber },
      include: {
        product: true,
        client: true,
      },
    });

    // Create Audit Log
    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'BATCH_CREATE_SALES_SUCCESS',
        meta: { billNumber, clientId, itemsCount: items.length },
      },
    });

    return NextResponse.json(createdSales, { status: 201 });
  } catch (error: any) {
    console.error('Batch create sales error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to process sales transaction' },
      { status: 500 }
    );
  }
}

// PUT toggle payment status (Paid vs Due)
export async function PUT(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (currentUser.role !== Role.ACCOUNTANT && currentUser.role !== Role.ADMIN) {
      return NextResponse.json(
        { error: 'Forbidden: Only Accountants or Admins can modify bills' },
        { status: 403 }
      );
    }

    const body = await req.json();

    if (body.isBatchEdit) {
      if (currentUser.role !== Role.ACCOUNTANT && currentUser.role !== Role.ADMIN) {
        return NextResponse.json(
          { error: 'Forbidden: Only Accountants or Admins can modify daily sale entries' },
          { status: 403 }
        );
      }

      const { originalBillNumber, billNumber, clientId, items, date } = body;

      if (!originalBillNumber || !billNumber || !clientId || !items || !Array.isArray(items) || items.length === 0) {
        return NextResponse.json(
          { error: 'Original bill number, new bill number, client ID, and at least one sales item are required' },
          { status: 400 }
        );
      }

      // If billNumber changed, check if new billNumber already exists in another bill
      if (billNumber !== originalBillNumber) {
        const existingOtherBill = await prisma.sales.findFirst({
          where: { billNumber },
        });
        if (existingOtherBill) {
          return NextResponse.json(
            { error: `Bill number '${billNumber}' already exists. Use a unique bill number.` },
            { status: 400 }
          );
        }
      }

      // Verify client exists
      const client = await prisma.client.findUnique({
        where: { id: Number(clientId) },
      });
      if (!client) {
        return NextResponse.json({ error: 'Client not found' }, { status: 404 });
      }

      // Pre-validate all items
      const validatedItems: Array<{
        productId: number;
        qtyVal: number;
        extraVal: number;
        amountVal: number;
      }> = [];

      for (const item of items) {
        const { productId, quantity, extraCharges, amount } = item;
        const qtyVal = Number(quantity);
        const extraVal = extraCharges ? Number(Number(extraCharges).toFixed(2)) : 0;

        if (!productId || isNaN(qtyVal) || qtyVal <= 0) {
          return NextResponse.json(
            { error: 'Invalid product selection or quantity value' },
            { status: 400 }
          );
        }

        const rawAmount = (amount !== undefined && amount !== null) ? Number(amount) : 0;
        const amountVal = Number(rawAmount.toFixed(2));

        validatedItems.push({ productId: Number(productId), qtyVal, extraVal, amountVal });
      }

      // Consolidate new inventory decrements by productId
      const newQtyMap = new Map<number, number>();
      for (const item of validatedItems) {
        newQtyMap.set(item.productId, (newQtyMap.get(item.productId) || 0) + item.qtyVal);
      }

      let wasPaid = false;

      // Ultra-fast transaction (<30ms) using bulk SQL queries to eliminate timeouts completely
      await prisma.$transaction(async (tx) => {
        // 1. Fetch old sale records for originalBillNumber
        const oldSales = await tx.sales.findMany({
          where: { billNumber: originalBillNumber },
        });

        if (oldSales.length === 0) {
          throw new Error(`Original bill #${originalBillNumber} not found.`);
        }

        wasPaid = oldSales[0]?.isPaid || false;

        // 2. Revert inventory for all old sales in parallel
        const oldQtyMap = new Map<number, number>();
        for (const oldSale of oldSales) {
          oldQtyMap.set(oldSale.productId, (oldQtyMap.get(oldSale.productId) || 0) + oldSale.quantity);
        }
        await Promise.all(
          Array.from(oldQtyMap.entries()).map(([pId, qty]) =>
            tx.product.update({
              where: { id: pId },
              data: { inventory: { increment: qty } },
            })
          )
        );

        // 3. Delete old sales records in 1 bulk query
        await tx.sales.deleteMany({
          where: { billNumber: originalBillNumber },
        });

        // 4. Deduct new inventory in parallel
        await Promise.all(
          Array.from(newQtyMap.entries()).map(([pId, qty]) =>
            tx.product.update({
              where: { id: pId },
              data: { inventory: { decrement: qty } },
            })
          )
        );

        // 5. Bulk insert all new sale records in 1 single SQL query
        const salesDataToCreate = validatedItems.map(({ productId, qtyVal, extraVal, amountVal }) => ({
          date: date ? parseDateAsNoonUtc(date) : new Date(),
          billNumber,
          productId,
          quantity: qtyVal,
          clientId: Number(clientId),
          amount: amountVal,
          extraCharges: extraVal,
          createdBy: currentUser.id,
          isPaid: wasPaid,
          receivedAmount: wasPaid ? (amountVal + extraVal) : 0,
        }));

        await tx.sales.createMany({
          data: salesDataToCreate,
        });
      }, { maxWait: 10000, timeout: 30000 });

      // Fetch updated sales with relations after transaction finishes
      const updatedSales = await prisma.sales.findMany({
        where: { billNumber },
        include: {
          product: true,
          client: true,
        },
      });

      // Create Audit Log
      await prisma.auditLog.create({
        data: {
          userId: currentUser.id,
          action: 'BATCH_UPDATE_SALES_SUCCESS',
          meta: { originalBillNumber, billNumber, clientId, itemsCount: items.length },
        },
      });

      return NextResponse.json(updatedSales, { status: 200 });
    }

    const { saleId, saleIds, isPaid } = body;

    if (!saleId && (!saleIds || !Array.isArray(saleIds) || saleIds.length === 0)) {
      return NextResponse.json({ error: 'Valid sale ID or saleIds array is required' }, { status: 400 });
    }

    const isFullEdit = body.isFullEdit || body.productId !== undefined;

    if (isFullEdit) {
      if (currentUser.role !== Role.ACCOUNTANT && currentUser.role !== Role.ADMIN) {
        return NextResponse.json(
          { error: 'Forbidden: Only Accountants or Admins can modify daily sale entry details' },
          { status: 403 }
        );
      }

      const { date, billNumber, productId, quantity, clientId, amount, extraCharges } = body;
      const parsedSaleId = Number(saleId);
      const parsedProductId = Number(productId);
      const parsedClientId = Number(clientId);
      const parsedQuantity = Number(quantity);
      const parsedAmount = Number(Number(amount).toFixed(2));
      const parsedExtraCharges = extraCharges ? Number(Number(extraCharges).toFixed(2)) : 0;

      // 1. Fetch current sale record to see old product & old quantity
      const existingSale = await prisma.sales.findUnique({
        where: { id: parsedSaleId },
        include: { product: true }
      });

      if (!existingSale) {
        return NextResponse.json({ error: 'Sale record not found' }, { status: 404 });
      }

      // 2. Perform database transaction to adjust stock and update sale details
      const updatedSale = await prisma.$transaction(async (tx) => {
        // Revert inventory of the old product
        await tx.product.update({
          where: { id: existingSale.productId },
          data: {
            inventory: {
              increment: existingSale.quantity
            }
          }
        });

        // Fetch the new product to check stock
        const newProduct = await tx.product.findUnique({
          where: { id: parsedProductId }
        });

        if (!newProduct) {
          throw new Error(`Product with ID ${parsedProductId} not found`);
        }

        // Stock validation on sales is disabled so stocks can go negative when needed;
        // merchant will settle stocks manually later.
        // Validate inventory after revert (since same product might have been incremented)
        // if (newProduct.inventory < parsedQuantity) {
        //   throw new Error(`Insufficient stock for '${newProduct.name}'. Available after adjustment: ${newProduct.inventory}`);
        // }

        // Deduct inventory of the new product
        await tx.product.update({
          where: { id: parsedProductId },
          data: {
            inventory: {
              decrement: parsedQuantity
            }
          }
        });

        const newIsPaid = isPaid !== undefined ? Boolean(isPaid) : existingSale.isPaid;
        const totalSaleVal = Math.round(parsedAmount + parsedExtraCharges);

        // Update the sale
        const saleRecord = await tx.sales.update({
          where: { id: parsedSaleId },
          data: {
            date: date ? parseDateAsNoonUtc(date) : existingSale.date,
            billNumber: billNumber || existingSale.billNumber,
            productId: parsedProductId,
            clientId: parsedClientId,
            quantity: parsedQuantity,
            amount: parsedAmount,
            extraCharges: parsedExtraCharges,
            isPaid: newIsPaid,
            receivedAmount: newIsPaid 
              ? totalSaleVal
              : Math.min(existingSale.receivedAmount, totalSaleVal)
          },
          include: {
            product: true,
            client: true
          }
        });

        // Store as CREDIT payment in Ledger if marked as PAID and no mark as paid credit entry exists yet for this bill
        if (newIsPaid) {
          const rawCurrentBillNum = billNumber || existingSale?.billNumber;
          const currentBillNum = (rawCurrentBillNum && typeof rawCurrentBillNum === 'string' && rawCurrentBillNum.trim() !== '') ? rawCurrentBillNum.trim() : null;

          if (currentBillNum) {
            const existingLedger = await (tx as any).ledger.findFirst({
              where: {
                clientId: parsedClientId,
                type: 'CREDIT',
                AND: [
                  { summary: { contains: 'mark as paid' } },
                  { summary: { contains: currentBillNum } }
                ]
              },
            });

            if (!existingLedger) {
              const roleStr = currentUser.role === Role.ADMIN ? 'admin' : currentUser.role.toLowerCase();
              const alreadyPaid = existingSale?.receivedAmount || 0;
              const creditVal = alreadyPaid > 0 && alreadyPaid < totalSaleVal 
                ? (totalSaleVal - alreadyPaid) 
                : totalSaleVal;

              await (tx as any).ledger.create({
                data: {
                  type: 'CREDIT',
                  clientId: parsedClientId,
                  department: newProduct.productFrom,
                  amount: Math.round(creditVal),
                  date: date ? parseDateAsNoonUtc(date) : new Date(),
                  summary: `mark as paid by ${roleStr} | Bill #${currentBillNum} (${newProduct.name})`,
                  createdBy: currentUser.id,
                },
              });
            }
          }
        }

        return saleRecord;
      }, { maxWait: 10000, timeout: 30000 });

      // Audit Log
      await prisma.auditLog.create({
        data: {
          userId: currentUser.id,
          action: 'UPDATE_SALE_DETAILS_SUCCESS',
          meta: { 
            saleId: parsedSaleId, 
            oldSale: { productId: existingSale.productId, quantity: existingSale.quantity }, 
            newSale: { productId: parsedProductId, quantity: parsedQuantity } 
          }
        }
      });

      return NextResponse.json(updatedSale);
    } else {
      const { saleId, saleIds, isPaid } = body;
      const targetSaleIds: number[] = saleIds && Array.isArray(saleIds)
        ? saleIds.map(Number).filter((id) => !isNaN(id) && id > 0)
        : (saleId ? [Number(saleId)] : []);

      if (targetSaleIds.length === 0) {
        return NextResponse.json({ error: 'Valid sale ID or list of sale IDs required' }, { status: 400 });
      }

      const existingSales = await prisma.sales.findMany({
        where: { id: { in: targetSaleIds } },
        include: { product: true, client: true }
      });

      if (existingSales.length === 0) {
        return NextResponse.json({ error: 'Sale records not found' }, { status: 404 });
      }

      const newIsPaid = Boolean(isPaid);
      const roleStr = currentUser.role === Role.ADMIN ? 'admin' : currentUser.role.toLowerCase();

      // Collect all unique billNumbers from selected sales (exclude BULK bills to prevent cross-client grouping)
      const targetBillNumbers = Array.from(
        new Set(
          existingSales
            .map((s) => s.billNumber?.trim())
            .filter((b): b is string => Boolean(b && b.length > 0 && !b.startsWith('BULK')))
        )
      );

      // Find all sales for these bill numbers (or selected sales if no bill numbers / bulk bills)
      const allTargetSales = targetBillNumbers.length > 0
        ? await prisma.sales.findMany({
            where: {
              OR: [
                { billNumber: { in: targetBillNumbers } },
                { id: { in: targetSaleIds } }
              ]
            },
            include: { product: true }
          })
        : existingSales;

      // Group sales by billNumber (treat each BULK sale individually by SALE-${s.id})
      const billGroups = new Map<string, typeof allTargetSales>();
      for (const s of allTargetSales) {
        const isBulk = s.billNumber?.startsWith('BULK');
        const bKey = (!isBulk && s.billNumber?.trim()) ? s.billNumber.trim() : `SALE-${s.id}`;
        if (!billGroups.has(bKey)) {
          billGroups.set(bKey, []);
        }
        billGroups.get(bKey)!.push(s);
      }

      await prisma.$transaction(async (tx) => {
        for (const [billKey, billSales] of billGroups.entries()) {
          const isRealBill = !billKey.startsWith('SALE-');
          const isBulk = billSales.some((s) => s.billNumber?.startsWith('BULK'));
          const totalBillAmount = billSales.reduce((sum, s) => sum + (s.amount + s.extraCharges), 0);
          const firstSale = billSales[0];

          if (newIsPaid) {
            // Update sales in batch to PAID
            await tx.sales.updateMany({
              where: { id: { in: billSales.map((s) => s.id) } },
              data: { isPaid: true }
            });

            // Update receivedAmount per item
            for (const s of billSales) {
              const itemTotal = s.amount + s.extraCharges;
              await tx.sales.update({
                where: { id: s.id },
                data: { receivedAmount: itemTotal }
              });
            }

            const ledgerBillRef = firstSale.billNumber || billKey;
            if (isRealBill || isBulk) {
              const existingLedger = await (tx as any).ledger.findFirst({
                where: {
                  clientId: firstSale.clientId,
                  type: 'CREDIT',
                  AND: [
                    { summary: { contains: 'mark as paid' } },
                    { summary: { contains: ledgerBillRef } }
                  ]
                }
              });

              if (!existingLedger) {
                await (tx as any).ledger.create({
                  data: {
                    type: 'CREDIT',
                    clientId: firstSale.clientId,
                    department: firstSale.product.productFrom,
                    amount: Math.round(totalBillAmount),
                    date: new Date(),
                    summary: `mark as paid by ${roleStr} | Bill #${ledgerBillRef}`,
                    createdBy: currentUser.id
                  }
                });
              }
            }
          } else {
            // Update sales in batch to DUE
            await tx.sales.updateMany({
              where: { id: { in: billSales.map((s) => s.id) } },
              data: { isPaid: false, receivedAmount: 0 }
            });

            const ledgerBillRef = firstSale.billNumber || billKey;
            if (isRealBill || isBulk) {
              await (tx as any).ledger.deleteMany({
                where: {
                  clientId: firstSale.clientId,
                  type: 'CREDIT',
                  OR: [
                    { summary: { contains: `Bill #${ledgerBillRef}` } },
                    { summary: { contains: ledgerBillRef } }
                  ]
                }
              });
            }
          }
        }
      }, { maxWait: 10000, timeout: 30000 });

      // Recalculate payment sync for all affected client IDs ONCE
      const clientIds = Array.from(new Set(existingSales.map((s) => s.clientId)));
      for (const cId of clientIds) {
        await syncClientPayments(cId);
      }

      // Record audit log
      await prisma.auditLog.create({
        data: {
          userId: currentUser.id,
          action: 'TOGGLE_SALE_PAYMENT_STATUS',
          meta: { targetSaleIds, billNumbers: targetBillNumbers, isPaid: newIsPaid }
        }
      });

      const updatedSale = await prisma.sales.findUnique({
        where: { id: targetSaleIds[0] },
        include: { product: true, client: true }
      });

      return NextResponse.json(updatedSale || { success: true, count: targetSaleIds.length });
    }
  } catch (error: any) {
    console.error('Update sale error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to update sale details' },
      { status: 500 }
    );
  }
}

// DELETE sale entry (Only Admin)
export async function DELETE(req: NextRequest) {
  try {
    const currentUser = await getUserFromReq(req);
    if (!currentUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    if (currentUser.role !== Role.ADMIN && currentUser.role !== Role.ACCOUNTANT) {
      return NextResponse.json(
        { error: 'Forbidden: Only Admins or Accountants can delete sales entries' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(req.url);
    const saleId = searchParams.get('saleId');
    const billNumberParam = searchParams.get('billNumber');

    if (!saleId && !billNumberParam) {
      return NextResponse.json({ error: 'Sale ID or Bill Number is required' }, { status: 400 });
    }

    let recordsToDelete: any[] = [];
    if (billNumberParam && !billNumberParam.startsWith('BULK')) {
      recordsToDelete = await prisma.sales.findMany({
        where: { billNumber: billNumberParam }
      });
    } else if (saleId) {
      const single = await prisma.sales.findUnique({
        where: { id: Number(saleId) }
      });
      if (single) recordsToDelete = [single];
    }

    if (recordsToDelete.length === 0) {
      return NextResponse.json({ error: 'Sale record(s) not found' }, { status: 404 });
    }

    // Run transaction with parallelized stock increments & bulk deletion
    await prisma.$transaction(async (tx) => {
      const revertQtyMap = new Map<number, number>();
      for (const rec of recordsToDelete) {
        revertQtyMap.set(rec.productId, (revertQtyMap.get(rec.productId) || 0) + rec.quantity);
      }

      await Promise.all(
        Array.from(revertQtyMap.entries()).map(([pId, qty]) =>
          tx.product.update({
            where: { id: pId },
            data: { inventory: { increment: qty } },
          })
        )
      );

      await tx.sales.deleteMany({
        where: { id: { in: recordsToDelete.map((r) => r.id) } },
      });
    }, { maxWait: 10000, timeout: 30000 });

    // Create Audit Log
    await prisma.auditLog.create({
      data: {
        userId: currentUser.id,
        action: 'DELETE_SALE_SUCCESS',
        meta: { deletedCount: recordsToDelete.length, billNumber: billNumberParam }
      }
    });

    return NextResponse.json({ message: 'Sale entry deleted successfully' });
  } catch (error: any) {
    console.error('Delete sale error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to delete sale entry' },
      { status: 500 }
    );
  }
}

